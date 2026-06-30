let currentJob = null;
let inboxMessages = [];
let jobsCache = [];
// Messages whose conversion is in flight. Tracked in data (not just on the clicked button)
// so background re-renders/polls keep showing "Converting..." instead of reverting.
const convertingMessageIds = new Set();
let inboxFilter = "actionable";
let activeRequestTab = "electronic";
let requestQueueSearch = "";
let requestQueueSort = "default";
let inboxSearch = "";
let inboxSort = "default";
let selectedJobIds = new Set();
let selectedInboxIds = new Set();
const AUTO_SYNC_INTERVAL_MS = 15_000;
const MAX_AUTO_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
const QUICK_SYNC_THROTTLE_MS = 5_000;
const DEFAULT_INBOX_SYNC_BATCH_SIZE = null;
const AUTO_SYNC_UNITS = {
  seconds: 1000,
  minutes: 60 * 1000,
  hours: 60 * 60 * 1000,
};
const OFFICE_START_HOUR = 8;
const OFFICE_END_HOUR = 17;
const ALL_DAYS_OF_WEEK = [0, 1, 2, 3, 4, 5, 6];
const HOLIDAY_NONE_SELECTION = "__none__";
const DEFAULT_MESSAGE_HORIZON = Object.freeze({
  mode: "all",
  from: null,
  to: null,
});
const DEFAULT_AUTO_SYNC_SCHEDULE = Object.freeze({
  mode: "interval",
  every: 15,
  unit: "seconds",
});
const COUNTRY_CURRENCY_MAP = {
  ZA: "ZAR",
  US: "USD",
  GB: "GBP",
  IE: "EUR",
  DE: "EUR",
  FR: "EUR",
  ES: "EUR",
  IT: "EUR",
  NL: "EUR",
  PT: "EUR",
  NG: "NGN",
  KE: "KES",
  GH: "GHS",
  IN: "INR",
  AU: "AUD",
  CA: "CAD",
  NZ: "NZD",
  SG: "SGD",
  AE: "AED",
  BR: "BRL",
  MX: "MXN",
  JP: "JPY",
  CN: "CNY",
};
const FALLBACK_CURRENCY_CODES = Object.freeze([
  "AED",
  "AFN",
  "ALL",
  "AMD",
  "ANG",
  "AOA",
  "ARS",
  "AUD",
  "AWG",
  "AZN",
  "BAM",
  "BBD",
  "BDT",
  "BGN",
  "BHD",
  "BIF",
  "BMD",
  "BND",
  "BOB",
  "BRL",
  "BSD",
  "BTN",
  "BWP",
  "BYN",
  "BZD",
  "CAD",
  "CDF",
  "CHF",
  "CLP",
  "CNY",
  "COP",
  "CRC",
  "CUC",
  "CUP",
  "CVE",
  "CZK",
  "DJF",
  "DKK",
  "DOP",
  "DZD",
  "EGP",
  "ERN",
  "ETB",
  "EUR",
  "FJD",
  "FKP",
  "GBP",
  "GEL",
  "GHS",
  "GIP",
  "GMD",
  "GNF",
  "GTQ",
  "GYD",
  "HKD",
  "HNL",
  "HRK",
  "HTG",
  "HUF",
  "IDR",
  "ILS",
  "INR",
  "IQD",
  "IRR",
  "ISK",
  "JMD",
  "JOD",
  "JPY",
  "KES",
  "KGS",
  "KHR",
  "KMF",
  "KPW",
  "KRW",
  "KWD",
  "KYD",
  "KZT",
  "LAK",
  "LBP",
  "LKR",
  "LRD",
  "LSL",
  "LYD",
  "MAD",
  "MDL",
  "MGA",
  "MKD",
  "MMK",
  "MNT",
  "MOP",
  "MRU",
  "MUR",
  "MVR",
  "MWK",
  "MXN",
  "MYR",
  "MZN",
  "NAD",
  "NGN",
  "NIO",
  "NOK",
  "NPR",
  "NZD",
  "OMR",
  "PAB",
  "PEN",
  "PGK",
  "PHP",
  "PKR",
  "PLN",
  "PYG",
  "QAR",
  "RON",
  "RSD",
  "RUB",
  "RWF",
  "SAR",
  "SBD",
  "SCR",
  "SDG",
  "SEK",
  "SGD",
  "SHP",
  "SLE",
  "SLL",
  "SOS",
  "SRD",
  "SSP",
  "STN",
  "SVC",
  "SYP",
  "SZL",
  "THB",
  "TJS",
  "TMT",
  "TND",
  "TOP",
  "TRY",
  "TTD",
  "TWD",
  "TZS",
  "UAH",
  "UGX",
  "USD",
  "UYU",
  "UZS",
  "VES",
  "VND",
  "VUV",
  "WST",
  "XAF",
  "XCD",
  "XCG",
  "XDR",
  "XOF",
  "XPF",
  "XSU",
  "YER",
  "ZAR",
  "ZMW",
  "ZWG",
  "ZWL",
]);
const TIMEZONE_COUNTRY_MAP = {
  "Africa/Johannesburg": "ZA",
  "Africa/Lagos": "NG",
  "Africa/Nairobi": "KE",
  "Africa/Accra": "GH",
  "Europe/London": "GB",
  "Europe/Dublin": "IE",
  "Europe/Berlin": "DE",
  "Europe/Paris": "FR",
  "Europe/Madrid": "ES",
  "Europe/Rome": "IT",
  "Europe/Amsterdam": "NL",
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Los_Angeles": "US",
  "America/Toronto": "CA",
  "America/Vancouver": "CA",
  "America/Sao_Paulo": "BR",
  "America/Mexico_City": "MX",
  "Asia/Kolkata": "IN",
  "Asia/Singapore": "SG",
  "Asia/Dubai": "AE",
  "Asia/Tokyo": "JP",
  "Asia/Shanghai": "CN",
  "Australia/Sydney": "AU",
  "Australia/Melbourne": "AU",
  "Pacific/Auckland": "NZ",
};
// Start with a single blank row; the operator decides how many rows and what units to use.
const DEFAULT_QUICK_PRICE_ROWS = [
  { category: "", service: "", price: "", unit: "", notes: "" },
];
const QUICK_PRICE_ROWS_KEY = "quotepilot:quickPriceRows";
const QUICK_PRICE_CURRENCY_KEY = "quotepilot:quickPriceCurrency";
let latestHealth = null;
let syncInFlight = false;
let autoSyncTimer = null;
let lastAutoSyncAt = null;
let lastQuickSyncRequestedAt = 0;
let emailAutoSyncSchedule = { ...DEFAULT_AUTO_SYNC_SCHEDULE };
let draftAutoSyncSchedule = { ...DEFAULT_AUTO_SYNC_SCHEDULE };
let autoSyncScheduleDirty = false;
let emailAutoSyncIntervalMs = AUTO_SYNC_INTERVAL_MS;
// The schedule editor is shared between two targets: inbox "sync" and reply "send".
// `draftAutoSyncSchedule` is always the schedule currently in the editor; the inactive
// target's in-progress edits are stashed so toggling does not lose them. Default send
// schedule is continuous (every 0) which means "send approved replies immediately".
const DEFAULT_SEND_SCHEDULE = { mode: "interval", every: 0, unit: "seconds" };
let sendScheduleSaved = { ...DEFAULT_SEND_SCHEDULE };
let currentScheduleTarget = "sync";
const scheduleDraftStash = { sync: null, send: null };
const SCHEDULE_PLATFORM_LABELS = {
  email: "Email",
  web_form: "Website forms",
  webhook: "Webhook adapters",
  whatsapp: "Text messages",
  sms: "SMS",
  manual: "Manual intake",
};
let inboxSyncBatchSize = DEFAULT_INBOX_SYNC_BATCH_SIZE;
let draftInboxSyncBatchSize = DEFAULT_INBOX_SYNC_BATCH_SIZE;
let inboxSyncBatchSizeDirty = false;
let currentPriceBook = null;
let emailAutoSyncEnabled = true;
let autoReplyMode = "off";
let autoReplyEnabled = false;
let replySendingPaused = false;
let inboxSyncHorizon = { mode: "all", from: null, to: null };
let replySendHorizon = { mode: "all", from: null, to: null };
let manualAttachment = null;
const holidayDataByCountry = new Map();
let holidayCountryOptions = [];
let currencyOptions = [];
let currencyMenuCodes = [];
let currencyMenuActiveIndex = -1;
let inboxDeleteBusy = false;
let deletedInboxMessages = [];
let suppressedDeletedMessageIds = [];
let selectedDeletedMessageIds = new Set();
let restoreDeletedBusy = false;
let deletedInboxMessagesLoaded = false;
let deletedInboxMessagesLoading = false;
let deletedInboxMessagesError = "";
let autopilotRunInFlight = false;
let alwaysAutopilotScheduled = false;
const alwaysProcessingRequestIds = new Set();
const alwaysAutopilotIssues = new Map();
const alwaysAutopilotAttemptedAt = new Map();
const ALWAYS_AUTOPILOT_RETRY_MS = 30_000;

const elements = {
  statusDot: document.querySelector("#status-dot"),
  statusTitle: document.querySelector("#status-title"),
  statusDetail: document.querySelector("#status-detail"),
  form: document.querySelector("#intake-form"),
  intakeSource: document.querySelector("#intake-source"),
  intakeContact: document.querySelector("#intake-contact"),
  intakeLocation: document.querySelector("#intake-location"),
  intakeTiming: document.querySelector("#intake-timing"),
  intakeChecklist: document.querySelector("#intake-checklist"),
  customerMessage: document.querySelector("#customer-message"),
  manualAttachmentFile: document.querySelector("#manual-attachment-file"),
  manualAttachmentFileName: document.querySelector(
    "#manual-attachment-file-name",
  ),
  manualAttachmentStatus: document.querySelector("#manual-attachment-status"),
  removeManualAttachment: document.querySelector("#remove-manual-attachment"),
  intakeRequestFile: document.querySelector("#intake-request-file"),
  intakeRequestFileName: document.querySelector("#intake-request-file-name"),
  intakeRequestStatus: document.querySelector("#intake-request-status"),
  businessProfile: document.querySelector("#business-profile"),
  qwenContext: document.querySelector("#qwen-context"),
  businessProfileFile: document.querySelector("#business-profile-file"),
  businessProfileFileName: document.querySelector(
    "#business-profile-file-name",
  ),
  businessProfileUrl: document.querySelector("#business-profile-url"),
  importBusinessProfileUrl: document.querySelector(
    "#import-business-profile-url",
  ),
  parseBusinessProfile: document.querySelector("#parse-business-profile"),
  businessProfileStatus: document.querySelector("#business-profile-status"),
  priceBook: document.querySelector("#price-book"),
  priceBookFile: document.querySelector("#price-book-file"),
  priceBookFileName: document.querySelector("#price-book-file-name"),
  priceBookUrl: document.querySelector("#price-book-url"),
  importPriceBookUrl: document.querySelector("#import-price-book-url"),
  parsePriceBook: document.querySelector("#parse-price-book"),
  quickPriceCurrency: document.querySelector("#quick-price-currency"),
  quickPriceCurrencySearch: document.querySelector(
    "#quick-price-currency-search",
  ),
  quickPriceCurrencyToggle: document.querySelector(
    "#quick-price-currency-toggle",
  ),
  quickPriceCurrencyMenu: document.querySelector("#quick-price-currency-menu"),
  quickPriceDetection: document.querySelector("#quick-price-detection"),
  quickPriceRows: document.querySelector("#quick-price-rows"),
  addQuickPriceRow: document.querySelector("#add-quick-price-row"),
  updatePriceBookFromRows: document.querySelector(
    "#update-price-book-from-rows",
  ),
  buildPriceBookFromRows: document.querySelector("#build-price-book-from-rows"),
  saveSetup: document.querySelector("#save-setup"),
  saveSetupProfile: document.querySelector("#save-setup-profile"),
  autoReplyEnabled: document.querySelector("#auto-reply-enabled"),
  autoReplyModeOptions: document.querySelectorAll("[data-auto-reply-mode]"),
  autoReplyState: document.querySelector("#auto-reply-state"),
  priceBookStatus: document.querySelector("#price-book-status"),
  priceBookConfidence: document.querySelector("#price-book-confidence"),
  priceBookCount: document.querySelector("#price-book-count"),
  priceBookRuleCount: document.querySelector("#price-book-rule-count"),
  priceBookPreview: document.querySelector("#price-book-preview"),
  priceBookGaps: document.querySelector("#price-book-gaps"),
  analyzeButton: document.querySelector("#analyze-button"),
  emptyDraft: document.querySelector("#empty-draft"),
  draftView: document.querySelector("#draft-view"),
  reviewTitle: document.querySelector("#review-title"),
  reviewSubtitle: document.querySelector("#review-subtitle"),
  draftStatus: document.querySelector("#draft-status"),
  jobCategory: document.querySelector("#job-category"),
  jobUrgency: document.querySelector("#job-urgency"),
  quoteSubtotal: document.querySelector("#quote-subtotal"),
  automationScore: document.querySelector("#automation-score"),
  riskLevel: document.querySelector("#risk-level"),
  serviceReadiness: document.querySelector("#service-readiness"),
  agentState: document.querySelector("#agent-state"),
  quoteReadinessCard: document.querySelector("#quote-readiness-card"),
  quoteReadinessLabel: document.querySelector("#quote-readiness-label"),
  quoteReadinessScore: document.querySelector("#quote-readiness-score"),
  quoteReadinessReasons: document.querySelector("#quote-readiness-reasons"),
  quoteReadinessNext: document.querySelector("#quote-readiness-next"),
  followUpCard: document.querySelector("#follow-up-card"),
  followUpStatus: document.querySelector("#follow-up-status"),
  followUpDue: document.querySelector("#follow-up-due"),
  followUpMessage: document.querySelector("#follow-up-message"),
  copyFollowUp: document.querySelector("#copy-follow-up"),
  completeFollowUp: document.querySelector("#complete-follow-up"),
  followUpNext: document.querySelector("#follow-up-next"),
  jobSummary: document.querySelector("#job-summary"),
  workflowSteps: document.querySelector("#workflow-steps"),
  toolResults: document.querySelector("#tool-results"),
  missingDetails: document.querySelector("#missing-details"),
  riskBlockers: document.querySelector("#risk-blockers"),
  policyChecks: document.querySelector("#policy-checks"),
  lineItems: document.querySelector("#line-items"),
  followUpQuestions: document.querySelector("#follow-up-questions"),
  approvalChecklist: document.querySelector("#approval-checklist"),
  memoryFacts: document.querySelector("#memory-facts"),
  replyDraftPanel: document.querySelector("#reply-draft-panel"),
  replyBodyLabel: document.querySelector("#reply-body-label"),
  replyBody: document.querySelector("#reply-body"),
  deliveryState: document.querySelector("#delivery-state"),
  deliveryTitle: document.querySelector("#delivery-title"),
  deliveryDetail: document.querySelector("#delivery-detail"),
  deliveryMeta: document.querySelector("#delivery-meta"),
  copyReply: document.querySelector("#copy-reply"),
  exportPacket: document.querySelector("#export-packet"),
  approveDraft: document.querySelector("#approve-draft"),
  reviseToggle: document.querySelector("#revise-toggle"),
  revisionForm: document.querySelector("#revision-form"),
  revisionNotes: document.querySelector("#revision-notes"),
  scheduleSendBox: document.querySelector("#schedule-send-box"),
  scheduleSendStatus: document.querySelector("#schedule-send-status"),
  scheduleSendAt: document.querySelector("#schedule-send-at"),
  scheduleSendApply: document.querySelector("#schedule-send-apply"),
  scheduleSendNow: document.querySelector("#schedule-send-now"),
  requestTabs: document.querySelectorAll("[data-request-tab]"),
  requestPanes: document.querySelectorAll("[data-request-pane]"),
  requestQueueList: document.querySelector("#request-queue-list"),
  requestQueueSummary: document.querySelector("#request-queue-summary"),
  requestQueueSearch: document.querySelector("#request-queue-search"),
  requestQueueSort: document.querySelector("#request-queue-sort"),
  queueEmailStatus: document.querySelector("#queue-email-status"),
  settingsEmailStatus: document.querySelector("#settings-email-status"),
  autoSyncToggles: document.querySelectorAll("[data-auto-sync-toggle]"),
  replySendingToggle: document.querySelector("#reply-sending-toggle"),
  replySendingState: document.querySelector("#reply-sending-state"),
  syncNowButtons: document.querySelectorAll("[data-sync-now]"),
  autoSyncModeOptions: document.querySelectorAll("[data-auto-sync-mode]"),
  autoSyncIntervalPanel: document.querySelector("#auto-sync-interval-panel"),
  autoSyncHourlyPanel: document.querySelector("#auto-sync-hourly-panel"),
  autoSyncEvery: document.querySelector("#auto-sync-every"),
  autoSyncUnit: document.querySelector("#auto-sync-unit"),
  intervalHorizonTitle: document.querySelector("[data-interval-horizon-title]"),
  intervalHorizonMode: document.querySelector(
    "#interval-message-horizon-mode",
  ),
  intervalHorizonFromField: document.querySelector(
    "#interval-message-horizon-from-field",
  ),
  intervalHorizonToField: document.querySelector(
    "#interval-message-horizon-to-field",
  ),
  intervalHorizonFrom: document.querySelector(
    "#interval-message-horizon-from",
  ),
  intervalHorizonTo: document.querySelector("#interval-message-horizon-to"),
  intervalHorizonState: document.querySelector(
    "#interval-message-horizon-state",
  ),
  autoSyncClockList: document.querySelector("#auto-sync-clock-list"),
  addAutoSyncClock: document.querySelector("#add-auto-sync-clock"),
  importAutoSyncSchedules: document.querySelector(
    "#import-auto-sync-schedules",
  ),
  importAutoSyncSchedulesFile: document.querySelector(
    "#import-auto-sync-schedules-file",
  ),
  exportAutoSyncSchedules: document.querySelector(
    "#export-auto-sync-schedules",
  ),
  clockCardTemplate: document.querySelector("#auto-sync-clock-card-template"),
  autoSyncSave: document.querySelector("#save-auto-sync-schedule"),
  autoSyncFrequencyState: document.querySelector("#auto-sync-frequency-state"),
  autoSyncPreview: document.querySelector("#auto-sync-preview"),
  scheduleTargetOptions: document.querySelectorAll("[data-schedule-target]"),
  scheduleEditorHeading: document.querySelector("#schedule-editor-heading"),
  copyScheduleButton: document.querySelector("#copy-schedule-from-sync"),
  syncBatchWrap: document.querySelector("#sync-batch-wrap"),
  replyModeWrap: document.querySelector("#reply-mode-wrap"),
  inboxSyncBatchSize: document.querySelector("#inbox-sync-batch-size"),
  inboxSyncBatchSizeState: document.querySelector(
    "#inbox-sync-batch-size-state",
  ),
  saveInboxSyncBatchSize: document.querySelector("#save-inbox-sync-batch-size"),
  inboxList: document.querySelector("#inbox-list"),
  emailStatus: document.querySelector("#email-status"),
  inboxSummary: document.querySelector("#inbox-summary"),
  inboxSearch: document.querySelector("#inbox-search"),
  inboxSort: document.querySelector("#inbox-sort"),
  inboxFilters: document.querySelectorAll("[data-inbox-filter]"),
  selectVisibleInbox: document.querySelector("#select-visible-inbox"),
  deleteSelectedMessages: document.querySelector("#delete-selected-messages"),
  inboxSelectionSummary: document.querySelector("#inbox-selection-summary"),
  jobList: document.querySelector("#job-list"),
  selectAllJobs: document.querySelector("#select-all-jobs"),
  deleteSelectedJobs: document.querySelector("#delete-selected-jobs"),
  jobSelectionSummary: document.querySelector("#job-selection-summary"),
  deleteAllQuotes: document.querySelector("#delete-all-quotes"),
  deleteAllMessages: document.querySelector("#delete-all-messages"),
  deleteAllData: document.querySelector("#delete-all-data"),
  refreshDeletedMessages: document.querySelector("#refresh-deleted-messages"),
  restoreDeletedMode: document.querySelector("#restore-deleted-mode"),
  restoreDeletedFromField: document.querySelector(
    "#restore-deleted-from-field",
  ),
  restoreDeletedToField: document.querySelector("#restore-deleted-to-field"),
  restoreDeletedAtField: document.querySelector("#restore-deleted-at-field"),
  restoreDeletedDayField: document.querySelector("#restore-deleted-day-field"),
  restoreDeletedFrom: document.querySelector("#restore-deleted-from"),
  restoreDeletedTo: document.querySelector("#restore-deleted-to"),
  restoreDeletedAt: document.querySelector("#restore-deleted-at"),
  restoreDeletedDay: document.querySelector("#restore-deleted-day"),
  restoreDeletedMessages: document.querySelector("#restore-deleted-messages"),
  selectDeletedMessages: document.querySelector("#select-deleted-messages"),
  restoreDeletedState: document.querySelector("#restore-deleted-state"),
  deletedMessageList: document.querySelector("#deleted-message-list"),
  restoreDefaultSettings: document.querySelector("#restore-default-settings"),
  metricsGrid: document.querySelector("#metrics-grid"),
  riskBreakdown: document.querySelector("#risk-breakdown"),
  categoryBreakdown: document.querySelector("#category-breakdown"),
  readinessBreakdown: document.querySelector("#readiness-breakdown"),
  followUpBreakdown: document.querySelector("#follow-up-breakdown"),
  recentActivity: document.querySelector("#recent-activity"),
  refreshJobs: document.querySelector("#refresh-jobs"),
  toast: document.querySelector("#toast"),
};

const THEME_KEY = "quotepilot-theme";
const themeButtons = document.querySelectorAll("[data-theme-choice]");
const systemThemeQuery = window.matchMedia("(prefers-color-scheme: dark)");

function getThemePreference() {
  const stored = localStorage.getItem(THEME_KEY);
  return stored === "light" || stored === "dark" || stored === "system"
    ? stored
    : "system";
}

function resolveTheme(preference) {
  if (preference === "system") {
    return systemThemeQuery.matches ? "dark" : "light";
  }
  return preference;
}

function applyTheme(preference) {
  document.documentElement.dataset.theme = resolveTheme(preference);
  themeButtons.forEach((button) => {
    const isActive = button.dataset.themeChoice === preference;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
}

function setThemePreference(preference = "system") {
  const nextPreference =
    preference === "light" || preference === "dark" ? preference : "system";
  localStorage.setItem(THEME_KEY, nextPreference);
  applyTheme(nextPreference);
}

themeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    setThemePreference(button.dataset.themeChoice);
  });
});

systemThemeQuery.addEventListener("change", () => {
  if (getThemePreference() === "system") {
    applyTheme("system");
  }
});

applyTheme(getThemePreference());
initializeNumericQuickEdit();

// Top bar title follows the active section so it never mismatches the panel below it.
// Requests keeps the workflow tagline; other sections show their own name.
const PANEL_TITLES = {
  "intake-panel": "Customer message to approved quote",
  "inbox-panel": "Inbox",
  "queue-panel": "Review Queue",
  "metrics-panel": "Metrics",
  "setup-panel": "Business Setup",
  "settings-panel": "Settings",
};

function resetWorkspaceScroll() {
  document.querySelector(".workspace")?.scrollTo?.({ top: 0, left: 0 });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  window.scrollTo({ top: 0, left: 0, behavior: "auto" });
}

document.querySelectorAll("[data-panel-target]").forEach((button) => {
  button.addEventListener("click", () => {
    const nextPanel = button.dataset.panelTarget;
    const previousPanel = document.querySelector(".panel.active")?.id || "";
    document
      .querySelectorAll("[data-panel-target]")
      .forEach((item) => item.classList.remove("active"));
    document
      .querySelectorAll(".panel")
      .forEach((panel) => panel.classList.remove("active"));
    button.classList.add("active");
    document.querySelector(`#${nextPanel}`)?.classList.add("active");
    const topbarTitle = document.querySelector("#topbar-title");
    const nextTitle = PANEL_TITLES[nextPanel];
    if (topbarTitle && nextTitle) topbarTitle.textContent = nextTitle;
    if (nextPanel && nextPanel !== previousPanel) resetWorkspaceScroll();
    if (nextPanel === "intake-panel") {
      if (autoReplyMode === "always") {
        runAlwaysAutopilot({ silent: false });
      } else {
        renderRequestQueue();
      }
    }
    if (nextPanel === "inbox-panel") loadInbox();
    if (nextPanel === "queue-panel") loadJobs();
    if (nextPanel === "metrics-panel") loadMetrics();
  });
});

elements.requestTabs?.forEach((button) => {
  button.addEventListener("click", () =>
    setRequestTab(button.dataset.requestTab || "electronic"),
  );
});

function setRequestTab(tab = "electronic") {
  activeRequestTab = ["electronic", "manual", "review"].includes(tab)
    ? tab
    : "electronic";
  elements.requestTabs?.forEach((button) => {
    const isActive = button.dataset.requestTab === activeRequestTab;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-selected", isActive ? "true" : "false");
    button.tabIndex = isActive ? 0 : -1;
  });
  elements.requestPanes?.forEach((pane) => {
    const isActive = pane.dataset.requestPane === activeRequestTab;
    pane.classList.toggle("active", isActive);
    pane.toggleAttribute("hidden", !isActive);
  });
}

setRequestTab(activeRequestTab);

function initializeNumericQuickEdit() {
  const isNumberInput = (target) =>
    target instanceof HTMLInputElement && target.type === "number";

  const armQuickEdit = (input) => {
    if (
      !input ||
      input.disabled ||
      input.readOnly ||
      document.activeElement !== input
    )
      return;
    input.dataset.quickEditPending = "true";
    input.dataset.quickEditPreviousValue = input.value;
    window.setTimeout(() => {
      if (document.activeElement === input) {
        try {
          input.select();
        } catch {
          // Some browsers expose limited selection APIs for number fields.
        }
      }
    }, 0);
  };

  const clearQuickEdit = (input) => {
    delete input.dataset.quickEditPending;
    delete input.dataset.quickEditPreviousValue;
  };

  const pendingReplacementValue = (input, event) => {
    if (event.inputType?.startsWith("delete")) return "";
    if (event.data) return event.data;

    const current = input.value;
    const previous = input.dataset.quickEditPreviousValue || "";
    if (previous && current.startsWith(previous))
      return current.slice(previous.length);
    if (previous && current.endsWith(previous))
      return current.slice(0, current.length - previous.length);
    return current;
  };

  document.addEventListener("focusin", (event) => {
    if (isNumberInput(event.target)) {
      armQuickEdit(event.target);
    }
  });

  document.addEventListener("pointerup", (event) => {
    if (isNumberInput(event.target)) {
      armQuickEdit(event.target);
    }
  });

  document.addEventListener("beforeinput", (event) => {
    if (
      !isNumberInput(event.target) ||
      event.target.dataset.quickEditPending !== "true"
    )
      return;

    if (event.inputType?.startsWith("insert")) {
      event.preventDefault();
      event.target.value = event.data || "";
      event.target.dispatchEvent(new Event("input", { bubbles: true }));
      clearQuickEdit(event.target);
      return;
    }

    if (event.inputType?.startsWith("delete")) {
      event.preventDefault();
      event.target.value = "";
      event.target.dispatchEvent(new Event("input", { bubbles: true }));
      clearQuickEdit(event.target);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (
      !isNumberInput(event.target) ||
      event.target.dataset.quickEditPending !== "true"
    )
      return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.key === "Tab")
      return;

    if (event.key.length === 1) {
      event.preventDefault();
      event.target.value = event.key;
      event.target.dispatchEvent(new Event("input", { bubbles: true }));
      clearQuickEdit(event.target);
      return;
    }

    if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      event.target.value = "";
      event.target.dispatchEvent(new Event("input", { bubbles: true }));
    }
    clearQuickEdit(event.target);
  });

  document.addEventListener(
    "input",
    (event) => {
      if (isNumberInput(event.target)) {
        if (event.target.dataset.quickEditPending === "true") {
          event.target.value = pendingReplacementValue(event.target, event);
        }
        clearQuickEdit(event.target);
      }
    },
    true,
  );

  document.addEventListener("focusout", (event) => {
    if (isNumberInput(event.target)) {
      clearQuickEdit(event.target);
    }
  });
}

elements.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await createDraft();
});

[
  elements.customerMessage,
  elements.intakeContact,
  elements.intakeLocation,
  elements.intakeTiming,
].forEach((field) => field?.addEventListener("input", updateIntakeChecklist));

updateIntakeChecklist();

elements.refreshJobs.addEventListener("click", refreshAll);

elements.businessProfileFile?.addEventListener(
  "change",
  handleBusinessProfileFile,
);
elements.manualAttachmentFile?.addEventListener(
  "change",
  handleManualAttachmentFile,
);
elements.removeManualAttachment?.addEventListener(
  "click",
  clearManualAttachment,
);
elements.intakeRequestFile?.addEventListener(
  "change",
  handleIntakeRequestDocument,
);
elements.importBusinessProfileUrl?.addEventListener(
  "click",
  importBusinessProfileFromUrl,
);
elements.parseBusinessProfile?.addEventListener("click", () =>
  parseBusinessProfileText({ replaceText: true, announce: true }),
);
elements.priceBookFile?.addEventListener("change", handlePriceBookFile);
elements.importPriceBookUrl?.addEventListener("click", importPriceBookFromUrl);
elements.parsePriceBook?.addEventListener("click", () =>
  parsePriceBookText({ replaceText: true, announce: true }),
);
elements.addQuickPriceRow?.addEventListener("click", () => addQuickPriceRow());
elements.updatePriceBookFromRows?.addEventListener("click", () =>
  buildPriceBookFromQuickRows({ mode: "update" }),
);
elements.buildPriceBookFromRows?.addEventListener("click", () =>
  buildPriceBookFromQuickRows({ mode: "replace" }),
);
wireQuickPriceCurrencyPicker();
[elements.saveSetup, elements.saveSetupProfile].forEach((button) => {
  button?.addEventListener("click", saveSetup);
});
elements.autoReplyEnabled?.addEventListener("change", () =>
  saveAutoReplySetting(elements.autoReplyEnabled.checked ? "guarded" : "off"),
);
elements.autoReplyModeOptions?.forEach((button) => {
  button.addEventListener("click", () =>
    saveAutoReplySetting(button.dataset.autoReplyMode || "off"),
  );
});
elements.autoSyncToggles?.forEach((button) => {
  button.addEventListener("click", () =>
    setEmailAutoSyncEnabled(!emailAutoSyncEnabled),
  );
});
elements.replySendingToggle?.addEventListener("click", () =>
  setReplySendingPaused(!replySendingPaused),
);
elements.syncNowButtons?.forEach((button) => {
  button.addEventListener("click", () =>
    syncInbox({ silent: false, force: true }),
  );
});
elements.autoSyncModeOptions?.forEach((button) => {
  button.addEventListener("click", () =>
    updateDraftAutoSyncMode(button.dataset.autoSyncMode || "interval"),
  );
});
elements.scheduleTargetOptions?.forEach((button) => {
  button.addEventListener("click", () =>
    setScheduleTarget(button.dataset.scheduleTarget || "sync"),
  );
});
elements.copyScheduleButton?.addEventListener(
  "click",
  copyOtherScheduleIntoDraft,
);
[
  elements.autoSyncEvery,
  elements.autoSyncUnit,
  elements.intervalHorizonFrom,
  elements.intervalHorizonTo,
].forEach((control) => {
  control?.addEventListener("input", () =>
    updateDraftAutoSyncSchedule({ syncFields: false }),
  );
  control?.addEventListener("change", () => {
    updateIntervalMessageHorizonUi();
    updateDraftAutoSyncSchedule({ syncFields: false });
  });
});
elements.intervalHorizonMode?.addEventListener("change", () => {
  updateIntervalMessageHorizonUi();
  updateDraftAutoSyncSchedule({ syncFields: false });
});
elements.addAutoSyncClock?.addEventListener("click", () => {
  addClockScheduleCard();
  updateDraftAutoSyncSchedule();
});
elements.importAutoSyncSchedules?.addEventListener("click", () =>
  elements.importAutoSyncSchedulesFile?.click(),
);
elements.importAutoSyncSchedulesFile?.addEventListener(
  "change",
  handleAutoSyncScheduleImport,
);
elements.exportAutoSyncSchedules?.addEventListener(
  "click",
  exportAllClockSchedules,
);
elements.autoSyncSave?.addEventListener("click", saveAutoSyncSchedule);
elements.inboxSyncBatchSize?.addEventListener(
  "input",
  updateDraftInboxSyncBatchSize,
);
elements.inboxSyncBatchSize?.addEventListener("change", () => {
  updateDraftInboxSyncBatchSize();
  syncInboxSyncBatchSizeField(draftInboxSyncBatchSize);
});
elements.saveInboxSyncBatchSize?.addEventListener(
  "click",
  saveInboxSyncBatchSize,
);
document.addEventListener("mousedown", finishQuietTimeEditOnOutsideClick, true);
elements.selectAllJobs?.addEventListener("change", () => {
  if (elements.selectAllJobs.checked) {
    selectedJobIds = new Set(jobsCache.map((job) => job.id));
  } else {
    selectedJobIds.clear();
  }
  renderJobs(jobsCache);
});
elements.deleteSelectedJobs?.addEventListener("click", deleteSelectedJobs);
elements.deleteAllQuotes?.addEventListener("click", deleteAllQuotes);
elements.deleteAllMessages?.addEventListener("click", deleteAllMessages);
elements.deleteAllData?.addEventListener("click", deleteAllQuotesAndMessages);
elements.refreshDeletedMessages?.addEventListener(
  "click",
  loadDeletedInboxMessages,
);
elements.restoreDeletedMode?.addEventListener(
  "change",
  handleDeletedRestoreModeChange,
);
elements.restoreDeletedMessages?.addEventListener(
  "click",
  restoreDeletedInboxMessages,
);
elements.selectDeletedMessages?.addEventListener("change", () => {
  if (elements.selectDeletedMessages.checked) {
    deletedInboxMessages.forEach((message) =>
      selectedDeletedMessageIds.add(message.messageId),
    );
  } else {
    selectedDeletedMessageIds.clear();
  }
  renderDeletedMessageRestore();
});
elements.restoreDefaultSettings?.addEventListener(
  "click",
  restoreDefaultSettings,
);
elements.selectVisibleInbox?.addEventListener("change", () => {
  const visibleIds = getVisibleInboxMessages(inboxMessages).map(
    (message) => message.id,
  );
  if (elements.selectVisibleInbox.checked) {
    visibleIds.forEach((id) => selectedInboxIds.add(id));
  } else {
    visibleIds.forEach((id) => selectedInboxIds.delete(id));
  }
  renderInbox();
});
elements.deleteSelectedMessages?.addEventListener(
  "click",
  deleteSelectedInboxMessages,
);
window.addEventListener("focus", requestQuickSync);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) requestQuickSync();
});

elements.inboxFilters?.forEach((button) => {
  button.addEventListener("click", () => {
    inboxFilter = button.dataset.inboxFilter || "actionable";
    selectedInboxIds.clear();
    renderInbox();
  });
});

elements.requestQueueSearch?.addEventListener("input", () => {
  requestQueueSearch = elements.requestQueueSearch.value.trim();
  renderRequestQueue();
});

elements.requestQueueSort?.addEventListener("change", () => {
  requestQueueSort = elements.requestQueueSort.value || "default";
  renderRequestQueue();
});

elements.inboxSearch?.addEventListener("input", () => {
  inboxSearch = elements.inboxSearch.value.trim();
  selectedInboxIds.clear();
  renderInbox();
});

elements.inboxSort?.addEventListener("change", () => {
  inboxSort = elements.inboxSort.value || "default";
  selectedInboxIds.clear();
  renderInbox();
});

elements.copyReply.addEventListener("click", async () => {
  await navigator.clipboard.writeText(elements.replyBody.value);
  showToast("Reply copied.");
});

elements.copyFollowUp?.addEventListener("click", async () => {
  if (!elements.followUpMessage?.value) return;
  await navigator.clipboard.writeText(elements.followUpMessage.value);
  showToast("Follow-up copied.");
});

elements.completeFollowUp?.addEventListener("click", completeCurrentFollowUp);

elements.exportPacket.addEventListener("click", async () => {
  if (!currentJob) return;
  const packet = await requestJson(`/api/jobs/${currentJob.id}/export`);
  const text = JSON.stringify(packet, null, 2);
  try {
    await navigator.clipboard.writeText(text);
    showToast("Decision packet copied.");
  } catch {
    downloadText(`quotepilot-decision-${currentJob.id}.json`, text);
    showToast("Decision packet downloaded.");
  }
});

elements.reviseToggle.addEventListener("click", () => {
  elements.revisionForm.classList.toggle("hidden");
  elements.revisionNotes.focus();
});

elements.revisionForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentJob) return;
  await reviseCurrentDraft();
});

elements.approveDraft.addEventListener("click", async () => {
  if (!currentJob) return;
  await approveCurrentDraft();
});

elements.scheduleSendApply?.addEventListener("click", () => applyScheduleSend());
elements.scheduleSendNow?.addEventListener("click", () =>
  applyScheduleSend({ sendNow: true }),
);

async function checkHealth() {
  try {
    const health = await requestJson("/api/health");
    latestHealth = health;
    emailAutoSyncEnabled = health.emailAutoSyncEnabled !== false;
    setEmailAutoSyncScheduleFromSettings(
      health.autoSyncSchedule,
      health.autoSyncIntervalMs,
      { updateFields: !autoSyncScheduleDirty },
    );
    setInboxSyncBatchSizeFromSettings(health.inboxSyncBatchSize, {
      updateField: !inboxSyncBatchSizeDirty,
    });
    setSendScheduleFromSettings(health.sendSchedule);
    autoReplyMode = normalizeAutoReplyMode(
      health.autoReplyMode ?? (health.autoReplyEnabled ? "guarded" : "off"),
    );
    autoReplyEnabled = autoReplyMode !== "off";
    replySendingPaused = health.replySendingPaused === true;
    inboxSyncHorizon = normalizeHorizonValue(health.inboxSyncHorizon);
    replySendHorizon = normalizeHorizonValue(health.replySendHorizon);
    renderAutoReplyControl();
    renderReplySendingControls();
    if (health.qwenConfigured) {
      elements.statusDot.className = "status-dot ready";
      elements.statusTitle.textContent = "Qwen ready";
      elements.statusDetail.textContent = `${health.model} via ${health.endpointLabel}`;
    } else {
      elements.statusDot.className = "status-dot error";
      elements.statusTitle.textContent = "API key missing";
      elements.statusDetail.textContent =
        "Set DASHSCOPE_API_KEY before running.";
    }
    updateEmailStatus(health);
    return health;
  } catch (error) {
    latestHealth = null;
    elements.statusDot.className = "status-dot error";
    elements.statusTitle.textContent = "Server offline";
    elements.statusDetail.textContent = error.message;
    updateEmailStatus(null);
    return null;
  }
}

function countryDisplayName(code, fallbackName) {
  try {
    const display = new Intl.DisplayNames(undefined, { type: "region" }).of(
      code,
    );
    if (display && display !== code) return display;
  } catch {
    // Intl.DisplayNames unavailable or code unknown.
  }
  return fallbackName && fallbackName !== code ? fallbackName : code;
}

function countryOptionValue(option) {
  return option?.code ? `${option.label} (${option.code})` : "";
}

function resolveHolidayCountryInput(value, { allowPartial = true } = {}) {
  const query = String(value || "").trim();
  if (!query || query.toLowerCase() === "none") return "";
  const normalized = query.toLowerCase();
  const exact = holidayCountryOptions.find((option) => {
    const label = option.label.toLowerCase();
    const code = option.code.toLowerCase();
    return (
      normalized === code ||
      normalized === label ||
      normalized === countryOptionValue(option).toLowerCase() ||
      normalized === `${label} ${code}`
    );
  });
  if (exact) return exact.code;
  if (!allowPartial) return null;
  const matches = holidayCountryOptions.filter((option) => {
    const label = option.label.toLowerCase();
    const code = option.code.toLowerCase();
    return (
      label.includes(normalized) ||
      code.includes(normalized) ||
      countryOptionValue(option).toLowerCase().includes(normalized)
    );
  });
  return matches.length === 1 ? matches[0].code : null;
}

function matchingHolidayCountryOptions(query = "") {
  const normalized = String(query || "")
    .trim()
    .toLowerCase();
  if (!normalized) return holidayCountryOptions;
  return holidayCountryOptions.filter((option) => {
    const label = option.label.toLowerCase();
    const code = option.code.toLowerCase();
    return (
      label.includes(normalized) ||
      code.includes(normalized) ||
      countryOptionValue(option).toLowerCase().includes(normalized)
    );
  });
}

// Built-in list of Nager.Date-supported countries, used so the picker always populates even
// if the server or the public-holiday API is unreachable (the dates still come from the server).
const HOLIDAY_COUNTRY_CODES = [
  "AD",
  "AL",
  "AM",
  "AR",
  "AT",
  "AU",
  "AX",
  "BA",
  "BB",
  "BE",
  "BG",
  "BJ",
  "BO",
  "BR",
  "BS",
  "BW",
  "BY",
  "BZ",
  "CA",
  "CH",
  "CL",
  "CN",
  "CO",
  "CR",
  "CU",
  "CY",
  "CZ",
  "DE",
  "DK",
  "DO",
  "EC",
  "EE",
  "EG",
  "ES",
  "FI",
  "FO",
  "FR",
  "GA",
  "GB",
  "GD",
  "GE",
  "GG",
  "GI",
  "GL",
  "GM",
  "GR",
  "GT",
  "GY",
  "HK",
  "HN",
  "HR",
  "HT",
  "HU",
  "ID",
  "IE",
  "IM",
  "IS",
  "IT",
  "JE",
  "JM",
  "JP",
  "KR",
  "KZ",
  "LI",
  "LS",
  "LT",
  "LU",
  "LV",
  "MA",
  "MC",
  "MD",
  "ME",
  "MG",
  "MK",
  "MN",
  "MS",
  "MT",
  "MX",
  "MZ",
  "NA",
  "NE",
  "NG",
  "NI",
  "NL",
  "NO",
  "NZ",
  "PA",
  "PE",
  "PG",
  "PL",
  "PR",
  "PT",
  "PY",
  "RO",
  "RS",
  "RU",
  "SE",
  "SG",
  "SI",
  "SJ",
  "SK",
  "SM",
  "SR",
  "SV",
  "TN",
  "TR",
  "UA",
  "US",
  "UY",
  "VA",
  "VE",
  "VN",
  "ZA",
  "ZW",
];

function renderHolidayCountryOptions(countries) {
  holidayCountryOptions = countries
    .map(({ code, name }) => {
      const normalizedCode = String(code || "")
        .trim()
        .toUpperCase();
      return {
        code: normalizedCode,
        label: countryDisplayName(normalizedCode, name),
      };
    })
    .filter(({ code }) => /^[A-Z]{2}$/.test(code))
    .sort((a, b) => a.label.localeCompare(b.label))
    .filter(
      (country, index, list) =>
        list.findIndex((item) => item.code === country.code) === index,
    );
}

async function populateHolidayCountries() {
  let countries = [];
  try {
    const data = await requestJson("/api/holidays/countries");
    countries = Array.isArray(data?.countries) ? data.countries : [];
  } catch {
    countries = [];
  }
  // Always fall back to the built-in list so the dropdown is never empty.
  if (!countries.length) {
    countries = HOLIDAY_COUNTRY_CODES.map((code) => ({ code, name: code }));
  }
  renderHolidayCountryOptions(countries);
  return true;
}

async function initHolidaySettings() {
  await populateHolidayCountries();
  document.addEventListener("click", onDocumentCountryPickerClick);
  const countries = new Set();
  normalizeAutoSyncSchedule(draftAutoSyncSchedule).schedules?.forEach((sub) => {
    const country = normalizeCountryCodeValue(sub.holidayCountry);
    if (country) countries.add(country);
  });
  await Promise.all(
    [...countries].map((country) => loadHolidays(country, { render: false })),
  );
  syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
  renderAutoSyncControls();
}

function onDocumentCountryPickerClick(event) {
  if (!event.target.closest("[data-country-picker]")) {
    closeClockCountryMenus();
  }
}

function normalizeCountryCodeValue(value) {
  const code = String(value || "")
    .trim()
    .toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : "";
}

function emptyHolidayData(country = "") {
  return {
    country,
    keySet: new Set(),
    names: {},
    labels: {},
    loading: false,
    error: "",
    uniqueCount: 0,
  };
}

function getHolidayData(country) {
  const code = normalizeCountryCodeValue(country);
  return code
    ? holidayDataByCountry.get(code) || emptyHolidayData(code)
    : emptyHolidayData("");
}

function holidayStatusText(country) {
  const code = normalizeCountryCodeValue(country);
  if (!code)
    return "Choose a public-holiday country to use holiday rules in this schedule.";
  const data = getHolidayData(code);
  if (data.loading) return `Loading public holidays for ${code}...`;
  if (data.error) return `Could not load holidays for ${code}: ${data.error}`;
  if (!data.keySet.size) return `No public holidays loaded for ${code}.`;
  const year = new Date().getFullYear();
  return `Loaded ${data.uniqueCount} unique public holidays for ${code} (${year}-${year + 1}).`;
}

async function loadHolidays(country, { render = true } = {}) {
  const code = normalizeCountryCodeValue(country);
  if (!code) {
    if (render) {
      renderAutoSyncControls();
    }
    return emptyHolidayData("");
  }
  const cached = holidayDataByCountry.get(code);
  if (cached && !cached.loading && !cached.error) return cached;
  if (cached?.loading) return cached;
  holidayDataByCountry.set(code, { ...emptyHolidayData(code), loading: true });
  if (render) renderAutoSyncControls();
  let data = null;
  try {
    data = await requestJson(
      `/api/holidays?country=${encodeURIComponent(code)}`,
    );
  } catch {
    // Server endpoint unavailable (e.g., the running server predates the holiday API):
    // load the public-holiday data straight from the provider in the browser.
    try {
      data = await fetchHolidaysDirect(code);
    } catch (directError) {
      const failed = {
        ...emptyHolidayData(code),
        error: directError.message || "Holiday lookup failed.",
      };
      holidayDataByCountry.set(code, failed);
      if (render) {
        syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
        renderAutoSyncControls();
      }
      return failed;
    }
  }
  const names = data?.names || {};
  const labels = data?.labels || buildHolidayLabels(code, names);
  const keySet = new Set(data?.dates || []);
  const loaded = {
    ...emptyHolidayData(code),
    keySet,
    names,
    labels,
    uniqueCount: uniqueHolidayNameCount(names, keySet),
  };
  holidayDataByCountry.set(code, loaded);
  // Re-render the cards so each holiday checklist reflects the loaded country.
  if (render) {
    syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
    renderAutoSyncControls();
  }
  return loaded;
}

// Fallback: fetch public holidays directly from the Nager.Date API (CORS-enabled) for the
// current and next year, used when the local server's holiday endpoint is unavailable.
async function fetchHolidaysDirect(country) {
  const thisYear = new Date().getFullYear();
  const names = {};
  const labels = {};
  const dates = new Set();
  let lastError = null;
  for (const year of [thisYear, thisYear + 1]) {
    try {
      const response = await fetch(
        `https://date.nager.at/api/v3/PublicHolidays/${year}/${encodeURIComponent(country)}`,
      );
      if (response.status === 404) continue;
      if (!response.ok) throw new Error(`status ${response.status}`);
      const items = await response.json();
      items.forEach((holiday) => {
        const date = String(holiday.date || "").slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          const name = displayHolidayName(holiday);
          dates.add(date);
          names[date] = name;
          labels[date] = displayHolidayLabel(holiday, date, country);
        }
      });
    } catch (error) {
      lastError = error;
    }
  }
  if (!dates.size && lastError) throw lastError;
  return { country, dates: [...dates].sort(), names, labels };
}

function cardCountryPicker(card) {
  return {
    hidden: card.querySelector("[data-clock-field='holidayCountry']"),
    input: card.querySelector("[data-clock-country-search]"),
    toggle: card.querySelector("[data-clock-country-toggle]"),
    menu: card.querySelector("[data-clock-country-menu]"),
  };
}

function clockCountryLabel(code) {
  const country = holidayCountryOptions.find((option) => option.code === code);
  return country ? countryOptionValue(country) : "";
}

function updateClockCountrySearchValue(card, code = "") {
  const { input } = cardCountryPicker(card);
  if (input) input.value = clockCountryLabel(code);
}

function clockCountrySearchQuery(card) {
  const { input, hidden } = cardCountryPicker(card);
  const value = String(input?.value || "").trim();
  const selectedLabel = clockCountryLabel(hidden?.value || "");
  return value === selectedLabel ? "" : value;
}

function renderClockCountryMenu(card, query = "") {
  const { hidden, menu } = cardCountryPicker(card);
  if (!menu) return;
  menu.replaceChildren();
  const normalized = String(query || "").trim();
  const options = matchingHolidayCountryOptions(query);
  const codes = [];
  if (!normalized) {
    const none = document.createElement("button");
    none.type = "button";
    none.className = "country-option";
    none.setAttribute("role", "option");
    none.dataset.countryCode = "";
    none.innerHTML = "<span>No public holiday country</span><code>None</code>";
    menu.append(none);
    codes.push("");
  }
  options.forEach((country) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "country-option";
    button.setAttribute("role", "option");
    button.dataset.countryCode = country.code;
    const label = document.createElement("span");
    label.textContent = country.label;
    const code = document.createElement("code");
    code.textContent = country.code;
    button.append(label, code);
    menu.append(button);
    codes.push(country.code);
  });
  if (!codes.length) {
    const empty = document.createElement("p");
    empty.className = "clock-holiday-empty";
    empty.textContent = "No matching countries.";
    menu.append(empty);
    menu.dataset.activeIndex = "-1";
    return;
  }
  let index = 0;
  if (!normalized) {
    const selectedIndex = codes.indexOf(hidden?.value || "");
    if (selectedIndex >= 0) index = selectedIndex;
  }
  setClockCountryActiveIndex(card, index);
}

function setClockCountryActiveIndex(card, index) {
  const { menu } = cardCountryPicker(card);
  const buttons = [...(menu?.querySelectorAll("[data-country-code]") || [])];
  if (!menu || !buttons.length) return;
  const activeIndex = Math.max(0, Math.min(index, buttons.length - 1));
  menu.dataset.activeIndex = String(activeIndex);
  buttons.forEach((button, position) => {
    const active = position === activeIndex;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
    if (active) button.scrollIntoView({ block: "nearest" });
  });
}

function moveClockCountryActive(card, delta) {
  const { menu } = cardCountryPicker(card);
  const current = Number(menu?.dataset.activeIndex || "-1");
  if (current < 0) return;
  setClockCountryActiveIndex(card, current + delta);
}

function closeClockCountryMenus(exceptCard = null) {
  elements.autoSyncClockList
    ?.querySelectorAll("[data-clock-card]")
    .forEach((card) => {
      if (exceptCard && card === exceptCard) return;
      const { input, toggle, menu } = cardCountryPicker(card);
      menu?.classList.add("hidden");
      input?.setAttribute("aria-expanded", "false");
      toggle?.setAttribute("aria-expanded", "false");
    });
}

function setClockCountryMenuOpen(card, open, { showAll = false } = {}) {
  const { input, toggle, menu } = cardCountryPicker(card);
  if (!input || !menu) return;
  if (open) {
    closeClockCountryMenus(card);
    renderClockCountryMenu(card, showAll ? "" : clockCountrySearchQuery(card));
  }
  menu.classList.toggle("hidden", !open);
  input.setAttribute("aria-expanded", open ? "true" : "false");
  toggle?.setAttribute("aria-expanded", open ? "true" : "false");
}

function focusClockCountryForFreshQuery(card) {
  const { input } = cardCountryPicker(card);
  if (!input) return;
  input.focus();
  input.select();
  setClockCountryMenuOpen(card, true, { showAll: true });
  if (!holidayCountryOptions.length)
    populateHolidayCountries().then(() => renderClockCountryMenu(card, ""));
}

function resolveClockCountryInput(value, { allowPartial = true } = {}) {
  return resolveHolidayCountryInput(value, { allowPartial });
}

function applyClockHolidayCountry(card, code) {
  const { hidden } = cardCountryPicker(card);
  if (!hidden) return;
  const next = normalizeCountryCodeValue(code);
  const changed = next !== normalizeCountryCodeValue(hidden.value);
  hidden.value = next;
  updateClockCountrySearchValue(card, next);
  setClockCountryMenuOpen(card, false);
  if (changed) {
    card.dataset.holidayCountryReset = "true";
    loadHolidays(next, { render: false }).then(() => {
      syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
      renderAutoSyncControls();
    });
    updateDraftAutoSyncSchedule();
  }
}

function wireClockCountryPicker(card, country = "") {
  const { hidden, input, toggle, menu } = cardCountryPicker(card);
  if (!hidden || !input || input.dataset.countryInputWired === "true") return;
  hidden.value = normalizeCountryCodeValue(country);
  input.dataset.countryInputWired = "true";
  updateClockCountrySearchValue(card, hidden.value);
  input.addEventListener("input", () => {
    renderClockCountryMenu(card, clockCountrySearchQuery(card));
    setClockCountryMenuOpen(card, true);
  });
  const commit = () => {
    const code = resolveClockCountryInput(input.value, { allowPartial: true });
    if (code === null) {
      const status = card.querySelector("[data-clock-holiday-status]");
      if (status)
        status.textContent =
          "No matching public-holiday country. Choose one from the suggestions.";
      updateClockCountrySearchValue(card, hidden.value);
    } else {
      applyClockHolidayCountry(card, code);
    }
    setClockCountryMenuOpen(card, false);
  };
  input.addEventListener("change", commit);
  input.addEventListener("blur", commit);
  input.addEventListener("focus", () => focusClockCountryForFreshQuery(card));
  input.addEventListener("click", () => focusClockCountryForFreshQuery(card));
  input.addEventListener("keydown", (event) => {
    const isOpen = menu && !menu.classList.contains("hidden");
    if (event.key === "Escape") {
      setClockCountryMenuOpen(card, false);
      updateClockCountrySearchValue(card, hidden.value);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen) setClockCountryMenuOpen(card, true);
      else moveClockCountryActive(card, 1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (isOpen) moveClockCountryActive(card, -1);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (isOpen) {
        const buttons = [
          ...(menu?.querySelectorAll("[data-country-code]") || []),
        ];
        const activeIndex = Number(menu?.dataset.activeIndex || "-1");
        const button = buttons[activeIndex];
        if (button) {
          applyClockHolidayCountry(card, button.dataset.countryCode || "");
          return;
        }
      }
      commit();
    }
  });
  toggle?.addEventListener("mousedown", (event) => event.preventDefault());
  toggle?.addEventListener("click", () => focusClockCountryForFreshQuery(card));
  menu?.addEventListener("mousedown", (event) => event.preventDefault());
  menu?.addEventListener("click", (event) => {
    const option = event.target.closest("[data-country-code]");
    if (option)
      applyClockHolidayCountry(card, option.dataset.countryCode || "");
  });
}

function updateEmailStatus(health) {
  const statusTargets = autoSyncStatusTargets();
  if (!statusTargets.length) return;
  if (health?.emailConfigured) {
    renderAutoSyncIdleStatus();
  } else {
    const message = health
      ? "Inbox sync off: configure a connector such as GMAIL_USER and GMAIL_APP_PASSWORD."
      : "Inbox sync status unavailable.";
    setAutoSyncStatus(message);
  }
  renderAutoSyncControls();
}

function setAutoSyncStatus(message) {
  autoSyncStatusTargets().forEach((target) => {
    target.textContent = message;
  });
}

function setAutoSyncBusy(isBusy) {
  autoSyncStatusTargets().forEach((target) => {
    target.classList.toggle("is-syncing", isBusy);
    target.setAttribute("aria-busy", isBusy ? "true" : "false");
  });
}

function autoSyncStatusTargets() {
  return [
    elements.emailStatus,
    elements.queueEmailStatus,
    elements.settingsEmailStatus,
  ].filter(Boolean);
}

function renderAutoSyncIdleStatus() {
  if (!latestHealth?.emailConfigured) {
    renderAutoSyncControls();
    return;
  }
  const checked = lastAutoSyncAt
    ? ` Last checked ${formatTime(lastAutoSyncAt)}.`
    : "";
  if (!emailAutoSyncEnabled) {
    setAutoSyncStatus(
      `Inbox auto-sync paused.${checked} Sync Now is available.`,
    );
  } else {
    const next = getNextAutoSyncAt(emailAutoSyncSchedule);
    const nextText = next
      ? ` Next check ${formatScheduleTime(next, emailAutoSyncSchedule)}.`
      : "";
    setAutoSyncStatus(
      `Inbox auto-sync active: ${formatAutoSyncSchedule(emailAutoSyncSchedule)}.${nextText}${checked}`,
    );
  }
  renderAutoSyncControls();
}

function startAutoSync() {
  if (!latestHealth?.emailConfigured || !emailAutoSyncEnabled || autoSyncTimer)
    return;
  const delay = getNextAutoSyncDelayMs(emailAutoSyncSchedule);
  autoSyncTimer = window.setTimeout(async () => {
    autoSyncTimer = null;
    await syncInbox({ silent: true });
    startAutoSync();
  }, delay);
}

function requestQuickSync() {
  if (
    !latestHealth?.emailConfigured ||
    !emailAutoSyncEnabled ||
    syncInFlight ||
    document.hidden
  )
    return;
  const now = Date.now();
  const lastCheckAt = lastAutoSyncAt?.getTime?.() || 0;
  if (
    now - Math.max(lastQuickSyncRequestedAt, lastCheckAt) <
    QUICK_SYNC_THROTTLE_MS
  )
    return;
  if (!shouldRunQuickSyncForSchedule(new Date(now))) return;
  lastQuickSyncRequestedAt = now;
  window.setTimeout(() => {
    syncInbox({ silent: true });
  }, 0);
}

function stopAutoSync() {
  if (!autoSyncTimer) return;
  window.clearTimeout(autoSyncTimer);
  autoSyncTimer = null;
}

function getAutoSyncIntervalMs() {
  const scheduleMs = emailSyncScheduleToMs(emailAutoSyncSchedule);
  return (
    scheduleMs ??
    normalizeAutoSyncIntervalMs(
      emailAutoSyncIntervalMs ??
        latestHealth?.autoSyncIntervalMs ??
        AUTO_SYNC_INTERVAL_MS,
    )
  );
}

function renderAutoSyncControls() {
  const configured = Boolean(latestHealth?.emailConfigured);
  const isSendTarget = currentScheduleTarget === "send";
  elements.scheduleTargetOptions?.forEach((button) => {
    const isActive = button.dataset.scheduleTarget === currentScheduleTarget;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
    button.disabled = !configured;
  });
  if (elements.scheduleEditorHeading) {
    elements.scheduleEditorHeading.textContent = isSendTarget
      ? "Reply send schedule"
      : "Sync frequency";
  }
  if (elements.copyScheduleButton) {
    elements.copyScheduleButton.textContent = isSendTarget
      ? "Copy from Inbox sync"
      : "Copy from Reply sending";
    elements.copyScheduleButton.classList.remove("hidden");
    elements.copyScheduleButton.disabled = !configured;
  }
  // Batch size belongs to inbox sync; reply sending mode belongs to reply sending.
  // In Clock mode each card carries its own batch size, so the single global batch control
  // only shows for inbox sync in "Every" (interval) mode.
  if (elements.syncBatchWrap)
    elements.syncBatchWrap.classList.toggle(
      "hidden",
      isSendTarget || draftAutoSyncSchedule.mode !== "interval",
    );
  if (elements.replyModeWrap)
    elements.replyModeWrap.classList.toggle("hidden", !isSendTarget);
  updateIntervalMessageHorizonUi();
  // Per-card message date ranges are target-aware: inbox-sync windows limit imported
  // received dates, and reply-send windows limit which received messages can auto-send.
  elements.autoSyncClockList
    ?.querySelectorAll("[data-clock-card]")
    .forEach((card) => updateClockMessageHorizonUi(card));
  // Per-card "Reply mode in this window" is reply-send only; per-card batch size is inbox-sync only.
  elements.autoSyncClockList
    ?.querySelectorAll(".clock-reply-mode-field")
    .forEach((field) => field.classList.toggle("hidden", !isSendTarget));
  elements.autoSyncClockList
    ?.querySelectorAll(".clock-batch-field")
    .forEach((field) => field.classList.toggle("hidden", isSendTarget));
  elements.autoSyncToggles?.forEach((button) => {
    button.disabled = !configured;
    button.textContent = emailAutoSyncEnabled
      ? "Pause auto-sync"
      : "Resume auto-sync";
    button.setAttribute(
      "aria-pressed",
      emailAutoSyncEnabled ? "false" : "true",
    );
    button.title = emailAutoSyncEnabled
      ? "Pause automatic inbox checks"
      : "Resume automatic inbox checks";
  });
  elements.syncNowButtons?.forEach((button) => {
    button.disabled = !configured || syncInFlight;
    button.classList.toggle("hidden", emailAutoSyncEnabled || !configured);
  });
  elements.autoSyncModeOptions?.forEach((button) => {
    const isActive = button.dataset.autoSyncMode === draftAutoSyncSchedule.mode;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
    button.disabled = !configured;
  });
  if (elements.autoSyncIntervalPanel) {
    elements.autoSyncIntervalPanel.classList.toggle(
      "hidden",
      draftAutoSyncSchedule.mode !== "interval",
    );
  }
  if (elements.autoSyncHourlyPanel) {
    elements.autoSyncHourlyPanel.classList.toggle(
      "hidden",
      draftAutoSyncSchedule.mode !== "scheduled",
    );
  }
  if (elements.autoSyncEvery) elements.autoSyncEvery.disabled = !configured;
  if (elements.autoSyncUnit) elements.autoSyncUnit.disabled = !configured;
  if (elements.addAutoSyncClock)
    elements.addAutoSyncClock.disabled =
      !configured || draftAutoSyncSchedule.mode !== "scheduled";
  if (elements.exportAutoSyncSchedules)
    elements.exportAutoSyncSchedules.disabled =
      draftAutoSyncSchedule.mode !== "scheduled";
  // Each Clock card: enable its controls only when configured, and hide the per-card hours
  // selects unless that card uses a custom window.
  elements.autoSyncClockList
    ?.querySelectorAll("[data-clock-card]")
    .forEach((card) => {
      card.querySelectorAll("input, select, button").forEach((control) => {
        if (
          !control.matches(
            "[data-clock-remove], [data-clock-import], [data-clock-import-file], [data-clock-export]",
          )
        )
          control.disabled = !configured;
      });
      const intervalEnabled = getClockIntervalEnabledFromCard(card);
      const windowValue =
        card.querySelector("[data-clock-field='window']")?.value || "office";
      const startMode =
        card.querySelector("[data-clock-field='startMode']")?.value ||
        "immediate";
      const hoursDisabled =
        !configured || windowValue === "office" || windowValue === "all_day";
      const intervalField = card.querySelector(".clock-interval-field");
      const intervalToggle = card.querySelector("[data-clock-interval-toggle]");
      const every = card.querySelector("[data-clock-field='every']");
      const unit = card.querySelector("[data-clock-field='unit']");
      const startModeControl = card.querySelector(
        "[data-clock-field='startMode']",
      );
      const customStartLabel = card.querySelector(".clock-custom-start-field");
      const customStartInput = card.querySelector(
        "[data-clock-field='startTime']",
      );
      const startHour = card.querySelector("[data-clock-field='startHour']");
      const endHour = card.querySelector("[data-clock-field='endHour']");
      intervalField?.classList.toggle("is-off", !intervalEnabled);
      if (intervalToggle) intervalToggle.disabled = !configured;
      if (every) every.disabled = !configured || !intervalEnabled;
      if (unit) unit.disabled = !configured || !intervalEnabled;
      if (startModeControl)
        startModeControl.disabled = !configured || !intervalEnabled;
      customStartLabel?.classList.toggle("hidden", startMode !== "custom_time");
      if (customStartInput)
        customStartInput.disabled =
          !configured || !intervalEnabled || startMode !== "custom_time";
      if (startHour) startHour.disabled = hoursDisabled;
      if (endHour) endHour.disabled = hoursDisabled;
    });
  const cardCount =
    elements.autoSyncClockList?.querySelectorAll("[data-clock-card]").length ||
    0;
  elements.autoSyncClockList
    ?.querySelectorAll("[data-clock-remove]")
    .forEach((button) => {
      button.disabled = !configured || cardCount <= 1;
    });
  if (elements.autoSyncSave) {
    elements.autoSyncSave.disabled = !configured || !autoSyncScheduleDirty;
    elements.autoSyncSave.textContent = autoSyncScheduleDirty
      ? "Save Schedule"
      : "Schedule Saved";
  }
  if (elements.autoSyncFrequencyState) {
    if (isSendTarget) {
      const ms = emailSyncScheduleToMs(draftAutoSyncSchedule);
      elements.autoSyncFrequencyState.textContent =
        draftAutoSyncSchedule.mode === "interval" && ms === 0
          ? "Approved replies send immediately."
          : "Approved replies are held until this schedule allows sending.";
    } else {
      const description = formatAutoSyncSchedule(draftAutoSyncSchedule);
      elements.autoSyncFrequencyState.textContent = emailAutoSyncEnabled
        ? `${description}.`
        : `${description}. Auto-sync is paused.`;
    }
  }
  if (elements.autoSyncPreview) {
    elements.autoSyncPreview.textContent = isSendTarget
      ? "A held reply is released at the next time this schedule allows."
      : buildAutoSyncPreview(draftAutoSyncSchedule);
  }
  renderInboxSyncBatchControls();
}

function normalizeInboxSyncBatchSize(value) {
  if (value === null || value === undefined || String(value).trim() === "")
    return DEFAULT_INBOX_SYNC_BATCH_SIZE;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_INBOX_SYNC_BATCH_SIZE;
  const rounded = Math.round(numeric);
  return Math.max(0, rounded);
}

function sameInboxSyncBatchSize(left, right) {
  return (
    normalizeInboxSyncBatchSize(left) === normalizeInboxSyncBatchSize(right)
  );
}

function syncInboxSyncBatchSizeField(value) {
  if (!elements.inboxSyncBatchSize) return;
  const normalized = normalizeInboxSyncBatchSize(value);
  elements.inboxSyncBatchSize.value = normalized === null ? "" : normalized;
}

function formatInboxSyncBatchSize(value) {
  const size = normalizeInboxSyncBatchSize(value);
  if (size === null) return "no limit";
  if (size === 0) return "0 new requests (no syncs)";
  return `${size} new request${size === 1 ? "" : "s"} per sync`;
}

function renderInboxSyncBatchControls() {
  const settingsAvailable = Boolean(latestHealth);
  if (elements.inboxSyncBatchSize) {
    elements.inboxSyncBatchSize.disabled = !settingsAvailable;
  }
  if (elements.saveInboxSyncBatchSize) {
    elements.saveInboxSyncBatchSize.disabled =
      !settingsAvailable || !inboxSyncBatchSizeDirty;
    elements.saveInboxSyncBatchSize.textContent = inboxSyncBatchSizeDirty
      ? "Save Batch"
      : "Batch Saved";
  }
  if (elements.inboxSyncBatchSizeState) {
    const savedPrefix = inboxSyncBatchSizeDirty ? "Will use" : "Using";
    const description = formatInboxSyncBatchSize(draftInboxSyncBatchSize);
    elements.inboxSyncBatchSizeState.textContent = `${savedPrefix} ${description}. Leave blank for no limit; 0 means no requests will sync.`;
  }
}

function updateDraftInboxSyncBatchSize() {
  draftInboxSyncBatchSize = normalizeInboxSyncBatchSize(
    elements.inboxSyncBatchSize?.value,
  );
  inboxSyncBatchSizeDirty = !sameInboxSyncBatchSize(
    draftInboxSyncBatchSize,
    inboxSyncBatchSize,
  );
  renderInboxSyncBatchControls();
}

function setInboxSyncBatchSizeFromSettings(value, { updateField = true } = {}) {
  inboxSyncBatchSize = normalizeInboxSyncBatchSize(value);
  if (latestHealth) latestHealth.inboxSyncBatchSize = inboxSyncBatchSize;
  if (updateField) {
    draftInboxSyncBatchSize = inboxSyncBatchSize;
    inboxSyncBatchSizeDirty = false;
    syncInboxSyncBatchSizeField(inboxSyncBatchSize);
  } else {
    inboxSyncBatchSizeDirty = !sameInboxSyncBatchSize(
      draftInboxSyncBatchSize,
      inboxSyncBatchSize,
    );
  }
  renderInboxSyncBatchControls();
}

function normalizeAutoSyncIntervalMs(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return AUTO_SYNC_INTERVAL_MS;
  if (numeric === 0) return 0;
  const rounded = Math.round(numeric);
  return Math.max(1000, Math.min(MAX_AUTO_SYNC_INTERVAL_MS, rounded));
}

function normalizeAutoSyncSchedule(
  value,
  fallbackIntervalMs = AUTO_SYNC_INTERVAL_MS,
) {
  const source = value && typeof value === "object" ? value : {};
  const mode = String(source.mode || "").toLowerCase();
  if (mode === "scheduled" || mode === "anchored" || mode === "hourly") {
    const rawSchedules =
      Array.isArray(source.schedules) && source.schedules.length
        ? source.schedules
        : [source];
    const scheduleFallbackCountry = Object.hasOwn(source, "holidayCountry")
      ? normalizeCountryCodeValue(source.holidayCountry)
      : "";
    const schedules = rawSchedules.map((sub) =>
      normalizeClockSub(sub, fallbackIntervalMs, mode, scheduleFallbackCountry),
    );
    // Top-level mirrors the first schedule for any code that reads single-schedule fields.
    return { mode: "scheduled", schedules, ...schedules[0] };
  }
  if (mode === "interval") {
    const interval = {
      mode: "interval",
      ...normalizeAutoSyncIntervalParts(source, fallbackIntervalMs, {
        allowContinuous: true,
      }),
      messageHorizon: Object.hasOwn(source, "messageHorizon")
        ? normalizeHorizonValue(source.messageHorizon)
        : null,
    };
    // Keep any Clock schedules (with their public holiday country, pauses, dates, etc.)
    // dormant so switching to "Every" and back restores the previous Clock configuration
    // instead of resetting to a fresh default card.
    if (Array.isArray(source.schedules) && source.schedules.length) {
      const scheduleFallbackCountry = Object.hasOwn(source, "holidayCountry")
        ? normalizeCountryCodeValue(source.holidayCountry)
        : "";
      interval.schedules = source.schedules.map((sub) =>
        normalizeClockSub(
          sub,
          fallbackIntervalMs,
          "scheduled",
          scheduleFallbackCountry,
        ),
      );
    }
    return interval;
  }
  return intervalScheduleFromMs(fallbackIntervalMs);
}

// Normalize one Clock schedule (a self-contained sub-schedule with its own interval, hours
// window, pauses, exact sync times, and optional run-on dates).
function normalizeClockSub(
  source = {},
  fallbackIntervalMs = AUTO_SYNC_INTERVAL_MS,
  parentMode = "scheduled",
  fallbackHolidayCountry = "",
) {
  const src = source && typeof source === "object" ? source : {};
  const quietWindows = normalizeAutoSyncQuietWindows(src);
  const syncTimes = normalizeAutoSyncSyncTimes(src);
  const dates = normalizeAutoSyncDates(src);
  const skipDates = normalizeAutoSyncDates(src, "skipDates");
  // Backward compatibility: an old top-level "hourly" schedule with no interval.
  if (
    String(src.mode || parentMode).toLowerCase() === "hourly" &&
    src.every == null
  ) {
    const windowMode =
      src.startHour === 0 && src.endHour === 23 ? "all_day" : "custom";
    return {
      intervalEnabled: true,
      every: 1,
      unit: "hours",
      startMode: "next_hour",
      window: windowMode,
      startTime: normalizeAutoSyncStartTime(src),
      startHour: clampInteger(src.startHour, 0, 23, OFFICE_START_HOUR),
      endHour: clampInteger(src.endHour, 0, 23, OFFICE_END_HOUR),
      quietWindows,
      quietHours: quietWindows.length > 0,
      quietStartHour: quietWindows[0]?.startHour ?? 12,
      quietEndHour: quietWindows[0]?.endHour ?? 13,
      syncTimes,
      dates,
      skipDates,
      ...clockSubExtraFields(src, fallbackHolidayCountry),
      startAt: null,
    };
  }
  const interval = normalizeAutoSyncIntervalParts(src, fallbackIntervalMs, {
    allowContinuous: true,
  });
  const windowMode = normalizeAutoSyncWindow(src.window);
  return {
    intervalEnabled: normalizeClockIntervalEnabled(src),
    ...interval,
    startMode: normalizeAutoSyncStartMode(src.startMode),
    startTime: normalizeAutoSyncStartTime(src),
    window: windowMode,
    startHour:
      windowMode === "office"
        ? OFFICE_START_HOUR
        : clampInteger(src.startHour, 0, 23, OFFICE_START_HOUR),
    endHour:
      windowMode === "office"
        ? OFFICE_END_HOUR
        : clampInteger(src.endHour, 0, 23, OFFICE_END_HOUR),
    quietWindows,
    quietHours: quietWindows.length > 0,
    quietStartHour: quietWindows[0]?.startHour ?? 12,
    quietEndHour: quietWindows[0]?.endHour ?? 13,
    syncTimes,
    dates,
    skipDates,
    ...clockSubExtraFields(src, fallbackHolidayCountry),
    startAt: normalizeDateIso(src.startAt) || null,
  };
}

function normalizeClockIntervalEnabled(source = {}) {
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

function isClockSubIntervalEnabled(sub = {}) {
  return normalizeClockIntervalEnabled(sub);
}

function normalizeAutoSyncStartMode(value) {
  const mode = String(value || "").toLowerCase();
  if (mode === "next_hour" || mode === "custom_time") return mode;
  return "immediate";
}

function normalizeAutoSyncStartTime(source = {}) {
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
    return parseQuietTimeValue(raw, fallback);
  }
  return fallback;
}

function normalizeAutoSyncDates(source = {}, field = "dates") {
  const raw = Array.isArray(source?.[field]) ? source[field] : [];
  return normalizeAutoSyncDateEntries(raw);
}

function normalizeReplyModeValue(value) {
  const mode = String(value || "").toLowerCase();
  if (mode === "off" || mode === "manual") return "off";
  if (mode === "guarded" || mode === "always") return mode;
  return "default";
}

// null means "use the global Sync batch size"; a number caps a window's new requests per sync.
function normalizeClockBatchSizeValue(value) {
  if (value === null || value === undefined || String(value).trim() === "")
    return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return Math.max(0, Math.round(numeric));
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
    smtp: "email",
    imap: "email",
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

function schedulePlatformLabel(value) {
  const platform = normalizeSchedulePlatform(value);
  if (!platform) return "all connected platforms";
  if (SCHEDULE_PLATFORM_LABELS[platform])
    return SCHEDULE_PLATFORM_LABELS[platform];
  return platform
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function normalizeSchedulePriority(value) {
  return String(value || "").toLowerCase() === "override"
    ? "override"
    : "normal";
}

function ensureSchedulePlatformOption(select, value) {
  if (!select) return;
  const platform = normalizeSchedulePlatform(value);
  if (!platform || select.querySelector(`option[value="${platform}"]`)) return;
  const option = document.createElement("option");
  option.value = platform;
  option.textContent = schedulePlatformLabel(platform);
  select.append(option);
}

function clockSubExtraFields(src = {}, fallbackHolidayCountry = "") {
  const contacts = normalizeScheduleContacts(src.contacts ?? src.contact);
  return {
    contact: scheduleContactsText(contacts),
    contacts,
    platform: normalizeSchedulePlatform(src.platform ?? src.channel),
    priority: normalizeSchedulePriority(src.priority),
    replyMode: normalizeReplyModeValue(src.replyMode),
    batchSize: normalizeClockBatchSizeValue(src.batchSize),
    messageHorizon: Object.hasOwn(src, "messageHorizon")
      ? normalizeHorizonValue(src.messageHorizon)
      : null,
    dateFrom: normalizeDateKey(src.dateFrom),
    dateTo: normalizeDateKey(src.dateTo),
    daysOfWeek: normalizeDaysOfWeek(src.daysOfWeek),
    holidayCountry: normalizeCountryCodeValue(
      Object.hasOwn(src, "holidayCountry")
        ? src.holidayCountry
        : fallbackHolidayCountry,
    ),
    holidayMode: normalizeHolidayMode(src.holidayMode),
    holidaySelection: normalizeHolidaySelection(src.holidaySelection),
  };
}

function normalizeHolidaySelection(value) {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.map((name) => String(name || "").trim()).filter(Boolean)),
  ];
}

function hasExplicitNoHolidaySelection(selection) {
  return normalizeHolidaySelection(selection).includes(HOLIDAY_NONE_SELECTION);
}

function selectedHolidayNames(selection) {
  return normalizeHolidaySelection(selection).filter(
    (name) => name !== HOLIDAY_NONE_SELECTION,
  );
}

function displayHolidayName(holiday = {}) {
  // Nager.Date can return broad local/saint-day labels in localName while name
  // carries the country-specific public holiday title, so display name first.
  return (
    String(holiday.name || holiday.localName || "Public holiday").trim() ||
    "Public holiday"
  );
}

const GLOBAL_FIXED_HOLIDAY_DATES = {
  "all saints' day": "11-01",
  "armistice day": "11-11",
  "assumption day": "08-15",
  "boxing day": "12-26",
  "christmas day": "12-25",
  "christmas eve": "12-24",
  "day of goodwill": "12-26",
  epiphany: "01-06",
  "immaculate conception": "12-08",
  "international workers' day": "05-01",
  "may day": "05-01",
  "new year's day": "01-01",
  "new year's eve": "12-31",
  "st. stephen's day": "12-26",
  "veterans day": "11-11",
  "workers' day": "05-01",
};

const COUNTRY_FIXED_HOLIDAY_DATES = {
  US: {
    "independence day": "07-04",
    "juneteenth national independence day": "06-19",
    "lincoln's birthday": "02-12",
    "truman day": "05-08",
  },
  ZA: {
    "day of reconciliation": "12-16",
    "freedom day": "04-27",
    "heritage day": "09-24",
    "human rights day": "03-21",
    "national women's day": "08-09",
    "youth day": "06-16",
  },
};

function normalizeHolidayTitle(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ");
}

function fixedHolidayMonthDay(country, name) {
  const code = String(country || "")
    .trim()
    .toUpperCase();
  const key = normalizeHolidayTitle(name);
  return (
    COUNTRY_FIXED_HOLIDAY_DATES[code]?.[key] ||
    GLOBAL_FIXED_HOLIDAY_DATES[key] ||
    ""
  );
}

function isObservedFixedHoliday(date, country, name) {
  const dateKey = String(date || "").slice(0, 10);
  const actualMonthDay = fixedHolidayMonthDay(country, name);
  return Boolean(
    actualMonthDay &&
    /^\d{4}-\d{2}-\d{2}$/.test(dateKey) &&
    dateKey.slice(5) !== actualMonthDay,
  );
}

function displayHolidayLabel(holiday = {}, date = "", country = "") {
  const name = displayHolidayName(holiday);
  return isObservedFixedHoliday(date, country || holiday.countryCode, name)
    ? `${name} (observed)`
    : name;
}

function buildHolidayLabels(country, names = {}) {
  return Object.fromEntries(
    Object.entries(names || {}).map(([date, name]) => [
      date,
      displayHolidayLabel({ name, countryCode: country }, date, country),
    ]),
  );
}

function uniqueHolidayNameCount(names = {}, fallbackDates = []) {
  const uniqueNames = new Set(
    Object.values(names || {})
      .map((name) => String(name || "").trim())
      .filter(Boolean),
  );
  return uniqueNames.size || new Set(fallbackDates || []).size;
}

function normalizeDaysOfWeek(value) {
  const raw = Array.isArray(value) ? value : [];
  const days = [
    ...new Set(
      raw.map((day) => clampInteger(day, 0, 6, -1)).filter((day) => day >= 0),
    ),
  ].sort();
  // A full week is the same as "every day": store it as empty (no restriction).
  return days.length >= 7 ? [] : days;
}

function visibleDaysOfWeek(value) {
  const days = normalizeDaysOfWeek(value);
  return days.length ? days : ALL_DAYS_OF_WEEK;
}

function normalizeHolidayMode(value) {
  const mode = String(value || "").toLowerCase();
  return mode === "skip" || mode === "only" ? mode : "ignore";
}

function normalizeDateKey(value) {
  const match = String(value || "")
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return Number.isNaN(date.getTime()) ? null : localDateKey(date);
}

function localDateKey(date) {
  return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function normalizeAutoSyncIntervalParts(
  source,
  fallbackIntervalMs = AUTO_SYNC_INTERVAL_MS,
  { allowContinuous = false } = {},
) {
  const fallback = intervalScheduleFromMs(fallbackIntervalMs);
  const unit = AUTO_SYNC_UNITS[source.unit] ? source.unit : fallback.unit;
  const rawEvery = Number(source.every);
  if (
    allowContinuous &&
    Number.isFinite(rawEvery) &&
    Math.round(rawEvery) === 0
  ) {
    return { every: 0, unit };
  }
  const unitMs = AUTO_SYNC_UNITS[unit];
  const minimum = 1;
  const maximum = Math.max(
    minimum,
    Math.floor(MAX_AUTO_SYNC_INTERVAL_MS / unitMs),
  );
  const fallbackEvery = Math.max(
    minimum,
    Math.min(maximum, Number(fallback.every) || minimum),
  );
  return {
    every: clampInteger(source.every, minimum, maximum, fallbackEvery),
    unit,
  };
}

function normalizeAutoSyncWindow(value) {
  const windowMode = String(value || "").toLowerCase();
  if (windowMode === "all_day" || windowMode === "custom") return windowMode;
  return "office";
}

// Shared shape for "Do not sync at times" pauses and "Sync at exact times" entries:
// each row is either a single clock time (kind "time") or a time range (kind "window").
// Legacy entries with only {startHour,endHour} are ranges; legacy {hour,minute} are single times.
function normalizeTimeWindowEntries(raw = [], { singleFallback = 9 } = {}) {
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

function timeWindowSortValue(entry) {
  return entry.kind === "time"
    ? entry.hour * 60 + entry.minute
    : entry.startHour * 60 + entry.startMinute;
}

function normalizeAutoSyncQuietWindows(source = {}) {
  const rawWindows = Array.isArray(source.quietWindows)
    ? source.quietWindows
    : Boolean(source.quietHours) && source.quietHours !== "off"
      ? [{ startHour: source.quietStartHour, endHour: source.quietEndHour }]
      : [];
  return normalizeTimeWindowEntries(rawWindows, { singleFallback: 12 });
}

function normalizeAutoSyncSyncTimes(source = {}) {
  const raw = Array.isArray(source.syncTimes) ? source.syncTimes : [];
  return normalizeTimeWindowEntries(raw, { singleFallback: 9 }).sort(
    (a, b) => timeWindowSortValue(a) - timeWindowSortValue(b),
  );
}

// "Only sync on dates" allow-lists and "Do not sync on dates" block-lists: each entry is
// either a single calendar date (kind "date") or a date range (kind "range", from..to).
// Legacy entries are bare "YYYY-MM-DD" strings, treated as single dates.
function normalizeAutoSyncDateEntries(raw = []) {
  const seen = new Set();
  return raw
    .map((item) => {
      if (typeof item === "string") {
        const date = normalizeDateKey(item);
        return date ? { kind: "date", date } : null;
      }
      if (!item || typeof item !== "object") return null;
      const kind =
        String(item.kind || item.type || "").toLowerCase() === "range"
          ? "range"
          : "date";
      if (kind === "range") {
        let from = normalizeDateKey(item.from ?? item.dateFrom ?? item.start);
        let to = normalizeDateKey(item.to ?? item.dateTo ?? item.end);
        if (from && to) {
          if (from > to) [from, to] = [to, from];
          return { kind: "range", from, to };
        }
        const single = from || to;
        return single ? { kind: "date", date: single } : null;
      }
      const date = normalizeDateKey(item.date ?? item.value ?? item.from);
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
    .sort((a, b) => dateEntryStart(a).localeCompare(dateEntryStart(b)));
}

function dateEntryStart(entry) {
  return entry.kind === "range" ? entry.from : entry.date;
}

function dateEntryEnd(entry) {
  return entry.kind === "range" ? entry.to : entry.date;
}

function dateEntryMatchesKey(entry, key) {
  return entry.kind === "range"
    ? key >= entry.from && key <= entry.to
    : key === entry.date;
}

function dateEntriesMatchKey(entries, key) {
  return entries.some((entry) => dateEntryMatchesKey(entry, key));
}

function dateEntriesOverlap(a, b) {
  return (
    dateEntryStart(a) <= dateEntryEnd(b) && dateEntryStart(b) <= dateEntryEnd(a)
  );
}

function formatDateEntry(entry) {
  return entry.kind === "range" ? `${entry.from} to ${entry.to}` : entry.date;
}

function formatDateEntries(entries = []) {
  const parts = entries.map(formatDateEntry);
  if (parts.length <= 2) return parts.join(" and ");
  return `${parts.slice(0, 2).join(", ")} and ${parts.length - 2} more`;
}

function normalizeDateIso(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function intervalScheduleFromMs(value) {
  const ms = normalizeAutoSyncIntervalMs(value);
  if (ms === 0) return { mode: "interval", every: 0, unit: "seconds" };
  if (ms % AUTO_SYNC_UNITS.hours === 0) {
    return {
      mode: "interval",
      every: ms / AUTO_SYNC_UNITS.hours,
      unit: "hours",
    };
  }
  if (ms % AUTO_SYNC_UNITS.minutes === 0) {
    return {
      mode: "interval",
      every: ms / AUTO_SYNC_UNITS.minutes,
      unit: "minutes",
    };
  }
  return {
    mode: "interval",
    every: Math.ceil(ms / AUTO_SYNC_UNITS.seconds),
    unit: "seconds",
  };
}

function emailSyncScheduleToMs(schedule) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  if (normalized.mode === "scheduled") {
    const enabled = normalized.schedules.find((sub) =>
      isClockSubIntervalEnabled(sub),
    );
    return enabled ? clockSubIntervalMs(enabled) : null;
  }
  if (normalized.mode !== "interval") return null;
  return normalizeAutoSyncIntervalMs(
    normalized.every * AUTO_SYNC_UNITS[normalized.unit],
  );
}

function clampInteger(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, Math.round(numeric)));
}

function cloneAutoSyncSchedule(schedule) {
  return { ...normalizeAutoSyncSchedule(schedule) };
}

function setEmailAutoSyncScheduleFromSettings(
  schedule,
  fallbackIntervalMs,
  { updateFields = true } = {},
) {
  emailAutoSyncSchedule = normalizeAutoSyncSchedule(
    schedule,
    fallbackIntervalMs,
  );
  const scheduleMs = emailSyncScheduleToMs(emailAutoSyncSchedule);
  emailAutoSyncIntervalMs =
    scheduleMs ?? normalizeAutoSyncIntervalMs(fallbackIntervalMs);
  if (latestHealth) {
    latestHealth.autoSyncSchedule = emailAutoSyncSchedule;
    latestHealth.autoSyncIntervalMs = emailAutoSyncIntervalMs;
  }
  // Only refresh the shared editor when it is currently bound to the sync target;
  // otherwise just keep the stashed sync draft fresh so toggling back shows the saved value.
  if (currentScheduleTarget === "sync") {
    if (updateFields) {
      draftAutoSyncSchedule = cloneAutoSyncSchedule(emailAutoSyncSchedule);
      autoSyncScheduleDirty = false;
      syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
    }
  } else {
    scheduleDraftStash.sync = cloneAutoSyncSchedule(emailAutoSyncSchedule);
  }
}

// Mirror of setEmailAutoSyncScheduleFromSettings for the reply-send schedule.
function setSendScheduleFromSettings(schedule) {
  sendScheduleSaved = normalizeAutoSyncSchedule(schedule || DEFAULT_SEND_SCHEDULE);
  if (latestHealth) latestHealth.sendSchedule = sendScheduleSaved;
  if (currentScheduleTarget === "send") {
    if (
      !autoSyncScheduleDirty &&
      !sameAutoSyncSchedule(draftAutoSyncSchedule, sendScheduleSaved)
    ) {
      draftAutoSyncSchedule = cloneAutoSyncSchedule(sendScheduleSaved);
      scheduleDraftStash.send = cloneAutoSyncSchedule(sendScheduleSaved);
      syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
      renderAutoSyncControls();
    }
  } else if (!scheduleDraftStash.send) {
    scheduleDraftStash.send = cloneAutoSyncSchedule(sendScheduleSaved);
  }
}

function syncAutoSyncFieldsFromSchedule(schedule) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  if (elements.autoSyncEvery)
    elements.autoSyncEvery.value =
      normalized.mode === "interval"
        ? normalized.every
        : DEFAULT_AUTO_SYNC_SCHEDULE.every;
  if (elements.autoSyncUnit)
    elements.autoSyncUnit.value =
      normalized.mode === "interval"
        ? normalized.unit
        : DEFAULT_AUTO_SYNC_SCHEDULE.unit;
  const intervalHorizon = normalizeHorizonValue(normalized.messageHorizon);
  if (elements.intervalHorizonMode)
    elements.intervalHorizonMode.value = intervalHorizon.mode;
  if (elements.intervalHorizonFrom)
    elements.intervalHorizonFrom.value = isoToLocalInput(intervalHorizon.from);
  if (elements.intervalHorizonTo)
    elements.intervalHorizonTo.value = isoToLocalInput(intervalHorizon.to);
  updateIntervalMessageHorizonUi();
  // Render the Clock cards from the preserved schedules in both modes so the Clock
  // configuration (including the public holiday country) is not lost while in "Every" mode.
  renderClockScheduleCards(
    normalized.schedules?.length ? normalized.schedules : [],
  );
}

function renderClockScheduleCards(schedules = []) {
  const list = elements.autoSyncClockList;
  if (!list || !elements.clockCardTemplate) return;
  const subs = schedules.length ? schedules : [normalizeClockSub({})];
  // Preserve each card's collapsed state by position across re-renders.
  const collapsed = [...list.querySelectorAll("[data-clock-card]")].map(
    (card) => card.classList.contains("is-collapsed"),
  );
  list.replaceChildren();
  subs.forEach((sub, index) => {
    const card = createClockScheduleCard(sub, index, subs.length);
    if (collapsed[index]) setClockCardCollapsed(card, true);
    list.append(card);
  });
}

function setClockCardCollapsed(card, isCollapsed) {
  card.classList.toggle("is-collapsed", isCollapsed);
  const toggle = card.querySelector("[data-clock-toggle]");
  if (toggle) {
    toggle.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
    toggle.setAttribute(
      "aria-label",
      isCollapsed ? "Expand schedule" : "Collapse schedule",
    );
    toggle.title = isCollapsed ? "Expand schedule" : "Collapse schedule";
  }
}

function createClockScheduleCard(sub, index, total) {
  const fragment = elements.clockCardTemplate.content.cloneNode(true);
  const card = fragment.querySelector("[data-clock-card]");
  card.querySelector(".clock-card-title").textContent =
    total > 1 ? `Schedule ${index + 1}` : "Schedule";
  const summary = card.querySelector("[data-clock-summary]");
  if (summary) {
    const text = formatClockSub(sub);
    summary.textContent = text.charAt(0).toUpperCase() + text.slice(1);
  }
  card.querySelector("[data-clock-toggle]")?.addEventListener("click", () => {
    setClockCardCollapsed(card, !card.classList.contains("is-collapsed"));
  });

  const setField = (field, value) => {
    const el = card.querySelector(`[data-clock-field='${field}']`);
    if (el) el.value = value;
  };
  setField(
    "intervalEnabled",
    isClockSubIntervalEnabled(sub) ? "true" : "false",
  );
  setField("every", sub.every);
  setField("unit", sub.unit);
  setField("startMode", sub.startMode);
  setField("startTime", formatClockStartTime(sub.startTime));
  setField("window", sub.window);
  setField("startHour", sub.startHour);
  setField("endHour", sub.endHour);
  ensureSchedulePlatformOption(
    card.querySelector("[data-clock-field='platform']"),
    sub.platform,
  );
  setField("platform", normalizeSchedulePlatform(sub.platform));
  setField(
    "contact",
    scheduleContactsText(sub.contacts?.length ? sub.contacts : sub.contact),
  );
  setField("priority", normalizeSchedulePriority(sub.priority));
  setField("replyMode", sub.replyMode || "default");
  setField(
    "batchSize",
    sub.batchSize === null || sub.batchSize === undefined ? "" : sub.batchSize,
  );
  const messageHorizon = normalizeHorizonValue(sub.messageHorizon);
  setField("messageHorizonMode", messageHorizon.mode);
  setField("messageHorizonFrom", isoToLocalInput(messageHorizon.from));
  setField("messageHorizonTo", isoToLocalInput(messageHorizon.to));
  updateClockMessageHorizonUi(card, messageHorizon);
  setField("dateFrom", sub.dateFrom || "");
  setField("dateTo", sub.dateTo || "");
  setField("holidayCountry", sub.holidayCountry || "");
  setField("holidayMode", sub.holidayMode || "ignore");
  wireClockCountryPicker(card, sub.holidayCountry || "");
  if (sub.holidayCountry && !holidayDataByCountry.has(sub.holidayCountry)) {
    loadHolidays(sub.holidayCountry);
  }
  const intervalToggle = card.querySelector("[data-clock-interval-toggle]");
  const intervalHidden = card.querySelector(
    "[data-clock-field='intervalEnabled']",
  );
  const applyIntervalToggle = (enabled) => {
    if (intervalHidden) intervalHidden.value = enabled ? "true" : "false";
    card
      .querySelector(".clock-interval-field")
      ?.classList.toggle("is-off", !enabled);
    if (intervalToggle) {
      intervalToggle.textContent = enabled ? "On" : "Off";
      intervalToggle.classList.toggle("active", enabled);
      intervalToggle.setAttribute("aria-checked", enabled ? "true" : "false");
      intervalToggle.title = enabled
        ? "Turn recurring interval checks off"
        : "Turn recurring interval checks on";
    }
  };
  applyIntervalToggle(isClockSubIntervalEnabled(sub));
  intervalToggle?.addEventListener("click", () => {
    applyIntervalToggle(!getClockIntervalEnabledFromCard(card));
    updateDraftAutoSyncSchedule({ syncFields: false });
  });
  card.querySelectorAll("[data-clock-field]").forEach((control) => {
    // Keep the active card stable while typing; a full field sync re-renders nested cards.
    control.addEventListener("input", () =>
      updateDraftAutoSyncSchedule({ syncFields: false }),
    );
    control.addEventListener("change", () => {
      if (
        String(control.dataset.clockField || "").startsWith("messageHorizon")
      ) {
        updateClockMessageHorizonUi(card);
        updateDraftAutoSyncSchedule({ syncFields: false });
        return;
      }
      updateDraftAutoSyncSchedule();
    });
  });

  // Days-of-week toggles and presets.
  const dayButtons = [...card.querySelectorAll("[data-clock-day]")];
  const activeDays = new Set(visibleDaysOfWeek(sub.daysOfWeek));
  const applyDay = (button, on) => {
    button.classList.toggle("active", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  };
  dayButtons.forEach((button) => {
    applyDay(button, activeDays.has(Number(button.dataset.clockDay)));
    button.addEventListener("click", () => {
      applyDay(button, !button.classList.contains("active"));
      updateDraftAutoSyncSchedule({ syncFields: false });
    });
  });
  card.querySelectorAll("[data-clock-days-preset]").forEach((preset) => {
    preset.addEventListener("click", () => {
      const which = preset.dataset.clockDaysPreset;
      const selected =
        which === "weekdays"
          ? [1, 2, 3, 4, 5]
          : which === "weekends"
            ? [0, 6]
            : ALL_DAYS_OF_WEEK;
      dayButtons.forEach((button) =>
        applyDay(button, selected.includes(Number(button.dataset.clockDay))),
      );
      updateDraftAutoSyncSchedule({ syncFields: false });
    });
  });

  // Holiday picker: which specific holidays the Skip/Only mode applies to.
  updateCardHolidayUi(card, sub);

  const pauseList = card.querySelector("[data-clock-pause-list]");
  const timeList = card.querySelector("[data-clock-time-list]");
  const dateList = card.querySelector("[data-clock-date-list]");
  const skipDateList = card.querySelector("[data-clock-skip-date-list]");
  const startTimeInput = card.querySelector("[data-clock-field='startTime']");
  if (startTimeInput) wireQuietTimeInput(startTimeInput);
  renderAutoSyncQuietWindows(pauseList, sub.quietWindows);
  renderAutoSyncTimes(timeList, sub.syncTimes);
  renderAutoSyncDates(dateList, sub.dates);
  renderAutoSyncDates(skipDateList, sub.skipDates, {
    emptyText: "No skipped dates.",
    fieldLabel: "Skip date",
  });

  card
    .querySelector("[data-clock-add-pause]")
    ?.addEventListener("click", () => {
      addAutoSyncQuietWindowRow(pauseList);
      updateDraftAutoSyncSchedule();
    });
  card.querySelector("[data-clock-add-time]")?.addEventListener("click", () => {
    addAutoSyncTimeRow(timeList);
    updateDraftAutoSyncSchedule();
  });
  card.querySelector("[data-clock-add-date]")?.addEventListener("click", () => {
    addAutoSyncDateRow(dateList);
    updateDraftAutoSyncSchedule();
  });
  card
    .querySelector("[data-clock-add-skip-date]")
    ?.addEventListener("click", () => {
      addAutoSyncDateRow(skipDateList, { fieldLabel: "Skip date" });
      updateDraftAutoSyncSchedule();
    });
  const importFile = card.querySelector("[data-clock-import-file]");
  card
    .querySelector("[data-clock-import]")
    ?.addEventListener("click", () => importFile?.click());
  importFile?.addEventListener("change", (event) =>
    importSingleClockSchedule(event, card),
  );
  card
    .querySelector("[data-clock-export]")
    ?.addEventListener("click", () => exportClockSchedule(card));

  const remove = card.querySelector("[data-clock-remove]");
  if (remove) {
    remove.disabled = total <= 1;
    remove.addEventListener("click", () => {
      card.remove();
      updateDraftAutoSyncSchedule();
    });
  }
  return card;
}

function addClockScheduleCard() {
  const list = elements.autoSyncClockList;
  if (!list || !elements.clockCardTemplate) return;
  const total = list.querySelectorAll("[data-clock-card]").length + 1;
  // New schedules start with a blank public holiday country. Passing the key explicitly keeps
  // normalizeClockSub from falling back to any saved/global default (the Morocco bug), and this
  // "no inheritance" rule is enforced by scripts/check-product-guards.mjs.
  const sub = normalizeClockSub({ holidayCountry: "" });
  list.append(createClockScheduleCard(sub, total - 1, total));
}

function exportClockSchedule(card) {
  const cards = [
    ...(elements.autoSyncClockList?.querySelectorAll("[data-clock-card]") ||
      []),
  ];
  const index = Math.max(0, cards.indexOf(card));
  const schedule = normalizeClockSub(getClockSchedulesFromDom()[index] || {});
  const payload = {
    product: "QuotePilot",
    exportType: "single-clock-schedule",
    exportedAt: new Date().toISOString(),
    scheduleNumber: index + 1,
    schedule,
  };
  downloadText(
    `quotepilot-clock-schedule-${index + 1}.json`,
    JSON.stringify(payload, null, 2),
  );
  showToast(`Schedule ${index + 1} exported.`);
}

function exportAllClockSchedules() {
  const normalized = normalizeAutoSyncSchedule(
    scheduleFromAutoSyncFields("scheduled"),
    getAutoSyncIntervalMs(),
  );
  const payload = {
    product: "QuotePilot",
    exportType: "all-clock-schedules",
    exportedAt: new Date().toISOString(),
    scheduleCount: normalized.schedules.length,
    schedule: normalized,
  };
  downloadText(
    "quotepilot-clock-schedules.json",
    JSON.stringify(payload, null, 2),
  );
  showToast("All Clock schedules exported.");
}

async function handleAutoSyncScheduleImport(event) {
  const input = event.target;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const payload = JSON.parse(await file.text());
    const nextSchedule = parseImportedAllClockSchedulesPayload(payload);
    await loadScheduleHolidayCountries(nextSchedule);
    applyImportedDraftSchedule(nextSchedule);
    showToast(
      `Imported ${nextSchedule.schedules.length} schedule${nextSchedule.schedules.length === 1 ? "" : "s"}. Review and save.`,
    );
  } catch (error) {
    showToast(error.message || "Could not import all-schedules JSON.");
  } finally {
    input.value = "";
  }
}

async function importSingleClockSchedule(event, card) {
  const input = event.target;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const payload = JSON.parse(await file.text());
    const schedule = parseImportedSingleClockSchedulePayload(payload);
    const cards = [
      ...(elements.autoSyncClockList?.querySelectorAll("[data-clock-card]") ||
        []),
    ];
    const index = cards.indexOf(card);
    if (index < 0)
      throw new Error("Could not find the schedule card to import into.");
    const current = normalizeAutoSyncSchedule(
      scheduleFromAutoSyncFields("scheduled"),
      getAutoSyncIntervalMs(),
    );
    const schedules = current.schedules.slice();
    schedules[index] = schedule;
    const nextSchedule = normalizeAutoSyncSchedule(
      { mode: "scheduled", schedules },
      getAutoSyncIntervalMs(),
    );
    await loadScheduleHolidayCountries(nextSchedule);
    applyImportedDraftSchedule(nextSchedule);
    showToast(`Imported into Schedule ${index + 1}. Review and save.`);
  } catch (error) {
    showToast(error.message || "Could not import schedule JSON.");
  } finally {
    input.value = "";
  }
}

function applyImportedDraftSchedule(schedule) {
  draftAutoSyncSchedule = cloneAutoSyncSchedule(schedule);
  autoSyncScheduleDirty = !sameAutoSyncSchedule(
    draftAutoSyncSchedule,
    emailAutoSyncSchedule,
  );
  syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
  renderAutoSyncIdleStatus();
  renderAutoSyncControls();
}

async function loadScheduleHolidayCountries(schedule) {
  const normalized = normalizeAutoSyncSchedule(
    schedule,
    getAutoSyncIntervalMs(),
  );
  const countries = new Set(
    normalized.schedules
      .map((sub) => normalizeCountryCodeValue(sub.holidayCountry))
      .filter(Boolean),
  );
  await Promise.all(
    [...countries].map((country) => loadHolidays(country, { render: false })),
  );
}

function parseImportedSingleClockSchedulePayload(payload) {
  const source = payload && typeof payload === "object" ? payload : null;
  if (!source) throw new Error("Choose a valid QuotePilot schedule JSON file.");
  if (source.exportType === "single-clock-schedule") {
    return normalizeImportedClockSub(source.schedule);
  }
  if (source.exportType === "all-clock-schedules") {
    throw new Error("This is an all-schedules file. Use Import All.");
  }
  const rawSingle =
    source.schedule && typeof source.schedule === "object"
      ? source.schedule
      : source;
  return normalizeImportedClockSub(rawSingle);
}

function parseImportedAllClockSchedulesPayload(payload) {
  const source = payload && typeof payload === "object" ? payload : null;
  if (!source)
    throw new Error("Choose a valid QuotePilot all-schedules JSON file.");
  if (source.exportType === "single-clock-schedule") {
    throw new Error(
      "This is a single-schedule file. Use the Import button inside a schedule card.",
    );
  }
  if (source.exportType === "all-clock-schedules") {
    return normalizeImportedClockSchedule(source.schedule);
  }
  if (source.mode === "scheduled" || Array.isArray(source.schedules)) {
    return normalizeImportedClockSchedule(source);
  }
  if (
    source.schedule?.mode === "scheduled" ||
    Array.isArray(source.schedule?.schedules)
  ) {
    return normalizeImportedClockSchedule(source.schedule);
  }
  throw new Error("This file does not contain an all-schedules export.");
}

function normalizeImportedClockSchedule(schedule) {
  const normalized = normalizeAutoSyncSchedule(
    schedule,
    getAutoSyncIntervalMs(),
  );
  if (normalized.mode !== "scheduled" || !normalized.schedules.length) {
    throw new Error("This file does not contain Clock schedules.");
  }
  return normalized;
}

function normalizeImportedClockSub(value) {
  if (!looksLikeClockSchedule(value)) {
    throw new Error("This file does not contain a Clock schedule.");
  }
  return normalizeClockSub(value, getAutoSyncIntervalMs());
}

function looksLikeClockSchedule(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return [
    "intervalEnabled",
    "every",
    "unit",
    "startMode",
    "startTime",
    "window",
    "startHour",
    "endHour",
    "dateFrom",
    "dateTo",
    "contact",
    "contacts",
    "platform",
    "priority",
    "replyMode",
    "batchSize",
    "messageHorizon",
    "holidayCountry",
    "holidayMode",
    "holidaySelection",
    "quietWindows",
    "syncTimes",
    "dates",
    "skipDates",
    "daysOfWeek",
  ].some((key) => Object.hasOwn(value, key));
}

function getClockSchedulesFromDom() {
  const list = elements.autoSyncClockList;
  if (!list) return [normalizeClockSub({})];
  const cards = [...list.querySelectorAll("[data-clock-card]")];
  const subs = cards.map((card) => {
    const getField = (field) =>
      card.querySelector(`[data-clock-field='${field}']`)?.value;
    return {
      intervalEnabled: getClockIntervalEnabledFromCard(card),
      every: getField("every"),
      unit: getField("unit"),
      startMode: getField("startMode"),
      startTime: getClockStartTimeFromDom(card),
      window: getField("window"),
      startHour: getField("startHour"),
      endHour: getField("endHour"),
      quietWindows: getAutoSyncQuietWindowsFromDom(
        card.querySelector("[data-clock-pause-list]"),
      ),
      syncTimes: getAutoSyncTimesFromDom(
        card.querySelector("[data-clock-time-list]"),
      ),
      dates: getAutoSyncDatesFromDom(
        card.querySelector("[data-clock-date-list]"),
      ),
      skipDates: getAutoSyncDatesFromDom(
        card.querySelector("[data-clock-skip-date-list]"),
      ),
      contact: scheduleContactsText(getField("contact")),
      contacts: normalizeScheduleContacts(getField("contact")),
      platform: normalizeSchedulePlatform(getField("platform")),
      priority: normalizeSchedulePriority(getField("priority")),
      replyMode: getField("replyMode") || "default",
      batchSize: normalizeClockBatchSizeValue(getField("batchSize")),
      messageHorizon: readClockMessageHorizonFromCard(card),
      dateFrom: getField("dateFrom") || null,
      dateTo: getField("dateTo") || null,
      daysOfWeek: getClockDaysFromDom(card),
      holidayCountry: getField("holidayCountry") || "",
      holidayMode: getField("holidayMode"),
      holidaySelection:
        card.dataset.holidayCountryReset === "true"
          ? []
          : getClockHolidaySelectionFromDom(card),
      startAt: null,
    };
  });
  return subs.length ? subs : [normalizeClockSub({})];
}

function getClockIntervalEnabledFromCard(card) {
  return (
    card?.querySelector("[data-clock-field='intervalEnabled']")?.value !==
    "false"
  );
}

function getClockHolidaySelectionFromDom(card) {
  const mode = normalizeHolidayMode(
    card.querySelector("[data-clock-field='holidayMode']")?.value,
  );
  const options = [...card.querySelectorAll("[data-clock-holiday-option]")];
  if (mode === "ignore" || !options.length) return [];
  const checked = options
    .filter((checkbox) => checkbox.checked)
    .map((checkbox) => checkbox.value);
  return checked.length ? checked : [HOLIDAY_NONE_SELECTION];
}

function holidayDisplayItems(country, todayKey = localDateKey(new Date())) {
  const data = getHolidayData(country);
  const dateMap = new Map();
  Object.entries(data.names || {}).forEach(([date, name]) => {
    const key = String(name || "").trim();
    const dateKey = normalizeDateKey(date);
    if (!key || !dateKey) return;
    if (!dateMap.has(key)) dateMap.set(key, []);
    dateMap.get(key).push({
      date: dateKey,
      label: String(data.labels?.[date] || name || "").trim() || key,
    });
  });

  return [...dateMap.entries()]
    .map(([name, entries]) => {
      const cleanDates = [
        ...new Set(entries.map((entry) => entry.date)),
      ].sort();
      const nextDate = cleanDates.find((date) => date >= todayKey) || "";
      const displayDate = nextDate || cleanDates[0] || "";
      const displayLabel =
        entries.find((entry) => entry.date === displayDate)?.label || name;
      return {
        name,
        label: displayLabel,
        dates: cleanDates,
        nextDate: displayDate,
        sortDate:
          nextDate || rolloverHolidayDate(cleanDates, todayKey) || "9999-12-31",
      };
    })
    .sort(
      (a, b) =>
        a.sortDate.localeCompare(b.sortDate) || a.name.localeCompare(b.name),
    );
}

function rolloverHolidayDate(dates = [], todayKey = localDateKey(new Date())) {
  const today = parseLocalDateKey(todayKey);
  if (!today) return "";
  return (
    dates
      .map((dateKey) => {
        const parsed = parseLocalDateKey(dateKey);
        if (!parsed) return "";
        const candidate = new Date(
          today.getFullYear(),
          parsed.getMonth(),
          parsed.getDate(),
        );
        if (localDateKey(candidate) < todayKey)
          candidate.setFullYear(candidate.getFullYear() + 1);
        return localDateKey(candidate);
      })
      .filter(Boolean)
      .sort()[0] || ""
  );
}

function parseLocalDateKey(dateKey) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ""));
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return localDateKey(date) === dateKey ? date : null;
}

// Update the holiday picker's heading, hint, visibility, and list based on the chosen mode.
function updateCardHolidayUi(card, sub) {
  const mode = normalizeHolidayMode(sub.holidayMode);
  const country = normalizeCountryCodeValue(sub.holidayCountry);
  const status = card.querySelector("[data-clock-holiday-status]");
  if (status) status.textContent = holidayStatusText(country);
  const pick = card.querySelector("[data-clock-holiday-pick]");
  if (pick) pick.classList.toggle("hidden", mode === "ignore");
  const title = card.querySelector("[data-clock-holiday-title]");
  const hint = card.querySelector("[data-clock-holiday-hint]");
  if (title)
    title.textContent =
      mode === "only" ? "Sync only on these holidays" : "Holidays to skip";
  if (hint) {
    hint.textContent =
      mode === "only"
        ? "Tick the holidays to sync on. All are selected by default."
        : "Tick the holidays to skip. All are selected by default.";
  }
  renderCardHolidayOptions(card, sub);
}

function renderCardHolidayOptions(card, sub) {
  const container = card.querySelector("[data-clock-holiday-options]");
  if (!container) return;
  container.replaceChildren();
  const country = normalizeCountryCodeValue(sub.holidayCountry);
  const data = getHolidayData(country);
  if (!country) {
    const note = document.createElement("p");
    note.className = "clock-holiday-empty";
    note.textContent =
      "Pick a Public holiday country in this schedule first, then tick which holidays this applies to.";
    container.append(note);
    return;
  }
  if (data.loading) {
    const note = document.createElement("p");
    note.className = "clock-holiday-empty";
    note.textContent = `Loading public holidays for ${country}...`;
    container.append(note);
    return;
  }
  if (data.error) {
    const note = document.createElement("p");
    note.className = "clock-holiday-empty";
    note.textContent = `Could not load holidays for ${country}: ${data.error}`;
    container.append(note);
    return;
  }
  const items = holidayDisplayItems(country);
  if (!items.length) {
    const note = document.createElement("p");
    note.className = "clock-holiday-empty";
    note.textContent =
      "No public holidays were loaded for the selected country.";
    container.append(note);
    return;
  }
  const selected = new Set(selectedHolidayNames(sub.holidaySelection));
  const defaultAllChecked =
    !hasExplicitNoHolidaySelection(sub.holidaySelection) && selected.size === 0;
  items.forEach(({ name, label: holidayLabel, nextDate }) => {
    const label = document.createElement("label");
    label.className = "clock-holiday-option";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.dataset.clockHolidayOption = "true";
    checkbox.value = name;
    checkbox.checked = defaultAllChecked || selected.has(name);
    checkbox.addEventListener("change", () =>
      updateDraftAutoSyncSchedule({ syncFields: false }),
    );
    const text = document.createElement("span");
    text.className = "clock-holiday-name";
    text.textContent = holidayLabel || name;
    label.append(checkbox, text);
    if (nextDate) {
      const parsed = new Date(`${nextDate}T00:00:00`);
      if (!Number.isNaN(parsed.getTime())) {
        const dateSpan = document.createElement("span");
        dateSpan.className = "clock-holiday-date";
        dateSpan.textContent = parsed.toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
        });
        label.append(dateSpan);
      }
    }
    container.append(label);
  });
}

function getClockDaysFromDom(card) {
  const toggles = [...card.querySelectorAll("[data-clock-day]")];
  const days = toggles
    .filter((button) => button.classList.contains("active"))
    .map((button) => Number(button.dataset.clockDay));
  return normalizeDaysOfWeek(days);
}

function getClockStartTimeFromDom(card) {
  const input = card.querySelector("[data-clock-field='startTime']");
  return getQuietTimeInputValue(input, { hour: 9, minute: 0 });
}

// "Do not sync at times" pauses and "Sync at exact times" entries share the same
// kind-aware row UI (Type = Time range / Single time). One config per section keeps
// the DOM attributes and labels distinct while reusing one set of builders.
const QUIET_WINDOW_UI = {
  rowDataset: "quietWindowRow",
  rowSelector: "[data-quiet-window-row]",
  fieldDataset: "quietWindowField",
  fieldSelector: (field) => `[data-quiet-window-field='${field}']`,
  rangeStartLabel: "Pause from",
  rangeEndLabel: "Pause to",
  singleLabel: "At",
  removeTitle: "Remove pause window",
  emptyText: "No pauses scheduled.",
  defaultKind: "window",
  rowClass: "sync-quiet-row",
  normalize: (entries) =>
    normalizeAutoSyncQuietWindows({ quietWindows: entries }),
};
const SYNC_TIME_UI = {
  rowDataset: "syncTimeRow",
  rowSelector: "[data-sync-time-row]",
  fieldDataset: "syncTimeField",
  fieldSelector: (field) => `[data-sync-time-field='${field}']`,
  rangeStartLabel: "Sync from",
  rangeEndLabel: "Sync to",
  singleLabel: "Sync at",
  removeTitle: "Remove sync time",
  emptyText: "No exact times set.",
  defaultKind: "time",
  rowClass: "sync-quiet-row sync-time-window-row",
  normalize: (entries) => normalizeAutoSyncSyncTimes({ syncTimes: entries }),
};

function renderAutoSyncQuietWindows(listEl, windows = []) {
  renderTimeWindowList(QUIET_WINDOW_UI, listEl, windows);
}

function renderAutoSyncTimes(listEl, times = []) {
  renderTimeWindowList(SYNC_TIME_UI, listEl, times);
}

function renderTimeWindowList(ui, listEl, entries = []) {
  if (!listEl) return;
  const normalized = ui.normalize(entries);
  listEl.replaceChildren();
  if (!normalized.length) {
    const empty = document.createElement("p");
    empty.className = "sync-quiet-empty";
    empty.textContent = ui.emptyText;
    listEl.append(empty);
    return;
  }
  normalized.forEach((entry) => listEl.append(createTimeWindowRow(ui, entry)));
}

function createTimeWindowRow(ui, entry) {
  const normalized = ui.normalize([entry])[0] || {
    kind: "window",
    startHour: 12,
    startMinute: 0,
    endHour: 13,
    endMinute: 0,
  };
  const row = document.createElement("div");
  row.className = ui.rowClass;
  row.dataset[ui.rowDataset] = "true";
  row.append(createTimeWindowKindField(ui, normalized.kind));
  row.append(
    createTimeWindowTimeField(
      ui,
      "startTime",
      quietWindowStartValue(normalized),
    ),
  );
  row.append(
    createTimeWindowTimeField(ui, "endTime", quietWindowEndValue(normalized)),
  );
  row.append(createSyncRowRemoveButton(ui.removeTitle, row));
  updateTimeWindowRowMode(ui, row);
  return row;
}

function createTimeWindowKindField(ui, value = "window") {
  const label = document.createElement("label");
  label.className = "field compact-field sync-quiet-kind-field";
  const labelSpan = document.createElement("span");
  labelSpan.textContent = "Type";
  const select = document.createElement("select");
  select.dataset[ui.fieldDataset] = "kind";
  [
    ["window", "Time range"],
    ["time", "Single time"],
  ].forEach(([optionValue, text]) => {
    const option = document.createElement("option");
    option.value = optionValue;
    option.textContent = text;
    select.append(option);
  });
  select.value = value === "time" ? "time" : "window";
  select.addEventListener("change", () => {
    updateTimeWindowRowMode(ui, label.closest(ui.rowSelector));
    updateDraftAutoSyncSchedule();
  });
  label.append(labelSpan, select);
  return label;
}

function createTimeWindowTimeField(ui, field, value) {
  const label = document.createElement("label");
  label.className = "field compact-field";
  if (field === "endTime") label.classList.add("sync-quiet-end-field");
  const labelSpan = document.createElement("span");
  labelSpan.textContent =
    field === "endTime" ? ui.rangeEndLabel : ui.singleLabel;
  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "numeric";
  input.autocomplete = "off";
  input.placeholder = "HH:MM";
  input.maxLength = 5;
  input.pattern = "\\d{1,2}:?\\d{0,2}|_{2}:_{2}";
  input.dataset[ui.fieldDataset] = field;
  input.value = value;
  input.defaultValue = value;
  wireQuietTimeInput(input);
  label.append(labelSpan, input);
  return label;
}

function updateTimeWindowRowMode(ui, row) {
  if (!row) return;
  const kind =
    row.querySelector(ui.fieldSelector("kind"))?.value === "time"
      ? "time"
      : "window";
  row.classList.toggle("is-time", kind === "time");
  const startLabel = row
    .querySelector(ui.fieldSelector("startTime"))
    ?.closest("label")
    ?.querySelector("span");
  if (startLabel)
    startLabel.textContent =
      kind === "time" ? ui.singleLabel : ui.rangeStartLabel;
}

function addAutoSyncQuietWindowRow(listEl) {
  addTimeWindowRow(QUIET_WINDOW_UI, listEl);
}

function addAutoSyncTimeRow(listEl) {
  addTimeWindowRow(SYNC_TIME_UI, listEl);
}

function addTimeWindowRow(ui, listEl) {
  if (!listEl) return;
  const entries = getTimeWindowsFromDom(ui, listEl);
  const last = entries.at(-1);
  const lastHour = last?.kind === "time" ? last.hour : last?.endHour;
  const fallbackHour = ui.defaultKind === "time" ? 9 : 12;
  const startHour = Number.isFinite(lastHour)
    ? (lastHour + 1) % 24
    : fallbackHour;
  listEl.querySelector(".sync-quiet-empty")?.remove();
  const entry =
    ui.defaultKind === "time"
      ? { kind: "time", hour: startHour, minute: 0 }
      : {
          kind: "window",
          startHour,
          startMinute: 0,
          endHour: (startHour + 1) % 24,
          endMinute: 0,
        };
  listEl.append(createTimeWindowRow(ui, entry));
}

function getAutoSyncQuietWindowsFromDom(listEl) {
  return getTimeWindowsFromDom(QUIET_WINDOW_UI, listEl);
}

function getAutoSyncTimesFromDom(listEl) {
  return getTimeWindowsFromDom(SYNC_TIME_UI, listEl);
}

function getTimeWindowsFromDom(ui, listEl) {
  if (!listEl) return [];
  const rows = [...listEl.querySelectorAll(ui.rowSelector)];
  return ui.normalize(
    rows.map((row) => {
      const kind =
        row.querySelector(ui.fieldSelector("kind"))?.value === "time"
          ? "time"
          : "window";
      const start = getQuietTimeInputValue(
        row.querySelector(ui.fieldSelector("startTime")),
        { hour: 12, minute: 0 },
      );
      if (kind === "time") {
        return { kind, hour: start.hour, minute: start.minute };
      }
      const end = getQuietTimeInputValue(
        row.querySelector(ui.fieldSelector("endTime")),
        { hour: 13, minute: 0 },
      );
      return {
        kind,
        startHour: start.hour,
        startMinute: start.minute,
        endHour: end.hour,
        endMinute: end.minute,
      };
    }),
  );
}

function createSyncRowRemoveButton(title, row) {
  const removeButton = document.createElement("button");
  removeButton.className = "secondary-button compact-button sync-quiet-remove";
  removeButton.type = "button";
  removeButton.textContent = "X";
  removeButton.title = title;
  removeButton.setAttribute("aria-label", title);
  removeButton.addEventListener("click", () => {
    row.remove();
    updateDraftAutoSyncSchedule();
  });
  return removeButton;
}

function wireQuietTimeInput(input) {
  if (!input || input.dataset.timeInputWired === "true") return;
  input.dataset.timeInputWired = "true";
  input.addEventListener("focus", () => beginQuietTimeEdit(input));
  input.addEventListener("click", () => restartQuietTimeEdit(input));
  input.addEventListener("keydown", (event) =>
    handleQuietTimeKeydown(event, input),
  );
  input.addEventListener("input", () => handleQuietTimeInput(input));
  input.addEventListener("paste", (event) =>
    handleQuietTimePaste(event, input),
  );
  input.addEventListener("blur", () => finishQuietTimeEdit(input));
}

// Per-card date lists. "Only sync on dates" allow-lists and "Do not sync on dates"
// block-lists each support Type = Single date / Date range, mirroring the time sections.
function renderAutoSyncDates(
  listEl,
  dates = [],
  { emptyText = "Allows every date.", fieldLabel = "Sync date" } = {},
) {
  if (!listEl) return;
  const normalized = normalizeAutoSyncDates({ dates });
  listEl.replaceChildren();
  if (!normalized.length) {
    const empty = document.createElement("p");
    empty.className = "sync-quiet-empty";
    empty.textContent = emptyText;
    listEl.append(empty);
    return;
  }
  normalized.forEach((entry) =>
    listEl.append(createAutoSyncDateRow(entry, { fieldLabel })),
  );
}

function createAutoSyncDateRow(entry, { fieldLabel = "Sync date" } = {}) {
  const normalized = normalizeAutoSyncDateEntries([entry])[0] || {
    kind: "date",
    date: localDateKey(new Date()),
  };
  const row = document.createElement("div");
  row.className = "sync-quiet-row sync-date-window-row";
  row.dataset.syncDateRow = "true";
  row.append(createDateKindField(normalized.kind, fieldLabel));
  row.append(
    createDateInputField(fieldLabel, "start", dateEntryStart(normalized)),
  );
  row.append(createDateInputField("To", "end", dateEntryEnd(normalized)));
  row.append(createSyncRowRemoveButton("Remove date", row));
  updateAutoSyncDateRowMode(row, fieldLabel);
  return row;
}

function createDateKindField(value, fieldLabel = "Sync date") {
  const label = document.createElement("label");
  label.className = "field compact-field sync-quiet-kind-field";
  const labelSpan = document.createElement("span");
  labelSpan.textContent = "Type";
  const select = document.createElement("select");
  select.dataset.syncDateField = "kind";
  [
    ["date", "Single date"],
    ["range", "Date range"],
  ].forEach(([optionValue, text]) => {
    const option = document.createElement("option");
    option.value = optionValue;
    option.textContent = text;
    select.append(option);
  });
  select.value = value === "range" ? "range" : "date";
  select.addEventListener("change", () => {
    updateAutoSyncDateRowMode(
      label.closest("[data-sync-date-row]"),
      fieldLabel,
    );
    updateDraftAutoSyncSchedule();
  });
  label.append(labelSpan, select);
  return label;
}

function createDateInputField(labelText, field, value) {
  const label = document.createElement("label");
  label.className = "field compact-field";
  if (field === "end") label.classList.add("sync-quiet-end-field");
  const span = document.createElement("span");
  span.textContent = labelText;
  const input = document.createElement("input");
  input.type = "date";
  input.dataset.syncDateField = field;
  input.value = normalizeDateKey(value) || "";
  input.addEventListener("change", updateDraftAutoSyncSchedule);
  input.addEventListener("input", () =>
    updateDraftAutoSyncSchedule({ syncFields: false }),
  );
  label.append(span, input);
  return label;
}

function updateAutoSyncDateRowMode(row, fieldLabel = "Sync date") {
  if (!row) return;
  const kind =
    row.querySelector("[data-sync-date-field='kind']")?.value === "range"
      ? "range"
      : "date";
  // Reuse the .is-time rule that hides .sync-quiet-end-field for single (non-range) rows.
  row.classList.toggle("is-time", kind !== "range");
  const startSpan = row
    .querySelector("[data-sync-date-field='start']")
    ?.closest("label")
    ?.querySelector("span");
  if (startSpan) startSpan.textContent = kind === "range" ? "From" : fieldLabel;
}

function addAutoSyncDateRow(listEl, options = {}) {
  if (!listEl) return;
  const existing = getAutoSyncDatesFromDom(listEl);
  const lastKey = existing.length ? dateEntryEnd(existing.at(-1)) : null;
  const base = lastKey ? new Date(`${lastKey}T00:00:00`) : new Date();
  if (lastKey) base.setDate(base.getDate() + 1);
  listEl.querySelector(".sync-quiet-empty")?.remove();
  listEl.append(
    createAutoSyncDateRow({ kind: "date", date: localDateKey(base) }, options),
  );
}

function getAutoSyncDatesFromDom(listEl) {
  if (!listEl) return [];
  const rows = [...listEl.querySelectorAll("[data-sync-date-row]")];
  return normalizeAutoSyncDateEntries(
    rows.map((row) => {
      const kind =
        row.querySelector("[data-sync-date-field='kind']")?.value === "range"
          ? "range"
          : "date";
      const start = row.querySelector("[data-sync-date-field='start']")?.value;
      if (kind === "range") {
        const end = row.querySelector("[data-sync-date-field='end']")?.value;
        return { kind: "range", from: start, to: end };
      }
      return { kind: "date", date: start };
    }),
  );
}

// On save, surface clashes between exact "Sync at exact times" and "Do not sync at times" pauses and
// let the operator choose what to keep. Returns a (possibly adjusted) normalized schedule.
function resolveAutoSyncTimeClashes(schedule) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  if (normalized.mode !== "scheduled") return normalized;
  const schedules = normalized.schedules.map((sub, index) =>
    resolveClockSubClashes(sub, index, normalized.schedules.length),
  );
  return normalizeAutoSyncSchedule({ ...normalized, schedules });
}

function resolveClockSubClashes(sub, index, total) {
  const where = total > 1 ? ` (Schedule ${index + 1})` : "";
  let next = resolveClockSubTimeClashes(sub, where);
  next = resolveClockSubDateClashes(next, where);
  return next;
}

// Exact "Sync at exact times" entries that fall on, or inside, a "Do not sync at
// times" pause are contradictory. Let the operator pick which side wins per clash.
function resolveClockSubTimeClashes(sub, where) {
  // Only single "Sync at exact times" entries clash with pauses; a "Time range" sync entry
  // is a deliberate force-allow override, so it is left to win over any overlapping pause.
  const syncSingles = (sub.syncTimes || []).filter(
    (entry) => entry.kind === "time",
  );
  const quietWindows = sub.quietWindows || [];
  if (!syncSingles.length || !quietWindows.length) return sub;
  const removeSyncKeys = new Set();
  const removeQuietTimeKeys = new Set();

  for (const syncTime of syncSingles) {
    const label = formatQuietTimeValue(syncTime.hour, syncTime.minute);
    const syncKey = `${syncTime.hour}:${syncTime.minute}`;

    // Individual sync time vs individual "no sync" time: mutually exclusive, pick one.
    const clashingQuietTime = quietWindows.find(
      (w) =>
        w.kind === "time" &&
        w.hour === syncTime.hour &&
        w.minute === syncTime.minute,
    );
    if (clashingQuietTime) {
      const keepSync = window.confirm(
        `Time clash at ${label}${where}: a "Sync at exact times" entry and a "Do not sync at times" entry are both set for ${label}. ` +
          `Click OK to keep the sync at ${label} (removes the no-sync time), or Cancel to keep the no-sync time (removes the sync time).`,
      );
      if (keepSync) removeQuietTimeKeys.add(syncKey);
      else removeSyncKeys.add(syncKey);
      continue;
    }

    // Sync time inside a "no sync" window: keep it (sync inside the pause) or drop it.
    const containingWindow = quietWindows.find(
      (w) =>
        w.kind !== "time" &&
        isAutoSyncQuietWindowMatch(autoSyncTimeAsDate(syncTime), w),
    );
    if (containingWindow) {
      const windowLabel = `${formatQuietTimeValue(containingWindow.startHour, containingWindow.startMinute)} to ${formatQuietTimeValue(containingWindow.endHour, containingWindow.endMinute)}`;
      const keepSync = window.confirm(
        `Time clash at ${label}${where}: this "Sync at exact times" entry falls inside a "Do not sync at times" window (${windowLabel}). ` +
          `Click OK to keep syncing at ${label} inside the pause, or Cancel to remove that sync time.`,
      );
      if (!keepSync) removeSyncKeys.add(syncKey);
    }
  }

  if (!removeSyncKeys.size && !removeQuietTimeKeys.size) return sub;
  const syncTimes = sub.syncTimes.filter(
    (entry) =>
      !(
        entry.kind === "time" &&
        removeSyncKeys.has(`${entry.hour}:${entry.minute}`)
      ),
  );
  const nextQuietWindows = quietWindows.filter(
    (w) =>
      !(w.kind === "time" && removeQuietTimeKeys.has(`${w.hour}:${w.minute}`)),
  );
  return { ...sub, syncTimes, quietWindows: nextQuietWindows };
}

// Date pickers can contradict each other: an inverted "date range", a day that is
// both an "Only sync on dates" allow date and a "Do not sync on dates" block date,
// or an allow date that sits outside the active range so it can never run. Surface
// each clash and let the operator decide which side wins.
function resolveClockSubDateClashes(sub, where) {
  let dates = normalizeAutoSyncDates(sub);
  let skipDates = normalizeAutoSyncDates(sub, "skipDates");
  let dateFrom = normalizeDateKey(sub.dateFrom);
  let dateTo = normalizeDateKey(sub.dateTo);
  let changed = false;

  // Inverted range: "from" after "to" leaves an empty window, so nothing ever syncs.
  if (dateFrom && dateTo && dateFrom > dateTo) {
    const swap = window.confirm(
      `Date range clash${where}: the start date (${dateFrom}) is after the end date (${dateTo}), so nothing will ever sync. ` +
        `Click OK to swap them, or Cancel to clear the date range.`,
    );
    if (swap) [dateFrom, dateTo] = [dateTo, dateFrom];
    else {
      dateFrom = null;
      dateTo = null;
    }
    changed = true;
  }

  // An allow entry overlapping a block entry: the block always wins, so the "sync on"
  // intent is silently lost for the overlap unless the operator resolves it.
  const removeAllow = new Set();
  const removeBlock = new Set();
  for (const allow of dates) {
    if (removeAllow.has(dateEntryKey(allow))) continue;
    for (const block of skipDates) {
      if (removeBlock.has(dateEntryKey(block))) continue;
      if (!dateEntriesOverlap(allow, block)) continue;
      const keepSync = window.confirm(
        `Date clash${where}: "${formatDateEntry(allow)}" in "Only sync on dates" overlaps "${formatDateEntry(block)}" in "Do not sync on dates". ` +
          `Click OK to keep the sync date(s) (removes the overlapping no-sync entry), or Cancel to keep the no-sync date(s) (removes the overlapping sync entry).`,
      );
      if (keepSync) {
        removeBlock.add(dateEntryKey(block));
      } else {
        removeAllow.add(dateEntryKey(allow));
        break;
      }
    }
  }
  if (removeAllow.size || removeBlock.size) {
    dates = dates.filter((entry) => !removeAllow.has(dateEntryKey(entry)));
    skipDates = skipDates.filter(
      (entry) => !removeBlock.has(dateEntryKey(entry)),
    );
    changed = true;
  }

  // Allow entries that fall entirely outside the active range can never run while it stands.
  if ((dateFrom || dateTo) && dates.length) {
    const outOfRange = dates.filter(
      (entry) =>
        (dateFrom && dateEntryEnd(entry) < dateFrom) ||
        (dateTo && dateEntryStart(entry) > dateTo),
    );
    if (outOfRange.length) {
      const rangeLabel = `${dateFrom || "…"} to ${dateTo || "…"}`;
      const drop = window.confirm(
        `Date clash${where}: ${formatDateEntries(outOfRange)} in "Only sync on dates" fall outside the active date range (${rangeLabel}), so they will never sync. ` +
          `Click OK to remove them, or Cancel to widen the range to include them.`,
      );
      if (drop) {
        const outSet = new Set(outOfRange.map(dateEntryKey));
        dates = dates.filter((entry) => !outSet.has(dateEntryKey(entry)));
      } else {
        for (const entry of outOfRange) {
          if (dateFrom && dateEntryStart(entry) < dateFrom)
            dateFrom = dateEntryStart(entry);
          if (dateTo && dateEntryEnd(entry) > dateTo)
            dateTo = dateEntryEnd(entry);
        }
      }
      changed = true;
    }
  }

  if (!changed) return sub;
  return {
    ...sub,
    dates,
    skipDates,
    dateFrom: dateFrom || null,
    dateTo: dateTo || null,
  };
}

function autoSyncTimeAsDate(time) {
  const date = new Date();
  date.setHours(
    clampInteger(time.hour, 0, 23, 0),
    clampInteger(time.minute, 0, 59, 0),
    0,
    0,
  );
  return date;
}

function sameAutoSyncQuietWindows(left = [], right = []) {
  const leftWindows = normalizeAutoSyncQuietWindows({ quietWindows: left });
  const rightWindows = normalizeAutoSyncQuietWindows({ quietWindows: right });
  return (
    leftWindows.length === rightWindows.length &&
    leftWindows.every((window, index) =>
      sameAutoSyncQuietWindow(window, rightWindows[index]),
    )
  );
}

function sameAutoSyncQuietWindow(left, right) {
  if (!left || !right || left.kind !== right.kind) return false;
  if (left.kind === "time")
    return left.hour === right.hour && left.minute === right.minute;
  return (
    left.startHour === right.startHour &&
    left.startMinute === right.startMinute &&
    left.endHour === right.endHour &&
    left.endMinute === right.endMinute
  );
}

function sameAutoSyncSyncTimes(left = [], right = []) {
  const l = normalizeAutoSyncSyncTimes({ syncTimes: left });
  const r = normalizeAutoSyncSyncTimes({ syncTimes: right });
  return (
    l.length === r.length &&
    l.every((entry, index) => sameAutoSyncQuietWindow(entry, r[index]))
  );
}

function dateEntryKey(entry) {
  return entry.kind === "range"
    ? `range:${entry.from}:${entry.to}`
    : `date:${entry.date}`;
}

function sameDateEntries(left = [], right = []) {
  return (
    left.length === right.length &&
    left.every(
      (entry, index) => dateEntryKey(entry) === dateEntryKey(right[index]),
    )
  );
}

function sameClockSub(left, right) {
  if (!left || !right) return false;
  if (!sameAutoSyncQuietWindows(left.quietWindows, right.quietWindows))
    return false;
  if (!sameAutoSyncSyncTimes(left.syncTimes, right.syncTimes)) return false;
  if (
    !sameDateEntries(
      normalizeAutoSyncDates(left),
      normalizeAutoSyncDates(right),
    )
  )
    return false;
  if (
    !sameDateEntries(
      normalizeAutoSyncDates(left, "skipDates"),
      normalizeAutoSyncDates(right, "skipDates"),
    )
  )
    return false;
  const leftDays = normalizeDaysOfWeek(left.daysOfWeek);
  const rightDays = normalizeDaysOfWeek(right.daysOfWeek);
  if (
    leftDays.length !== rightDays.length ||
    !leftDays.every((d, i) => d === rightDays[i])
  )
    return false;
  const leftContacts = normalizeScheduleContacts(
    left.contacts?.length ? left.contacts : left.contact,
  );
  const rightContacts = normalizeScheduleContacts(
    right.contacts?.length ? right.contacts : right.contact,
  );
  if (
    leftContacts.length !== rightContacts.length ||
    !leftContacts.every((contact, index) => contact === rightContacts[index])
  )
    return false;
  if (
    normalizeSchedulePlatform(left.platform) !==
    normalizeSchedulePlatform(right.platform)
  )
    return false;
  if (
    normalizeSchedulePriority(left.priority) !==
    normalizeSchedulePriority(right.priority)
  )
    return false;
  if (
    normalizeReplyModeValue(left.replyMode) !==
    normalizeReplyModeValue(right.replyMode)
  )
    return false;
  if (
    normalizeClockBatchSizeValue(left.batchSize) !==
    normalizeClockBatchSizeValue(right.batchSize)
  )
    return false;
  if (
    horizonKey(left.messageHorizon) !== horizonKey(right.messageHorizon)
  )
    return false;
  if (normalizeDateKey(left.dateFrom) !== normalizeDateKey(right.dateFrom))
    return false;
  if (normalizeDateKey(left.dateTo) !== normalizeDateKey(right.dateTo))
    return false;
  if (
    normalizeCountryCodeValue(left.holidayCountry) !==
    normalizeCountryCodeValue(right.holidayCountry)
  )
    return false;
  if (
    normalizeHolidayMode(left.holidayMode) !==
    normalizeHolidayMode(right.holidayMode)
  )
    return false;
  const leftHolidays = normalizeHolidaySelection(left.holidaySelection)
    .slice()
    .sort();
  const rightHolidays = normalizeHolidaySelection(right.holidaySelection)
    .slice()
    .sort();
  if (
    leftHolidays.length !== rightHolidays.length ||
    !leftHolidays.every((name, index) => name === rightHolidays[index])
  )
    return false;
  const leftStartTime = normalizeAutoSyncStartTime(left);
  const rightStartTime = normalizeAutoSyncStartTime(right);
  return (
    isClockSubIntervalEnabled(left) === isClockSubIntervalEnabled(right) &&
    left.every === right.every &&
    left.unit === right.unit &&
    left.startMode === right.startMode &&
    leftStartTime.hour === rightStartTime.hour &&
    leftStartTime.minute === rightStartTime.minute &&
    left.window === right.window &&
    left.startHour === right.startHour &&
    left.endHour === right.endHour
  );
}

function formatClockStartTime(time) {
  const normalized = normalizeAutoSyncStartTime({ startTime: time });
  return formatQuietTimeValue(normalized.hour, normalized.minute);
}

function quietWindowStartValue(window) {
  if (window.kind === "time")
    return formatQuietTimeValue(window.hour, window.minute);
  return formatQuietTimeValue(window.startHour, window.startMinute);
}

function quietWindowEndValue(window) {
  if (window.kind === "time")
    return formatQuietTimeValue((window.hour + 1) % 24, window.minute);
  return formatQuietTimeValue(window.endHour, window.endMinute);
}

function beginQuietTimeEdit(input) {
  if (!input || input.dataset.timeEditing === "true") {
    setQuietTimeCaret(input);
    return;
  }
  const previousValue = formatQuietTimeValueFromInput(
    input.value,
    parseQuietTimeValue(input.defaultValue),
  );
  input.dataset.timeEditing = "true";
  input.dataset.previousTime = previousValue;
  input.dataset.timeDigits = "";
  input.value = "__:__";
  setQuietTimeCaret(input);
}

function restartQuietTimeEdit(input) {
  if (!input) return;
  if (input.dataset.timeEditing !== "true") {
    beginQuietTimeEdit(input);
    return;
  }
  input.dataset.timeDigits = "";
  input.value = "__:__";
  setQuietTimeCaret(input);
  updateDraftAutoSyncSchedule({ syncFields: false });
}

function handleQuietTimeKeydown(event, input) {
  if (!input) return;
  if (event.key === "Tab") {
    finishQuietTimeEdit(input);
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    finishQuietTimeEdit(input);
    input.blur();
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    restoreQuietTimeEdit(input);
    input.blur();
    return;
  }
  if (event.key === "Backspace" || event.key === "Delete") {
    event.preventDefault();
    ensureQuietTimeEditing(input);
    input.dataset.timeDigits = normalizeQuietTimeDigits(
      (input.dataset.timeDigits || "").slice(0, -1),
    );
    renderQuietTimeEdit(input);
    return;
  }
  if (/^\d$/.test(event.key)) {
    event.preventDefault();
    ensureQuietTimeEditing(input);
    input.dataset.timeDigits = normalizeQuietTimeDigits(
      `${input.dataset.timeDigits || ""}${event.key}`,
    );
    renderQuietTimeEdit(input);
    return;
  }
  if (
    ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(
      event.key,
    )
  ) {
    event.preventDefault();
    setQuietTimeCaret(input);
  }
}

function handleQuietTimeInput(input) {
  if (!input || input.dataset.timeEditing !== "true") return;
  input.dataset.timeDigits = normalizeQuietTimeDigits(input.value);
  renderQuietTimeEdit(input);
}

function handleQuietTimePaste(event, input) {
  if (!input) return;
  const pasted = event.clipboardData?.getData("text") || "";
  if (!pasted) return;
  event.preventDefault();
  ensureQuietTimeEditing(input);
  input.dataset.timeDigits = normalizeQuietTimeDigits(
    `${input.dataset.timeDigits || ""}${pasted}`,
  );
  renderQuietTimeEdit(input);
}

function ensureQuietTimeEditing(input) {
  if (input?.dataset.timeEditing === "true") return;
  beginQuietTimeEdit(input);
}

function renderQuietTimeEdit(input) {
  input.value = formatQuietTimeMask(input.dataset.timeDigits || "");
  setQuietTimeCaret(input);
  updateDraftAutoSyncSchedule({ syncFields: false });
}

function finishQuietTimeEdit(input) {
  if (!input || input.dataset.timeEditing !== "true") return;
  const digits = input.dataset.timeDigits || "";
  if (!digits) {
    restoreQuietTimeEdit(input);
    return;
  }
  const fallback = parseQuietTimeValue(
    input.dataset.previousTime || input.defaultValue,
  );
  const time = parseQuietTimeDigits(digits, fallback);
  const value = formatQuietTimeValue(time.hour, time.minute);
  input.value = value;
  input.defaultValue = value;
  input.dataset.previousTime = value;
  clearQuietTimeEditState(input);
  updateDraftAutoSyncSchedule({ syncFields: false });
}

function finishQuietTimeEditOnOutsideClick(event) {
  const activeInput = document.querySelector("[data-time-editing='true']");
  if (!activeInput) return;
  const activeLabel = activeInput.closest("label");
  if (activeInput === event.target || activeLabel?.contains(event.target))
    return;
  finishQuietTimeEdit(activeInput);
}

function restoreQuietTimeEdit(input) {
  if (!input) return;
  const value = input.dataset.previousTime || input.defaultValue || "12:00";
  input.value = value;
  input.defaultValue = value;
  clearQuietTimeEditState(input);
  updateDraftAutoSyncSchedule({ syncFields: false });
}

function clearQuietTimeEditState(input) {
  delete input.dataset.timeEditing;
  delete input.dataset.timeDigits;
}

function setQuietTimeCaret(input) {
  if (!input || typeof input.setSelectionRange !== "function") return;
  window.requestAnimationFrame(() => {
    const digits = input.dataset.timeDigits || "";
    const position = quietTimeCaretPosition(digits);
    input.setSelectionRange(position, position);
  });
}

function quietTimeCaretPosition(digits = "") {
  const normalized = normalizeQuietTimeDigits(digits);
  if (!normalized) return 0;
  const firstTwo = Number(normalized.slice(0, 2));
  if (normalized.length <= 1) return 2;
  if (normalized.length === 2 && firstTwo <= 23) return 3;
  if (firstTwo > 23) return Math.min(5, normalized.length + 2);
  return Math.min(5, normalized.length + 1);
}

function getQuietTimeInputValue(input, fallback = { hour: 12, minute: 0 }) {
  if (!input) return fallback;
  const previous = parseQuietTimeValue(
    input.dataset.previousTime || input.defaultValue,
    fallback,
  );
  if (input.dataset.timeEditing === "true") {
    const digits = input.dataset.timeDigits || "";
    return digits ? parseQuietTimeDigits(digits, previous) : previous;
  }
  return parseQuietTimeValue(input.value, previous);
}

function normalizeQuietTimeDigits(value) {
  const digits = String(value || "")
    .replace(/\D/g, "")
    .slice(0, 4);
  if (digits.length > 3 && Number(digits.slice(0, 2)) > 23)
    return digits.slice(0, 3);
  return digits;
}

function parseQuietTimeDigits(value, fallback = { hour: 12, minute: 0 }) {
  const digits = normalizeQuietTimeDigits(value);
  if (!digits) return fallback;
  if (digits.length === 1) {
    return { hour: clampInteger(digits, 0, 23, fallback.hour), minute: 0 };
  }
  const firstTwo = Number(digits.slice(0, 2));
  if (digits.length === 2) {
    if (firstTwo <= 23) return { hour: firstTwo, minute: 0 };
    return {
      hour: clampInteger(digits[0], 0, 23, fallback.hour),
      minute: clampInteger(`${digits[1]}0`, 0, 59, 0),
    };
  }
  if (firstTwo <= 23) {
    return {
      hour: firstTwo,
      minute: clampInteger(digits.slice(2).padEnd(2, "0"), 0, 59, 0),
    };
  }
  return {
    hour: clampInteger(digits[0], 0, 23, fallback.hour),
    minute: clampInteger(digits.slice(1, 3).padEnd(2, "0"), 0, 59, 0),
  };
}

function formatQuietTimeMask(value) {
  const digits = normalizeQuietTimeDigits(value);
  if (!digits) return "__:__";
  if (digits.length === 1) return `0${digits}:__`;
  const firstTwo = Number(digits.slice(0, 2));
  if (digits.length === 2) {
    if (firstTwo <= 23) return `${digits.padStart(2, "0")}:__`;
    return `0${digits[0]}:${digits[1]}_`;
  }
  if (firstTwo <= 23) {
    return `${digits.slice(0, 2)}:${digits.slice(2).padEnd(2, "_")}`;
  }
  return `0${digits[0]}:${digits.slice(1, 3).padEnd(2, "_")}`;
}

function parseQuietTimeValue(value, fallback = { hour: 12, minute: 0 }) {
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

function formatQuietTimeValue(hour, minute = 0) {
  return `${String(clampInteger(hour, 0, 23, 0)).padStart(2, "0")}:${String(clampInteger(minute, 0, 59, 0)).padStart(2, "0")}`;
}

function formatQuietTimeValueFromInput(
  value,
  fallback = { hour: 12, minute: 0 },
) {
  const time = parseQuietTimeValue(value, fallback);
  return formatQuietTimeValue(time.hour, time.minute);
}

// The saved schedule for whichever target the editor is currently bound to.
function activeSavedSchedule() {
  return currentScheduleTarget === "send"
    ? sendScheduleSaved
    : emailAutoSyncSchedule;
}

function updateDraftAutoSyncMode(mode) {
  const nextMode =
    mode === "hourly" || mode === "scheduled" ? "scheduled" : "interval";
  const current = scheduleFromAutoSyncFields(nextMode);
  draftAutoSyncSchedule = normalizeAutoSyncSchedule(
    current,
    getAutoSyncIntervalMs(),
  );
  autoSyncScheduleDirty = !sameAutoSyncSchedule(
    draftAutoSyncSchedule,
    activeSavedSchedule(),
  );
  syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
  renderAutoSyncControls();
}

function updateDraftAutoSyncSchedule({ syncFields = true } = {}) {
  draftAutoSyncSchedule = normalizeAutoSyncSchedule(
    scheduleFromAutoSyncFields(draftAutoSyncSchedule.mode),
    getAutoSyncIntervalMs(),
  );
  autoSyncScheduleDirty = !sameAutoSyncSchedule(
    draftAutoSyncSchedule,
    activeSavedSchedule(),
  );
  if (syncFields) syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
  renderAutoSyncControls();
}

// Switch the shared schedule editor between the inbox-sync and reply-send targets,
// preserving in-progress edits for each.
function setScheduleTarget(target) {
  const next = target === "send" ? "send" : "sync";
  if (next === currentScheduleTarget) return;
  scheduleDraftStash[currentScheduleTarget] =
    cloneAutoSyncSchedule(draftAutoSyncSchedule);
  currentScheduleTarget = next;
  const restored =
    scheduleDraftStash[next] || cloneAutoSyncSchedule(activeSavedSchedule());
  draftAutoSyncSchedule = cloneAutoSyncSchedule(restored);
  autoSyncScheduleDirty = !sameAutoSyncSchedule(
    draftAutoSyncSchedule,
    activeSavedSchedule(),
  );
  syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
  renderAutoSyncControls();
}

// Seed the editor's current target from the other target's saved schedule.
function seedDraftFromSchedule(sourceSchedule, message) {
  draftAutoSyncSchedule = cloneAutoSyncSchedule(sourceSchedule);
  autoSyncScheduleDirty = !sameAutoSyncSchedule(
    draftAutoSyncSchedule,
    activeSavedSchedule(),
  );
  syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
  renderAutoSyncControls();
  showToast(message);
}

function copyScheduleFromSync() {
  seedDraftFromSchedule(
    emailAutoSyncSchedule,
    "Copied the inbox-sync schedule into this draft.",
  );
}

function copyScheduleFromSend() {
  seedDraftFromSchedule(
    sendScheduleSaved,
    "Copied the reply-send schedule into this draft.",
  );
}

// The copy button is contextual: on the send target it copies from inbox sync, and on the
// sync target it copies from reply sending.
function copyOtherScheduleIntoDraft() {
  if (currentScheduleTarget === "send") copyScheduleFromSync();
  else copyScheduleFromSend();
}

function scheduleFromAutoSyncFields(mode = draftAutoSyncSchedule.mode) {
  if (mode === "scheduled" || mode === "hourly") {
    return { mode: "scheduled", schedules: getClockSchedulesFromDom() };
  }
  return {
    mode: "interval",
    every: elements.autoSyncEvery?.value,
    unit: elements.autoSyncUnit?.value,
    messageHorizon: readIntervalMessageHorizonFromControls(),
    // Preserve the Clock cards (kept rendered while hidden) so their configuration,
    // including the public holiday country, survives a save in "Every" mode.
    schedules: getClockSchedulesFromDom(),
  };
}

function sameAutoSyncSchedule(left, right) {
  const a = normalizeAutoSyncSchedule(left);
  const b = normalizeAutoSyncSchedule(right);
  if (a.mode !== b.mode) return false;
  if (a.mode === "scheduled") {
    if (a.schedules.length !== b.schedules.length) return false;
    return a.schedules.every((sub, index) =>
      sameClockSub(sub, b.schedules[index]),
    );
  }
  return (
    a.every === b.every &&
    a.unit === b.unit &&
    horizonKey(a.messageHorizon) === horizonKey(b.messageHorizon)
  );
}

function formatAutoSyncSchedule(schedule) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  if (normalized.mode === "scheduled") {
    const parts = normalized.schedules.map((sub) => formatClockSub(sub));
    if (parts.length === 1) return parts[0];
    return `${parts.length} schedules: ${parts.map((part, index) => `(${index + 1}) ${part}`).join("; ")}`;
  }
  const intervalMs = emailSyncScheduleToMs(normalized);
  const horizonText = formatHorizonSummary(normalized.messageHorizon);
  return intervalMs === 0
    ? `Checks continuously${horizonText}`
    : `Checks every ${formatInterval(intervalMs)}${horizonText}`;
}

function formatClockSub(sub) {
  const intervalMs = clockSubIntervalMs(sub);
  const startText =
    sub.startMode === "next_hour"
      ? "starting at the next top of hour"
      : sub.startMode === "custom_time"
        ? `starting at ${formatClockStartTime(sub.startTime)}`
        : "starting immediately";
  const windowText =
    sub.window === "all_day"
      ? "all day"
      : `${sub.window === "office" ? "during office hours" : "from"} ${formatHour(sub.startHour)} to ${formatHour(sub.endHour)}`;
  const quietText = sub.quietWindows?.length
    ? `, paused ${formatQuietWindows(sub.quietWindows)}`
    : "";
  const exactText = sub.syncTimes?.length
    ? `${intervalMs === null ? ", at " : ", also at "}${formatSyncTimes(sub.syncTimes)}`
    : "";
  const days = normalizeDaysOfWeek(sub.daysOfWeek);
  const daysText = days.length ? `, ${formatDaysOfWeek(days)}` : "";
  const from = normalizeDateKey(sub.dateFrom);
  const to = normalizeDateKey(sub.dateTo);
  const rangeText =
    from && to
      ? `, between ${from} and ${to}`
      : from
        ? `, from ${from}`
        : to
          ? `, until ${to}`
          : "";
  const dates = normalizeAutoSyncDates(sub);
  const dateText = dates.length ? `, on ${formatSyncDates(dates)}` : "";
  const skipDates = normalizeAutoSyncDates(sub, "skipDates");
  const skipDateText = skipDates.length
    ? `, except ${formatSyncDates(skipDates)}`
    : "";
  const holidayModeValue = normalizeHolidayMode(sub.holidayMode);
  const holidaySelection = selectedHolidayNames(sub.holidaySelection);
  const holidayScope = hasExplicitNoHolidaySelection(sub.holidaySelection)
    ? "no public holidays"
    : holidaySelection.length
      ? holidaySelection.length <= 2
        ? holidaySelection.join(" and ")
        : `${holidaySelection.slice(0, 2).join(", ")} and ${holidaySelection.length - 2} more`
      : "public holidays";
  const holidayCountryText = normalizeCountryCodeValue(sub.holidayCountry)
    ? ` in ${normalizeCountryCodeValue(sub.holidayCountry)}`
    : "";
  const holidayText =
    holidayModeValue === "skip"
      ? `, skipping ${holidayScope}${holidayCountryText}`
      : holidayModeValue === "only"
        ? `, only on ${holidayScope}${holidayCountryText}`
        : "";
  const intervalText =
    intervalMs === null
      ? "no recurring interval"
      : intervalMs === 0
        ? "continuously"
        : `every ${formatInterval(intervalMs)}`;
  const platform = normalizeSchedulePlatform(sub.platform);
  const platformText = platform
    ? `, on ${schedulePlatformLabel(platform)}`
    : "";
  const contacts = normalizeScheduleContacts(
    sub.contacts?.length ? sub.contacts : sub.contact,
  );
  const contactText = contacts.length
    ? `, for ${contacts.length <= 2 ? contacts.join(" and ") : `${contacts.slice(0, 2).join(", ")} and ${contacts.length - 2} more`}`
    : "";
  const priorityText =
    normalizeSchedulePriority(sub.priority) === "override"
      ? ", overrides defaults"
      : "";
  const replyMode = normalizeReplyModeValue(sub.replyMode);
  const replyModeText =
    replyMode === "off"
      ? ", reply mode Manual"
      : replyMode === "guarded"
        ? ", reply mode Guarded"
        : replyMode === "always"
          ? ", reply mode Always"
          : "";
  const batchSize = normalizeClockBatchSizeValue(sub.batchSize);
  const batchText =
    batchSize === null
      ? ""
      : batchSize === 0
        ? ", sync no new requests"
        : `, up to ${batchSize} new request${batchSize === 1 ? "" : "s"} per sync`;
  const horizonText = formatHorizonSummary(sub.messageHorizon);
  return `${intervalText}, ${startText}, ${windowText}${quietText}${exactText}${daysText}${rangeText}${dateText}${skipDateText}${holidayText}${platformText}${contactText}${priorityText}${replyModeText}${batchText}${horizonText}`;
}

function formatDaysOfWeek(days = []) {
  const sorted = normalizeDaysOfWeek(days);
  if (!sorted.length) return "every day";
  const same = (a, b) =>
    a.length === b.length && a.every((value, index) => value === b[index]);
  if (same(sorted, [1, 2, 3, 4, 5])) return "weekdays";
  if (same(sorted, [0, 6])) return "weekends";
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return [1, 2, 3, 4, 5, 6, 0]
    .filter((day) => sorted.includes(day))
    .map((day) => names[day])
    .join("/");
}

function formatSyncDates(dates = []) {
  return formatDateEntries(normalizeAutoSyncDateEntries(dates));
}

function buildAutoSyncPreview(schedule) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  if (
    normalized.mode === "interval" &&
    emailSyncScheduleToMs(normalized) === 0
  ) {
    const prefix = autoSyncScheduleDirty ? "Unsaved. " : "";
    return `${prefix}Continuous mode syncs again as soon as the previous connector check finishes.`;
  }
  const upcoming = nextAutoSyncTimes(normalized);
  if (!upcoming.length) {
    const prefix = autoSyncScheduleDirty ? "Unsaved. " : "";
    return `${prefix}${formatAutoSyncSchedule(normalized)}. No upcoming checks. Turn the recurring interval on or add exact sync times.`;
  }
  if (autoSyncScheduleDirty) {
    return `Unsaved. ${formatAutoSyncSchedule(normalized)}. Next: ${upcoming.map((time) => formatScheduleTime(time, normalized)).join(", ")}.`;
  }
  return `Next: ${upcoming.map((time) => formatScheduleTime(time, normalized)).join(", ")}.`;
}

function nextAutoSyncTimes(schedule, count = 4, from = new Date()) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  if (normalized.mode === "interval") {
    const interval = emailSyncScheduleToMs(normalized);
    if (interval === 0)
      return Array.from({ length: count }, () => new Date(from));
    return Array.from(
      { length: count },
      (_, index) => new Date(from.getTime() + interval * (index + 1)),
    );
  }
  if (normalized.mode === "scheduled") {
    return nextScheduledSyncTimes(normalized, count, from);
  }

  const times = [];
  let cursor = new Date(from);
  while (times.length < count) {
    const next = getNextHourlySyncAt(normalized, cursor);
    times.push(next);
    cursor = new Date(next.getTime() + 60_000);
  }
  return times;
}

function getNextAutoSyncAt(schedule, from = new Date()) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  if (normalized.mode === "interval") {
    return new Date(from.getTime() + emailSyncScheduleToMs(normalized));
  }
  if (normalized.mode === "scheduled") {
    return nextScheduledSyncTimes(normalized, 1, from)[0] || null;
  }
  return getNextHourlySyncAt(normalized, from);
}

function getNextAutoSyncDelayMs(schedule, from = new Date()) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  const next = getNextAutoSyncAt(normalized, from);
  if (!next) return MAX_AUTO_SYNC_INTERVAL_MS;
  if (normalized.mode === "interval" && emailSyncScheduleToMs(normalized) === 0)
    return 0;
  if (
    normalized.mode === "scheduled" &&
    normalized.schedules.some((sub) => clockSubIntervalMs(sub) === 0) &&
    next.getTime() <= from.getTime() + 1000
  ) {
    return 0;
  }
  return Math.max(
    1000,
    Math.min(MAX_AUTO_SYNC_INTERVAL_MS, next.getTime() - from.getTime()),
  );
}

function getNextHourlySyncAt(schedule, from = new Date()) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  for (let offset = 0; offset < 48; offset += 1) {
    const candidate = new Date(from);
    candidate.setHours(from.getHours() + offset, normalized.minute, 0, 0);
    if (candidate <= from) continue;
    if (
      isAutoSyncHourIncluded(
        candidate.getHours(),
        normalized.startHour,
        normalized.endHour,
      ) &&
      !isAutoSyncQuietTime(candidate, normalized)
    ) {
      return candidate;
    }
  }
  const fallback = new Date(from);
  fallback.setHours(from.getHours() + 1, normalized.minute, 0, 0);
  return fallback;
}

function nextScheduledSyncTimes(schedule, count = 4, from = new Date()) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  const collected = [];
  for (const sub of normalized.schedules) {
    for (const candidate of nextClockSubTimes(sub, count, from))
      collected.push(candidate);
  }
  const result = [];
  for (const candidate of collected.sort((a, b) => a.getTime() - b.getTime())) {
    if (candidate.getTime() < from.getTime() - 1500) continue;
    if (
      result.some(
        (existing) => Math.abs(existing.getTime() - candidate.getTime()) < 1000,
      )
    )
      continue;
    result.push(candidate);
    if (result.length >= count) break;
  }
  if (result.length) return result;
  const fallbackInterval = normalized.schedules
    .map((sub) => clockSubIntervalMs(sub))
    .find((interval) => interval !== null && interval > 0);
  return fallbackInterval === undefined
    ? []
    : [new Date(from.getTime() + fallbackInterval)];
}

// Upcoming sync times for one Clock sub-schedule (interval candidates within its window/pauses/dates,
// merged with its exact "sync at" times, which always fire regardless of window or pauses).
function nextClockSubTimes(sub, count, from = new Date()) {
  const interval = clockSubIntervalMs(sub);
  if (interval === null)
    return nextExplicitSubOccurrences(sub, count + 1, from);
  if (interval === 0) {
    const continuous = nextContinuousClockSubTime(sub, from);
    const collected = continuous ? [continuous] : [];
    for (const occurrence of nextExplicitSubOccurrences(sub, count + 1, from))
      collected.push(occurrence);
    return collected;
  }
  const anchor = clockSubAnchor(sub, from);
  const collected = [];
  let steps = Math.max(
    0,
    Math.floor((from.getTime() - anchor.getTime()) / interval),
  );
  const need = count + (sub.syncTimes?.length || 0) + 2;
  while (collected.length < need && steps < 10000) {
    const candidate = new Date(anchor.getTime() + steps * interval);
    if (candidate < from) {
      if (
        !sub.startAt &&
        sub.startMode === "immediate" &&
        candidate.getTime() === anchor.getTime() &&
        isClockSubDateAllowed(from, sub)
      ) {
        collected.push(new Date(from));
      }
      steps += 1;
      continue;
    }
    if (isClockSubWindowAllowed(candidate, sub)) collected.push(candidate);
    steps += 1;
  }
  for (const occurrence of nextExplicitSubOccurrences(sub, count + 1, from))
    collected.push(occurrence);
  return collected;
}

function nextContinuousClockSubTime(sub, from = new Date()) {
  const anchor = clockSubAnchor(sub, from);
  let cursor = new Date(Math.max(from.getTime(), anchor.getTime()));
  if (isClockSubWindowAllowed(cursor, sub)) return cursor;
  cursor.setSeconds(0, 0);
  if (cursor <= from || cursor < anchor) {
    cursor = new Date(Math.max(cursor.getTime() + 60_000, anchor.getTime()));
  }
  for (let offset = 0; offset < 8 * 24 * 60; offset += 1) {
    if (isClockSubWindowAllowed(cursor, sub)) return cursor;
    cursor.setMinutes(cursor.getMinutes() + 1);
  }
  return null;
}

function nextExplicitSubOccurrences(sub, count, from = new Date()) {
  // Single "Sync at exact times" entries fire once per day at their clock time; range
  // entries instead force-allow the interval inside their window (see isClockSubWindowAllowed).
  const times = normalizeAutoSyncSyncTimes(sub).filter(
    (entry) => entry.kind === "time",
  );
  if (!times.length) return [];
  const out = [];
  for (let day = 0; day <= count + 1; day += 1) {
    for (const time of times) {
      const candidate = new Date(from);
      candidate.setDate(from.getDate() + day);
      candidate.setHours(time.hour, time.minute, 0, 0);
      if (
        candidate.getTime() > from.getTime() &&
        isClockSubDateAllowed(candidate, sub)
      )
        out.push(candidate);
    }
  }
  return out;
}

// "Sync at exact times" range entries override pauses and the active-hours window:
// any moment inside such a window is a permitted sync time (date rules still apply).
function isAutoSyncForcedSyncTime(date, sub) {
  return normalizeAutoSyncSyncTimes(sub).some(
    (entry) =>
      entry.kind === "window" && isAutoSyncQuietWindowMatch(date, entry),
  );
}

function clockSubIntervalMs(sub) {
  if (!isClockSubIntervalEnabled(sub)) return null;
  return normalizeAutoSyncIntervalMs(
    Number(sub.every) * AUTO_SYNC_UNITS[sub.unit || "minutes"],
  );
}

function clockSubAnchor(sub, from = new Date()) {
  if (sub.startAt) {
    const saved = new Date(sub.startAt);
    if (!Number.isNaN(saved.getTime())) return saved;
  }
  if (sub.startMode === "next_hour") return nextTopOfHour(from);
  if (sub.startMode === "custom_time") return nextCustomClockStartAt(sub, from);
  return from;
}

function nextCustomClockStartAt(sub, from = new Date()) {
  const time = normalizeAutoSyncStartTime(sub);
  const next = new Date(from);
  next.setHours(time.hour, time.minute, 0, 0);
  if (next <= from) next.setDate(next.getDate() + 1);
  return next;
}

function isClockSubDateAllowed(date, sub) {
  const key = localDateKey(date);
  const dates = normalizeAutoSyncDates(sub);
  if (dates.length && !dateEntriesMatchKey(dates, key)) return false;
  const skipDates = normalizeAutoSyncDates(sub, "skipDates");
  if (dateEntriesMatchKey(skipDates, key)) return false;
  const from = normalizeDateKey(sub.dateFrom);
  const to = normalizeDateKey(sub.dateTo);
  if (from && key < from) return false;
  if (to && key > to) return false;
  const days = normalizeDaysOfWeek(sub.daysOfWeek);
  if (days.length && !days.includes(date.getDay())) return false;
  const mode = normalizeHolidayMode(sub.holidayMode);
  const holidayCountryCode = normalizeCountryCodeValue(sub.holidayCountry);
  const holidayData = getHolidayData(holidayCountryCode);
  if (mode !== "ignore" && holidayData.keySet.size) {
    const selection = selectedHolidayNames(sub.holidaySelection);
    const name = holidayData.names[key];
    // Empty selections keep backward compatibility as "all holidays"; the
    // explicit sentinel represents an operator deliberately deselecting all.
    const applies =
      holidayData.keySet.has(key) &&
      !hasExplicitNoHolidaySelection(sub.holidaySelection) &&
      (!selection.length || selection.includes(name));
    if (mode === "skip" && applies) return false;
    if (mode === "only" && !applies) return false;
  }
  return true;
}

function isClockSubWindowAllowed(date, sub) {
  if (!isClockSubDateAllowed(date, sub)) return false;
  if (isAutoSyncForcedSyncTime(date, sub)) return true;
  if (isAutoSyncQuietTime(date, sub)) return false;
  if (sub.window === "all_day") return true;
  return isAutoSyncHourIncluded(date.getHours(), sub.startHour, sub.endHour);
}

function nextTopOfHour(from = new Date()) {
  const next = new Date(from);
  next.setMinutes(0, 0, 0);
  if (next <= from) next.setHours(next.getHours() + 1);
  return next;
}

function getMostRecentHourlySyncAt(schedule, from = new Date()) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  for (let offset = 0; offset < 48; offset += 1) {
    const candidate = new Date(from);
    candidate.setHours(from.getHours() - offset, normalized.minute, 0, 0);
    if (candidate > from) continue;
    if (
      isAutoSyncHourIncluded(
        candidate.getHours(),
        normalized.startHour,
        normalized.endHour,
      ) &&
      !isAutoSyncQuietTime(candidate, normalized)
    ) {
      return candidate;
    }
  }
  return null;
}

function shouldRunQuickSyncForSchedule(now = new Date()) {
  const normalized = normalizeAutoSyncSchedule(emailAutoSyncSchedule);
  if (normalized.mode === "interval") return true;
  if (normalized.mode === "scheduled") {
    const dueAt = getMostRecentScheduledSyncAt(normalized, now);
    if (!dueAt) return false;
    const lastCheckAt = lastAutoSyncAt?.getTime?.() || 0;
    const graceMs = 5 * 60 * 1000;
    return (
      dueAt.getTime() > lastCheckAt &&
      now.getTime() - dueAt.getTime() <= graceMs
    );
  }
  const dueAt = getMostRecentHourlySyncAt(normalized, now);
  if (!dueAt) return false;
  const lastCheckAt = lastAutoSyncAt?.getTime?.() || 0;
  const graceMs = 5 * 60 * 1000;
  return (
    dueAt.getTime() > lastCheckAt && now.getTime() - dueAt.getTime() <= graceMs
  );
}

function getMostRecentScheduledSyncAt(schedule, from = new Date()) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  let best = null;
  for (const sub of normalized.schedules) {
    best = laterDate(best, mostRecentClockSubSyncAt(sub, from));
  }
  return best;
}

function mostRecentClockSubSyncAt(sub, from = new Date()) {
  return laterDate(
    mostRecentIntervalSubSyncAt(sub, from),
    mostRecentExplicitSubSyncAt(sub, from),
  );
}

function mostRecentIntervalSubSyncAt(sub, from = new Date()) {
  const interval = clockSubIntervalMs(sub);
  if (interval === null) return null;
  const anchor = clockSubAnchor(sub, from);
  if (from < anchor) return null;
  if (interval === 0)
    return isClockSubWindowAllowed(from, sub) ? new Date(from) : null;
  const steps = Math.floor((from.getTime() - anchor.getTime()) / interval);
  const maxLookback = Math.min(
    steps,
    Math.ceil((48 * 60 * 60 * 1000) / interval) + 2,
  );
  for (let offset = 0; offset <= maxLookback; offset += 1) {
    const candidate = new Date(anchor.getTime() + (steps - offset) * interval);
    if (candidate <= from && isClockSubWindowAllowed(candidate, sub))
      return candidate;
  }
  return null;
}

function mostRecentExplicitSubSyncAt(sub, from = new Date()) {
  const times = normalizeAutoSyncSyncTimes(sub).filter(
    (entry) => entry.kind === "time",
  );
  let best = null;
  for (const time of times) {
    for (let day = 0; day <= 1; day += 1) {
      const candidate = new Date(from);
      candidate.setDate(from.getDate() - day);
      candidate.setHours(time.hour, time.minute, 0, 0);
      if (
        candidate.getTime() <= from.getTime() &&
        isClockSubDateAllowed(candidate, sub)
      ) {
        best = laterDate(best, candidate);
        break;
      }
    }
  }
  return best;
}

function laterDate(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return a.getTime() >= b.getTime() ? a : b;
}

function isAutoSyncQuietTime(date, schedule) {
  const quietWindows = normalizeAutoSyncQuietWindows(schedule);
  return quietWindows.some((window) =>
    isAutoSyncQuietWindowMatch(date, window),
  );
}

function isAutoSyncQuietWindowMatch(date, window) {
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

function isAutoSyncHourIncluded(hour, startHour, endHour) {
  if (startHour <= endHour) return hour >= startHour && hour <= endHour;
  return hour >= startHour || hour <= endHour;
}

function formatHour(hour) {
  return `${String(hour).padStart(2, "0")}:00`;
}

function formatQuietWindows(windows = []) {
  const parts = normalizeAutoSyncQuietWindows({ quietWindows: windows }).map(
    (window) =>
      window.kind === "time"
        ? `at ${formatQuietTimeValue(window.hour, window.minute)}`
        : `${formatQuietTimeValue(window.startHour, window.startMinute)} to ${formatQuietTimeValue(window.endHour, window.endMinute)}`,
  );
  if (parts.length <= 2) return parts.join(" and ");
  return `${parts.slice(0, 2).join(", ")} and ${parts.length - 2} more`;
}

function formatSyncTimes(times = []) {
  const parts = normalizeAutoSyncSyncTimes({ syncTimes: times }).map((entry) =>
    entry.kind === "time"
      ? formatQuietTimeValue(entry.hour, entry.minute)
      : `${formatQuietTimeValue(entry.startHour, entry.startMinute)} to ${formatQuietTimeValue(entry.endHour, entry.endMinute)}`,
  );
  if (parts.length <= 2) return parts.join(" and ");
  return `${parts.slice(0, 2).join(", ")} and ${parts.length - 2} more`;
}

function formatTime(date, { includeSeconds = false } = {}) {
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    ...(includeSeconds ? { second: "2-digit" } : {}),
  });
}

function formatScheduleTime(date, schedule) {
  const interval = emailSyncScheduleToMs(schedule);
  if (interval === 0) return "immediately";
  return formatTime(date, {
    includeSeconds: Boolean(interval && interval < 60_000),
  });
}

function formatInterval(ms) {
  if (ms === 0) return "continuously";
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} seconds`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.round(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}

async function setEmailAutoSyncEnabled(enabled) {
  emailAutoSyncEnabled = Boolean(enabled);
  if (!emailAutoSyncEnabled) {
    stopAutoSync();
    renderAutoSyncIdleStatus();
  } else {
    renderAutoSyncIdleStatus();
  }
  renderAutoSyncControls();
  try {
    const response = await requestJson("/api/settings", {
      method: "POST",
      body: { emailAutoSyncEnabled },
    });
    emailAutoSyncEnabled = response.settings?.emailAutoSyncEnabled !== false;
    renderAutoSyncIdleStatus();
    if (emailAutoSyncEnabled) {
      startAutoSync();
      const syncResult = await syncInbox({ silent: false, force: true });
      if (!syncResult?.error) showToast("Inbox auto-sync resumed.");
    } else {
      showToast("Inbox auto-sync paused.");
    }
  } catch (error) {
    emailAutoSyncEnabled = !enabled;
    if (emailAutoSyncEnabled) startAutoSync();
    renderAutoSyncIdleStatus();
    showToast(error.message);
  }
}

function renderReplySendingControls() {
  if (elements.replySendingToggle) {
    elements.replySendingToggle.textContent = replySendingPaused
      ? "Resume reply sending"
      : "Pause reply sending";
    elements.replySendingToggle.setAttribute(
      "aria-pressed",
      replySendingPaused ? "true" : "false",
    );
    elements.replySendingToggle.classList.toggle("active", replySendingPaused);
  }
  if (elements.replySendingState) {
    elements.replySendingState.textContent = replySendingPaused
      ? "Reply sending is paused. Approved replies are held and emailed when you resume."
      : "Reply sending is active. Approved replies are emailed normally.";
  }
}

async function setReplySendingPaused(paused) {
  const previous = replySendingPaused;
  replySendingPaused = Boolean(paused);
  renderReplySendingControls();
  try {
    const response = await requestJson("/api/settings", {
      method: "POST",
      body: { replySendingPaused },
    });
    replySendingPaused = response.settings?.replySendingPaused === true;
    renderReplySendingControls();
    showToast(
      replySendingPaused
        ? "Reply sending paused. Approved replies will be held."
        : "Reply sending resumed. Held replies will go out.",
    );
    if (!replySendingPaused) {
      // Give the dispatcher a moment to release held replies, then refresh the view.
      await loadJobs();
    }
  } catch (error) {
    replySendingPaused = previous;
    renderReplySendingControls();
    showToast(error.message);
  }
}

function normalizeHorizonValue(value) {
  const src = value && typeof value === "object" ? value : {};
  let mode = String(src.mode || "all").toLowerCase();
  if (!["all", "since", "before", "range"].includes(mode)) mode = "all";
  const fromDate = src.from ? new Date(src.from) : null;
  const toDate = src.to ? new Date(src.to) : null;
  const fromIso =
    fromDate && !Number.isNaN(fromDate.getTime()) ? fromDate.toISOString() : null;
  const toIso =
    toDate && !Number.isNaN(toDate.getTime()) ? toDate.toISOString() : null;
  if (mode === "since" && !fromIso) return { mode: "all", from: null, to: null };
  if (mode === "before" && !toIso) return { mode: "all", from: null, to: null };
  if (mode === "range" && (!fromIso || !toIso))
    return { mode: "all", from: null, to: null };
  return {
    mode,
    from: mode === "before" ? null : fromIso,
    to: mode === "since" ? null : toIso,
  };
}

function horizonKey(value) {
  const horizon = normalizeHorizonValue(value);
  return `${horizon.mode}:${horizon.from || ""}:${horizon.to || ""}`;
}

function isoToLocalInput(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localInputToIso(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function describeHorizon(horizon, isSend) {
  const verb = isSend ? "Auto-replies go to messages" : "Syncing messages";
  const fmt = (iso) => (iso ? new Date(iso).toLocaleString() : "");
  switch (horizon?.mode) {
    case "since":
      return `${verb} received from ${fmt(horizon.from)} to now.`;
    case "before":
      return `${verb} received up to ${fmt(horizon.to)}.`;
    case "range":
      return `${verb} received between ${fmt(horizon.from)} and ${fmt(
        horizon.to,
      )}.`;
    default:
      return isSend
        ? "Auto-replies go to messages from any date. Set a window to limit it."
        : "Syncing messages from any date. Set a window to limit how far back the connector pulls.";
  }
}

function formatHorizonSummary(horizon) {
  const normalized = normalizeHorizonValue(horizon);
  if (normalized.mode === "all") return "";
  const fmt = (iso) => (iso ? new Date(iso).toLocaleString() : "");
  if (normalized.mode === "since")
    return `, received from ${fmt(normalized.from)}`;
  if (normalized.mode === "before")
    return `, received up to ${fmt(normalized.to)}`;
  return `, received ${fmt(normalized.from)} to ${fmt(normalized.to)}`;
}

function readClockMessageHorizonFromCard(card) {
  return normalizeHorizonValue({
    mode:
      card.querySelector("[data-clock-field='messageHorizonMode']")?.value ||
      "all",
    from: localInputToIso(
      card.querySelector("[data-clock-field='messageHorizonFrom']")?.value,
    ),
    to: localInputToIso(
      card.querySelector("[data-clock-field='messageHorizonTo']")?.value,
    ),
  });
}

function readIntervalMessageHorizonFromControls() {
  return normalizeHorizonValue({
    mode: elements.intervalHorizonMode?.value || "all",
    from: localInputToIso(elements.intervalHorizonFrom?.value),
    to: localInputToIso(elements.intervalHorizonTo?.value),
  });
}

function updateIntervalMessageHorizonUi() {
  const isSend = currentScheduleTarget === "send";
  const rawMode = elements.intervalHorizonMode?.value || "all";
  const normalized = readIntervalMessageHorizonFromControls();
  if (elements.intervalHorizonTitle) {
    elements.intervalHorizonTitle.textContent = isSend
      ? "Reply send date range"
      : "Sync message date range";
  }
  const showFrom = rawMode === "since" || rawMode === "range";
  const showTo = rawMode === "before" || rawMode === "range";
  elements.intervalHorizonFromField?.classList.toggle("hidden", !showFrom);
  elements.intervalHorizonToField?.classList.toggle("hidden", !showTo);
  if (!elements.intervalHorizonState) return;
  const hasFrom = Boolean(elements.intervalHorizonFrom?.value);
  const hasTo = Boolean(elements.intervalHorizonTo?.value);
  if (rawMode === "since" && !hasFrom) {
    elements.intervalHorizonState.textContent =
      "Choose the first received date and time this schedule should consider.";
  } else if (rawMode === "before" && !hasTo) {
    elements.intervalHorizonState.textContent =
      "Choose the latest received date and time this schedule should consider.";
  } else if (rawMode === "range" && (!hasFrom || !hasTo)) {
    elements.intervalHorizonState.textContent =
      "Choose both received date and time limits for this schedule.";
  } else {
    elements.intervalHorizonState.textContent = describeHorizon(
      normalized,
      isSend,
    );
  }
}

function updateClockMessageHorizonUi(card, horizon = null) {
  if (!card) return;
  const isSend = currentScheduleTarget === "send";
  const rawMode =
    card.querySelector("[data-clock-field='messageHorizonMode']")?.value ||
    horizon?.mode ||
    "all";
  const live =
    horizon ||
    readClockMessageHorizonFromCard(card) ||
    DEFAULT_MESSAGE_HORIZON;
  const normalized = normalizeHorizonValue(live);
  const title = card.querySelector("[data-clock-horizon-title]");
  if (title) {
    title.textContent = isSend
      ? "Reply send date range"
      : "Sync message date range";
  }
  const state = card.querySelector("[data-clock-horizon-state]");
  if (state) {
    const hasFrom = Boolean(
      card.querySelector("[data-clock-field='messageHorizonFrom']")?.value,
    );
    const hasTo = Boolean(
      card.querySelector("[data-clock-field='messageHorizonTo']")?.value,
    );
    if (rawMode === "since" && !hasFrom) {
      state.textContent = "Choose the first received date and time this schedule should consider.";
    } else if (rawMode === "before" && !hasTo) {
      state.textContent = "Choose the latest received date and time this schedule should consider.";
    } else if (rawMode === "range" && (!hasFrom || !hasTo)) {
      state.textContent = "Choose both received date and time limits for this schedule.";
    } else {
      state.textContent = describeHorizon(normalized, isSend);
    }
  }
  const mode = ["since", "before", "range"].includes(rawMode)
    ? rawMode
    : normalized.mode || "all";
  card
    .querySelector(".clock-horizon-from-field")
    ?.classList.toggle("hidden", !(mode === "since" || mode === "range"));
  card
    .querySelector(".clock-horizon-to-field")
    ?.classList.toggle("hidden", !(mode === "before" || mode === "range"));
}

async function saveInboxSyncBatchSize() {
  const previous = inboxSyncBatchSize;
  const previousDraft = draftInboxSyncBatchSize;
  const previousDirty = inboxSyncBatchSizeDirty;
  const next = normalizeInboxSyncBatchSize(elements.inboxSyncBatchSize?.value);

  if (
    next === 0 &&
    !window.confirm(
      "Set sync batch size to 0? QuotePilot will not pull any new inbox requests while this value is saved, even when auto-sync is on.",
    )
  ) {
    draftInboxSyncBatchSize = inboxSyncBatchSize;
    inboxSyncBatchSizeDirty = false;
    syncInboxSyncBatchSizeField(inboxSyncBatchSize);
    renderInboxSyncBatchControls();
    return;
  }

  inboxSyncBatchSize = next;
  draftInboxSyncBatchSize = next;
  inboxSyncBatchSizeDirty = false;
  syncInboxSyncBatchSizeField(next);
  renderInboxSyncBatchControls();
  if (elements.saveInboxSyncBatchSize)
    elements.saveInboxSyncBatchSize.classList.add("is-busy");

  try {
    const response = await requestJson("/api/settings", {
      method: "POST",
      body: { inboxSyncBatchSize: next },
    });
    setInboxSyncBatchSizeFromSettings(response.settings?.inboxSyncBatchSize);
    showToast(
      `Inbox sync batch size saved: ${formatInboxSyncBatchSize(inboxSyncBatchSize)}.`,
    );
  } catch (error) {
    inboxSyncBatchSize = previous;
    draftInboxSyncBatchSize = previousDraft;
    inboxSyncBatchSizeDirty = previousDirty;
    syncInboxSyncBatchSizeField(draftInboxSyncBatchSize);
    renderInboxSyncBatchControls();
    showToast(error.message);
  } finally {
    elements.saveInboxSyncBatchSize?.classList.remove("is-busy");
  }
}

async function saveAutoSyncSchedule() {
  if (currentScheduleTarget === "send") {
    await saveSendScheduleTarget();
    return;
  }
  const previousSchedule = cloneAutoSyncSchedule(emailAutoSyncSchedule);
  const previousInterval = emailAutoSyncIntervalMs;
  let nextSchedule = normalizeAutoSyncSchedule(
    scheduleFromAutoSyncFields(draftAutoSyncSchedule.mode),
    getAutoSyncIntervalMs(),
  );
  if (nextSchedule.mode === "scheduled") {
    nextSchedule = resolveAutoSyncTimeClashes(nextSchedule);
    draftAutoSyncSchedule = cloneAutoSyncSchedule(nextSchedule);
    syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
  }
  emailAutoSyncSchedule = cloneAutoSyncSchedule(nextSchedule);
  emailAutoSyncIntervalMs =
    emailSyncScheduleToMs(emailAutoSyncSchedule) ?? previousInterval;
  autoSyncScheduleDirty = false;
  if (latestHealth) {
    latestHealth.autoSyncSchedule = emailAutoSyncSchedule;
    latestHealth.autoSyncIntervalMs = emailAutoSyncIntervalMs;
  }
  stopAutoSync();
  renderAutoSyncIdleStatus();
  renderAutoSyncControls();
  if (emailAutoSyncEnabled) startAutoSync();

  try {
    const response = await requestJson("/api/settings", {
      method: "POST",
      body: { emailAutoSyncSchedule: nextSchedule },
    });
    setEmailAutoSyncScheduleFromSettings(
      response.settings?.emailAutoSyncSchedule,
      response.settings?.emailAutoSyncIntervalMs,
    );
    const shouldSyncNow = shouldSyncImmediatelyOnSave(emailAutoSyncSchedule);
    stopAutoSync();
    renderAutoSyncIdleStatus();
    if (emailAutoSyncEnabled) startAutoSync();
    if (emailAutoSyncEnabled && shouldSyncNow) {
      await syncInbox({ silent: false, force: true });
    }
    showToast("Inbox sync schedule saved.");
  } catch (error) {
    emailAutoSyncSchedule = previousSchedule;
    emailAutoSyncIntervalMs = previousInterval;
    draftAutoSyncSchedule = cloneAutoSyncSchedule(previousSchedule);
    autoSyncScheduleDirty = false;
    syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
    if (latestHealth) {
      latestHealth.autoSyncSchedule = emailAutoSyncSchedule;
      latestHealth.autoSyncIntervalMs = previousInterval;
    }
    stopAutoSync();
    renderAutoSyncIdleStatus();
    if (emailAutoSyncEnabled) startAutoSync();
    showToast(error.message);
  }
}

// Save the shared editor's draft to the reply-send schedule. Unlike the inbox-sync save,
// this never touches the background sync loop - it only changes when approved replies go out.
async function saveSendScheduleTarget() {
  const previousSaved = cloneAutoSyncSchedule(sendScheduleSaved);
  let nextSchedule = normalizeAutoSyncSchedule(
    scheduleFromAutoSyncFields(draftAutoSyncSchedule.mode),
    getAutoSyncIntervalMs(),
  );
  if (nextSchedule.mode === "scheduled") {
    nextSchedule = resolveAutoSyncTimeClashes(nextSchedule);
  }
  draftAutoSyncSchedule = cloneAutoSyncSchedule(nextSchedule);
  sendScheduleSaved = cloneAutoSyncSchedule(nextSchedule);
  scheduleDraftStash.send = cloneAutoSyncSchedule(nextSchedule);
  autoSyncScheduleDirty = false;
  syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
  renderAutoSyncControls();
  try {
    const response = await requestJson("/api/settings", {
      method: "POST",
      body: { sendSchedule: nextSchedule },
    });
    if (response.settings?.sendSchedule) {
      sendScheduleSaved = normalizeAutoSyncSchedule(
        response.settings.sendSchedule,
      );
      scheduleDraftStash.send = cloneAutoSyncSchedule(sendScheduleSaved);
      draftAutoSyncSchedule = cloneAutoSyncSchedule(sendScheduleSaved);
      syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
    }
    if (latestHealth) latestHealth.sendSchedule = sendScheduleSaved;
    autoSyncScheduleDirty = false;
    renderAutoSyncControls();
    showToast("Reply send schedule saved.");
  } catch (error) {
    sendScheduleSaved = previousSaved;
    draftAutoSyncSchedule = cloneAutoSyncSchedule(previousSaved);
    scheduleDraftStash.send = cloneAutoSyncSchedule(previousSaved);
    autoSyncScheduleDirty = false;
    syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
    renderAutoSyncControls();
    showToast(error.message);
  }
}

async function restoreDefaultSettings() {
  if (
    !window.confirm(
      "Restore default settings? This resets theme, inbox auto-sync, sync batch size, and reply sending mode. Business setup, quotes, and messages stay in place.",
    )
  )
    return;
  const previousSchedule = cloneAutoSyncSchedule(emailAutoSyncSchedule);
  const previousDraftSchedule = cloneAutoSyncSchedule(draftAutoSyncSchedule);
  const previousInterval = emailAutoSyncIntervalMs;
  const previousBatchSize = inboxSyncBatchSize;
  const previousDraftBatchSize = draftInboxSyncBatchSize;
  const previousBatchSizeDirty = inboxSyncBatchSizeDirty;
  const previousAutoSyncEnabled = emailAutoSyncEnabled;
  const previousReplyMode = autoReplyMode;
  const previousReplyEnabled = autoReplyEnabled;
  const previousTheme = getThemePreference();
  const previousScheduleDirty = autoSyncScheduleDirty;
  const defaultSchedule = cloneAutoSyncSchedule(DEFAULT_AUTO_SYNC_SCHEDULE);

  setRestoreSettingsBusy(true);
  stopAutoSync();
  setThemePreference("system");
  emailAutoSyncEnabled = true;
  emailAutoSyncSchedule = defaultSchedule;
  draftAutoSyncSchedule = cloneAutoSyncSchedule(defaultSchedule);
  emailAutoSyncIntervalMs = AUTO_SYNC_INTERVAL_MS;
  inboxSyncBatchSize = DEFAULT_INBOX_SYNC_BATCH_SIZE;
  draftInboxSyncBatchSize = DEFAULT_INBOX_SYNC_BATCH_SIZE;
  inboxSyncBatchSizeDirty = false;
  autoSyncScheduleDirty = false;
  autoReplyMode = "off";
  autoReplyEnabled = false;
  setEmailAutoSyncScheduleFromSettings(defaultSchedule, AUTO_SYNC_INTERVAL_MS);
  setInboxSyncBatchSizeFromSettings(DEFAULT_INBOX_SYNC_BATCH_SIZE);
  renderAutoReplyControl();
  renderAutoSyncIdleStatus();
  renderAutoSyncControls();

  try {
    const response = await requestJson("/api/settings", {
      method: "POST",
      body: {
        emailAutoSyncEnabled: true,
        emailAutoSyncSchedule: DEFAULT_AUTO_SYNC_SCHEDULE,
        inboxSyncBatchSize: DEFAULT_INBOX_SYNC_BATCH_SIZE,
        autoReplyMode: "off",
      },
    });
    emailAutoSyncEnabled = response.settings?.emailAutoSyncEnabled !== false;
    setEmailAutoSyncScheduleFromSettings(
      response.settings?.emailAutoSyncSchedule,
      response.settings?.emailAutoSyncIntervalMs,
    );
    setInboxSyncBatchSizeFromSettings(response.settings?.inboxSyncBatchSize);
    autoReplyMode = normalizeAutoReplyMode(
      response.settings?.autoReplyMode ??
        (response.settings?.autoReplyEnabled ? "guarded" : "off"),
    );
    autoReplyEnabled = autoReplyMode !== "off";
    renderAutoReplyControl();
    renderAutoSyncIdleStatus();
    renderAutoSyncControls();
    if (emailAutoSyncEnabled) startAutoSync();
    showToast("Default settings restored.");
  } catch (error) {
    setThemePreference(previousTheme);
    emailAutoSyncEnabled = previousAutoSyncEnabled;
    emailAutoSyncSchedule = previousSchedule;
    draftAutoSyncSchedule = previousDraftSchedule;
    emailAutoSyncIntervalMs = previousInterval;
    inboxSyncBatchSize = previousBatchSize;
    draftInboxSyncBatchSize = previousDraftBatchSize;
    inboxSyncBatchSizeDirty = previousBatchSizeDirty;
    syncInboxSyncBatchSizeField(draftInboxSyncBatchSize);
    autoReplyMode = previousReplyMode;
    autoReplyEnabled = previousReplyEnabled;
    autoSyncScheduleDirty = previousScheduleDirty;
    syncAutoSyncFieldsFromSchedule(draftAutoSyncSchedule);
    renderAutoReplyControl();
    renderAutoSyncIdleStatus();
    renderAutoSyncControls();
    if (emailAutoSyncEnabled) startAutoSync();
    showToast(error.message);
  } finally {
    setRestoreSettingsBusy(false);
  }
}

function shouldSyncImmediatelyOnSave(schedule, now = new Date()) {
  const normalized = normalizeAutoSyncSchedule(schedule);
  if (normalized.mode !== "scheduled") return false;
  return normalized.schedules.some(
    (sub) =>
      isClockSubIntervalEnabled(sub) &&
      sub.startMode === "immediate" &&
      isClockSubWindowAllowed(now, sub),
  );
}

async function syncInbox({ silent = true, force = false } = {}) {
  if (
    !latestHealth?.emailConfigured ||
    syncInFlight ||
    (!emailAutoSyncEnabled && !force)
  ) {
    renderAutoSyncIdleStatus();
    return { skipped: true };
  }
  syncInFlight = true;
  renderAutoSyncControls();
  setAutoSyncBusy(true);
  let hadError = false;
  try {
    const syncPath =
      autoReplyMode === "always"
        ? "/api/inbox/sync?deferAutoRun=1"
        : "/api/inbox/sync";
    const result = await requestJson(syncPath, { method: "POST" });
    lastAutoSyncAt = new Date();
    renderInbox(result.messages);
    if (Array.isArray(result.jobs)) {
      jobsCache = result.jobs;
      renderJobs(jobsCache);
    } else if (result.autoRun?.processed) {
      await loadJobs();
    }
    renderRequestQueue();
    if (!silent) {
      const autoSent = Number(result.autoRun?.sent || 0);
      showToast(
        autoSent
          ? `Synced ${result.added || 0} new message(s). Auto-sent ${autoSent} repl${autoSent === 1 ? "y" : "ies"}.`
          : result.added
            ? autoReplyMode === "always"
              ? `Synced ${result.added} new message(s). Always mode is processing.`
              : `Synced ${result.added} new message(s) from the connected inbox.`
            : "No new inbox messages.",
      );
    }
    return result;
  } catch (error) {
    hadError = true;
    setAutoSyncStatus(`Inbox sync issue: ${error.message}`);
    if (!silent) showToast(error.message);
    return { error };
  } finally {
    syncInFlight = false;
    setAutoSyncBusy(false);
    if (!hadError && latestHealth?.emailConfigured) renderAutoSyncIdleStatus();
    renderAutoSyncControls();
  }
}

async function runAlwaysAutopilot({ silent = true } = {}) {
  if (autopilotRunInFlight || autoReplyMode !== "always")
    return { skipped: true };
  const pendingIds = getPendingAlwaysRequestIds();
  pendingIds.forEach((id) => {
    alwaysProcessingRequestIds.add(id);
    alwaysAutopilotIssues.delete(id);
    alwaysAutopilotAttemptedAt.set(id, Date.now());
  });
  autopilotRunInFlight = true;
  renderRequestQueue();
  try {
    const response = await requestJson("/api/autopilot/run", {
      method: "POST",
    });
    if (Array.isArray(response.messages)) inboxMessages = response.messages;
    if (Array.isArray(response.jobs)) jobsCache = response.jobs;
    reconcileAlwaysAutopilotResults(response.autoRun, pendingIds);
    renderInbox();
    renderJobs(jobsCache);
    renderRequestQueue();
    const sent = Number(response.autoRun?.sent || 0);
    const processed = Number(response.autoRun?.processed || 0);
    if (!silent && sent) {
      showToast(
        `Always auto-send sent ${sent} repl${sent === 1 ? "y" : "ies"}.`,
      );
    } else if (!silent && processed) {
      showToast("Always auto-send processed requests, but no email was sent.");
    }
    return response;
  } catch (error) {
    pendingIds.forEach((id) =>
      alwaysAutopilotIssues.set(
        id,
        error.message || "Autopilot could not process this request.",
      ),
    );
    if (!silent) showToast(error.message);
    return { error };
  } finally {
    autopilotRunInFlight = false;
    pendingIds.forEach((id) => alwaysProcessingRequestIds.delete(id));
    renderRequestQueue();
  }
}

async function loadSettings() {
  try {
    const { settings, priceBook } = await requestJson("/api/settings");
    emailAutoSyncEnabled = settings?.emailAutoSyncEnabled !== false;
    setEmailAutoSyncScheduleFromSettings(
      settings?.emailAutoSyncSchedule,
      settings?.emailAutoSyncIntervalMs,
    );
    setInboxSyncBatchSizeFromSettings(settings?.inboxSyncBatchSize);
    autoReplyMode = normalizeAutoReplyMode(
      settings?.autoReplyMode ??
        (settings?.autoReplyEnabled ? "guarded" : "off"),
    );
    autoReplyEnabled = autoReplyMode !== "off";
    replySendingPaused = settings?.replySendingPaused === true;
    inboxSyncHorizon = normalizeHorizonValue(settings?.inboxSyncHorizon);
    replySendHorizon = normalizeHorizonValue(settings?.replySendHorizon);
    renderReplySendingControls();
    setSendScheduleFromSettings(settings?.sendSchedule);
    if (settings?.businessProfile && elements.businessProfile) {
      elements.businessProfile.value = settings.businessProfile;
    }
    if (settings?.priceBookText && elements.priceBook) {
      elements.priceBook.value = settings.priceBookText;
    }
    if (elements.qwenContext && typeof settings?.qwenContext === "string") {
      elements.qwenContext.value = settings.qwenContext;
    }
    renderPriceBook(priceBook);
    renderAutoReplyControl();
    renderAutoSyncControls();
  } catch (error) {
    showToast(error.message);
  }
}

function renderAutoReplyControl() {
  autoReplyMode = normalizeAutoReplyMode(autoReplyMode);
  autoReplyEnabled = autoReplyMode !== "off";
  if (elements.autoReplyEnabled) {
    elements.autoReplyEnabled.checked = autoReplyEnabled;
  }
  elements.autoReplyModeOptions?.forEach((button) => {
    const isActive = button.dataset.autoReplyMode === autoReplyMode;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
  if (elements.autoReplyState) {
    elements.autoReplyState.textContent =
      autoReplyModeDescription(autoReplyMode);
  }
}

async function saveAutoReplySetting(mode = autoReplyMode) {
  const nextMode = normalizeAutoReplyMode(mode);
  if (nextMode === autoReplyMode) {
    if (nextMode === "always") await runAlwaysAutopilot({ silent: false });
    return;
  }
  if (
    nextMode === "always" &&
    !window.confirm(
      "Turn on Always Auto-send? QuotePilot will email drafted replies without human approval whenever a valid customer email is available.",
    )
  ) {
    renderAutoReplyControl();
    return;
  }
  const previousMode = autoReplyMode;
  const previous = autoReplyEnabled;
  autoReplyMode = nextMode;
  autoReplyEnabled = autoReplyMode !== "off";
  renderAutoReplyControl();
  if (elements.autoReplyEnabled) elements.autoReplyEnabled.disabled = true;
  elements.autoReplyModeOptions?.forEach((button) => {
    button.disabled = true;
    button.classList.add("is-busy");
  });
  try {
    const response = await requestJson("/api/settings", {
      method: "POST",
      body: { autoReplyMode },
    });
    autoReplyMode = normalizeAutoReplyMode(
      response.settings?.autoReplyMode ??
        (response.settings?.autoReplyEnabled ? "guarded" : "off"),
    );
    autoReplyEnabled = autoReplyMode !== "off";
    if (Array.isArray(response.messages)) inboxMessages = response.messages;
    if (Array.isArray(response.jobs)) jobsCache = response.jobs;
    renderAutoReplyControl();
    renderInbox();
    renderJobs(jobsCache);
    renderRequestQueue();
    showToast(autoReplyModeToast(autoReplyMode, response.autoRun));
  } catch (error) {
    autoReplyMode = previousMode;
    autoReplyEnabled = previous;
    renderAutoReplyControl();
    showToast(error.message);
  } finally {
    if (elements.autoReplyEnabled) elements.autoReplyEnabled.disabled = false;
    elements.autoReplyModeOptions?.forEach((button) => {
      button.disabled = false;
      button.classList.remove("is-busy");
    });
  }
}

function normalizeAutoReplyMode(value) {
  const mode = String(value || "").toLowerCase();
  if (mode === "guarded" || mode === "always") return mode;
  return "off";
}

function autoReplyModeDescription(mode) {
  const normalized = normalizeAutoReplyMode(mode);
  if (normalized === "always") {
    return "Sends every drafted reply with a valid customer email.";
  }
  if (normalized === "guarded") {
    return "Sends only low-risk drafts that pass every gate.";
  }
  return "Requires approval before emailing customers.";
}

function autoReplyModeToast(mode, autoRun = null) {
  const normalized = normalizeAutoReplyMode(mode);
  if (normalized === "always") {
    const sent = Number(autoRun?.sent || 0);
    const processed = Number(autoRun?.processed || 0);
    if (sent)
      return `Always auto-send enabled. Sent ${sent} repl${sent === 1 ? "y" : "ies"}.`;
    if (processed)
      return "Always auto-send enabled. Drafts were processed, but no email was sent.";
    return "Always auto-send enabled.";
  }
  if (normalized === "guarded") return "Eligible-only auto-send enabled.";
  return "Auto-send disabled.";
}

async function handleManualAttachmentFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  setManualAttachmentBusy(true, `Reading ${file.name}...`);
  try {
    const contentBase64 = await fileToBase64(file);
    const result = await requestJson("/api/intake-attachment/parse", {
      method: "POST",
      body: {
        fileName: file.name,
        contentBase64,
        contentType: file.type,
      },
    });
    manualAttachment = {
      name: result.source?.name || file.name,
      format: result.source?.format || file.type || "file",
      characters: Number(result.source?.characters || 0),
      text: String(result.text || ""),
      note: String(result.note || ""),
    };
    renderManualAttachment();
    updateIntakeChecklist();
    showToast(
      manualAttachment.text
        ? "Supporting file added to intake."
        : "File attached. Add any needed details in the message.",
    );
  } catch (error) {
    clearManualAttachment({ silent: true });
    showToast(error.message);
  } finally {
    setManualAttachmentBusy(false);
    event.target.value = "";
  }
}

function clearManualAttachment({ silent = false } = {}) {
  manualAttachment = null;
  if (elements.manualAttachmentFile) elements.manualAttachmentFile.value = "";
  renderManualAttachment();
  updateIntakeChecklist();
  if (!silent) showToast("Supporting file removed.");
}

function renderManualAttachment() {
  const hasAttachment = Boolean(manualAttachment);
  if (elements.manualAttachmentFileName) {
    elements.manualAttachmentFileName.textContent = hasAttachment
      ? `Attached: ${manualAttachment.name}`
      : "No file attached";
    elements.manualAttachmentFileName.title = hasAttachment
      ? elements.manualAttachmentFileName.textContent
      : "";
    elements.manualAttachmentFileName
      .closest(".file-picker")
      ?.classList.toggle("has-file", hasAttachment);
  }
  if (elements.manualAttachmentStatus) {
    if (!hasAttachment) {
      elements.manualAttachmentStatus.textContent = "Context only.";
    } else if (manualAttachment.text) {
      elements.manualAttachmentStatus.textContent = `${labelize(manualAttachment.format)} text extracted: ${manualAttachment.characters.toLocaleString()} characters.`;
    } else {
      elements.manualAttachmentStatus.textContent =
        manualAttachment.note ||
        "Attachment noted; no readable text was extracted.";
    }
  }
  elements.removeManualAttachment?.classList.toggle("hidden", !hasAttachment);
}

function setManualAttachmentBusy(isBusy, label = "Reading file...") {
  if (elements.manualAttachmentFile)
    elements.manualAttachmentFile.disabled = isBusy;
  if (elements.removeManualAttachment)
    elements.removeManualAttachment.disabled = isBusy || !manualAttachment;
  if (elements.manualAttachmentStatus && isBusy) {
    elements.manualAttachmentStatus.textContent = label;
  } else if (!isBusy) {
    renderManualAttachment();
  }
}

// Upload a document that contains the whole request and use its extracted text as the
// customer message. This is separate from the supporting file, which is context only.
async function handleIntakeRequestDocument(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  setIntakeRequestBusy(true, `Reading ${file.name}...`);
  try {
    const contentBase64 = await fileToBase64(file);
    const result = await requestJson("/api/intake-attachment/parse", {
      method: "POST",
      body: { fileName: file.name, contentBase64, contentType: file.type },
    });
    const text = String(result.text || "").trim();
    if (!text) {
      if (elements.intakeRequestStatus) {
        elements.intakeRequestStatus.textContent =
          result.note ||
          "No readable text was found in that document. Type the request or try another file.";
      }
      showToast("No readable text found in that document.");
      return;
    }
    const existing = elements.customerMessage.value.trim();
    elements.customerMessage.value = existing ? `${existing}\n\n${text}` : text;
    updateIntakeChecklist();
    if (elements.intakeRequestFileName) {
      elements.intakeRequestFileName.textContent = `Loaded: ${result.source?.name || file.name}`;
      elements.intakeRequestFileName.title =
        elements.intakeRequestFileName.textContent;
      elements.intakeRequestFileName
        .closest(".file-picker")
        ?.classList.add("has-file");
    }
    if (elements.intakeRequestStatus) {
      const characters = Number(
        result.source?.characters || text.length,
      ).toLocaleString();
      elements.intakeRequestStatus.textContent = existing
        ? `${labelize(result.source?.format || "document")} text appended to the message (${characters} characters). Edit it if needed.`
        : `${labelize(result.source?.format || "document")} text loaded into the message (${characters} characters). Edit it if needed.`;
    }
    elements.customerMessage.focus();
    showToast(
      existing
        ? "Request document appended to the customer message."
        : "Request document loaded into the customer message.",
    );
  } catch (error) {
    if (elements.intakeRequestStatus) {
      elements.intakeRequestStatus.textContent =
        "Could not read that document. Type the request or try another file.";
    }
    showToast(error.message);
  } finally {
    setIntakeRequestBusy(false);
    event.target.value = "";
  }
}

function setIntakeRequestBusy(isBusy, label = "Reading document...") {
  if (elements.intakeRequestFile) elements.intakeRequestFile.disabled = isBusy;
  if (isBusy && elements.intakeRequestStatus) {
    elements.intakeRequestStatus.textContent = label;
  }
}

async function handleBusinessProfileFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  setLastImportSource("businessProfile", `Selected: ${file.name}`);
  setSetupBusy(true, "Importing...");
  try {
    const contentBase64 = await fileToBase64(file);
    const result = await requestJson("/api/business-profile/parse", {
      method: "POST",
      body: {
        fileName: file.name,
        contentBase64,
        contentType: file.type,
      },
    });
    applyParsedBusinessProfile(result, "Imported. Review and save.");
    setLastImportSource(
      "businessProfile",
      `Imported: ${result.source?.name || file.name}`,
    );
  } catch (error) {
    setLastImportSource("businessProfile", `Import failed: ${file.name}`);
    showToast(error.message);
  } finally {
    setSetupBusy(false);
    event.target.value = "";
  }
}

async function importBusinessProfileFromUrl() {
  const url = elements.businessProfileUrl?.value.trim();
  if (!url) {
    showToast("Enter a website, Google Doc, or file URL.");
    return;
  }
  setSetupBusy(true, "Importing...");
  try {
    const result = await requestJson("/api/business-profile/import-url", {
      method: "POST",
      body: { url },
    });
    applyParsedBusinessProfile(result, "Imported. Review and save.");
    setLastImportSource(
      "businessProfile",
      `Imported URL: ${shortenImportSource(result.source?.name || url)}`,
    );
  } catch (error) {
    showToast(error.message);
  } finally {
    setSetupBusy(false);
  }
}

async function parseBusinessProfileText({
  replaceText = false,
  announce = false,
} = {}) {
  setSetupBusy(true, "Normalizing...");
  try {
    const result = await requestJson("/api/business-profile/parse", {
      method: "POST",
      body: {
        fileName: "manual-business-profile.txt",
        text: elements.businessProfile?.value || "",
      },
    });
    applyParsedBusinessProfile(
      result,
      replaceText ? "Normalized. Review and save." : "Normalized.",
    );
    setLastImportSource("businessProfile", "Source: manual text");
    if (announce) showToast("Business profile normalized.");
    return result.profile;
  } catch (error) {
    showToast(error.message);
    return null;
  } finally {
    setSetupBusy(false);
  }
}

function applyParsedBusinessProfile(result, statusText) {
  if (result.profile && elements.businessProfile) {
    elements.businessProfile.value = result.profile;
  }
  if (elements.businessProfileStatus) {
    const format = result.source?.format
      ? `${result.source.format.toUpperCase()} `
      : "";
    elements.businessProfileStatus.textContent =
      statusText || `${format}profile`;
  }
  showToast(statusText || "Business profile imported.");
}

async function handlePriceBookFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  setLastImportSource("priceBook", `Selected: ${file.name}`);
  setSetupBusy(true, "Importing...");
  try {
    const contentBase64 = await fileToBase64(file);
    const result = await requestJson("/api/price-book/parse", {
      method: "POST",
      body: {
        fileName: file.name,
        contentBase64,
      },
    });
    applyParsedPriceBook(result, "Imported. Review and save.");
    setLastImportSource(
      "priceBook",
      `Imported: ${result.priceBook?.sourceName || file.name}`,
    );
  } catch (error) {
    setLastImportSource("priceBook", `Import failed: ${file.name}`);
    showToast(error.message);
  } finally {
    setSetupBusy(false);
    event.target.value = "";
  }
}

async function importPriceBookFromUrl() {
  const url = elements.priceBookUrl?.value.trim();
  if (!url) {
    showToast("Enter a Google Sheets or CSV URL.");
    return;
  }
  setSetupBusy(true, "Importing...");
  try {
    const result = await requestJson("/api/price-book/import-url", {
      method: "POST",
      body: { url },
    });
    applyParsedPriceBook(result, "Imported. Review and save.");
    setLastImportSource(
      "priceBook",
      `Imported URL: ${shortenImportSource(result.priceBook?.sourceName || url)}`,
    );
  } catch (error) {
    showToast(error.message);
  } finally {
    setSetupBusy(false);
  }
}

async function parsePriceBookText({
  replaceText = false,
  announce = false,
  statusText = "",
  sourceText = "Source: manual text",
} = {}) {
  setSetupBusy(true, "Parsing...");
  try {
    const result = await requestJson("/api/price-book/parse", {
      method: "POST",
      body: {
        fileName: "manual-price-book.txt",
        text: elements.priceBook?.value || "",
      },
    });
    applyParsedPriceBook(
      result,
      statusText || (replaceText ? "Parsed. Review and save." : "Parsed."),
    );
    setLastImportSource("priceBook", sourceText);
    if (announce) showToast("Price book parsed.");
    return result.priceBook;
  } catch (error) {
    showToast(error.message);
    return null;
  } finally {
    setSetupBusy(false);
  }
}

function applyParsedPriceBook(result, statusText) {
  currentPriceBook = result.priceBook;
  if (result.normalizedText && elements.priceBook) {
    elements.priceBook.value = result.normalizedText;
  }
  renderPriceBook(result.priceBook, statusText);
}

function setLastImportSource(type, text) {
  const target =
    type === "priceBook"
      ? elements.priceBookFileName
      : elements.businessProfileFileName;
  if (!target) return;
  target.textContent = text || "No file imported yet";
  target.title = target.textContent;
  target.closest(".file-picker")?.classList.toggle("has-file", Boolean(text));
  try {
    if (text) {
      localStorage.setItem(`quotepilot:${type}:lastImportSource`, text);
    } else {
      localStorage.removeItem(`quotepilot:${type}:lastImportSource`);
    }
  } catch {
    // The visible label still works when localStorage is unavailable.
  }
}

function shortenImportSource(value) {
  const source = String(value || "").trim();
  if (!source) return "";
  try {
    const url = new URL(source);
    return `${url.hostname}${url.pathname}`;
  } catch {
    return source;
  }
}

function restoreLastImportSources() {
  try {
    setLastImportSource(
      "businessProfile",
      localStorage.getItem("quotepilot:businessProfile:lastImportSource") || "",
    );
    setLastImportSource(
      "priceBook",
      localStorage.getItem("quotepilot:priceBook:lastImportSource") || "",
    );
  } catch {
    setLastImportSource("businessProfile", "");
    setLastImportSource("priceBook", "");
  }
}

function initializeQuickPriceBuilder() {
  const detected = detectLocalCurrency();
  const savedCurrency = safeLocalStorageGet(QUICK_PRICE_CURRENCY_KEY);
  const currency = populateQuickPriceCurrencies(
    savedCurrency || detected.currency || "USD",
  );
  const rows = loadQuickPriceRows();
  renderQuickPriceRows(rows);
  updateQuickPriceDetection(
    !savedCurrency && currency === detected.currency,
    detected,
  );
}

function populateQuickPriceCurrencies(preferredCurrency = "USD") {
  if (!elements.quickPriceCurrency)
    return normalizeCurrencyCode(preferredCurrency) || "USD";
  const preferred = normalizeCurrencyCode(preferredCurrency) || "USD";
  const codes = getSupportedCurrencyCodes();
  if (!codes.includes(preferred)) codes.push(preferred);
  codes.sort((a, b) => a.localeCompare(b));
  currencyOptions = codes.map((code) => ({
    code,
    label: formatCurrencyName(code),
    value: formatCurrencyOptionLabel(code),
  }));
  elements.quickPriceCurrency.value = preferred;
  updateQuickPriceCurrencySearchValue(preferred);
  renderQuickPriceCurrencyMenu("");
  return elements.quickPriceCurrency.value || preferred;
}

function getSupportedCurrencyCodes() {
  const codes = new Set(FALLBACK_CURRENCY_CODES);
  try {
    if (typeof Intl.supportedValuesOf === "function") {
      Intl.supportedValuesOf("currency")
        .map(normalizeCurrencyCode)
        .filter(Boolean)
        .forEach((code) => codes.add(code));
    }
  } catch {
    // Older browsers use the static fallback set.
  }
  return [...codes];
}

function normalizeCurrencyCode(value) {
  const code = String(value || "")
    .trim()
    .toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : "";
}

function formatCurrencyName(code) {
  try {
    if (typeof Intl.DisplayNames === "function") {
      const display = new Intl.DisplayNames([navigator.language || "en"], {
        type: "currency",
      });
      const name = display.of(code);
      if (name && name !== code) return name;
    }
  } catch {
    // Currency code is enough when localized names are unavailable.
  }
  return code;
}

function formatCurrencyOptionLabel(code) {
  const name = formatCurrencyName(code);
  return name && name !== code ? `${code} - ${name}` : code;
}

function currentQuickPriceCurrency() {
  return normalizeCurrencyCode(elements.quickPriceCurrency?.value) || "USD";
}

function currencyOptionValue(option) {
  return option?.code ? `${option.code} - ${option.label}` : "";
}

function updateQuickPriceCurrencySearchValue(
  code = currentQuickPriceCurrency(),
) {
  if (!elements.quickPriceCurrencySearch) return;
  const option = currencyOptions.find(
    (currency) => currency.code === normalizeCurrencyCode(code),
  );
  elements.quickPriceCurrencySearch.value = option
    ? currencyOptionValue(option)
    : normalizeCurrencyCode(code);
}

function currentQuickPriceCurrencyLabel() {
  return currencyOptionValue(
    currencyOptions.find(
      (currency) => currency.code === currentQuickPriceCurrency(),
    ),
  );
}

function quickPriceCurrencySearchQuery() {
  const value = String(elements.quickPriceCurrencySearch?.value || "").trim();
  return value === currentQuickPriceCurrencyLabel() ? "" : value;
}

function matchingQuickPriceCurrencies(query = "") {
  const normalized = String(query || "")
    .trim()
    .toLowerCase();
  if (!normalized) return currencyOptions;
  return currencyOptions.filter((option) => {
    const code = option.code.toLowerCase();
    const label = option.label.toLowerCase();
    const value = currencyOptionValue(option).toLowerCase();
    return (
      code.includes(normalized) ||
      label.includes(normalized) ||
      value.includes(normalized)
    );
  });
}

function resolveQuickPriceCurrencyInput(value, { allowPartial = true } = {}) {
  const query = String(value || "").trim();
  if (!query) return null;
  const normalized = query.toLowerCase();
  const exact = currencyOptions.find((option) => {
    const code = option.code.toLowerCase();
    const label = option.label.toLowerCase();
    return (
      normalized === code ||
      normalized === label ||
      normalized === currencyOptionValue(option).toLowerCase()
    );
  });
  if (exact) return exact.code;
  if (!allowPartial) return null;
  const matches = matchingQuickPriceCurrencies(query);
  return matches.length === 1 ? matches[0].code : null;
}

function renderQuickPriceCurrencyMenu(query = "") {
  if (!elements.quickPriceCurrencyMenu) return;
  elements.quickPriceCurrencyMenu.replaceChildren();
  const normalized = String(query || "").trim();
  const options = matchingQuickPriceCurrencies(query);
  currencyMenuCodes = [];

  options.forEach((currency) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "country-option";
    button.setAttribute("role", "option");
    button.dataset.currencyCode = currency.code;
    const label = document.createElement("span");
    label.textContent = currency.label;
    const code = document.createElement("code");
    code.textContent = currency.code;
    button.append(label, code);
    elements.quickPriceCurrencyMenu.append(button);
    currencyMenuCodes.push(currency.code);
  });

  if (!currencyMenuCodes.length) {
    const empty = document.createElement("p");
    empty.className = "clock-holiday-empty";
    empty.textContent = "No matching currencies.";
    elements.quickPriceCurrencyMenu.append(empty);
    currencyMenuActiveIndex = -1;
    return;
  }

  let defaultIndex = 0;
  if (!normalized) {
    const selectedIndex = currencyMenuCodes.indexOf(
      currentQuickPriceCurrency(),
    );
    if (selectedIndex >= 0) defaultIndex = selectedIndex;
  }
  setQuickPriceCurrencyMenuActiveIndex(defaultIndex);
}

function setQuickPriceCurrencyMenuActiveIndex(index) {
  const buttons = [
    ...(elements.quickPriceCurrencyMenu?.querySelectorAll(
      "[data-currency-code]",
    ) || []),
  ];
  if (!buttons.length) {
    currencyMenuActiveIndex = -1;
    return;
  }
  currencyMenuActiveIndex = Math.max(0, Math.min(index, buttons.length - 1));
  buttons.forEach((button, position) => {
    const active = position === currencyMenuActiveIndex;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
    if (active) button.scrollIntoView({ block: "nearest" });
  });
}

function moveQuickPriceCurrencyMenuActive(delta) {
  if (currencyMenuActiveIndex < 0) return;
  setQuickPriceCurrencyMenuActiveIndex(currencyMenuActiveIndex + delta);
}

function setQuickPriceCurrencyMenuOpen(open, { showAll = false } = {}) {
  if (!elements.quickPriceCurrencyMenu || !elements.quickPriceCurrencySearch)
    return;
  if (open)
    renderQuickPriceCurrencyMenu(
      showAll ? "" : quickPriceCurrencySearchQuery(),
    );
  elements.quickPriceCurrencyMenu.classList.toggle("hidden", !open);
  elements.quickPriceCurrencySearch.setAttribute(
    "aria-expanded",
    open ? "true" : "false",
  );
  elements.quickPriceCurrencyToggle?.setAttribute(
    "aria-expanded",
    open ? "true" : "false",
  );
}

function focusQuickPriceCurrencyForFreshQuery() {
  if (!elements.quickPriceCurrencySearch) return;
  elements.quickPriceCurrencySearch.focus();
  elements.quickPriceCurrencySearch.select();
  setQuickPriceCurrencyMenuOpen(true, { showAll: true });
}

function applyQuickPriceCurrency(code) {
  const next = normalizeCurrencyCode(code);
  if (!next || !elements.quickPriceCurrency) {
    updateQuickPriceCurrencySearchValue(currentQuickPriceCurrency());
    return;
  }
  elements.quickPriceCurrency.value = next;
  updateQuickPriceCurrencySearchValue(next);
  setQuickPriceCurrencyMenuOpen(false);
  persistQuickPriceRows();
  updateQuickPriceDetection(false);
}

function commitQuickPriceCurrencySearch() {
  const code = resolveQuickPriceCurrencyInput(
    elements.quickPriceCurrencySearch?.value,
    { allowPartial: true },
  );
  if (code === null) {
    if (elements.quickPriceDetection)
      elements.quickPriceDetection.textContent =
        "No matching currency. Choose one from the suggestions.";
    updateQuickPriceCurrencySearchValue(currentQuickPriceCurrency());
  } else {
    applyQuickPriceCurrency(code);
  }
  setQuickPriceCurrencyMenuOpen(false);
}

function wireQuickPriceCurrencyPicker() {
  const {
    quickPriceCurrencySearch: input,
    quickPriceCurrencyToggle: toggle,
    quickPriceCurrencyMenu: menu,
  } = elements;
  if (!input || input.dataset.currencyInputWired === "true") return;
  input.dataset.currencyInputWired = "true";
  input.addEventListener("input", () => {
    renderQuickPriceCurrencyMenu(quickPriceCurrencySearchQuery());
    setQuickPriceCurrencyMenuOpen(true);
  });
  input.addEventListener("change", commitQuickPriceCurrencySearch);
  input.addEventListener("blur", commitQuickPriceCurrencySearch);
  input.addEventListener("focus", focusQuickPriceCurrencyForFreshQuery);
  input.addEventListener("click", focusQuickPriceCurrencyForFreshQuery);
  input.addEventListener("keydown", (event) => {
    const isOpen = menu && !menu.classList.contains("hidden");
    if (event.key === "Escape") {
      setQuickPriceCurrencyMenuOpen(false);
      updateQuickPriceCurrencySearchValue(currentQuickPriceCurrency());
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen) setQuickPriceCurrencyMenuOpen(true);
      else moveQuickPriceCurrencyMenuActive(1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (isOpen) moveQuickPriceCurrencyMenuActive(-1);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (isOpen && currencyMenuActiveIndex >= 0) {
        applyQuickPriceCurrency(
          currencyMenuCodes[currencyMenuActiveIndex] || "",
        );
      } else {
        commitQuickPriceCurrencySearch();
      }
    }
  });
  toggle?.addEventListener("mousedown", (event) => event.preventDefault());
  toggle?.addEventListener("click", focusQuickPriceCurrencyForFreshQuery);
  menu?.addEventListener("mousedown", (event) => event.preventDefault());
  menu?.addEventListener("click", (event) => {
    const option = event.target.closest("[data-currency-code]");
    if (option) applyQuickPriceCurrency(option.dataset.currencyCode || "");
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest("[data-currency-picker]"))
      setQuickPriceCurrencyMenuOpen(false);
  });
}

function loadQuickPriceRows() {
  const saved = safeLocalStorageGet(QUICK_PRICE_ROWS_KEY);
  if (!saved) return DEFAULT_QUICK_PRICE_ROWS.map((row) => ({ ...row }));
  try {
    const parsed = JSON.parse(saved);
    if (Array.isArray(parsed) && parsed.length) {
      return parsed.map(normalizeQuickPriceRow);
    }
  } catch {
    // Fall back to starter rows when local storage contains older or invalid data.
  }
  return DEFAULT_QUICK_PRICE_ROWS.map((row) => ({ ...row }));
}

function normalizeQuickPriceRow(row = {}) {
  return {
    category: String(row.category || "").trim(),
    service: String(row.service || "").trim(),
    price: String(row.price || "").trim(),
    unit: String(row.unit || "").trim(),
    notes: String(row.notes || "").trim(),
  };
}

function renderQuickPriceRows(rows = loadQuickPriceRows()) {
  if (!elements.quickPriceRows) return;
  elements.quickPriceRows.replaceChildren();
  rows.forEach((row) =>
    elements.quickPriceRows.append(createQuickPriceRow(row)),
  );
}

function createQuickPriceRow(row = {}) {
  const normalized = normalizeQuickPriceRow(row);
  const tr = document.createElement("tr");
  [
    ["category", "General", normalized.category],
    ["service", "Describe the service", normalized.service],
    ["price", "0.00", normalized.price],
    ["unit", "each", normalized.unit],
    ["notes", "Optional", normalized.notes],
  ].forEach(([field, placeholder, value]) => {
    const cell = document.createElement("td");
    const input = document.createElement("input");
    input.className = "quick-price-input";
    input.dataset.quickPriceField = field;
    input.placeholder = placeholder;
    input.value = value;
    input.type = field === "price" ? "text" : "text";
    input.addEventListener("input", persistQuickPriceRows);
    cell.append(input);
    tr.append(cell);
  });
  const actionCell = document.createElement("td");
  const deleteButton = document.createElement("button");
  deleteButton.className = "secondary-button compact-button quick-row-delete";
  deleteButton.type = "button";
  deleteButton.textContent = "X";
  deleteButton.title = "Remove row";
  deleteButton.setAttribute("aria-label", "Remove quick price row");
  deleteButton.addEventListener("click", () => {
    tr.remove();
    if (!elements.quickPriceRows?.children.length) addQuickPriceRow();
    persistQuickPriceRows();
  });
  actionCell.append(deleteButton);
  tr.append(actionCell);
  return tr;
}

function addQuickPriceRow(
  row = { category: "", service: "", price: "", unit: "", notes: "" },
) {
  elements.quickPriceRows?.append(createQuickPriceRow(row));
  persistQuickPriceRows();
}

function getQuickPriceRowsFromDom() {
  if (!elements.quickPriceRows) return [];
  return [...elements.quickPriceRows.querySelectorAll("tr")].map((row) => {
    const values = {};
    row.querySelectorAll("[data-quick-price-field]").forEach((input) => {
      values[input.dataset.quickPriceField] = input.value;
    });
    return normalizeQuickPriceRow(values);
  });
}

function persistQuickPriceRows() {
  try {
    localStorage.setItem(
      QUICK_PRICE_ROWS_KEY,
      JSON.stringify(getQuickPriceRowsFromDom()),
    );
    if (elements.quickPriceCurrency) {
      localStorage.setItem(
        QUICK_PRICE_CURRENCY_KEY,
        elements.quickPriceCurrency.value,
      );
    }
  } catch {
    // Quick rows remain usable even if localStorage is unavailable.
  }
}

function formatQuickPriceRowsAsPriceBook(rows, currency) {
  const grouped = rows.reduce((map, row) => {
    const category = row.category || "Quick Services";
    if (!map.has(category)) map.set(category, []);
    map.get(category).push(row);
    return map;
  }, new Map());
  const lines = [];
  for (const [category, items] of grouped.entries()) {
    lines.push(category);
    items.forEach((row) => {
      const unit = row.unit ? ` (${row.unit})` : "";
      const notes = row.notes ? ` - ${row.notes}` : "";
      lines.push(
        `${row.service}: ${currency} ${formatQuickPriceAmount(row.price)}${unit}${notes}`,
      );
    });
    lines.push("");
  }
  return lines.join("\n").trim();
}

async function buildPriceBookFromQuickRows({ mode = "update" } = {}) {
  const rows = getQuickPriceRowsFromDom().filter(
    (row) => row.service || row.price || row.notes,
  );
  const pricedRows = rows.filter(
    (row) => row.service && parseQuickPriceAmount(row.price) > 0,
  );
  if (!pricedRows.length) {
    showToast("Add at least one row with a service description and price.");
    return;
  }
  persistQuickPriceRows();
  const currency =
    elements.quickPriceCurrency?.value ||
    detectLocalCurrency().currency ||
    "USD";
  const existing = (elements.priceBook?.value || "").trim();
  let rowsToUse = pricedRows;
  let nextText = "";
  if (mode === "replace") {
    const replacement = formatQuickPriceRowsAsPriceBook(pricedRows, currency);
    nextText = `${replacement}\n\nPricing rules and notes\nPrices entered from quick rows are starting estimates unless a note says otherwise.`;
  } else {
    const existingLower = existing.toLowerCase();
    rowsToUse = pricedRows.filter(
      (row) => !existingLower.includes(row.service.toLowerCase()),
    );
    if (!rowsToUse.length) {
      showToast("Those services are already in the price book.");
      return;
    }
    const addition = formatQuickPriceRowsAsPriceBook(rowsToUse, currency);
    nextText = existing
      ? `${existing}\n\n${addition}`
      : `${addition}\n\nPricing rules and notes\nPrices entered from quick rows are starting estimates unless a note says otherwise.`;
  }
  if (elements.priceBook) {
    elements.priceBook.value = nextText;
  }
  const isReplace = mode === "replace";
  const parsed = await parsePriceBookText({
    replaceText: true,
    announce: false,
    statusText: isReplace
      ? "Replaced. Review and save."
      : "Updated. Review and save.",
    sourceText: isReplace
      ? "Replaced from quick price rows"
      : "Updated from quick price rows",
  });
  if (parsed) {
    const count = rowsToUse.length;
    const action = isReplace ? "used to replace" : "added to";
    showToast(
      `${count} service${count === 1 ? "" : "s"} ${action} the price book.`,
    );
  }
}

function parseQuickPriceAmount(value) {
  const normalized = String(value || "")
    .replace(/[^\d.,-]/g, "")
    .replace(/,/g, "");
  return Number(normalized) || 0;
}

function formatQuickPriceAmount(value) {
  const amount = parseQuickPriceAmount(value);
  return Number.isInteger(amount)
    ? String(amount)
    : amount.toFixed(2).replace(/\.?0+$/, "");
}

function detectLocalCurrency() {
  const localeCountry = detectCountryFromLocale();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  const timezoneCountry = TIMEZONE_COUNTRY_MAP[timezone] || "";
  const country = timezoneCountry || localeCountry || "";
  const currency =
    normalizeCurrencyCode(COUNTRY_CURRENCY_MAP[country]) || "USD";
  return {
    country,
    currency,
    source: timezoneCountry
      ? "time zone"
      : localeCountry
        ? "locale"
        : "fallback",
    timezone,
  };
}

function detectCountryFromLocale() {
  const locales = navigator.languages?.length
    ? navigator.languages
    : [navigator.language].filter(Boolean);
  for (const locale of locales) {
    try {
      const region =
        typeof Intl.Locale === "function" ? new Intl.Locale(locale).region : "";
      if (region) return region.toUpperCase();
    } catch {
      // Try a simple locale suffix parse below.
    }
    const match = String(locale || "").match(/[-_]([A-Z]{2})\b/i);
    if (match) return match[1].toUpperCase();
  }
  return "";
}

function updateQuickPriceDetection(
  isDefault = false,
  detected = detectLocalCurrency(),
) {
  if (!elements.quickPriceDetection) return;
  const selected =
    normalizeCurrencyCode(elements.quickPriceCurrency?.value) ||
    detected.currency ||
    "USD";
  elements.quickPriceDetection.textContent = isDefault
    ? `Using ${selected} by default. Choose any currency before updating or replacing rows.`
    : `Using ${selected}. Choose any currency before updating or replacing rows.`;
}

function safeLocalStorageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

async function saveSetup() {
  setSetupBusy(true, "Saving...");
  try {
    const response = await requestJson("/api/settings", {
      method: "POST",
      body: {
        businessProfile: elements.businessProfile?.value || "",
        priceBookText: elements.priceBook?.value || "",
        qwenContext: elements.qwenContext?.value || "",
        autoReplyMode,
      },
    });
    autoReplyMode = normalizeAutoReplyMode(
      response.settings?.autoReplyMode ??
        (response.settings?.autoReplyEnabled ? "guarded" : "off"),
    );
    autoReplyEnabled = autoReplyMode !== "off";
    setInboxSyncBatchSizeFromSettings(response.settings?.inboxSyncBatchSize);
    renderAutoReplyControl();
    if (elements.businessProfileStatus) {
      elements.businessProfileStatus.textContent = "Saved";
    }
    renderPriceBook(response.priceBook, "Saved");
    showToast("Business setup saved.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setSetupBusy(false);
  }
}

function renderPriceBook(priceBook, statusText = "") {
  currentPriceBook = priceBook || currentPriceBook;
  const book = currentPriceBook || {
    items: [],
    rules: [],
    missingRules: [],
    warnings: [],
    confidence: 0,
  };
  const confidence = Number(book.confidence || 0);
  if (elements.priceBookStatus) {
    elements.priceBookStatus.textContent =
      statusText ||
      (book.items?.length ? `${confidence}/100 setup` : "Needs prices");
  }
  if (elements.priceBookConfidence)
    elements.priceBookConfidence.textContent = `${confidence}/100`;
  if (elements.priceBookCount)
    elements.priceBookCount.textContent = String(book.items?.length || 0);
  if (elements.priceBookRuleCount)
    elements.priceBookRuleCount.textContent = String(book.rules?.length || 0);

  elements.priceBookPreview?.replaceChildren();
  const previewItems = (book.items || []).slice(0, 8);
  if (!previewItems.length && elements.priceBookPreview) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.textContent = "No priced services detected yet.";
    row.append(cell);
    elements.priceBookPreview.append(row);
  }
  previewItems.forEach((item) => {
    const row = document.createElement("tr");
    [
      item.category || "-",
      item.label || item.service || "-",
      item.unit || "-",
      formatMoney(item.amount, item.currency || "ZAR"),
    ].forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    });
    elements.priceBookPreview.append(row);
  });

  elements.priceBookGaps?.replaceChildren();
  const gaps = [...(book.missingRules || []), ...(book.warnings || [])];
  renderList(
    elements.priceBookGaps,
    gaps,
    "No major pricing setup gaps detected.",
  );
}

async function fileToBase64(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

async function createDraft() {
  setBusy(true, "Drafting...");
  try {
    const customerMessage = composeManualIntakeMessage();
    if (customerMessage.trim().length < 10) {
      showToast("Add a customer message or attach a readable request file.");
      return;
    }
    const response = await requestJson("/api/drafts", {
      method: "POST",
      body: {
        customerMessage,
        businessProfile: elements.businessProfile.value,
        priceBookText: elements.priceBook.value,
        qwenContext: elements.qwenContext?.value || "",
        source: manualIntakeSourceMetadata(),
      },
    });
    currentJob = response.job;
    renderDraft(currentJob);
    await loadAll();
    showToast("Draft created and waiting for review.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(false);
  }
}

function composeManualIntakeMessage() {
  const message = elements.customerMessage.value.trim();
  const source = elements.intakeSource?.value || "Manual intake";
  const contact = elements.intakeContact?.value.trim();
  const location = elements.intakeLocation?.value.trim();
  const timing = elements.intakeTiming?.value.trim();
  const details = [
    `Source: ${source}`,
    contact ? `Customer/contact: ${contact}` : "",
    location ? `Area: ${location}` : "",
    timing ? `Preferred timing: ${timing}` : "",
  ].filter(Boolean);

  return [
    "Manual intake note",
    ...details,
    "",
    "Customer message:",
    message || "(No typed message. Use the supporting attachment text below.)",
    ...manualAttachmentMessageBlock(),
  ].join("\n");
}

function manualAttachmentMessageBlock() {
  if (!manualAttachment) return [];
  const block = [
    "",
    "Supporting attachment:",
    `File: ${manualAttachment.name}`,
    `Format: ${manualAttachment.format || "file"}`,
  ];
  if (manualAttachment.text) {
    block.push(
      "",
      "Extracted attachment text:",
      manualAttachment.text.slice(0, 8000),
    );
  } else {
    block.push(
      "Attachment note: The file was attached for context, but no readable text was extracted. Do not invent visual details; ask the customer for any details needed from the attachment.",
    );
  }
  return block;
}

function manualIntakeSourceMetadata() {
  const contact = elements.intakeContact?.value.trim() || "";
  return {
    type: "manual_intake",
    channel: elements.intakeSource?.value || "Manual intake",
    from: contact,
    contact,
    location: elements.intakeLocation?.value.trim() || "",
    timing: elements.intakeTiming?.value.trim() || "",
    attachment: manualAttachment
      ? {
          name: manualAttachment.name,
          format: manualAttachment.format,
          characters: manualAttachment.characters,
          textIncluded: Boolean(manualAttachment.text),
        }
      : null,
  };
}

function parseManualIntakeMessage(value) {
  const text = String(value || "");
  if (!text.startsWith("Manual intake note")) {
    return { message: text };
  }
  const messageMatch = text.match(
    /\nCustomer message:\n([\s\S]*?)(?:\n\nSupporting attachment:\n[\s\S]*)?$/,
  );
  const getLine = (label) => {
    const match = text.match(new RegExp(`^${label}:\\\\s*(.+)$`, "im"));
    return match ? match[1].trim() : "";
  };
  const attachmentMatch = text.match(
    /\nSupporting attachment:\nFile:\s*(.+)$/im,
  );
  const attachment = attachmentMatch ? attachmentMatch[1].trim() : "";
  const parsedMessage = messageMatch ? messageMatch[1].trim() : text;
  return {
    source: getLine("Source"),
    contact: getLine("Customer/contact"),
    location: getLine("Area"),
    timing: getLine("Preferred timing"),
    message:
      /^\(No typed message\./i.test(parsedMessage) && attachment
        ? `Attached file: ${attachment}`
        : parsedMessage,
    attachment,
  };
}

function updateIntakeChecklist() {
  if (!elements.intakeChecklist) return;
  const message = elements.customerMessage?.value.trim() || "";
  const attachmentText = manualAttachment?.text || "";
  const contact = elements.intakeContact?.value.trim() || "";
  const location = elements.intakeLocation?.value.trim() || "";
  const timing = elements.intakeTiming?.value.trim() || "";
  const checks = {
    request: message.length >= 10 || attachmentText.length >= 10,
    contact:
      Boolean(contact) ||
      /(\+?\d[\d\s-]{6,}|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i.test(
        `${message}\n${attachmentText}`,
      ),
    location:
      Boolean(location) ||
      /\b(pretoria|johannesburg|centurion|remote|online|sandton|soweto|midrand|cape town|durban)\b/i.test(
        `${message}\n${attachmentText}`,
      ),
    timing:
      Boolean(timing) ||
      /\b(today|tomorrow|morning|afternoon|evening|friday|monday|tuesday|wednesday|thursday|saturday|sunday|urgent|asap|this week|next week)\b/i.test(
        `${message}\n${attachmentText}`,
      ),
  };

  Object.entries(checks).forEach(([key, ok]) => {
    const item = elements.intakeChecklist.querySelector(
      `[data-check="${key}"]`,
    );
    if (!item) return;
    item.classList.toggle("is-complete", ok);
    const status = item.querySelector("em");
    if (status) status.textContent = ok ? "Ready" : "Missing";
  });
}

async function reviseCurrentDraft() {
  setReviewBusy(true);
  try {
    const response = await requestJson(`/api/jobs/${currentJob.id}/revise`, {
      method: "POST",
      body: { notes: elements.revisionNotes.value },
    });
    currentJob = response.job;
    renderDraft(currentJob);
    elements.revisionNotes.value = "";
    elements.revisionForm.classList.add("hidden");
    await loadAll();
    showToast("Draft revised.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setReviewBusy(false);
  }
}

async function approveCurrentDraft() {
  setReviewBusy(true);
  try {
    const response = await requestJson(`/api/jobs/${currentJob.id}/approve`, {
      method: "POST",
    });
    currentJob = response.job;
    renderDraft(currentJob);
    await loadAll();
    const delivery = currentJob.emailDelivery;
    if (delivery?.sent) {
      showToast(`Quote approved and reply emailed to ${delivery.to}.`);
    } else if (delivery && (delivery.reason || delivery.error)) {
      showToast(
        `Quote approved. Reply not emailed: ${delivery.reason || delivery.error}.`,
      );
    } else {
      showToast("Quote approved.");
    }
  } catch (error) {
    showToast(error.message);
  } finally {
    setReviewBusy(false);
  }
}

// ---- Per-message scheduled send (Workflow Review) ----

function toLocalDatetimeInputValue(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function renderScheduleSendBox(job) {
  const box = elements.scheduleSendBox;
  if (!box) return;
  const sent = Boolean(job?.emailDelivery?.sent);
  box.classList.toggle("hidden", !job || sent);
  if (!job || sent) return;
  const delivery = job.emailDelivery;
  if (elements.scheduleSendStatus) {
    if (delivery?.scheduled && job.scheduledSendAt) {
      elements.scheduleSendStatus.textContent = `Scheduled for ${new Date(job.scheduledSendAt).toLocaleString()}.`;
    } else if (job.status === "approved") {
      elements.scheduleSendStatus.textContent = "Approved; not yet sent.";
    } else {
      elements.scheduleSendStatus.textContent = "Not scheduled.";
    }
  }
  if (elements.scheduleSendAt) {
    elements.scheduleSendAt.value = job.scheduledSendAt
      ? toLocalDatetimeInputValue(job.scheduledSendAt)
      : "";
  }
}

async function applyScheduleSend({ sendNow = false } = {}) {
  if (!currentJob) return;
  let iso = null;
  if (!sendNow) {
    const value = elements.scheduleSendAt?.value || "";
    if (!value) {
      showToast("Pick a date and time, or use Send now.");
      return;
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      showToast("Enter a valid date and time.");
      return;
    }
    iso = date.toISOString();
  }
  setReviewBusy(true);
  try {
    const response = await requestJson(
      `/api/jobs/${currentJob.id}/schedule-send`,
      { method: "POST", body: { scheduledSendAt: iso } },
    );
    currentJob = response.job;
    renderDraft(currentJob);
    await loadAll();
    if (sendNow) {
      const delivery = currentJob.emailDelivery;
      if (delivery?.sent) {
        showToast(`Reply sent to ${delivery.to}.`);
      } else {
        showToast("Scheduled time cleared; the reply sends on approval.");
      }
    } else {
      showToast(`Reply scheduled for ${new Date(iso).toLocaleString()}.`);
    }
  } catch (error) {
    showToast(error.message);
  } finally {
    setReviewBusy(false);
  }
}

async function completeCurrentFollowUp() {
  if (!currentJob) return;
  setReviewBusy(true);
  try {
    const response = await requestJson(`/api/jobs/${currentJob.id}/follow-up`, {
      method: "POST",
      body: { action: "done" },
    });
    currentJob = response.job;
    renderDraft(currentJob);
    await loadAll();
    showToast("Follow-up marked done.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setReviewBusy(false);
  }
}

async function loadJobs() {
  try {
    const { jobs } = await requestJson("/api/jobs");
    jobsCache = jobs;
    renderJobs(jobs);
    renderRequestQueue();
  } catch (error) {
    showToast(error.message);
  }
}

async function loadInbox() {
  try {
    const { messages } = await requestJson("/api/inbox");
    renderInbox(messages);
    renderRequestQueue();
  } catch (error) {
    showToast(error.message);
  }
}

async function loadDeletedInboxMessages() {
  if (!elements.deletedMessageList) return;
  if (deletedInboxMessagesLoading) return;
  deletedInboxMessagesLoading = true;
  deletedInboxMessagesError = "";
  renderDeletedMessageRestore();
  try {
    const response = await requestJson("/api/inbox/deleted");
    deletedInboxMessagesLoaded = true;
    deletedInboxMessages = Array.isArray(response.deletedInboxMessages)
      ? response.deletedInboxMessages
      : [];
    suppressedDeletedMessageIds = Array.isArray(response.suppressedMessageIds)
      ? response.suppressedMessageIds
      : [];
    const availableIds = new Set(
      deletedInboxMessages.map((message) => message.messageId),
    );
    selectedDeletedMessageIds = new Set(
      [...selectedDeletedMessageIds].filter((id) => availableIds.has(id)),
    );
  } catch (error) {
    deletedInboxMessagesLoaded = false;
    deletedInboxMessagesError = error.message;
  } finally {
    deletedInboxMessagesLoading = false;
    renderDeletedMessageRestore();
  }
}

async function handleDeletedRestoreModeChange() {
  const mode = elements.restoreDeletedMode?.value || "selected";
  if (mode !== "selected") {
    selectedDeletedMessageIds.clear();
    await loadDeletedInboxMessages();
    return;
  }
  renderDeletedMessageRestore();
}

function renderDeletedMessageRestore() {
  const mode = elements.restoreDeletedMode?.value || "selected";
  const isLoaded = deletedInboxMessagesLoaded;
  const isLoading = deletedInboxMessagesLoading;
  const manualRefreshMode = mode === "selected";
  const totalRestorable =
    isLoaded && mode === "all"
      ? Math.max(deletedInboxMessages.length, suppressedDeletedMessageIds.length)
      : isLoaded
        ? deletedInboxMessages.length
        : 0;
  const showFrom = mode === "since" || mode === "range";
  const showTo = mode === "before" || mode === "range";
  elements.restoreDeletedFromField?.classList.toggle("hidden", !showFrom);
  elements.restoreDeletedToField?.classList.toggle("hidden", !showTo);
  elements.restoreDeletedAtField?.classList.toggle("hidden", mode !== "at");
  elements.restoreDeletedDayField?.classList.toggle("hidden", mode !== "day");

  if (elements.selectDeletedMessages) {
    const total = deletedInboxMessages.length;
    const selected = deletedInboxMessages.filter((message) =>
      selectedDeletedMessageIds.has(message.messageId),
    ).length;
    elements.selectDeletedMessages.disabled =
      !isLoaded ||
      isLoading ||
      restoreDeletedBusy ||
      total === 0 ||
      mode !== "selected";
    elements.selectDeletedMessages.checked = total > 0 && selected === total;
    elements.selectDeletedMessages.indeterminate =
      selected > 0 && selected < total;
  }

  if (elements.restoreDeletedMessages) {
    elements.restoreDeletedMessages.disabled =
      !isLoaded || isLoading || restoreDeletedBusy || totalRestorable === 0;
    elements.restoreDeletedMessages.classList.toggle(
      "is-busy",
      restoreDeletedBusy,
    );
    elements.restoreDeletedMessages.textContent = restoreDeletedBusy
      ? "Restoring..."
      : "Restore";
  }

  if (elements.refreshDeletedMessages) {
    elements.refreshDeletedMessages.classList.toggle(
      "hidden",
      !manualRefreshMode,
    );
    elements.refreshDeletedMessages.disabled = restoreDeletedBusy || isLoading;
    elements.refreshDeletedMessages.classList.toggle(
      "is-busy",
      restoreDeletedBusy || isLoading,
    );
  }

  if (elements.restoreDeletedState) {
    const selected = selectedDeletedMessageIds.size;
    const previewed = deletedInboxMessages.length;
    const legacyOnly = Math.max(
      0,
      suppressedDeletedMessageIds.length - deletedInboxMessages.length,
    );
    if (isLoading) {
      elements.restoreDeletedState.textContent =
        "Refreshing dismissed messages...";
    } else if (deletedInboxMessagesError) {
      elements.restoreDeletedState.textContent = deletedInboxMessagesError;
    } else if (!isLoaded) {
      elements.restoreDeletedState.textContent =
        manualRefreshMode
          ? "Select Refresh List to load dismissed messages."
          : "Dismissed messages will load automatically for this restore mode.";
    } else if (previewed > 0) {
      elements.restoreDeletedState.textContent = `${previewed} dismissed message${previewed === 1 ? "" : "s"} remembered${legacyOnly ? `, plus ${legacyOnly} older suppressed id${legacyOnly === 1 ? "" : "s"}` : ""}. ${selected} selected.`;
    } else if (suppressedDeletedMessageIds.length > 0) {
      elements.restoreDeletedState.textContent =
        mode === "all"
          ? `${suppressedDeletedMessageIds.length} older dismissed source id${suppressedDeletedMessageIds.length === 1 ? "" : "s"} remembered. Restore will allow the whole dismissed inbox to sync again.`
          : `No previewed dismissed messages. ${suppressedDeletedMessageIds.length} older dismissed source id${suppressedDeletedMessageIds.length === 1 ? "" : "s"} can be restored with Whole dismissed inbox.`;
    } else {
      elements.restoreDeletedState.textContent =
        "No dismissed messages remembered yet.";
    }
  }

  if (!elements.deletedMessageList) return;
  elements.deletedMessageList.replaceChildren();
  if (isLoading) {
    elements.deletedMessageList.append(
      emptyInline("Refreshing dismissed messages..."),
    );
    return;
  }
  if (!isLoaded) {
    elements.deletedMessageList.append(
      emptyInline(
        manualRefreshMode
          ? "Dismissed messages are hidden until you refresh this restore list."
          : "Dismissed messages will appear here automatically for this restore mode.",
      ),
    );
    return;
  }
  if (!deletedInboxMessages.length) {
    const empty = document.createElement("p");
    empty.className = "empty-inline";
    empty.textContent = suppressedDeletedMessageIds.length
      ? "Older dismissed message ids are remembered, but no preview details are available. Use Whole dismissed inbox to allow them to sync again."
      : "Deleted local inbox messages will appear here when QuotePilot can remember their source message ids.";
    elements.deletedMessageList.append(empty);
    return;
  }

  deletedInboxMessages.forEach((message) => {
    const row = document.createElement("label");
    row.className = "restore-message-row";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selectedDeletedMessageIds.has(message.messageId);
    checkbox.disabled = restoreDeletedBusy || mode !== "selected";
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) selectedDeletedMessageIds.add(message.messageId);
      else selectedDeletedMessageIds.delete(message.messageId);
      renderDeletedMessageRestore();
    });

    const body = document.createElement("span");
    body.className = "restore-message-body";
    const title = document.createElement("strong");
    title.textContent = message.subject || "(no subject)";
    const meta = document.createElement("span");
    const received = message.receivedAt
      ? new Date(message.receivedAt).toLocaleString()
      : "unknown received time";
    const deleted = message.deletedAt
      ? new Date(message.deletedAt).toLocaleString()
      : "unknown delete time";
    meta.textContent = `${message.from || "Unknown sender"} - received ${received}; dismissed ${deleted}`;
    body.append(title, meta);
    row.append(checkbox, body);
    elements.deletedMessageList.append(row);
  });
}

function readDeletedRestorePayload() {
  const mode = elements.restoreDeletedMode?.value || "selected";
  if (mode === "all") return { all: true };
  if (mode === "selected") {
    const messageIds = [...selectedDeletedMessageIds];
    if (!messageIds.length)
      throw new Error("Select at least one dismissed message to restore.");
    return { messageIds };
  }
  if (mode === "since") {
    const from = localInputToIso(elements.restoreDeletedFrom?.value);
    if (!from) throw new Error("Choose a from date and time.");
    return { from };
  }
  if (mode === "before") {
    const to = localInputToIso(elements.restoreDeletedTo?.value);
    if (!to) throw new Error("Choose an up-to date and time.");
    return { to };
  }
  if (mode === "range") {
    const from = localInputToIso(elements.restoreDeletedFrom?.value);
    const to = localInputToIso(elements.restoreDeletedTo?.value);
    if (!from || !to) throw new Error("Choose both range dates and times.");
    return { from, to };
  }
  if (mode === "at") {
    const at = localInputToIso(elements.restoreDeletedAt?.value);
    if (!at) throw new Error("Choose the exact minute to restore.");
    return { at };
  }
  if (mode === "day") {
    const onDate = elements.restoreDeletedDay?.value;
    if (!onDate) throw new Error("Choose a calendar date to restore.");
    return { onDate };
  }
  return {};
}

async function restoreDeletedInboxMessages() {
  let payload;
  try {
    payload = readDeletedRestorePayload();
  } catch (error) {
    showToast(error.message);
    return;
  }

  const mode = elements.restoreDeletedMode?.value || "selected";
  const label =
    mode === "all"
      ? "the whole dismissed inbox"
      : mode === "selected"
        ? `${payload.messageIds.length} selected dismissed message${payload.messageIds.length === 1 ? "" : "s"}`
        : "dismissed messages matching this date window";
  if (
    !window.confirm(
      `Restore ${label}? QuotePilot will stop suppressing those source messages and sync again. Only messages still present in the source platform can reappear.`,
    )
  )
    return;

  restoreDeletedBusy = true;
  renderDeletedMessageRestore();
  try {
    const response = await requestJson("/api/inbox/restore", {
      method: "POST",
      body: { ...payload, sync: true },
    });
    deletedInboxMessages = Array.isArray(response.deletedInboxMessages)
      ? response.deletedInboxMessages
      : [];
    suppressedDeletedMessageIds = Array.isArray(response.suppressedMessageIds)
      ? response.suppressedMessageIds
      : [];
    deletedInboxMessagesLoaded = true;
    selectedDeletedMessageIds.clear();
    if (Array.isArray(response.messages)) inboxMessages = response.messages;
    if (Array.isArray(response.jobs)) jobsCache = response.jobs;
    renderInbox(inboxMessages);
    renderJobs(jobsCache);
    renderRequestQueue();
    await loadMetrics();
    const synced = Number(response.sync?.added || 0);
    showToast(
      `${response.restored || 0} dismissed message id${(response.restored || 0) === 1 ? "" : "s"} restored. ${synced} message${synced === 1 ? "" : "s"} re-synced.`,
    );
  } catch (error) {
    showToast(error.message);
  } finally {
    restoreDeletedBusy = false;
    renderDeletedMessageRestore();
  }
}

async function loadMetrics() {
  try {
    const metrics = await requestJson("/api/metrics");
    renderMetrics(metrics);
  } catch (error) {
    showToast(error.message);
  }
}

async function loadAll() {
  await Promise.all([loadJobs(), loadInbox(), loadMetrics()]);
}

function resetDraftReview() {
  currentJob = null;
  elements.emptyDraft?.classList.remove("hidden");
  elements.draftView?.classList.add("hidden");
  setReplyBodyLabel("Customer reply draft");
  if (elements.replyBody) elements.replyBody.value = "";
  elements.deliveryState?.classList.add("hidden");
  updateWorkflowReviewHeader();
  renderReviewActions(null);
}

function setReplyBodyLabel(label) {
  if (elements.replyBodyLabel) elements.replyBodyLabel.textContent = label;
}

async function deleteSelectedJobs() {
  const ids = [...selectedJobIds];
  if (!ids.length) {
    showToast("Select at least one quote to delete.");
    return;
  }
  const label = ids.length === 1 ? "this quote" : `${ids.length} quotes`;
  if (
    !window.confirm(
      `Delete ${label}? Linked inbox messages will be returned to the request queue.`,
    )
  )
    return;
  setJobDeleteBusy(true);
  try {
    const response = await requestJson("/api/jobs", {
      method: "DELETE",
      body: { ids },
    });
    if (currentJob && ids.includes(currentJob.id)) resetDraftReview();
    selectedJobIds.clear();
    await loadAll();
    showToast(
      `${response.deleted || ids.length} quote${(response.deleted || ids.length) === 1 ? "" : "s"} deleted.`,
    );
  } catch (error) {
    showToast(error.message);
  } finally {
    setJobDeleteBusy(false);
  }
}

async function deleteAllQuotes() {
  if (
    !window.confirm(
      "Delete all quote workflows? Linked inbox messages will remain and return to the request queue.",
    )
  )
    return;
  setDataDeleteBusy(true);
  try {
    const response = await requestJson("/api/data", {
      method: "DELETE",
      body: { includeMessages: false },
    });
    selectedJobIds.clear();
    resetDraftReview();
    await loadAll();
    showToast(
      `${response.deletedJobs || 0} quote${(response.deletedJobs || 0) === 1 ? "" : "s"} deleted.`,
    );
  } catch (error) {
    showToast(error.message);
  } finally {
    setDataDeleteBusy(false);
  }
}

async function deleteAllMessages() {
  if (
    !window.confirm(
      "Delete all local inbox messages from QuotePilot? The original messages stay in their source platform, but these same connected messages will not be re-imported.",
    )
  )
    return;
  setDataDeleteBusy(true);
  try {
    const response = await requestJson("/api/inbox", { method: "DELETE" });
    inboxMessages = [];
    selectedInboxIds.clear();
    await loadAll();
    showToast(
      `${response.deletedMessages || 0} message${(response.deletedMessages || 0) === 1 ? "" : "s"} deleted.`,
    );
  } catch (error) {
    showToast(error.message);
  } finally {
    setDataDeleteBusy(false);
  }
}

async function deleteAllQuotesAndMessages() {
  if (
    !window.confirm(
      "Delete all quote workflows and local inbox messages? Original messages stay in their source platform, but these same connected messages will not be re-imported.",
    )
  )
    return;
  setDataDeleteBusy(true);
  try {
    const response = await requestJson("/api/data", {
      method: "DELETE",
      body: { includeMessages: true },
    });
    selectedJobIds.clear();
    selectedInboxIds.clear();
    inboxMessages = [];
    resetDraftReview();
    await loadAll();
    showToast(
      `${response.deletedJobs || 0} quote${(response.deletedJobs || 0) === 1 ? "" : "s"} and ${response.deletedMessages || 0} message${(response.deletedMessages || 0) === 1 ? "" : "s"} deleted.`,
    );
  } catch (error) {
    showToast(error.message);
  } finally {
    setDataDeleteBusy(false);
  }
}

async function deleteSelectedInboxMessages() {
  const ids = [...selectedInboxIds];
  if (!ids.length) {
    showToast("Select at least one inbox message to delete.");
    return;
  }
  if (
    !window.confirm(
      `Delete ${ids.length} local inbox message${ids.length === 1 ? "" : "s"} from QuotePilot? The original messages stay in their source platform and these same connected messages will not be re-imported.`,
    )
  )
    return;
  await deleteInboxMessagesByIds(ids);
}

async function deleteInboxMessagesByIds(ids, button = null) {
  setInboxDeleteBusy(true);
  if (button) {
    button.dataset.originalText = button.textContent;
    button.disabled = true;
    button.textContent = "Deleting...";
  }
  try {
    const response = await requestJson("/api/inbox", {
      method: "DELETE",
      body: { ids },
    });
    ids.forEach((id) => selectedInboxIds.delete(id));
    inboxMessages = Array.isArray(response.messages)
      ? response.messages
      : inboxMessages.filter((message) => !ids.includes(message.id));
    await loadAll();
    showToast(
      `${response.deletedMessages || ids.length} message${(response.deletedMessages || ids.length) === 1 ? "" : "s"} deleted from local inbox.`,
    );
  } catch (error) {
    showToast(error.message);
  } finally {
    if (button?.dataset.originalText) {
      button.textContent = button.dataset.originalText;
      delete button.dataset.originalText;
    }
    if (button) button.disabled = false;
    setInboxDeleteBusy(false);
  }
}

async function refreshAll() {
  const health = await checkHealth();
  if (health?.emailConfigured && emailAutoSyncEnabled) {
    await syncInbox({ silent: false });
    startAutoSync();
  }
  await loadAll();
}

async function convertInboxMessage(id) {
  if (convertingMessageIds.has(id)) return; // already converting; avoid double-submit
  // Record the in-flight conversion in data and re-render so every view (request queue and
  // inbox) shows a persistent "Converting..." status, even across background polls.
  convertingMessageIds.add(id);
  renderRequestQueue();
  renderInbox(inboxMessages);
  setBusy(true, "Converting inbox...");
  try {
    const response = await requestJson(`/api/inbox/${id}/convert`, {
      method: "POST",
      body: {
        businessProfile: elements.businessProfile.value,
        priceBookText: elements.priceBook.value,
        qwenContext: elements.qwenContext?.value || "",
      },
    });
    currentJob = response.job;
    convertingMessageIds.delete(id);
    renderDraft(currentJob);
    await loadAll();
    scrollDraftReviewIntoView();
    showToast("Inbox message converted to quote workflow.");
  } catch (error) {
    convertingMessageIds.delete(id);
    renderRequestQueue();
    renderInbox(inboxMessages);
    showToast(error.message);
  } finally {
    setBusy(false);
  }
}

function renderDraft(job) {
  const draft = job.draft;
  const run = job.agentRun || {};
  const risk = draft.riskAssessment || {};
  const serviceOrder = draft.serviceOrder || {};
  const intake = parseManualIntakeMessage(job.customerMessage);
  elements.emptyDraft.classList.add("hidden");
  elements.draftView.classList.remove("hidden");
  setReplyBodyLabel("Customer reply draft");
  elements.customerMessage.value =
    intake.message || elements.customerMessage.value;
  if (intake.source && elements.intakeSource)
    elements.intakeSource.value = intake.source;
  if (elements.intakeContact)
    elements.intakeContact.value =
      intake.contact || elements.intakeContact.value;
  if (elements.intakeLocation)
    elements.intakeLocation.value =
      intake.location || elements.intakeLocation.value;
  if (elements.intakeTiming)
    elements.intakeTiming.value = intake.timing || elements.intakeTiming.value;
  updateIntakeChecklist();
  elements.businessProfile.value =
    job.businessProfile || elements.businessProfile.value;
  elements.priceBook.value = job.priceBookText || elements.priceBook.value;
  updateWorkflowReviewHeader(job);
  renderScheduleSendBox(job);
  elements.jobCategory.textContent = draft.job.category;
  elements.jobUrgency.textContent = draft.job.urgency;
  elements.quoteSubtotal.textContent = formatMoney(
    draft.quote.subtotal,
    draft.quote.currency,
  );
  elements.automationScore.textContent = Number.isFinite(run.automationScore)
    ? `${run.automationScore}%`
    : "Pending";
  elements.riskLevel.textContent = labelize(
    risk.riskLevel || run.safetyGate?.riskLevel || "medium",
  );
  elements.serviceReadiness.textContent = labelize(
    serviceOrder.dispatchReadiness || "blocked",
  );
  elements.agentState.textContent = labelize(
    run.finalState ||
      draft.autopilotWorkflow?.completionState ||
      "needs_human_review",
  );
  elements.jobSummary.textContent = draft.job.summary;
  renderReplyState(job, draft);
  renderReviewActions(job);
  renderQuoteReadiness(job.quoteReadiness);
  renderFollowUp(job.followUp, job.status);

  renderWorkflow(run.steps || draft.autopilotWorkflow?.steps || []);
  renderTools(run.tools || draft.toolResults || []);

  elements.missingDetails.replaceChildren();
  const missing = draft.missingDetails.length
    ? draft.missingDetails
    : ["No missing details flagged."];
  missing.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    elements.missingDetails.append(li);
  });

  renderList(
    elements.riskBlockers,
    risk.blockers || run.safetyGate?.blockers || draft.missingDetails,
    "No blockers flagged.",
  );
  renderChecks(elements.policyChecks, risk.policyChecks || []);

  elements.lineItems.replaceChildren();
  draft.quote.lineItems.forEach((item) => {
    const row = document.createElement("div");
    row.className = "line-item";

    const left = document.createElement("div");
    const label = document.createElement("strong");
    label.textContent = item.label;
    const basis = document.createElement("span");
    basis.textContent = item.basis;
    left.append(label, basis);

    // Show the quantity x unit-price math so a multi-unit line total is not mistaken for a unit rate.
    const quantity = Number(item.quantity) || 1;
    if (quantity > 1) {
      const breakdown = document.createElement("span");
      breakdown.className = "line-item-breakdown";
      breakdown.textContent = `${quantity} x ${formatMoney(item.unitPrice, draft.quote.currency)}`;
      left.append(breakdown);
    }

    const price = document.createElement("strong");
    price.textContent = formatMoney(item.total, draft.quote.currency);
    row.append(left, price);
    elements.lineItems.append(row);
  });

  renderList(
    elements.followUpQuestions,
    draft.followUpQuestions || [],
    "No follow-up questions needed.",
  );
  const approvalComplete = job.status === "approved";
  renderChecks(
    elements.approvalChecklist,
    (draft.approvalChecklist || []).map((item) => ({
      check: item,
      status: approvalComplete ? "pass" : "pending",
      reason: approvalComplete
        ? job.approvalMode === "auto"
          ? job.autoReply?.mode === "always"
            ? "Always auto-send mode sent this reply."
            : "Guarded auto-send gates passed."
          : "Approved by the reviewer."
        : "Reviewer should confirm this.",
    })),
  );
  renderList(
    elements.memoryFacts,
    draft.memoryUpdate?.factsToRemember || [],
    "No new memory facts proposed.",
  );
}

function renderExternalReplyWorkflow(message) {
  const externalReply = message?.externalReply || {};
  const actualReplyBody = String(externalReply.body || "").trim();
  const replyBody =
    actualReplyBody ||
    "QuotePilot found a sent reply for this request, but the sent-message body is not saved in this local record yet. Run inbox sync again to refresh sent-mail evidence when the source connector can provide it.";
  currentJob = null;

  elements.emptyDraft?.classList.add("hidden");
  elements.draftView?.classList.remove("hidden");
  elements.revisionForm?.classList.add("hidden");
  renderScheduleSendBox(null);

  if (elements.reviewTitle) elements.reviewTitle.textContent = "Sent Reply";
  if (elements.reviewSubtitle) {
    elements.reviewSubtitle.textContent =
      "This request was answered outside QuotePilot. Review the inbound message, sent-mail match, and delivery evidence.";
  }
  if (elements.draftStatus) elements.draftStatus.textContent = "Answered";

  if (elements.jobCategory)
    elements.jobCategory.textContent = inboxChannelLabel(message);
  if (elements.jobUrgency) elements.jobUrgency.textContent = "Answered";
  if (elements.quoteSubtotal) elements.quoteSubtotal.textContent = "-";
  if (elements.automationScore) elements.automationScore.textContent = "N/A";
  if (elements.riskLevel) elements.riskLevel.textContent = "Matched";
  if (elements.serviceReadiness)
    elements.serviceReadiness.textContent = "Already answered";
  if (elements.agentState) elements.agentState.textContent = "External reply";
  if (elements.jobSummary) {
    elements.jobSummary.textContent =
      summarizeText(message?.body || "", 500) || "No inbound message body saved.";
  }

  renderQuoteReadiness({
    state: "ready_to_quote",
    label: "Already answered",
    score: 100,
    reasons: ["A sent-mail reply was matched to this inbound request."],
    nextAction:
      "No conversion is needed unless the operator wants to create a new workflow manually.",
  });
  renderFollowUp(
    {
      status: "done",
      label: "Answered",
      dueAt: null,
      body: "",
      nextAction: "No follow-up is scheduled for this external reply record.",
    },
    "approved",
  );

  const receivedAt = message?.receivedAt
    ? new Date(message.receivedAt).toLocaleString()
    : "an unknown time";
  const sentAt = externalReply.at
    ? new Date(externalReply.at).toLocaleString()
    : "an unknown time";
  const matchedBy = externalReplyMatchLabel(externalReply.matchedBy);
  renderWorkflow([
    {
      name: "Inbound request received",
      status: "completed",
      summary: `${message?.from || "Unknown sender"} sent "${message?.subject || "(no subject)"}" on ${receivedAt}.`,
    },
    {
      name: "Sent reply matched",
      status: "completed",
      summary: `A sent-mail reply was found at ${sentAt}${matchedBy ? `, matched by ${matchedBy}` : ""}.`,
    },
    {
      name: "Quote workflow skipped",
      status: "completed",
      summary:
        "QuotePilot did not show Convert to Workflow because the request already has reply evidence.",
    },
  ]);
  renderTools([
    {
      tool: "sent mail reconciliation",
      status: "completed",
      output: `Matched against the connected sender's sent mailbox${matchedBy ? ` by ${matchedBy}` : ""}.`,
    },
  ]);

  renderList(
    elements.missingDetails,
    [],
    "No missing details were assessed because this was not converted into a quote.",
  );
  renderList(
    elements.riskBlockers,
    [],
    "No risk blockers were assessed because this reply was sent outside QuotePilot.",
  );
  renderChecks(elements.policyChecks, [
    {
      check: "Duplicate-answer protection",
      status: "pass",
      reason:
        "Convert to Workflow is hidden so the same customer request is not answered twice.",
    },
    {
      check: "Qwen credit protection",
      status: "pass",
      reason:
        "Sent-mail reconciliation is deterministic and does not call Qwen.",
    },
  ]);
  elements.lineItems?.replaceChildren(
    emptyInline("No quote items were created for this external reply record."),
  );
  renderList(
    elements.followUpQuestions,
    [],
    "No follow-up questions were generated.",
  );
  renderChecks(elements.approvalChecklist, [
    {
      check: "Reply found in sent mailbox",
      status: "pass",
      reason:
        "The request is treated as answered based on source-mailbox evidence.",
    },
  ]);
  renderList(
    elements.memoryFacts,
    [],
    "No customer memory updates were created for this external reply record.",
  );

  elements.replyDraftPanel?.classList.remove("hidden");
  setReplyBodyLabel("Sent customer reply");
  if (elements.replyBody) elements.replyBody.value = replyBody;
  elements.deliveryState?.classList.remove("hidden");
  if (elements.deliveryTitle)
    elements.deliveryTitle.textContent = "Reply found in sent mailbox";
  if (elements.deliveryDetail) {
    elements.deliveryDetail.textContent =
      "QuotePilot matched this inbound request to a sent reply, so the request stays answered instead of being converted again.";
  }
  if (elements.deliveryMeta) {
    const parts = [
      externalReply.at ? `Sent ${sentAt}` : "",
      externalReply.to ? `To ${externalReply.to}` : "",
      externalReply.subject ? `Subject: ${externalReply.subject}` : "",
      matchedBy ? `Matched by ${matchedBy}` : "",
    ].filter(Boolean);
    elements.deliveryMeta.textContent =
      parts.join(". ") || "Sent-mail match details are limited.";
  }

  renderReviewActions(null);
  if (elements.copyReply) elements.copyReply.disabled = !actualReplyBody;
  if (elements.exportPacket) elements.exportPacket.disabled = true;
  if (elements.approveDraft) {
    elements.approveDraft.disabled = true;
    elements.approveDraft.textContent = "Answered";
  }
  if (elements.reviseToggle) elements.reviseToggle.disabled = true;
}

function updateWorkflowReviewHeader(job = null) {
  if (!job) {
    if (elements.reviewTitle)
      elements.reviewTitle.textContent = "Workflow Review";
    if (elements.reviewSubtitle) {
      elements.reviewSubtitle.textContent =
        "Open or create a quote workflow to review the reply, evidence, and delivery status.";
    }
    if (elements.draftStatus) elements.draftStatus.textContent = "No workflow";
    return;
  }

  const sent = Boolean(job.emailDelivery?.sent);
  const approved = job.status === "approved";
  const autoApproved = job.approvalMode === "auto" || job.autoReply?.applied;
  if (sent) {
    if (elements.reviewTitle)
      elements.reviewTitle.textContent = autoApproved
        ? "Auto-sent Reply"
        : "Sent Reply";
    if (elements.reviewSubtitle) {
      elements.reviewSubtitle.textContent =
        "This reply has already been emailed. Review the final record, quote evidence, and delivery details.";
    }
    if (elements.draftStatus)
      elements.draftStatus.textContent = autoApproved ? "Auto-sent" : "Sent";
    return;
  }

  if (approved) {
    if (elements.reviewTitle)
      elements.reviewTitle.textContent = "Approved Reply";
    if (elements.reviewSubtitle) {
      elements.reviewSubtitle.textContent =
        "This quote is approved. Review the record and delivery state.";
    }
    if (elements.draftStatus) elements.draftStatus.textContent = "Approved";
    return;
  }

  if (elements.reviewTitle) elements.reviewTitle.textContent = "Draft Review";
  if (elements.reviewSubtitle)
    elements.reviewSubtitle.textContent =
      "Approve only after the estimate and wording look right.";
  if (elements.draftStatus) elements.draftStatus.textContent = "Needs review";
}

function renderReplyState(job, draft) {
  const approved = job.status === "approved";
  const sent = Boolean(job.emailDelivery?.sent);
  elements.replyDraftPanel?.classList.toggle("hidden", approved && !sent);
  elements.deliveryState?.classList.toggle("hidden", !approved);

  if (!approved) {
    setReplyBodyLabel("Customer reply draft");
    if (elements.replyBody) elements.replyBody.value = draft.reply?.body || "";
    if (elements.deliveryTitle) elements.deliveryTitle.textContent = "";
    if (elements.deliveryDetail) elements.deliveryDetail.textContent = "";
    if (elements.deliveryMeta) elements.deliveryMeta.textContent = "";
    return;
  }

  setReplyBodyLabel(sent ? "Sent customer reply" : "Customer reply draft");
  if (elements.replyBody) {
    elements.replyBody.value = sent ? draft.reply?.body || "" : "";
  }
  elements.revisionForm?.classList.add("hidden");

  const delivery = job.emailDelivery || {};
  const autoApproved = job.approvalMode === "auto" || job.autoReply?.applied;
  if (delivery.sent) {
    if (elements.deliveryTitle)
      elements.deliveryTitle.textContent = autoApproved
        ? "Reply auto-sent"
        : "Reply sent";
    if (elements.deliveryDetail)
      elements.deliveryDetail.textContent = `The approved reply was emailed to ${delivery.to}.`;
    if (elements.deliveryMeta) {
      const sentAt = delivery.at ? new Date(delivery.at).toLocaleString() : "";
      elements.deliveryMeta.textContent = sentAt
        ? `Sent ${sentAt}.`
        : "Email delivery completed.";
    }
    return;
  }

  if (elements.deliveryTitle)
    elements.deliveryTitle.textContent = autoApproved
      ? "Auto-approved, not sent"
      : "Quote approved";
  if (elements.deliveryDetail) {
    elements.deliveryDetail.textContent =
      delivery.reason || delivery.error
        ? `The quote is approved, but email was not sent: ${delivery.reason || delivery.error}.`
        : "The quote is approved. Email delivery has not been completed in QuotePilot.";
  }
  if (elements.deliveryMeta) {
    const approvedAt = job.approvedAt
      ? new Date(job.approvedAt).toLocaleString()
      : "";
    elements.deliveryMeta.textContent = approvedAt
      ? `Approved ${approvedAt}.`
      : "Approved.";
  }
}

function renderReviewActions(job = currentJob, isBusy = false) {
  const hasJob = Boolean(job);
  const approved = job?.status === "approved";
  const sent = Boolean(job?.emailDelivery?.sent);
  const canCopyReply =
    hasJob && (!approved || sent) && Boolean(job?.draft?.reply?.body);
  if (elements.approveDraft) {
    elements.approveDraft.disabled = isBusy || approved || !hasJob;
    elements.approveDraft.classList.toggle("is-busy", isBusy && !approved);
    elements.approveDraft.textContent = approved ? "Approved" : "Approve";
  }
  if (elements.copyReply) {
    elements.copyReply.disabled = isBusy || !canCopyReply;
    elements.copyReply.classList.toggle("is-busy", isBusy && !approved);
  }
  if (elements.reviseToggle) {
    elements.reviseToggle.disabled = isBusy || approved || !hasJob;
    elements.reviseToggle.classList.toggle("is-busy", isBusy && !approved);
  }
  if (elements.exportPacket) {
    elements.exportPacket.disabled = isBusy || !job;
    elements.exportPacket.classList.toggle("is-busy", isBusy);
  }
}

function renderQuoteReadiness(readiness = {}) {
  const state = readiness.state || "unknown";
  elements.quoteReadinessCard?.classList.remove(
    "is-ready",
    "is-warning",
    "is-blocked",
  );
  elements.quoteReadinessCard?.classList.add(
    state === "ready_to_quote"
      ? "is-ready"
      : state === "blocked"
        ? "is-blocked"
        : "is-warning",
  );
  if (elements.quoteReadinessLabel) {
    elements.quoteReadinessLabel.textContent =
      readiness.label || labelize(state);
  }
  if (elements.quoteReadinessScore) {
    const score = Number.isFinite(readiness.score) ? readiness.score : 0;
    elements.quoteReadinessScore.textContent = `${score}/100 readiness`;
  }
  renderList(
    elements.quoteReadinessReasons,
    readiness.reasons || [],
    "No readiness evidence yet.",
  );
  if (elements.quoteReadinessNext) {
    elements.quoteReadinessNext.textContent =
      readiness.nextAction || "Review the draft before approving.";
  }
}

function renderFollowUp(followUp = {}, jobStatus = "needs_review") {
  const status = followUp.status || "waiting_for_approval";
  elements.followUpCard?.classList.remove(
    "is-ready",
    "is-warning",
    "is-blocked",
  );
  elements.followUpCard?.classList.add(
    status === "done"
      ? "is-ready"
      : status === "due"
        ? "is-warning"
        : status === "waiting_for_approval"
          ? "is-blocked"
          : "is-ready",
  );
  if (elements.followUpStatus) {
    elements.followUpStatus.textContent = followUp.label || labelize(status);
  }
  if (elements.followUpDue) {
    elements.followUpDue.textContent = followUp.dueAt
      ? `Due ${new Date(followUp.dueAt).toLocaleString()}`
      : "No follow-up scheduled.";
  }
  if (elements.followUpMessage) {
    elements.followUpMessage.value = followUp.body || "";
  }
  if (elements.followUpNext) {
    elements.followUpNext.textContent =
      followUp.nextAction || "Approve a quote before follow-up begins.";
  }
  const canUseFollowUp =
    jobStatus === "approved" && Boolean(followUp.body) && status !== "done";
  if (elements.copyFollowUp) elements.copyFollowUp.disabled = !canUseFollowUp;
  if (elements.completeFollowUp)
    elements.completeFollowUp.disabled = !canUseFollowUp;
}

function messageSearchText(message) {
  const triage = getMessageTriage(message);
  return [
    message.from,
    message.subject,
    message.body,
    message.externalReply?.subject,
    message.externalReply?.body,
    message.status,
    message.channel,
    triage.label,
    triage.category,
    triage.reason,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function messageMatchesSearch(message, query) {
  const cleanQuery = String(query || "").trim().toLowerCase();
  if (!cleanQuery) return true;
  return cleanQuery
    .split(/\s+/)
    .every((term) => messageSearchText(message).includes(term));
}

function compareText(a, b) {
  return String(a || "").localeCompare(String(b || ""), undefined, {
    sensitivity: "base",
  });
}

function receivedTime(message) {
  const time = new Date(message?.receivedAt || 0).getTime();
  return Number.isFinite(time) ? time : 0;
}

function sentOrReceivedTime(message) {
  const job = getLinkedJob(message);
  const stamp =
    job?.emailDelivery?.at ||
    job?.approvedAt ||
    message.externalReply?.at ||
    message.answeredAt ||
    message.receivedAt;
  const time = new Date(stamp || 0).getTime();
  return Number.isFinite(time) ? time : 0;
}

function sortRequestMessages(messages, sortMode = requestQueueSort) {
  const mode = String(sortMode || "default");
  return messages.slice().sort((a, b) => {
    const aAnswered = isMessageAnswered(a);
    const bAnswered = isMessageAnswered(b);
    if (aAnswered !== bAnswered) return aAnswered ? 1 : -1;
    if (mode === "newest") return receivedTime(b) - receivedTime(a);
    if (mode === "oldest") return receivedTime(a) - receivedTime(b);
    if (mode === "sender")
      return compareText(a.from, b.from) || receivedTime(a) - receivedTime(b);
    if (mode === "subject")
      return (
        compareText(a.subject, b.subject) || receivedTime(a) - receivedTime(b)
      );
    if (aAnswered && bAnswered)
      return sentOrReceivedTime(b) - sentOrReceivedTime(a);
    return receivedTime(a) - receivedTime(b);
  });
}

function getVisibleRequestMessages() {
  return sortRequestMessages(
    getElectronicRequestsForQueue().filter((message) =>
      messageMatchesSearch(message, requestQueueSearch),
    ),
  );
}

function sortInboxMessages(messages, sortMode = inboxSort) {
  const mode = String(sortMode || "default");
  return messages.slice().sort((a, b) => {
    if (mode === "oldest") return receivedTime(a) - receivedTime(b);
    if (mode === "sender")
      return compareText(a.from, b.from) || receivedTime(b) - receivedTime(a);
    if (mode === "subject")
      return (
        compareText(a.subject, b.subject) || receivedTime(b) - receivedTime(a)
      );
    return receivedTime(b) - receivedTime(a);
  });
}

function getVisibleInboxMessages(messages = inboxMessages) {
  return sortInboxMessages(
    filterInboxMessages(messages).filter((message) =>
      messageMatchesSearch(message, inboxSearch),
    ),
  );
}

function requestQueueOrderLabel(sortMode = requestQueueSort) {
  const mode = String(sortMode || "default");
  if (mode === "newest") return "unanswered newest first";
  if (mode === "sender") return "unanswered sorted by sender";
  if (mode === "subject") return "unanswered sorted by subject";
  return "unanswered oldest first";
}

function requestQueueDateNote(messages, sortMode = requestQueueSort) {
  const mode = String(sortMode || "default");
  if (mode !== "newest" && mode !== "oldest" && mode !== "default") return "";
  const firstUnanswered = sortRequestMessages(
    messages.filter((message) => !isMessageAnswered(message)),
    mode,
  )[0];
  if (!firstUnanswered?.receivedAt) return "";
  const label = mode === "newest" ? "newest received" : "oldest received";
  return ` - ${label} ${new Date(firstUnanswered.receivedAt).toLocaleString()}`;
}

function requestQueueRankLabel(message, index) {
  if (isMessageAnswered(message)) return "Sent";
  if (index !== 0) return "Next";
  if (requestQueueSort === "newest") return "Newest";
  if (requestQueueSort === "sender" || requestQueueSort === "subject")
    return "First";
  return "Oldest";
}

function renderRequestQueue() {
  if (!elements.requestQueueList) return;
  const allRequests = getElectronicRequestsForQueue();
  const requests = getVisibleRequestMessages();
  const unansweredCount = allRequests.filter(
    (message) => !isMessageAnswered(message),
  ).length;
  const answeredCount = allRequests.length - unansweredCount;
  elements.requestQueueList.replaceChildren();
  if (elements.requestQueueSummary) {
    const orderLabel = requestQueueOrderLabel();
    const dateNote = requestQueueDateNote(allRequests);
    const defaultSummary = unansweredCount
      ? `${unansweredCount} unanswered electronic request(s), ${orderLabel}${dateNote}.${answeredCount ? ` ${answeredCount} answered shown below.` : ""}`
      : answeredCount
        ? `No unanswered electronic requests. ${answeredCount} answered request(s) shown below.`
        : "No unanswered electronic service requests. Manual intake is ready on its own tab.";
    elements.requestQueueSummary.textContent =
      requestQueueSearch || requestQueueSort !== "default"
        ? `${requests.length} shown from ${allRequests.length} electronic request(s). ${defaultSummary}`
        : defaultSummary;
  }

  if (!requests.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state request-empty";
    empty.innerHTML = allRequests.length
      ? "<strong>No matching electronic requests</strong><p>Adjust the search or sort controls to see more requests.</p>"
      : "<strong>Standing by for customer requests</strong><p>New service requests from connected inbox adapters appear here before manual intake.</p>";
    elements.requestQueueList.append(empty);
    return;
  }

  requests.forEach((message, index) => {
    const linkedJob = getLinkedJob(message);
    const status = requestQueueStatus(message, linkedJob);
    const alwaysState = getAlwaysRequestState(message);
    const answered = isMessageAnswered(message);
    const card = document.createElement("article");
    card.className = "request-card";
    if (answered) card.classList.add("is-answered");
    if (alwaysState?.kind === "processing")
      card.classList.add("is-autopilot-processing");

    const rank = document.createElement("div");
    rank.className = "request-rank";
    const rankNumber = document.createElement("strong");
    rankNumber.textContent = String(index + 1);
    const rankLabel = document.createElement("span");
    rankLabel.textContent = requestQueueRankLabel(message, index);
    rank.append(rankNumber, rankLabel);

    const content = document.createElement("div");
    const top = document.createElement("div");
    top.className = "request-topline";
    const title = document.createElement("h4");
    title.textContent = message.subject || "Untitled request";
    const chip = document.createElement("span");
    chip.className = `status-chip ${status.className}`;
    chip.textContent = status.label;
    const sourceChip = document.createElement("span");
    sourceChip.className = "status-chip is-muted";
    sourceChip.textContent = inboxChannelLabel(message);
    sourceChip.title = inboxChannelTitle(message);
    top.append(title, sourceChip, chip);

    const meta = document.createElement("p");
    meta.className = "inbox-meta";
    meta.textContent = `${message.from || "Unknown sender"} - ${new Date(message.receivedAt).toLocaleString()}`;

    const body = document.createElement("p");
    body.textContent = summarizeText(message.body || "", 240);
    content.append(top, meta, body);

    const actions = document.createElement("div");
    actions.className = "request-actions";
    const action = document.createElement("button");
    action.className = alwaysState
      ? "secondary-button"
      : message.status === "converted" || answered
        ? "secondary-button"
        : "primary-button";
    action.type = "button";
    if (alwaysState) {
      action.textContent = alwaysState.actionLabel;
      action.disabled = alwaysState.kind === "processing";
      action.classList.toggle("is-busy", alwaysState.kind === "processing");
      action.setAttribute(
        "aria-busy",
        alwaysState.kind === "processing" ? "true" : "false",
      );
      action.title = alwaysState.title;
      action.addEventListener("click", () => retryAlwaysAutopilot(message));
    } else if (
      convertingMessageIds.has(message.id) &&
      message.status !== "converted"
    ) {
      action.textContent = "Converting...";
      action.disabled = true;
      action.classList.add("is-busy");
      action.setAttribute("aria-busy", "true");
      action.title = "Converting this message into a workflow...";
    } else if (answered && !linkedJob) {
      action.textContent = "View Sent Reply";
      action.title =
        message.externalReply?.matchedBy === "subject_and_recipient"
          ? "Matched a reply in the sent mailbox by subject and recipient."
          : "Matched a reply in the sent mailbox by Message-ID.";
      action.addEventListener("click", () => {
        renderExternalReplyWorkflow(message);
        scrollDraftReviewIntoView();
      });
    } else {
      action.textContent = linkedJob?.emailDelivery?.sent
        ? "Open Sent Reply"
        : message.status === "converted"
          ? "Open Workflow"
          : "Convert to Workflow";
      action.addEventListener("click", () =>
        handleRequestQueueAction(message, action),
      );
    }
    actions.append(action);

    card.append(rank, content, actions);
    elements.requestQueueList.append(card);
  });
  queueAlwaysAutopilotIfNeeded(allRequests);
}

function getElectronicRequestsForQueue() {
  return sortRequestMessages(
    inboxMessages.filter((message) => isActionableMessage(message)),
    "default",
  );
}

function getLinkedJob(message) {
  if (!message.convertedJobId) return null;
  return jobsCache.find((job) => job.id === message.convertedJobId) || null;
}

function isMessageAnswered(message) {
  if (message?.answeredExternally || message?.status === "answered")
    return true;
  if (message.status !== "converted") return false;
  const job = getLinkedJob(message);
  return Boolean(job?.emailDelivery?.sent);
}

function externalReplyMatchLabel(value) {
  const key = String(value || "");
  if (key === "message_id") return "Message-ID";
  if (key === "subject_and_recipient") return "subject and recipient";
  return key ? labelize(key) : "";
}

function requestQueueStatus(message, linkedJob) {
  const alwaysState = getAlwaysRequestState(message);
  if (alwaysState) {
    return { label: alwaysState.statusLabel, className: alwaysState.className };
  }
  if (message?.answeredExternally || message?.status === "answered") {
    return { label: "Answered", className: "is-good" };
  }
  if (convertingMessageIds.has(message.id) && message.status !== "converted") {
    return { label: "Converting...", className: "is-warn" };
  }
  if (message.status !== "converted") {
    return { label: "Waiting to convert", className: "is-warn" };
  }
  if (!linkedJob) {
    return { label: "Workflow linked", className: "is-warn" };
  }
  if (linkedJob.status === "approved" && linkedJob.emailDelivery?.sent) {
    return {
      label: linkedJob.approvalMode === "auto" ? "Auto-sent" : "Answered",
      className: "is-good",
    };
  }
  if (linkedJob.status === "approved") {
    return { label: "Approved, not sent", className: "is-warn" };
  }
  return { label: "Workflow open", className: "is-warn" };
}

function isPendingAlwaysRequest(message) {
  return (
    autoReplyMode === "always" &&
    !isMessageAnswered(message) &&
    message.status !== "converted" &&
    isActionableMessage(message)
  );
}

function getPendingAlwaysRequestIds() {
  return inboxMessages
    .filter((message) => isPendingAlwaysRequest(message))
    .map((message) => message.id);
}

function getAlwaysRequestState(message) {
  if (!isPendingAlwaysRequest(message)) return null;
  const issue = alwaysAutopilotIssues.get(message.id);
  if (issue && !alwaysProcessingRequestIds.has(message.id)) {
    return {
      kind: "issue",
      statusLabel: "Autopilot issue",
      actionLabel: "Retry Autopilot",
      className: "is-bad",
      title: issue,
    };
  }
  return {
    kind: "processing",
    statusLabel: "Autopilot processing",
    actionLabel: "Processing...",
    className: "is-warn",
    title: "Always mode is converting this request into a workflow.",
  };
}

function queueAlwaysAutopilotIfNeeded(
  requests = getElectronicRequestsForQueue(),
) {
  if (
    autoReplyMode !== "always" ||
    autopilotRunInFlight ||
    alwaysAutopilotScheduled
  )
    return;
  const now = Date.now();
  const shouldRun = requests.some((message) => {
    if (
      !isPendingAlwaysRequest(message) ||
      alwaysAutopilotIssues.has(message.id)
    )
      return false;
    const lastAttempt = alwaysAutopilotAttemptedAt.get(message.id) || 0;
    return now - lastAttempt > ALWAYS_AUTOPILOT_RETRY_MS;
  });
  if (!shouldRun) return;
  alwaysAutopilotScheduled = true;
  window.setTimeout(async () => {
    alwaysAutopilotScheduled = false;
    await runAlwaysAutopilot({ silent: false });
  }, 0);
}

function reconcileAlwaysAutopilotResults(autoRun, pendingIds = []) {
  const results = Array.isArray(autoRun?.results) ? autoRun.results : [];
  const resultByMessageId = new Map(
    results.map((result) => [result.messageId, result]),
  );
  pendingIds.forEach((id) => {
    const result = resultByMessageId.get(id);
    const message = inboxMessages.find((item) => item.id === id);
    if (message?.status === "converted" || result?.sent) {
      alwaysAutopilotIssues.delete(id);
      return;
    }
    if (result?.status === "skipped" && !result.sent) {
      alwaysAutopilotIssues.set(
        id,
        result.reason || "Autopilot skipped this request.",
      );
      return;
    }
    if (!result && message?.status !== "converted") {
      alwaysAutopilotIssues.set(
        id,
        "Autopilot did not complete this request. Retry when ready.",
      );
    }
  });
}

async function retryAlwaysAutopilot(message) {
  if (!message?.id || autoReplyMode !== "always") return;
  alwaysAutopilotIssues.delete(message.id);
  alwaysAutopilotAttemptedAt.delete(message.id);
  renderRequestQueue();
  await runAlwaysAutopilot({ silent: false });
}

async function handleRequestQueueAction(message) {
  if (isMessageAnswered(message) && !getLinkedJob(message)) {
    renderExternalReplyWorkflow(message);
    scrollDraftReviewIntoView();
    return;
  }
  if (message.status !== "converted") {
    await convertInboxMessage(message.id);
    scrollDraftReviewIntoView();
    return;
  }
  let job = getLinkedJob(message);
  if (!job && message.convertedJobId) {
    const { jobs } = await requestJson("/api/jobs");
    jobsCache = jobs;
    job = getLinkedJob(message);
  }
  if (!job) {
    showToast("Linked workflow could not be found.");
    return;
  }
  currentJob = job;
  renderDraft(job);
  scrollDraftReviewIntoView();
}

function renderJobs(jobs) {
  elements.jobList.replaceChildren();
  const liveIds = new Set(jobs.map((job) => job.id));
  selectedJobIds = new Set([...selectedJobIds].filter((id) => liveIds.has(id)));
  renderJobSelectionControls(jobs);
  if (!jobs.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML =
      "<strong>No workflow history yet</strong><p>Converted requests, approved replies, and sent records appear here.</p>";
    elements.jobList.append(empty);
    return;
  }

  jobs.forEach((job) => {
    const card = document.createElement("article");
    card.className = "job-card";

    const selectLabel = document.createElement("label");
    selectLabel.className = "selection-control job-select-control";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selectedJobIds.has(job.id);
    checkbox.setAttribute(
      "aria-label",
      `Select ${job.draft?.job?.summary || "quote"}`,
    );
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        selectedJobIds.add(job.id);
      } else {
        selectedJobIds.delete(job.id);
      }
      renderJobSelectionControls(jobsCache);
    });
    const selectText = document.createElement("span");
    selectText.textContent = "Select";
    selectLabel.append(checkbox, selectText);

    const content = document.createElement("div");
    const title = document.createElement("h4");
    title.textContent = job.draft?.job?.summary || "Untitled job";
    const meta = document.createElement("p");
    meta.textContent = `${job.status} - ${formatMoney(job.draft?.quote?.subtotal || 0, job.draft?.quote?.currency || "ZAR")} - ${new Date(job.createdAt).toLocaleString()}`;
    content.append(title, meta);
    if (
      job.emailDelivery?.scheduled &&
      job.scheduledSendAt &&
      !job.emailDelivery?.sent
    ) {
      const badge = document.createElement("p");
      badge.className = "job-scheduled-badge";
      badge.textContent = `Reply scheduled to send ${formatRelativeSendTime(job.scheduledSendAt)}`;
      content.append(badge);
    }

    const button = document.createElement("button");
    button.className = "secondary-button";
    button.type = "button";
    button.textContent = "Open";
    button.addEventListener("click", () => {
      currentJob = job;
      renderDraft(job);
      scrollDraftReviewIntoView();
    });

    card.append(selectLabel, content, button);
    elements.jobList.append(card);
  });
}

// Friendly relative time for a scheduled/held send, e.g. "in 25 min" or "in 2h 5m".
function formatRelativeSendTime(iso) {
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return "soon";
  const diffMs = target - Date.now();
  if (diffMs <= 0) return "now";
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `in ${mins} min`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) return `in ${hrs}h${remMins ? ` ${remMins}m` : ""}`;
  const days = Math.floor(hrs / 24);
  return `in ${days}d ${hrs % 24}h`;
}

function renderJobSelectionControls(jobs = jobsCache) {
  const total = jobs.length;
  const selected = selectedJobIds.size;
  if (elements.selectAllJobs) {
    elements.selectAllJobs.disabled = total === 0;
    elements.selectAllJobs.checked = total > 0 && selected === total;
    elements.selectAllJobs.indeterminate = selected > 0 && selected < total;
  }
  if (elements.deleteSelectedJobs) {
    elements.deleteSelectedJobs.disabled = selected === 0;
  }
  if (elements.jobSelectionSummary) {
    elements.jobSelectionSummary.textContent = selected
      ? `${selected} of ${total} quote${total === 1 ? "" : "s"} selected`
      : total
        ? "No quotes selected"
        : "No quotes available";
  }
}

function renderInbox(messages) {
  if (Array.isArray(messages)) {
    inboxMessages = messages;
  }

  elements.inboxList.replaceChildren();
  const liveIds = new Set(inboxMessages.map((message) => message.id));
  selectedInboxIds = new Set(
    [...selectedInboxIds].filter((id) => liveIds.has(id)),
  );
  const counts = getInboxCounts(inboxMessages);
  const visibleMessages = getVisibleInboxMessages(inboxMessages);
  updateInboxFilterState(counts, visibleMessages.length);
  renderInboxSelectionControls(visibleMessages);

  if (!inboxMessages.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML =
      "<strong>No channel messages yet</strong><p>Connected email, web forms, and adapters will appear here.</p>";
    elements.inboxList.append(empty);
    return;
  }

  if (!visibleMessages.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = inboxSearch
      ? "<strong>No matching messages</strong><p>Adjust the search box or switch inbox filters to see more messages.</p>"
      : inboxFilter === "filtered"
        ? "<strong>No filtered messages</strong><p>Inbox protection has not found account alerts, automated notifications, promotions, possible spam, or unrelated messages.</p>"
        : "<strong>No service requests</strong><p>QuotePilot filtered the current inbox because no customer request signals were detected.</p>";
    elements.inboxList.append(empty);
    return;
  }

  visibleMessages.forEach((message) => {
    const triage = getMessageTriage(message);
    const actionable = isActionableMessage(message);
    const answered = isMessageAnswered(message);
    const card = document.createElement("article");
    card.className = "inbox-card";
    if (!actionable) card.classList.add("is-filtered");

    const selectLabel = document.createElement("label");
    selectLabel.className = "selection-control inbox-select-control";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selectedInboxIds.has(message.id);
    checkbox.setAttribute(
      "aria-label",
      `Select inbox message ${message.subject || "message"}`,
    );
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        selectedInboxIds.add(message.id);
      } else {
        selectedInboxIds.delete(message.id);
      }
      renderInboxSelectionControls(visibleMessages);
    });
    const selectText = document.createElement("span");
    selectText.textContent = "Select";
    selectLabel.append(checkbox, selectText);

    const content = document.createElement("div");
    const top = document.createElement("div");
    top.className = "inbox-topline";

    const title = document.createElement("h4");
    title.textContent = message.subject;

    const chips = document.createElement("div");
    chips.className = "inbox-chip-row";

    const chip = document.createElement("span");
    chip.className = `status-chip ${message.status === "converted" || answered ? "is-good" : "is-warn"}`;
    chip.textContent = labelize(message.status || "new");
    chips.append(chip);

    const sourceChip = document.createElement("span");
    sourceChip.className = "status-chip is-muted";
    sourceChip.textContent = inboxChannelLabel(message);
    sourceChip.title = inboxChannelTitle(message);
    chips.append(sourceChip);

    const triageChip = document.createElement("span");
    triageChip.className = `status-chip ${triage.kind === "service_request" ? "is-good" : triage.kind === "needs_review" ? "is-warn" : "is-muted"}`;
    triageChip.textContent = triage.label;
    chips.append(triageChip);

    const triageSourceChip = document.createElement("span");
    triageSourceChip.className = "status-chip is-muted";
    triageSourceChip.textContent = triageSourceLabel(triage);
    chips.append(triageSourceChip);

    top.append(title, chips);

    const meta = document.createElement("p");
    meta.className = "inbox-meta";
    meta.textContent = `${message.from} - ${new Date(message.receivedAt).toLocaleString()}`;

    const triageReason = document.createElement("p");
    triageReason.className = "triage-reason";
    triageReason.textContent = `Triage (${triageSourceLabel(triage)}, ${formatConfidence(triage.confidence)}): ${triage.reason}`;

    const body = document.createElement("p");
    body.textContent = message.body;

    content.append(top, meta, triageReason, body);

    const actions = document.createElement("div");
    actions.className = "inbox-actions";

    const convert = document.createElement("button");
    const isConverting =
      convertingMessageIds.has(message.id) && message.status !== "converted";
    const externalAnswered =
      answered && message.status !== "converted" && !message.convertedJobId;
    convert.className =
      message.status === "converted" || answered
        ? "secondary-button"
        : "primary-button";
    convert.type = "button";
    convert.textContent =
      externalAnswered
        ? "View Sent Reply"
        : message.status === "converted"
        ? "Converted"
        : isConverting
          ? "Converting..."
          : actionable
            ? "Convert to Workflow"
            : "Convert Anyway";
    convert.disabled =
      message.status === "converted" ||
      (answered && !externalAnswered) ||
      isConverting;
    if (isConverting) {
      convert.classList.add("is-busy");
      convert.setAttribute("aria-busy", "true");
    }
    convert.title =
      externalAnswered && message.externalReply
        ? "Open the sent reply record matched from the sent mailbox."
        : actionable
          ? "Create a quote workflow from this message"
          : "Override the triage gate and create a workflow";
    convert.addEventListener("click", () => {
      if (externalAnswered) {
        renderExternalReplyWorkflow(message);
        scrollDraftReviewIntoView();
        return;
      }
      convertInboxMessage(message.id);
    });
    actions.append(convert);

    if (message.convertedJobId) {
      const open = document.createElement("button");
      open.className = "secondary-button";
      open.type = "button";
      open.textContent = answered ? "Open Sent Reply" : "Open Job";
      open.addEventListener("click", async () => {
        const { jobs } = await requestJson("/api/jobs");
        const job = jobs.find((item) => item.id === message.convertedJobId);
        if (job) {
          currentJob = job;
          renderDraft(job);
          scrollDraftReviewIntoView();
        }
      });
      actions.append(open);
    }

    card.append(selectLabel, content, actions);
    elements.inboxList.append(card);
  });
}

function renderInboxSelectionControls(
  visibleMessages = getVisibleInboxMessages(inboxMessages),
) {
  const visibleIds = visibleMessages.map((message) => message.id);
  const selected = selectedInboxIds.size;
  const visibleSelected = visibleIds.filter((id) =>
    selectedInboxIds.has(id),
  ).length;
  if (elements.selectVisibleInbox) {
    elements.selectVisibleInbox.disabled =
      inboxDeleteBusy || visibleIds.length === 0;
    elements.selectVisibleInbox.checked =
      visibleIds.length > 0 && visibleSelected === visibleIds.length;
    elements.selectVisibleInbox.indeterminate =
      visibleSelected > 0 && visibleSelected < visibleIds.length;
  }
  if (elements.deleteSelectedMessages) {
    elements.deleteSelectedMessages.disabled =
      inboxDeleteBusy || selected === 0;
    elements.deleteSelectedMessages.classList.toggle(
      "is-busy",
      inboxDeleteBusy,
    );
    elements.deleteSelectedMessages.textContent = inboxDeleteBusy
      ? "Deleting..."
      : "Delete Selected Messages";
  }
  if (elements.inboxSelectionSummary) {
    elements.inboxSelectionSummary.textContent = selected
      ? `${selected} message${selected === 1 ? "" : "s"} selected`
      : visibleIds.length
        ? "No messages selected"
        : "No visible messages";
  }
}

function getInboxCounts(messages) {
  return messages.reduce(
    (counts, message) => {
      const actionable = isActionableMessage(message);
      counts.all += 1;
      counts[actionable ? "actionable" : "filtered"] += 1;
      return counts;
    },
    { actionable: 0, filtered: 0, all: 0 },
  );
}

function updateInboxFilterState(counts, visibleCount = null) {
  elements.inboxFilters?.forEach((button) => {
    const filter = button.dataset.inboxFilter;
    const isActive = filter === inboxFilter;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
    const count = button.querySelector("span");
    if (count) count.textContent = counts[filter] ?? 0;
  });
  if (elements.inboxSummary) {
    const shown =
      visibleCount === null ? getVisibleInboxMessages(inboxMessages).length : visibleCount;
    elements.inboxSummary.textContent = `${shown} shown. ${counts.filtered} message(s) filtered out by inbox protection.`;
  }
}

function filterInboxMessages(messages) {
  if (inboxFilter === "all") return messages;
  if (inboxFilter === "filtered")
    return messages.filter((message) => !isActionableMessage(message));
  return messages.filter(isActionableMessage);
}

function isActionableMessage(message) {
  if (message.status === "converted") return true;
  const triage = getMessageTriage(message);
  return triage.kind === "service_request" || triage.kind === "needs_review";
}

function getMessageTriage(message) {
  if (message.triage?.kind) return message.triage;
  const text =
    `${message.from || ""} ${message.subject || ""} ${message.body || ""}`.toLowerCase();
  const linkCount = (text.match(/https?:\/\/|www\./g) || []).length;
  const looksService =
    /quote|estimate|cost|price|fix|repair|install|service|tutor|leak|broken|not working|i need|need help/.test(
      text,
    );
  const looksCustomerRequest =
    /i need|we need|need someone|need help|can you|could you|please quote|please send|what would it cost|how much/.test(
      text,
    );
  if (
    /accounts\.google|google account|2-step verification|security alert|verification code|password changed|app password|sign-in attempt|new device/.test(
      text,
    ) &&
    !looksService
  ) {
    return {
      kind: "non_service",
      category: "account_alert",
      label: "Account alert",
      confidence: 0.98,
      reason: "Account access or security notification.",
    };
  }
  if (
    /do not reply|no-reply@|noreply@|automated message|system notification|system test|test email|smtp connector|smtp test|connector test|delivery status notification|undeliverable|mail delivery subsystem|receipt|statement available|payment processed/.test(
      text,
    ) &&
    !looksService
  ) {
    return {
      kind: "non_service",
      category: "automated_notification",
      label: "Automated notification",
      confidence: 0.95,
      reason: "Automated notification, not a customer service request.",
    };
  }
  if (
    (linkCount >= 5 ||
      /unsubscribe|newsletter|digest|promotion|promo code|discount|sale ends|view in browser|book a demo|grow your business|seo audit/.test(
        text,
      )) &&
    !looksCustomerRequest
  ) {
    return {
      kind: "non_service",
      category: "marketing",
      label: "Promotional",
      confidence: 0.94,
      reason: "Promotional, newsletter, or subscription content.",
    };
  }
  if (
    /congratulations.*(?:won|winner|prize)|claim your prize|lottery|crypto|bitcoin|forex|investment opportunity|guaranteed returns|casino|dear beneficiary|inheritance fund/.test(
      text,
    ) &&
    !looksCustomerRequest
  ) {
    return {
      kind: "non_service",
      category: "spam",
      label: "Possible spam",
      confidence: 0.97,
      reason: "Spam-like content with no customer service request intent.",
    };
  }
  if (looksService) {
    return {
      kind: "service_request",
      category: "service_request",
      label: "Service request",
      confidence: 0.86,
      reason: "Detected customer request language.",
    };
  }
  return {
    kind: "non_service",
    category: "no_service_request",
    label: "No service request",
    confidence: 0.82,
    reason: "No service request signals detected.",
  };
}

function triageSourceLabel(triage = {}) {
  if (triage.source === "qwen" || triage.aiUsed) return "Qwen AI";
  return "Rules";
}

function inboxChannelLabel(message = {}) {
  const channel = String(
    message.channel || (message.messageId ? "email" : "manual"),
  ).toLowerCase();
  const labels = {
    email: "Email",
    web_form: "Web form",
    website_form: "Web form",
    whatsapp: "Text message",
    sms: "SMS",
    facebook_messenger: "Messenger",
    instagram: "Instagram",
    phone: "Phone",
    manual: "Manual",
  };
  return labels[channel] || labelize(channel);
}

function inboxChannelTitle(message = {}) {
  const label = inboxChannelLabel(message);
  const adapter = String(message.adapter || "").toLowerCase();
  if (adapter === "gmail") return `${label} via email connector`;
  if (adapter === "webhook") return `${label} via webhook adapter`;
  if (adapter) return `${label} via ${labelize(adapter)} adapter`;
  return `${label} source`;
}

function formatConfidence(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "confidence unknown";
  return `${Math.round(Math.max(0, Math.min(1, number)) * 100)}% confidence`;
}

function renderMetrics(metrics) {
  const totals = metrics.totals || {};
  elements.metricsGrid.replaceChildren();

  [
    ["Jobs", totals.totalJobs || 0],
    ["Needs Review", totals.needsReview || 0],
    ["Approval Rate", `${totals.approvalRate || 0}%`],
    ["Avg Automation", `${totals.averageAutomationScore || 0}%`],
    ["Total Quote Value", formatMoney(totals.totalQuoteValue || 0, "ZAR")],
    ["Tool Invocations", totals.toolInvocations || 0],
    [
      "Service Requests",
      `${totals.actionableInboxMessages || 0}/${totals.inboxMessages || 0}`,
    ],
    ["Filtered Noise", totals.filteredInboxMessages || 0],
    [
      "Inbox Converted",
      `${totals.convertedInboxMessages || 0}/${totals.actionableInboxMessages || 0}`,
    ],
    ["Ready to Quote", totals.readyToQuote || 0],
    ["Blocked Quotes", totals.blockedQuotes || 0],
    ["Follow-Ups Due", totals.followUpsDue || 0],
    ["Follow-Ups Scheduled", totals.followUpsScheduled || 0],
    ["Avg Quote", formatMoney(totals.averageQuoteValue || 0, "ZAR")],
  ].forEach(([label, value]) => {
    const card = document.createElement("div");
    card.className = "metric-card";
    const span = document.createElement("span");
    span.textContent = label;
    const strong = document.createElement("strong");
    strong.textContent = value;
    card.append(span, strong);
    elements.metricsGrid.append(card);
  });

  renderBreakdown(elements.riskBreakdown, metrics.riskCounts || {});
  renderBreakdown(elements.categoryBreakdown, metrics.categoryCounts || {});
  renderBreakdown(elements.readinessBreakdown, metrics.readinessCounts || {});
  renderBreakdown(elements.followUpBreakdown, metrics.followUpCounts || {});
  renderActivity(metrics.recentActivity || []);
}

function renderBreakdown(container, counts) {
  container.replaceChildren();
  const entries = Object.entries(counts);
  if (!entries.length) {
    container.append(emptyInline("No data yet."));
    return;
  }
  const max = Math.max(...entries.map(([, value]) => value), 1);

  entries.forEach(([label, value]) => {
    const row = document.createElement("div");
    row.className = "bar-row";
    const header = document.createElement("div");
    header.className = "bar-header";
    const name = document.createElement("strong");
    name.textContent = labelize(label);
    const count = document.createElement("span");
    count.textContent = String(value);
    header.append(name, count);
    const track = document.createElement("div");
    track.className = "bar-track";
    const fill = document.createElement("span");
    fill.style.width = `${Math.max(8, Math.round((value / max) * 100))}%`;
    track.append(fill);
    row.append(header, track);
    container.append(row);
  });
}

function renderActivity(items) {
  elements.recentActivity.replaceChildren();
  if (!items.length) {
    elements.recentActivity.append(emptyInline("No activity yet."));
    return;
  }

  items.forEach((item) => {
    const row = document.createElement("div");
    row.className = "activity-row";
    const title = document.createElement("strong");
    title.textContent = `${item.category} - ${labelize(item.status)}`;
    const meta = document.createElement("p");
    meta.textContent = `${labelize(item.risk)} risk - ${labelize(item.readiness)} - ${labelize(item.followUp)} - ${formatMoney(item.subtotal, "ZAR")} - ${labelize(item.source)} - ${new Date(item.createdAt).toLocaleString()}`;
    row.append(title, meta);
    elements.recentActivity.append(row);
  });
}

function renderWorkflow(steps) {
  elements.workflowSteps.replaceChildren();
  if (!steps.length) {
    elements.workflowSteps.append(
      emptyInline("Workflow evidence will appear after the next draft."),
    );
    return;
  }

  steps.forEach((step) => {
    const item = document.createElement("div");
    item.className = "timeline-item";

    const marker = document.createElement("span");
    marker.className = `timeline-marker ${statusClass(step.status)}`;

    const body = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = step.name || "Workflow step";
    const detail = document.createElement("p");
    detail.textContent = step.summary || step.evidence || "Completed.";
    body.append(title, detail);

    item.append(marker, body);
    elements.workflowSteps.append(item);
  });
}

function renderTools(tools) {
  elements.toolResults.replaceChildren();
  if (!tools.length) {
    elements.toolResults.append(
      emptyInline("Tool evidence will appear after the next draft."),
    );
    return;
  }

  tools.forEach((tool) => {
    const row = document.createElement("div");
    row.className = "tool-row";

    const name = document.createElement("strong");
    name.textContent = labelize(tool.tool || "tool");

    const chip = document.createElement("span");
    chip.className = `status-chip ${statusClass(tool.status)}`;
    chip.textContent = labelize(tool.status || "completed");

    const output = document.createElement("p");
    output.textContent = tool.output || "Completed.";

    row.append(name, chip, output);
    elements.toolResults.append(row);
  });
}

function renderList(container, items, emptyText) {
  container.replaceChildren();
  const values = Array.isArray(items) && items.length ? items : [emptyText];
  values.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = String(item);
    container.append(li);
  });
}

function renderChecks(container, checks) {
  container.replaceChildren();
  if (!checks.length) {
    container.append(emptyInline("No checks available yet."));
    return;
  }

  checks.forEach((check) => {
    const row = document.createElement("div");
    row.className = "check-row";

    const chip = document.createElement("span");
    chip.className = `status-chip ${statusClass(check.status)}`;
    chip.textContent = labelize(check.status || "pending");

    const body = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = check.check || "Checklist item";
    const detail = document.createElement("p");
    detail.textContent = check.reason || "";
    body.append(title, detail);

    row.append(chip, body);
    container.append(row);
  });
}

function emptyInline(text) {
  const p = document.createElement("p");
  p.className = "empty-inline";
  p.textContent = text;
  return p;
}

async function requestJson(path, options = {}) {
  const response = await fetch(path, {
    method: options.method || "GET",
    headers: options.body ? { "content-type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Request failed.");
  }
  return payload;
}

function setBusy(isBusy, label = "Analyze and Draft Quote") {
  elements.analyzeButton.disabled = isBusy;
  elements.analyzeButton.classList.toggle("is-busy", isBusy);
  elements.analyzeButton.textContent = isBusy
    ? label
    : "Analyze and Draft Quote";
  if (elements.manualAttachmentFile)
    elements.manualAttachmentFile.disabled = isBusy;
  if (elements.removeManualAttachment)
    elements.removeManualAttachment.disabled = isBusy || !manualAttachment;
}

function setReviewBusy(isBusy) {
  renderReviewActions(currentJob, isBusy);
  [elements.copyFollowUp, elements.completeFollowUp].forEach((button) => {
    if (!button) return;
    button.classList.toggle("is-busy", isBusy);
    if (isBusy) button.disabled = true;
  });
  if (!isBusy && currentJob) {
    renderFollowUp(currentJob.followUp, currentJob.status);
  }
}

function setSetupBusy(isBusy, label = "Working...") {
  [
    elements.importBusinessProfileUrl,
    elements.parseBusinessProfile,
    elements.importPriceBookUrl,
    elements.parsePriceBook,
    elements.addQuickPriceRow,
    elements.updatePriceBookFromRows,
    elements.buildPriceBookFromRows,
    elements.saveSetup,
    elements.saveSetupProfile,
  ].forEach((button) => {
    if (!button) return;
    if (isBusy) {
      button.dataset.originalText = button.textContent;
      button.textContent = label;
    } else if (button.dataset.originalText) {
      button.textContent = button.dataset.originalText;
      delete button.dataset.originalText;
    }
    button.disabled = isBusy;
    button.classList.toggle("is-busy", isBusy);
  });
  if (elements.businessProfileFile)
    elements.businessProfileFile.disabled = isBusy;
  if (elements.businessProfileUrl)
    elements.businessProfileUrl.disabled = isBusy;
  if (elements.priceBookFile) elements.priceBookFile.disabled = isBusy;
  if (elements.priceBookUrl) elements.priceBookUrl.disabled = isBusy;
  if (elements.quickPriceCurrency)
    elements.quickPriceCurrency.disabled = isBusy;
  if (elements.quickPriceCurrencySearch)
    elements.quickPriceCurrencySearch.disabled = isBusy;
  if (elements.quickPriceCurrencyToggle)
    elements.quickPriceCurrencyToggle.disabled = isBusy;
  if (isBusy) setQuickPriceCurrencyMenuOpen(false);
  elements.quickPriceRows
    ?.querySelectorAll("input, button")
    .forEach((control) => {
      control.disabled = isBusy;
    });
  if (elements.autoReplyEnabled) elements.autoReplyEnabled.disabled = isBusy;
  elements.autoReplyModeOptions?.forEach((button) => {
    button.disabled = isBusy;
  });
}

function setJobDeleteBusy(isBusy) {
  if (elements.deleteSelectedJobs) {
    elements.deleteSelectedJobs.disabled = isBusy || selectedJobIds.size === 0;
    elements.deleteSelectedJobs.classList.toggle("is-busy", isBusy);
    elements.deleteSelectedJobs.textContent = isBusy
      ? "Deleting..."
      : "Delete Selected";
  }
  if (elements.selectAllJobs)
    elements.selectAllJobs.disabled = isBusy || jobsCache.length === 0;
}

function setInboxDeleteBusy(isBusy) {
  inboxDeleteBusy = isBusy;
  renderInboxSelectionControls();
}

function setDataDeleteBusy(isBusy) {
  [
    elements.deleteAllQuotes,
    elements.deleteAllMessages,
    elements.deleteAllData,
    elements.refreshDeletedMessages,
    elements.restoreDeletedMessages,
  ].forEach((button) => {
    if (!button) return;
    button.disabled = isBusy;
    button.classList.toggle("is-busy", isBusy);
  });
}

function setRestoreSettingsBusy(isBusy) {
  if (!elements.restoreDefaultSettings) return;
  elements.restoreDefaultSettings.disabled = isBusy;
  elements.restoreDefaultSettings.classList.toggle("is-busy", isBusy);
  elements.restoreDefaultSettings.textContent = isBusy
    ? "Restoring..."
    : "Restore Defaults";
}

function labelize(value) {
  return String(value || "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function statusClass(status) {
  const value = String(status || "").toLowerCase();
  if (
    value.includes("pass") ||
    value.includes("completed") ||
    value.includes("approved") ||
    value.includes("ready")
  ) {
    return "is-good";
  }
  if (
    value.includes("fail") ||
    value.includes("blocked") ||
    value.includes("high")
  ) {
    return "is-bad";
  }
  return "is-warn";
}

function summarizeText(text, maxLength = 180) {
  const normalized = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trim()}...`;
}

function scrollDraftReviewIntoView() {
  const intakePanel = document.querySelector("#intake-panel");
  if (!intakePanel?.classList.contains("active")) {
    document.querySelector('[data-panel-target="intake-panel"]')?.click();
  }
  setRequestTab("review");
  document
    .querySelector(".result-section")
    ?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function formatMoney(amount, currency) {
  return new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: currency || "ZAR",
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.remove("hidden");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(
    () => elements.toast.classList.add("hidden"),
    3600,
  );
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function setupCollapsibleEditors() {
  const setupPanel = document.querySelector("#setup-panel");
  const editors = [
    document.querySelector("#edit-price-book"),
    document.querySelector("#edit-business-profile"),
  ]
    .filter(Boolean)
    .map((button) => {
      const panel = document.querySelector(
        `#${button.getAttribute("aria-controls")}`,
      );
      return panel ? { button, panel } : null;
    })
    .filter(Boolean);
  if (!editors.length) return;

  // Shared backdrop. Kept inside the setup panel so it only renders on the Business Setup
  // tab (the panel is display:none elsewhere), which also hides the modal off-tab.
  let backdrop = document.querySelector("#setup-modal-backdrop");
  if (!backdrop && setupPanel) {
    backdrop = document.createElement("div");
    backdrop.id = "setup-modal-backdrop";
    backdrop.className = "modal-backdrop";
    backdrop.hidden = true;
    setupPanel.append(backdrop);
  }

  let openEntry = null;

  const setOpen = (entry, open) => {
    const { button, panel } = entry;
    if (open && openEntry && openEntry !== entry) setOpen(openEntry, false);
    panel.toggleAttribute("hidden", !open);
    button.setAttribute("aria-expanded", open ? "true" : "false");
    button.classList.toggle("active", open);
    const label = button.querySelector(".btn-label");
    if (label)
      label.textContent = open
        ? "Close Editor"
        : button.dataset.label || "Edit";

    if (open) {
      openEntry = entry;
      if (backdrop) backdrop.hidden = false;
      panel
        .querySelector(
          ".setup-modal-body textarea, .setup-modal-body input:not([type=file]), .setup-modal-body select",
        )
        ?.focus({ preventScroll: true });
    } else if (openEntry === entry) {
      openEntry = null;
      if (backdrop) backdrop.hidden = true;
    }
  };

  editors.forEach((entry) => {
    const { button, panel } = entry;
    // Turn the inline editor into a modal: a fixed header with a close control plus a scrollable body.
    panel.classList.add("setup-modal");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    if (!panel.querySelector(".setup-modal-header")) {
      const body = document.createElement("div");
      body.className = "setup-modal-body";
      while (panel.firstChild) body.append(panel.firstChild);

      const header = document.createElement("div");
      header.className = "setup-modal-header";
      const title = document.createElement("h3");
      title.id = `${panel.id}-title`;
      title.textContent = button.dataset.label || "Editor";
      panel.setAttribute("aria-labelledby", title.id);
      const close = document.createElement("button");
      close.type = "button";
      close.className = "setup-modal-close";
      close.setAttribute("aria-label", "Close editor");
      close.innerHTML =
        '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
      close.addEventListener("click", () => setOpen(entry, false));
      header.append(title, close);

      panel.append(header, body);
    }
    button.addEventListener("click", () =>
      setOpen(entry, panel.hasAttribute("hidden")),
    );
    panel.toggleAttribute("hidden", true);
    button.setAttribute("aria-expanded", "false");
  });

  backdrop?.addEventListener("click", () => {
    if (openEntry) setOpen(openEntry, false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && openEntry) setOpen(openEntry, false);
  });

  // Open the price book editor by default until priced services have been set up.
  const hasPrices =
    Array.isArray(currentPriceBook?.items) && currentPriceBook.items.length > 0;
  if (!hasPrices) {
    const priceEntry = editors.find(
      (entry) => entry.button.id === "edit-price-book",
    );
    if (priceEntry) setOpen(priceEntry, true);
  }
}

restoreLastImportSources();
initializeQuickPriceBuilder();
renderDeletedMessageRestore();
await loadSettings();
setupCollapsibleEditors();
const bootHealth = await checkHealth();
if (bootHealth?.emailConfigured && emailAutoSyncEnabled) {
  await syncInbox({ silent: true });
  startAutoSync();
}
initHolidaySettings();
await loadAll();
