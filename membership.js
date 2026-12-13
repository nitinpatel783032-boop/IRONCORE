/**
 * Membership plans.
 * Static HTML is the fallback. When Supabase is configured and returns active
 * plans, they replace the static cards (used on home preview + membership page).
 */
import { fetchRows } from "./supabase.js";
import { h, inr, revealNow } from "./dom.js";
import { initWhatsApp } from "./main.js";

function planCard(p, { preview }) {
  const features = Array.isArray(p.features) ? p.features : [];
  return h("article", { class: "plan" + (p.is_featured ? " plan--featured" : "") },
    p.is_featured && h("span", { class: "plan__badge" }, "Most Popular"),
    h("h3", { class: "plan__name" }, p.name),
    h("p", { class: "plan__term" }, p.term),
    h("p", { class: "plan__price" }, inr(p.price_inr), " ", h("small", {}, p.price_note || "")),
    h("p", { class: "plan__demo" }, p.is_demo ? "Illustrative demo price — not an offer" : ""),
    p.description && h("p", { class: "plan__for" }, p.description),
    h("p", { class: "plan__incl" }, "What's included"),
    h("ul", { class: "plan__features" },
      features.map((f) => h("li", { class: f.included === false ? "is-off" : "" }, f.text))),
    preview
      ? h("a", { class: "btn btn--block " + (p.is_featured ? "btn--gold" : "btn--outline-gold"), href: "membership.html" }, "View Plan")
      : h("div", { class: "plan__actions" },
          h("a", { class: "btn btn--block " + (p.is_featured ? "btn--gold" : "btn--outline-gold"),
                   href: `contact.html?plan=${encodeURIComponent(p.name)}#trial` }, "Enquire Now"),
          h("a", { class: "btn btn--ghost btn--block", href: "#", "data-wa": "membership" }, "WhatsApp")));
}

async function loadPlans() {
  const targets = [
    [document.getElementById("plans-grid"), false],
    [document.getElementById("plans-preview"), true],
  ].filter(([el]) => el);
  if (!targets.length) return;

  const rows = await fetchRows("memberships", (q) => q.eq("is_active", true).order("sort_order"));
  if (!rows || rows.length === 0) return; // keep static fallback

  // Home preview shows three plans: first, the featured one, and the last.
  const featured = rows.find((r) => r.is_featured) || rows[Math.min(1, rows.length - 1)];
  const previewRows = [...new Set([rows[0], featured, rows[rows.length - 1]])];

  for (const [el, preview] of targets) {
    el.replaceChildren(...(preview ? previewRows : rows).map((p) => planCard(p, { preview })));
    revealNow(el);
  }
  initWhatsApp();
}

loadPlans();
