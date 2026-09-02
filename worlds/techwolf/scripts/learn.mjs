#!/usr/bin/env node
// CLI wrapper for the learn job (deterministic — no model call). Per ADR-0009.
// Usage: node scripts/learn.mjs            (all accounts with events)
//        node scripts/learn.mjs "Bank of America"
import { slugify } from "../lib/paths.mjs";
import { runLearn } from "../lib/learn.mjs";

const slug = process.argv[2] ? slugify(process.argv[2]) : null;
const summaries = runLearn(slug);
console.log(JSON.stringify({ ok: true, ranAt: new Date().toISOString(), accounts: summaries }, null, 2));
