/**
 * Free-trial enquiry form.
 *  - client-side validation with per-field messages
 *  - loading state + double-submit protection
 *  - saves to Supabase table `enquiries` (public INSERT only, enforced by RLS)
 *  - NEVER shows success unless the database confirms the insert
 */
import { getClient, isConfigured } from "./supabase.js";

const form = document.getElementById("trial-form");
if (form) init();

function init() {
  const status = document.getElementById("form-status");
  const submit = document.getElementById("trial-submit");
  const label = submit.querySelector(".btn__label");

  // Date: today or later, within one year.
  const dateEl = form.elements.preferred_date;
  const today = new Date();
  const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  dateEl.min = iso(today);
  dateEl.max = iso(new Date(today.getFullYear() + 1, today.getMonth(), today.getDate()));

  // Pre-select plan from ?plan=Elite
  const plan = new URLSearchParams(location.search).get("plan");
  if (plan) {
    const opt = [...form.elements.interest.options].find((o) => o.value === plan);
    if (opt) form.elements.interest.value = plan;
  }

  const setError = (name, msg) => {
    const field = form.elements[name];
    const errEl = document.getElementById("e-" + ({ full_name: "name", preferred_date: "date", preferred_time: "time" }[name] || name));
    if (errEl) errEl.textContent = msg || "";
    if (field) field.setAttribute("aria-invalid", msg ? "true" : "false");
  };

  /** Returns { values, firstInvalid } */
  function validate() {
    const f = form.elements;
    const v = {
      full_name: f.full_name.value.trim().replace(/\s+/g, " "),
      phone: f.phone.value.trim(),
      email: f.email.value.trim(),
      interest: f.interest.value,
      preferred_date: f.preferred_date.value,
      preferred_time: f.preferred_time.value,
      consent: f.consent.checked,
    };
    const errs = {};
    if (v.full_name.length < 2) errs.full_name = "Please enter your full name.";
    else if (!/^[\p{L}][\p{L}\s.'-]{1,79}$/u.test(v.full_name)) errs.full_name = "Name can contain letters, spaces and . ' - only.";

    const digits = v.phone.replace(/[\s()+-]/g, "");
    if (!/^\d{10,15}$/.test(digits)) errs.phone = "Enter a valid phone number (10–15 digits).";
    v.phone = digits;

    if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email)) errs.email = "Enter a valid email address or leave it blank.";
    if (!v.interest) errs.interest = "Please choose what you're interested in.";
    if (!v.preferred_date) errs.preferred_date = "Pick a preferred visit date.";
    else if (v.preferred_date < dateEl.min || v.preferred_date > dateEl.max) errs.preferred_date = "Choose a date from today up to one year ahead.";
    if (!v.preferred_time) errs.preferred_time = "Pick a preferred time.";
    if (!v.consent) errs.consent = "Please tick the consent box so we can contact you.";

    ["full_name", "phone", "email", "interest", "preferred_date", "preferred_time", "consent"].forEach((n) => setError(n, errs[n]));
    const firstKey = Object.keys(errs)[0];
    return { values: v, firstInvalid: firstKey ? f[firstKey] : null };
  }

  const showStatus = (kind, msg) => {
    status.className = "form-status is-visible form-status--" + kind;
    status.textContent = msg;
  };
  const setLoading = (on) => {
    submit.disabled = on;
    submit.classList.toggle("is-loading", on);
    label.textContent = on ? "Sending…" : "Request Free Trial";
  };

  // Clear a field's error as soon as the user edits it.
  form.addEventListener("input", (e) => { if (e.target.name) setError(e.target.name, ""); });
  form.addEventListener("change", (e) => { if (e.target.name) setError(e.target.name, ""); });

  let submitting = false;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitting) return; // prevent double submission
    status.className = "form-status";

    const { values, firstInvalid } = validate();
    if (firstInvalid) { firstInvalid.focus(); return; }

    // Honeypot: bots fill hidden fields. Pretend nothing happened, send nothing.
    if (form.elements.website.value) return;

    if (!isConfigured()) {
      showStatus("err", "Online enquiries aren't switched on yet for this demo (backend not configured). Please use the WhatsApp button to reach us.");
      return;
    }

    submitting = true;
    setLoading(true);
    try {
      const sb = await getClient();
      const { error } = await sb.from("enquiries").insert({
        full_name: values.full_name,
        phone: values.phone,
        email: values.email || null,
        interest: values.interest,
        preferred_date: values.preferred_date,
        preferred_time: values.preferred_time,
        consent: true,
      }); // no .select(): the public role may insert but never read enquiries

      if (error) {
        if (error.code === "23505") {
          showStatus("ok", "We already have an enquiry from this number for that date. Our team will be in touch.");
        } else {
          throw error;
        }
      } else {
        showStatus("ok", "Thank you! Your free-trial request has been received. We'll contact you shortly to confirm.");
        form.reset();
      }
    } catch (err) {
      console.error("[IRONCORE] enquiry failed:", err);
      showStatus("err", "Sorry — we couldn't save your enquiry. Please try again, or message us on WhatsApp.");
    } finally {
      setLoading(false);
      submitting = false;
    }
  });
}
