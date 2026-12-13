/**
 * Business settings: defaults come from config.js; when Supabase is configured,
 * values saved in the admin "Settings" tab (table `settings`) take priority.
 * Updates contact text, opening hours, Maps link and the WhatsApp number.
 */
import { CONFIG } from "./config.js";
import { fetchRows } from "./supabase.js";
import { initWhatsApp } from "./main.js";

function applyText() {
  document.querySelectorAll("[data-config]").forEach((el) => {
    const val = el.dataset.config.split(".").reduce((o, k) => o?.[k], CONFIG);
    if (typeof val === "string") el.textContent = val;
  });
  const maps = document.getElementById("maps-link");
  if (maps) maps.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(CONFIG.BUSINESS.address);
}

function applyHours(hours) {
  const list = document.getElementById("hours-list");
  if (!list || !Array.isArray(hours) || !hours.length) return;
  list.replaceChildren(...hours.map(([day, time]) => {
    const li = document.createElement("li");
    const a = document.createElement("span"); a.textContent = day;
    const b = document.createElement("span"); b.textContent = time;
    li.append(a, b);
    return li;
  }));
}

async function init() {
  applyText();
  applyHours(CONFIG.BUSINESS.hours);

  const rows = await fetchRows("settings", (q) => q);
  if (!rows) return;
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  if (s.business) Object.assign(CONFIG.BUSINESS, s.business);
  if (s.whatsapp?.number) CONFIG.WHATSAPP_NUMBER = String(s.whatsapp.number).replace(/\D/g, "");
  if (s.hours) CONFIG.BUSINESS.hours = s.hours;
  applyText();
  applyHours(CONFIG.BUSINESS.hours);
  initWhatsApp();
}

init();
