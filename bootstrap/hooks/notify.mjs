#!/usr/bin/env node
// Claude Code notify hook. Shows a Windows balloon notification.
// Usage: node notify.mjs "<label>"   (label e.g. "Finished" or "Needs input")
// Reads hook JSON on stdin; enriches the message with cwd / event message.
// Silent-success, never throws (a crashing notify hook must not break the turn).
import { spawn } from "node:child_process";
import path from "node:path";

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    if (process.stdin.isTTY) return resolve("");
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => (data += c));
    process.stdin.on("end", () => resolve(data));
    setTimeout(() => resolve(data), 800); // don't hang
  });
}

const sanitize = (s) =>
  String(s ?? "").replace(/['"`\r\n]/g, " ").slice(0, 200).trim();

const label = sanitize(process.argv[2] || "Done");

let payload = {};
try {
  payload = JSON.parse((await readStdin()) || "{}");
} catch {
  payload = {};
}

const cwd = payload.cwd || process.cwd();
const project = path.basename(cwd);
// Notification events carry a `message`; Stop events don't.
const detail = sanitize(payload.message || `Project: ${project}`);
const title = sanitize(`Claude Code — ${label}`);

const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$n = New-Object System.Windows.Forms.NotifyIcon
$n.Icon = [System.Drawing.SystemIcons]::Information
$n.BalloonTipTitle = '${title}'
$n.BalloonTipText = '${detail}'
$n.Visible = $true
$n.ShowBalloonTip(5000)
Start-Sleep -Seconds 5
$n.Dispose()
`;

try {
  const child = spawn(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps],
    { detached: true, stdio: "ignore", windowsHide: true }
  );
  child.unref();
} catch {
  // ignore — notification is best-effort
}
process.exit(0);
