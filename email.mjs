// Optional Gmail two-way integration: pull inbound mail over IMAP and send approved
// replies over SMTP, both using a free Gmail App Password. Dependencies are imported
// lazily so the rest of the app still runs if they are not installed yet.

import { triageInboxMessage } from "./triage.mjs";
import dns from "node:dns/promises";
import { isIP } from "node:net";

function config() {
  return {
    user: process.env.GMAIL_USER || "",
    pass: (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, ""),
    imapHost: process.env.GMAIL_IMAP_HOST || "imap.gmail.com",
    smtpHost: process.env.GMAIL_SMTP_HOST || "smtp.gmail.com",
  };
}

export function isEmailConfigured() {
  const { user, pass } = config();
  return Boolean(user && pass);
}

export function emailUser() {
  return process.env.GMAIL_USER || null;
}

const PLACEHOLDER_DOMAINS = [
  "example.com",
  "example.org",
  "example.net",
  "example.edu",
  "test.com",
  "invalid",
];
const imapTargetCache = new Map();

export function extractEmailAddress(value) {
  const text = String(value || "");
  const angle = text.match(/<([^>]+)>/);
  const candidate = angle ? angle[1] : text;
  const match = candidate.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0].trim() : null;
}

async function resolveImapConnectionTarget(host) {
  const normalizedHost = String(host || "").trim();
  if (!normalizedHost || isIP(normalizedHost)) {
    return { host: normalizedHost, servername: undefined };
  }

  const cached = imapTargetCache.get(normalizedHost);
  if (cached) return cached;

  try {
    const records = await dns.lookup(normalizedHost, { all: true });
    const ipv4 = records.find((record) => record.family === 4);
    const target = ipv4
      ? { host: ipv4.address, servername: normalizedHost }
      : { host: normalizedHost, servername: normalizedHost };
    imapTargetCache.set(normalizedHost, target);
    return target;
  } catch {
    return { host: normalizedHost, servername: normalizedHost };
  }
}

function isPlaceholderAddress(address) {
  const domain =
    String(address || "")
      .split("@")[1]
      ?.toLowerCase() || "";
  return PLACEHOLDER_DOMAINS.some(
    (placeholder) =>
      domain === placeholder || domain.endsWith(`.${placeholder}`),
  );
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeId(messageId, fallback) {
  const base = String(messageId || fallback || "")
    .replace(/[^a-z0-9]/gi, "")
    .slice(0, 40);
  return `gmail-${base || Date.now().toString(36)}`;
}

const SENT_REPLY_SCAN_LIMIT = 300;
const SENT_MAILBOX_CANDIDATES = [
  "[Gmail]/Sent Mail",
  "[Google Mail]/Sent Mail",
  "Sent Mail",
  "Sent",
];

function normalizeMessageId(value) {
  return String(value || "")
    .trim()
    .replace(/^<|>$/g, "")
    .toLowerCase();
}

function uniqueValues(values) {
  return [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))];
}

function headerToText(headers, name) {
  const value = headers?.get?.(name) ?? headers?.get?.(name.toLowerCase());
  if (Array.isArray(value)) return value.join(" ");
  if (value && typeof value === "object" && "text" in value)
    return value.text;
  return String(value || "");
}

function parseMessageIds(value) {
  const text = Array.isArray(value) ? value.join(" ") : String(value || "");
  return uniqueValues(
    (text.match(/<[^>]+>|[A-Z0-9._%+-]+@[A-Z0-9.-]+/gi) || []).map((id) =>
      normalizeMessageId(id),
    ),
  );
}

function normalizeThreadSubject(subject) {
  return String(subject || "")
    .replace(/^\s*(re|fw|fwd)\s*:\s*/gi, "")
    .replace(/\[[^\]]+\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function addressList(addressObject) {
  const values = Array.isArray(addressObject?.value) ? addressObject.value : [];
  const addresses = values.map((item) => item.address).filter(Boolean);
  const textAddress = extractEmailAddress(addressObject?.text);
  if (textAddress) addresses.push(textAddress);
  return uniqueValues(addresses.map((address) => address.toLowerCase()));
}

async function resolveSentMailboxPaths(client) {
  const listed = [];
  try {
    if (typeof client.list === "function") {
      const mailboxes = await client.list();
      for (const mailbox of mailboxes || []) {
        const path = mailbox.path || mailbox.name;
        const flags = [
          mailbox.specialUse,
          ...(Array.isArray(mailbox.flags) ? mailbox.flags : []),
        ]
          .join(" ")
          .toLowerCase();
        if (path && (flags.includes("\\sent") || /sent/i.test(path))) {
          listed.push(path);
        }
      }
    }
  } catch {
    // Some IMAP servers restrict LIST metadata. The static candidates below cover Gmail.
  }
  return uniqueValues([...listed, ...SENT_MAILBOX_CANDIDATES]);
}

function isFallbackSentReply(sent, candidate) {
  const customer = extractEmailAddress(candidate.from)?.toLowerCase();
  if (!customer || !sent.toEmails.includes(customer)) return false;
  const sentSubject = normalizeThreadSubject(sent.subject);
  const candidateSubject = normalizeThreadSubject(candidate.subject);
  if (!sentSubject || !candidateSubject || sentSubject !== candidateSubject)
    return false;

  const sentAt = sent.sentAt ? new Date(sent.sentAt).getTime() : null;
  const receivedAt = candidate.receivedAt
    ? new Date(candidate.receivedAt).getTime()
    : null;
  if (
    sentAt &&
    receivedAt &&
    (sentAt < receivedAt - 60_000 ||
      sentAt - receivedAt > 90 * 24 * 60 * 60 * 1000)
  ) {
    return false;
  }
  return true;
}

async function fetchSentReplyMatches(client, candidates, simpleParser, options = {}) {
  const byMessageId = new Map();
  const fallbackCandidates = [];
  for (const candidate of candidates || []) {
    const key = normalizeMessageId(candidate?.messageId);
    if (!key) continue;
    byMessageId.set(key, candidate);
    fallbackCandidates.push(candidate);
  }
  if (!byMessageId.size) return new Map();

  const matched = new Map();
  const limit = Math.max(
    1,
    Math.floor(Number(options.sentReplyScanLimit) || SENT_REPLY_SCAN_LIMIT),
  );
  const sentMailboxPaths = await resolveSentMailboxPaths(client);

  for (const path of sentMailboxPaths) {
    let lock;
    try {
      lock = await client.getMailboxLock(path, { acquireTimeout: 3_000 });
      const total = client.mailbox?.exists || 0;
      if (!total) continue;
      const start = Math.max(1, total - limit + 1);
      for await (const message of client.fetch(`${start}:${total}`, {
        uid: true,
        source: true,
      })) {
        let parsed;
        try {
          parsed = await simpleParser(message.source);
        } catch {
          continue;
        }
        const sent = {
          subject: parsed.subject || "",
          sentAt: (parsed.date || new Date()).toISOString(),
          from: parsed.from?.text || "",
          to: parsed.to?.text || "",
          toEmails: addressList(parsed.to),
          body: (parsed.text || stripHtml(parsed.html) || "")
            .trim()
            .slice(0, 4000),
        };
        const replyIds = parseMessageIds(
          [
            parsed.inReplyTo,
            headerToText(parsed.headers, "in-reply-to"),
            headerToText(parsed.headers, "references"),
          ].join(" "),
        );

        for (const replyId of replyIds) {
          if (!byMessageId.has(replyId) || matched.has(replyId)) continue;
          matched.set(replyId, {
            source: "sent_mail",
            matchedBy: "message_id",
            sentAt: sent.sentAt,
            subject: sent.subject,
            from: sent.from,
            to: sent.to,
            body: sent.body,
          });
        }

        for (const candidate of fallbackCandidates) {
          const candidateKey = normalizeMessageId(candidate.messageId);
          if (matched.has(candidateKey)) continue;
          if (!isFallbackSentReply(sent, candidate)) continue;
          matched.set(candidateKey, {
            source: "sent_mail",
            matchedBy: "subject_and_recipient",
            sentAt: sent.sentAt,
            subject: sent.subject,
            from: sent.from,
            to: sent.to,
            body: sent.body,
          });
        }
      }
      return matched;
    } catch {
      // Try the next likely sent-mailbox path.
    } finally {
      if (lock) lock.release();
    }
  }

  return matched;
}

function applySentReplyMatch(message, match) {
  if (!match) return message;
  return {
    ...message,
    status: message.status === "converted" ? message.status : "answered",
    answeredExternally: true,
    answeredAt: match.sentAt || message.answeredAt || new Date().toISOString(),
    externalReply: {
      source: match.source || "sent_mail",
      matchedBy: match.matchedBy || "message_id",
      at: match.sentAt || new Date().toISOString(),
      subject: match.subject || "",
      from: match.from || "",
      to: match.to || "",
      body: match.body || "",
    },
  };
}

// Fetch the most recent INBOX messages from Gmail and merge any not-yet-seen ones into
// the existing inbox list (dedup by RFC Message-ID). Deleted message IDs are treated
// as local dismissals so Gmail-backed messages do not reappear after a local delete.
export async function syncGmailInbox(
  existingInbox,
  deletedMessageIds = [],
  options = {},
) {
  const { user, pass, imapHost } = config();
  if (!user || !pass) {
    throw Object.assign(new Error("Gmail is not configured."), {
      statusCode: 400,
    });
  }

  const rawBatchSize = Number(options.batchSize);
  const batchSize =
    options.batchSize == null || !Number.isFinite(rawBatchSize)
      ? null
      : Math.max(0, Math.floor(rawBatchSize));
  const existing = Array.isArray(existingInbox) ? existingInbox : [];
  if (batchSize === 0) return { messages: existing, added: [] };
  const seenIds = new Set(
    existing.map((item) => item.messageId).filter(Boolean),
  );
  const deletedIds = new Set(
    Array.isArray(deletedMessageIds)
      ? deletedMessageIds.map(String).filter(Boolean)
      : [],
  );
  const added = [];

  const { ImapFlow } = await import("imapflow");
  const { simpleParser } = await import("mailparser");
  const imapTarget = await resolveImapConnectionTarget(imapHost);

  const addFetchedMessage = async (message) => {
    const parsed = await simpleParser(message.source);
    const messageId = parsed.messageId || `uid-${message.uid}`;
    if (seenIds.has(messageId) || deletedIds.has(messageId)) return false;
    seenIds.add(messageId);

    const body = (parsed.text || stripHtml(parsed.html) || "")
      .trim()
      .slice(0, 4000);
    added.push({
      id: sanitizeId(messageId, `uid-${message.uid}`),
      status: "new",
      channel: "email",
      from: parsed.from?.text || "Unknown sender",
      subject: parsed.subject || "(no subject)",
      receivedAt: (parsed.date || new Date()).toISOString(),
      body,
      messageId,
      triage: triageInboxMessage({
        from: parsed.from?.text,
        subject: parsed.subject,
        body,
      }),
    });
    return true;
  };

  const client = new ImapFlow({
    host: imapTarget.host,
    servername: imapTarget.servername,
    port: 993,
    secure: true,
    auth: { user, pass },
    disableCompression: true,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    logger: false,
  });
  let emittedClientError = null;
  client.on("error", (error) => {
    emittedClientError = error;
  });

  let connected = false;
  let sentMatches = new Map();
  try {
    await client.connect();
    connected = true;
    const lock = await client.getMailboxLock("INBOX", {
      acquireTimeout: 5_000,
    });
    try {
      const total = client.mailbox?.exists || 0;
      if (total > 0) {
        if (batchSize == null) {
          for await (const message of client.fetch("1:*", {
            uid: true,
            source: true,
          })) {
            await addFetchedMessage(message);
          }
        } else {
          const pageSize = Math.max(batchSize, 25);
          for (let end = total; end >= 1 && added.length < batchSize; ) {
            const start = Math.max(1, end - pageSize + 1);
            const page = [];
            for await (const message of client.fetch(`${start}:${end}`, {
              uid: true,
              source: true,
            })) {
              page.push(message);
            }
            for (const message of page.reverse()) {
              await addFetchedMessage(message);
              if (added.length >= batchSize) break;
            }
            end = start - 1;
          }
        }
      }
    } finally {
      lock.release();
    }
    sentMatches = await fetchSentReplyMatches(
      client,
      [...added, ...existing],
      simpleParser,
      options,
    );
  } catch (error) {
    throw normalizeGmailSyncError(error, emittedClientError);
  } finally {
    if (connected) {
      await client.logout().catch(() => {});
    }
  }

  added.sort((a, b) => new Date(b.receivedAt) - new Date(a.receivedAt));
  const withSentReplies = (message) =>
    applySentReplyMatch(
      message,
      sentMatches.get(normalizeMessageId(message.messageId)),
    );
  const reconciledAdded = added.map(withSentReplies);
  const reconciledExisting = existing.map(withSentReplies);
  return {
    messages: [...reconciledAdded, ...reconciledExisting],
    added: reconciledAdded,
  };
}

function normalizeGmailSyncError(error, emittedError) {
  const rawMessage = String(
    error?.message || emittedError?.message || "Gmail sync failed.",
  )
    .replace(/\s+/g, " ")
    .trim();
  const rawCode = String(error?.code || emittedError?.code || "");
  let message = `Gmail sync failed: ${rawMessage}`;

  if (
    /auth|credential|login|password|invalid/i.test(`${rawCode} ${rawMessage}`)
  ) {
    message =
      "Gmail sign-in failed. Check GMAIL_USER and the Gmail App Password.";
  } else if (
    /ECONNRESET|NoConnection|Connection not available|socket|network|timeout|ETIMEDOUT|closed/i.test(
      `${rawCode} ${rawMessage}`,
    )
  ) {
    message =
      "Gmail connection was interrupted. QuotePilot stayed online and will retry on the next sync.";
  }

  return Object.assign(new Error(message), {
    statusCode: 502,
    cause: error,
    code: rawCode || error?.code,
  });
}

// Send the approved reply to the customer. Returns a delivery record describing the outcome
// rather than throwing, so a send failure never blocks an approval.
export async function sendReplyEmail({ to, subject, body, inReplyTo }) {
  const { user, pass, smtpHost } = config();
  if (!user || !pass) {
    return { sent: false, reason: "Gmail is not configured" };
  }

  const recipient = extractEmailAddress(to);
  if (!recipient) {
    return { sent: false, reason: "no valid customer email address" };
  }
  if (isPlaceholderAddress(recipient)) {
    return {
      sent: false,
      to: recipient,
      reason: "demo placeholder address (not sent)",
    };
  }

  try {
    const nodemailer = (await import("nodemailer")).default;
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: 465,
      secure: true,
      auth: { user, pass },
    });
    await transporter.sendMail({
      from: user,
      to: recipient,
      subject: subject || "Your quote",
      text: body || "",
      inReplyTo: inReplyTo || undefined,
      references: inReplyTo ? [inReplyTo] : undefined,
    });
    return { sent: true, to: recipient, at: new Date().toISOString() };
  } catch (error) {
    return { sent: false, to: recipient, error: error.message };
  }
}
