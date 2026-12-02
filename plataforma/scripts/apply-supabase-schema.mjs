#!/usr/bin/env node
/**
 * Aplica supabase/migrations/20261202120000_porcicola_ops.sql al proyecto.
 *
 * Usa UNA de:
 *   SUPABASE_ACCESS_TOKEN  → Management API (experimental /database/query)
 *   DATABASE_URL           → psql/pg connection string
 *
 * Ejemplo:
 *   SUPABASE_ACCESS_TOKEN=sbp_xxx node scripts/apply-supabase-schema.mjs
 *   DATABASE_URL='postgresql://...' node scripts/apply-supabase-schema.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const SQL_PATH = join(ROOT, "supabase/migrations/20261202120000_porcicola_ops.sql");
const PROJECT_REF = process.env.SUPABASE_PROJECT_REF || "xfgjlhrsacjqhalfcuam";

const sql = readFileSync(SQL_PATH, "utf8");

async function viaManagementApi(token) {
  const url = `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: sql }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Management API ${res.status}: ${text.slice(0, 800)}`);
  }
  console.log("Schema aplicado vía Management API.");
  if (text) console.log(text.slice(0, 400));
}

async function viaDatabaseUrl(databaseUrl) {
  let pg;
  try {
    ({ default: pg } = await import("pg"));
  } catch {
    throw new Error("Instala pg: npm i -D pg");
  }
  const client = new pg.Client({ connectionString: databaseUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query(sql);
    console.log("Schema aplicado vía DATABASE_URL.");
  } finally {
    await client.end();
  }
}

const token = process.env.SUPABASE_ACCESS_TOKEN;
const dbUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;

if (token) {
  await viaManagementApi(token);
} else if (dbUrl) {
  await viaDatabaseUrl(dbUrl);
} else {
  console.error(`Falta SUPABASE_ACCESS_TOKEN o DATABASE_URL.

Opciones:
1) Crea un Access Token en https://supabase.com/dashboard/account/tokens
   y corre: SUPABASE_ACCESS_TOKEN=sbp_... node scripts/apply-supabase-schema.mjs

2) Copia la Database URL (Settings → Database) y corre:
   DATABASE_URL='postgresql://...' node scripts/apply-supabase-schema.mjs

3) Pega el contenido de:
   ${SQL_PATH}
   en SQL Editor del proyecto ${PROJECT_REF}.`);
  process.exit(1);
}
