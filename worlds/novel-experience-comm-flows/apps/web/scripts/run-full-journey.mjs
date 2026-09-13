/**
 * Full-journey runner — boots the real stack (api :8091, worker :8092, vite e2e
 * :4173) against the local `novel-db` Postgres, then runs e2e/full-journey.spec.ts
 * with E2E_JOURNEY=1. See docs/e2e-journey-runbook.md.
 *
 * Rails: E2E_TEST_MODE forces capture transports (no real email/WhatsApp), Stripe
 * is signature-simulated (no key configured, no account contacted).
 */
import { spawn, execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const repoRoot = path.resolve(webDir, "../..");

const DB_URL = process.env.JOURNEY_DATABASE_URL ?? "postgres://novel:novel@localhost:5432/novel";
const API_PORT = 8091;
const WORKER_PORT = 8092;
const WEB_PORT = 4173;
const WORKER_SECRET = "e2e-worker-secret";
const PARTNER_SECRET = "e2e-partner-secret";
const STRIPE_SECRET = "whsec_e2e_journey_test";
const ADMIN_UID = "e2e-journey-admin";

const children = [];

function boot(name, cwd, args, extraEnv) {
  const child = spawn("pnpm", args, {
    cwd,
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, ...extraEnv },
  });
  child.stdout.on("data", (d) => process.stdout.write(`[${name}] ${d}`));
  child.stderr.on("data", (d) => process.stderr.write(`[${name}] ${d}`));
  child.on("exit", (code) => console.log(`[${name}] exited (${code})`));
  children.push(child);
  return child;
}

function killAll() {
  for (const c of children) {
    if (c.exitCode === null) {
      try {
        if (process.platform === "win32") {
          execSync(`taskkill /pid ${c.pid} /T /F`, { stdio: "ignore" });
        } else {
          c.kill("SIGTERM");
        }
      } catch {
        /* already gone */
      }
    }
  }
}

async function waitHttp(name, url, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await fetch(url);
      console.log(`[runner] ${name} is up (${url})`);
      return;
    } catch {
      if (Date.now() > deadline) throw new Error(`${name} did not come up at ${url}`);
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

const sharedEnv = {
  DATABASE_URL: DB_URL,
  NODE_ENV: "development",
  E2E_TEST_MODE: "1",
  PARTNER_CONFIRM_TIMEOUT_MS: "2000",
  WORKER_SHARED_SECRET: WORKER_SECRET,
  PARTNER_WEBHOOK_SECRET: PARTNER_SECRET,
};

try {
  // Preflight: Postgres reachable? (podman container `novel-db` must be running)
  const pg = await import("pg");
  const pool = new pg.default.Pool({ connectionString: DB_URL, max: 1 });
  await pool.query("SELECT 1");
  await pool.end();
  console.log("[runner] Postgres reachable");

  boot("api", path.join(repoRoot, "services/api"), ["exec", "tsx", "src/index.ts"], {
    ...sharedEnv,
    API_PORT: String(API_PORT),
    WORKER_URL: `http://localhost:${WORKER_PORT}`,
    FRONTEND_URL: `http://localhost:${WEB_PORT}`,
    ADMIN_UIDS: ADMIN_UID,
    // Hermetic payments: an empty key blocks dotenv's .env fill-in, so checkout
    // takes the keyless passthrough and payment is proven via the SIGNED webhook
    // simulation below — the journey never depends on checkout.stripe.com being
    // reachable. (Webhook signature verification needs only the secret.)
    STRIPE_SECRET_KEY: "",
    STRIPE_WEBHOOK_SECRET: STRIPE_SECRET,
  });
  boot("worker", path.join(repoRoot, "services/worker"), ["exec", "tsx", "src/index.ts"], {
    ...sharedEnv,
    WORKER_PORT: String(WORKER_PORT),
    API_BASE_URL: `http://localhost:${API_PORT}`,
    DAYOF_OFFSETS_COMPRESSED: "1",
  });
  boot("web", webDir, ["exec", "vite", "--mode", "e2e", "--port", String(WEB_PORT), "--strictPort"], {
    VITE_API_BASE_URL: `http://localhost:${API_PORT}`,
  });

  await waitHttp("api", `http://localhost:${API_PORT}/browse`);
  await waitHttp("worker", `http://localhost:${WORKER_PORT}/`);
  await waitHttp("web", `http://localhost:${WEB_PORT}/`);

  console.log("[runner] stack up — running the journey spec");
  const exit = await new Promise((resolve) => {
    const pw = spawn(
      "pnpm",
      ["exec", "playwright", "test", "e2e/full-journey.spec.ts", "--project=chromium", "--reporter=list"],
      {
        cwd: webDir,
        shell: true,
        stdio: "inherit",
        env: {
          ...process.env,
          E2E_JOURNEY: "1",
          JOURNEY_API_URL: `http://localhost:${API_PORT}`,
          JOURNEY_WORKER_URL: `http://localhost:${WORKER_PORT}`,
          JOURNEY_DATABASE_URL: DB_URL,
          WORKER_SHARED_SECRET: WORKER_SECRET,
          PARTNER_WEBHOOK_SECRET: PARTNER_SECRET,
          STRIPE_WEBHOOK_SECRET: STRIPE_SECRET,
          JOURNEY_ADMIN_UID: ADMIN_UID,
        },
      },
    );
    pw.on("exit", resolve);
  });
  process.exitCode = exit ?? 1;
} catch (err) {
  console.error("[runner] failed:", err);
  process.exitCode = 1;
} finally {
  killAll();
}
