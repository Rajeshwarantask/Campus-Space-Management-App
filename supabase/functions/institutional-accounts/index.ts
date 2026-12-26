// Privileged institutional account provisioning.
//
// Creating a Supabase Auth identity needs the Auth Admin API, which must never run with a
// service-role key in the browser. This function verifies the caller's own JWT, confirms the
// caller is an active administrator (or an active HOD provisioning a student), creates the Auth
// identity, and then calls the database RPC `admin_provision_identity` as the caller so the
// database remains the authorization and consistency boundary. If the RPC rejects the request
// the newly created Auth identity is removed again.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return reply({ error: "not_authenticated" }, 401);

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: callerData, error: callerError } = await callerClient.auth.getUser();
  if (callerError || !callerData?.user) return reply({ error: "not_authenticated" }, 401);

  const { data: roleRow } = await admin
    .from("user_roles")
    .select("role, account_status")
    .eq("user_id", callerData.user.id)
    .maybeSingle();

  if (!roleRow || roleRow.account_status !== "active") return reply({ error: "not_authorized" }, 403);

  const body = await req.json().catch(() => null);
  const role = body?.role;
  if (role !== "student" && role !== "faculty") return reply({ error: "invalid_role" }, 400);

  // HODs may provision students only; the database RPC enforces the department boundary.
  if (roleRow.role !== "admin" && !(roleRow.role === "hod" && role === "student")) {
    return reply({ error: "not_authorized" }, 403);
  }

  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const displayName = typeof body?.displayName === "string" ? body.displayName.trim() : "";
  if (!EMAIL_PATTERN.test(email) || displayName.length < 2 || displayName.length > 120) {
    return reply({ error: "invalid_account_details" }, 400);
  }
  if (password.length < 12 || password.length > 200) {
    return reply({ error: "weak_password" }, 400);
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  });
  if (createError || !created?.user) {
    return reply({ error: "account_create_failed" }, 400);
  }

  const { data: identity, error: rpcError } = await callerClient.rpc("admin_provision_identity", {
    p_user_id: created.user.id,
    p_role: role,
    p_display_name: displayName,
    p_identifier: typeof body?.identifier === "string" && body.identifier.trim() ? body.identifier.trim() : null,
    p_department_id: body?.departmentId ?? null,
    p_programme_id: body?.programmeId ?? null,
    p_cohort_id: body?.cohortId ?? null,
    p_section_id: body?.sectionId ?? null,
    p_term_id: body?.termId ?? null,
  });

  if (rpcError) {
    await admin.auth.admin.deleteUser(created.user.id).catch(() => undefined);
    const message = String(rpcError.message || "");
    const known = [
      "not_authorized", "invalid_role", "display_name_required", "department_required",
      "section_required", "section_not_found", "section_without_cohort", "section_term_mismatch",
      "section_programme_mismatch", "section_cohort_mismatch", "registration_number_required",
      "identifier_or_identity_taken", "identity_already_exists", "account_not_found",
    ];
    return reply({ error: known.includes(message) ? message : "provision_failed" }, 400);
  }

  return reply({ identity });
});
