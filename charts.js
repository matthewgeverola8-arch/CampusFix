// CampusFix charts — dependency-free SVG/HTML charts with hover tooltips.
// Colors come from CSS custom properties (validated for both themes).
import { esc } from "./ui.js";

// ---------------------------------------------------------------- tooltip
let tipEl;
function tipNode() {
  if (!tipEl) {
    tipEl = document.createElement("div");
    tipEl.className = "viz-tip";
    tipEl.setAttribute("role", "tooltip");
    document.body.appendChild(tipEl);
  }
  return tipEl;
}
export function showTip(html, x, y) {
  const t = tipNode();
  t.innerHTML = html;
  t.style.opacity = "1";
  const r = t.getBoundingClientRect();
  let left = x + 14, top = y - r.height - 12;
  if (left + r.width > innerWidth - 8) left = x - r.width - 14;
  if (top < 8) top = y + 18;
  t.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}
export function hideTip() { if (tipEl) tipEl.style.opacity = "0"; }
const row = (color, name, value) =>
  `<div class="vt-row"><span class="vt-key" style="background:${color}"></span><span>${esc(name)}</span><b>${esc(value)}</b></div>`;

const niceMax = (v) => {
  if (v <= 4) return 4;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
};

// ---------------------------------------------------------------- sparkline (single series, no legend)
export function sparkline(values, color = "var(--accent)", w = 132, h = 40) {
  const max = Math.max(1, ...values);
  const step = w / Math.max(1, values.length - 1);
  const pts = values.map((v, i) => [i * step, h - 4 - (v / max) * (h - 10)]);
  const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
  const id = "sg" + Math.random().toString(36).slice(2, 8);
  const last = pts[pts.length - 1];
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${color};stop-opacity:.35"/><stop offset="1" style="stop-color:${color};stop-opacity:0"/></linearGradient></defs>
    <path d="${d} L${w},${h} L0,${h} Z" style="fill:url(#${id})"/>
    <path d="${d}" style="fill:none;stroke:${color};stroke-width:2;stroke-linecap:round;stroke-linejoin:round"/>
    <circle cx="${last[0]}" cy="${last[1]}" r="3.5" style="fill:${color};stroke:var(--surface-solid);stroke-width:2"/>
  </svg>`;
}

// ---------------------------------------------------------------- line / area chart with crosshair
export function lineChart(el, { labels, series, height = 250, valueSuffix = "" }) {
  const draw = () => {
    const W = Math.max(280, el.clientWidth), H = height;
    const m = { l: 34, r: 74, t: 14, b: 30 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
    const x = (i) => m.l + (labels.length === 1 ? iw / 2 : (i * iw) / (labels.length - 1));
    const y = (v) => m.t + ih - (v / max) * ih;
    const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
    const every = Math.ceil(labels.length / Math.max(2, Math.floor(iw / 70)));
    let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map((s) => s.name).join(" and "))} by day">`;
    ticks.forEach((t) => {
      svg += `<line x1="${m.l}" x2="${m.l + iw}" y1="${y(t)}" y2="${y(t)}" class="viz-grid"/>`;
      svg += `<text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end" class="viz-axis">${Math.round(t)}</text>`;
    });
    labels.forEach((l, i) => {
      if (i % every === 0 || i === labels.length - 1) svg += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="viz-axis">${esc(l)}</text>`;
    });
    const ends = [];
    series.forEach((s, si) => {
      const pts = s.values.map((v, i) => [x(i), y(v)]);
      const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
      if (si === 0) {
        const gid = "lg" + Math.random().toString(36).slice(2, 8);
        svg += `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${s.color};stop-opacity:.28"/><stop offset="1" style="stop-color:${s.color};stop-opacity:0"/></linearGradient></defs>`;
        svg += `<path d="${d} L${x(labels.length - 1)},${m.t + ih} L${m.l},${m.t + ih} Z" style="fill:url(#${gid})"/>`;
      }
      svg += `<path d="${d}" style="fill:none;stroke:${s.color};stroke-width:2;stroke-linejoin:round;stroke-linecap:round"/>`;
      const lp = pts[pts.length - 1];
      svg += `<circle cx="${lp[0]}" cy="${lp[1]}" r="4" style="fill:${s.color};stroke:var(--surface-solid);stroke-width:2"/>`;
      ends.push({ y: lp[1] + 4, x: lp[0] + 9, text: s.short || s.name });
    });
    // direct labels at line ends, nudged apart so they never collide
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    const overflow = ends.length ? ends[ends.length - 1].y - (m.t + ih + 4) : 0;
    if (overflow > 0) ends.forEach((e) => (e.y -= overflow));
    ends.forEach((e) => (svg += `<text x="${e.x}" y="${e.y}" class="viz-dlabel">${esc(e.text)}</text>`));
    svg += `<line class="viz-cross" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}" style="opacity:0"/>`;
    series.forEach((s, si) => (svg += `<circle class="viz-hdot" data-s="${si}" r="5" style="fill:${s.color};stroke:var(--surface-solid);stroke-width:2;opacity:0"/>`));
    svg += `<rect x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" fill="transparent" class="viz-hit"/></svg>`;
    el.innerHTML = svg;
    const root = el.querySelector("svg"), hit = el.querySelector(".viz-hit"), cross = el.querySelector(".viz-cross"), dots = el.querySelectorAll(".viz-hdot");
    const onMove = (ev) => {
      const pt = ev.touches ? ev.touches[0] : ev;
      const rect = root.getBoundingClientRect();
      const px = pt.clientX - rect.left;
      const i = Math.max(0, Math.min(labels.length - 1, Math.round(((px - m.l) / iw) * (labels.length - 1))));
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.style.opacity = "1";
      dots.forEach((dot) => { const s = series[+dot.dataset.s]; dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(s.values[i])); dot.style.opacity = "1"; });
      showTip(`<div class="vt-title">${esc(labels[i])}</div>` + series.map((s) => row(s.color, s.name, s.values[i] + valueSuffix)).join(""), pt.clientX, pt.clientY);
    };
    const onLeave = () => { cross.style.opacity = "0"; dots.forEach((d) => (d.style.opacity = "0")); hideTip(); };
    hit.addEventListener("mousemove", onMove); hit.addEventListener("touchmove", onMove, { passive: true });
    hit.addEventListener("mouseleave", onLeave); hit.addEventListener("touchend", onLeave);
  };
  draw();
  observe(el, draw);
}

// ---------------------------------------------------------------- donut (status mix) + legend with values
export function donut(el, { parts, centerValue, centerLabel }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const R = 70, r = 50, C = 90;
  let a0 = -Math.PI / 2;
  const arcs = parts.filter((p) => p.value > 0).map((p) => {
    const a1 = a0 + (p.value / Math.max(1, total)) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const P = (rad, ang) => [C + rad * Math.cos(ang), C + rad * Math.sin(ang)];
    const [x0, y0] = P(R, a0), [x1, y1] = P(R, a1), [x2, y2] = P(r, a1), [x3, y3] = P(r, a0);
    const full = parts.filter((q) => q.value > 0).length === 1;
    const d = full
      ? `M${C},${C - R} A${R},${R} 0 1 1 ${C - 0.01},${C - R} L${C - 0.01},${C - r} A${r},${r} 0 1 0 ${C},${C - r} Z`
      : `M${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${r},${r} 0 ${large} 0 ${x3},${y3} Z`;
    a0 = a1;
    return `<path d="${d}" data-n="${esc(p.name)}" data-v="${p.value}" data-c="${p.color}" style="fill:${p.color};stroke:var(--surface-solid);stroke-width:2" class="viz-arc"/>`;
  });
  el.innerHTML = `<div class="donut-wrap">
    <div class="donut"><svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label="Status breakdown">${arcs.join("") || `<circle cx="90" cy="90" r="60" style="fill:none;stroke:var(--surface-3);stroke-width:20"/>`}</svg>
      <div class="donut-center"><b>${esc(centerValue ?? total)}</b><small>${esc(centerLabel || "total")}</small></div></div>
    <div class="viz-legend col">${parts.map((p) => `<div class="lg-row"><span class="vt-key" style="background:${p.color}"></span><span class="lg-name">${esc(p.name)}</span><b>${p.value}</b><small>${total ? Math.round((p.value / total) * 100) : 0}%</small></div>`).join("")}</div>
  </div>`;
  el.querySelectorAll(".viz-arc").forEach((a) => {
    a.addEventListener("mousemove", (e) => showTip(row(a.dataset.c, a.dataset.n, `${a.dataset.v} (${total ? Math.round((a.dataset.v / total) * 100) : 0}%)`), e.clientX, e.clientY));
    a.addEventListener("mouseleave", hideTip);
  });
}

// ---------------------------------------------------------------- horizontal bars (magnitude, one hue)
export function hbars(el, { rows, color = "var(--accent)", unit = "" }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  el.innerHTML = rows.length
    ? `<div class="hb">${rows.map((r) => `<div class="hb-row" data-l="${esc(r.label)}" data-v="${r.value}"><span class="hb-label">${esc(r.label)}</span><span class="hb-track"><span class="hb-fill" style="width:${(r.value / max) * 100}%;background:${color}"></span></span><b class="hb-val">${r.value}</b></div>`).join("")}</div>`
    : `<p class="muted" style="font-size:13.5px">No data yet.</p>`;
  el.querySelectorAll(".hb-row").forEach((r) => {
    r.addEventListener("mousemove", (e) => showTip(row(color, r.dataset.l, r.dataset.v + unit), e.clientX, e.clientY));
    r.addEventListener("mouseleave", hideTip);
  });
}

// ---------------------------------------------------------------- vertical columns (e.g., pending age buckets)
export function columns(el, { bars, height = 170 }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  el.innerHTML = `<div class="cols" style="height:${height}px">${bars.map((b) => `
    <div class="col" data-l="${esc(b.label)}" data-v="${b.value}" data-c="${b.color}">
      <b class="col-val">${b.value}</b>
      <span class="col-bar" style="height:${Math.max(3, (b.value / max) * (height - 56))}px;background:${b.color}"></span>
      <span class="col-label">${esc(b.label)}</span>
    </div>`).join("")}</div>`;
  el.querySelectorAll(".col").forEach((c) => {
    c.addEventListener("mousemove", (e) => showTip(row(c.dataset.c, c.dataset.l, c.dataset.v + " request(s)"), e.clientX, e.clientY));
    c.addEventListener("mouseleave", hideTip);
  });
}

// redraw responsive charts when their box resizes
const ro = "ResizeObserver" in window ? new ResizeObserver((entries) => entries.forEach((e) => e.target.__redraw?.())) : null;
function observe(el, fn) {
  let last = el.clientWidth;
  el.__redraw = () => { if (Math.abs(el.clientWidth - last) > 4) { last = el.clientWidth; fn(); } };
  ro?.observe(el);
}

// daily buckets helper
export function dailySeries(items, dateKey, days, filter = () => true) {
  const out = [], labels = [];
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (days - 1));
  for (let i = 0; i < days; i++) {
    const d0 = new Date(start); d0.setDate(start.getDate() + i);
    const d1 = new Date(d0); d1.setDate(d0.getDate() + 1);
    labels.push(d0.toLocaleDateString(undefined, { month: "short", day: "numeric" }));
    out.push(items.filter((it) => it[dateKey] && filter(it) && new Date(it[dateKey]) >= d0 && new Date(it[dateKey]) < d1).length);
  }
  return { labels, values: out };
}
