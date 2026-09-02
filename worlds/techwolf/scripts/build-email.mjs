#!/usr/bin/env node
// CLI wrapper around lib/email.mjs. Per ADR-0002 this PREPARES a ready-to-send email;
// it NEVER sends. Recipient defaults to the webinar subscriber's email (ADR-0009).
//
// Usage: node scripts/build-email.mjs --company "Bank of America" [--to addr] [--port 3000]
import { buildEmail } from "../lib/email.mjs";

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : def;
}

const result = buildEmail({
  company: arg("company", "Bank of America"),
  to: arg("to", null),
  port: arg("port", null),
});

if (!result.ok) {
  console.error(JSON.stringify(result));
  process.exit(1);
}
console.log(JSON.stringify({ ...result, note: "Prepared only. A human presses send (ADR-0002)." }, null, 2));
