const INBOX_PROTECTION_RULES = [
  {
    category: "account_alert",
    label: "Account alert",
    confidence: 0.98,
    reason: "Account access or security notification.",
    patterns: [
      /accounts\.google\.com|google account|2-step verification|security alert|finish setting up your new account/i,
      /verification code|password changed|app password|backup codes|sign-in attempt|new device|login alert|account recovery/i,
    ],
  },
  {
    category: "automated_notification",
    label: "Automated notification",
    confidence: 0.95,
    reason: "Automated notification, not a customer service request.",
    patterns: [
      /do not reply|automated message|notification settings|system notification/i,
      /\bno-reply@|\bnoreply@|system test|test email|smtp connector|smtp test|connector test/i,
      /delivery status notification|message delivery failure|undeliverable|mail delivery subsystem/i,
      /receipt|statement available|invoice notification|payment processed/i,
    ],
  },
  {
    category: "marketing",
    label: "Promotional",
    confidence: 0.96,
    reason: "Promotional, newsletter, or subscription content.",
    patterns: [
      /unsubscribe|newsletter|digest|promotion|marketing email|view in browser/i,
      /limited time offer|special offer|promo code|discount|sale ends|advertisement/i,
      /book a demo|schedule a demo|free consultation|grow your business|lead generation|seo audit/i,
    ],
  },
  {
    category: "spam",
    label: "Possible spam",
    confidence: 0.97,
    reason: "Spam-like content with no customer service request intent.",
    patterns: [
      /congratulations.*(?:won|winner|prize)|claim your prize|lottery|sweepstakes/i,
      /crypto|bitcoin|forex|investment opportunity|guaranteed returns|loan approved/i,
      /casino|betting|adult dating|pharmacy|weight loss/i,
      /dear beneficiary|urgent business proposal|wire transfer|inheritance fund/i,
    ],
  },
];

const SERVICE_PATTERNS = [
  {
    pattern: /\bquote\b|\bestimate\b|\bcost\b|\bpricing\b|\bprice\b|how much|\bcharge\b/i,
    signal: "pricing intent",
  },
  {
    pattern:
      /\bfix\b|\brepair\b|\binstall\b|\breplace\b|\bservice\b|\bbook\b|\bappointment\b|\btutor\b|\blesson\b/i,
    signal: "service intent",
  },
  {
    pattern:
      /\bleak\b|\bbroken\b|not working|stopped working|damaged|urgent|emergency/i,
    signal: "job problem",
  },
  {
    pattern:
      /i need|we need|need someone|need help|looking for|can you|could you|please send|please quote|please help/i,
    signal: "customer request language",
  },
  {
    pattern:
      /tomorrow|today|this week|before friday|after school|twice a week|monthly/i,
    signal: "scheduling detail",
  },
];

const CUSTOMER_REQUEST_PATTERN =
  /\b(?:i|we|my|our)\s+(?:need|want|would like|are looking for|need someone|need help)\b|can you|could you|please\s+(?:send|quote|estimate|help|come|repair|fix)|what would it cost|how much (?:will|would|is)|\bbook\s+(?:a|an)?\s*(?:repair|lesson|appointment|visit|service|technician|tutor)\b/i;

const EXPLICIT_JOB_INTENT_PATTERN =
  /\bquote\b|\bestimate\b|\bcost\b|\bpricing\b|\bprice\b|how much|\bfix\b|\brepair\b|\binstall\b|\breplace\b|\btutor\b|\blesson\b|\bleak\b|\bbroken\b|not working|stopped working|\bbook\b|\bappointment\b/i;

export function triageInboxMessage(message = {}) {
  const from = String(message.from || "");
  const subject = String(message.subject || "");
  const body = String(message.body || "");
  const text = `${from}\n${subject}\n${body}`.replace(/\s+/g, " ").trim();
  const subjectBody = `${subject}\n${body}`.replace(/\s+/g, " ").trim();
  const hasCustomerRequestIntent = CUSTOMER_REQUEST_PATTERN.test(subjectBody);
  const hasExplicitJobIntent = EXPLICIT_JOB_INTENT_PATTERN.test(subjectBody);
  const protectionMatch = findInboxProtectionMatch(text, {
    hasCustomerRequestIntent,
    hasExplicitJobIntent,
  });

  if (protectionMatch) return protectionMatch;

  const serviceSignals = SERVICE_PATTERNS.filter((item) =>
    item.pattern.test(subjectBody),
  ).map((item) => item.signal);

  if (serviceSignals.length >= 2) {
    return {
      kind: "service_request",
      category: "service_request",
      label: "Service request",
      confidence: Math.min(0.94, 0.72 + serviceSignals.length * 0.05),
      reason: `Detected ${serviceSignals.slice(0, 3).join(", ")}.`,
      signals: serviceSignals,
    };
  }

  if (serviceSignals.length === 1) {
    return {
      kind: "needs_review",
      category: "ambiguous",
      label: "Needs review",
      confidence: 0.58,
      reason: `Only one service signal found: ${serviceSignals[0]}.`,
      signals: serviceSignals,
    };
  }

  return {
    kind: "non_service",
    category: "no_service_request",
    label: "No service request",
    confidence: 0.82,
    reason: "No quote, repair, scheduling, or pricing request detected.",
    signals: [],
  };
}

function findInboxProtectionMatch(
  text,
  { hasCustomerRequestIntent, hasExplicitJobIntent },
) {
  const urlCount = (text.match(/https?:\/\/|www\./gi) || []).length;
  if (urlCount >= 5 && !hasCustomerRequestIntent) {
    return protectionTriage({
      category: "marketing",
      label: "Promotional",
      confidence: 0.94,
      reason: "Message contains many links and no customer request intent.",
      signal: "many links without service request intent",
    });
  }

  for (const rule of INBOX_PROTECTION_RULES) {
    if (!rule.patterns.some((pattern) => pattern.test(text))) continue;
    const shouldRespectJobIntent =
      rule.category === "account_alert" ||
      rule.category === "automated_notification";
    if (shouldRespectJobIntent && hasExplicitJobIntent) continue;
    if (rule.category === "marketing" && hasCustomerRequestIntent) continue;
    if (rule.category === "spam" && hasCustomerRequestIntent) continue;
    return protectionTriage({
      ...rule,
      signal: rule.reason,
    });
  }

  return null;
}

function protectionTriage({ category, label, confidence, reason, signal }) {
  return {
    kind: "non_service",
    category,
    label,
    confidence,
    reason,
    signals: [signal || reason],
  };
}
