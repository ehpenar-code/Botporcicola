#!/usr/bin/env node
/**
 * Crea o actualiza los 4 usuarios de rol + filas en user_roles.
 *
 * Lee .env: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 *
 * Password por defecto: 123456 (override con SEED_PASSWORD=…)
 * Para 1234: baja el mínimo en Supabase Auth a 4 y usa SEED_PASSWORD=1234.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

function loadEnv() {
  const envPath = join(ROOT, ".env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!m) continue;
    if (!process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

loadEnv();

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.SEED_PASSWORD || "123456";

if (!url || !key) {
  console.error("Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const admin = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const users = [
  { email: "admin@porcicola.local", full_name: "Admin General", role: "general" },
  { email: "comercial@porcicola.local", full_name: "Comercial", role: "comercial" },
  { email: "contable@porcicola.local", full_name: "Contable", role: "contable" },
  { email: "carnicero@porcicola.local", full_name: "Carnicero", role: "carnicero" },
];

async function findUserIdByEmail(email) {
  const listed = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  return listed.data?.users?.find((x) => x.email === email)?.id ?? null;
}

for (const u of users) {
  let userId = null;
  const { data, error } = await admin.auth.admin.createUser({
    email: u.email,
    password,
    email_confirm: true,
    user_metadata: { full_name: u.full_name },
  });

  if (error && /already|registered|exists/i.test(error.message)) {
    userId = await findUserIdByEmail(u.email);
    if (userId) {
      const upd = await admin.auth.admin.updateUserById(userId, {
        password,
        email_confirm: true,
        user_metadata: { full_name: u.full_name },
      });
      if (upd.error) {
        console.error("update password", u.email, upd.error.message);
        continue;
      }
      console.log("UPDATED password", u.role, u.email);
    }
  } else if (error) {
    console.error(u.email, error.message);
    continue;
  } else {
    userId = data?.user?.id ?? null;
    console.log("CREATED", u.role, u.email);
  }

  if (!userId) userId = data?.user?.id ?? (await findUserIdByEmail(u.email));
  if (!userId) {
    console.error("No se pudo resolver id de", u.email);
    continue;
  }

  await admin.from("profiles").upsert({ id: userId, full_name: u.full_name, email: u.email, active: true });
  const { error: roleErr } = await admin.from("user_roles").upsert(
    { user_id: userId, role: u.role },
    { onConflict: "user_id" },
  );
  if (roleErr) console.error("rol", u.email, roleErr.message);
  else if (!error || /already|registered|exists/i.test(error.message)) {
    /* already logged */
  }
}

console.log("\nPassword:", password);
console.log("Recuerda: CREDENCIALES.local.md (no va a git)");
