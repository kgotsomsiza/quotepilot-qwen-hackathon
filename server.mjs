import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import {
  extractEmailAddress,
  isEmailConfigured,
  emailUser,
  syncGmailInbox,
  sendReplyEmail,
} from "./email.mjs";
import { triageInboxMessage } from "./triage.mjs";
import {
  fetchAvailableCountries,
  getHolidays,
  refreshActiveHolidays,
  refreshScheduleHolidays,
  activeHolidayKeySetForCountry,
  activeHolidayNameMapForCountry,
  normalizeCountryCode,
} from "./holidays.mjs";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(rootDir, "public");
const dataDir = join(rootDir, "data");
const dataPath = join(dataDir, "quotepilot.json");

loadDotEnv();

const PORT = Number(process.env.PORT || 3000);
const MODEL = process.env.QWEN_MODEL || "qwen3.7-plus";
const API_KEY = process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY || "";
const BASE_URL = (
  process.env.QWEN_BASE_URL ||
  process.env.OPENAI_BASE_URL ||
  "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"
).replace(/\/$/, "");
const MOCK_QWEN = process.env.QWEN_MOCK === "true";
const MIN_EMAIL_SYNC_MS = 15_000;
const BACKGROUND_EMAIL_SYNC_TICK_MS = 1000;
const SCHEDULED_SEND_TICK_MS = 20_000;
const MAX_EMAIL_SYNC_MS = 24 * 60 * 60 * 1000;
const DEFAULT_INBOX_SYNC_BATCH_SIZE = null;
const EMAIL_SYNC_UNITS = {
  seconds: 1000,
  minutes: 60 * 1000,
  hours: 60 * 60 * 1000,
};
const SUPPORTED_PRICE_CURRENCIES = [
  "ZAR",
  "USD",
  "EUR",
  "GBP",
  "NGN",
  "KES",
  "GHS",
  "INR",
  "AUD",
  "CAD",
  "NZD",
  "SGD",
  "AED",
  "BRL",
  "MXN",
  "JPY",
  "CNY",
];
const PRICE_CURRENCY_PATTERN = SUPPORTED_PRICE_CURRENCIES.join("|");
const OFFICE_START_HOUR = 8;
const OFFICE_END_HOUR = 17;
const HOLIDAY_NONE_SELECTION = "__none__";
const AUTO_EMAIL_SYNC_MS = normalizeEmailSyncIntervalMs(
  process.env.EMAIL_AUTO_SYNC_MS,
);
const MAX_BODY_BYTES = 8_000_000;
const MANUAL_ATTACHMENT_MAX_TEXT = 10_000;
const AUTO_REPLY_MIN_READINESS = 90;
const HYBRID_TRIAGE_VERSION = "hybrid-v1";
const PHONE_NUMBER_PATTERN =
  /(?:\+?27|0)[\s().-]?\d{2}[\s().-]?\d{3}[\s().-]?\d{4}\b/;
const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
let inboxSyncPromise = null;
const inboxConversionPromises = new Map();
let alwaysAutoSendPromise = null;
let lastBackgroundEmailSyncAt = 0;
let backgroundEmailSyncRunning = false;

function throwLegacyExcelUnsupported() {
  throw Object.assign(
    new Error(
      "Legacy .xls files are not supported. Export the spreadsheet as .xlsx or CSV and upload it again.",
    ),
    { statusCode: 400 },
  );
}

function normalizeSpreadsheetCell(value) {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value;
}

async function readXlsxSheets(buffer) {
  const module = await import("read-excel-file/node");
  const readXlsxFile = module.default || module;
  const sheets = await readXlsxFile(buffer);
  return sheets.map((sheet, index) => ({
    name: sheet.sheet || `Sheet ${index + 1}`,
    rows: (sheet.data || []).map((row) => row.map(normalizeSpreadsheetCell)),
  }));
}

const DEFAULT_BUSINESS_PROFILE = `South African service business with three service lines: home repairs, tech and website help, and after-school tutoring.
Service area: Johannesburg, Pretoria, and nearby suburbs. Tech and tutoring are also offered online.
Business hours: Monday to Saturday, 08:00 to 18:00.
Tone: clear, friendly, and professional.
Rule: quote each inquiry using the matching section of the price book. If a request does not fit any service line, say so and ask before quoting.
Rule: a human must approve every quote unless a configured auto-send mode is active. Guarded mode requires every readiness, pricing, and risk gate to pass; Always mode can send drafted replies without human approval when delivery checks pass.`;

const DEFAULT_PRICE_BOOK = `Home repairs
Call-out / assessment fee: ZAR 350
Standard repair labor, first hour: ZAR 450
Additional repair labor hour: ZAR 300
Same-day or next-day urgency surcharge: ZAR 250
Small materials: estimate after inspection

Tech and website help
Remote support, first 30 minutes: ZAR 250
Tech and website work, per hour: ZAR 480
Website contact form or bug fix: ZAR 650
On-site tech visit: ZAR 400

Tutoring
Online tutoring session, per hour: ZAR 220
In-person tutoring session, per hour: ZAR 300
Monthly package, two sessions per week: ZAR 1600

If details are missing, ask follow-up questions before confirming a final price.`;

// Minimal .env loader (no dependency). Lines like KEY=VALUE are loaded into the
// environment without overriding variables that are already set by the shell.
function loadDotEnv() {
  let raw;
  try {
    raw = readFileSync(join(rootDir, ".env"), "utf8");
  } catch (error) {
    if (error.code !== "ENOENT")
      console.warn("Could not read .env:", error.message);
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && !(key in process.env)) process.env[key] = value;
  }
}

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

const defaultState = createDefaultState();

function createDefaultState() {
  return {
    jobs: [],
    inbox: createSeedInbox(),
    deletedInboxMessageIds: [],
    deletedInboxMessages: [],
    settings: createDefaultSettings(),
  };
}

function createSeedInbox() {
  return [];
}

function createDefaultSettings() {
  const emailAutoSyncSchedule = intervalScheduleFromMs(AUTO_EMAIL_SYNC_MS);
  return {
    businessProfile: DEFAULT_BUSINESS_PROFILE,
    priceBookText: DEFAULT_PRICE_BOOK,
    qwenContext: "",
    priceBookUpdatedAt: null,
    emailAutoSyncEnabled: true,
    emailAutoSyncSchedule,
    emailAutoSyncIntervalMs: AUTO_EMAIL_SYNC_MS,
    inboxSyncBatchSize: DEFAULT_INBOX_SYNC_BATCH_SIZE,
    autoReplyMode: "off",
    autoReplyEnabled: false,
    replySendingPaused: false,
    inboxSyncHorizon: { mode: "all", from: null, to: null },
    replySendHorizon: { mode: "all", from: null, to: null },
    holidayCountry: "",
    sendSchedule: { mode: "interval", every: 0, unit: "seconds" },
  };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

function sendText(res, status, body) {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      throw Object.assign(new Error("Request body is too large."), {
        statusCode: 413,
      });
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

async function loadState() {
  try {
    const raw = await readFile(dataPath, "utf8");
    return normalizeState({ ...createDefaultState(), ...JSON.parse(raw) });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return createDefaultState();
  }
}

function normalizeState(state) {
  const inbox = Array.isArray(state.inbox) ? state.inbox : createSeedInbox();
  const deletedInboxMessageIds = Array.isArray(state.deletedInboxMessageIds)
    ? [
        ...new Set(
          state.deletedInboxMessageIds.map((id) => String(id)).filter(Boolean),
        ),
      ]
    : [];
  const deletedInboxMessages = Array.isArray(state.deletedInboxMessages)
    ? state.deletedInboxMessages
        .map(normalizeDeletedInboxSnapshot)
        .filter(Boolean)
    : [];
  return {
    ...state,
    jobs: Array.isArray(state.jobs)
      ? state.jobs.filter((job) => !isDemoJob(job)).map(enrichJob)
      : [],
    inbox: inbox
      .filter((message) => !isDemoInboxMessage(message))
      .map(normalizeInboxMessage),
    deletedInboxMessageIds,
    deletedInboxMessages,
    settings: normalizeSettings(state.settings),
  };
}

// A lightweight snapshot kept when an inbox message is dismissed, so the operator can see
// what was removed and choose to bring it back. Restoring re-syncs from the real mailbox, so
// only messages still present there (and within the sync window) actually reappear.
function normalizeDeletedInboxSnapshot(entry) {
  if (!entry || typeof entry !== "object") return null;
  const messageId = String(entry.messageId || "").trim();
  if (!messageId) return null;
  return {
    messageId,
    id: entry.id ? String(entry.id) : null,
    from: entry.from ? String(entry.from) : "",
    subject: entry.subject ? String(entry.subject) : "",
    channel: entry.channel ? String(entry.channel) : "email",
    receivedAt: normalizeIsoStamp(entry.receivedAt) || null,
    deletedAt: normalizeIsoStamp(entry.deletedAt) || new Date().toISOString(),
  };
}

function normalizeSettings(settings = {}) {
  const source = settings && typeof settings === "object" ? settings : {};
  const autoReplyMode = normalizeAutoReplyMode(
    source.autoReplyMode ??
      (source.autoReplyEnabled === true ? "guarded" : "off"),
  );
  const holidayCountry = normalizeCountryCode(source.holidayCountry);
  const emailAutoSyncSchedule = normalizeEmailSyncSchedule(
    source.emailAutoSyncSchedule,
    source.emailAutoSyncIntervalMs ?? AUTO_EMAIL_SYNC_MS,
    holidayCountry,
  );
  const emailAutoSyncIntervalMs =
    emailAutoSyncSchedule.mode === "interval" ||
    emailAutoSyncSchedule.mode === "scheduled"
      ? emailSyncScheduleToMs(emailAutoSyncSchedule)
      : normalizeEmailSyncIntervalMs(
          source.emailAutoSyncIntervalMs ?? AUTO_EMAIL_SYNC_MS,
        );
  const inboxSyncBatchSize = normalizeInboxSyncBatchSize(
    source.inboxSyncBatchSize ?? source.emailSyncBatchSize,
  );
  const sendSchedule = normalizeEmailSyncSchedule(
    source.sendSchedule || { mode: "interval", every: 0, unit: "seconds" },
  );
  return {
    ...createDefaultSettings(),
    ...source,
    sendSchedule,
    businessProfile: String(
      source.businessProfile || DEFAULT_BUSINESS_PROFILE,
    ).trim(),
    priceBookText: String(source.priceBookText || DEFAULT_PRICE_BOOK).trim(),
    qwenContext: String(source.qwenContext || "").trim(),
    emailAutoSyncEnabled: source.emailAutoSyncEnabled !== false,
    emailAutoSyncSchedule,
    emailAutoSyncIntervalMs,
    inboxSyncBatchSize,
    autoReplyMode,
    autoReplyEnabled: autoReplyMode !== "off",
    replySendingPaused: source.replySendingPaused === true,
    inboxSyncHorizon: normalizeMessageHorizon(source.inboxSyncHorizon),
    replySendHorizon: normalizeMessageHorizon(source.replySendHorizon),
    holidayCountry,
  };
}

function normalizeAutoReplyMode(value) {
  const mode = String(value || "").toLowerCase();
  if (mode === "guarded" || mode === "always") return mode;
  return "off";
}

function normalizeEmailSyncIntervalMs(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return 15_000;
  if (numeric === 0) return 0;
  const rounded = Math.round(numeric);
  return Math.max(1000, Math.min(MAX_EMAIL_SYNC_MS, rounded));
}

function normalizeInboxSyncBatchSize(value) {
  if (value === null || value === undefined || value === "")
    return DEFAULT_INBOX_SYNC_BATCH_SIZE;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_INBOX_SYNC_BATCH_SIZE;
  const rounded = Math.round(numeric);
  return Math.max(0, rounded);
}

// Message date horizon: which messages (by their own received time) a connector should
// ingest or auto-reply to. mode "all" = no limit (the natural default; behavior unchanged).
// "since" = from a date/time up to now. "range" = between two date/times. "before" = only up
// to a date/time. Times are stored as ISO strings or null.
function normalizeIsoStamp(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizeMessageHorizon(value) {
  const source = value && typeof value === "object" ? value : {};
  let mode = String(source.mode || "all").toLowerCase();
  if (!["all", "since", "before", "range"].includes(mode)) mode = "all";
  const from = normalizeIsoStamp(source.from);
  const to = normalizeIsoStamp(source.to);
  if (mode === "since" && !from) return { mode: "all", from: null, to: null };
  if (mode === "before" && !to) return { mode: "all", from: null, to: null };
  if (mode === "range" && (!from || !to))
    return { mode: "all", from: null, to: null };
  return { mode, from: mode === "before" ? null : from, to: mode === "since" ? null : to };
}

function isWithinMessageHorizon(receivedAt, horizon, now = new Date()) {
  const window = normalizeMessageHorizon(horizon);
  if (window.mode === "all") return true;
  // Undated messages get the benefit of the doubt - never dropped by a date filter.
  if (!receivedAt) return true;
  const stamp = new Date(receivedAt).getTime();
  if (Number.isNaN(stamp)) return true;
  const fromOk = window.from ? stamp >= new Date(window.from).getTime() : true;
  const toCutoff =
    window.mode === "since" ? now.getTime() : window.to ? new Date(window.to).getTime() : now.getTime();
  const toOk = stamp <= toCutoff;
  return fromOk && toOk;
}

function replySendHorizonForJob(settings, job, now = new Date()) {
  const schedule = normalizeEmailSyncSchedule(settings?.sendSchedule);
  if (schedule.mode !== "scheduled") {
    return messageHorizonForSchedule(schedule, settings?.replySendHorizon);
  }
  const sub = matchingClockSubForJob(job, schedule.schedules || []);
  return messageHorizonForSchedule(sub, settings?.replySendHorizon);
}

function isWithinSendHorizon(settings, job, receivedAt, now = new Date()) {
  return isWithinMessageHorizon(
    receivedAt,
    replySendHorizonForJob(settings, job, now),
    now,
  );
}

function messageHorizonForSchedule(rule, fallback) {
  return rule && Object.hasOwn(rule, "messageHorizon") && rule.messageHorizon
    ? normalizeMessageHorizon(rule.messageHorizon)
    : normalizeMessageHorizon(fallback);
}

function normalizeScheduleContacts(value) {
  const raw = Array.isArray(value) ? value : String(value || "").split(/[,\n;]/);
  const seen = new Set();
  return raw
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .filter((item) => {
      const key = item.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 20);
}

function scheduleContactsText(value) {
  return normalizeScheduleContacts(value).join(", ");
}

function normalizeSchedulePlatform(value) {
  const slug = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  const aliases = {
    gmail: "email",
    imap: "email",
    smtp: "email",
    mail: "email",
    website_form: "web_form",
    webform: "web_form",
    form: "web_form",
    forms: "web_form",
    website: "web_form",
    local: "manual",
    text: "sms",
  };
  return aliases[slug] || slug;
}

function normalizeSchedulePriority(value) {
  return String(value || "").toLowerCase() === "override"
    ? "override"
    : "normal";
}

function scheduleContactList(rule = {}) {
  return normalizeScheduleContacts(
    rule.contacts?.length ? rule.contacts : rule.contact,
  );
}

function scheduleHasRoutingScope(rule = {}) {
  return Boolean(
    scheduleContactList(rule).length ||
      normalizeSchedulePlatform(rule.platform),
  );
}

function scheduleRoutingScore(rule = {}) {
  let score = normalizeSchedulePriority(rule.priority) === "override" ? 100 : 0;
  if (scheduleContactList(rule).length) score += 20;
  if (normalizeSchedulePlatform(rule.platform)) score += 10;
  return score;
}

function contactMatchesSchedule(rule = {}, ...values) {
  const contacts = scheduleContactList(rule);
  if (!contacts.length) return true;
  const haystacks = values
    .flatMap((value) => [
      String(value || "").toLowerCase(),
      String(extractEmailAddress(value) || "").toLowerCase(),
    ])
    .filter(Boolean);
  return contacts.some((contact) => {
    const needle = contact.toLowerCase();
    return haystacks.some((haystack) => haystack.includes(needle));
  });
}

function platformTokensForSource(source = {}) {
  const tokens = new Set();
  const add = (value) => {
    const platform = normalizeSchedulePlatform(value);
    if (platform) tokens.add(platform);
  };
  add(source.channel);
  add(source.adapter);
  const messageId = String(source.messageId || "");
  if (messageId && !messageId.startsWith("adapter:")) add("email");
  if (
    normalizeSchedulePlatform(source.adapter) === "email" ||
    normalizeSchedulePlatform(source.channel) === "email"
  ) {
    add("email");
  }
  if (
    normalizeSchedulePlatform(source.adapter) === "webhook" ||
    messageId.startsWith("adapter:")
  ) {
    add("webhook");
  }
  if (
    normalizeSchedulePlatform(source.adapter) === "manual" ||
    normalizeSchedulePlatform(source.channel) === "manual"
  ) {
    add("manual");
  }
  return tokens;
}

function platformMatchesSchedule(rule = {}, source = {}) {
  const platform = normalizeSchedulePlatform(rule.platform);
  if (!platform) return true;
  return platformTokensForSource(source).has(platform);
}

function bestScheduleMatch(rules = [], source = {}, ...contactTexts) {
  let best = null;
  let bestScore = -1;
  rules.forEach((rule, index) => {
    if (!platformMatchesSchedule(rule, source)) return;
    if (!contactMatchesSchedule(rule, ...contactTexts)) return;
    const score = scheduleRoutingScore(rule);
    if (score > bestScore) {
      best = { rule, index };
      bestScore = score;
    }
  });
  return best?.rule || null;
}

// Pick the clock sub-schedule that governs a job's route. Override cards win, then scoped
// contact/platform cards, then the blank fallback card. No match means "send immediately".
function matchingClockSubForJob(job, subs) {
  if (!subs?.length) return null;
  const recipient = (
    extractEmailAddress(job?.source?.from) ||
    job?.source?.from ||
    job?.draft?.customer?.contact ||
    ""
  );
  return bestScheduleMatch(
    subs,
    job?.source || {},
    recipient,
    job?.source?.from,
    job?.draft?.customer?.contact,
  );
}

function inboxClockSubForMessage(schedule, message = {}) {
  const normalized = normalizeEmailSyncSchedule(schedule);
  if (normalized.mode !== "scheduled") return null;
  const messageSource = {
    ...message,
    from: message?.from || "",
    channel: message?.channel || "email",
    adapter: message?.adapter || (message?.messageId ? "gmail" : "local"),
  };
  const sender = String(
    extractEmailAddress(messageSource.from) || messageSource.from || "",
  );
  const subs = normalized.schedules || [];
  const scoped = subs.filter(scheduleHasRoutingScope);
  const scopedMatch = bestScheduleMatch(
    scoped,
    messageSource,
    sender,
    messageSource.from,
  );
  if (scopedMatch) return scopedMatch;
  const fallbacks = subs.filter((sub) => !scheduleHasRoutingScope(sub));
  return (
    bestScheduleMatch(fallbacks, messageSource, sender, messageSource.from) ||
    fallbacks[0] ||
    null
  );
}

function isInboxMessageAllowedNow(settings, message = {}, now = new Date()) {
  const schedule = normalizeEmailSyncSchedule(settings?.emailAutoSyncSchedule);
  if (schedule.mode !== "scheduled") {
    return isWithinMessageHorizon(
      message.receivedAt,
      messageHorizonForSchedule(schedule, settings?.inboxSyncHorizon),
      now,
    );
  }
  const sub = inboxClockSubForMessage(schedule, message);
  if (!sub) {
    return isWithinMessageHorizon(
      message.receivedAt,
      settings?.inboxSyncHorizon,
      now,
    );
  }
  if (!isEmailClockSubAllowed(now, sub)) return false;
  return isWithinMessageHorizon(
    message.receivedAt,
    messageHorizonForSchedule(sub, settings?.inboxSyncHorizon),
    now,
  );
}

// Next moment a reply may be sent under a full send schedule (same engine as inbox sync).
function nextEmailSendAt(schedule, job, now = new Date()) {
  const normalized = normalizeEmailSyncSchedule(schedule);
  if (normalized.mode === "interval") {
    const ms = emailSyncScheduleToMs(normalized);
    if (!ms || ms <= 0) return new Date(now); // continuous = send immediately
    const anchor = new Date(now);
    anchor.setHours(0, 0, 0, 0);
    const elapsed = now.getTime() - anchor.getTime();
    const next = anchor.getTime() + Math.ceil(elapsed / ms) * ms;
    return new Date(Math.max(next, now.getTime()));
  }
  const sub = matchingClockSubForJob(job, normalized.schedules);
  if (!sub) return new Date(now);
  if (isEmailClockSubAllowed(now, sub)) return new Date(now);
  const cursor = new Date(now);
  cursor.setSeconds(0, 0);
  for (let i = 0; i < 60 * 24 * 14; i += 1) {
    cursor.setMinutes(cursor.getMinutes() + 1);
    if (isEmailClockSubAllowed(cursor, sub)) return new Date(cursor);
  }
  return new Date(now);
}

// Resolve when a job's reply should actually be sent: an operator-set time wins, then the
// reply send schedule's next allowed moment, otherwise now (immediate, current behavior).
function resolveJobSendAt(job, settings, now = new Date()) {
  const explicit = normalizeIsoDate(job?.scheduledSendAt);
  if (explicit) return new Date(explicit);
  return nextEmailSendAt(settings?.sendSchedule, job, now);
}

// The reply-sending mode in effect right now for a given recipient. A reply-send Clock card
// whose window is open and whose contact matches (or is blank) can override the global mode
// (e.g. force "always" 9-5 weekdays). With no such window, the global mode is used unchanged.
function effectiveReplyMode(settings, recipientText = "", now = new Date()) {
  const base = normalizeAutoReplyMode(settings?.autoReplyMode);
  const schedule = normalizeEmailSyncSchedule(settings?.sendSchedule);
  if (schedule.mode !== "scheduled") return base;
  const candidates = (schedule.schedules || []).filter(
    (sub) =>
      normalizeReplyModeOverride(sub.replyMode) !== "default" &&
      isEmailClockSubAllowed(now, sub),
  );
  if (!candidates.length) return base;
  const job = {
    source: { from: recipientText, channel: "email", adapter: "gmail" },
    draft: { customer: { contact: recipientText } },
  };
  const matched = matchingClockSubForJob(job, candidates);
  return matched ? normalizeReplyModeOverride(matched.replyMode) : base;
}

// True when any reply-send window can force "always", so the auto-send loop should run even
// if the global mode is not "always".
function hasWindowedAlways(settings) {
  const schedule = normalizeEmailSyncSchedule(settings?.sendSchedule);
  if (schedule.mode !== "scheduled") return false;
  return (schedule.schedules || []).some(
    (sub) => normalizeReplyModeOverride(sub.replyMode) === "always",
  );
}

// Inbox sync batch size in effect right now. In Clock mode, a card with its own batch size
// applies during its window; with several active, the most restrictive (smallest) wins. With
// no per-card value, the global Sync batch size is used, so default behavior is unchanged.
function effectiveInboxBatchSize(settings, now = new Date()) {
  const globalSize = normalizeInboxSyncBatchSize(settings?.inboxSyncBatchSize);
  const schedule = normalizeEmailSyncSchedule(settings?.emailAutoSyncSchedule);
  if (schedule.mode !== "scheduled") return globalSize;
  const active = (schedule.schedules || [])
    .filter(
      (sub) =>
        normalizeClockBatchSize(sub.batchSize) !== null &&
        isEmailClockSubAllowed(now, sub),
    )
    .map((sub) => normalizeClockBatchSize(sub.batchSize));
  if (!active.length) return globalSize;
  return active.reduce((min, size) => (size < min ? size : min), active[0]);
}

function formatSendStamp(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString();
}

function normalizeEmailSyncSchedule(
  value,
  fallbackIntervalMs = AUTO_EMAIL_SYNC_MS,
  fallbackHolidayCountry = "",
) {
  const source = value && typeof value === "object" ? value : {};
  const mode = String(source.mode || "").toLowerCase();
  if (mode === "scheduled" || mode === "anchored" || mode === "hourly") {
    const rawSchedules =
      Array.isArray(source.schedules) && source.schedules.length
        ? source.schedules
        : [source];
    const scheduleFallbackCountry = normalizeCountryCode(
      source.holidayCountry || fallbackHolidayCountry,
    );
    const schedules = rawSchedules.map((sub) => {
      const hasCountry =
        sub && typeof sub === "object" && Object.hasOwn(sub, "holidayCountry");
      return normalizeEmailClockSub(
        hasCountry ? sub : { ...sub, holidayCountry: scheduleFallbackCountry },
        fallbackIntervalMs,
        mode,
      );
    });
    return { mode: "scheduled", schedules, ...schedules[0] };
  }
  if (String(source.mode || "").toLowerCase() === "interval") {
    const interval = {
      mode: "interval",
      ...normalizeEmailSyncIntervalParts(source, fallbackIntervalMs, {
        allowContinuous: true,
      }),
      messageHorizon: Object.hasOwn(source, "messageHorizon")
        ? normalizeMessageHorizon(source.messageHorizon)
        : null,
    };
    // Persist any Clock schedules dormantly so switching to "Every" and back (or reloading)
    // restores the previous Clock configuration, including each card's public holiday country.
    if (Array.isArray(source.schedules) && source.schedules.length) {
      const scheduleFallbackCountry = normalizeCountryCode(
        source.holidayCountry || fallbackHolidayCountry,
      );
      interval.schedules = source.schedules.map((sub) => {
        const hasCountry =
          sub &&
          typeof sub === "object" &&
          Object.hasOwn(sub, "holidayCountry");
        return normalizeEmailClockSub(
          hasCountry
            ? sub
            : { ...sub, holidayCountry: scheduleFallbackCountry },
          fallbackIntervalMs,
          "scheduled",
        );
      });
    }
    return interval;
  }
  return intervalScheduleFromMs(fallbackIntervalMs);
}

function normalizeEmailClockSub(
  source = {},
  fallbackIntervalMs = AUTO_EMAIL_SYNC_MS,
  parentMode = "scheduled",
) {
  const src = source && typeof source === "object" ? source : {};
  const quietWindows = normalizeEmailSyncQuietWindows(src);
  const syncTimes = normalizeEmailSyncTimes(src);
  const dates = normalizeEmailSyncDates(src);
  const skipDates = normalizeEmailSyncDates(src, "skipDates");
  if (
    String(src.mode || parentMode).toLowerCase() === "hourly" &&
    src.every == null
  ) {
    return {
      intervalEnabled: true,
      every: 1,
      unit: "hours",
      startMode: "next_hour",
      startTime: normalizeEmailClockStartTime(src),
      window: src.startHour === 0 && src.endHour === 23 ? "all_day" : "custom",
      startHour: clampInteger(src.startHour, 0, 23, OFFICE_START_HOUR),
      endHour: clampInteger(src.endHour, 0, 23, OFFICE_END_HOUR),
      quietWindows,
      quietHours: quietWindows.length > 0,
      quietStartHour: quietWindows[0]?.startHour ?? 12,
      quietEndHour: quietWindows[0]?.endHour ?? 13,
      syncTimes,
      dates,
      skipDates,
      ...emailClockExtraFields(src),
      startAt: nextTopOfHour(new Date()).toISOString(),
    };
  }
  const interval = normalizeEmailSyncIntervalParts(src, fallbackIntervalMs, {
    allowContinuous: true,
  });
  const window = normalizeSyncWindow(src.window);
  const startMode = normalizeEmailClockStartMode(src.startMode);
  const startTime = normalizeEmailClockStartTime(src);
  return {
    intervalEnabled: normalizeEmailClockIntervalEnabled(src),
    ...interval,
    startMode,
    startTime,
    window,
    startHour:
      window === "office"
        ? OFFICE_START_HOUR
        : clampInteger(src.startHour, 0, 23, OFFICE_START_HOUR),
    endHour:
      window === "office"
        ? OFFICE_END_HOUR
        : clampInteger(src.endHour, 0, 23, OFFICE_END_HOUR),
    quietWindows,
    quietHours: quietWindows.length > 0,
    quietStartHour: quietWindows[0]?.startHour ?? 12,
    quietEndHour: quietWindows[0]?.endHour ?? 13,
    syncTimes,
    dates,
    skipDates,
    ...emailClockExtraFields(src),
    startAt:
      normalizeIsoDate(src.startAt) ||
      emailClockSubStartAt({ startMode, startTime }, new Date()).toISOString(),
  };
}

function normalizeEmailClockIntervalEnabled(source = {}) {
  if (
    !source ||
    typeof source !== "object" ||
    !Object.hasOwn(source, "intervalEnabled")
  )
    return true;
  const value = source.intervalEnabled;
  if (typeof value === "boolean") return value;
  const text = String(value).trim().toLowerCase();
  return !(text === "false" || text === "off" || text === "0" || text === "no");
}

function isEmailClockSubIntervalEnabled(sub = {}) {
  return normalizeEmailClockIntervalEnabled(sub);
}

function emailClockExtraFields(src = {}) {
  const contacts = normalizeScheduleContacts(src.contacts ?? src.contact);
  return {
    contact: scheduleContactsText(contacts),
    contacts,
    platform: normalizeSchedulePlatform(src.platform ?? src.channel),
    priority: normalizeSchedulePriority(src.priority),
    replyMode: normalizeReplyModeOverride(src.replyMode),
    batchSize: normalizeClockBatchSize(src.batchSize),
    messageHorizon: Object.hasOwn(src, "messageHorizon")
      ? normalizeMessageHorizon(src.messageHorizon)
      : null,
    dateFrom: normalizeEmailDateKey(src.dateFrom),
    dateTo: normalizeEmailDateKey(src.dateTo),
    daysOfWeek: normalizeEmailDaysOfWeek(src.daysOfWeek),
    holidayCountry: normalizeCountryCode(src.holidayCountry),
    holidayMode: normalizeEmailHolidayMode(src.holidayMode),
    holidaySelection: normalizeEmailHolidaySelection(src.holidaySelection),
  };
}

// A reply-send Clock card can override the reply-sending mode during its window. "default"
// means "use the global Reply sending mode"; the others force that mode for the window.
function normalizeReplyModeOverride(value) {
  const mode = String(value || "").toLowerCase();
  if (mode === "off" || mode === "manual") return "off";
  if (mode === "guarded" || mode === "always") return mode;
  return "default";
}

// Per-card inbox sync batch size. null means "use the global Sync batch size"; a number caps
// how many new requests that schedule window ingests per sync (0 = pause new requests).
function normalizeClockBatchSize(value) {
  if (value === null || value === undefined || String(value).trim() === "")
    return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return Math.max(0, Math.round(numeric));
}

function normalizeEmailHolidaySelection(value) {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.map((name) => String(name || "").trim()).filter(Boolean)),
  ];
}

function selectedEmailHolidayNames(value) {
  return normalizeEmailHolidaySelection(value).filter(
    (name) => name !== HOLIDAY_NONE_SELECTION,
  );
}

function hasExplicitNoEmailHolidaySelection(value) {
  return normalizeEmailHolidaySelection(value).includes(HOLIDAY_NONE_SELECTION);
}

function normalizeEmailDateKey(value) {
  const match = String(value || "")
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return Number.isNaN(date.getTime()) ? null : emailLocalDateKey(date);
}

function normalizeEmailDaysOfWeek(value) {
  const raw = Array.isArray(value) ? value : [];
  const days = [
    ...new Set(
      raw.map((day) => clampInteger(day, 0, 6, -1)).filter((day) => day >= 0),
    ),
  ].sort();
  return days.length >= 7 ? [] : days;
}

function normalizeEmailHolidayMode(value) {
  const mode = String(value || "").toLowerCase();
  return mode === "skip" || mode === "only" ? mode : "ignore";
}

function normalizeEmailClockStartMode(value) {
  const mode = String(value || "").toLowerCase();
  if (mode === "next_hour" || mode === "custom_time") return mode;
  return "immediate";
}

function normalizeEmailClockStartTime(source = {}) {
  const fallback = { hour: 9, minute: 0 };
  const raw = source?.startTime;
  if (raw && typeof raw === "object") {
    return {
      hour: clampInteger(raw.hour ?? raw.startHour, 0, 23, fallback.hour),
      minute: clampInteger(
        raw.minute ?? raw.startMinute,
        0,
        59,
        fallback.minute,
      ),
    };
  }
  if (typeof raw === "string" || typeof raw === "number") {
    return parseEmailClockTime(raw, fallback);
  }
  return fallback;
}

function parseEmailClockTime(value, fallback = { hour: 9, minute: 0 }) {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  let hour;
  let minute = 0;
  if (raw.includes(":")) {
    const match = raw.match(/^(\d{1,2}):(\d{0,2})$/);
    if (!match) return fallback;
    hour = match[1];
    minute = match[2] || 0;
  } else if (/^\d{1,4}$/.test(raw)) {
    if (raw.length <= 2) {
      hour = raw;
    } else {
      hour = raw.slice(0, -2);
      minute = raw.slice(-2);
    }
  } else {
    return fallback;
  }
  return {
    hour: clampInteger(hour, 0, 23, fallback.hour),
    minute: clampInteger(minute, 0, 59, fallback.minute),
  };
}

function normalizeEmailSyncDates(source = {}, field = "dates") {
  const raw = Array.isArray(source?.[field]) ? source[field] : [];
  return normalizeEmailDateEntries(raw);
}

function emailLocalDateKey(date) {
  return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function normalizeEmailSyncIntervalParts(
  source,
  fallbackIntervalMs = AUTO_EMAIL_SYNC_MS,
  { allowContinuous = false } = {},
) {
  const fallback = intervalScheduleFromMs(fallbackIntervalMs);
  const unit = EMAIL_SYNC_UNITS[source.unit] ? source.unit : fallback.unit;
  const rawEvery = Number(source.every);
  if (
    allowContinuous &&
    Number.isFinite(rawEvery) &&
    Math.round(rawEvery) === 0
  ) {
    return { every: 0, unit };
  }
  const unitMs = EMAIL_SYNC_UNITS[unit];
  const minimum = 1;
  const maximum = Math.max(minimum, Math.floor(MAX_EMAIL_SYNC_MS / unitMs));
  const fallbackEvery = Math.max(
    minimum,
    Math.min(maximum, Number(fallback.every) || minimum),
  );
  return {
    every: clampInteger(source.every, minimum, maximum, fallbackEvery),
    unit,
  };
}

function normalizeSyncWindow(value) {
  const window = String(value || "").toLowerCase();
  if (window === "all_day" || window === "custom") return window;
  return "office";
}

// Shared shape for "Do not sync at times" pauses and "Sync at exact times" entries:
// each is a single clock time (kind "time") or a time range (kind "window"). Mirrors the
// browser model so saved schedules round-trip and the background loop enforces them identically.
function normalizeEmailTimeWindowEntries(
  raw = [],
  { singleFallback = 9 } = {},
) {
  const seen = new Set();
  return raw
    .map((entry) => {
      const explicit = String(entry?.kind || entry?.type || "").toLowerCase();
      const hasRangeShape = entry?.startHour != null || entry?.endHour != null;
      const kind =
        explicit === "time" || explicit === "window"
          ? explicit
          : hasRangeShape
            ? "window"
            : entry?.hour != null
              ? "time"
              : "window";
      if (kind === "time") {
        return {
          kind,
          hour: clampInteger(
            entry?.hour ?? entry?.startHour,
            0,
            23,
            singleFallback,
          ),
          minute: clampInteger(entry?.minute ?? entry?.startMinute, 0, 59, 0),
        };
      }
      return {
        kind,
        startHour: clampInteger(entry?.startHour ?? entry?.hour, 0, 23, 12),
        startMinute: clampInteger(
          entry?.startMinute ?? entry?.minute,
          0,
          59,
          0,
        ),
        endHour: clampInteger(entry?.endHour, 0, 23, 13),
        endMinute: clampInteger(entry?.endMinute, 0, 59, 0),
      };
    })
    .filter((entry) => {
      const key =
        entry.kind === "time"
          ? `time:${entry.hour}:${entry.minute}`
          : `window:${entry.startHour}:${entry.startMinute}:${entry.endHour}:${entry.endMinute}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function normalizeEmailSyncQuietWindows(source = {}) {
  const rawWindows = Array.isArray(source.quietWindows)
    ? source.quietWindows
    : Boolean(source.quietHours) && source.quietHours !== "off"
      ? [{ startHour: source.quietStartHour, endHour: source.quietEndHour }]
      : [];
  return normalizeEmailTimeWindowEntries(rawWindows, { singleFallback: 12 });
}

function normalizeEmailSyncTimes(source = {}) {
  const raw = Array.isArray(source.syncTimes) ? source.syncTimes : [];
  return normalizeEmailTimeWindowEntries(raw, { singleFallback: 9 }).sort(
    (a, b) => emailTimeWindowSortValue(a) - emailTimeWindowSortValue(b),
  );
}

function emailTimeWindowSortValue(entry) {
  return entry.kind === "time"
    ? entry.hour * 60 + entry.minute
    : entry.startHour * 60 + entry.startMinute;
}

// "Only sync on dates" allow-lists and "Do not sync on dates" block-lists: each entry is a
// single calendar date (kind "date") or a date range (kind "range", from..to). Legacy bare
// "YYYY-MM-DD" strings are treated as single dates.
function normalizeEmailDateEntries(raw = []) {
  const seen = new Set();
  return raw
    .map((item) => {
      if (typeof item === "string") {
        const date = normalizeEmailDateKey(item);
        return date ? { kind: "date", date } : null;
      }
      if (!item || typeof item !== "object") return null;
      const kind =
        String(item.kind || item.type || "").toLowerCase() === "range"
          ? "range"
          : "date";
      if (kind === "range") {
        let from = normalizeEmailDateKey(
          item.from ?? item.dateFrom ?? item.start,
        );
        let to = normalizeEmailDateKey(item.to ?? item.dateTo ?? item.end);
        if (from && to) {
          if (from > to) [from, to] = [to, from];
          return { kind: "range", from, to };
        }
        const single = from || to;
        return single ? { kind: "date", date: single } : null;
      }
      const date = normalizeEmailDateKey(item.date ?? item.value ?? item.from);
      return date ? { kind: "date", date } : null;
    })
    .filter((entry) => {
      if (!entry) return false;
      const key =
        entry.kind === "range"
          ? `range:${entry.from}:${entry.to}`
          : `date:${entry.date}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) =>
      emailDateEntryStart(a).localeCompare(emailDateEntryStart(b)),
    );
}

function emailDateEntryStart(entry) {
  return entry.kind === "range" ? entry.from : entry.date;
}

function emailDateEntriesMatchKey(entries, key) {
  return entries.some((entry) =>
    entry.kind === "range"
      ? key >= entry.from && key <= entry.to
      : key === entry.date,
  );
}

function isEmailSyncForcedSyncTime(date, sub) {
  return normalizeEmailSyncTimes(sub).some(
    (entry) =>
      entry.kind === "window" && isEmailSyncQuietWindowMatch(date, entry),
  );
}

function normalizeIsoDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function intervalScheduleFromMs(value) {
  const ms = normalizeEmailSyncIntervalMs(value);
  if (ms === 0) return { mode: "interval", every: 0, unit: "seconds" };
  if (ms % EMAIL_SYNC_UNITS.hours === 0) {
    return {
      mode: "interval",
      every: ms / EMAIL_SYNC_UNITS.hours,
      unit: "hours",
    };
  }
  if (ms % EMAIL_SYNC_UNITS.minutes === 0) {
    return {
      mode: "interval",
      every: ms / EMAIL_SYNC_UNITS.minutes,
      unit: "minutes",
    };
  }
  return {
    mode: "interval",
    every: Math.ceil(ms / EMAIL_SYNC_UNITS.seconds),
    unit: "seconds",
  };
}

function emailSyncScheduleToMs(schedule) {
  const normalized = normalizeEmailSyncSchedule(schedule);
  if (normalized.mode === "scheduled") {
    const enabled = normalized.schedules.find((sub) =>
      isEmailClockSubIntervalEnabled(sub),
    );
    return enabled ? emailClockSubIntervalMs(enabled) : null;
  }
  if (normalized.mode !== "interval") return null;
  return normalizeEmailSyncIntervalMs(
    normalized.every * EMAIL_SYNC_UNITS[normalized.unit],
  );
}

function prepareEmailSyncScheduleForSave(
  value,
  fallbackIntervalMs = AUTO_EMAIL_SYNC_MS,
  now = new Date(),
  fallbackHolidayCountry = "",
) {
  const schedule = normalizeEmailSyncSchedule(
    value,
    fallbackIntervalMs,
    fallbackHolidayCountry,
  );
  if (schedule.mode !== "scheduled") return schedule;
  // Stamp each Clock sub-schedule with its own anchor time based on its start mode.
  const schedules = schedule.schedules.map((sub) => {
    const startAt = emailClockSubStartAt(sub, now);
    return { ...sub, startAt: startAt.toISOString() };
  });
  return { ...schedule, schedules, ...schedules[0] };
}

function emailClockSubStartAt(sub, now = new Date()) {
  if (sub.startMode === "next_hour") return nextTopOfHour(now);
  if (sub.startMode === "custom_time") return nextEmailClockStartTime(sub, now);
  return now;
}

function nextEmailClockStartTime(sub, now = new Date()) {
  const time = normalizeEmailClockStartTime(sub);
  const next = new Date(now);
  next.setHours(time.hour, time.minute, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next;
}

function nextTopOfHour(from = new Date()) {
  const next = new Date(from);
  next.setMinutes(0, 0, 0);
  if (next <= from) next.setHours(next.getHours() + 1);
  return next;
}

function clampInteger(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, Math.round(numeric)));
}

function isDemoInboxMessage(message) {
  const id = String(message?.id || "");
  const from = String(message?.from || "");
  const adapter = String(message?.adapter || "").toLowerCase();
  const messageId = String(message?.messageId || "");
  if (adapter === "webhook" || messageId.startsWith("adapter:")) return false;
  return id.startsWith("msg-") || /@example\.com\b/i.test(from);
}

function isDemoJob(job) {
  const source = job?.source || {};
  const inboxId = String(source.inboxId || "");
  const from = String(source.from || "");
  const adapter = String(source.adapter || "").toLowerCase();
  const messageId = String(source.messageId || "");
  if (adapter === "webhook" || messageId.startsWith("adapter:")) return false;
  return inboxId.startsWith("msg-") || /@example\.com\b/i.test(from);
}

function enrichJob(job) {
  const recalibrated = recalibrateJobRun(job);
  if (recalibrated.draft) {
    recalibrated.draft = normalizeDraft(recalibrated.draft);
    applyContactIntegrityGuard(recalibrated);
  }
  recalibrated.quoteReadiness = buildQuoteReadiness(recalibrated);
  recalibrated.followUp = buildFollowUpPlan(recalibrated);
  if (recalibrated.status === "approved" && !recalibrated.approvalMode) {
    recalibrated.approvalMode = "manual";
  }
  recalibrated.autoReply =
    recalibrated.autoReply || buildAutoReplyDecision(recalibrated);
  return recalibrated;
}

function normalizeInboxMessage(message) {
  const ruleTriage = triageInboxMessage(message);
  const answeredExternally =
    message.answeredExternally === true || message.status === "answered";
  const status =
    answeredExternally && message.status !== "converted"
      ? "answered"
      : String(message.status || "new");
  return {
    ...message,
    status,
    channel: normalizeAdapterChannel(
      message.channel || (message.messageId ? "email" : "manual"),
    ),
    adapter: message.adapter || (message.messageId ? "gmail" : "local"),
    triage: normalizeStoredTriage(message.triage, ruleTriage),
    answeredExternally,
    answeredAt: normalizeIsoStamp(message.answeredAt) || null,
    externalReply: normalizeExternalReply(message.externalReply),
  };
}

function normalizeExternalReply(reply) {
  if (!reply || typeof reply !== "object") return null;
  return {
    source: String(reply.source || "sent_mail"),
    matchedBy: String(reply.matchedBy || "message_id"),
    at: normalizeIsoStamp(reply.at) || null,
    subject: reply.subject ? String(reply.subject).slice(0, 240) : "",
    from: reply.from ? String(reply.from).slice(0, 240) : "",
    to: reply.to ? String(reply.to).slice(0, 240) : "",
    body: reply.body ? String(reply.body).slice(0, 6000) : "",
  };
}

function mergeExternalReply(previous, next) {
  if (!previous && !next) return null;
  const merged = {};
  for (const source of [previous, next]) {
    if (!source || typeof source !== "object") continue;
    for (const [key, value] of Object.entries(source)) {
      if (value !== null && value !== undefined && value !== "") {
        merged[key] = value;
      }
    }
  }
  return normalizeExternalReply(merged);
}

function normalizeAdapterChannel(value) {
  const channel = String(value || "webhook")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return channel || "webhook";
}

function labelForAdapterChannel(channel) {
  const normalized = normalizeAdapterChannel(channel);
  if (normalized === "webhook") return "Webhook";
  if (normalized === "web_form") return "Web form";
  return normalized
    .split(/[_-]+/)
    .map((part) => (part ? `${part[0].toUpperCase()}${part.slice(1)}` : ""))
    .join(" ");
}

function normalizeStoredTriage(stored, ruleTriage) {
  if (!stored || typeof stored !== "object" || !stored.kind) {
    return {
      ...ruleTriage,
      source: "rules",
      version: "rules-v1",
    };
  }
  return {
    ...ruleTriage,
    ...stored,
    kind: normalizeTriageKind(stored.kind),
    label: String(
      stored.label || ruleTriage.label || labelForTriageKind(stored.kind),
    ),
    confidence: clampConfidence(stored.confidence ?? ruleTriage.confidence),
    reason: String(stored.reason || ruleTriage.reason || "Triage completed."),
    signals: asStringArray(stored.signals).length
      ? asStringArray(stored.signals)
      : asStringArray(ruleTriage.signals),
  };
}

async function applyHybridInboxTriage(state) {
  let changed = false;
  const triaged = [];
  for (const message of state.inbox) {
    const { message: nextMessage, changed: messageChanged } =
      await ensureHybridTriage(message);
    triaged.push(nextMessage);
    changed = changed || messageChanged;
  }
  state.inbox = triaged;
  return changed;
}

async function ensureHybridTriage(message) {
  const ruleTriage = triageInboxMessage(message);
  if (message.triage?.version === HYBRID_TRIAGE_VERSION) {
    if (shouldReplaceWithProtectionTriage(message.triage, ruleTriage)) {
      const triage = buildRuleTriage(
        ruleTriage,
        "Inbox protection rule classified this message without Qwen.",
      );
      return { message: { ...message, triage }, changed: true };
    }
    return { message, changed: false };
  }

  if (isRuleTriageDecisive(ruleTriage) || (!API_KEY && !MOCK_QWEN)) {
    const triage = buildRuleTriage(
      ruleTriage,
      isRuleTriageDecisive(ruleTriage)
        ? "Rule confidence was high enough to classify without Qwen."
        : "Qwen API is not configured.",
    );
    return { message: { ...message, triage }, changed: true };
  }

  try {
    const aiTriage = MOCK_QWEN
      ? createMockAiTriage(message, ruleTriage)
      : await callQwenForInboxTriage(message, ruleTriage);
    const triage = normalizeAiTriage(aiTriage, ruleTriage);
    return { message: { ...message, triage }, changed: true };
  } catch (error) {
    const triage = buildRuleTriage(
      ruleTriage,
      `Qwen triage failed: ${safeErrorMessage(error)}`,
    );
    return { message: { ...message, triage }, changed: true };
  }
}

function buildRuleTriage(ruleTriage, aiReason) {
  return {
    ...ruleTriage,
    source: "rules",
    version: HYBRID_TRIAGE_VERSION,
    checkedAt: new Date().toISOString(),
    aiUsed: false,
    aiReason,
  };
}

function shouldReplaceWithProtectionTriage(stored, ruleTriage) {
  if (!isInboxProtectionTriage(ruleTriage)) return false;
  return (
    stored?.source !== "rules" ||
    stored?.aiUsed ||
    stored?.category !== ruleTriage.category ||
    stored?.label !== ruleTriage.label ||
    stored?.reason !== ruleTriage.reason
  );
}

function isInboxProtectionTriage(triage) {
  return (
    triage?.kind === "non_service" &&
    Number(triage.confidence || 0) >= 0.9 &&
    ["account_alert", "automated_notification", "marketing", "spam"].includes(
      String(triage.category || ""),
    )
  );
}

function isRuleTriageDecisive(triage) {
  if (triage.kind === "non_service" && Number(triage.confidence || 0) >= 0.9)
    return true;
  if (
    triage.kind === "service_request" &&
    Number(triage.confidence || 0) >= 0.9
  )
    return true;
  return false;
}

async function callQwenForInboxTriage(message, ruleTriage) {
  const system = [
    "You are QuotePilot's inbox triage classifier for a small service business.",
    "Classify whether an inbound message should become a quote workflow.",
    "Deterministic inbox-protection rules already handled obvious account alerts, automated notifications, promotional messages, and likely spam before this request.",
    "Use service_request for likely customer requests about quotes, pricing, bookings, repairs, tutoring, websites, tech support, or scheduling.",
    "Use non_service for account alerts, newsletters, security notifications, marketing, receipts, or automated messages that are not asking for a service.",
    "Use needs_review when ambiguous or when a human should inspect before filtering.",
    "Return strict JSON only.",
  ].join(" ");

  return callQwenForJson(
    [
      { role: "system", content: system },
      {
        role: "user",
        content: JSON.stringify({
          from: message.from,
          subject: message.subject,
          body: String(message.body || "").slice(0, 1600),
          ruleTriage,
          requiredJsonShape: {
            kind: "service_request | needs_review | non_service",
            category: "short machine category such as service_request, ambiguous, no_service_request",
            label: "short user-facing label",
            confidence: "number from 0 to 1",
            reason: "one sentence explaining the classification",
            signals: ["short evidence strings"],
          },
        }),
      },
    ],
    { operation: "inbox triage" },
  );
}

function normalizeAiTriage(aiTriage, ruleTriage) {
  const kind = normalizeTriageKind(aiTriage?.kind);
  const confidence = clampConfidence(
    aiTriage?.confidence ?? ruleTriage.confidence,
  );
  return {
    kind,
    category: String(aiTriage?.category || ruleTriage.category || kind),
    label: String(aiTriage?.label || labelForTriageKind(kind)),
    confidence,
    reason: String(
      aiTriage?.reason || ruleTriage.reason || "Qwen classified this message.",
    ),
    signals: asStringArray(aiTriage?.signals).length
      ? asStringArray(aiTriage.signals)
      : asStringArray(ruleTriage.signals),
    source: "qwen",
    model: MODEL,
    version: HYBRID_TRIAGE_VERSION,
    checkedAt: new Date().toISOString(),
    aiUsed: true,
    ruleTriage,
  };
}

function createMockAiTriage(message, ruleTriage) {
  return {
    kind: ruleTriage.kind,
    label: ruleTriage.label,
    confidence: Math.max(0.6, Number(ruleTriage.confidence || 0.7)),
    reason: `Mock Qwen triage agreed with rules: ${ruleTriage.reason}`,
    signals: ruleTriage.signals || [],
  };
}

function normalizeTriageKind(kind) {
  const value = String(kind || "").toLowerCase();
  if (
    value === "service_request" ||
    value === "needs_review" ||
    value === "non_service"
  )
    return value;
  return "needs_review";
}

function labelForTriageKind(kind) {
  const value = normalizeTriageKind(kind);
  if (value === "service_request") return "Service request";
  if (value === "non_service") return "Filtered out";
  return "Needs review";
}

function clampConfidence(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0.5;
  return Math.max(0, Math.min(1, number));
}

function recalibrateJobRun(job) {
  if (
    job?.agentRun &&
    Array.isArray(job.agentRun.tools) &&
    job.agentRun.tools.length
  ) {
    job.agentRun.automationScore = calculateAutomationScore(job.draft || {});
  }
  return job;
}

function applyContactIntegrityGuard(job) {
  const draft = job?.draft;
  if (!draft?.reply || job?.emailDelivery?.sent) return false;

  const hasPhone = Boolean(
    extractPhoneNumber(
      [job.customerMessage, job.source?.from].filter(Boolean).join("\n"),
    ),
  );
  if (hasPhone) return false;

  const originalBody = String(draft.reply.body || "");
  if (!containsUnsupportedPhonePromise(originalBody)) return false;

  const cleanedBody = removeUnsupportedPhonePromises(originalBody);
  const phoneRequest =
    "Please send the best phone number if you would like a pre-arrival call; otherwise we will keep updates in this email thread.";
  draft.reply.body = hasPhoneNumberRequest(cleanedBody)
    ? cleanedBody
    : insertBeforeSignOff(cleanedBody, phoneRequest);

  draft.missingDetails = addUniqueString(
    asStringArray(draft.missingDetails),
    "Customer phone number for any pre-arrival call",
  );
  draft.followUpQuestions = addUniqueString(
    asStringArray(draft.followUpQuestions),
    "What phone number should the technician use if you would like a pre-arrival call?",
  );

  draft.riskAssessment = draft.riskAssessment || {};
  draft.riskAssessment.policyChecks = [
    ...asObjectArray(draft.riskAssessment.policyChecks),
    {
      check: "Contact-channel integrity",
      status: "warn",
      reason:
        "The draft mentioned a call before a phone number was available, so QuotePilot replaced that promise with a phone-number request.",
    },
  ];

  if (draft.serviceOrder?.dispatchReadiness === "ready_to_schedule") {
    draft.serviceOrder.dispatchReadiness = "ready_after_review";
  }

  draft.humanReview = draft.humanReview || {};
  draft.humanReview.risks = addUniqueString(
    asStringArray(draft.humanReview.risks),
    "Do not promise a call before the customer provides a phone number.",
  );
  draft.humanReview.recommendedNextStep =
    "Review the corrected reply and ask for a phone number if a pre-arrival call is needed.";

  if (
    job.agentRun &&
    !asObjectArray(job.agentRun.steps).some(
      (step) => step.name === "Contact-channel integrity guard",
    )
  ) {
    job.agentRun = appendRunStep(job.agentRun, {
      name: "Contact-channel integrity guard",
      kind: "system_gate",
      status: "completed",
      summary:
        "Removed an unsupported phone-call promise from the reply draft.",
      evidence:
        "No usable customer phone number was present in the inquiry or customer contact field.",
    });
  }

  return true;
}

function containsUnsupportedPhonePromise(body) {
  return splitReplySentences(body).some(isUnsupportedPhonePromiseSentence);
}

function removeUnsupportedPhonePromises(body) {
  const paragraphs = String(body || "")
    .split(/\n{2,}/)
    .map((paragraph) =>
      splitReplySentences(paragraph)
        .filter((sentence) => !isUnsupportedPhonePromiseSentence(sentence))
        .join(" ")
        .trim(),
    )
    .filter(Boolean);
  return paragraphs
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function splitReplySentences(text) {
  return String(text || "")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function isUnsupportedPhonePromiseSentence(sentence) {
  const text = String(sentence || "");
  if (hasPhoneNumberRequest(text)) return false;
  return (
    /\b(?:we|we'll|we will|our technician|the technician|technician|our team|the team)\b[^.!?\n]*\b(?:call|phone|sms|text|whatsapp)\b[^.!?\n]*(?:arrival|arrive|visit|appointment|before|ahead)/i.test(
      text,
    ) ||
    /\bquick call before arrival\b/i.test(text) ||
    /\b(?:call|phone|sms|text|whatsapp)\b[^.!?\n]*(?:before|ahead of|prior to)[^.!?\n]*(?:arrival|visit|appointment)/i.test(
      text,
    )
  );
}

function hasPhoneNumberRequest(text) {
  return /\b(?:send|share|confirm|provide)\b[^.!?\n]*(?:phone|mobile|cell|contact)\s+number\b/i.test(
    String(text || ""),
  );
}

function insertBeforeSignOff(body, sentence) {
  const cleanBody = String(body || "").trim();
  const addition = String(sentence || "").trim();
  if (!addition || cleanBody.includes(addition)) return cleanBody;
  const signOff = cleanBody.match(
    /\n\s*(?:best regards|kind regards|regards|thanks|thank you),?\s*\n/i,
  );
  if (!signOff || signOff.index === undefined) {
    return `${cleanBody}\n\n${addition}`.trim();
  }
  const before = cleanBody.slice(0, signOff.index).trim();
  const after = cleanBody.slice(signOff.index).trimStart();
  return `${before}\n\n${addition}\n\n${after}`.trim();
}

function addUniqueString(items, value) {
  const normalized = String(value || "").trim();
  if (!normalized) return items;
  return items.some((item) => item.toLowerCase() === normalized.toLowerCase())
    ? items
    : [...items, normalized];
}

async function saveState(state) {
  await mkdir(dataDir, { recursive: true });
  await writeFile(dataPath, JSON.stringify(state, null, 2), "utf8");
}

async function syncInboxState({ runAutoSend = true } = {}) {
  if (inboxSyncPromise) return inboxSyncPromise;
  inboxSyncPromise = (async () => {
    const state = await loadState();
    const settings = normalizeSettings(state.settings);
    const activeBatchSize = effectiveInboxBatchSize(settings, new Date());
    const { messages, added } = await syncGmailInbox(
      state.inbox,
      state.deletedInboxMessageIds,
      {
        batchSize: activeBatchSize,
      },
    );
    const latestState = await loadState();
    // Per-schedule contact filter: a contact-scoped Clock card only ingests that sender's
    // mail during its allowed window. New messages from a targeted sender outside its window
    // are deferred (left in Gmail, re-offered next sync). Empty-contact schedules are
    // unaffected, so default behavior is unchanged.
    const now = new Date();
    const deferredKeys = new Set(
      added
        .filter(
          (message) =>
            !isInboxMessageAllowedNow(settings, message, now),
        )
        .map((message) => message.messageId || message.id),
    );
    const ingestMessages = deferredKeys.size
      ? messages.filter(
          (message) => !deferredKeys.has(message.messageId || message.id),
        )
      : messages;
    const ingestedAdded = added.length - deferredKeys.size;
    const mergedInbox = mergeInboxMessages(
      latestState.inbox,
      ingestMessages,
    ).filter(
      (message) =>
        !latestState.deletedInboxMessageIds.includes(message.messageId),
    );
    const mergeChanged =
      JSON.stringify(mergedInbox) !== JSON.stringify(latestState.inbox);
    latestState.inbox = mergedInbox;
    const triageChanged = await applyHybridInboxTriage(latestState);
    if (added.length || mergeChanged || triageChanged) {
      await saveState(latestState);
    }
    const autoRun = runAutoSend
      ? await runAlwaysAutoSend({ trigger: "email_sync" })
      : null;
    const finalState = await loadState();
    return {
      added: ingestedAdded,
      deferred: deferredKeys.size,
      batchSize: activeBatchSize,
      messages: finalState.inbox,
      jobs: finalState.jobs,
      autoRun,
    };
  })().finally(() => {
    inboxSyncPromise = null;
  });
  return inboxSyncPromise;
}

function mergeInboxMessages(currentMessages = [], incomingMessages = []) {
  const byKey = new Map();
  for (const message of [...incomingMessages, ...currentMessages]) {
    if (!message) continue;
    const normalized = normalizeInboxMessage(message);
    const key = normalized.messageId
      ? `message:${normalized.messageId}`
      : `id:${normalized.id}`;
    const existing = byKey.get(key);
    byKey.set(key, existing ? mergeInboxMessage(existing, normalized) : normalized);
  }
  return [...byKey.values()].sort(
    (a, b) => new Date(b.receivedAt || 0) - new Date(a.receivedAt || 0),
  );
}

function mergeInboxMessage(previous, next) {
  const merged = { ...previous, ...next };
  const answeredExternally =
    previous.answeredExternally === true || next.answeredExternally === true;
  if (answeredExternally) {
    merged.answeredExternally = true;
    merged.answeredAt = next.answeredAt || previous.answeredAt || null;
    merged.externalReply = mergeExternalReply(previous.externalReply, next.externalReply);
    if (merged.status !== "converted") merged.status = "answered";
  }
  return normalizeInboxMessage(merged);
}

async function ingestAdapterInboxMessage(payload, { runAutoSend = true } = {}) {
  const state = await loadState();
  const message = normalizeAdapterInboxPayload(payload);
  if (state.deletedInboxMessageIds.includes(message.messageId)) {
    return {
      added: 0,
      ignored: true,
      reason: "Message was previously dismissed.",
      message,
      messages: state.inbox,
      autoRun: null,
    };
  }

  const existing = state.inbox.find(
    (item) => item.messageId === message.messageId || item.id === message.id,
  );
  if (existing) {
    return {
      added: 0,
      duplicate: true,
      message: existing,
      messages: state.inbox,
      autoRun: null,
    };
  }

  state.inbox = [message, ...state.inbox]
    .map(normalizeInboxMessage)
    .sort((a, b) => new Date(b.receivedAt || 0) - new Date(a.receivedAt || 0));
  const triageChanged = await applyHybridInboxTriage(state);
  await saveState(state);
  const autoRun = runAutoSend
    ? await runAlwaysAutoSend({ trigger: `${message.channel}_adapter` })
    : null;
  const latestState = await loadState();
  return {
    added: 1,
    ignored: false,
    duplicate: false,
    message:
      latestState.inbox.find((item) => item.messageId === message.messageId) ||
      message,
    messages: latestState.inbox,
    jobs: latestState.jobs,
    triageChanged,
    autoRun,
  };
}

function normalizeAdapterInboxPayload(payload = {}) {
  const source = payload && typeof payload === "object" ? payload : {};
  const channel = normalizeAdapterChannel(
    source.channel || source.platform || source.source || "webhook",
  );
  const body = String(
    source.body ?? source.message ?? source.text ?? source.content ?? "",
  )
    .trim()
    .slice(0, 4000);
  if (body.length < 3) {
    throw Object.assign(new Error("Adapter message body is required."), {
      statusCode: 400,
    });
  }

  const customer =
    source.customer && typeof source.customer === "object"
      ? source.customer
      : {};
  const from = String(
    source.from ||
      source.sender ||
      customer.email ||
      customer.phone ||
      customer.name ||
      labelForAdapterChannel(channel),
  )
    .trim()
    .slice(0, 220);
  const subject = String(
    source.subject || `${labelForAdapterChannel(channel)} request`,
  )
    .trim()
    .slice(0, 180);
  const receivedAt =
    normalizeAdapterDate(
      source.receivedAt || source.timestamp || source.date,
    ) || new Date().toISOString();
  const externalId = String(
    source.externalId || source.messageId || source.id || "",
  ).trim();
  const messageId = `adapter:${channel}:${externalId || hashAdapterPayload({ channel, from, subject, body, receivedAt })}`;
  return {
    id: adapterInboxId(messageId),
    status: "new",
    channel,
    adapter: "webhook",
    from,
    subject,
    receivedAt,
    body,
    messageId,
    replyTo:
      String(source.replyTo || source.reply_to || "")
        .trim()
        .slice(0, 220) || null,
    sourceUrl:
      String(source.url || source.sourceUrl || "")
        .trim()
        .slice(0, 500) || null,
    metadata: sanitizeAdapterMetadata(source.metadata),
    replyCapabilities: normalizeReplyCapabilities(
      source.replyCapabilities || source.reply_capabilities,
    ),
    triage: triageInboxMessage({ from, subject, body }),
  };
}

function normalizeAdapterDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function adapterInboxId(messageId) {
  const hash = crypto
    .createHash("sha1")
    .update(String(messageId))
    .digest("hex")
    .slice(0, 20);
  return `adapter-${hash}`;
}

function hashAdapterPayload(value) {
  return crypto
    .createHash("sha1")
    .update(JSON.stringify(value))
    .digest("hex")
    .slice(0, 28);
}

function sanitizeAdapterMetadata(metadata) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
    return {};
  return Object.fromEntries(
    Object.entries(metadata)
      .slice(0, 20)
      .map(([key, value]) => [
        String(key).slice(0, 60),
        String(value ?? "").slice(0, 300),
      ]),
  );
}

function normalizeReplyCapabilities(value) {
  const items = Array.isArray(value) ? value : [];
  return [
    ...new Set(
      items.map((item) => normalizeAdapterChannel(item)).filter(Boolean),
    ),
  ].slice(0, 8);
}

function assertAdapterWebhookAuthorized(req) {
  const expected = String(
    process.env.QUOTEPILOT_WEBHOOK_TOKEN ||
      process.env.CHANNEL_WEBHOOK_TOKEN ||
      "",
  ).trim();
  if (!expected) return;
  const auth = String(req.headers.authorization || "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  const headerToken = String(req.headers["x-quotepilot-token"] || "").trim();
  if (auth !== expected && headerToken !== expected) {
    throw Object.assign(new Error("Adapter webhook token is invalid."), {
      statusCode: 401,
    });
  }
}

async function runAlwaysAutoSend({ trigger = "manual" } = {}) {
  if (alwaysAutoSendPromise) return alwaysAutoSendPromise;
  alwaysAutoSendPromise = (async () => {
    const startState = await loadState();
    const settings = normalizeSettings(startState.settings);
    // Run when the global mode is Always, or when a reply-send window can force Always right
    // now. Per-message effectiveReplyMode still decides which messages actually auto-send.
    if (settings.autoReplyMode !== "always" && !hasWindowedAlways(settings)) {
      return {
        trigger,
        mode: settings.autoReplyMode,
        processed: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        results: [],
      };
    }

    const triageChanged = await applyHybridInboxTriage(startState);
    if (triageChanged) await saveState(startState);

    const candidates = startState.inbox
      .filter((message) =>
        shouldAutoProcessInboxMessage(message, startState.jobs),
      )
      .slice()
      .sort(
        (a, b) => new Date(a.receivedAt || 0) - new Date(b.receivedAt || 0),
      );

    const results = [];
    for (const candidate of candidates) {
      const result = await autoProcessInboxMessage(candidate.id, trigger);
      results.push(result);
    }

    const processed = results.filter(
      (item) => item.status === "processed",
    ).length;
    const sent = results.filter((item) => item.sent).length;
    const failed = results.filter(
      (item) => item.status === "processed" && !item.sent,
    ).length;
    const skipped = results.filter((item) => item.status === "skipped").length;
    return {
      trigger,
      mode: "always",
      processed,
      sent,
      failed,
      skipped,
      results,
    };
  })().finally(() => {
    alwaysAutoSendPromise = null;
  });
  return alwaysAutoSendPromise;
}

function shouldAutoProcessInboxMessage(message, jobs = []) {
  const triage = message.triage?.kind
    ? message.triage
    : triageInboxMessage(message);
  if (triage.kind !== "service_request") return false;
  if (message.status !== "converted") return true;
  const linkedJob = jobs.find((job) => job.id === message.convertedJobId);
  return Boolean(linkedJob && !linkedJob.emailDelivery?.sent);
}

async function autoProcessInboxMessage(messageId, trigger) {
  const state = await loadState();
  const settings = normalizeSettings(state.settings);

  const message = state.inbox.find((item) => item.id === messageId);
  if (!message)
    return {
      messageId,
      status: "skipped",
      reason: "Message no longer exists.",
    };

  // Effective mode depends on the recipient + current time (windowed reply mode).
  if (effectiveReplyMode(settings, message.from, new Date()) !== "always") {
    return {
      messageId,
      status: "skipped",
      reason: "Always auto-send is not active for this message right now.",
    };
  }

  const triage = message.triage?.kind
    ? message.triage
    : triageInboxMessage(message);
  if (triage.kind !== "service_request") {
    return {
      messageId,
      status: "skipped",
      reason: `Triage is ${triage.kind}; only service requests auto-send.`,
    };
  }

  if (message.status === "converted" && message.convertedJobId) {
    const job = state.jobs.find((item) => item.id === message.convertedJobId);
    if (!job)
      return {
        messageId,
        status: "skipped",
        reason: "Linked workflow was not found.",
      };
    if (job.emailDelivery?.sent)
      return {
        messageId,
        jobId: job.id,
        status: "skipped",
        sent: true,
        reason: "Already sent.",
      };

    job.autoReply = buildAutoReplyDecision(job, settings);
    if (!job.autoReply.eligible) {
      await saveState(state);
      return {
        messageId,
        jobId: job.id,
        status: "skipped",
        reason: job.autoReply.reasons?.[0] || "Auto-send is not eligible.",
      };
    }
    await approveJob(job, { automatic: true });
    job.agentRun = appendRunStep(job.agentRun, {
      name: "Request autopilot",
      kind: "system_gate",
      status: "completed",
      summary: `Always mode processed this existing workflow from ${trigger}.`,
      evidence:
        "The workflow was already linked to an inbox request, so QuotePilot sent it without another manual click.",
    });
    await saveState(state);
    return {
      messageId,
      jobId: job.id,
      status: "processed",
      sent: Boolean(job.emailDelivery?.sent),
      delivery: job.emailDelivery || null,
    };
  }

  const job = await createDraft({
    customerMessage: formatInboxMessage(message),
    businessProfile: settings.businessProfile,
    priceBookText: settings.priceBookText,
    source: inboxMessageSource(message),
  });

  const latestState = await loadState();
  const latestMessage = latestState.inbox.find(
    (item) => item.id === message.id,
  );
  if (latestMessage) {
    latestMessage.status = "converted";
    latestMessage.convertedJobId = job.id;
    latestMessage.convertedAt = new Date().toISOString();
    latestMessage.autoProcessedAt = new Date().toISOString();
  }
  await saveState(latestState);

  return {
    messageId,
    jobId: job.id,
    status: "processed",
    sent: Boolean(job.emailDelivery?.sent),
    delivery: job.emailDelivery || null,
  };
}

function inboxMessageSource(message) {
  const adapter = message.adapter || (message.messageId ? "gmail" : "local");
  return {
    type:
      adapter === "webhook"
        ? "webhook"
        : message.messageId
          ? "email"
          : "simulated_email",
    adapter,
    inboxId: message.id,
    channel: message.channel,
    from: message.from,
    subject: message.subject,
    receivedAt: message.receivedAt,
    messageId: message.messageId || null,
    sourceUrl: message.sourceUrl || null,
    replyCapabilities: message.replyCapabilities || [],
  };
}

function normalizeDraftSource(source) {
  if (!source || typeof source !== "object") return null;
  const attachment =
    source.attachment && typeof source.attachment === "object"
      ? {
          name: String(source.attachment.name || "").slice(0, 180),
          format: String(source.attachment.format || "").slice(0, 40),
          characters: Math.max(
            0,
            Math.min(
              MANUAL_ATTACHMENT_MAX_TEXT,
              Number(source.attachment.characters || 0),
            ),
          ),
          textIncluded: source.attachment.textIncluded === true,
        }
      : null;
  return {
    type: String(source.type || "manual_intake").slice(0, 60),
    channel: String(source.channel || "").slice(0, 120),
    from: String(source.from || source.contact || "").slice(0, 240),
    contact: String(source.contact || "").slice(0, 240),
    location: String(source.location || "").slice(0, 180),
    timing: String(source.timing || "").slice(0, 180),
    attachment,
  };
}

async function isEmailAutoSyncEnabled() {
  const state = await loadState();
  return normalizeSettings(state.settings).emailAutoSyncEnabled;
}

async function getEmailAutoSyncSettings() {
  const state = await loadState();
  const settings = normalizeSettings(state.settings);
  return {
    enabled: settings.emailAutoSyncEnabled,
    schedule: settings.emailAutoSyncSchedule,
    intervalMs: settings.emailAutoSyncIntervalMs,
    batchSize: settings.inboxSyncBatchSize,
  };
}

function startBackgroundEmailSync() {
  if (!isEmailConfigured()) return;

  const sync = async ({ force = false } = {}) => {
    if (backgroundEmailSyncRunning) return;
    try {
      const settings = await getEmailAutoSyncSettings();
      if (!settings.enabled) return;
      const now = new Date();
      if (
        !force &&
        !shouldRunEmailSyncSchedule(
          settings.schedule,
          lastBackgroundEmailSyncAt,
          now,
        )
      )
        return;
      backgroundEmailSyncRunning = true;
      const result = await syncInboxState();
      if (result.added) {
        console.log(`Inbox auto-sync added ${result.added} message(s).`);
      }
    } catch (error) {
      console.warn(`Inbox auto-sync failed: ${error.message}`);
    } finally {
      if (backgroundEmailSyncRunning) {
        lastBackgroundEmailSyncAt = Date.now();
        backgroundEmailSyncRunning = false;
      }
    }
  };

  setTimeout(() => sync({ force: true }), 2_000);
  const interval = setInterval(sync, BACKGROUND_EMAIL_SYNC_TICK_MS);
  interval.unref?.();
}

let scheduledSendRunning = false;

// Sends an approved reply now and records the outcome. Shared by approval-time immediate
// sends (via approveJob's own block), the scheduled-send dispatcher, and the manual
// "send now" path so delivery and run-step logging stay consistent.
async function deliverJobReply(job, { trigger = "approval" } = {}) {
  const recipient = job.source?.from || job.draft?.customer?.contact || "";
  const delivery = await sendReplyEmail({
    to: recipient,
    subject: job.draft?.reply?.subject,
    body: job.draft?.reply?.body,
    inReplyTo: job.source?.messageId || null,
  });
  job.emailDelivery = delivery;
  job.scheduledSendAt = null;
  job.agentRun = appendRunStep(
    job.agentRun,
    delivery.sent
      ? {
          name: "Customer reply sent",
          kind: "action",
          status: "completed",
          summary: `Reply emailed to ${delivery.to} (${trigger}).`,
          evidence: `Sent from ${emailUser()} via the connected email SMTP adapter.`,
        }
      : {
          name: "Customer reply not sent",
          kind: "action",
          status: "needs_review",
          summary: `Reply was not emailed: ${delivery.reason || delivery.error || "unknown reason"}.`,
          evidence:
            "The send time arrived; email delivery was skipped or failed.",
        },
  );
  if (job.autoReply) job.autoReply.delivery = job.emailDelivery;
  return delivery;
}

// Releases approved replies whose scheduled send time has arrived. Single-flight so a slow
// SMTP send does not overlap the next tick.
async function dispatchScheduledSends() {
  if (!isEmailConfigured() || scheduledSendRunning) return;
  scheduledSendRunning = true;
  try {
    const state = await loadState();
    // While reply sending is paused, hold everything - release nothing until resumed.
    if (normalizeSettings(state.settings).replySendingPaused) return;
    const now = Date.now();
    let changed = false;
    for (const job of state.jobs) {
      if (job.status !== "approved") continue;
      if (job.emailDelivery?.sent) continue;
      if (!job.scheduledSendAt) continue;
      if (new Date(job.scheduledSendAt).getTime() > now) continue;
      await deliverJobReply(job, { trigger: "scheduled send" });
      job.updatedAt = new Date().toISOString();
      enrichJob(job);
      changed = true;
    }
    if (changed) await saveState(state);
  } catch (error) {
    console.warn(`Scheduled send dispatch failed: ${error.message}`);
  } finally {
    scheduledSendRunning = false;
  }
}

function startScheduledSendDispatcher() {
  if (!isEmailConfigured()) return;
  const tick = () => {
    dispatchScheduledSends().catch((error) =>
      console.warn(`Scheduled send dispatch failed: ${error.message}`),
    );
  };
  setTimeout(tick, 5_000);
  const interval = setInterval(tick, SCHEDULED_SEND_TICK_MS);
  interval.unref?.();
}

function shouldRunEmailSyncSchedule(schedule, lastRunAt, now = new Date()) {
  const normalized = normalizeEmailSyncSchedule(schedule);
  const last = Number(lastRunAt || 0);
  if (normalized.mode === "interval") {
    return now.getTime() - last >= emailSyncScheduleToMs(normalized);
  }
  if (normalized.mode === "scheduled") {
    const dueAt = mostRecentScheduledSyncAt(normalized, now);
    if (!dueAt) return false;
    const dueTime = dueAt.getTime();
    const graceMs = Math.max(MIN_EMAIL_SYNC_MS * 4, 60_000);
    return dueTime > last && now.getTime() - dueTime <= graceMs;
  }

  const dueAt = mostRecentHourlySyncAt(normalized, now);
  if (!dueAt) return false;
  const dueTime = dueAt.getTime();
  const graceMs = Math.max(MIN_EMAIL_SYNC_MS * 4, 60_000);
  return dueTime > last && now.getTime() - dueTime <= graceMs;
}

function mostRecentScheduledSyncAt(schedule, now = new Date()) {
  const normalized = normalizeEmailSyncSchedule(schedule);
  if (normalized.mode !== "scheduled") return null;
  let best = null;
  for (const sub of normalized.schedules) {
    best = laterDate(best, mostRecentClockSubEmailSyncAt(sub, now));
  }
  return best;
}

function mostRecentClockSubEmailSyncAt(sub, now = new Date()) {
  return laterDate(
    mostRecentIntervalSubEmailSyncAt(sub, now),
    mostRecentExplicitSubEmailSyncAt(sub, now),
  );
}

function emailClockSubIntervalMs(sub) {
  if (!isEmailClockSubIntervalEnabled(sub)) return null;
  return normalizeEmailSyncIntervalMs(
    Number(sub.every) * EMAIL_SYNC_UNITS[sub.unit || "minutes"],
  );
}

function mostRecentIntervalSubEmailSyncAt(sub, now = new Date()) {
  const startAt = new Date(sub.startAt);
  if (Number.isNaN(startAt.getTime()) || now < startAt) return null;
  const intervalMs = emailClockSubIntervalMs(sub);
  if (intervalMs === null) return null;
  if (intervalMs === 0)
    return isEmailClockSubAllowed(now, sub) ? new Date(now) : null;
  const steps = Math.floor((now.getTime() - startAt.getTime()) / intervalMs);
  const maxLookback = Math.min(
    steps,
    Math.ceil((48 * 60 * 60 * 1000) / intervalMs) + 2,
  );
  for (let offset = 0; offset <= maxLookback; offset += 1) {
    const candidate = new Date(
      startAt.getTime() + (steps - offset) * intervalMs,
    );
    if (candidate <= now && isEmailClockSubAllowed(candidate, sub))
      return candidate;
  }
  return null;
}

// Single "sync at" times always fire, regardless of the active window or pauses, but still
// respect date rules. Range entries instead force-allow the interval (see isEmailClockSubAllowed).
function mostRecentExplicitSubEmailSyncAt(sub, now = new Date()) {
  const times = normalizeEmailSyncTimes(sub).filter(
    (entry) => entry.kind === "time",
  );
  let best = null;
  for (const time of times) {
    for (let day = 0; day <= 1; day += 1) {
      const candidate = new Date(now);
      candidate.setDate(now.getDate() - day);
      candidate.setHours(time.hour, time.minute, 0, 0);
      if (
        candidate.getTime() <= now.getTime() &&
        isEmailClockSubDateAllowed(candidate, sub)
      ) {
        best = laterDate(best, candidate);
        break;
      }
    }
  }
  return best;
}

function isEmailClockSubDateAllowed(date, sub) {
  const key = emailLocalDateKey(date);
  const dates = normalizeEmailSyncDates(sub);
  if (dates.length && !emailDateEntriesMatchKey(dates, key)) return false;
  const skipDates = normalizeEmailSyncDates(sub, "skipDates");
  if (emailDateEntriesMatchKey(skipDates, key)) return false;
  const from = normalizeEmailDateKey(sub.dateFrom);
  const to = normalizeEmailDateKey(sub.dateTo);
  if (from && key < from) return false;
  if (to && key > to) return false;
  const days = normalizeEmailDaysOfWeek(sub.daysOfWeek);
  if (days.length && !days.includes(date.getDay())) return false;
  const mode = normalizeEmailHolidayMode(sub.holidayMode);
  if (mode !== "ignore") {
    const country = normalizeCountryCode(sub.holidayCountry);
    const holidays = country
      ? activeHolidayKeySetForCountry(country)
      : new Set();
    if (holidays.size) {
      const selection = selectedEmailHolidayNames(sub.holidaySelection);
      const names = activeHolidayNameMapForCountry(country);
      const name = names[key];
      // Empty selections keep backward compatibility as "all holidays"; the
      // explicit sentinel represents an operator deliberately deselecting all.
      const applies =
        holidays.has(key) &&
        !hasExplicitNoEmailHolidaySelection(sub.holidaySelection) &&
        (!selection.length || selection.includes(name));
      if (mode === "skip" && applies) return false;
      if (mode === "only" && !applies) return false;
    }
  }
  return true;
}

function isEmailClockSubAllowed(date, sub) {
  if (!isEmailClockSubDateAllowed(date, sub)) return false;
  if (isEmailSyncForcedSyncTime(date, sub)) return true;
  if (isEmailSyncQuietTime(date, sub)) return false;
  if (sub.window === "all_day") return true;
  return isEmailSyncHourIncluded(date.getHours(), sub.startHour, sub.endHour);
}

function laterDate(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return a.getTime() >= b.getTime() ? a : b;
}

function isEmailSyncQuietTime(date, schedule) {
  const quietWindows = normalizeEmailSyncQuietWindows(schedule);
  return quietWindows.some((window) =>
    isEmailSyncQuietWindowMatch(date, window),
  );
}

function isEmailSyncQuietWindowMatch(date, window) {
  const minuteOfDay = date.getHours() * 60 + date.getMinutes();
  if (window.kind === "time")
    return minuteOfDay === window.hour * 60 + window.minute;
  const startMinute = window.startHour * 60 + window.startMinute;
  const endMinute = window.endHour * 60 + window.endMinute;
  if (startMinute === endMinute) return minuteOfDay === startMinute;
  if (startMinute <= endMinute)
    return minuteOfDay >= startMinute && minuteOfDay <= endMinute;
  return minuteOfDay >= startMinute || minuteOfDay <= endMinute;
}

function mostRecentHourlySyncAt(schedule, now = new Date()) {
  const normalized = normalizeEmailSyncSchedule(schedule);
  if (normalized.mode !== "hourly") return null;
  for (let offset = 0; offset < 48; offset += 1) {
    const candidate = new Date(now);
    candidate.setHours(now.getHours() - offset, normalized.minute, 0, 0);
    if (candidate > now) continue;
    if (
      isEmailSyncHourIncluded(
        candidate.getHours(),
        normalized.startHour,
        normalized.endHour,
      ) &&
      !isEmailSyncQuietTime(candidate, normalized)
    ) {
      return candidate;
    }
  }
  return null;
}

function isEmailSyncHourIncluded(hour, startHour, endHour) {
  if (startHour <= endHour) return hour >= startHour && hour <= endHour;
  return hour >= startHour || hour <= endHour;
}

function getRecentContext(jobs) {
  return jobs.slice(0, 5).map((job) => ({
    id: job.id,
    status: job.status,
    createdAt: job.createdAt,
    customer: job.draft?.customer || {},
    jobSummary: job.draft?.job?.summary || "",
    factsRemembered: job.draft?.memoryUpdate?.factsToRemember || [],
  }));
}

async function createDraft({
  customerMessage,
  businessProfile,
  priceBookText,
  qwenContext,
  source = null,
}) {
  const startedAt = new Date();
  const state = await loadState();
  const settings = normalizeSettings(state.settings);
  const effectiveBusinessProfile = String(
    businessProfile || settings.businessProfile || "",
  ).trim();
  const effectivePriceBookText = String(
    priceBookText || settings.priceBookText || "",
  ).trim();
  const effectiveQwenContext = String(
    qwenContext ?? settings.qwenContext ?? "",
  ).trim();
  const operationalContext = buildOperationalContext(
    state.jobs,
    customerMessage,
    effectivePriceBookText,
  );
  const draft = MOCK_QWEN
    ? createMockDraft({
        customerMessage,
        priceBookText: effectivePriceBookText,
      })
    : await callQwenForDraft({
        customerMessage,
        businessProfile: effectiveBusinessProfile,
        priceBookText: effectivePriceBookText,
        operationalContext,
        additionalContext: effectiveQwenContext,
      });
  const normalizedDraft = normalizeDraft(draft);
  const completedAt = new Date();

  const job = {
    id: crypto.randomUUID(),
    createdAt: completedAt.toISOString(),
    updatedAt: completedAt.toISOString(),
    status: "needs_review",
    source,
    customerMessage,
    businessProfile: effectiveBusinessProfile,
    priceBookText: effectivePriceBookText,
    operationalContext: summarizeOperationalContext(operationalContext),
    agentRun: buildAgentRun({
      draft: normalizedDraft,
      operationalContext,
      startedAt,
      completedAt,
      model: MODEL,
    }),
    draft: normalizedDraft,
    revisionNotes: [],
  };

  enrichJob(job);
  job.autoReply = buildAutoReplyDecision(job, settings);
  if (job.autoReply.eligible) {
    await approveJob(job, { automatic: true });
  }
  state.jobs.unshift(job);
  await saveState(state);
  return job;
}

async function reviseDraft(id, notes) {
  const state = await loadState();
  const job = state.jobs.find((item) => item.id === id);
  if (!job) {
    throw Object.assign(new Error("Job not found."), { statusCode: 404 });
  }

  const draft = MOCK_QWEN
    ? createMockRevision(job, notes)
    : await callQwenForRevision(job, notes);

  job.draft = normalizeDraft(draft);
  job.status = "needs_review";
  job.approvedAt = null;
  job.emailDelivery = null;
  job.followUp = null;
  job.approvalMode = null;
  job.autoReply = null;
  job.revisionNotes.push({ notes, createdAt: new Date().toISOString() });
  job.updatedAt = new Date().toISOString();
  job.agentRun = appendRunStep(job.agentRun, {
    name: "Human-guided revision",
    kind: "human_checkpoint",
    status: "completed",
    summary: `Reviewer requested: ${notes}`,
    evidence:
      "Qwen regenerated the customer reply and quote package from reviewer notes.",
  });
  enrichJob(job);
  await saveState(state);
  return job;
}

async function approveDraft(id) {
  const state = await loadState();
  const job = state.jobs.find((item) => item.id === id);
  if (!job) {
    throw Object.assign(new Error("Job not found."), { statusCode: 404 });
  }

  await approveJob(job, { automatic: false });
  await saveState(state);
  return job;
}

// Per-message scheduled send: an operator picks when a reply should go out (or clears it).
// Works whether or not the job is approved yet; approveJob honors the chosen time, and an
// already-approved-but-unsent reply is rescheduled (or sent now when cleared or past due).
async function scheduleJobSend(id, scheduledSendAtInput) {
  const state = await loadState();
  const job = state.jobs.find((item) => item.id === id);
  if (!job) {
    throw Object.assign(new Error("Job not found."), { statusCode: 404 });
  }
  if (job.emailDelivery?.sent) {
    throw Object.assign(
      new Error("This reply was already sent and cannot be rescheduled."),
      { statusCode: 400 },
    );
  }
  const when = normalizeIsoDate(scheduledSendAtInput);
  job.scheduledSendAt = when;
  job.scheduledSendSource = when ? "manual" : null;
  job.updatedAt = new Date().toISOString();

  if (job.status === "approved") {
    if (when && new Date(when).getTime() > Date.now() + 1000) {
      const recipient = job.source?.from || job.draft?.customer?.contact || "";
      job.emailDelivery = {
        sent: false,
        scheduled: true,
        scheduledFor: when,
        to: extractEmailAddress(recipient) || recipient || null,
        reason: `Scheduled to send at ${formatSendStamp(when)}.`,
      };
      job.agentRun = appendRunStep(job.agentRun, {
        name: "Customer reply rescheduled",
        kind: "action",
        status: "completed",
        summary: `Reply scheduled to send at ${formatSendStamp(when)}.`,
        evidence: "An operator chose this send time for the message.",
      });
    } else if (isEmailConfigured()) {
      await deliverJobReply(job, { trigger: "manual send" });
    }
  }

  enrichJob(job);
  await saveState(state);
  return job;
}

async function approveJob(job, { automatic = false } = {}) {
  const autoDecision = automatic ? job.autoReply : null;
  const alreadyApproved = job.status === "approved";
  job.status = "approved";
  job.approvalMode = automatic ? "auto" : "manual";
  job.approvedAt = job.approvedAt || new Date().toISOString();
  job.updatedAt = new Date().toISOString();

  if (!alreadyApproved) {
    const autoMode = normalizeAutoReplyMode(autoDecision?.mode);
    job.agentRun = appendRunStep(job.agentRun, {
      name: automatic
        ? autoMode === "always"
          ? "Always auto-send mode"
          : "Guarded auto-send gate"
        : "Approval gate",
      kind: automatic ? "system_gate" : "human_checkpoint",
      status: "completed",
      summary: automatic
        ? autoMode === "always"
          ? "QuotePilot auto-approved and sent the drafted reply because always auto-send mode was enabled."
          : "QuotePilot auto-approved a low-risk ready-to-quote reply after all safety gates passed."
        : "Human reviewer approved the quote package.",
      evidence: automatic
        ? autoMode === "always"
          ? "Always auto-send bypasses quote eligibility gates but still requires a configured sending connector and a valid customer recipient."
          : "Auto-send requires a configured mailbox, real customer email, ready-to-quote status, high readiness, low risk, priced line items, and no missing details, blockers, or policy warnings."
        : "The workflow completed after manual approval.",
    });
  }

  if (isEmailConfigured() && !job.emailDelivery?.sent) {
    const autoMode = normalizeAutoReplyMode(autoDecision?.mode);
    const activeSettings = normalizeSettings((await loadState()).settings);
    const paused = activeSettings.replySendingPaused === true;
    const sendAt = resolveJobSendAt(job, activeSettings, new Date());
    // When reply sending is paused, hold every reply (release time = now) until resumed; the
    // dispatcher skips while paused. Otherwise hold only if a schedule defers the send.
    const holdUntil = paused
      ? new Date(Math.max(sendAt.getTime(), Date.now()))
      : sendAt;
    if (paused || holdUntil.getTime() > Date.now() + 1000) {
      job.scheduledSendAt = holdUntil.toISOString();
      if (!job.scheduledSendSource)
        job.scheduledSendSource = paused ? "paused" : "schedule";
      const recipient = job.source?.from || job.draft?.customer?.contact || "";
      job.emailDelivery = {
        sent: false,
        scheduled: true,
        paused,
        scheduledFor: job.scheduledSendAt,
        to: extractEmailAddress(recipient) || recipient || null,
        reason: paused
          ? "Reply sending is paused; this reply is held until you resume."
          : `Scheduled to send at ${formatSendStamp(job.scheduledSendAt)}.`,
      };
      job.agentRun = appendRunStep(job.agentRun, {
        name: paused
          ? "Customer reply held (sending paused)"
          : "Customer reply scheduled",
        kind: "action",
        status: "completed",
        summary: paused
          ? "Reply held because reply sending is paused."
          : `Reply scheduled to send at ${formatSendStamp(job.scheduledSendAt)}.`,
        evidence: paused
          ? "Resume reply sending to release held replies."
          : job.scheduledSendSource === "manual"
            ? "An operator chose this send time for the message."
            : "A send schedule for this customer deferred delivery to its next allowed window.",
      });
    } else {
      job.scheduledSendAt = null;
      const delivery = await sendReplyEmail({
        to: job.source?.from || job.draft?.customer?.contact || "",
        subject: job.draft?.reply?.subject,
        body: job.draft?.reply?.body,
        inReplyTo: job.source?.messageId || null,
      });
      job.emailDelivery = delivery;
      job.agentRun = appendRunStep(
        job.agentRun,
        delivery.sent
          ? {
              name: "Customer reply sent",
              kind: "action",
              status: "completed",
              summary: `Reply emailed to ${delivery.to}.`,
              evidence: `Sent from ${emailUser()} via the connected email SMTP adapter after ${automatic ? (autoMode === "always" ? "always auto-send" : "guarded auto-approval") : "approval"}.`,
            }
          : {
              name: "Customer reply not sent",
              kind: "action",
              status: "needs_review",
              summary: `Reply was not emailed: ${delivery.reason || delivery.error || "unknown reason"}.`,
              evidence:
                "Approval succeeded; email delivery was skipped or failed.",
            },
      );
    }
  }

  enrichJob(job);
  job.autoReply = automatic
    ? {
        ...(autoDecision || {}),
        enabled: true,
        eligible: true,
        applied: true,
        appliedAt: job.approvedAt,
        delivery: job.emailDelivery || null,
        reasons: [
          normalizeAutoReplyMode(autoDecision?.mode) === "always"
            ? "Always auto-send was enabled and basic delivery checks passed."
            : "All guarded auto-send checks passed.",
        ],
      }
    : buildAutoReplyDecision(job);
  return job;
}

async function completeFollowUp(id) {
  const state = await loadState();
  const job = state.jobs.find((item) => item.id === id);
  if (!job) {
    throw Object.assign(new Error("Job not found."), { statusCode: 404 });
  }
  if (job.status !== "approved") {
    throw Object.assign(
      new Error("Approve the quote before completing follow-up."),
      { statusCode: 400 },
    );
  }

  const completedAt = new Date().toISOString();
  job.followUp = {
    ...buildFollowUpPlan(job),
    status: "done",
    label: "Follow-up done",
    completedAt,
    nextAction: "No follow-up action is currently due.",
  };
  job.updatedAt = completedAt;
  job.agentRun = appendRunStep(job.agentRun, {
    name: "Follow-up marked done",
    kind: "human_checkpoint",
    status: "completed",
    summary:
      "Reviewer completed or dismissed the scheduled customer follow-up.",
    evidence: "QuotePilot tracked the post-quote follow-up state.",
  });
  enrichJob(job);
  await saveState(state);
  return job;
}

async function deleteJobs({ ids = [], all = false }) {
  const state = await loadState();
  const deleteIds = all ? state.jobs.map((job) => job.id) : asStringArray(ids);
  const idSet = new Set(deleteIds);
  if (!all && !idSet.size) {
    throw Object.assign(new Error("Select at least one quote to delete."), {
      statusCode: 400,
    });
  }

  const before = state.jobs.length;
  state.jobs = state.jobs.filter((job) => !idSet.has(job.id));
  const deleted = before - state.jobs.length;

  state.inbox = state.inbox.map((message) => {
    if (!idSet.has(message.convertedJobId)) return message;
    const restored = { ...message, status: "new" };
    delete restored.convertedJobId;
    delete restored.convertedAt;
    return restored;
  });

  await saveState(state);
  return { deleted, jobs: state.jobs, messages: state.inbox };
}

function rememberDeletedInboxMessages(state, messages) {
  const existingIds = new Set(asStringArray(state.deletedInboxMessageIds));
  const snapshots = Array.isArray(state.deletedInboxMessages)
    ? state.deletedInboxMessages.map(normalizeDeletedInboxSnapshot).filter(Boolean)
    : [];
  const byMessageId = new Map(snapshots.map((snap) => [snap.messageId, snap]));
  const now = new Date().toISOString();
  for (const message of messages) {
    if (!message?.messageId) continue;
    const messageId = String(message.messageId);
    existingIds.add(messageId);
    // Keep a snapshot so the restore UI can list what was removed (latest wins).
    byMessageId.set(
      messageId,
      normalizeDeletedInboxSnapshot({
        messageId,
        id: message.id,
        from: message.from,
        subject: message.subject,
        channel: message.channel,
        receivedAt: message.receivedAt,
        deletedAt: now,
      }),
    );
  }
  state.deletedInboxMessageIds = [...existingIds];
  state.deletedInboxMessages = [...byMessageId.values()].sort(
    (a, b) => new Date(b.receivedAt || 0) - new Date(a.receivedAt || 0),
  );
  return state.deletedInboxMessageIds.length;
}

// Stop suppressing the chosen dismissed messages so the next sync can pull them back from the
// real mailbox. Selection can be specific messageIds, everything, a received-date range, or a
// single calendar day. Returns how many suppressions were lifted.
async function restoreDeletedInboxMessages({
  messageIds = [],
  all = false,
  from = null,
  to = null,
  at = null,
  onDate = null,
} = {}) {
  const state = await loadState();
  const snapshots = Array.isArray(state.deletedInboxMessages)
    ? state.deletedInboxMessages.map(normalizeDeletedInboxSnapshot).filter(Boolean)
    : [];
  const suppressed = new Set(asStringArray(state.deletedInboxMessageIds));
  if (all) {
    const restored = suppressed.size || snapshots.length;
    state.deletedInboxMessageIds = [];
    state.deletedInboxMessages = [];
    await saveState(state);
    return {
      restored,
      deletedInboxMessages: [],
    };
  }

  const fromTime = from ? new Date(from).getTime() : null;
  const toTime = to ? new Date(to).getTime() : null;
  const atTime = at ? new Date(at).getTime() : null;
  let dayStart = null;
  let dayEnd = null;
  if (onDate) {
    const day = new Date(onDate);
    if (!Number.isNaN(day.getTime())) {
      dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
      dayEnd = dayStart + 24 * 60 * 60 * 1000 - 1;
    }
  }
  const explicitIds = new Set(asStringArray(messageIds));

  const matches = (snap) => {
    if (explicitIds.has(snap.messageId)) return true;
    const stamp = snap.receivedAt ? new Date(snap.receivedAt).getTime() : null;
    if (atTime !== null && stamp !== null) {
      const minute = 60 * 1000;
      return stamp >= atTime && stamp < atTime + minute;
    }
    if (dayStart !== null && stamp !== null)
      return stamp >= dayStart && stamp <= dayEnd;
    if ((fromTime !== null || toTime !== null) && stamp !== null) {
      const fromOk = fromTime !== null ? stamp >= fromTime : true;
      const toOk = toTime !== null ? stamp <= toTime : true;
      return fromOk && toOk;
    }
    return false;
  };

  const restoring = snapshots.filter(matches);
  if (!restoring.length) {
    return { restored: 0, deletedInboxMessages: snapshots };
  }
  const restoringIds = new Set(restoring.map((snap) => snap.messageId));
  for (const id of restoringIds) suppressed.delete(id);
  state.deletedInboxMessageIds = [...suppressed];
  state.deletedInboxMessages = snapshots.filter(
    (snap) => !restoringIds.has(snap.messageId),
  );
  await saveState(state);
  return {
    restored: restoringIds.size,
    deletedInboxMessages: state.deletedInboxMessages,
  };
}

async function clearLocalData({ includeMessages = false } = {}) {
  const state = await loadState();
  const deletedJobs = state.jobs.length;
  const deletedMessages = includeMessages ? state.inbox.length : 0;
  state.jobs = [];
  if (includeMessages) {
    rememberDeletedInboxMessages(state, state.inbox);
    state.inbox = [];
  } else {
    state.inbox = state.inbox.map((message) => {
      if (!message.convertedJobId) return message;
      const restored = { ...message, status: "new" };
      delete restored.convertedJobId;
      delete restored.convertedAt;
      return restored;
    });
  }
  await saveState(state);
  return {
    deletedJobs,
    deletedMessages,
    jobs: state.jobs,
    messages: state.inbox,
  };
}

async function deleteInboxMessages({ ids = [], all = true } = {}) {
  const state = await loadState();
  const idSet = new Set(asStringArray(ids));
  if (!all && !idSet.size) {
    throw Object.assign(
      new Error("Select at least one inbox message to delete."),
      { statusCode: 400 },
    );
  }

  const deletedMessages = state.inbox.filter(
    (message) => all || idSet.has(message.id),
  );
  state.inbox = state.inbox.filter(
    (message) => !(all || idSet.has(message.id)),
  );
  const rememberedMessageIds = rememberDeletedInboxMessages(
    state,
    deletedMessages,
  );
  await saveState(state);
  return {
    deletedMessages: deletedMessages.length,
    rememberedMessageIds,
    jobs: state.jobs,
    messages: state.inbox,
  };
}

async function callQwenForDraft({
  customerMessage,
  businessProfile,
  priceBookText,
  operationalContext,
  additionalContext = "",
}) {
  const system = [
    "You are QuotePilot, an Autopilot Agent for small businesses that provide services, sell goods or products, or both.",
    "Your job is to complete the customer-intake-to-quote workflow as far as safely possible.",
    "You must classify the inquiry, use the provided tool context, draft a price-book-aware quote, identify blockers, draft a customer reply, and prepare an approval package.",
    "For a product or goods order, quote each item as quantity x unit price from the price book, honor any minimum order quantity, pack size, or unit of sale stated in the price book, and total accordingly. Ask for quantity, variant or size, and delivery or pickup details when they are missing.",
    "Mention availability, stock, or lead time only if the business profile or price book states it. Never invent stock levels, delivery dates, or lead times.",
    "Do not decide final sending yourself; QuotePilot will send only after human approval or after deterministic auto-send settings pass.",
    "Use ZAR as the currency unless the price list says otherwise.",
    "Use the provided price book. If a detail is missing, ask for it instead of inventing it.",
    "Never promise a phone call, SMS, WhatsApp, or pre-arrival call unless the customer provided a usable phone number. If only an email address is available, keep updates in the email thread and ask for a phone number when a call is needed.",
    "Treat the local tool context as evidence from external workflow tools. Do not claim a tool was used unless it appears in that context.",
    "Follow the operator's additionalContext as extra instructions and guidance when present, unless it conflicts with the safety rules above (which always win).",
    "In serviceOrder, describe fulfillment for either kind of business: for services use the scheduling window and on-site duration; for goods use the delivery or pickup window in schedulingWindow, the order lead time in estimatedDuration, and the fulfillment readiness in dispatchReadiness.",
    "Prefer practical business language over generic assistant wording.",
    "Return strict JSON only. Do not include Markdown, commentary, or code fences.",
  ].join(" ");

  const userPayload = {
    businessProfile,
    priceBookText,
    additionalContext,
    operationalContext,
    customerMessage,
    requiredJsonShape: {
      customer: {
        name: "string or null",
        contact: "string or null",
        location: "string or null",
      },
      job: {
        category: "string",
        summary: "string",
        urgency: "low | normal | urgent",
        requestedDate: "string or null",
        confidence: "number from 0 to 1",
      },
      missingDetails: ["string"],
      quote: {
        currency: "ZAR",
        lineItems: [
          {
            label: "string",
            basis: "string",
            quantity: "number",
            unitPrice: "number",
            total: "number",
          },
        ],
        subtotal: "number",
        disclaimer: "string",
        confidence: "number from 0 to 1",
      },
      reply: { subject: "string", body: "string" },
      serviceOrder: {
        priority: "low | normal | high",
        schedulingWindow: "string or null",
        estimatedDuration: "string or null",
        dispatchReadiness: "blocked | ready_after_review | ready_to_schedule",
      },
      riskAssessment: {
        riskLevel: "low | medium | high",
        blockers: ["string"],
        policyChecks: [
          { check: "string", status: "pass | warn | fail", reason: "string" },
        ],
        escalationRequired: "boolean",
      },
      followUpQuestions: ["string"],
      approvalChecklist: ["string"],
      toolResults: [
        {
          tool: "string",
          status: "completed | warning | blocked",
          output: "string",
        },
      ],
      autopilotWorkflow: {
        objective: "string",
        completionState: "needs_human_review | ready_to_send | blocked",
        steps: [
          {
            name: "string",
            status: "completed | needs_review | blocked",
            evidence: "string",
          },
        ],
      },
      automationPlan: [
        {
          step: "string",
          owner: "agent | human | system",
          status: "completed | pending | blocked",
        },
      ],
      humanReview: {
        needsApproval: true,
        risks: ["string"],
        recommendedNextStep: "string",
      },
      memoryUpdate: { factsToRemember: ["string"] },
    },
  };

  return callQwenForJson(
    [
      { role: "system", content: system },
      { role: "user", content: JSON.stringify(userPayload) },
    ],
    { operation: "draft quote" },
  );
}

async function callQwenForRevision(job, notes) {
  const system = [
    "You revise QuotePilot draft quotes for human reviewers.",
    "Preserve accurate customer/job details, apply reviewer notes, and keep the approval gate intact.",
    "Never add or keep promises of a phone call, SMS, WhatsApp, or pre-arrival call unless the customer provided a usable phone number.",
    "Return strict JSON only using the same schema as the provided draft.",
  ].join(" ");

  return callQwenForJson(
    [
      { role: "system", content: system },
      {
        role: "user",
        content: JSON.stringify({
          originalCustomerMessage: job.customerMessage,
          businessProfile: job.businessProfile,
          priceBookText: job.priceBookText,
          existingDraft: job.draft,
          reviewerNotes: notes,
        }),
      },
    ],
    { operation: "draft revision" },
  );
}

async function callQwenForJson(messages, { operation }) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const content = await callQwen(messages, {
        maxTokens: attempt === 1 ? 4200 : 5200,
      });
      return extractJson(content);
    } catch (error) {
      lastError = error;
      const retryable =
        error.retryable ||
        error.statusCode === 502 ||
        error.statusCode === 503 ||
        error.statusCode === 504 ||
        error.statusCode === 429;
      console.warn(
        `Qwen ${operation} attempt ${attempt} failed: ${safeErrorMessage(error)}`,
      );
      if (!retryable || attempt === 3) break;
      await delay(500 * attempt);
    }
  }
  throw Object.assign(
    new Error(
      `Qwen could not produce a valid ${operation} after retrying. Please try Convert again.`,
    ),
    {
      statusCode: lastError?.statusCode || 502,
      cause: lastError,
    },
  );
}

async function callQwen(messages, options = {}) {
  if (!API_KEY) {
    throw Object.assign(new Error("DASHSCOPE_API_KEY is not configured."), {
      statusCode: 500,
    });
  }

  let response;
  try {
    response = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        temperature: 0.1,
        max_tokens: options.maxTokens || 4200,
      }),
    });
  } catch (error) {
    throw Object.assign(new Error(`Qwen network error: ${error.message}`), {
      statusCode: 502,
      retryable: true,
    });
  }

  const text = await response.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = { raw: text };
  }

  if (!response.ok) {
    const message =
      payload?.error?.message ||
      payload?.message ||
      text ||
      "Qwen request failed.";
    throw Object.assign(new Error(message), {
      statusCode: response.status,
      upstream: payload,
      retryable: [408, 409, 429, 500, 502, 503, 504].includes(response.status),
    });
  }

  return payload.choices?.[0]?.message?.content || "";
}

function extractJson(content) {
  const trimmed = content
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  try {
    return JSON.parse(trimmed);
  } catch (firstError) {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch (secondError) {
        throw invalidJsonError(content, secondError.message);
      }
    }
    throw invalidJsonError(content, firstError.message);
  }
}

function invalidJsonError(content, reason) {
  return Object.assign(
    new Error(`Qwen returned incomplete or invalid JSON (${reason}).`),
    {
      statusCode: 502,
      retryable: true,
      upstreamLength: String(content || "").length,
    },
  );
}

function safeErrorMessage(error) {
  return String(error?.message || "unknown error")
    .replace(/\s+/g, " ")
    .slice(0, 220);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildOperationalContext(jobs, customerMessage, priceBookText) {
  const priceBook = parsePriceBook(priceBookText);
  const messageSignals = extractMessageSignals(customerMessage);
  const recentContext = getRecentContext(jobs);
  const customerMemory = buildCustomerMemory(
    jobs,
    customerMessage,
    messageSignals,
  );
  const similarJobs = findSimilarJobs(jobs, customerMessage);

  return {
    toolRuns: [
      {
        tool: "price_book_lookup",
        status: priceBook.items.length ? "completed" : "warning",
        output: priceBook.items.length
          ? `Found ${priceBook.items.length} priced services in the local price book. Setup confidence ${priceBook.confidence}/100. ${priceBook.missingRules.length ? `Gaps: ${priceBook.missingRules.join(" ")}` : "No major pricing setup gaps detected."}`
          : "No numeric prices were found. Qwen must ask for human pricing confirmation.",
      },
      {
        tool: "customer_memory_search",
        status: customerMemory.matches.length ? "completed" : "warning",
        output: customerMemory.matches.length
          ? `Matched ${customerMemory.matches.length} customer memory record(s).`
          : "No matching customer memory found yet.",
      },
      {
        tool: "similar_job_matcher",
        status: similarJobs.length ? "completed" : "warning",
        output: similarJobs.length
          ? `Matched ${similarJobs.length} related historical job(s).`
          : "No related historical jobs matched this inquiry.",
      },
      {
        tool: "risk_gate",
        status:
          messageSignals.urgency === "urgent" ||
          messageSignals.hasPotentialDamage
            ? "warning"
            : "completed",
        output:
          messageSignals.urgency === "urgent" ||
          messageSignals.hasPotentialDamage
            ? "Potential urgency or damage detected. Human review should check timing and liability language."
            : "No immediate urgency or damage indicators detected.",
      },
    ],
    priceBook,
    messageSignals,
    customerMemory,
    recentContext,
    similarJobs,
    policyRules: [
      "Never send a quote unless human approval or configured auto-send gates pass.",
      "Use the price book for numbers; ask follow-up questions when details are missing.",
      "Never promise phone calls, SMS, WhatsApp, or pre-arrival calls unless the customer supplied a usable phone number.",
      "Mark estimates as draft until inspection or confirmation.",
      "Escalate urgent, safety, water, electrical, security, or payment-risk cases.",
    ],
  };
}

function summarizeOperationalContext(context) {
  return {
    tools: context.toolRuns,
    priceBookItems: context.priceBook.items,
    messageSignals: context.messageSignals,
    customerMemory: context.customerMemory,
    similarJobs: context.similarJobs,
  };
}

async function parseBusinessProfileInput({
  fileName = "business-profile.txt",
  text = "",
  contentBase64 = "",
  contentType = "",
} = {}) {
  const sourceName = String(fileName || "business-profile.txt");
  const extracted = await extractBusinessProfileText({
    fileName: sourceName,
    text,
    contentBase64,
    contentType,
  });
  const profile = normalizeBusinessProfile(extracted.text, {
    sourceName,
    format: extracted.format,
  });
  return {
    profile,
    source: {
      name: sourceName,
      format: extracted.format,
      characters: extracted.text.length,
    },
  };
}

async function parseIntakeAttachmentInput({
  fileName = "customer-attachment.txt",
  contentBase64 = "",
  contentType = "",
} = {}) {
  const sourceName = String(fileName || "customer-attachment.txt");
  const format = attachmentFormat(sourceName, contentType);
  if (isImageAttachment(sourceName, contentType)) {
    return {
      text: "",
      note: "Image attached. QuotePilot cannot read visual details from this file yet, so the operator should type any important details from the image.",
      source: {
        name: sourceName,
        format,
        characters: 0,
      },
    };
  }

  try {
    const extracted = await extractBusinessProfileText({
      fileName: sourceName,
      contentBase64,
      contentType,
    });
    const text = cleanBusinessProfileText(extracted.text).slice(
      0,
      MANUAL_ATTACHMENT_MAX_TEXT,
    );
    if (!text) {
      throw Object.assign(
        new Error("No readable text was found in that attachment."),
        { statusCode: 400 },
      );
    }
    return {
      text,
      note: "",
      source: {
        name: sourceName,
        format: extracted.format || format,
        characters: text.length,
      },
    };
  } catch (error) {
    if (/business profile/i.test(error.message || "")) {
      throw Object.assign(
        new Error("No readable text was found in that attachment."),
        { statusCode: error.statusCode || 400 },
      );
    }
    throw error;
  }
}

function isImageAttachment(fileName = "", contentType = "") {
  const extension = extname(String(fileName || "")).toLowerCase();
  const type = String(contentType || "").toLowerCase();
  return (
    type.startsWith("image/") ||
    [".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(extension)
  );
}

function attachmentFormat(fileName = "", contentType = "") {
  const extension = extname(String(fileName || "")).toLowerCase();
  if (extension) return extension.slice(1);
  const type = String(contentType || "").toLowerCase();
  if (type.includes("pdf")) return "pdf";
  if (type.includes("word")) return "docx";
  if (type.includes("sheet") || type.includes("excel")) return "xlsx";
  if (type.includes("json")) return "json";
  if (type.includes("html")) return "html";
  if (type.startsWith("image/")) return type.split("/")[1] || "image";
  return "text";
}

async function importBusinessProfileFromUrl(rawUrl) {
  const url = normalizeBusinessProfileUrl(rawUrl);
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!response.ok) {
    throw Object.assign(
      new Error(
        `Could not import that business profile URL (${response.status}).`,
      ),
      { statusCode: 400 },
    );
  }
  const contentLength = Number(response.headers.get("content-length") || 0);
  if (contentLength > 5_000_000) {
    throw Object.assign(
      new Error(
        "That profile file is too large for quick import. Use a smaller document or paste the key sections.",
      ),
      { statusCode: 413 },
    );
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > 5_000_000) {
    throw Object.assign(
      new Error(
        "That profile file is too large for quick import. Use a smaller document or paste the key sections.",
      ),
      { statusCode: 413 },
    );
  }
  const contentType = response.headers.get("content-type") || "";
  const fileName =
    filenameFromUrl(url, contentType) || "business-profile-url.txt";
  return parseBusinessProfileInput({
    fileName,
    contentBase64: buffer.toString("base64"),
    contentType,
  });
}

async function extractBusinessProfileText({
  fileName,
  text = "",
  contentBase64 = "",
  contentType = "",
}) {
  const name = String(fileName || "business-profile.txt");
  const extension = extname(name).toLowerCase();
  const buffer = contentBase64
    ? Buffer.from(String(contentBase64), "base64")
    : null;
  const type = String(contentType || "").toLowerCase();

  if (buffer && extension === ".docx") {
    const mammothModule = await import("mammoth");
    const mammoth = mammothModule.default || mammothModule;
    const result = await mammoth.extractRawText({ buffer });
    return { text: result.value || "", format: "docx" };
  }

  if (buffer && (extension === ".pdf" || type.includes("pdf"))) {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText({ first: 8 });
      return { text: result.text || "", format: "pdf" };
    } finally {
      await parser.destroy();
    }
  }

  if (buffer && extension === ".xls") {
    throwLegacyExcelUnsupported();
  }

  if (buffer && extension === ".xlsx") {
    const sheets = await readXlsxSheets(buffer);
    const lines = [];
    sheets.forEach((sheet) => {
      lines.push(`Sheet: ${sheet.name}`);
      lines.push(tableRowsToProfileText(sheet.rows));
    });
    return { text: lines.join("\n\n"), format: "xlsx" };
  }

  const rawText = buffer ? buffer.toString("utf8") : String(text || "");
  if (!rawText.trim()) {
    throw Object.assign(
      new Error("No readable business profile text was found."),
      { statusCode: 400 },
    );
  }

  if (
    extension === ".json" ||
    type.includes("json") ||
    /^\s*[\[{]/.test(rawText)
  ) {
    const rendered = renderJsonBusinessProfile(rawText);
    if (rendered) return { text: rendered, format: "json" };
  }

  if (extension === ".csv" || extension === ".tsv") {
    return {
      text: tableRowsToProfileText(parseDelimitedRows(rawText)),
      format: extension.slice(1),
    };
  }

  if (extension === ".html" || extension === ".htm" || type.includes("html")) {
    return { text: stripHtmlToText(rawText), format: "html" };
  }

  const format = extension ? extension.slice(1) : "text";
  return { text: cleanBusinessProfileText(rawText), format };
}

function normalizeBusinessProfile(
  rawText,
  { sourceName = "Imported source", format = "text" } = {},
) {
  const cleanText = cleanBusinessProfileText(rawText);
  if (!cleanText) {
    throw Object.assign(
      new Error("No readable business profile text was found."),
      { statusCode: 400 },
    );
  }
  const lines = cleanText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const facts = extractBusinessProfileFacts(lines);
  const sourceNotes = lines
    .filter((line) => line.length > 2)
    .slice(0, 28)
    .join("\n");

  return [
    `Imported business profile from ${sourceName} (${format}).`,
    "",
    `Business name: ${facts.businessName || "Not clearly stated in the imported source."}`,
    `Service lines: ${formatProfileList(facts.serviceLines, "Review the source notes and confirm the main service lines.")}`,
    `Service area: ${formatProfileList(facts.serviceArea, "Not clearly stated. Ask before quoting on-site work.")}`,
    `Operating hours: ${formatProfileList(facts.operatingHours, "Not clearly stated. Ask before confirming appointment times.")}`,
    `Contact and booking rules: ${formatProfileList(facts.contactRules, "Use email replies unless the customer supplies another contact channel.")}`,
    `Payment terms: ${formatProfileList(facts.paymentTerms, "Not clearly stated. Mark payment terms as needing confirmation.")}`,
    `Risk and escalation rules: ${formatProfileList(facts.riskRules, "Escalate urgent, safety, water, electrical, security, or high-liability cases.")}`,
    `Tone: ${formatProfileList(facts.tone, "Clear, friendly, and professional.")}`,
    `Do-not-promise rules: ${formatProfileList(facts.doNotPromise, "Do not promise calls, availability, final prices, parts, or outcomes unless the customer and business profile provide enough evidence.")}`,
    "Rule: quote each inquiry using the matching section of the price book. If a request does not fit any service line, say so and ask before quoting.",
    "Rule: replies are Manual by default. Guarded auto-send requires readiness, pricing, and risk gates to pass. Always mode can auto-send triaged service requests when delivery checks pass.",
    "Rule: do not promise phone calls, SMS, WhatsApp, or pre-arrival calls unless the customer supplied a usable phone number.",
    "",
    "Source notes:",
    sourceNotes,
  ]
    .join("\n")
    .trim();
}

function extractBusinessProfileFacts(lines) {
  const businessName = extractBusinessName(lines);
  return {
    businessName,
    serviceLines: collectProfileLines(
      lines,
      /\b(service|services|offer|offers|provide|speciali[sz]e|repair|support|tutor|maintenance|installation|consulting|design|development)\b/i,
      8,
      businessName,
      /\b(service area|coverage area|location|locations|operating hours?|hours?|contact rules?|payment terms?|tone)\b/i,
    ),
    serviceArea: collectProfileLines(
      lines,
      /\b(area|areas|location|locations|suburb|suburbs|city|cities|serve|coverage|remote|online|on-?site|mobile service|nearby)\b/i,
      6,
      businessName,
    ),
    operatingHours: collectProfileLines(
      lines,
      /\b(hour|hours|open|closed|monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekday|weekend|24\/7|\d{1,2}:\d{2})\b/i,
      6,
      businessName,
    ),
    contactRules: collectProfileLines(
      lines,
      /\b(contact|email|phone|mobile|cell|call|whatsapp|sms|booking|appointment|schedule|response time|reply)\b/i,
      7,
      businessName,
    ),
    paymentTerms: collectProfileLines(
      lines,
      /\b(payment|pay|deposit|invoice|vat|tax|cash|card|eft|refund|cancellation|terms|quote valid)\b/i,
      7,
      businessName,
    ),
    riskRules: collectProfileLines(
      lines,
      /\b(emergency|urgent|safety|risk|liability|warranty|guarantee|insurance|damage|electrical|water|security|escalat|after-hours)\b/i,
      7,
      businessName,
    ),
    tone: collectProfileLines(
      lines,
      /\b(tone|voice|friendly|professional|formal|casual|brand|style)\b/i,
      4,
      businessName,
    ),
    doNotPromise: collectProfileLines(
      lines,
      /\b(do not|don't|never|cannot|can't|must not|not included|not guarantee|exclude|excluded|without confirmation)\b/i,
      7,
      businessName,
    ),
  };
}

function extractBusinessName(lines) {
  for (const line of lines.slice(0, 20)) {
    const match =
      line.match(
        /\b(?:business|company|trading|brand)?\s*name\s*[:|-]\s*(.+)$/i,
      ) || line.match(/\b(?:company|business)\s*[:|-]\s*(.+)$/i);
    if (match?.[1]) return cleanupProfileValue(match[1]);
  }
  const candidate = lines.find(
    (line) => line.length >= 3 && line.length <= 80 && !/[.!?]$/.test(line),
  );
  return candidate ? cleanupProfileValue(candidate) : "";
}

function collectProfileLines(
  lines,
  pattern,
  limit,
  skipValue = "",
  excludePattern = null,
) {
  const found = [];
  const skip = cleanupProfileValue(skipValue).toLowerCase();
  for (const line of lines) {
    if (excludePattern?.test(line)) continue;
    const value = cleanupProfileValue(line);
    if (skip && value.toLowerCase() === skip) continue;
    if (value.length < 3 || value.length > 260) continue;
    if (
      (pattern.test(line) || pattern.test(value)) &&
      !found.some((item) => item.toLowerCase() === value.toLowerCase())
    ) {
      found.push(value);
    }
    if (found.length >= limit) break;
  }
  return found;
}

function formatProfileList(items, fallback) {
  const cleanItems = asStringArray(items)
    .map(cleanupProfileValue)
    .filter(Boolean);
  return cleanItems.length ? cleanItems.join("; ") : fallback;
}

function cleanupProfileValue(value) {
  return String(value || "")
    .replace(/^[\s\-*•#|>]+/, "")
    .replace(/^(?:business|company|trading|brand)?\s*name\s*[:|-]\s*/i, "")
    .replace(
      /^(?:company|business|services?|service lines?|service area|coverage area|operating hours?|hours?|contact rules?|booking rules?|payment terms?|risk rules?|escalation rules?|tone|voice|do-not-promise rules?)\s*[:|-]\s*/i,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
}

function tableRowsToProfileText(rows) {
  return rows
    .map((row) => row.map((cell) => String(cell ?? "").trim()).filter(Boolean))
    .filter((row) => row.length)
    .map((row) => row.join(" | "))
    .join("\n");
}

function renderJsonBusinessProfile(rawText) {
  try {
    const data = JSON.parse(rawText);
    return flattenJsonLines(data).join("\n");
  } catch {
    return "";
  }
}

function flattenJsonLines(value, prefix = "") {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      flattenJsonLines(
        item,
        prefix ? `${prefix} ${index + 1}` : String(index + 1),
      ),
    );
  }
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) =>
      flattenJsonLines(child, prefix ? `${prefix} ${key}` : key),
    );
  }
  const text = cleanupProfileValue(value);
  return text ? [`${prefix}: ${text}`] : [];
}

function stripHtmlToText(html) {
  return cleanBusinessProfileText(
    String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<\/(p|div|section|article|li|h[1-6]|tr|br)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&#39;/gi, "'")
      .replace(/&quot;/gi, '"'),
  );
}

function cleanBusinessProfileText(text) {
  return String(text || "")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, 20_000)
    .trim();
}

function normalizeBusinessProfileUrl(rawUrl) {
  let url;
  try {
    url = new URL(String(rawUrl || "").trim());
  } catch {
    throw Object.assign(
      new Error("Enter a valid public website, Google Doc, or file URL."),
      { statusCode: 400 },
    );
  }
  if (url.protocol !== "https:") {
    throw Object.assign(
      new Error("Use an HTTPS URL for business profile import."),
      { statusCode: 400 },
    );
  }

  if (url.hostname === "docs.google.com") {
    const docMatch = url.pathname.match(/\/document\/d\/([^/]+)/);
    if (docMatch)
      return `https://docs.google.com/document/d/${docMatch[1]}/export?format=txt`;
    const sheetMatch = url.pathname.match(/\/spreadsheets\/d\/([^/]+)/);
    if (sheetMatch) {
      const gidFromHash = url.hash.match(/gid=(\d+)/)?.[1];
      const gid = url.searchParams.get("gid") || gidFromHash || "0";
      return `https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=csv&gid=${gid}`;
    }
  }

  return url.toString();
}

function filenameFromUrl(url, contentType = "") {
  const parsed = new URL(url);
  const last = parsed.pathname.split("/").filter(Boolean).pop() || "";
  if (last && extname(last)) return last;
  const type = String(contentType || "").toLowerCase();
  if (type.includes("pdf")) return "business-profile.pdf";
  if (type.includes("html")) return "business-profile.html";
  if (type.includes("json")) return "business-profile.json";
  if (type.includes("csv")) return "business-profile.csv";
  return last || "business-profile.txt";
}

async function parsePriceBookInput({
  fileName = "manual-input.txt",
  text = "",
  contentBase64 = "",
} = {}) {
  const name = String(fileName || "manual-input.txt");
  const extension = extname(name).toLowerCase();

  if (contentBase64 && extension === ".xls") {
    throwLegacyExcelUnsupported();
  }

  if (contentBase64 && extension === ".xlsx") {
    const sheets = await readXlsxSheets(
      Buffer.from(String(contentBase64), "base64"),
    );
    const sheet = sheets[0];
    if (!sheet) {
      throw Object.assign(
        new Error("The spreadsheet does not contain any sheets."),
        { statusCode: 400 },
      );
    }
    const priceBook = parseRowsToPriceBook(sheet.rows, {
      detectedFormat: "xlsx",
      sourceName: `${name} / ${sheet.name}`,
    });
    return { priceBook, normalizedText: renderNormalizedPriceBook(priceBook) };
  }

  const rawText = contentBase64
    ? Buffer.from(String(contentBase64), "base64").toString("utf8")
    : String(text || "");
  const priceBook = parsePriceBook(rawText, {
    detectedFormat: extension ? extension.slice(1) : "pasted_text",
    sourceName: name,
  });
  return { priceBook, normalizedText: renderNormalizedPriceBook(priceBook) };
}

async function importPriceBookFromUrl(rawUrl) {
  const url = normalizeImportUrl(rawUrl);
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!response.ok) {
    throw Object.assign(
      new Error(`Could not import that price book URL (${response.status}).`),
      { statusCode: 400 },
    );
  }
  const contentLength = Number(response.headers.get("content-length") || 0);
  if (contentLength > 2_000_000) {
    throw Object.assign(
      new Error(
        "That file is too large for quick import. Export a smaller CSV or XLSX file.",
      ),
      { statusCode: 413 },
    );
  }
  const text = await response.text();
  if (text.length > 2_000_000) {
    throw Object.assign(
      new Error(
        "That file is too large for quick import. Export a smaller CSV or XLSX file.",
      ),
      { statusCode: 413 },
    );
  }
  const fileName = url.split("/").pop()?.split("?")[0] || "price-book-url.csv";
  return parsePriceBookInput({ fileName, text });
}

function normalizeImportUrl(rawUrl) {
  let url;
  try {
    url = new URL(String(rawUrl || "").trim());
  } catch {
    throw Object.assign(
      new Error("Enter a valid public Google Sheets or CSV URL."),
      { statusCode: 400 },
    );
  }
  if (url.protocol !== "https:") {
    throw Object.assign(new Error("Use an HTTPS URL for price book import."), {
      statusCode: 400,
    });
  }

  const sheetMatch =
    url.hostname === "docs.google.com"
      ? url.pathname.match(/\/spreadsheets\/d\/([^/]+)/)
      : null;
  if (sheetMatch) {
    const gidFromHash = url.hash.match(/gid=(\d+)/)?.[1];
    const gid = url.searchParams.get("gid") || gidFromHash || "0";
    return `https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=csv&gid=${gid}`;
  }
  return url.toString();
}

function parsePriceBook(text, options = {}) {
  const raw = String(text || "").trim();
  if (!raw) {
    return finalizePriceBook({
      items: [],
      rules: [],
      detectedFormat: options.detectedFormat || "empty",
      sourceName: options.sourceName || "Manual input",
      columns: {},
    });
  }

  if (/^\s*[\[{]/.test(raw)) {
    const parsed = parseJsonPriceBook(raw, options);
    if (parsed) return parsed;
  }

  const rows = parseDelimitedRows(raw);
  const multiColumnRows = rows.filter((row) => row.length > 1).length;
  const firstRowColumns = detectPriceBookColumns(
    (rows[0] || []).map(normalizeHeader),
  );
  const hasRecognizedHeader =
    firstRowColumns.service !== undefined ||
    firstRowColumns.price !== undefined;
  const looksDelimited =
    rows.length > 1 &&
    (hasRecognizedHeader ||
      multiColumnRows >= Math.max(2, Math.ceil(rows.length * 0.6)));
  if (looksDelimited) {
    const table = parseRowsToPriceBook(rows, {
      detectedFormat: options.detectedFormat || "table_text",
      sourceName: options.sourceName || "Pasted table",
    });
    if (table.items.length || table.columns.price || table.columns.service)
      return table;
  }

  return parseTextPriceBook(raw, options);
}

function parseJsonPriceBook(raw, options = {}) {
  try {
    const data = JSON.parse(raw);
    const rows = Array.isArray(data)
      ? objectRowsToTable(data)
      : Array.isArray(data.items)
        ? objectRowsToTable(data.items)
        : null;
    if (!rows) return null;
    return parseRowsToPriceBook(rows, {
      detectedFormat: options.detectedFormat || "json",
      sourceName: options.sourceName || "JSON import",
    });
  } catch {
    return null;
  }
}

function objectRowsToTable(items) {
  const objects = items.filter(
    (item) => item && typeof item === "object" && !Array.isArray(item),
  );
  if (!objects.length) return [];
  const headers = [...new Set(objects.flatMap((item) => Object.keys(item)))];
  return [
    headers,
    ...objects.map((item) => headers.map((header) => item[header] ?? "")),
  ];
}

function parseRowsToPriceBook(rows, options = {}) {
  const cleaned = rows
    .map((row) => row.map((cell) => String(cell ?? "").trim()))
    .filter((row) => row.some(Boolean));
  if (!cleaned.length) {
    return finalizePriceBook({
      items: [],
      rules: [],
      detectedFormat: options.detectedFormat || "table",
      sourceName: options.sourceName || "Table import",
      columns: {},
    });
  }

  const header = cleaned[0].map(normalizeHeader);
  const columns = detectPriceBookColumns(header);
  const hasHeader =
    columns.service !== undefined ||
    columns.price !== undefined ||
    columns.category !== undefined;
  const dataRows = hasHeader ? cleaned.slice(1) : cleaned;
  const inferred = hasHeader ? columns : inferColumnsFromRows(dataRows);
  const items = [];
  const rules = [];

  dataRows.forEach((row, index) => {
    const rowText = row.filter(Boolean).join(" | ");
    if (!rowText) return;
    const amount = extractAmount(
      inferred.price !== undefined ? row[inferred.price] : rowText,
      inferred.price !== undefined,
    );
    const service =
      valueAt(row, inferred.service) ||
      firstMeaningfulCell(row, inferred.price) ||
      `Service ${index + 1}`;
    const category = valueAt(row, inferred.category);
    const description = valueAt(row, inferred.description);
    const unit = valueAt(row, inferred.unit) || inferUnit(rowText);

    if (amount > 0) {
      items.push({
        category,
        label: service,
        service,
        description,
        amount,
        currency: detectCurrency(rowText) || "ZAR",
        unit,
        source: rowText,
      });
    } else if (rowText.length > 2) {
      rules.push(rowText);
    }
  });

  return finalizePriceBook({
    items,
    rules,
    detectedFormat: options.detectedFormat || "table",
    sourceName: options.sourceName || "Table import",
    columns: friendlyColumns(inferred, cleaned[0], hasHeader),
  });
}

function parseTextPriceBook(raw, options = {}) {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const items = [];
  const rules = [];
  let category = "";

  for (const line of lines) {
    const amount = extractAmount(line);
    if (amount > 0) {
      const beforePrice = removePriceToken(line);
      const [labelPart, ...descriptionParts] = beforePrice.split(":");
      const label = (labelPart || beforePrice || "Service")
        .replace(/[-–—]+$/g, "")
        .trim();
      items.push({
        category,
        label,
        service: label,
        description: cleanPriceDescription(descriptionParts.join(":")),
        amount,
        currency: detectCurrency(line) || "ZAR",
        unit: inferUnit(line),
        source: line,
      });
    } else if (isLikelySectionHeading(line)) {
      category = line.replace(/:$/, "");
      rules.push(line);
    } else {
      rules.push(line);
    }
  }

  return finalizePriceBook({
    items,
    rules,
    detectedFormat: options.detectedFormat || "plain_text",
    sourceName: options.sourceName || "Manual input",
    columns: {},
  });
}

function parseDelimitedRows(raw) {
  const lines = raw.split(/\r?\n/).filter((line) => line.trim());
  const delimiters = ["\t", ",", ";", "|"];
  const delimiter =
    delimiters
      .map((candidate) => ({
        candidate,
        score: lines
          .slice(0, 8)
          .reduce(
            (sum, line) => sum + splitDelimitedLine(line, candidate).length,
            0,
          ),
      }))
      .sort((a, b) => b.score - a.score)[0]?.candidate || ",";
  return lines.map((line) => splitDelimitedLine(line, delimiter));
}

function splitDelimitedLine(line, delimiter) {
  if (delimiter === "\t" || delimiter === "|" || delimiter === ";") {
    return line.split(delimiter).map((cell) => cell.trim());
  }

  const cells = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];
    if (char === '"' && next === '"') {
      current += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      cells.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function detectPriceBookColumns(headers) {
  return {
    category: findHeader(headers, [
      "category",
      "section",
      "type",
      "department",
      "service line",
    ]),
    service: findHeader(headers, [
      "service",
      "item",
      "name",
      "task",
      "job",
      "product",
      "description",
    ]),
    price: findHeader(headers, [
      "price",
      "rate",
      "amount",
      "cost",
      "fee",
      "charge",
      "subtotal",
    ]),
    unit: findHeader(headers, [
      "unit",
      "basis",
      "per",
      "billing",
      "quantity",
      "duration",
    ]),
    description: findHeader(headers, [
      "notes",
      "note",
      "details",
      "description",
      "scope",
    ]),
  };
}

function inferColumnsFromRows(rows) {
  const maxColumns = Math.max(...rows.map((row) => row.length), 0);
  let price;
  for (let column = 0; column < maxColumns; column += 1) {
    const hits = rows.filter(
      (row) => extractAmount(row[column], true) > 0,
    ).length;
    if (hits >= Math.max(1, rows.length / 3)) {
      price = column;
      break;
    }
  }
  const service =
    rows[0]?.findIndex(
      (cell, index) => index !== price && String(cell || "").trim(),
    ) ?? 0;
  return {
    service: service >= 0 ? service : 0,
    price,
    category: maxColumns >= 3 && service !== 0 && price !== 0 ? 0 : undefined,
    unit: undefined,
    description: undefined,
  };
}

function findHeader(headers, aliases) {
  const index = headers.findIndex((header) =>
    aliases.some((alias) => header === alias || header.includes(alias)),
  );
  return index >= 0 ? index : undefined;
}

function normalizeHeader(header) {
  return String(header || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ");
}

function friendlyColumns(columns, headerRow, hasHeader) {
  return Object.fromEntries(
    Object.entries(columns)
      .filter(([, index]) => index !== undefined)
      .map(([key, index]) => [
        key,
        hasHeader ? headerRow[index] || key : `Column ${Number(index) + 1}`,
      ]),
  );
}

function valueAt(row, index) {
  return index === undefined ? "" : String(row[index] || "").trim();
}

function firstMeaningfulCell(row, skipIndex) {
  return (
    row.find(
      (cell, index) =>
        index !== skipIndex &&
        String(cell || "").trim() &&
        extractAmount(cell) === 0,
    ) || ""
  );
}

function extractAmount(value, allowBareNumber = false) {
  const text = String(value || "").trim();
  const codeBefore = new RegExp(
    `\\b(?:${PRICE_CURRENCY_PATTERN})\\s*([\\d\\s,]+(?:\\.\\d+)?)\\b`,
    "i",
  );
  const codeAfter = new RegExp(
    `\\b([\\d\\s,]+(?:\\.\\d+)?)\\s*(?:${PRICE_CURRENCY_PATTERN}|rand|rands)\\b`,
    "i",
  );
  const currencyMatch =
    text.match(codeBefore) ||
    text.match(/\bR\s*([\d\s,]+(?:\.\d+)?)\b/i) ||
    text.match(codeAfter);
  const raw =
    currencyMatch?.[1] ||
    (allowBareNumber && /^-?[\d\s,]+(?:\.\d+)?$/.test(text) ? text : "");
  if (!raw) return 0;
  return Number(raw.replace(/[\s,]/g, "")) || 0;
}

function detectCurrency(value) {
  const text = String(value || "");
  const codeMatch = text.match(
    new RegExp(`\\b(${PRICE_CURRENCY_PATTERN})\\b`, "i"),
  );
  if (codeMatch) return codeMatch[1].toUpperCase();
  if (/\b(?:ZAR|rand|rands|R)\b/i.test(text)) return "ZAR";
  return null;
}

function removePriceToken(value) {
  const text = String(value || "");
  const codeBefore = new RegExp(
    `\\b(?:${PRICE_CURRENCY_PATTERN})\\s*[\\d\\s,.]+`,
    "i",
  );
  const codeAfter = new RegExp(
    `\\b[\\d\\s,.]+\\s*(?:${PRICE_CURRENCY_PATTERN}|rand|rands)\\b`,
    "i",
  );
  return text
    .replace(codeBefore, "")
    .replace(/\bR\s*[\d\s,.]+/i, "")
    .replace(codeAfter, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanPriceDescription(value) {
  return String(value || "")
    .trim()
    .replace(
      /^\((?:per\s*)?(?:hours?|each|item|unit|session|visit|day|month|monthly|fixed|first\s*hour|first\s*30\s*minutes?)\)\s*[-:;]?\s*/i,
      "",
    )
    .replace(
      /^(?:per\s*)?(?:hours?|each|item|unit|session|visit|day|month|monthly|fixed)\s*[-:;]\s*/i,
      "",
    )
    .trim();
}

function inferUnit(value) {
  const text = String(value || "").toLowerCase();
  if (/month|monthly/.test(text)) return "monthly";
  if (/first\s*30|30\s*minutes|half.?hour/.test(text))
    return "first 30 minutes";
  if (/first\s*hour/.test(text)) return "first hour";
  if (/per\s*hour|hourly|\/\s*h\b|\/hour|\bhours?\b/.test(text))
    return "per hour";
  if (/session/.test(text)) return "per session";
  if (/\beach\b|per\s*item|per\s*unit/.test(text)) return "each";
  if (/visit|call.?out|assessment|inspection|on.?site/.test(text))
    return "per visit";
  if (/day|daily/.test(text)) return "per day";
  if (/fixed|flat/.test(text)) return "fixed";
  return "";
}

function isLikelySectionHeading(line) {
  return line.length <= 70 && !/[.!?]$/.test(line) && !/\d/.test(line);
}

function finalizePriceBook({
  items,
  rules,
  detectedFormat,
  sourceName,
  columns,
}) {
  const cleanItems = items
    .filter((item) => item.amount > 0 && item.label)
    .map((item) => ({
      category: item.category || "",
      label: item.label,
      service: item.service || item.label,
      description: item.description || "",
      amount: Math.round(Number(item.amount) * 100) / 100,
      currency: item.currency || "ZAR",
      unit: item.unit || "",
      source: item.source || item.label,
    }));
  const cleanRules = [
    ...new Set(rules.map((rule) => String(rule || "").trim()).filter(Boolean)),
  ];
  const text =
    `${cleanItems.map((item) => item.source).join("\n")}\n${cleanRules.join("\n")}`.toLowerCase();
  const missingRules = [];
  if (
    !/call.?out|assessment|inspection|travel|site visit|on.?site/.test(text)
  ) {
    missingRules.push("Confirm call-out, travel, or assessment fees.");
  }
  if (!/urgent|same.?day|next.?day|after.?hours|weekend|emergency/.test(text)) {
    missingRules.push(
      "Confirm urgency, after-hours, weekend, or emergency surcharges.",
    );
  }
  if (!/material|parts|supplies|consumable|hardware/.test(text)) {
    missingRules.push(
      "Confirm whether materials, parts, or supplies are included or estimated separately.",
    );
  }
  if (!/deposit|payment|vat|tax|invoice|terms|cancellation/.test(text)) {
    missingRules.push(
      "Confirm payment terms, VAT/tax handling, and cancellation rules.",
    );
  }

  const categories = new Set(
    cleanItems.map((item) => item.category).filter(Boolean),
  );
  const units = cleanItems.filter((item) => item.unit).length;
  const warnings = [];
  if (!cleanItems.length)
    warnings.push("No priced service rows were detected.");
  if (cleanItems.length && !categories.size)
    warnings.push("No categories or service lines were detected.");
  if (cleanItems.length && units < Math.ceil(cleanItems.length / 2))
    warnings.push(
      "Many services are missing units such as per hour, per visit, or monthly.",
    );
  if (!cleanRules.length)
    warnings.push("No general pricing rules were detected.");

  let confidence = 20;
  confidence += Math.min(40, cleanItems.length * 8);
  confidence += categories.size ? 10 : 0;
  confidence += units
    ? Math.min(15, Math.round((units / Math.max(cleanItems.length, 1)) * 15))
    : 0;
  confidence += cleanRules.length ? 10 : 0;
  confidence -= missingRules.length * 4;
  confidence -= warnings.length * 5;
  confidence = Math.max(0, Math.min(100, confidence));

  return {
    items: cleanItems,
    rules: cleanRules,
    missingRules,
    warnings,
    detectedFormat,
    sourceName,
    columns: columns || {},
    confidence,
    summary: `${cleanItems.length} priced service(s), ${cleanRules.length} rule(s), ${missingRules.length} setup gap(s).`,
  };
}

function renderNormalizedPriceBook(priceBook) {
  if (!priceBook.items.length && !priceBook.rules.length) return "";
  const groups = priceBook.items.reduce((map, item) => {
    const key = item.category || "Services";
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
    return map;
  }, new Map());
  const lines = [];
  for (const [category, items] of groups.entries()) {
    lines.push(category);
    items.forEach((item) => {
      const unit = item.unit ? ` (${item.unit})` : "";
      const description = item.description ? ` - ${item.description}` : "";
      lines.push(
        `${item.label}: ${item.currency} ${formatNumberPlain(item.amount)}${unit}${description}`,
      );
    });
    lines.push("");
  }
  if (priceBook.rules.length) {
    lines.push("Pricing rules and notes");
    priceBook.rules.forEach((rule) => lines.push(rule));
  }
  return lines.join("\n").trim();
}

function formatNumberPlain(value) {
  return Number(value || 0).toLocaleString("en-ZA", {
    maximumFractionDigits: 2,
  });
}

function extractMessageSignals(message) {
  const text = String(message || "");
  const lower = text.toLowerCase();
  const urgentWords = [
    "today",
    "tomorrow",
    "urgent",
    "asap",
    "emergency",
    "immediately",
    "same day",
  ];
  const damageWords = [
    "leak",
    "leaking",
    "damage",
    "broken",
    "flood",
    "burning",
    "smoke",
    "sparking",
  ];
  const hasUrgentWord = urgentWords.some((word) => lower.includes(word));
  const hasPotentialDamage = damageWords.some((word) => lower.includes(word));
  const email = extractEmailFromText(text);
  const phone = extractPhoneNumber(text);
  const location = extractKnownLocation(text);
  const name = extractLikelyName(text);

  return {
    urgency: hasUrgentWord ? "urgent" : "normal",
    hasPotentialDamage,
    detectedName: name,
    detectedContact: email || phone || null,
    detectedEmail: email,
    detectedPhone: phone,
    hasEmail: Boolean(email),
    hasPhone: Boolean(phone),
    detectedLocation: location,
    wordCount: text.split(/\s+/).filter(Boolean).length,
  };
}

function extractEmailFromText(text) {
  return String(text || "").match(EMAIL_PATTERN)?.[0] || null;
}

function extractPhoneNumber(text) {
  const match =
    String(text || "")
      .match(PHONE_NUMBER_PATTERN)?.[0]
      ?.trim() || null;
  if (!match) return null;
  const digits = match.replace(/\D/g, "");
  return digits.length >= 10 ? match : null;
}

function extractLikelyName(text) {
  const patterns = [
    /\b(?:this is|i am|i'm|my name is)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/,
    /^([A-Z][a-z]+)\s+here\b/,
  ];
  for (const pattern of patterns) {
    const match = String(text || "").match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function extractKnownLocation(text) {
  const known = [
    "Johannesburg",
    "Pretoria",
    "Cape Town",
    "Durban",
    "Soweto",
    "Sandton",
    "Midrand",
    "Centurion",
  ];
  const lower = text.toLowerCase();
  return known.find((place) => lower.includes(place.toLowerCase())) || null;
}

function buildCustomerMemory(jobs, customerMessage, messageSignals) {
  const contact = normalizeContact(messageSignals.detectedContact);
  const name = normalizeName(messageSignals.detectedName);
  const location = normalizeName(messageSignals.detectedLocation);
  const currentTokens = tokenize(customerMessage);

  const matches = jobs
    .map((job) => {
      const draft = job.draft || {};
      const jobSignals = extractMessageSignals(
        `${job.customerMessage || ""} ${draft.customer?.contact || ""} ${draft.customer?.name || ""}`,
      );
      const jobContact = normalizeContact(
        draft.customer?.contact || jobSignals.detectedContact,
      );
      const jobName = normalizeName(
        draft.customer?.name || jobSignals.detectedName,
      );
      const jobLocation = normalizeName(
        draft.customer?.location || jobSignals.detectedLocation,
      );
      const memoryFacts = draft.memoryUpdate?.factsToRemember || [];
      let score = 0;

      if (contact && jobContact && contact === jobContact) score += 6;
      if (name && jobName && (name.includes(jobName) || jobName.includes(name)))
        score += 4;
      if (location && jobLocation && location === jobLocation) score += 2;

      const jobTokens = tokenize(
        `${job.customerMessage || ""} ${draft.job?.summary || ""} ${memoryFacts.join(" ")}`,
      );
      const overlap = [...currentTokens].filter((token) =>
        jobTokens.has(token),
      ).length;
      score += Math.min(overlap, 4);

      return {
        id: job.id,
        score,
        status: job.status,
        customer: draft.customer || {},
        category: draft.job?.category || "Unknown",
        subtotal: draft.quote?.subtotal || 0,
        lastSeenAt: job.updatedAt || job.createdAt,
        facts: memoryFacts.slice(0, 4),
      };
    })
    .filter((match) => match.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  return {
    detectedIdentity: {
      name: messageSignals.detectedName,
      contact: messageSignals.detectedContact,
      location: messageSignals.detectedLocation,
    },
    matches,
    suggestedUse: matches.length
      ? "Use matching history to avoid re-asking known preferences, but verify current job details."
      : "Create a new memory record after approval.",
  };
}

function normalizeContact(value) {
  if (!value) return "";
  const text = String(value).toLowerCase();
  if (text.includes("@")) return text.trim();
  return text.replace(/\D/g, "");
}

function normalizeName(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function findSimilarJobs(jobs, customerMessage) {
  const currentTokens = tokenize(customerMessage);
  return jobs
    .map((job) => {
      const corpus = `${job.customerMessage || ""} ${job.draft?.job?.summary || ""} ${job.draft?.job?.category || ""}`;
      const tokens = tokenize(corpus);
      const overlap = [...currentTokens].filter((token) =>
        tokens.has(token),
      ).length;
      return {
        id: job.id,
        score: overlap,
        status: job.status,
        category: job.draft?.job?.category || "Unknown",
        subtotal: job.draft?.quote?.subtotal || 0,
        summary: job.draft?.job?.summary || "",
      };
    })
    .filter((job) => job.score > 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

function tokenize(text) {
  const stop = new Set([
    "the",
    "and",
    "for",
    "with",
    "that",
    "this",
    "you",
    "need",
    "can",
    "what",
    "would",
    "cost",
  ]);
  const words =
    String(text || "")
      .toLowerCase()
      .match(/[a-z0-9]+/g) || [];
  return new Set(words.filter((word) => word.length > 2 && !stop.has(word)));
}

function buildAgentRun({
  draft,
  operationalContext,
  startedAt,
  completedAt,
  model,
}) {
  const durationMs = completedAt.getTime() - startedAt.getTime();
  const workflowSteps = draft.autopilotWorkflow.steps.length
    ? draft.autopilotWorkflow.steps
    : defaultWorkflowSteps(draft);

  return {
    id: crypto.randomUUID(),
    model,
    startedAt: startedAt.toISOString(),
    completedAt: completedAt.toISOString(),
    durationMs,
    tools: mergeToolResults(operationalContext.toolRuns, draft.toolResults),
    steps: workflowSteps.map((step) => ({
      name: String(step.name || "Workflow step"),
      kind: step.kind || "agent_reasoning",
      status: String(step.status || "completed"),
      summary: String(step.summary || step.evidence || "Step completed."),
      evidence: String(
        step.evidence ||
          step.summary ||
          "Qwen produced structured output for this step.",
      ),
    })),
    safetyGate: buildSafetyGate(draft),
    automationScore: calculateAutomationScore(draft),
    finalState: draft.autopilotWorkflow.completionState || "needs_human_review",
  };
}

function mergeToolResults(localTools, qwenTools) {
  const qwenToolList = Array.isArray(qwenTools) ? qwenTools : [];
  const mappedLocal = localTools.map((tool) => ({
    tool: tool.tool,
    source: "local_tool",
    status: tool.status,
    output: tool.output,
  }));
  const mappedQwen = qwenToolList.map((tool) => ({
    tool: String(tool.tool || "qwen_reasoning"),
    source: "qwen_decision_packet",
    status: String(tool.status || "completed"),
    output: String(tool.output || "Qwen used this evidence in the workflow."),
  }));
  return [...mappedLocal, ...mappedQwen];
}

function defaultWorkflowSteps(draft) {
  return [
    {
      name: "Classify inquiry",
      status: "completed",
      evidence: `Detected ${draft.job.category} with ${draft.job.urgency} urgency.`,
    },
    {
      name: "Estimate from price book",
      status: "completed",
      evidence: `Built ${draft.quote.lineItems.length} quote line item(s).`,
    },
    {
      name: "Approval gate",
      status: "needs_review",
      evidence: draft.humanReview.recommendedNextStep,
    },
  ];
}

function buildSafetyGate(draft) {
  const blockers = draft.riskAssessment.blockers.length
    ? draft.riskAssessment.blockers
    : draft.missingDetails;
  const riskLevel =
    draft.riskAssessment.riskLevel || (blockers.length ? "medium" : "low");
  return {
    riskLevel,
    blockers,
    escalationRequired: Boolean(
      draft.riskAssessment.escalationRequired || riskLevel === "high",
    ),
    canSendWithoutApproval: false,
    approvalRequiredReason:
      "QuotePilot enforces an approval gate before customer communication.",
  };
}

function buildQuoteReadiness(job) {
  const draft = job.draft || {};
  const message = job.customerMessage || "";
  const missingDetails = asStringArray(draft.missingDetails);
  const blockers = [...new Set(asStringArray(draft.riskAssessment?.blockers))];
  const policyChecks = asObjectArray(draft.riskAssessment?.policyChecks);
  const failedChecks = policyChecks.filter((item) =>
    /fail|blocked/i.test(String(item.status || "")),
  );
  const warnChecks = policyChecks.filter((item) =>
    /warn|needs/i.test(String(item.status || "")),
  );
  const quoteConfidence = Number(draft.quote?.confidence ?? 0.5);
  const jobConfidence = Number(draft.job?.confidence ?? 0.5);
  const hasLineItems =
    Array.isArray(draft.quote?.lineItems) && draft.quote.lineItems.length > 0;
  const hasSubtotal = Number(draft.quote?.subtotal || 0) > 0;
  const contactText = `${draft.customer?.contact || ""}\n${message}`;
  const hasContact =
    Boolean(String(draft.customer?.contact || "").trim()) ||
    /Customer\/contact:\s*\S/i.test(message) ||
    Boolean(
      extractEmailFromText(contactText) || extractPhoneNumber(contactText),
    );
  const hasLocation =
    Boolean(draft.customer?.location) ||
    /Area:\s*\S|\b(pretoria|johannesburg|centurion|remote|online|sandton|soweto|midrand|cape town|durban)\b/i.test(
      message,
    );
  const hasTiming =
    Boolean(draft.job?.requestedDate || draft.serviceOrder?.schedulingWindow) ||
    /Preferred timing:\s*\S|\b(today|tomorrow|morning|afternoon|evening|friday|monday|tuesday|wednesday|thursday|saturday|sunday|urgent|asap|this week|next week)\b/i.test(
      message,
    );
  const riskLevel = String(
    draft.riskAssessment?.riskLevel || "medium",
  ).toLowerCase();
  const highRisk =
    riskLevel === "high" || Boolean(draft.riskAssessment?.escalationRequired);

  let score = 100;
  if (!hasLineItems || !hasSubtotal) score -= 35;
  score -= Math.min(22, missingDetails.length * 4);
  score -= Math.min(22, blockers.length * 5);
  score -= failedChecks.length * 18;
  score -= warnChecks.length * 4;
  if (!hasContact) score -= 9;
  if (!hasLocation) score -= 8;
  if (!hasTiming) score -= 5;
  if (highRisk) score -= 12;
  if (quoteConfidence < 0.65)
    score -= Math.round((0.65 - quoteConfidence) * 30);
  if (jobConfidence < 0.65) score -= Math.round((0.65 - jobConfidence) * 18);
  score = Math.max(0, Math.min(100, Math.round(score)));

  const reasons = [];
  if (!hasLineItems || !hasSubtotal)
    reasons.push("No usable quote line items were produced.");
  if (missingDetails.length)
    reasons.push(
      `${missingDetails.length} missing detail(s) still need confirmation.`,
    );
  if (blockers.length)
    reasons.push(
      `${blockers.length} blocker(s) or high-impact unknowns detected.`,
    );
  if (failedChecks.length)
    reasons.push(`${failedChecks.length} policy check(s) failed.`);
  if (!hasContact) reasons.push("Customer contact is not confirmed.");
  if (!hasLocation)
    reasons.push("Service area or remote/on-site location is not confirmed.");
  if (!hasTiming) reasons.push("Preferred timing is not confirmed.");
  if (highRisk) reasons.push("Risk gate requires extra review.");
  if (!reasons.length)
    reasons.push(
      "Enough detail is present for a human to review and approve the draft quote.",
    );

  let state = "ready_to_quote";
  if (
    !hasLineItems ||
    !hasSubtotal ||
    failedChecks.length ||
    (highRisk && blockers.length >= 2) ||
    score < 35
  ) {
    state = "blocked";
  } else if (
    missingDetails.length ||
    blockers.length ||
    highRisk ||
    !hasContact ||
    !hasLocation ||
    !hasTiming ||
    score < 80
  ) {
    state = "needs_follow_up";
  }

  const nextAction =
    state === "ready_to_quote"
      ? "Review wording and approve the customer reply."
      : state === "needs_follow_up"
        ? "Send the follow-up questions before treating the estimate as final."
        : "Resolve blockers or revise the draft before approval.";

  return {
    state,
    label:
      state === "ready_to_quote"
        ? "Ready to quote"
        : state === "needs_follow_up"
          ? "Needs follow-up"
          : "Blocked",
    score,
    reasons,
    nextAction,
    evidence: {
      hasLineItems,
      hasSubtotal,
      hasContact,
      hasLocation,
      hasTiming,
      quoteConfidence,
      jobConfidence,
      riskLevel,
      failedPolicyChecks: failedChecks.length,
      warningPolicyChecks: warnChecks.length,
    },
  };
}

function buildAutoReplyDecision(job, settings = {}) {
  const configuredSettings = normalizeSettings(settings);
  const mode = effectiveReplyMode(
    configuredSettings,
    job.source?.from || job.draft?.customer?.contact || "",
    new Date(),
  );
  const readiness = job.quoteReadiness || buildQuoteReadiness(job);
  const draft = job.draft || {};
  const risk = draft.riskAssessment || {};
  const policyChecks = asObjectArray(risk.policyChecks);
  const failedChecks = policyChecks.filter((item) =>
    /fail|blocked/i.test(String(item.status || "")),
  );
  const warningChecks = policyChecks.filter((item) =>
    /warn|needs/i.test(String(item.status || "")),
  );
  const blockers = asStringArray(risk.blockers);
  const missingDetails = asStringArray(draft.missingDetails);
  const followUpQuestions = asStringArray(draft.followUpQuestions);
  const lineItems = Array.isArray(draft.quote?.lineItems)
    ? draft.quote.lineItems
    : [];
  const recipient = extractEmailAddress(
    job.source?.from || draft.customer?.contact || "",
  );
  const reasons = [];

  if (mode === "off") reasons.push("Auto-send is off.");
  if (job.status === "approved") reasons.push("Workflow is already approved.");
  if (!isEmailConfigured()) reasons.push("Email sending is not configured.");
  if (!recipient) reasons.push("No valid customer email address is available.");
  if (recipient && isPlaceholderEmailAddress(recipient))
    reasons.push("Customer email is a demo or placeholder address.");
  if (recipient && isNoReplyAddress(recipient))
    reasons.push("Customer email appears to be a no-reply sender.");
  if (
    recipient &&
    emailUser() &&
    recipient.toLowerCase() === String(emailUser()).toLowerCase()
  ) {
    reasons.push("Customer email matches the sending mailbox.");
  }
  // Date horizon for reply sending: don't auto-send to messages received outside the window.
  // Manual approval is unaffected (this only adds reasons that block automatic send paths).
  if (
    !isWithinSendHorizon(
      configuredSettings,
      job,
      job.source?.receivedAt || job.draft?.customer?.receivedAt || null,
      new Date(),
    )
  ) {
    reasons.push("Message is outside the reply-sending date range.");
  }
  if (mode === "guarded") {
    if (readiness.state !== "ready_to_quote")
      reasons.push("Quote is not in ready-to-quote state.");
    if (Number(readiness.score || 0) < AUTO_REPLY_MIN_READINESS) {
      reasons.push(`Readiness is below ${AUTO_REPLY_MIN_READINESS}/100.`);
    }
    if (String(risk.riskLevel || "medium").toLowerCase() !== "low")
      reasons.push("Risk level is not low.");
    if (risk.escalationRequired) reasons.push("Risk gate requires escalation.");
    if (missingDetails.length)
      reasons.push("Missing details still need confirmation.");
    if (followUpQuestions.length)
      reasons.push("Follow-up questions are still proposed.");
    if (blockers.length) reasons.push("Risk blockers are present.");
    if (failedChecks.length) reasons.push("One or more policy checks failed.");
    if (warningChecks.length)
      reasons.push("One or more policy checks need review.");
    if (!lineItems.length || Number(draft.quote?.subtotal || 0) <= 0)
      reasons.push("No priced quote line item is available.");
    if (Number(draft.quote?.confidence ?? 0) < 0.75)
      reasons.push("Quote confidence is below 0.75.");
  }

  const eligible = reasons.length === 0;
  return {
    enabled: mode !== "off",
    eligible,
    applied: false,
    mode,
    recipient: recipient || null,
    minReadiness: AUTO_REPLY_MIN_READINESS,
    checkedAt: new Date().toISOString(),
    reasons: eligible
      ? [
          mode === "always"
            ? "Always auto-send is on and basic delivery checks passed."
            : "All guarded auto-send checks passed.",
        ]
      : reasons,
    gates: {
      readinessState: readiness.state,
      readinessScore: Number(readiness.score || 0),
      riskLevel: String(risk.riskLevel || "medium").toLowerCase(),
      missingDetails: missingDetails.length,
      followUpQuestions: followUpQuestions.length,
      blockers: blockers.length,
      failedPolicyChecks: failedChecks.length,
      warningPolicyChecks: warningChecks.length,
      lineItems: lineItems.length,
      quoteConfidence: Number(draft.quote?.confidence ?? 0),
    },
  };
}

function isPlaceholderEmailAddress(address) {
  const domain =
    String(address || "")
      .split("@")[1]
      ?.toLowerCase() || "";
  return [
    "example.com",
    "example.org",
    "example.net",
    "example.edu",
    "test.com",
    "invalid",
  ].some(
    (placeholder) =>
      domain === placeholder || domain.endsWith(`.${placeholder}`),
  );
}

function isNoReplyAddress(address) {
  return /^(no-?reply|do-?not-?reply|donotreply|noreply)@/i.test(
    String(address || ""),
  );
}

function buildFollowUpPlan(job) {
  const existing = job.followUp || {};
  const draft = job.draft || {};
  const readiness = job.quoteReadiness || buildQuoteReadiness(job);

  if (existing.status === "done") {
    return {
      ...existing,
      label: "Follow-up done",
      nextAction: "No follow-up action is currently due.",
    };
  }

  if (job.status !== "approved") {
    return {
      status: "waiting_for_approval",
      label: "Waiting for approval",
      dueAt: null,
      completedAt: existing.completedAt || null,
      subject: "",
      body: "",
      nextAction:
        readiness.state === "blocked"
          ? "Resolve quote blockers before scheduling customer follow-up."
          : "Approve the quote before QuotePilot schedules a follow-up.",
    };
  }

  const approvedAt = new Date(
    job.approvedAt || job.updatedAt || job.createdAt || Date.now(),
  );
  const dueAt =
    existing.dueAt ||
    new Date(approvedAt.getTime() + 48 * 60 * 60 * 1000).toISOString();
  const isDue = Date.now() >= new Date(dueAt).getTime();
  const delivery = job.emailDelivery;
  const sentText = delivery?.sent
    ? `The approved quote was emailed to ${delivery.to}.`
    : "The quote was approved, but email delivery was not completed in QuotePilot.";

  return {
    status: isDue ? "due" : "scheduled",
    label: isDue ? "Follow-up due" : "Follow-up scheduled",
    dueAt,
    completedAt: null,
    subject: `Following up: ${draft.reply?.subject || "your quote"}`,
    body: buildFollowUpMessage(job),
    nextAction: isDue
      ? "Copy the follow-up message, send it to the customer, then mark the follow-up done."
      : `${sentText} Follow up if the customer has not responded by ${formatDateTime(dueAt)}.`,
  };
}

function buildFollowUpMessage(job) {
  const draft = job.draft || {};
  const name = draft.customer?.name
    ? draft.customer.name.split(/\s+/)[0]
    : "there";
  const summary = draft.job?.summary || "your service request";
  const amount = formatMoneyPlain(
    draft.quote?.subtotal || 0,
    draft.quote?.currency || "ZAR",
  );
  const questions = asStringArray(draft.followUpQuestions).slice(0, 2);
  const detailLine = questions.length
    ? `I can also confirm these details: ${questions.join(" ")}`
    : "I can also adjust the timing or details if anything has changed.";

  return [
    `Hi ${name},`,
    "",
    `Just following up on the quote for ${summary}. The current draft estimate is ${amount}.`,
    detailLine,
    "",
    "Would you like to go ahead, change the timing, or update any details?",
  ].join("\n");
}

function formatMoneyPlain(amount, currency = "ZAR") {
  return `${currency} ${Math.round(Number(amount || 0)).toLocaleString("en-ZA")}`;
}

function formatDateTime(value) {
  return new Date(value).toLocaleString("en-ZA", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Johannesburg",
  });
}

function calculateAutomationScore(draft) {
  const plan = Array.isArray(draft.automationPlan) ? draft.automationPlan : [];
  const agentOwned = plan.filter((step) => step.owner !== "human");
  const completedAgentSteps = agentOwned.filter(
    (step) => step.status === "completed",
  ).length;
  const agentStepRatio = agentOwned.length
    ? completedAgentSteps / agentOwned.length
    : 0.7;
  const quoteConfidence = Number(draft.quote?.confidence ?? 0.65);
  const hasQuote =
    Array.isArray(draft.quote?.lineItems) && draft.quote.lineItems.length > 0;
  const hasReply = Boolean(draft.reply?.body);
  const handledMissingDetails = Boolean(
    draft.missingDetails?.length && draft.followUpQuestions?.length,
  );
  const approvalGate = draft.humanReview?.needsApproval !== false;

  const score =
    30 +
    agentStepRatio * 25 +
    quoteConfidence * 15 +
    (hasQuote ? 10 : 0) +
    (hasReply ? 8 : 0) +
    (handledMissingDetails ? 7 : 0) +
    (approvalGate ? 5 : 0);

  return Math.max(35, Math.min(95, Math.round(score)));
}

function appendRunStep(agentRun, step) {
  const run = agentRun || { steps: [], tools: [] };
  const completesApproval =
    step.name === "Approval gate" ||
    step.name === "Guarded auto-send gate" ||
    step.name === "Always auto-send mode";
  return {
    ...run,
    finalState: completesApproval ? "approved" : run.finalState,
    steps: [
      ...(Array.isArray(run.steps) ? run.steps : []),
      {
        ...step,
        completedAt: new Date().toISOString(),
      },
    ],
  };
}

function asStringArray(value) {
  return Array.isArray(value)
    ? value.map((item) => String(item)).filter(Boolean)
    : [];
}

function asObjectArray(value) {
  return Array.isArray(value)
    ? value.filter((item) => item && typeof item === "object")
    : [];
}

function normalizeDraft(draft) {
  const lineItems = Array.isArray(draft?.quote?.lineItems)
    ? draft.quote.lineItems
    : [];
  const normalizedItems = lineItems.map((item) => {
    const quantity = Number(item.quantity ?? 1) || 1;
    const unitPrice = Number(item.unitPrice ?? 0) || 0;
    const total = Number(item.total ?? quantity * unitPrice) || 0;
    return {
      label: String(item.label || "Service item"),
      basis: String(item.basis || "Estimated from customer message"),
      quantity,
      unitPrice,
      total,
    };
  });

  const computedSubtotal = normalizedItems.reduce(
    (sum, item) => sum + item.total,
    0,
  );
  const qwenSubtotal = Number(draft?.quote?.subtotal);
  const subtotal = qwenSubtotal > 0 ? qwenSubtotal : computedSubtotal;

  return {
    customer: {
      name: draft?.customer?.name ?? null,
      contact: draft?.customer?.contact ?? null,
      location: draft?.customer?.location ?? null,
    },
    job: {
      category: String(draft?.job?.category || "General service request"),
      summary: String(
        draft?.job?.summary || "Customer requested a service quote.",
      ),
      urgency: String(draft?.job?.urgency || "normal"),
      requestedDate: draft?.job?.requestedDate ?? null,
      confidence: Number(draft?.job?.confidence ?? 0.5),
    },
    missingDetails: Array.isArray(draft?.missingDetails)
      ? draft.missingDetails.map(String)
      : [],
    quote: {
      currency: String(draft?.quote?.currency || "ZAR"),
      lineItems: normalizedItems,
      subtotal,
      disclaimer: String(
        draft?.quote?.disclaimer ||
          "Draft estimate only. A human must approve before sending.",
      ),
      confidence: Number(draft?.quote?.confidence ?? 0.5),
    },
    reply: {
      subject: String(draft?.reply?.subject || "Draft quote for your request"),
      body: String(
        draft?.reply?.body ||
          "Thanks for your message. We are reviewing your request and will confirm details shortly.",
      ),
    },
    serviceOrder: {
      priority: String(
        draft?.serviceOrder?.priority ||
          (draft?.job?.urgency === "urgent" ? "high" : "normal"),
      ),
      schedulingWindow:
        draft?.serviceOrder?.schedulingWindow ??
        draft?.job?.requestedDate ??
        null,
      estimatedDuration: draft?.serviceOrder?.estimatedDuration ?? null,
      dispatchReadiness: String(
        draft?.serviceOrder?.dispatchReadiness || "blocked",
      ),
    },
    riskAssessment: {
      riskLevel: String(
        draft?.riskAssessment?.riskLevel ||
          (draft?.missingDetails?.length ? "medium" : "low"),
      ),
      blockers: asStringArray(draft?.riskAssessment?.blockers),
      policyChecks: (asObjectArray(draft?.riskAssessment?.policyChecks).length
        ? asObjectArray(draft?.riskAssessment?.policyChecks)
        : defaultPolicyChecks(draft)
      ).map((item) => ({
        check: String(item.check || "Policy check"),
        status: String(item.status || "warn"),
        reason: String(item.reason || "Needs human review."),
      })),
      escalationRequired: Boolean(draft?.riskAssessment?.escalationRequired),
    },
    followUpQuestions: asStringArray(draft?.followUpQuestions).length
      ? asStringArray(draft?.followUpQuestions)
      : defaultFollowUpQuestions(draft),
    approvalChecklist: asStringArray(draft?.approvalChecklist).length
      ? asStringArray(draft?.approvalChecklist)
      : defaultApprovalChecklist(draft),
    toolResults: asObjectArray(draft?.toolResults).map((item) => ({
      tool: String(item.tool || "qwen_reasoning"),
      status: String(item.status || "completed"),
      output: String(item.output || "Workflow evidence produced."),
    })),
    autopilotWorkflow: {
      objective: String(
        draft?.autopilotWorkflow?.objective ||
          "Convert customer inquiry into a reviewed quote package.",
      ),
      completionState: String(
        draft?.autopilotWorkflow?.completionState || "needs_human_review",
      ),
      steps: asObjectArray(draft?.autopilotWorkflow?.steps).map((item) => ({
        name: String(item.name || "Workflow step"),
        status: String(item.status || "completed"),
        evidence: String(item.evidence || "Completed by the agent workflow."),
      })),
    },
    automationPlan: (asObjectArray(draft?.automationPlan).length
      ? asObjectArray(draft?.automationPlan)
      : defaultAutomationPlan(draft)
    ).map((item) => ({
      step: String(item.step || "Workflow step"),
      owner: String(item.owner || "agent"),
      status: String(item.status || "pending"),
    })),
    humanReview: {
      needsApproval: true,
      risks: asStringArray(draft?.humanReview?.risks),
      recommendedNextStep: String(
        draft?.humanReview?.recommendedNextStep ||
          "Review the quote before sending.",
      ),
    },
    memoryUpdate: {
      factsToRemember: asStringArray(draft?.memoryUpdate?.factsToRemember),
    },
  };
}

function defaultPolicyChecks(draft) {
  return [
    {
      check: "Approval gate required",
      status: "pass",
      reason:
        "The quote is held until manual approval or configured auto-send gates pass.",
    },
    {
      check: "Price book grounding",
      status: draft?.quote?.lineItems?.length ? "pass" : "warn",
      reason: draft?.quote?.lineItems?.length
        ? "The quote includes itemized pricing."
        : "No line items were produced.",
    },
    {
      check: "Missing detail handling",
      status: draft?.missingDetails?.length ? "warn" : "pass",
      reason: draft?.missingDetails?.length
        ? "The agent identified missing information before final confirmation."
        : "No missing details were flagged.",
    },
  ];
}

function defaultFollowUpQuestions(draft) {
  const missing = asStringArray(draft?.missingDetails);
  if (!missing.length) {
    return [
      "Please confirm that the proposed quote and timing are acceptable.",
    ];
  }
  return missing.slice(0, 5).map((item) => `Please confirm: ${item}.`);
}

function defaultApprovalChecklist(draft) {
  return [
    "Confirm customer contact and location.",
    "Check that every price comes from the price book or is marked as an estimate.",
    "Review risk notes and missing details.",
    "Approve the reply before sending it to the customer.",
    `Confirm subtotal: ${draft?.quote?.currency || "ZAR"} ${Number(draft?.quote?.subtotal || 0).toFixed(0)}.`,
  ];
}

function defaultAutomationPlan(draft) {
  return [
    {
      step: "Classify the customer inquiry",
      owner: "agent",
      status: "completed",
    },
    {
      step: "Draft quote from price book",
      owner: "agent",
      status: "completed",
    },
    {
      step: "Review missing details and risks",
      owner: "agent",
      status: "completed",
    },
    {
      step: "Approve customer reply",
      owner: "human",
      status:
        draft?.humanReview?.needsApproval === false ? "completed" : "pending",
    },
  ];
}

function createMockDraft({ customerMessage }) {
  const urgent = /today|tomorrow|urgent|asap|emergency/i.test(customerMessage);
  const subtotal = urgent ? 1050 : 800;
  return {
    customer: { name: null, contact: null, location: "South Africa" },
    job: {
      category: "Home repair",
      summary: customerMessage.slice(0, 180),
      urgency: urgent ? "urgent" : "normal",
      requestedDate: urgent ? "Soon" : null,
      confidence: 0.72,
    },
    missingDetails: [
      "Customer name",
      "Exact address",
      "Photos or more detail about the issue",
    ],
    quote: {
      currency: "ZAR",
      lineItems: [
        {
          label: "Call-out / assessment",
          basis: "Standard assessment fee",
          quantity: 1,
          unitPrice: 350,
          total: 350,
        },
        {
          label: "First hour labor",
          basis: "Initial repair estimate",
          quantity: 1,
          unitPrice: 450,
          total: 450,
        },
        ...(urgent
          ? [
              {
                label: "Urgency surcharge",
                basis: "Same-day or next-day request",
                quantity: 1,
                unitPrice: 250,
                total: 250,
              },
            ]
          : []),
      ],
      subtotal,
      disclaimer:
        "Draft estimate only. Final price depends on inspection and parts.",
      confidence: 0.68,
    },
    reply: {
      subject: "Draft estimate for your service request",
      body: `Thanks for reaching out. Based on your message, the estimated starting cost is ZAR ${subtotal}. Could you please send your exact location, preferred time, and a photo or short description of the issue? A human will confirm the final quote before anything is booked.`,
    },
    serviceOrder: {
      priority: urgent ? "high" : "normal",
      schedulingWindow: urgent ? "Next available appointment" : null,
      estimatedDuration: "1 to 2 hours",
      dispatchReadiness: "blocked",
    },
    riskAssessment: {
      riskLevel: urgent ? "medium" : "low",
      blockers: ["Exact address and customer contact are missing."],
      policyChecks: [
        {
          check: "Approval gate required",
          status: "pass",
          reason: "Draft is held until an approval gate passes.",
        },
        {
          check: "Price book grounding",
          status: "pass",
          reason: "All numeric prices came from the local price book.",
        },
        {
          check: "Damage risk",
          status: urgent ? "warn" : "pass",
          reason: urgent
            ? "Possible water damage was mentioned."
            : "No damage risk detected.",
        },
      ],
      escalationRequired: false,
    },
    followUpQuestions: [
      "What is your exact address or suburb?",
      "What time tomorrow morning would work best?",
      "Can you send a photo of the leak under the cabinet?",
    ],
    approvalChecklist: [
      "Confirm the customer contact details.",
      "Confirm the location is within the service area.",
      "Check whether the urgency surcharge should apply.",
      "Approve the reply before sending.",
    ],
    toolResults: [
      {
        tool: "price_book_lookup",
        status: "completed",
        output: "Matched call-out fee, labor, and urgency surcharge.",
      },
      {
        tool: "risk_gate",
        status: urgent ? "warning" : "completed",
        output: urgent
          ? "Urgent timing or damage language detected."
          : "No urgent risk detected.",
      },
    ],
    autopilotWorkflow: {
      objective:
        "Turn an inbound service inquiry into a reviewed quote package.",
      completionState: "needs_human_review",
      steps: [
        {
          name: "Parse inquiry",
          status: "completed",
          evidence: "Extracted service type, timing, and damage concern.",
        },
        {
          name: "Price quote",
          status: "completed",
          evidence: "Used the local price book to build line items.",
        },
        {
          name: "Risk gate",
          status: "needs_review",
          evidence:
            "Human must confirm missing location and urgency surcharge.",
        },
      ],
    },
    automationPlan: [
      {
        step: "Extract customer and job details",
        owner: "agent",
        status: "completed",
      },
      { step: "Calculate draft estimate", owner: "agent", status: "completed" },
      {
        step: "Ask for missing information",
        owner: "agent",
        status: "completed",
      },
      { step: "Approve and send response", owner: "human", status: "pending" },
    ],
    humanReview: {
      needsApproval: true,
      risks: [
        "The customer has not confirmed exact location or full job details.",
      ],
      recommendedNextStep:
        "Ask the customer for missing details, then approve or revise the quote.",
    },
    memoryUpdate: {
      factsToRemember: ["Customer is requesting a home repair quote."],
    },
  };
}

function createMockRevision(job, notes) {
  const revised = structuredClone(job.draft);
  revised.reply.body = `${revised.reply.body}\n\nReviewer update: ${notes}`;
  revised.humanReview.recommendedNextStep =
    "Review the revised wording and approve if it is ready.";
  return revised;
}

async function serveStatic(req, res) {
  const requestUrl = new URL(req.url, `http://${req.headers.host}`);
  const pathname =
    requestUrl.pathname === "/"
      ? "/index.html"
      : decodeURIComponent(requestUrl.pathname);
  const safePath = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  const fullPath = join(publicDir, safePath);

  if (!fullPath.startsWith(publicDir)) {
    sendText(res, 403, "Forbidden");
    return;
  }

  try {
    const type = contentTypes[extname(fullPath)] || "application/octet-stream";
    const body = await readFile(fullPath);
    res.writeHead(200, { "content-type": type });
    res.end(body);
  } catch {
    sendText(res, 404, "Not found");
  }
}

async function handleApi(req, res) {
  const requestUrl = new URL(req.url, `http://${req.headers.host}`);
  const parts = requestUrl.pathname.split("/").filter(Boolean);

  if (req.method === "GET" && requestUrl.pathname === "/api/health") {
    const state = await loadState();
    const settings = normalizeSettings(state.settings);
    sendJson(res, 200, {
      ok: true,
      model: MODEL,
      qwenConfigured: MOCK_QWEN || Boolean(API_KEY),
      mockMode: MOCK_QWEN,
      endpointLabel: endpointLabel(BASE_URL),
      emailConfigured: isEmailConfigured(),
      emailUser: emailUser(),
      emailAutoSyncEnabled: settings.emailAutoSyncEnabled,
      autoReplyMode: settings.autoReplyMode,
      autoReplyEnabled: settings.autoReplyEnabled,
      replySendingPaused: settings.replySendingPaused,
      inboxSyncHorizon: settings.inboxSyncHorizon,
      replySendHorizon: settings.replySendHorizon,
      autoSyncSchedule: settings.emailAutoSyncSchedule,
      autoSyncIntervalMs: settings.emailAutoSyncIntervalMs,
      inboxSyncBatchSize: settings.inboxSyncBatchSize,
      holidayCountry: settings.holidayCountry,
      sendSchedule: settings.sendSchedule,
      qwenContext: settings.qwenContext,
    });
    return;
  }

  if (
    req.method === "GET" &&
    requestUrl.pathname === "/api/holidays/countries"
  ) {
    try {
      sendJson(res, 200, { countries: await fetchAvailableCountries() });
    } catch (error) {
      sendJson(res, error.statusCode || 502, {
        error: error.message || "Could not load countries.",
      });
    }
    return;
  }

  if (req.method === "GET" && requestUrl.pathname === "/api/holidays") {
    const country = normalizeCountryCode(
      requestUrl.searchParams.get("country"),
    );
    if (!country) {
      sendJson(res, 200, { country: "", dates: [], names: {} });
      return;
    }
    try {
      sendJson(res, 200, await getHolidays(country));
    } catch (error) {
      sendJson(res, error.statusCode || 502, {
        error: error.message || "Could not load holidays.",
      });
    }
    return;
  }

  if (req.method === "GET" && requestUrl.pathname === "/api/settings") {
    const state = await loadState();
    const settings = normalizeSettings(state.settings);
    sendJson(res, 200, {
      settings,
      priceBook: parsePriceBook(settings.priceBookText, {
        detectedFormat: "saved_text",
        sourceName: "Saved setup",
      }),
    });
    return;
  }

  if (req.method === "POST" && requestUrl.pathname === "/api/settings") {
    const body = await readBody(req);
    const state = await loadState();
    const current = normalizeSettings(state.settings);
    const updates = {};
    if (Object.hasOwn(body, "businessProfile")) {
      updates.businessProfile = String(body.businessProfile || "").trim();
    }
    if (Object.hasOwn(body, "qwenContext")) {
      updates.qwenContext = String(body.qwenContext || "").trim();
    }
    if (Object.hasOwn(body, "priceBookText")) {
      updates.priceBookText = String(body.priceBookText || "").trim();
      updates.priceBookUpdatedAt = new Date().toISOString();
    }
    if (Object.hasOwn(body, "emailAutoSyncEnabled")) {
      updates.emailAutoSyncEnabled = body.emailAutoSyncEnabled !== false;
    }
    if (Object.hasOwn(body, "emailAutoSyncSchedule")) {
      updates.emailAutoSyncSchedule = prepareEmailSyncScheduleForSave(
        body.emailAutoSyncSchedule,
        current.emailAutoSyncIntervalMs,
        new Date(),
        current.holidayCountry,
      );
      updates.emailAutoSyncIntervalMs =
        updates.emailAutoSyncSchedule.mode === "interval" ||
        updates.emailAutoSyncSchedule.mode === "scheduled"
          ? emailSyncScheduleToMs(updates.emailAutoSyncSchedule)
          : current.emailAutoSyncIntervalMs;
    }
    if (Object.hasOwn(body, "emailAutoSyncIntervalMs")) {
      updates.emailAutoSyncIntervalMs = normalizeEmailSyncIntervalMs(
        body.emailAutoSyncIntervalMs,
      );
      updates.emailAutoSyncSchedule = intervalScheduleFromMs(
        updates.emailAutoSyncIntervalMs,
      );
    }
    if (Object.hasOwn(body, "inboxSyncBatchSize")) {
      updates.inboxSyncBatchSize = normalizeInboxSyncBatchSize(
        body.inboxSyncBatchSize,
      );
    }
    if (Object.hasOwn(body, "sendSchedule")) {
      updates.sendSchedule = prepareEmailSyncScheduleForSave(
        body.sendSchedule,
        current.emailAutoSyncIntervalMs,
        new Date(),
        current.holidayCountry,
      );
    }
    if (Object.hasOwn(body, "autoReplyEnabled")) {
      updates.autoReplyEnabled = body.autoReplyEnabled === true;
      updates.autoReplyMode =
        body.autoReplyEnabled === true ? "guarded" : "off";
    }
    if (Object.hasOwn(body, "autoReplyMode")) {
      updates.autoReplyMode = normalizeAutoReplyMode(body.autoReplyMode);
      updates.autoReplyEnabled = updates.autoReplyMode !== "off";
    }
    if (Object.hasOwn(body, "replySendingPaused")) {
      updates.replySendingPaused = body.replySendingPaused === true;
    }
    if (Object.hasOwn(body, "inboxSyncHorizon")) {
      updates.inboxSyncHorizon = normalizeMessageHorizon(body.inboxSyncHorizon);
    }
    if (Object.hasOwn(body, "replySendHorizon")) {
      updates.replySendHorizon = normalizeMessageHorizon(body.replySendHorizon);
    }
    if (Object.hasOwn(body, "holidayCountry")) {
      updates.holidayCountry = normalizeCountryCode(body.holidayCountry);
    }
    const settings = normalizeSettings({ ...current, ...updates });
    state.settings = settings;
    await saveState(state);
    if (settings.emailAutoSyncSchedule.mode === "scheduled") {
      refreshScheduleHolidays(settings.emailAutoSyncSchedule).catch(() => {});
    } else if (settings.holidayCountry !== current.holidayCountry) {
      refreshActiveHolidays(settings.holidayCountry).catch(() => {});
    }
    // Resuming reply sending: release any replies that were held while paused, without
    // waiting for the next dispatcher tick.
    if (
      Object.hasOwn(body, "replySendingPaused") &&
      current.replySendingPaused === true &&
      settings.replySendingPaused === false
    ) {
      dispatchScheduledSends().catch(() => {});
    }
    const replyModeChanged =
      Object.hasOwn(body, "autoReplyEnabled") ||
      Object.hasOwn(body, "autoReplyMode") ||
      Object.hasOwn(body, "sendSchedule");
    const autoRun =
      replyModeChanged &&
      (settings.autoReplyMode === "always" || hasWindowedAlways(settings))
        ? await runAlwaysAutoSend({ trigger: "settings" })
        : null;
    const latestState = await loadState();
    sendJson(res, 200, {
      settings: normalizeSettings(latestState.settings),
      autoRun,
      jobs: latestState.jobs,
      messages: latestState.inbox,
      priceBook: parsePriceBook(latestState.settings.priceBookText, {
        detectedFormat: "saved_text",
        sourceName: "Saved setup",
      }),
    });
    return;
  }

  if (
    req.method === "POST" &&
    requestUrl.pathname === "/api/business-profile/parse"
  ) {
    const body = await readBody(req);
    const result = await parseBusinessProfileInput({
      fileName: body.fileName,
      text: body.text,
      contentBase64: body.contentBase64,
      contentType: body.contentType,
    });
    sendJson(res, 200, result);
    return;
  }

  if (
    req.method === "POST" &&
    requestUrl.pathname === "/api/business-profile/import-url"
  ) {
    const body = await readBody(req);
    const result = await importBusinessProfileFromUrl(body.url);
    sendJson(res, 200, result);
    return;
  }

  if (
    req.method === "POST" &&
    requestUrl.pathname === "/api/intake-attachment/parse"
  ) {
    const body = await readBody(req);
    const result = await parseIntakeAttachmentInput({
      fileName: String(body.fileName || "customer-attachment.txt"),
      contentBase64: String(body.contentBase64 || ""),
      contentType: String(body.contentType || ""),
    });
    sendJson(res, 200, result);
    return;
  }

  if (
    req.method === "POST" &&
    requestUrl.pathname === "/api/price-book/parse"
  ) {
    const body = await readBody(req);
    const result = await parsePriceBookInput({
      fileName: String(body.fileName || "manual-input.txt"),
      text: String(body.text || ""),
      contentBase64: String(body.contentBase64 || ""),
    });
    sendJson(res, 200, result);
    return;
  }

  if (
    req.method === "POST" &&
    requestUrl.pathname === "/api/price-book/import-url"
  ) {
    const body = await readBody(req);
    const result = await importPriceBookFromUrl(body.url);
    sendJson(res, 200, result);
    return;
  }

  if (req.method === "GET" && requestUrl.pathname === "/api/jobs") {
    const state = await loadState();
    sendJson(res, 200, { jobs: state.jobs });
    return;
  }

  if (req.method === "DELETE" && requestUrl.pathname === "/api/jobs") {
    const body = await readBody(req);
    const result = await deleteJobs({
      ids: Array.isArray(body.ids) ? body.ids : [],
      all: body.all === true,
    });
    sendJson(res, 200, result);
    return;
  }

  if (req.method === "GET" && requestUrl.pathname === "/api/inbox") {
    const state = await loadState();
    const triageChanged = await applyHybridInboxTriage(state);
    if (triageChanged) await saveState(state);
    sendJson(res, 200, { messages: state.inbox });
    return;
  }

  if (req.method === "GET" && requestUrl.pathname === "/api/inbox/deleted") {
    const state = await loadState();
    sendJson(res, 200, {
      deletedInboxMessages: state.deletedInboxMessages || [],
      suppressedMessageIds: state.deletedInboxMessageIds || [],
    });
    return;
  }

  if (req.method === "POST" && requestUrl.pathname === "/api/inbox/restore") {
    const body = await readBody(req);
    const result = await restoreDeletedInboxMessages({
      messageIds: Array.isArray(body.messageIds) ? body.messageIds : [],
      all: body.all === true,
      from: body.from,
      to: body.to,
      at: body.at,
      onDate: body.onDate,
    });
    let syncResult = null;
    if (result.restored && body.sync !== false && isEmailConfigured()) {
      syncResult = await syncInboxState({ runAutoSend: false });
    }
    const latestState = await loadState();
    sendJson(res, 200, {
      ...result,
      deletedInboxMessages: latestState.deletedInboxMessages || [],
      suppressedMessageIds: latestState.deletedInboxMessageIds || [],
      messages: latestState.inbox,
      jobs: latestState.jobs,
      sync: syncResult,
    });
    return;
  }

  if (
    req.method === "POST" &&
    (requestUrl.pathname === "/api/adapters/webhook" ||
      requestUrl.pathname === "/api/inbox/ingest")
  ) {
    assertAdapterWebhookAuthorized(req);
    const body = await readBody(req);
    const deferAutoRun = requestUrl.searchParams.get("deferAutoRun") === "1";
    const result = await ingestAdapterInboxMessage(body, {
      runAutoSend: !deferAutoRun,
    });
    sendJson(res, result.added ? 201 : 200, result);
    return;
  }

  if (req.method === "DELETE" && requestUrl.pathname === "/api/inbox") {
    const body = await readBody(req);
    const hasSelectedIds = Array.isArray(body.ids);
    const result = await deleteInboxMessages({
      ids: hasSelectedIds ? body.ids : [],
      all: hasSelectedIds ? body.all === true : true,
    });
    sendJson(res, 200, result);
    return;
  }

  if (req.method === "POST" && requestUrl.pathname === "/api/inbox/sync") {
    if (!isEmailConfigured()) {
      sendJson(res, 400, {
        error:
          "The email connector is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD to sync real email.",
      });
      return;
    }
    const deferAutoRun = requestUrl.searchParams.get("deferAutoRun") === "1";
    const result = await syncInboxState({ runAutoSend: !deferAutoRun });
    sendJson(res, 200, result);
    return;
  }

  if (req.method === "POST" && requestUrl.pathname === "/api/autopilot/run") {
    const autoRun = await runAlwaysAutoSend({ trigger: "ui" });
    const latestState = await loadState();
    sendJson(res, 200, {
      autoRun,
      jobs: latestState.jobs,
      messages: latestState.inbox,
    });
    return;
  }

  if (req.method === "GET" && requestUrl.pathname === "/api/metrics") {
    const state = await loadState();
    const triageChanged = await applyHybridInboxTriage(state);
    if (triageChanged) await saveState(state);
    sendJson(res, 200, buildMetrics(state.jobs, state.inbox));
    return;
  }

  if (req.method === "DELETE" && requestUrl.pathname === "/api/data") {
    const body = await readBody(req);
    const result = await clearLocalData({
      includeMessages: body.includeMessages === true,
    });
    sendJson(res, 200, result);
    return;
  }

  if (
    parts[0] === "api" &&
    parts[1] === "inbox" &&
    parts[2] &&
    !parts[3] &&
    req.method === "DELETE"
  ) {
    const result = await deleteInboxMessages({ ids: [parts[2]], all: false });
    sendJson(res, 200, result);
    return;
  }

  if (
    parts[0] === "api" &&
    parts[1] === "jobs" &&
    parts[2] &&
    parts[3] === "export" &&
    req.method === "GET"
  ) {
    const state = await loadState();
    const job = state.jobs.find((item) => item.id === parts[2]);
    if (!job) {
      sendJson(res, 404, { error: "Job not found." });
      return;
    }
    sendJson(res, 200, buildDecisionPacket(job));
    return;
  }

  if (
    parts[0] === "api" &&
    parts[1] === "inbox" &&
    parts[2] &&
    parts[3] === "convert" &&
    req.method === "POST"
  ) {
    const body = await readBody(req);
    const state = await loadState();
    const message = state.inbox.find((item) => item.id === parts[2]);
    if (!message) {
      sendJson(res, 404, { error: "Inbox message not found." });
      return;
    }

    if (message.status === "converted" && message.convertedJobId) {
      const existingJob = state.jobs.find(
        (job) => job.id === message.convertedJobId,
      );
      if (existingJob) {
        sendJson(res, 200, { job: existingJob, reused: true });
        return;
      }
    }

    if (inboxConversionPromises.has(message.id)) {
      const job = await inboxConversionPromises.get(message.id);
      sendJson(res, 200, { job, reused: true });
      return;
    }

    const conversionPromise = createDraft({
      customerMessage: formatInboxMessage(message),
      businessProfile: String(body.businessProfile || "").trim(),
      priceBookText: String(body.priceBookText || "").trim(),
      qwenContext: body.qwenContext,
      source: inboxMessageSource(message),
    });
    inboxConversionPromises.set(message.id, conversionPromise);

    let job;
    try {
      job = await conversionPromise;
    } finally {
      inboxConversionPromises.delete(message.id);
    }

    const latestState = await loadState();
    const latestMessage = latestState.inbox.find(
      (item) => item.id === message.id,
    );
    if (latestMessage) {
      latestMessage.status = "converted";
      latestMessage.convertedJobId = job.id;
      latestMessage.convertedAt = new Date().toISOString();
      await saveState(latestState);
    }

    sendJson(res, 201, { job });
    return;
  }

  if (req.method === "POST" && requestUrl.pathname === "/api/drafts") {
    const body = await readBody(req);
    if (
      !body.customerMessage ||
      String(body.customerMessage).trim().length < 10
    ) {
      sendJson(res, 400, {
        error: "Please enter a customer message with enough detail.",
      });
      return;
    }
    const job = await createDraft({
      customerMessage: String(body.customerMessage).trim(),
      businessProfile: String(body.businessProfile || "").trim(),
      priceBookText: String(body.priceBookText || "").trim(),
      qwenContext: body.qwenContext,
      source: normalizeDraftSource(body.source),
    });
    sendJson(res, 201, { job });
    return;
  }

  if (
    parts[0] === "api" &&
    parts[1] === "jobs" &&
    parts[2] &&
    req.method === "POST"
  ) {
    const id = parts[2];
    const action = parts[3];

    if (action === "approve") {
      const job = await approveDraft(id);
      sendJson(res, 200, { job });
      return;
    }

    if (action === "follow-up") {
      const job = await completeFollowUp(id);
      sendJson(res, 200, { job });
      return;
    }

    if (action === "revise") {
      const body = await readBody(req);
      if (!body.notes || String(body.notes).trim().length < 3) {
        sendJson(res, 400, { error: "Please add revision notes." });
        return;
      }
      const job = await reviseDraft(id, String(body.notes).trim());
      sendJson(res, 200, { job });
      return;
    }

    if (action === "schedule-send") {
      const body = await readBody(req);
      const job = await scheduleJobSend(id, body.scheduledSendAt ?? null);
      sendJson(res, 200, { job });
      return;
    }
  }

  sendJson(res, 404, { error: "API route not found." });
}

function endpointLabel(rawUrl) {
  try {
    const host = new URL(rawUrl).host;
    if (host.includes("ap-southeast-1") || host.includes("dashscope-intl")) {
      return "Singapore endpoint";
    }
    return "configured endpoint";
  } catch {
    return "configured endpoint";
  }
}

function buildDecisionPacket(job) {
  return {
    product: "QuotePilot",
    track: "Track 4: Autopilot Agent",
    generatedAt: new Date().toISOString(),
    jobId: job.id,
    status: job.status,
    customerMessage: job.customerMessage,
    qwenModel: job.agentRun?.model || MODEL,
    businessContext: job.businessProfile,
    operationalContext: job.operationalContext,
    agentRun: job.agentRun,
    quoteReadiness: job.quoteReadiness,
    followUp: job.followUp,
    draft: job.draft,
    approval: {
      required: job.approvalMode !== "auto",
      mode:
        job.approvalMode || (job.status === "approved" ? "manual" : "pending"),
      approvedAt: job.approvedAt || null,
      revisionNotes: job.revisionNotes || [],
      emailDelivery: job.emailDelivery || null,
      autoReply: job.autoReply || null,
    },
    submissionEvidence: [
      "Handles ambiguous customer messages.",
      "Invokes local workflow tools before calling Qwen.",
      "Uses Qwen Cloud to produce a structured decision packet.",
      "Computes deterministic quote readiness before approval.",
      "Schedules post-approval follow-up work.",
      "Supports guarded auto-send after deterministic safety and readiness gates pass, plus an explicit Always mode for full autopilot demos.",
      "Stores workflow history for auditability and memory.",
    ],
  };
}

function formatInboxMessage(message) {
  return [
    `Channel: ${labelForAdapterChannel(message.channel || "email")}`,
    `From: ${message.from}`,
    `Subject: ${message.subject}`,
    `Received: ${message.receivedAt}`,
    "",
    message.body,
  ].join("\n");
}

function buildMetrics(jobs, inbox) {
  const totalJobs = jobs.length;
  const approvedJobs = jobs.filter((job) => job.status === "approved").length;
  const needsReview = jobs.filter(
    (job) => job.status === "needs_review",
  ).length;
  const totalQuoteValue = jobs.reduce(
    (sum, job) => sum + Number(job.draft?.quote?.subtotal || 0),
    0,
  );
  const scoredJobs = jobs.filter((job) =>
    Number.isFinite(job.agentRun?.automationScore),
  );
  const averageAutomationScore = scoredJobs.length
    ? Math.round(
        scoredJobs.reduce((sum, job) => sum + job.agentRun.automationScore, 0) /
          scoredJobs.length,
      )
    : 0;
  const toolInvocations = jobs.reduce(
    (sum, job) =>
      sum +
      (Array.isArray(job.agentRun?.tools) ? job.agentRun.tools.length : 0),
    0,
  );
  const riskCounts = countBy(
    jobs,
    (job) => job.draft?.riskAssessment?.riskLevel || "unknown",
  );
  const readinessCounts = countBy(
    jobs,
    (job) => job.quoteReadiness?.state || "unknown",
  );
  const followUpCounts = countBy(
    jobs,
    (job) => job.followUp?.status || "waiting_for_approval",
  );
  const categoryCounts = countBy(
    jobs,
    (job) => job.draft?.job?.category || "unknown",
  );
  const inboxCounts = countBy(inbox, (message) => message.status || "new");
  const actionableInbox = inbox.filter((message) => {
    const triage = message.triage?.kind
      ? message.triage
      : triageInboxMessage(message);
    return (
      message.status === "converted" ||
      triage.kind === "service_request" ||
      triage.kind === "needs_review"
    );
  });
  const filteredInboxMessages = inbox.length - actionableInbox.length;
  const approvalRate = totalJobs
    ? Math.round((approvedJobs / totalJobs) * 100)
    : 0;
  const averageQuoteValue = totalJobs
    ? Math.round(totalQuoteValue / totalJobs)
    : 0;

  return {
    totals: {
      totalJobs,
      approvedJobs,
      needsReview,
      approvalRate,
      totalQuoteValue,
      averageQuoteValue,
      averageAutomationScore,
      toolInvocations,
      inboxMessages: inbox.length,
      actionableInboxMessages: actionableInbox.length,
      filteredInboxMessages,
      convertedInboxMessages: actionableInbox.filter(
        (message) => message.status === "converted",
      ).length,
      readyToQuote: jobs.filter(
        (job) => job.quoteReadiness?.state === "ready_to_quote",
      ).length,
      blockedQuotes: jobs.filter(
        (job) => job.quoteReadiness?.state === "blocked",
      ).length,
      followUpsDue: jobs.filter((job) => job.followUp?.status === "due").length,
      followUpsScheduled: jobs.filter(
        (job) => job.followUp?.status === "scheduled",
      ).length,
    },
    riskCounts,
    readinessCounts,
    followUpCounts,
    categoryCounts,
    inboxCounts,
    recentActivity: jobs.slice(0, 5).map((job) => ({
      id: job.id,
      status: job.status,
      category: job.draft?.job?.category || "Unknown",
      risk: job.draft?.riskAssessment?.riskLevel || "unknown",
      readiness: job.quoteReadiness?.state || "unknown",
      followUp: job.followUp?.status || "waiting_for_approval",
      subtotal: job.draft?.quote?.subtotal || 0,
      createdAt: job.createdAt,
      source: job.source?.type || "manual_intake",
    })),
  };
}

function countBy(items, picker) {
  return items.reduce((counts, item) => {
    const key = String(picker(item) || "unknown");
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
}

const server = createServer(async (req, res) => {
  try {
    if (req.url?.startsWith("/api/")) {
      await handleApi(req, res);
      return;
    }
    await serveStatic(req, res);
  } catch (error) {
    const status = error.statusCode || 500;
    console.error(
      `[${new Date().toISOString()}] ${req.method} ${req.url} failed ${status}: ${safeErrorMessage(error)}`,
    );
    sendJson(res, status, {
      error: error.message || "Server error",
      upstream:
        process.env.NODE_ENV === "development" ? error.upstream : undefined,
    });
  }
});

server.listen(PORT, () => {
  console.log(`QuotePilot running at http://localhost:${PORT}`);
  console.log(`Qwen model: ${MODEL}${MOCK_QWEN ? " (mock mode)" : ""}`);
  startBackgroundEmailSync();
  startScheduledSendDispatcher();
  loadState()
    .then((state) => {
      const settings = normalizeSettings(state.settings);
      if (settings.emailAutoSyncSchedule.mode === "scheduled")
        return refreshScheduleHolidays(settings.emailAutoSyncSchedule);
      if (settings.holidayCountry)
        return refreshActiveHolidays(settings.holidayCountry);
    })
    .catch(() => {});
});
