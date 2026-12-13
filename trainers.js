/**
 * Trainers: static HTML fallback, replaced by active database rows when available.
 */
import { fetchRows } from "./supabase.js";
import { h, safeUrl, revealNow } from "./dom.js";
import { initWhatsApp } from "./main.js";

function trainerCard(t) {
  const tags = [...(t.specializations || []), t.experience_years != null ? `${t.experience_years} yrs` : null].filter(Boolean);
  const photo = safeUrl(t.photo_url);
  return h("article", { class: "trainer" },
    h("div", { class: "trainer__photo" }, photo && h("img", { src: photo, alt: `${t.name}, ${t.role}`, loading: "lazy" })),
    h("div", { class: "trainer__body" },
      h("span", { class: "trainer__role" }, t.role),
      h("h3", {}, t.name),
      h("div", { class: "trainer__meta" }, tags.map((x) => h("span", { class: "tag" }, x))),
      h("p", {}, t.bio || ""),
      h("a", { class: "btn btn--outline-gold btn--block", href: "#", "data-wa": "training" }, "Personal Training Enquiry")));
}

async function loadTrainers() {
  const full = document.getElementById("trainers-grid");
  const preview = document.getElementById("trainers-preview");
  if (!full && !preview) return;

  const rows = await fetchRows("trainers", (q) => q.eq("is_active", true).order("sort_order"));
  if (!rows || rows.length === 0) return; // keep static fallback

  if (full) { full.replaceChildren(...rows.map(trainerCard)); revealNow(full); }
  if (preview) {
    // Home page shows a compact version: photo, role, name, short bio, first three only.
    preview.replaceChildren(...rows.slice(0, 3).map((t) => {
      const c = trainerCard(t);
      c.querySelector(".trainer__meta")?.remove();
      c.querySelector(".btn")?.remove();
      return c;
    }));
    revealNow(preview);
  }
  initWhatsApp();
}

loadTrainers();
