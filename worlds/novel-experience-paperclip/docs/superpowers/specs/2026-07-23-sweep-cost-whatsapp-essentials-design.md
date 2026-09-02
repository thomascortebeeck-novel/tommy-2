# Sweep cost reduction · WhatsApp essentials delivery — design (2026-07-23)

Operator request: (1) avoid the every-10-minutes Cloud Run wakeups; (2) determine whether WhatsApp-based authentication removes the need for a Meta template for the T-24h essentials send.

## 1. Sweep cost — facts first, then the fix

**What runs today** (infra/main.tf, all Cloud Scheduler → Cloud Run worker):
- `dayof_sweep` every 10 min (4,320 invocations/month)
- `dispatch` every 5 min + `dispatch_push` every 5 min (8,640 + 8,640/month)
- Worker + API both have `min_instance_count = 0` (scale to zero) and CPU billed only during requests.

**What it actually costs**: ~21,600 short requests/month × ~1–3 s ≈ 20–65k vCPU-seconds. Cloud Run's free tier is 180k vCPU-s + 2M requests/month, so today's compute bill for the sweeps is **≈ €0 (inside the free tier)**; Cloud Scheduler adds ~$0.20/month (first 3 jobs free). The cost fear is understandable but the current design is already cheap — the fix below is hygiene + headroom, not a rescue.

**The real waste**: bookings exist ONLY on Friday/Saturday evenings, yet the fine-grained cadence runs 24/7. ~85% of invocations scan an empty window.

### Fix — phase 1 (recommended, Terraform-only, no code): booking-aware cadence

Split each sweep into two Scheduler jobs with `time_zone = "Europe/Brussels"` (DST-safe):

| Job | Cron | Purpose |
|---|---|---|
| `dayof_sweep_evening` | `*/10 15-23 * * 5,6` | game-slot resolution + timeline fidelity while evenings actually run |
| `dayof_sweep_base` | `0 * * * *` (hourly) | status transitions, refunds, **T-24h essentials**, reminders — all tolerate ≤1h lag |
| `dispatch_evening` / `dispatch_push_evening` | `*/5 15-23 * * 5,6` | outbox backstop at evening fidelity |
| `dispatch_base` / `dispatch_push_base` | `0 * * * *` | Cloud Tasks is the exact-time primary path; hourly reconciliation suffices off-peak |

Effect: ~21,600 → ~3,900 invocations/month (−82%), zero behavior change users can see. The T-24h essentials message arrives between T-24h and T-23h ("24 hours ahead" stays honest); day-of message timing keeps its 5–10-min fidelity exactly when it matters because exact-time Cloud Tasks remain the primary delivery path and the fine cadence covers Fri/Sat evenings.

Acceptance: worker tests unchanged (cadence is infra); Terraform plan shows 6 jobs; a Thursday-evening essentials case verified with an hourly `asOf` sequence in the existing unit harness.

### Fix — phase 2 (optional, later): exact-time Cloud Tasks for essentials

When a booking transitions to `confirmed`, enqueue a Cloud Task scheduled at `start − 24h` hitting a small `/tasks/essentials` endpoint (idempotent — same dedupe keys). Then even the hourly base sweep is just a backstop. Only worth doing if phase 1's ≤1h send-window ever feels too loose; costs ~€0 (Cloud Tasks free tier 1M ops).

## 2. WhatsApp essentials — research verdict

**Question**: users authenticate via WhatsApp (OTP) — does that open the messaging window so we can skip the Meta template?

**Answer: no.** The rules (verified against current Meta/BSP documentation):
- The 24h customer-service window opens ONLY on an **inbound user message** (typed message or button tap) and resets with each one. Business-initiated messages outside a window MUST be pre-approved templates.
- **Receiving an authentication/OTP template does not open a window** — it's a business-initiated send. Our users type the code into the app; they never reply in WhatsApp, so no window opens.
- Since Meta's July 2025 per-message pricing: **utility templates are FREE when a service window happens to be open**, charged (~€0.03–0.05 in NL/BE) outside one; authentication templates are always charged.
- At T-24h the last user interaction is typically days old (booking day) → window closed → **a utility template is unavoidable** for a WhatsApp essentials send. This is also why the existing platform is template-only end to end (hard rail §24.2) — nothing changes philosophically.

### Recommended design: one utility template WITH a quick-reply button

Template `essentials_24h` (NL + EN), category **Utility**, body skeleton:

> Hoi {{1}}! Nog 24 uur tot jullie ervaring (morgen om {{2}}). De essentials:
> {{3}}
> Tot morgen! 🎉

…where {{3}} is the composer's venue-anonymous block (dress codes, must-knows, min age — the module built in H4 already produces exactly this). Plus one quick-reply button **"👍 Helder!"**.

Why the button matters: a tap is an inbound message → it **opens the 24h service window** that then covers the entire experience day — making the day-of utility sends that follow FREE and enabling free-form fallbacks. The essentials message doubles as the window-opener for the whole evening.

Fallback if Meta rejects the long {{3}} parameter: a short nudge template ("Jullie essentials voor morgen om {{1}} staan klaar — tik om ze te zien" + button) whose tap opens the window, after which the full composed message goes out free-form through the existing button-reply engine. Same end state, one extra tap.

### Implementation slices (after Meta approves the templates — ops step in Business Manager first)

1. **Ops (operator)**: create `essentials_24h_nl` / `essentials_24h_en` utility templates in WhatsApp Manager; approval for utility templates is usually fast. Nothing ships until approved.
2. **PR (small)**: add the `essentials_24h` whatsapp allowlist row (`templateId: "essentials_24h"`, `whatsapp: { type: "template" }`) — its deliberate absence is today's guard; add the WA enqueue in the same sweep pass (insert into `whatsapp_messages` with step_key `essentials_24h`, existing outbox/dispatch does the rest); worker test: WA row enqueued alongside push+email, still fire-once.
3. Costs at current volume: a few cents per booking week — negligible; the button-tap window makes the subsequent day-of templates free for every couple who taps.

## Order of work
1. Phase-1 cadence change (Terraform PR — smallest, immediate savings).
2. Operator creates the two Meta templates → on approval, the WA-essentials PR.
3. Phase-2 exact-time Cloud Tasks only if ever needed.
