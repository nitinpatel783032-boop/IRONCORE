/**
 * Gallery: optional database-driven images + an accessible lightbox.
 * The lightbox uses event delegation, so it also works for images that are
 * inserted after page load.
 */
import { fetchRows } from "./supabase.js";
import { h, safeUrl, revealNow } from "./dom.js";

const grid = document.getElementById("gallery-grid");
const box = document.getElementById("lightbox");

async function loadGallery() {
  if (!grid) return;
  const rows = await fetchRows("gallery", (q) => q.order("sort_order").order("created_at", { ascending: false }));
  if (!rows || rows.length === 0) return; // keep static fallback
  const items = rows
    .map((r) => ({ src: safeUrl(r.image_url), caption: r.caption || "IRONCORE gallery image" }))
    .filter((r) => r.src);
  if (!items.length) return;
  grid.replaceChildren(...items.map((r) =>
    h("button", { class: "gallery__item", type: "button", "data-full": r.src, "data-caption": r.caption },
      h("img", { src: r.src, alt: r.caption, loading: "lazy" }),
      h("figcaption", {}, r.caption))));
  revealNow(grid);
}

function initLightbox() {
  if (!grid || !box) return;
  const img = box.querySelector("img");
  const cap = box.querySelector(".lightbox__cap");
  const closeBtn = box.querySelector(".lightbox__close");
  let index = 0;
  let opener = null;

  const items = () => [...grid.querySelectorAll(".gallery__item")];

  const show = (i) => {
    const list = items();
    if (!list.length) return;
    index = (i + list.length) % list.length;
    const el = list[index];
    img.src = el.dataset.full;
    img.alt = el.dataset.caption || "";
    cap.textContent = el.dataset.caption || "";
  };
  const open = (i, trigger) => {
    opener = trigger;
    show(i);
    box.hidden = false;
    box.classList.add("is-open");
    document.body.style.overflow = "hidden";
    closeBtn.focus();
  };
  const close = () => {
    box.classList.remove("is-open");
    box.hidden = true;
    img.removeAttribute("src");
    document.body.style.overflow = "";
    opener?.focus();
  };

  grid.addEventListener("click", (e) => {
    const btn = e.target.closest(".gallery__item");
    if (btn) open(items().indexOf(btn), btn);
  });
  closeBtn.addEventListener("click", close);
  box.querySelector(".lightbox__prev").addEventListener("click", () => show(index - 1));
  box.querySelector(".lightbox__next").addEventListener("click", () => show(index + 1));
  box.addEventListener("click", (e) => { if (e.target === box) close(); });

  document.addEventListener("keydown", (e) => {
    if (!box.classList.contains("is-open")) return;
    if (e.key === "Escape") close();
    else if (e.key === "ArrowLeft") show(index - 1);
    else if (e.key === "ArrowRight") show(index + 1);
    else if (e.key === "Tab") {
      // Keep keyboard focus inside the dialog while it is open.
      const f = [...box.querySelectorAll("button")];
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
}

initLightbox();
loadGallery();
