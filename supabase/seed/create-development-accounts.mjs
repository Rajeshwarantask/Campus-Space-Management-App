/*
 * Provisions the development Auth identities listed in development_accounts.json.
 *
 * Requires: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DEV_ACCOUNT_PASSWORD
 * Run:      DEV_ACCOUNT_PASSWORD='<local dev password>' node supabase/seed/create-development-accounts.mjs
 * Rotate:   ROTATE_DEV_PASSWORD=1 DEV_ACCOUNT_PASSWORD='<new local dev password>' node supabase/seed/create-development-accounts.mjs
 *
 * The password is read from the environment and is never written to disk or printed.
 * Existing accounts are left untouched unless ROTATE_DEV_PASSWORD=1 is set, in which case every
 * seeded development account receives the provided password (used to rotate a shared dev secret).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.DEV_ACCOUNT_PASSWORD;
const rotate = process.env.ROTATE_DEV_PASSWORD === '1';

if (!supabaseUrl || !serviceRoleKey) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
if (!password || password.length < 12) throw new Error('DEV_ACCOUNT_PASSWORD must be set to at least 12 characters.');

const accounts = JSON.parse(readFileSync(join(here, 'development_accounts.json'), 'utf8'));
const adminHeaders = { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' };

async function listExistingUsers() {
  const byEmail = new Map();
  for (let page = 1; page <= 20; page += 1) {
    const response = await fetch(`${supabaseUrl}/auth/v1/admin/users?page=${page}&per_page=200`, { headers: adminHeaders });
    if (!response.ok) throw new Error(`Could not list Auth users: ${response.status}`);
    const body = await response.json();
    const users = body.users || [];
    users.forEach((user) => byEmail.set(String(user.email || '').toLowerCase(), user));
    if (users.length < 200) break;
  }
  return byEmail;
}

const existing = await listExistingUsers();
let created = 0;
let rotated = 0;

for (const account of accounts) {
  const key = account.email.toLowerCase();
  const current = existing.get(key);
  if (!current) {
    const response = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        email: account.email,
        password,
        email_confirm: true,
        user_metadata: { display_name: account.displayName },
      }),
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Could not create ${account.email}: ${response.status} ${body}`);
    }
    created += 1;
    continue;
  }
  if (rotate) {
    const response = await fetch(`${supabaseUrl}/auth/v1/admin/users/${current.id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ password, email_confirm: true }),
    });
    if (!response.ok) throw new Error(`Could not rotate password for ${account.email}: ${response.status}`);
    rotated += 1;
  }
}

console.log(`development accounts: ${accounts.length} total, ${created} created, ${rotated} rotated, ${accounts.length - created} already present`);
