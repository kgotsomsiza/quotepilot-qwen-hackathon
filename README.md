# QuotePilot

QuotePilot is a Qwen-powered Autopilot Agent for small businesses that sell services, goods, or both. It turns a messy customer inquiry or product order into structured intake, a cautious quote draft, a customer reply, and a configurable approval or auto-send workflow.

Hackathon track: **Track 4: Autopilot Agent**.

## What It Does

- Parses ambiguous customer messages into structured job details.
- Opens on a tabbed Requests workspace with Electronic Requests first, Manual Intake separate, and Workflow Review as its own page for drafts, approvals, and sent replies; the empty review state previews the request, evidence, and reply pipeline so the operations flow is visible before a workflow is selected.
- Keeps top-level navigation predictable by starting each main section at the top when the operator switches sections, so a deep scroll in Requests does not carry into Settings, Inbox, Review Queue, Metrics, or Business Setup.
- Lets Manual Intake include a supporting file before the customer message, such as a saved email, PDF, DOCX, spreadsheet, text note, or customer screenshot, as context for the quote workflow.
- Auto-syncs inbound connector messages and converts customer requests into quote workflows. Email is the first live connector in this build, with webhook adapters able to feed website forms, automation tools, and future platforms.
- Adds search and sort controls to the Electronic Requests queue and Customer Inbox while keeping the default order unchanged: unanswered requests oldest first, and inbox messages newest first. Request rank chips follow the selected sort, so the first visible request can be labeled **Oldest**, **Newest**, or **First**, while answered requests stay labeled **Sent**.
- Keeps inbox auto-sync on by default, with a configurable single-flight schedule: continuous `0 seconds`, every custom number of seconds, minutes, or hours, or Clock schedules that start immediately, at the next `HH:00`, or at a custom `HH:MM`, run during chosen hours and selected weekdays, can also use `0 seconds` for continuous checks inside that window, can turn the recurring interval off and rely on exact sync times, and can skip one or more quiet windows, exact times, or selected public holidays using each schedule card's own holiday country. Clock cards can also scope themselves to a platform, multiple contacts, and an override priority so a business can run different intake/send windows for email, website forms, webhook adapters, or VIP customers while everyone else falls through to the default card.
- Lets each inbox-sync or reply-sending Clock schedule card use its own received-message date range, so a business can pull or auto-send only messages received from a chosen date/time, before a chosen date/time, inside a range, or from any date by default.
- Lets operators choose the inbox sync batch size, defaulting to no limit while still allowing a saved number for controlled backlog chunks or `0` to pull no new requests.
- Makes numeric settings quick to edit by selecting the existing number when the operator clicks into a number box, and keeps Clock schedule fields stable while multi-digit values are typed.
- Keeps collapsed Clock schedule summaries fully visible inside the settings card by wrapping long text.
- Shows the full inbox sync status and next-check timing in the request, inbox, and settings views.
- Prefers IPv4 for Gmail IMAP connections while keeping Gmail TLS hostname verification, which avoids broken local IPv6 routes causing sync timeouts.
- Reconciles inbound email against replies still present in the sent mailbox, so a service request already answered outside QuotePilot is marked answered and opens as a read-only sent-reply record in Workflow Review instead of showing **Convert to Workflow**.
- Uses deterministic inbox protection to filter account alerts, automated notifications, promotions, possible spam, and unrelated messages out of the default workflow inbox while keeping a visible override path.
- Imports business profiles from pasted text, website URLs, Google Docs, DOCX, PDF, CSV/TSV, JSON, XLSX, HTML, and Markdown.
- Imports price books from pasted text, CSV, TSV, JSON, XLSX files, and published Google Sheets/CSV URLs.
- Lets a business start without a file by entering quick spreadsheet-like service or product rows in-app, with explicit update-or-replace actions and a searchable world-currency picker.
- Normalizes imported business profiles into service lines, service area, hours, contact rules, payment terms, risk rules, tone, and do-not-promise rules.
- Normalizes price-book rows into priced services, rules, confidence score, preview table, and setup gaps.
- Runs local workflow tools for price-book lookup, customer memory search, similar-job matching, and risk gating.
- Computes quote readiness so the operator can see whether a draft is ready, needs follow-up, or is blocked.
- Calls Qwen Cloud through an OpenAI-compatible API to produce a structured decision packet. Qwen has no tool or app access: it only receives the prompt context (business profile, price book, optional operator context, tool evidence, and the customer message) and returns JSON that the app validates and acts on; all actions (tool runs, sending, gating) are performed by deterministic app code.
- Lets the operator add free-text **Additional context for Qwen** in Business Setup, sent with every draft alongside the business profile and price book.
- Drafts a quote, customer reply, follow-up questions, and approval checklist.
- Quotes product orders as quantity x unit price from the price book, while asking for missing quantity, variant, delivery, pickup, or lead-time details instead of inventing them.
- Schedules a post-approval follow-up message and tracks follow-up status.
- Supports Manual, Guarded, and Always reply-sending modes so the business can choose between human approval and controlled autopilot sending.
- Adds a reply-sending pause so approved replies can be held and released when sending resumes.
- Schedules when replies actually go out in any mode using the same full schedule editor as inbox sync: a target toggle switches the editor between Inbox sync and Reply sending (Every/Clock modes, clock cards, hours, weekdays, pauses, exact times, date allow/block lists, public holidays, platform scope, multi-contact routing, received-message date range, and override priority), with a "Copy from Inbox sync" shortcut. You can also pick an exact send time for a single reply in Workflow Review. A background dispatcher releases held replies when their time arrives, and held replies show a "scheduled to send in …" badge in the job list. Each reply-send schedule window can also carry its own reply-sending mode and received-message date range, so a business can, for example, run **Always** auto-send only during business hours for new messages and fall back to **Manual** otherwise (delivery safety checks still apply).
- Lets a per-schedule **Platform scope** and **Contacts** list route an inbox-sync card to one or more senders or a send card to one or more recipients. **Override defaults** makes a matching card win over the general fallback schedule.
- Restores automation and appearance defaults without deleting business setup, quotes, or inbox messages.
- Stores dismissed inbox-message snapshots so Settings can restore selected messages, date-window matches, one exact minute, one day, or the whole dismissed inbox when those messages still exist in the source platform. **Selected messages** waits for the operator to select **Refresh List**; every other restore mode refreshes the preview automatically. Older suppressed source ids without preview details can still be released with the whole dismissed inbox restore.
- Stores job history for auditability and lightweight memory.
- Shows operations metrics for throughput, review load, risk distribution, tool invocations, and quote value.
- Exports a decision packet for demos, judging, and debugging.

## Run Locally

Requirements:

- Node.js 20 or newer
- Alibaba Cloud Model Studio API key
- Free quota / Stop-on-Exhaust enabled for the model you use

From this folder:

```powershell
.\scripts\start-local.ps1
```

The script loads the newest `*apiKey*.csv` export in this folder, sets the API key only for the current process, and starts the app at:

```text
http://localhost:3000
```

You can also set values manually:

```powershell
$env:DASHSCOPE_API_KEY="your_key_here"
$env:QWEN_BASE_URL="https://dashscope-intl.aliyuncs.com/compatible-mode/v1"
$env:QWEN_MODEL="qwen3.7-plus"
npm install
npm start
```

On macOS or Linux (bash/zsh), the same setup is shell-neutral:

```bash
export DASHSCOPE_API_KEY="your_key_here"
export QWEN_BASE_URL="https://dashscope-intl.aliyuncs.com/compatible-mode/v1"
export QWEN_MODEL="qwen3.7-plus"
npm install
npm start
```

The `start-local.ps1` script (Windows) installs dependencies automatically on first run. The app also reads a local `.env` file if present (copy `.env.example` to `.env`).

Do not commit API keys, `.env` files, exported key CSVs, or the local `data/` folder.

## Deploy To Alibaba Cloud

QuotePilot can be deployed on Alibaba Cloud as a Node.js backend or as the included Docker container. The recommended deployment option is an Alibaba Cloud ECS instance or container runtime in the Singapore region, with a private `.env` created from `.env.example` and this public repository checked out on the server.

The deployment proof files are:

- [`Dockerfile`](Dockerfile) for the deployable backend container.
- [`server.mjs`](server.mjs) for the running Node backend and Qwen Cloud Model Studio API call path.
- [`docs/alibaba-cloud-deployment.md`](docs/alibaba-cloud-deployment.md) for the step-by-step deployment plan.

Minimum container run:

```bash
docker build -t quotepilot .
docker run --env-file .env -p 3000:3000 quotepilot
```

## Connect Gmail (Optional, Free)

QuotePilot can sync real inbound email and send approved replies using a standard Gmail account. This uses free Gmail IMAP/SMTP with an App Password - no paid services.

1. Turn on 2-Step Verification on the Gmail account you want to use as the business inbox.
2. Create a 16-character App Password at https://myaccount.google.com/apppasswords
3. Copy `.env.example` to `.env` and set:

   ```text
   GMAIL_USER=your_business_account@gmail.com
   GMAIL_APP_PASSWORD=your_16_char_app_password
   ```

4. Restart the app. QuotePilot auto-syncs the connected inbox on startup and checks every 15 seconds by default while open. In **Settings -> Sync batch size**, you can leave the field blank for no limit, enter any non-negative number to control how many new requests are imported per connector check, or enter `0` to pull no new requests after confirming the warning. In **Settings -> Sync frequency**, you can choose continuous `0 seconds`, a custom interval from seconds to hours, or a Clock schedule such as every 30 minutes, starting immediately, at the next `HH:00`, or at a custom `HH:MM`, during office hours, all day, or custom hours. Clock schedules also accept `0 seconds`, which means sync continuously while that Clock schedule is allowed, and the **Every** interval can be toggled off when the schedule should run only from **Sync at exact times** entries. Clock schedule number, date, and custom start-time fields stay in place while you type multi-digit values, then normalize when the edit is committed. Each Clock schedule card can include its own platform scope, comma-separated contacts list, override priority, searchable manually chosen public-holiday country with a full dropdown that filters while typing and changes country only after selection or commit, selected weekdays, **Do not sync at times** pauses for windows or exact times, **Sync at exact times** overrides, **Only sync on dates** allow-lists, and **Do not sync on dates** blocks for holidays, staff days off, or maintenance days. Newly added Clock schedule cards start with no public-holiday country selected, even if another card or older global setting has a country. The public-holiday loaded status counts unique holiday names for that card's country across the two-year schedule window, not duplicate dates from each year, and fixed-date holidays on substitute dates display with an `(observed)` label while matching the base holiday name. When a card's public-holiday country changes, that card's holiday checklist returns to the full selected-by-default set for the new country. Use **Import** or **Export** inside a card to replace that one card from a single-schedule JSON file or download it as JSON. Use **Import All** or **Export All** above the cards for all-schedules JSON bundles. Use **Save Schedule** only when the current draft schedules should become the live app setting. Sync is single-flight: a new connector check is not started until the current check has finished, and interval schedules wait from the completion of the previous attempt.
5. Convert a message, review the draft, and click **Approve** to email the reply to the customer, or choose a configured auto-send mode in Settings.

To test end to end with two accounts: send an inquiry from a second Gmail to the business account, wait for it to appear in the request queue, convert and approve, then check for the reply in the second account. Without these variables the electronic queue starts empty and manual intake remains available.

Inbox sync uses hybrid triage: deterministic inbox-protection rules first quarantine obvious account alerts, automated notifications, promotional mail, possible spam, and unrelated messages without calling Qwen. Qwen is consulted only for ambiguous messages when an API key is configured (set `QWEN_MOCK=true` to use a local mock instead). Filtered messages remain visible in the Inbox and can still be converted manually. Qwen is also used when QuotePilot converts a message into a workflow, revises a draft, or when Always mode processes a newly synced service request. With no API key and no mock, sync stays fully rule-based.

On each email sync, QuotePilot also checks recent sent mail for deterministic reply evidence. If a sent message references an inbound Message-ID, or conservatively matches the customer recipient and thread subject, the inbound request is marked **Answered** and the conversion button is replaced by **View Sent Reply**. Workflow Review then shows the inbound request, match evidence, and the sent body when the connector can read it. This reconciliation uses IMAP message data and does not call Qwen.

In **Clock** mode, each schedule card has its own received-message date range. On the **Inbox sync** target, that range limits which source messages are imported by that card. On the **Reply sending** target, that range limits which received messages are eligible for automatic reply sending through that card. Each card defaults to **Any date**, so a new operator does not need to configure it.

Continuous `0 seconds` sync means QuotePilot starts the next connector check as soon as the previous one finishes. Other interval schedules wait the selected amount of time after the previous attempt finishes. QuotePilot still runs one sync at a time, so it does not stack overlapping connector requests.

For Gmail IMAP, QuotePilot resolves and uses an IPv4 address when one is available, while still sending `imap.gmail.com` as the TLS server name. This avoids local IPv6 routing problems that can otherwise appear as connection timeouts.

## Connect Other Platforms

QuotePilot uses a universal adapter shape internally: channel, sender, subject, body, timestamp, and optional metadata. Gmail is one adapter. Other platforms can use the local webhook adapter at:

```text
POST http://localhost:3000/api/adapters/webhook
```

Example:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/adapters/webhook -ContentType "application/json" -Body (@{
  channel = "web_form"
  externalId = "lead-1001"
  from = "Thabo Mokoena <thabo@example.com>"
  subject = "Leaking sink quote request"
  body = "Hi, my sink is leaking under the cabinet in Centurion. Can someone come tomorrow after 10am and what would it cost?"
  receivedAt = (Get-Date).ToString("o")
  metadata = @{ source = "website-contact-form" }
} | ConvertTo-Json)
```

Set `QUOTEPILOT_WEBHOOK_TOKEN` in `.env` if you want the webhook to require `Authorization: Bearer your_token` or `x-quotepilot-token: your_token`. In production, each real connector should add its own auth, signature verification, rate limits, and delivery rules.

## Reset Demo Data

To start from a clean slate, run:

```powershell
npm run reset
```

This removes the local `data/` folder. An empty inbox and job history are recreated the next time the app starts.

For less destructive cleanup, use **Settings -> Data Management**. Deleted local inbox messages are dismissed from QuotePilot sync but not deleted from the source platform. In **Restore dismissed messages**, the default **Selected messages** view keeps the preview hidden until **Refresh List** is selected. Date-window, exact-minute, single-day, and whole-inbox restore modes refresh the preview automatically when chosen, then can re-enable matching source message ids and sync again. If only older source ids are remembered and no message previews are available, use **Whole dismissed inbox**.

## Demo Flow

The demo uses a small South African business, so all amounts are in South African Rand (ZAR, shown as `R`).

The `samples/` folder contains a fictional BrightBridge Services upload kit for demos:

- `samples/brightbridge-business-profile.md`
- `samples/brightbridge-price-book.csv`
- `samples/test-customer-emails.md`

1. Open `http://localhost:3000/title-card.html` for the 2-3 second recording title card, then switch to the app.
2. Open **Business Setup** and upload the sample business profile and price book, or use **Quick price rows** to type a few services/products and starting prices directly, then choose whether to update the current price book or replace it from the rows.
3. Send or paste one of the sample customer emails.
4. Open **Requests** and show the **Electronic Requests** tab with the oldest unanswered service request at the top by default, then briefly switch to newest-first so the first rank chip changes to **Newest**.
5. Convert or reopen an inbound customer email workflow, then show the draft in the independent **Workflow Review** tab.
6. Review the quote readiness verdict, follow-up plan, autopilot run timeline, tools invoked, memory matches, risks, estimate, and reply.
7. Export the decision packet to show the structured Qwen output, readiness evidence, follow-up state, and approval evidence.
8. Open **View Sent Reply** on an already answered request to show the read-only Workflow Review record and sent-mail match evidence.
9. Revise if needed.
10. **Manual path:** Approve the quote to email the reply yourself, then return to **Requests** to show the workflow marked as sent.
11. **Always path (optional):** Only enable this against a demo inbox with controlled test messages. Before switching it on, pause sync or set a small **Sync batch size** so just your test request is processed, then switch to **Always** mode to show QuotePilot converting, approving, and emailing eligible service requests automatically, and return to **Requests** to show the workflow marked as auto-sent.
12. Show the scheduled follow-up message and the review queue history.
13. Open **Metrics** to show throughput, quote value, approval load, risk distribution, readiness distribution, and follow-up distribution.

## User Manual

For operator-facing details such as reply sending modes, connector cleanup behavior, business profile imports, channel adapter how-tos, and price-book formats, see [`docs/user-manual.md`](docs/user-manual.md).

## Documentation Maintenance

When the project changes, update the relevant docs in the same pass and run:

```powershell
npm run verify
```

For a docs-only pass, `npm run docs:check` runs just the stale-docs guard. `npm run product:check` runs lightweight product regression guards, including the rule that newly added Clock schedules must not inherit a public-holiday country.

## Why This Fits Track 4

QuotePilot automates a real business workflow end to end: customer inquiry intake, ambiguity handling, local tool invocation, memory-aware context retrieval, readiness gating, quote drafting, customer communication, follow-up tracking, operational metrics, and configurable human or autopilot approval controls. It uses Qwen for the reasoning and drafting step while keeping the business owner in control.
