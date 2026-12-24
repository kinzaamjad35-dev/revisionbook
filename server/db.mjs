// Database adapter. Production: Supabase Postgres via DATABASE_URL (pooler, prepare:false).
// Demo/tests: PGlite (Postgres compiled to WASM) in memory — same SQL, nothing to install.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { seed } from './seed.mjs';
import { persistOn, syncIn, flush } from './persist.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let ready = null;
let dirty = false;

async function open() {
  let q, kind;
  if (process.env.DATABASE_URL) {
    const postgres = (await import('postgres')).default;
    const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 3, idle_timeout: 20, connect_timeout: 10, onnotice: () => {} });
    q = async (text, params = []) => [...(await sql.unsafe(text, params))];
    kind = 'postgres';
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const db = new PGlite(process.env.PGLITE_DIR || undefined);
    await db.waitReady;
    q = async (text, params = []) => {
      const r = await db.query(text, params);
      if (r.affectedRows && /^\s*(insert|update|delete)/i.test(text)) dirty = true;
      return r.rows;
    };
    q.exec = (text) => db.exec(text);
    kind = 'pglite';
  }
  const schema = readFileSync(path.join(here, 'schema.sql'), 'utf8');
  if (kind === 'pglite') await q.exec(schema);
  if (kind !== 'pglite') for (const stmt of schema.split(/;\s*\n/).map(s => s.replace(/--.*$/gm, '').trim()).filter(Boolean)) await q(stmt);
  // migrations for existing databases (schema.sql only creates missing tables)
  if (kind === 'pglite') await q.exec('alter table kms.unlock_codes add column if not exists days int;');
  else await q('alter table kms.unlock_codes add column if not exists days int');
  if (kind === 'pglite' && persistOn()) { const loaded = await syncIn(q, true); dirty = false; if (!loaded) { await seed(q); await flush(q); } }
  else await seed(q);
  dirty = false;
  return { q, kind };
}

export function db() {
  if (!ready) ready = open().catch(e => { ready = null; throw e; });
  return ready;
}
export async function q(text, params) { return (await db()).q(text, params); }
export async function one(text, params) { return (await q(text, params))[0] || null; }
// tests only
export function _reset() { ready = null; }

// Demo persistence hooks around each API request (no-ops in production / tests).
export async function beforeRequest() { if (!persistOn()) return; const d = await db(); if (d.kind === 'pglite' && await syncIn(d.q)) dirty = false; }
export async function afterRequest() { if (!persistOn() || !dirty) return; dirty = false; const d = await db(); await flush(d.q); }
