/**
 * Tiny DOM helpers. We build nodes with textContent (never innerHTML with
 * database values) so content coming from the database cannot inject HTML/JS.
 */

/** h("div", { class: "x", href: "#" }, "text", childNode, ...) */
export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
}

/** Only allow http(s) URLs for images/links that come from the database. */
export function safeUrl(url) {
  try {
    const u = new URL(url, location.href);
    return /^https?:$/.test(u.protocol) ? u.href : "";
  } catch { return ""; }
}

/** Format an integer rupee amount, e.g. 1999 -> "₹1,999". */
export const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");

/** Re-run the scroll-reveal for freshly inserted nodes. */
export function revealNow(root) {
  root.querySelectorAll(".reveal").forEach((el) => el.classList.add("is-visible"));
}
