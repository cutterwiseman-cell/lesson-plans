// Redeems a one-time code: creates an invited account, or sets a new password.
// Public by design (the caller has no account yet); the one-time code is the authorization.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Not allowed" }, 405);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ error: "Bad request" }, 400); }
  const code = String(b.code ?? "").slice(0, 40);
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 200);
  const name = String(b.name ?? "").trim().slice(0, 80);
  const password = String(b.password ?? "");
  if (password.length < 8 || password.length > 72) return reply({ error: "Use a password of 8 to 72 characters." }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: inv, error } = await db.rpc("claim_invite", { p_code: code });
  if (error) { console.error(error.message); return reply({ error: "Something went wrong. Try again." }, 500); }
  if (!inv) return reply({ error: "That code isn’t valid. It may have been used already or expired." }, 400);
  const release = () => db.from("invites").update({ used_at: null }).eq("id", inv.id);

  if (inv.kind === "reset") {
    const { data, error: e } = await db.auth.admin.updateUserById(inv.target_user, { password });
    if (e) { await release(); return reply({ error: e.message }, 400); }
    return reply({ email: data.user.email });
  }

  if (!/^\S+@\S+\.\S+$/.test(email)) { await release(); return reply({ error: "Enter a valid email address." }, 400); }
  const { data, error: e } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (e) {
    await release();
    return reply({ error: /already/i.test(e.message) ? "That email already has an account. Sign in instead." : e.message }, 400);
  }
  const { error: e2 } = await db.from("members").insert({ user_id: data.user.id, email, name, is_owner: inv.make_owner });
  if (e2) {
    console.error(e2.message);
    await db.auth.admin.deleteUser(data.user.id); await release();
    return reply({ error: "Something went wrong. Try again." }, 500);
  }
  return reply({ email });
});
