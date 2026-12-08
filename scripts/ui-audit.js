/**
 * Visual audit of every kit screen, run inside the dev server page:
 *   const a = await import('/scripts/ui-audit.js'); await a.auditAll()
 * Opens each kit's detail page, every side (role) and every screen, and measures
 * the rendered phone for: overlapping text/emoji, clipped text, content escaping
 * the screen, unreadable contrast, leaked "undefined"/"NaN" text and broken images.
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseColors(s) {
  const out = [];
  for (const m of s.matchAll(/rgba?\(([^)]+)\)/g)) {
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    out.push([p[0], p[1], p[2], p[3] ?? 1]);
  }
  for (const m of s.matchAll(/color\(srgb ([^)]+)\)/g)) {
    const p = m[1].split(/[ /]+/).filter(Boolean).map(Number);
    out.push([p[0] * 255, p[1] * 255, p[2] * 255, p[3] ?? 1]);
  }
  return out;
}
const lum = ([r, g, b]) => {
  const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const effOpacity = (e) => {
  let o = 1;
  for (let p = e; p; p = p.parentElement) o *= +getComputedStyle(p).opacity;
  return o;
};
const sig = (e) =>
  (typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : e.tagName.toLowerCase()) +
  ' "' + (e.textContent || "").trim().slice(0, 24) + '"';

/** Background colours behind an element: solid colour, or every stop of a gradient */
function bgOf(e) {
  for (let p = e; p; p = p.parentElement) {
    // decorative bands are often painted by ::before/::after behind the content
    for (const pseudo of ["::before", "::after"]) {
      const ps = getComputedStyle(p, pseudo);
      if (ps.content === "none" || ps.position !== "absolute") continue;
      // only a band that covers most of the box and lies under this text counts (not accent stripes)
      const pr = p.getBoundingClientRect(), er = e.getBoundingClientRect();
      const w = parseFloat(ps.width), h = parseFloat(ps.height), top = parseFloat(ps.top) || 0;
      if (!(w >= pr.width * 0.5) || !(h > 0)) continue;
      const cy = (er.top + er.bottom) / 2 + (p.scrollTop || 0);
      if (cy < pr.top + top || cy > pr.top + top + h) continue;
      const c = /gradient/.test(ps.backgroundImage) ? parseColors(ps.backgroundImage) : parseColors(ps.backgroundColor);
      const solid = c.filter((x) => x[3] > 0.6);
      if (solid.length && +ps.opacity > 0.6) return solid;
    }
    const cs = getComputedStyle(p);
    if (cs.backgroundImage && /gradient/.test(cs.backgroundImage)) {
      const c = parseColors(cs.backgroundImage).filter((c) => c[3] > 0.6);
      if (c.length) return c;
    }
    const c = parseColors(cs.backgroundColor)[0];
    if (c && c[3] > 0.6) return [c];
  }
  return [[255, 255, 255, 1]];
}

export function auditScreen(root) {
  const issues = [];
  const vp = root.querySelector(".dv-viewport") || root;
  const sr = vp.getBoundingClientRect();
  const leak = vp.innerText.match(/.{0,20}(undefined|NaN|\[object Object\]|\bnull\b).{0,10}/);
  if (leak) issues.push(["leak", leak[0]]);

  const texts = [];
  const walker = document.createTreeWalker(vp, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode()); ) {
    if (!n.textContent.trim()) continue;
    const el = n.parentElement;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || effOpacity(el) < 0.35) continue;
    if (el.closest("[aria-hidden=true], .sk")) continue;
    const rg = document.createRange();
    rg.selectNodeContents(n);
    const full = rg.getBoundingClientRect();
    if (full.width < 1 || full.height < 1 || full.bottom < sr.top || full.top > sr.bottom) continue;
    // what's actually visible: trim to every ancestor that clips (ellipsis rows, cards, scrollers)
    let [l, t, rr, b] = [full.left, full.top, full.right, full.bottom];
    for (let p = el; p && p !== vp; p = p.parentElement) {
      const pcs = getComputedStyle(p);
      if (!/hidden|clip|auto|scroll/.test(pcs.overflowX + pcs.overflowY)) continue;
      const pr = p.getBoundingClientRect();
      l = Math.max(l, pr.left); t = Math.max(t, pr.top); rr = Math.min(rr, pr.right); b = Math.min(b, pr.bottom);
    }
    if (rr - l < 1 || b - t < 1) continue;
    const r = { left: l, top: t, right: rr, bottom: b, width: rr - l, height: b - t };
    texts.push({ el, r, full, t: n.textContent.trim() });
  }

  // text runs drawn on top of each other
  const isBadge = (e) => e.closest(".lv-dot, [class*=badge], [class*=dot]");
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j];
      if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const fa = a.el.closest(".rb-face"), fb = b.el.closest(".rb-face");
      if (fa && fb && fa !== fb) continue; // front and back of a flip card
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w <= 2 || h <= 2) continue;
      const area = w * h, small = Math.min(a.r.width * a.r.height, b.r.width * b.r.height);
      if (area <= 25 || area <= 0.25 * small) continue;
      if ((isBadge(a.el) || isBadge(b.el)) && area < 0.6 * small) continue; // count bubbles sit on icon corners by design
      issues.push(["overlap", sig(a.el) + " × " + sig(b.el)]);
    }

  // text cut off by a box, or spilling outside the phone
  for (const x of texts) {
    let clipped = "";
    let scroller = false;
    let clipper = false;
    for (let p = x.el; p && p !== vp.parentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/auto|scroll/.test(cs.overflowX + cs.overflowY)) { scroller = true; break; }
      if (/hidden|clip/.test(cs.overflowX + cs.overflowY)) {
        clipper = true;
        const pr = p.getBoundingClientRect();
        const ecs = getComputedStyle(x.el);
        const intended = ecs.textOverflow === "ellipsis" || ecs.webkitLineClamp !== "none" || cs.webkitLineClamp !== "none" || cs.textOverflow === "ellipsis";
        const outX = x.full.right > pr.right + 3 || x.full.left < pr.left - 3;
        const outY = /hidden|clip/.test(cs.overflowY) && (x.full.bottom > pr.bottom + 3 || x.full.top < pr.top - 3);
        if (!intended && (outX || outY)) clipped = sig(x.el) + " in " + sig(p).split(" ")[0];
        break;
      }
    }
    if (clipped) issues.push(["clipped", clipped]);
    else if (!scroller && !clipper && (x.full.right > sr.right + 2 || x.full.left < sr.left - 2)) issues.push(["escape", sig(x.el)]);
  }

  // short values (prices, counts, names) shortened with "…": the reader loses the actual number
  for (const x of texts) {
    const ecs = getComputedStyle(x.el);
    if (ecs.textOverflow !== "ellipsis" || x.t.length > 14) continue;
    if (x.el.scrollWidth > x.el.clientWidth + 1) issues.push(["cut-value", sig(x.el)]);
  }

  // words that can't be read against their background
  for (const x of texts) {
    if (!/[A-Za-z0-9₹]/.test(x.t)) continue;
    const c = parseColors(getComputedStyle(x.el).color)[0];
    if (!c || c[3] < 0.5) continue;
    const worst = Math.min(...bgOf(x.el).map((b) => ratio(c, b)));
    if (worst < 2.2) issues.push(["contrast", sig(x.el) + " " + worst.toFixed(2)]);
  }

  for (const im of vp.querySelectorAll("img")) if (im.complete && !im.naturalWidth) issues.push(["img", im.src.slice(-40)]);

  const seen = new Set();
  return issues.filter((i) => {
    const k = i.join("|");
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

/** Wait until the old screen has slid out, the splash/shimmer is gone and nothing moves */
async function settle(stage) {
  await sleep(350);
  for (let k = 0; k < 30; k++) {
    const s = stage();
    const busy = s.querySelectorAll(".dv-screen").length !== 1 || s.querySelector(".pl-splash, .sk");
    if (!busy) break;
    await sleep(100);
  }
  await sleep(250);
}

export async function auditKit(id) {
  location.hash = "#/app/" + id;
  await sleep(1300);
  const out = [];
  const stage = () => document.querySelector(".detail-stage");
  const nRoles = Math.max(1, stage()?.querySelectorAll(".role-switch button").length ?? 0);
  for (let ri = 0; ri < nRoles; ri++) {
    const rb = stage().querySelectorAll(".role-switch button")[ri];
    if (rb) { rb.click(); await settle(stage); }
    const n = stage().querySelectorAll(".screen-pills button:not(.live-toggle)").length;
    for (let si = 0; si < n; si++) {
      const pb = stage().querySelectorAll(".screen-pills button:not(.live-toggle)")[si];
      pb.click();
      await settle(stage);
      const root = stage().querySelector(".dv-root");
      if (!root) continue;
      const where = ((rb?.textContent.trim() || "") + " / " + pb.textContent.trim()).trim();
      for (const i of auditScreen(root)) out.push([id, where, ...i]);
    }
  }
  return out;
}

export async function kitIds() {
  location.hash = "#/explore";
  await sleep(1500);
  return [...new Set([...document.querySelectorAll('a[href*="#/app/"]')].map((a) => a.getAttribute("href").split("#/app/")[1]))];
}

/** Audit kits [from, to) and keep results on window.__ui for reading back in chunks */
export async function auditAll(from = 0, to = Infinity) {
  const ids = window.__kitIds ?? (window.__kitIds = await kitIds());
  window.__ui ??= [];
  for (const id of ids.slice(from, to)) window.__ui.push(...(await auditKit(id)));
  return { kits: ids.length, issues: window.__ui.length };
}
