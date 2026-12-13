/**
 * Site-wide behaviour: loaded on every public page as a module.
 *  - navigation, scroll reveal, count-up stats, WhatsApp links, footer year
 */
import { initNavigation } from "./navigation.js";
import { CONFIG, waLink } from "./config.js";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Fade/slide elements in as they enter the viewport. */
function initReveal() {
  const items = document.querySelectorAll(".reveal");
  if (reducedMotion || !("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("is-visible"));
    return;
  }
  // Content is visible by default in CSS; it is only hidden for the animation
  // once this script is running, so a script failure can never leave blank sections.
  document.documentElement.classList.add("reveal-on");
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("is-visible"); io.unobserve(e.target); }
    }),
    { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
  );
  items.forEach((el) => io.observe(el));
}

/** Animate numbers: <span data-count="1200" data-suffix="+"> */
function initCounters() {
  const els = document.querySelectorAll("[data-count]");
  const write = (el, v) => { el.textContent = Math.round(v).toLocaleString("en-IN") + (el.dataset.suffix || ""); };
  if (reducedMotion || !("IntersectionObserver" in window)) {
    els.forEach((el) => write(el, +el.dataset.count));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const el = entry.target, end = +el.dataset.count, dur = 1600, t0 = performance.now();
      const tick = (t) => {
        const p = Math.min((t - t0) / dur, 1);
        write(el, end * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      io.unobserve(el);
    });
  }, { threshold: 0.6 });
  els.forEach((el) => io.observe(el));
}

/** Any element with data-wa="membership|trial|training|general" gets a WhatsApp link. */
export function initWhatsApp() {
  document.querySelectorAll("[data-wa]").forEach((a) => {
    a.href = waLink(a.dataset.wa);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  });
}

/**
 * Image fallback: if a photo fails to load (offline, blocked, removed), swap in
 * a local illustration so no section is ever blank. Also catches images that
 * failed BEFORE this script ran.
 */
const ART = ["barbell", "dumbbell", "kettlebell", "treadmill", "heart", "athlete"];
let artIndex = 0;
function initImageFallbacks() {
  const base = new URL("../assets/images/", import.meta.url);
  const swap = (img) => {
    if (img.dataset.fallback) return;
    img.dataset.fallback = "1";
    img.src = new URL(`art-${ART[artIndex++ % ART.length]}.svg`, base).href;
  };
  document.querySelectorAll("img").forEach((img) => {
    img.addEventListener("error", () => swap(img));
    if (img.complete && img.naturalWidth === 0 && img.currentSrc) swap(img);
  });
}

document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
document.querySelectorAll("[data-config]").forEach((el) => {
  const path = el.dataset.config.split(".");
  const val = path.reduce((o, k) => o?.[k], CONFIG);
  if (typeof val === "string") el.textContent = val;
});

initNavigation();
initReveal();
initCounters();
initWhatsApp();
initImageFallbacks();
