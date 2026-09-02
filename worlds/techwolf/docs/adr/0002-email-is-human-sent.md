# The engine prepares email; a human sends it

The PRD calls for `publish-account` to send a real test email on publish. A hard, hook-enforced global rule forbids the AI from sending email by any means (admin-only, triggered manually). We resolve the conflict in the rule's favour: `publish-account` renders the final approved email to ready-to-send artifacts — an `.eml` file plus a pre-filled compose link (Gmail compose / `mailto:`) with the image and the "Let's talk" link — and the **human (admin) clicks send**. The AI does everything up to transmission; it never transmits.

## Consequences

- The real email still lands in the inbox and the real "Let's talk" click is still captured, so the acquisition → activation demo spine and the learn dashboard are intact.
- This reinforces the PRD's own human-in-the-loop gate rather than fighting it: "publish" means "approve and open the ready-to-send email."
- For the click to be captured from the email, the Let's-talk link must point at a reachable page. Same-machine demo → `localhost`. Opening the email on a separate device would require a tunnel (ngrok/cloudflared) — deferred to the hosting decision.
- No SMTP/mailer credentials or send code live in the repo.
