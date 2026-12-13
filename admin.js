/**
 * IRONCORE admin dashboard.
 *
 * SECURITY NOTES
 *  - The page first checks for a Supabase session AND a row in public.admins.
 *    This only decides what the UI shows. The real enforcement is Row Level
 *    Security in database/schema.sql: even if someone bypasses this script,
 *    the database rejects every read/write that is not from an admin.
 *  - Only the public anon key is used. No service-role key exists in this repo.
 *  - Values from the database are inserted with textContent (see dom.js).
 */
import { getClient } from "./supabase.js";
import { h, inr, safeUrl } from "./dom.js";

const $ = (id) => document.getElementById(id);
const view = $("view");
const MAX_IMG = 5 * 1024 * 1024;
const IMG_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const STATUSES = ["new", "contacted", "confirmed", "closed"];

let sb = null;
let user = null;

/* ---------------------------------------------------------------- helpers */
function toast(msg, kind = "ok") {
  const t = h("div", { class: "toast toast--" + kind }, msg);
  $("toasts").append(t);
  setTimeout(() => t.remove(), kind === "err" ? 7000 : 3500);
}
const errMsg = (e) => e?.message || String(e);
const fmtDate = (s) => new Date(s).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
const fmtDay = (s) => new Date(s + "T00:00:00").toLocaleDateString("en-IN", { dateStyle: "medium" });
const pill = (s) => h("span", { class: "pill pill--" + s }, s);

/** Run an async action, toast on failure. Returns result or undefined. */
async function run(fn, okMsg) {
  try {
    const r = await fn();
    if (okMsg) toast(okMsg);
    return r ?? true;
  } catch (e) {
    console.error(e);
    toast(errMsg(e), "err");
    return undefined;
  }
}
const check = (res) => { if (res.error) throw res.error; return res.data; };

function validateImage(file) {
  if (!IMG_TYPES[file.type]) throw new Error(`"${file.name}": only JPG, PNG or WebP images are allowed.`);
  if (file.size > MAX_IMG) throw new Error(`"${file.name}": image must be 5 MB or smaller.`);
}
/** Upload to the public "media" bucket under a random name; returns { path, url }. */
async function uploadImage(file, folder) {
  validateImage(file);
  const path = `${folder}/${crypto.randomUUID()}.${IMG_TYPES[file.type]}`;
  const { error } = await sb.storage.from("media").upload(path, file, { contentType: file.type, upsert: false, cacheControl: "31536000" });
  if (error) throw error;
  return { path, url: sb.storage.from("media").getPublicUrl(path).data.publicUrl };
}
const removeFile = async (path) => { if (path) await sb.storage.from("media").remove([path]); };

/* ------------------------------------------------------------ modal forms */
const modal = $("modal");
/**
 * Generic form dialog.
 * fields: [{ name, label, type, required, maxlength, min, max, options, hint, accept, multiple }]
 * onSubmit(values) may throw; the dialog then stays open and shows the error.
 */
function openForm({ title, fields, values = {}, submitLabel = "Save", onSubmit, extra }) {
  return new Promise((resolve) => {
    const err = h("p", { class: "field__error", role: "alert" });
    const inputs = {};
    const rows = fields.map((f) => {
      const id = "m-" + f.name;
      let input;
      if (f.type === "textarea") input = h("textarea", { id, name: f.name, maxlength: f.maxlength, rows: 5 });
      else if (f.type === "select") input = h("select", { id, name: f.name }, f.options.map((o) => h("option", { value: o }, o)));
      else if (f.type === "checkbox") input = h("input", { id, name: f.name, type: "checkbox" });
      else if (f.type === "file") input = h("input", { id, name: f.name, type: "file", accept: f.accept || "image/jpeg,image/png,image/webp", multiple: f.multiple });
      else input = h("input", { id, name: f.name, type: f.type || "text", maxlength: f.maxlength, min: f.min, max: f.max, step: f.step });
      if (f.required) input.required = true;
      const v = values[f.name];
      if (f.type === "checkbox") input.checked = Boolean(v);
      else if (f.type !== "file" && v != null) input.value = v;
      inputs[f.name] = input;
      return f.type === "checkbox"
        ? h("label", { class: "check", for: id }, input, h("span", {}, f.label))
        : h("div", { class: "field" }, h("label", { for: id }, f.label), input, f.hint && h("small", {}, f.hint));
    });

    const saveBtn = h("button", { class: "btn btn--gold btn--sm", type: "submit" }, submitLabel);
    const cancel = h("button", { class: "btn btn--ghost btn--sm", type: "button", onclick: () => modal.close() }, "Cancel");
    const form = h("form", { method: "dialog" },
      h("div", { class: "modal__head" }, h("h2", {}, title),
        h("button", { class: "btn btn--ghost btn--sm", type: "button", "aria-label": "Close", onclick: () => modal.close() }, "✕")),
      h("div", { class: "modal__body" }, extra, rows, err),
      h("div", { class: "modal__foot" }, cancel, saveBtn));

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const out = {};
      for (const f of fields) {
        const el = inputs[f.name];
        if (f.type === "checkbox") out[f.name] = el.checked;
        else if (f.type === "file") out[f.name] = [...el.files];
        else if (f.type === "number") out[f.name] = el.value === "" ? null : Number(el.value);
        else out[f.name] = el.value.trim();
      }
      saveBtn.disabled = true; saveBtn.textContent = "Saving…"; err.textContent = "";
      try { await onSubmit(out); modal.close(); }
      catch (ex) { err.textContent = errMsg(ex); saveBtn.disabled = false; saveBtn.textContent = submitLabel; }
    });

    modal.replaceChildren(form);
    modal.addEventListener("close", () => resolve(), { once: true });
    modal.showModal();
  });
}

const confirmBox = (title, text) => new Promise((resolve) => {
  let ok = false;
  const form = h("form", { method: "dialog" },
    h("div", { class: "modal__head" }, h("h2", {}, title)),
    h("div", { class: "modal__body" }, h("p", {}, text)),
    h("div", { class: "modal__foot" },
      h("button", { class: "btn btn--ghost btn--sm", type: "button", onclick: () => modal.close() }, "Cancel"),
      h("button", { class: "btn btn--danger btn--sm", type: "submit", onclick: () => { ok = true; } }, "Delete")));
  modal.replaceChildren(form);
  modal.addEventListener("close", () => resolve(ok), { once: true });
  modal.showModal();
});

/* --------------------------------------------------------------- overview */
async function viewOverview() {
  const count = async (build) => {
    const { count: c, error } = await build(sb.from("enquiries").select("*", { count: "exact", head: true }));
    if (error) throw error;
    return c ?? 0;
  };
  const [total, pending, confirmed, fresh] = await Promise.all([
    count((q) => q),
    count((q) => q.in("status", ["new", "contacted"])),
    count((q) => q.eq("status", "confirmed")),
    count((q) => q.eq("status", "new")),
  ]);
  updateBadge(fresh);
  const recent = check(await sb.from("enquiries").select("id, full_name, interest, status, created_at").order("created_at", { ascending: false }).limit(8));

  const kpi = (n, l) => h("div", { class: "kpi" }, h("b", {}, n), h("span", {}, l));
  view.replaceChildren(
    h("div", { class: "cards" }, kpi(total, "Total enquiries"), kpi(pending, "Pending"), kpi(confirmed, "Confirmed"), kpi(fresh, "New (unread)")),
    h("section", { class: "panel" }, h("h2", {}, "Recent activity"),
      recent.length
        ? h("ul", { class: "activity" }, recent.map((r) => h("li", {},
            h("span", {}, `${r.full_name} — ${r.interest}`), h("span", { class: "muted" }, pill(r.status), " ", fmtDate(r.created_at)))))
        : h("p", { class: "muted" }, "No enquiries yet. They'll appear here as soon as someone submits the free-trial form.")));
}

function updateBadge(n) { const b = $("badge-new"); b.textContent = n; b.hidden = !n; }

/* ------------------------------------------------------------- enquiries */
async function viewEnquiries() {
  const rows = check(await sb.from("enquiries").select("*").order("created_at", { ascending: false }).limit(500));
  const search = h("input", { type: "search", placeholder: "Search name, phone, email…", "aria-label": "Search enquiries" });
  const filter = h("select", { "aria-label": "Filter by status" }, h("option", { value: "" }, "All statuses"), STATUSES.map((s) => h("option", { value: s }, s)));
  const body = h("tbody");

  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const list = rows.filter((r) =>
      (!filter.value || r.status === filter.value) &&
      (!q || [r.full_name, r.phone, r.email || ""].some((x) => x.toLowerCase().includes(q))));
    body.replaceChildren(...(list.length ? list.map(row) : [h("tr", {}, h("td", { colspan: 7, class: "muted" }, "No enquiries match."))]));
  };

  const row = (r) => {
    const sel = h("select", { "aria-label": `Status for ${r.full_name}` }, STATUSES.map((s) => h("option", { value: s }, s)));
    sel.value = r.status;
    sel.addEventListener("change", async () => {
      const prev = r.status;
      const ok = await run(async () => check(await sb.from("enquiries").update({ status: sel.value }).eq("id", r.id).select("id")), "Status updated");
      if (ok && ok !== true && ok.length === 0) { sel.value = prev; toast("Update was blocked (not authorised).", "err"); return; }
      if (!ok) { sel.value = prev; return; }
      r.status = sel.value;
      refreshBadge();
    });
    return h("tr", {},
      h("td", {}, fmtDate(r.created_at)), h("td", {}, r.full_name), h("td", {}, h("a", { href: "tel:" + r.phone }, r.phone)),
      h("td", {}, r.interest), h("td", {}, `${fmtDay(r.preferred_date)} · ${r.preferred_time}`), h("td", {}, sel),
      h("td", {}, h("div", { class: "row-actions" },
        h("button", { class: "btn btn--outline-gold btn--sm", type: "button", onclick: () => details(r) }, "View"),
        h("button", { class: "btn btn--danger btn--sm", type: "button", onclick: () => remove(r) }, "Delete"))));
  };

  const details = (r) => openForm({
    title: "Enquiry",
    submitLabel: "Save changes",
    fields: [
      { name: "status", label: "Status", type: "select", options: STATUSES },
      { name: "admin_notes", label: "Internal notes", type: "textarea", maxlength: 1000 },
    ],
    values: { status: r.status, admin_notes: r.admin_notes },
    extra: h("ul", { class: "hours" },
      [["Name", r.full_name], ["Phone", r.phone], ["Email", r.email || "—"], ["Interest", r.interest],
       ["Visit", `${fmtDay(r.preferred_date)} · ${r.preferred_time}`], ["Received", fmtDate(r.created_at)]]
        .map(([k, v]) => h("li", {}, h("span", {}, k), h("span", {}, v)))),
    onSubmit: async (v) => {
      const data = check(await sb.from("enquiries").update({ status: v.status, admin_notes: v.admin_notes }).eq("id", r.id).select());
      if (!data.length) throw new Error("Update was blocked (not authorised).");
      Object.assign(r, data[0]); draw(); refreshBadge();
    },
  });

  const remove = async (r) => {
    if (!(await confirmBox("Delete enquiry?", `Permanently delete the enquiry from ${r.full_name}? This cannot be undone.`))) return;
    const ok = await run(async () => {
      const d = check(await sb.from("enquiries").delete().eq("id", r.id).select("id"));
      if (!d.length) throw new Error("Delete was blocked (not authorised).");
    }, "Enquiry deleted");
    if (ok) { rows.splice(rows.indexOf(r), 1); draw(); refreshBadge(); }
  };

  search.addEventListener("input", draw);
  filter.addEventListener("change", draw);
  view.replaceChildren(h("section", { class: "panel" },
    h("div", { class: "toolbar" }, search, filter),
    h("div", { class: "tbl-wrap" }, h("table", { class: "tbl" },
      h("thead", {}, h("tr", {}, ["Received", "Name", "Phone", "Interest", "Preferred visit", "Status", ""].map((t) => h("th", { scope: "col" }, t)))), body))));
  draw();
}

async function refreshBadge() {
  const { count } = await sb.from("enquiries").select("*", { count: "exact", head: true }).eq("status", "new");
  updateBadge(count ?? 0);
}

/* ----------------------------------------------------------- memberships */
const featuresToText = (arr) => (arr || []).map((f) => (f.included === false ? "- " : "") + f.text).join("\n");
const textToFeatures = (t) => t.split("\n").map((l) => l.trim()).filter(Boolean).map((l) =>
  l.startsWith("-") ? { text: l.replace(/^-+\s*/, ""), included: false } : { text: l, included: true });

const planFields = [
  { name: "name", label: "Plan name", required: true, maxlength: 60 },
  { name: "term", label: "Billing term (e.g. Monthly)", required: true, maxlength: 40 },
  { name: "price_inr", label: "Price (₹)", type: "number", required: true, min: 0, step: 1 },
  { name: "price_note", label: "Price suffix (e.g. / month)", maxlength: 40 },
  { name: "description", label: "“Best for…” line (shown under the price)", maxlength: 200 },
  { name: "features", label: "What's included (one per line)", type: "textarea", hint: "Start a line with “-” to show it as NOT included." },
  { name: "sort_order", label: "Display order (1 = first)", type: "number", min: 0, step: 1 },
  { name: "is_featured", label: "Highlight as “Most Popular”", type: "checkbox" },
  { name: "is_active", label: "Visible on website", type: "checkbox" },
  { name: "is_demo", label: "Show “illustrative demo price” label", type: "checkbox" },
];
const planPayload = (v) => ({
  name: v.name, term: v.term, price_inr: v.price_inr, price_note: v.price_note || "", description: v.description || "",
  features: textToFeatures(v.features), sort_order: v.sort_order ?? 0,
  is_featured: v.is_featured, is_active: v.is_active, is_demo: v.is_demo,
});

async function viewMemberships() {
  const plans = check(await sb.from("memberships").select("*").order("sort_order"));
  const edit = (p) => openForm({
    title: p ? "Edit plan" : "New plan", fields: planFields,
    values: p ? { ...p, features: featuresToText(p.features) } : { is_active: true, is_demo: true, sort_order: plans.length + 1 },
    onSubmit: async (v) => {
      const payload = planPayload(v);
      const res = p ? await sb.from("memberships").update(payload).eq("id", p.id).select("id") : await sb.from("memberships").insert(payload).select("id");
      if (!check(res).length) throw new Error("Save was blocked (not authorised).");
      toast("Plan saved"); render();
    },
  });
  const toggle = (p) => run(async () => { check(await sb.from("memberships").update({ is_active: !p.is_active }).eq("id", p.id).select("id")); render(); }, p.is_active ? "Plan hidden" : "Plan visible");
  const del = async (p) => {
    if (!(await confirmBox("Delete plan?", `Delete the “${p.name}” plan? Enquiries are kept.`))) return;
    run(async () => { check(await sb.from("memberships").delete().eq("id", p.id).select("id")); render(); }, "Plan deleted");
  };
  const render = () => viewMemberships().catch(fail);

  $("page-actions").replaceChildren(h("button", { class: "btn btn--gold btn--sm", type: "button", onclick: () => edit(null) }, "+ New plan"));
  view.replaceChildren(h("div", { class: "items" }, plans.length ? plans.map((p) => h("article", { class: "item" },
    h("div", { class: "item__body" },
      h("h3", {}, p.name), h("p", {}, `${p.term} · ${inr(p.price_inr)} ${p.price_note}`),
      h("div", {}, pill(p.is_active ? "on" : "off"), " ", p.is_active ? "Visible" : "Hidden", p.is_featured ? " · Featured" : ""),
      h("p", {}, (p.features || []).map((f) => (f.included === false ? "✗ " : "✓ ") + f.text).join(" · "))),
    h("div", { class: "row-actions" },
      h("button", { class: "btn btn--outline-gold btn--sm", type: "button", onclick: () => edit(p) }, "Edit"),
      h("button", { class: "btn btn--ghost btn--sm", type: "button", onclick: () => toggle(p) }, p.is_active ? "Disable" : "Enable"),
      h("button", { class: "btn btn--danger btn--sm", type: "button", onclick: () => del(p) }, "Delete")))) : h("p", { class: "muted" }, "No plans yet.")));
}

/* -------------------------------------------------------------- trainers */
async function viewTrainers() {
  const list = check(await sb.from("trainers").select("*").order("sort_order"));
  const fields = [
    { name: "name", label: "Name", required: true, maxlength: 80 },
    { name: "role", label: "Role / title", required: true, maxlength: 80 },
    { name: "bio", label: "Biography", type: "textarea", maxlength: 600 },
    { name: "specializations", label: "Specializations (comma separated)", maxlength: 200 },
    { name: "experience_years", label: "Years of experience", type: "number", min: 0, max: 60, step: 1 },
    { name: "photo", label: "Photo (JPG/PNG/WebP, max 5 MB)", type: "file" },
    { name: "sort_order", label: "Display order (1 = first)", type: "number", min: 0, step: 1 },
    { name: "is_active", label: "Visible on website", type: "checkbox" },
  ];
  const edit = (t) => openForm({
    title: t ? "Edit trainer" : "Add trainer", fields,
    values: t ? { ...t, specializations: (t.specializations || []).join(", ") } : { is_active: true, sort_order: list.length + 1 },
    onSubmit: async (v) => {
      const payload = {
        name: v.name, role: v.role, bio: v.bio, experience_years: v.experience_years,
        specializations: v.specializations.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8),
        sort_order: v.sort_order ?? 0, is_active: v.is_active,
      };
      let newPhoto = null;
      if (v.photo[0]) { newPhoto = await uploadImage(v.photo[0], "trainers"); payload.photo_url = newPhoto.url; payload.photo_path = newPhoto.path; }
      try {
        const res = t ? await sb.from("trainers").update(payload).eq("id", t.id).select("id") : await sb.from("trainers").insert(payload).select("id");
        if (!check(res).length) throw new Error("Save was blocked (not authorised).");
      } catch (e) { if (newPhoto) await removeFile(newPhoto.path); throw e; }
      if (newPhoto && t?.photo_path) await removeFile(t.photo_path);
      toast("Trainer saved"); render();
    },
  });
  const del = async (t) => {
    if (!(await confirmBox("Remove trainer?", `Remove ${t.name} from the website?`))) return;
    run(async () => { check(await sb.from("trainers").delete().eq("id", t.id).select("id")); await removeFile(t.photo_path); render(); }, "Trainer removed");
  };
  const render = () => viewTrainers().catch(fail);

  $("page-actions").replaceChildren(h("button", { class: "btn btn--gold btn--sm", type: "button", onclick: () => edit(null) }, "+ Add trainer"));
  view.replaceChildren(h("div", { class: "items" }, list.length ? list.map((t) => h("article", { class: "item" },
    safeUrl(t.photo_url) ? h("img", { src: safeUrl(t.photo_url), alt: t.name, loading: "lazy" }) : h("div", { class: "muted", style: "aspect-ratio:4/3;display:grid;place-items:center;background:#111" }, "No photo"),
    h("div", { class: "item__body" }, h("h3", {}, t.name), h("p", {}, t.role), h("div", {}, pill(t.is_active ? "on" : "off"), " ", t.is_active ? "Visible" : "Hidden")),
    h("div", { class: "row-actions" },
      h("button", { class: "btn btn--outline-gold btn--sm", type: "button", onclick: () => edit(t) }, "Edit"),
      h("button", { class: "btn btn--danger btn--sm", type: "button", onclick: () => del(t) }, "Remove")))) : h("p", { class: "muted" }, "No trainers yet. The website shows its built-in demo trainers until you add some.")));
}

/* --------------------------------------------------------------- gallery */
async function viewGallery() {
  const imgs = check(await sb.from("gallery").select("*").order("sort_order").order("created_at", { ascending: false }));
  const upload = () => openForm({
    title: "Upload images",
    fields: [
      { name: "files", label: "Images (JPG/PNG/WebP, max 5 MB each)", type: "file", multiple: true, required: true },
      { name: "caption", label: "Description (applied to all selected images)", maxlength: 160 },
    ],
    submitLabel: "Upload",
    onSubmit: async (v) => {
      if (!v.files.length) throw new Error("Choose at least one image.");
      v.files.forEach(validateImage); // validate all before uploading any
      for (const f of v.files) {
        const up = await uploadImage(f, "gallery");
        try { check(await sb.from("gallery").insert({ image_url: up.url, storage_path: up.path, caption: v.caption }).select("id")); }
        catch (e) { await removeFile(up.path); throw e; }
      }
      toast(`${v.files.length} image(s) uploaded`); render();
    },
  });
  const caption = (g) => openForm({
    title: "Edit description", fields: [{ name: "caption", label: "Description", maxlength: 160 }], values: g,
    onSubmit: async (v) => { check(await sb.from("gallery").update({ caption: v.caption }).eq("id", g.id).select("id")); toast("Saved"); render(); },
  });
  const del = async (g) => {
    if (!(await confirmBox("Delete image?", "This removes the image from the website and from storage."))) return;
    run(async () => { check(await sb.from("gallery").delete().eq("id", g.id).select("id")); await removeFile(g.storage_path); render(); }, "Image deleted");
  };
  const render = () => viewGallery().catch(fail);

  $("page-actions").replaceChildren(h("button", { class: "btn btn--gold btn--sm", type: "button", onclick: upload }, "+ Upload images"));
  view.replaceChildren(
    imgs.length === 0 ? h("p", { class: "muted" }, "No uploaded images yet. Until you upload some, the website shows its built-in demo gallery.") : null,
    h("div", { class: "items" }, imgs.map((g) => h("article", { class: "item" },
      h("img", { src: safeUrl(g.image_url), alt: g.caption || "Gallery image", loading: "lazy" }),
      h("div", { class: "item__body" }, h("p", {}, g.caption || "No description")),
      h("div", { class: "row-actions" },
        h("button", { class: "btn btn--outline-gold btn--sm", type: "button", onclick: () => caption(g) }, "Edit text"),
        h("button", { class: "btn btn--danger btn--sm", type: "button", onclick: () => del(g) }, "Delete"))))));
}

/* -------------------------------------------------------------- settings */
async function viewSettings() {
  const rows = check(await sb.from("settings").select("*"));
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const biz = s.business || {};
  const save = async (key, value) => {
    const d = check(await sb.from("settings").upsert({ key, value }, { onConflict: "key" }).select("key"));
    if (!d.length) throw new Error("Save was blocked (not authorised).");
  };

  const panel = (title, fields, values, onSave, note) => {
    const form = h("form", { class: "form", novalidate: false, style: "grid-template-columns:1fr" });
    const els = {};
    fields.forEach((f) => {
      const el = f.type === "textarea" ? h("textarea", { id: "s-" + f.name, rows: 6, maxlength: f.maxlength }) : h("input", { id: "s-" + f.name, type: f.type || "text", maxlength: f.maxlength });
      el.value = values[f.name] ?? ""; if (f.required) el.required = true; els[f.name] = el;
      form.append(h("div", { class: "field" }, h("label", { for: "s-" + f.name }, f.label), el, f.hint && h("small", { class: "muted" }, f.hint)));
    });
    const btn = h("button", { class: "btn btn--gold btn--sm", type: "submit" }, "Save");
    form.append(btn);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      btn.disabled = true;
      await run(() => onSave(Object.fromEntries(Object.entries(els).map(([k, el]) => [k, el.value.trim()]))), "Settings saved");
      btn.disabled = false;
    });
    return h("section", { class: "panel" }, h("h2", {}, title), note && h("p", { class: "muted", style: "margin-bottom:1rem" }, note), form);
  };

  view.replaceChildren(
    panel("Business information", [
      { name: "address", label: "Address", maxlength: 200 }, { name: "phone", label: "Phone", maxlength: 30 },
      { name: "email", label: "Email", type: "email", maxlength: 120 },
    ], biz, (v) => save("business", v)),
    panel("WhatsApp", [{ name: "number", label: "WhatsApp number (digits with country code, e.g. 919876543210)", maxlength: 15, required: true, hint: "Used by every WhatsApp button on the website." }],
      { number: s.whatsapp?.number }, async (v) => {
        const n = v.number.replace(/\D/g, "");
        if (!/^\d{10,15}$/.test(n)) throw new Error("Enter 10–15 digits including the country code.");
        await save("whatsapp", { number: n });
      }),
    panel("Opening hours", [{ name: "hours", label: "One line per row: Day | Time", type: "textarea", maxlength: 600 }],
      { hours: (s.hours || []).map(([d, t]) => `${d} | ${t}`).join("\n") }, async (v) => {
        const hours = v.hours.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((p) => p.length === 2 && p[0] && p[1]);
        if (!hours.length) throw new Error("Use the format “Monday – Friday | 5:00 AM – 11:00 PM”, one per line.");
        await save("hours", hours);
      }, "Leave blank settings unchanged to keep the defaults from js/config.js."));
}

/* ---------------------------------------------------------------- router */
const VIEWS = {
  overview: ["Overview", viewOverview],
  enquiries: ["Enquiries", viewEnquiries],
  memberships: ["Memberships", viewMemberships],
  trainers: ["Trainers", viewTrainers],
  gallery: ["Gallery", viewGallery],
  settings: ["Settings", viewSettings],
};
const fail = (e) => { console.error(e); view.replaceChildren(h("p", { class: "form-status is-visible form-status--err" }, "Could not load this section: " + errMsg(e))); };

async function route() {
  const key = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "overview";
  const [title, fn] = VIEWS[key];
  $("page-title").textContent = title;
  $("page-actions").replaceChildren();
  document.querySelectorAll("#tabs a").forEach((a) => a.toggleAttribute("aria-current", a.getAttribute("href") === "#" + key));
  document.querySelectorAll("#tabs a[aria-current]").forEach((a) => a.setAttribute("aria-current", "page"));
  $("side").classList.remove("is-open");
  view.replaceChildren(h("p", { class: "muted" }, "Loading…"));
  try { await fn(); } catch (e) { fail(e); }
}

/* ------------------------------------------------------------------ boot */
async function boot() {
  sb = await getClient();
  if (!sb) { $("gate").textContent = "Supabase is not configured — see README."; return; }

  const { data } = await sb.auth.getSession();
  if (!data.session) return location.replace("login.html");
  user = data.session.user;

  // UI-level admin check (RLS is the real enforcement).
  const { data: row, error } = await sb.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (error || !row) { await sb.auth.signOut(); return location.replace("login.html?reason=denied"); }

  sb.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") location.replace("login.html?reason=expired"); });

  $("who").textContent = user.email;
  $("gate").hidden = true;
  $("shell").hidden = false;

  $("logout").addEventListener("click", async () => { await sb.auth.signOut(); location.replace("login.html"); });
  $("menu-btn").addEventListener("click", () => {
    const open = $("side").classList.toggle("is-open");
    $("menu-btn").setAttribute("aria-expanded", String(open));
  });
  window.addEventListener("hashchange", route);
  refreshBadge();
  route();
}

boot().catch((e) => { console.error(e); $("gate").textContent = "Could not start the dashboard: " + errMsg(e); });
