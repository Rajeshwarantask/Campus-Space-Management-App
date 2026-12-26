// Server-controlled institutional identifier sign-in.
//
// Students sign in with their registration number + department, Faculty and HOD with their
// institutional staff identifier, Administrators with their institutional email (handled by the
// standard Supabase password sign-in in the client). This function resolves the identifier to the
// authoritative Auth identity with the service role, performs the password grant with the anon
// key and returns only the session. Identifier-to-email mappings are never returned, and every
// failure returns the same generic message.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GENERIC_ERROR = "Invalid identifier or password.";
const MAX_FAILURES = 8;
const WINDOW_MINUTES = 15;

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

  const body = await req.json().catch(() => null);
  const identifier = typeof body?.identifier === "string" ? body.identifier.trim().toUpperCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const departmentCode = typeof body?.departmentCode === "string" ? body.departmentCode.trim().toUpperCase() : "";
  const mode = body?.mode === "faculty" ? "faculty" : "student";

  if (identifier.length < 3 || identifier.length > 64 || password.length < 6 || password.length > 200) {
    return reply({ error: GENERIC_ERROR }, 401);
  }
  if (mode === "student" && !departmentCode) {
    return reply({ error: "Choose your department." }, 400);
  }

  const rateKey = `${mode}:${identifier}`;
  const since = new Date(Date.now() - WINDOW_MINUTES * 60_000).toISOString();
  const { count } = await admin
    .from("auth_attempts")
    .select("id", { count: "exact", head: true })
    .eq("identifier", rateKey)
    .eq("succeeded", false)
    .gte("attempted_at", since);
  if ((count ?? 0) >= MAX_FAILURES) {
    return reply({ error: "Too many sign-in attempts. Try again in a few minutes." }, 429);
  }

  const record = async (succeeded: boolean) => {
    await admin.from("auth_attempts").insert({ identifier: rateKey, succeeded });
  };

  let userId: string | null = null;

  if (mode === "student") {
    const { data: profile } = await admin
      .from("student_profiles")
      .select("id")
      .ilike("registration_number", identifier)
      .maybeSingle();
    if (profile?.id) {
      // The selected department must match the student's authoritative enrolment or admission
      // programme. Department selection is a scoping check, never proof of identity.
      const { data: matches } = await admin.rpc("login_student_in_department", {
        p_student_id: profile.id,
        p_department_code: departmentCode,
      });
      if (matches === true) userId = profile.id;
    }
  } else {
    const { data: profile } = await admin
      .from("faculty_profiles")
      .select("id")
      .ilike("staff_identifier", identifier)
      .maybeSingle();
    userId = profile?.id ?? null;
  }

  if (!userId) {
    await record(false);
    return reply({ error: GENERIC_ERROR }, 401);
  }

  const { data: authUser, error: userError } = await admin.auth.admin.getUserById(userId);
  const email = authUser?.user?.email;
  if (userError || !email) {
    await record(false);
    return reply({ error: GENERIC_ERROR }, 401);
  }

  const tokenResponse = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (!tokenResponse.ok) {
    await record(false);
    return reply({ error: GENERIC_ERROR }, 401);
  }

  const session = await tokenResponse.json();
  await record(true);
  return reply({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: session.expires_in,
    token_type: session.token_type,
  });
});
