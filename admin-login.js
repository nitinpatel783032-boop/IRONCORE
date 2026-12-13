/**
 * Admin login. Uses Supabase Auth (email + password).
 * After signing in we verify the user is in public.admins; non-admins are
 * signed straight back out. (RLS enforces this again on every data request.)
 */
import { getClient, isConfigured } from "./supabase.js";

const form = document.getElementById("login-form");
const status = document.getElementById("status");
const submit = document.getElementById("submit");
const label = submit.querySelector(".btn__label");

const say = (kind, msg) => { status.className = "form-status is-visible form-status--" + kind; status.textContent = msg; };
const busy = (on) => { submit.disabled = on; submit.classList.toggle("is-loading", on); label.textContent = on ? "Signing in…" : "Sign In"; };

const reason = new URLSearchParams(location.search).get("reason");
if (reason === "denied") say("err", "This account is not authorised for the admin area.");
if (reason === "expired") say("err", "Your session has ended. Please sign in again.");

if (!isConfigured()) {
  say("err", "Supabase is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in js/config.js (see README).");
  submit.disabled = true;
} else {
  // Already signed in as an admin? Go straight to the dashboard.
  getClient().then(async (sb) => {
    const { data } = await sb.auth.getSession();
    if (data.session) location.replace("dashboard.html");
  });
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isConfigured()) return;
  const email = form.email.value.trim();
  const password = form.password.value;
  if (!email || !password) return say("err", "Enter your email and password.");

  busy(true);
  try {
    const sb = await getClient();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;

    const { data: row, error: aErr } = await sb.from("admins").select("user_id").eq("user_id", data.user.id).maybeSingle();
    if (aErr || !row) {
      await sb.auth.signOut();
      return say("err", "This account is not authorised for the admin area.");
    }
    location.replace("dashboard.html");
  } catch (err) {
    // Deliberately generic: don't reveal whether the email exists.
    say("err", err?.message === "Failed to fetch" ? "Network error. Check your connection and try again." : "Sign-in failed. Check your email and password.");
  } finally {
    busy(false);
  }
});
