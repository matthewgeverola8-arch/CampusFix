import { api } from "./api.js";
import { CONFIG } from "./config.js";
import { DEPARTMENTS, DEPT_KEYS, CATEGORIES, categoryLabel, STATUS, PRIORITY, TX_TYPES } from "./constants.js";
import { icon, esc, toast, openModal, confirmDialog, fmtDate, fmtDay, timeAgo, waitingFor, registerSW, setLoading, downloadCSV, stars } from "./ui.js";
import { mountShell, renderWall } from "./shell.js";
import { sparkline, lineChart, donut, hbars, columns, dailySeries } from "./charts.js";

registerSW();

// ------------------------------------------------------------------ guard
const dept = new URLSearchParams(location.search).get("dept");
const me = await api.getProfile();

if (!me) {
  location.replace(`login.html?portal=${DEPARTMENTS[dept] ? dept : "super"}`);
  await new Promise(() => {}); // stop here (page is redirecting)
}
if (!DEPARTMENTS[dept]) {
  location.replace(me.department === "super" ? "super.html" : `dashboard.html?dept=${me.department}`);
  await new Promise(() => {}); // stop here (page is redirecting)
}
if (me.department !== "super" && me.department !== dept) {
  renderWall({ me, wantedDept: dept });
  await new Promise(() => {}); // stop here: "Not for this department" screen shown
}

const D = DEPARTMENTS[dept];
const LOW_STOCK = 5;
const VIEWS = {
  overview: { label: "Dashboard", icon: "grid", title: "Dashboard" },
  requests: { label: "Requests", icon: "inbox", title: "All requests" },
  pending: { label: "Pending", icon: "clock", title: "Pending requests" },
  inventory: { label: "Items", icon: "box", title: "Inventory items" },
  stock: { label: "Stock log", icon: "swap", title: "Used · Replaced · Added" },
  report: { label: "Report", icon: "chart", title: "Monthly report" },
};

const shell = mountShell({
  me,
  accent: dept,
  currentDept: dept,
  header: { icon: D.icon, title: D.full, sub: D.blurb },
  nav: Object.entries(VIEWS).map(([key, v]) => ({ key, label: v.label, icon: v.icon })),
  onNav: (k) => (location.hash = k),
});

// ------------------------------------------------------------------ state
const S = {
  requests: [],
  items: [],
  monthTx: [],
  filter: "all",
  search: "",
  itemSearch: "",
  reportMonth: monthKey(new Date()),
};

function monthKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function monthRange(key) {
  const [y, m] = key.split("-").map(Number);
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 1);
  return [start.toISOString(), end.toISOString(), start];
}
const inRange = (iso, [a, b]) => iso && new Date(iso) >= new Date(a) && new Date(iso) < new Date(b);
const byOldest = (a, b) => new Date(a.created_at) - new Date(b.created_at);
const byNewest = (a, b) => new Date(b.created_at) - new Date(a.created_at);

async function loadAll() {
  const [start, end] = monthRange(monthKey(new Date()));
  const since = new Date(Date.now() - 31 * 864e5).toISOString();
  const [reqs, items, tx, recent] = await Promise.all([api.listRequests(dept), api.listItems(dept), api.listTransactions(dept, start, end), api.listTransactions(dept, since, null)]);
  S.requests = reqs;
  S.items = items;
  S.monthTx = tx;
  S.recentTx = recent;
  shell.setCount("pending", S.requests.filter((r) => r.status === "pending").length);
}

let OVERDUE_H = 72;
const isOverdue = (r) => (r.status === "pending" || r.status === "in_progress") && (Date.now() - new Date(r.created_at)) / 36e5 > OVERDUE_H;
const overdueLabel = () => (OVERDUE_H % 24 === 0 ? `${OVERDUE_H / 24} day${OVERDUE_H === 24 ? "" : "s"}` : `${OVERDUE_H} hours`);
const overdueBadge = (r) => (isOverdue(r) ? ` <span class="badge overdue no-dot">${icon("alert", 12)} Overdue</span>` : "");
function statusBadge(s) {
  const st = STATUS[s] || STATUS.pending;
  return `<span class="badge ${st.cls}">${st.label}</span>`;
}
const prBadge = (p) => `<span class="badge no-dot pr-${p}">${PRIORITY[p] || p}</span>`;
const reqTitle = (r) => r.item_name || categoryLabel(r.category);

// ------------------------------------------------------------------ router
async function route() {
  const v = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "overview";
  shell.setActive(v);
  shell.setTitle(VIEWS[v].title);
  shell.setActions("");
  ({ overview: viewOverview, requests: viewRequests, pending: viewPending, inventory: viewInventory, stock: viewStock, report: viewReport })[v]();
  window.scrollTo({ top: 0 });
}
window.addEventListener("hashchange", route);

try {
  S.settings = await api.getSettings();
  OVERDUE_H = Number(S.settings.overdue_hours) || 72;
} catch {}
try {
  await loadAll();
} catch (e) {
  toast(e.message, "error");
}
route();
renderBell();

// ------------------------------------------------------------------ notification bell
function seenKey() { return `cf_seen_${dept}_${me.id}`; }
function renderBell() {
  const slot = document.getElementById("bellSlot");
  if (!slot) return;
  const seen = localStorage.getItem(seenKey()) || new Date(Date.now() - 2 * 864e5).toISOString();
  const fresh = S.requests.filter((r) => r.created_at > seen).sort(byNewest);
  slot.innerHTML = `<button class="icon-btn bell" id="bellBtn" aria-label="${fresh.length} new requests">${icon("inbox", 18)}${fresh.length ? `<span class="bell-n">${fresh.length > 9 ? "9+" : fresh.length}</span>` : ""}</button>`;
  slot.querySelector("#bellBtn").onclick = (e) => {
    e.stopPropagation();
    const old = document.querySelector(".bell-pop");
    if (old) return old.remove();
    const pop = document.createElement("div");
    pop.className = "bell-pop";
    pop.innerHTML = `<div class="bp-head"><b>New requests</b><button class="link-btn" id="bpRead">Mark all as read</button></div>
      <div class="bp-list">${fresh.length ? fresh.slice(0, 8).map((r) => `<div class="bp-item" data-id="${r.id}"><span class="bp-dot"></span><div><b>${esc(reqTitle(r))}</b><small>${esc(r.ticket)} · ${esc(r.room)} · ${timeAgo(r.created_at)}</small></div></div>`).join("") : `<p class="muted" style="padding:14px;font-size:13px">You're all caught up.</p>`}</div>
      ${"Notification" in window && Notification.permission !== "granted" ? `<button class="btn btn-soft btn-sm btn-block" id="bpNotify">${icon("sparkle", 14)} Enable desktop / phone notifications</button>` : ""}`;
    document.body.appendChild(pop);
    const r = slot.getBoundingClientRect();
    pop.style.top = r.bottom + 8 + "px";
    pop.style.right = Math.max(8, innerWidth - r.right - 4) + "px";
    pop.querySelector("#bpRead").onclick = () => { localStorage.setItem(seenKey(), new Date().toISOString()); pop.remove(); renderBell(); };
    pop.querySelectorAll(".bp-item").forEach((it) => (it.onclick = () => { pop.remove(); openRequest(it.dataset.id); }));
    pop.querySelector("#bpNotify")?.addEventListener("click", async () => { const p = await Notification.requestPermission(); toast(p === "granted" ? "Notifications enabled" : "Notifications were not allowed", p === "granted" ? "success" : "error"); pop.remove(); });
    setTimeout(() => document.addEventListener("click", function off(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener("click", off); } }), 0);
  };
}
function notifyNew(r) {
  try {
    if ("Notification" in window && Notification.permission === "granted" && r)
      new Notification("New repair request · CampusFix", { body: `${r.ticket} · ${reqTitle(r)} · ${r.room}`, icon: "/staff-192.png" });
  } catch {}
}

// live updates
let refreshTimer;
const softRefresh = (payload) => {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    const before = S.requests.length;
    await loadAll().catch(() => {});
    if (payload?.eventType === "INSERT" || S.requests.length > before) { toast("New request received", "success"); notifyNew(S.requests.slice().sort(byNewest)[0]); }
    renderBell();
    if (!document.querySelector(".modal-overlay")) route();
  }, 300);
};
api.subscribe(dept, softRefresh);
setInterval(() => softRefresh(), 60000);

// ================================================================== DASHBOARD (analytics overview)
function viewOverview() {
  const R = S.requests;
  const now = Date.now(), DAY = 864e5;
  const inWin = (iso, from, to) => iso && new Date(iso).getTime() >= now - from * DAY && new Date(iso).getTime() < now - to * DAY;
  const open = R.filter((r) => r.status === "pending" || r.status === "in_progress");
  const newWeek = R.filter((r) => inWin(r.created_at, 7, 0)).length, newPrev = R.filter((r) => inWin(r.created_at, 14, 7)).length;
  const doneMonth = R.filter((r) => r.status === "completed" && inWin(r.completed_at, 30, 0));
  const donePrev = R.filter((r) => r.status === "completed" && inWin(r.completed_at, 60, 30)).length;
  const fixH = (list) => (list.length ? list.reduce((s, r) => s + (new Date(r.completed_at) - new Date(r.created_at)) / 36e5, 0) / list.length : 0);
  const avgFix = fixH(doneMonth);
  const ratedM = doneMonth.filter((r) => r.rating);
  const avgRate = ratedM.length ? ratedM.reduce((a, r) => a + r.rating, 0) / ratedM.length : 0;
  const fmtH = (h) => (!h ? "—" : h < 24 ? h.toFixed(1) : (h / 24).toFixed(1));
  const unitH = (h) => (!h ? "" : h < 24 ? "h" : "d");
  const decided = R.filter((r) => inWin(r.created_at, 30, 0));
  const rate = decided.length ? Math.round((decided.filter((r) => r.status === "completed").length / decided.length) * 100) : 0;
  const recv14 = dailySeries(R, "created_at", 14);
  const done14 = dailySeries(R, "completed_at", 14, (r) => r.status === "completed");
  const open14 = recv14.labels.map((_, i) => { const end = new Date(); end.setHours(0,0,0,0); end.setDate(end.getDate() - 13 + i + 1);
    return R.filter((r) => new Date(r.created_at) < end && (!r.completed_at || new Date(r.completed_at) >= end) && r.status !== "rejected").length; });
  const delta = (a, b, goodUp = true) => {
    if (!b && !a) return `<span class="delta flat">— 0</span>`;
    const pct = b ? Math.round(((a - b) / b) * 100) : 100;
    const up = pct >= 0, good = up === goodUp;
    return `<span class="delta ${pct === 0 ? "flat" : good ? "up" : "down"}">${up ? "▲" : "▼"} ${Math.abs(pct)}%</span>`;
  };
  const kpi = (label, ic, tone, val, unit, spark, foot) => `<div class="card kpi" style="--tone:${tone}">
      <div class="k-top"><span class="k-ic">${icon(ic, 17)}</span><span class="k-label">${esc(label)}</span></div>
      <div class="k-row"><div class="k-val">${val}${unit ? `<small>${unit}</small>` : ""}</div>${spark || ""}</div>
      <div class="k-foot">${foot}</div></div>`;

  const act = shell.setActions(`<button class="btn btn-soft btn-sm" id="refreshBtn">${icon("refresh", 16)}<span>Refresh</span></button>`);
  act.querySelector("#refreshBtn").onclick = async () => { await loadAll(); route(); toast("Dashboard updated", "success"); };

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const lowItems = [...S.items].sort((a, b) => a.quantity - b.quantity).slice(0, 5);
  const pending = R.filter((r) => r.status === "pending").sort(byOldest);

  shell.view.innerHTML = `
    <div class="dash-hero">
      <div><h2>${greet}, ${esc((me.full_name || me.username).split(" ")[0])}</h2><p>${esc(D.full)} — here's what's happening across your requests and inventory.</p></div>
      <span class="live-pill"><span class="led"></span>Live · updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
    </div>
    <div class="kpis">
      ${kpi("Open requests", "inbox", "var(--warn)", open.length, "", sparkline(open14, "var(--warn)"), `${R.filter((r) => r.status === "pending").length} pending · ${R.filter((r) => r.status === "in_progress").length} in progress${open.filter(isOverdue).length ? ` · <b style="color:var(--danger)">${open.filter(isOverdue).length} overdue</b>` : ""}`)}
      ${kpi("New this week", "send", "var(--s-received)", newWeek, "", sparkline(recv14.values, "var(--s-received)"), `${delta(newWeek, newPrev, false)} vs last week`)}
      ${kpi("Completed · 30 days", "checkCircle", "var(--ok)", doneMonth.length, "", sparkline(done14.values, "var(--s-completed)"), `${delta(doneMonth.length, donePrev)} · ${rate}% completion rate`)}
      ${kpi("Avg. time to fix", "clock", "var(--info)", fmtH(avgFix), unitH(avgFix), "", `From report to completed · last 30 days`)}
      ${kpi("Satisfaction", "sparkle", "#fbbf24", ratedM.length ? avgRate.toFixed(1) : "—", ratedM.length ? "/5" : "", ratedM.length ? stars(Math.round(avgRate), 16) : "", `${ratedM.length} rating${ratedM.length === 1 ? "" : "s"} from reporters · 30 days`)}
    </div>

    <div class="dash-grid g-2-1">
      <div class="card panel">
        <div class="panel-head"><div><h3>Requests received vs. completed</h3><p>Daily count · last 14 days · hover for details</p></div>
          <div class="viz-legend"><span class="lg"><span class="vt-key" style="background:var(--s-received)"></span>Received</span><span class="lg"><span class="vt-key" style="background:var(--s-completed)"></span>Completed</span></div></div>
        <div class="viz-chart" id="trendChart"></div>
      </div>
      <div class="card panel">
        <div class="panel-head"><div><h3>Status breakdown</h3><p>All requests in this department</p></div></div>
        <div id="statusDonut"></div>
      </div>
    </div>

    <div class="dash-grid g-3">
      <div class="card panel"><div class="panel-head"><div><h3>Top problem categories</h3><p>Requests · last 30 days</p></div></div><div id="catBars"></div></div>
      <div class="card panel"><div class="panel-head"><div><h3>Pending by waiting time</h3><p>How long open requests have waited</p></div></div><div id="ageCols"></div></div>
      <div class="card panel"><div class="panel-head"><div><h3>Stock watch</h3><p>Lowest quantities on hand</p></div><button class="link-btn" data-go="inventory">Items ${icon("arrowRight", 14)}</button></div>
        <div class="stock-list">${lowItems.length ? lowItems.map((i) => { const pct = Math.min(100, (i.quantity / 20) * 100); const col = i.quantity <= 5 ? "var(--danger)" : i.quantity <= 10 ? "var(--warn)" : "var(--ok)";
          return `<div class="stock-row"><div class="sr-top"><span>${esc(i.name)}</span><b style="color:${i.quantity <= 5 ? "var(--danger)" : "inherit"}">${i.quantity} ${esc(i.unit)}${i.quantity <= 5 ? " · low" : ""}</b></div><div class="sr-track"><span class="sr-fill" style="width:${pct}%;background:${col}"></span></div></div>`; }).join("") : `<p class="muted" style="font-size:13.5px">No items yet.</p>`}</div>
      </div>
    </div>

    <div class="dash-grid g-1-1">
      <div class="card panel"><div class="panel-head"><div><h3>Recent activity</h3><p>Latest requests, updates and stock movements</p></div><button class="link-btn" data-go="requests">All requests ${icon("arrowRight", 14)}</button></div><div class="feed" id="feed"></div></div>
      <div class="card panel"><div class="panel-head"><div><h3>Up next</h3><p>Oldest pending requests first</p></div><button class="link-btn" data-go="pending">Pending queue ${icon("arrowRight", 14)}</button></div>
        <div class="next-list">${pending.length ? pending.slice(0, 5).map((r, i) => `<div class="next-item" data-id="${r.id}"><span class="n-pos">${i + 1}</span><div><b>${esc(reqTitle(r))}</b><small>${esc(r.room)} · waiting ${waitingFor(r.created_at)}</small></div>${prBadge(r.priority)}</div>`).join("") : `<p class="muted" style="font-size:13.5px">No pending requests — all caught up.</p>`}</div>
      </div>
    </div>`;

  lineChart(shell.view.querySelector("#trendChart"), { labels: recv14.labels, series: [
    { name: "Received", color: "var(--s-received)", values: recv14.values },
    { name: "Completed", color: "var(--s-completed)", values: done14.values }], height: 300 });
  donut(shell.view.querySelector("#statusDonut"), { centerLabel: "requests", parts: [
    { name: "Pending", color: "var(--warn)", value: R.filter((r) => r.status === "pending").length },
    { name: "In progress", color: "var(--info)", value: R.filter((r) => r.status === "in_progress").length },
    { name: "Completed", color: "var(--ok)", value: R.filter((r) => r.status === "completed").length },
    { name: "Rejected", color: "var(--danger)", value: R.filter((r) => r.status === "rejected").length }] });
  const cats = {};
  R.filter((r) => inWin(r.created_at, 30, 0)).forEach((r) => (cats[categoryLabel(r.category)] = (cats[categoryLabel(r.category)] || 0) + 1));
  hbars(shell.view.querySelector("#catBars"), { rows: Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value })), color: "var(--accent)", unit: " request(s)" });
  const ageH = (r) => (now - new Date(r.created_at)) / 36e5;
  const openNow = R.filter((r) => r.status === "pending" || r.status === "in_progress");
  columns(shell.view.querySelector("#ageCols"), { bars: [
    { label: "< 1 day", value: openNow.filter((r) => ageH(r) < 24).length, color: "var(--accent)" },
    { label: "1–3 days", value: openNow.filter((r) => ageH(r) >= 24 && ageH(r) < 72).length, color: "var(--accent)" },
    { label: "3–7 days", value: openNow.filter((r) => ageH(r) >= 72 && ageH(r) < 168).length, color: "var(--warn)" },
    { label: "Over 7 days", value: openNow.filter((r) => ageH(r) >= 168).length, color: "var(--danger)" }] });

  const ev = [
    ...R.map((r) => ({ t: r.created_at, id: r.id, ic: "send", tone: "var(--s-received)", title: `New request · ${reqTitle(r)}`, sub: `${r.ticket} · ${r.requester_name} · ${r.room}` })),
    ...R.filter((r) => r.status === "completed" && r.completed_at).map((r) => ({ t: r.completed_at, id: r.id, ic: "checkCircle", tone: "var(--ok)", title: `Completed · ${reqTitle(r)}`, sub: `${r.ticket}${r.handled_by_name ? " · by " + r.handled_by_name : ""}` })),
    ...R.filter((r) => r.status === "in_progress").map((r) => ({ t: r.updated_at, id: r.id, ic: "wrench", tone: "var(--info)", title: `Started · ${reqTitle(r)}`, sub: r.ticket })),
    ...(S.recentTx || []).map((t) => ({ t: t.created_at, ic: t.type === "added" ? "plus" : t.type === "used" ? "minus" : "swap", tone: t.type === "added" ? "var(--ok)" : t.type === "used" ? "var(--warn)" : "var(--info)", title: `${TX_TYPES[t.type].label} ${t.quantity} ${t.item?.unit || ""} · ${t.item?.name || ""}`, sub: t.note || "Stock movement", go: "stock" })),
  ].filter((e) => e.t).sort((a, b) => new Date(b.t) - new Date(a.t)).slice(0, 7);
  const feed = shell.view.querySelector("#feed");
  feed.innerHTML = ev.length ? ev.map((e, i) => `<div class="feed-item" data-i="${i}" style="--tone:${e.tone}"><span class="feed-ic">${icon(e.ic, 16)}</span><div><b>${esc(e.title)}</b><small>${esc(e.sub)}</small></div><span class="feed-time">${timeAgo(e.t)}</span></div>`).join("") : `<p class="muted">No activity yet.</p>`;
  feed.querySelectorAll(".feed-item").forEach((el) => (el.onclick = () => { const e = ev[+el.dataset.i]; if (e.id) openRequest(e.id); else location.hash = e.go; }));
  shell.view.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => (location.hash = b.dataset.go)));
  shell.view.querySelectorAll(".next-item").forEach((el) => (el.onclick = () => openRequest(el.dataset.id)));
}

// ================================================================== REQUESTS
function viewRequests() {
  const [ms, me_] = monthRange(monthKey(new Date()));
  const all = S.requests;
  const count = (s) => all.filter((r) => r.status === s).length;
  const thisMonth = all.filter((r) => inRange(r.created_at, [ms, me_]));
  const doneMonth = all.filter((r) => r.status === "completed" && inRange(r.completed_at, [ms, me_]));

  const act = shell.setActions(`<button class="btn btn-soft btn-sm" id="csvBtn">${icon("upload", 16)}<span>Export CSV</span></button><button class="btn btn-soft btn-sm" id="refreshBtn">${icon("refresh", 16)}<span>Refresh</span></button>`);
  act.querySelector("#refreshBtn").onclick = async () => {
    await loadAll();
    route();
    toast("Up to date", "success");
  };
  act.querySelector("#csvBtn").onclick = () => {
    downloadCSV(`CampusFix_${D.name}_requests_${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Ticket", "Submitted", "Requested by", "Role", "Room", "Category", "Item", "Priority", "Status", "Overdue", "Completed", "Handled by", "Rating", "Feedback", "Staff notes"],
      ...all.slice().sort(byNewest).map((r) => [r.ticket, fmtDate(r.created_at), r.requester_name, r.requester_role, r.room, categoryLabel(r.category), r.item_name || "", PRIORITY[r.priority], STATUS[r.status].label, isOverdue(r) ? "Yes" : "", r.completed_at ? fmtDate(r.completed_at) : "", r.handled_by_name || "", r.rating || "", r.description, r.staff_notes || ""]),
    ]);
    toast("CSV downloaded", "success");
  };

  shell.view.innerHTML = `
    <div class="stats">
      ${stat("Received this month", thisMonth.length, "inbox", "accent", `${all.length} total`)}
      ${stat("Pending", count("pending"), "clock", "warn", "Waiting for action")}
      ${stat("In progress", count("in_progress"), "wrench", "info", "Being worked on")}
      ${stat("Completed this month", doneMonth.length, "checkCircle", "ok", `${count("completed")} all-time`)}
    </div>
    <div class="card">
      <div class="toolbar">
        <div class="chips" id="chips">
          ${["all", "pending", "in_progress", "completed", "rejected"]
            .map(
              (s) =>
                `<button class="chip ${S.filter === s ? "active" : ""}" data-f="${s}">${s === "all" ? "All" : STATUS[s].label} <span class="n">${s === "all" ? all.length : count(s)}</span></button>`
            )
            .join("")}
        </div>
        <div class="grow input-icon">${icon("search", 18)}<input class="input" id="search" placeholder="Search ticket, name, room, item…" value="${esc(S.search)}" style="height:38px"/></div>
      </div>
      <div id="reqTable"></div>
    </div>`;

  shell.view.querySelector("#chips").onclick = (e) => {
    const b = e.target.closest("[data-f]");
    if (!b) return;
    S.filter = b.dataset.f;
    shell.view.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === b));
    drawTable();
  };
  shell.view.querySelector("#search").oninput = (e) => {
    S.search = e.target.value;
    drawTable();
  };
  drawTable();

  function drawTable() {
    const q = S.search.trim().toLowerCase();
    const rows = all
      .filter((r) => S.filter === "all" || r.status === S.filter)
      .filter((r) => !q || [r.ticket, r.requester_name, r.room, r.item_name, categoryLabel(r.category), r.description].join(" ").toLowerCase().includes(q))
      .sort(byNewest);
    shell.view.querySelector("#reqTable").innerHTML = rows.length
      ? `<div class="table-wrap"><table class="tbl">
          <thead><tr><th>Request</th><th>Requested by</th><th>Room</th><th>Priority</th><th>Status</th><th>Submitted</th></tr></thead>
          <tbody>${rows
            .map(
              (r) => `<tr class="clickable" data-id="${r.id}">
                <td><div class="cell-flex">${r.photo_url ? `<img class="thumb" src="${esc(r.photo_url)}" alt="" loading="lazy"/>` : `<span class="thumb">${icon(r.item_id ? "qr" : "image", 18)}</span>`}
                  <div><div class="t-main">${esc(reqTitle(r))}</div><div class="t-sub mono">${esc(r.ticket)}${r.transferred_from ? ` · ${icon("swap", 12)} from ${esc(DEPARTMENTS[r.transferred_from]?.name)}` : ""}</div></div></div></td>
                <td><div class="t-main">${esc(r.requester_name)}</div><div class="t-sub">${esc(r.requester_role)}</div></td>
                <td>${esc(r.room)}</td>
                <td>${prBadge(r.priority)}</td>
                <td>${statusBadge(r.status)}${overdueBadge(r)}</td>
                <td><div>${fmtDay(r.created_at)}</div><div class="t-sub">${timeAgo(r.created_at)}</div></td>
              </tr>`
            )
            .join("")}</tbody></table></div>`
      : empty("inbox", "No requests here", "New requests from students and instructors will appear automatically.");
    shell.view.querySelectorAll("tr[data-id]").forEach((tr) => (tr.onclick = () => openRequest(tr.dataset.id)));
  }
}

function stat(label, val, ic, tone, foot) {
  return `<div class="card stat ${tone}"><div class="s-top"><span class="s-label">${esc(label)}</span><span class="s-ic">${icon(ic, 18)}</span></div><div class="s-val">${val}</div><div class="s-foot">${foot}</div></div>`;
}
function empty(ic, title, sub) {
  return `<div class="empty"><div class="e-ic">${icon(ic, 28)}</div><strong>${esc(title)}</strong>${esc(sub)}</div>`;
}

// ================================================================== PENDING (oldest first)
function viewPending() {
  const pending = S.requests.filter((r) => r.status === "pending").sort(byOldest);
  const progress = S.requests.filter((r) => r.status === "in_progress").sort(byOldest);

  shell.view.innerHTML = `
    <div class="card">
      <div class="card-head"><div><h3>Pending queue</h3><p class="muted" style="font-size:13px">Oldest request at the top · newest at the bottom</p></div><span class="badge st-pending">${pending.length} waiting</span></div>
      ${pending.length ? `<div class="queue">${pending.map((r, i) => qCard(r, i)).join("")}</div>` : empty("checkCircle", "All caught up!", "There are no pending requests for this department.")}
    </div>
    <div class="card">
      <div class="card-head"><div><h3>In progress</h3><p class="muted" style="font-size:13px">Oldest first</p></div><span class="badge st-progress">${progress.length}</span></div>
      ${progress.length ? `<div class="queue">${progress.map((r, i) => qCard(r, i, true)).join("")}</div>` : empty("wrench", "Nothing in progress", "Start a pending request to see it here.")}
    </div>`;

  shell.view.querySelectorAll(".q-card").forEach((c) => {
    c.onclick = (e) => {
      const b = e.target.closest("[data-act]");
      if (!b) return openRequest(c.dataset.id);
      e.stopPropagation();
      const r = S.requests.find((x) => x.id === c.dataset.id);
      if (b.dataset.act === "start") setStatus(r, "in_progress");
      if (b.dataset.act === "done") setStatus(r, "completed");
      if (b.dataset.act === "transfer") openTransfer(r);
    };
  });
}

function qCard(r, i, inProgress = false) {
  const hours = (Date.now() - new Date(r.created_at)) / 36e5;
  return `<div class="q-card" data-id="${r.id}">
    <span class="q-pos">${i + 1}</span>
    <div style="min-width:0">
      <div class="q-title">${esc(reqTitle(r))} ${prBadge(r.priority)}${overdueBadge(r)} ${r.transferred_from ? `<span class="badge no-dot">${icon("swap", 12)} from ${esc(DEPARTMENTS[r.transferred_from]?.name)}</span>` : ""}</div>
      <div class="q-meta">
        <span class="mono">${esc(r.ticket)}</span>
        <span>${icon("user", 13)} ${esc(r.requester_name)} (${esc(r.requester_role)})</span>
        <span>${icon("pin", 13)} ${esc(r.room)}</span>
        <span class="age ${hours > 72 ? "old" : ""}">${icon("clock", 13)} waiting ${waitingFor(r.created_at)}</span>
      </div>
      <div class="q-desc">${esc(r.description)}</div>
    </div>
    <div class="q-actions">
      ${inProgress
        ? `<button class="btn btn-sm btn-accent" data-act="done">${icon("check", 15)} Complete</button>`
        : `<button class="btn btn-sm btn-accent" data-act="start">${icon("wrench", 15)} Start</button>`}
      <button class="btn btn-sm btn-soft" data-act="transfer" title="Not for this department">${icon("ban", 15)} Not for us</button>
    </div>
  </div>`;
}

async function setStatus(r, status, extra = {}) {
  try {
    await api.updateRequest(r.id, { status, handled_by_name: me.full_name || me.username, ...extra });
    toast(`${r.ticket} → ${STATUS[status].label}`, "success");
    await loadAll();
    route();
  } catch (e) {
    toast(e.message, "error");
  }
}

// ------------------------------------------------------------------ request detail
async function openRequest(id) {
  const r = S.requests.find((x) => x.id === id);
  if (!r) return;
  const [allTx, logs] = await Promise.all([api.listTransactions(dept), api.listLogs ? api.listLogs(r.id).catch(() => []) : []]);
  const used = allTx.filter((t) => t.request_id === r.id);
  const logText = (l) => l.action === "created" ? "Request submitted" : l.action === "transfer" ? `Transferred ${DEPARTMENTS[l.from_value]?.name || l.from_value} → ${DEPARTMENTS[l.to_value]?.name || l.to_value}`
    : l.action === "rated" ? `Rated ${l.to_value}/5 by reporter` : `${STATUS[l.from_value]?.label || l.from_value || "—"} → ${STATUS[l.to_value]?.label || l.to_value}`;

  const m = openModal({
    wide: true,
    title: `${r.ticket}`,
    body: `
      <div class="detail-grid">
        <div>
          <div class="detail-photo">${r.photo_url ? `<img src="${esc(r.photo_url)}" alt="Photo submitted with the request" id="dPhoto"/>` : `<div style="text-align:center;padding:30px">${icon("image", 32)}<br/><small>No photo attached</small></div>`}</div>
          <div class="section-title">Feedback</div>
          <div class="quote">${esc(r.description)}</div>
          <div class="section-title">Items used / replaced for this request</div>
          <div class="mini-list">${
            used.length
              ? used.map((t) => `<div class="mini-row"><span>${esc(t.item?.name)}</span><span class="tx-${t.type}">${TX_TYPES[t.type].label} ${t.quantity} ${esc(t.item?.unit || "")}</span></div>`).join("")
              : `<span class="muted" style="font-size:13px">None logged yet.</span>`
          }</div>
          <button class="btn btn-soft btn-sm" style="margin-top:10px" id="logItem">${icon("box", 15)} Log item used / replaced</button>
          <div class="section-title">History</div>
          <div class="hist">${logs.length ? logs.map((l) => `<div class="hist-row ${l.action}"><span class="hist-dot"></span><div><b>${esc(logText(l))}</b><small>${fmtDate(l.created_at)}${l.actor ? " · " + esc(l.actor) : ""}${l.note && l.action !== "created" ? " · “" + esc(l.note) + "”" : ""}</small></div></div>`).join("") : `<span class="muted" style="font-size:13px">No history yet.</span>`}</div>
        </div>
        <div>
          <dl class="kv">
            <dt>Status</dt><dd>${statusBadge(r.status)}${overdueBadge(r)}</dd>
            ${r.rating ? `<dt>Rating</dt><dd>${stars(r.rating)}${r.rating_comment ? `<div class="muted" style="font-weight:500;font-size:13px;margin-top:3px">“${esc(r.rating_comment)}”</div>` : ""}</dd>` : ""}
            <dt>Priority</dt><dd>${prBadge(r.priority)}</dd>
            <dt>Requested by</dt><dd>${esc(r.requester_name)} <span class="muted">· ${esc(r.requester_role)}</span></dd>
            <dt>Room</dt><dd>${esc(r.room)}</dd>
            <dt>Item</dt><dd>${esc(r.item_name || "—")} ${r.item_id ? `<span class="badge no-dot">${icon("qr", 12)} QR</span>` : ""}</dd>
            <dt>Category</dt><dd>${esc(categoryLabel(r.category))}</dd>
            <dt>Submitted</dt><dd>${fmtDate(r.created_at)}</dd>
            <dt>Last update</dt><dd>${fmtDate(r.updated_at)}</dd>
            ${r.completed_at ? `<dt>Completed</dt><dd>${fmtDate(r.completed_at)}</dd>` : ""}
            ${r.handled_by_name ? `<dt>Handled by</dt><dd>${esc(r.handled_by_name)}</dd>` : ""}
            ${r.transferred_from ? `<dt>Transferred</dt><dd>from ${esc(DEPARTMENTS[r.transferred_from]?.full)}</dd>` : ""}
          </dl>
          <div class="section-title">Staff notes</div>
          <textarea class="textarea" id="notes" placeholder="Work done, parts needed, remarks…">${esc(r.staff_notes || "")}</textarea>
          <button class="btn btn-soft btn-sm" style="margin-top:8px" id="saveNotes">${icon("check", 15)} Save notes</button>
        </div>
      </div>`,
    footer: `
      <button class="btn btn-ghost" data-s="transfer">${icon("ban", 16)} Not for this department</button>
      <span style="flex:1"></span>
      ${r.status !== "rejected" ? `<button class="btn btn-soft" data-s="rejected">${icon("x", 16)} Reject</button>` : ""}
      ${r.status !== "in_progress" ? `<button class="btn btn-soft" data-s="in_progress">${icon("wrench", 16)} ${r.status === "pending" ? "Start" : "Reopen"}</button>` : ""}
      ${r.status !== "completed" ? `<button class="btn btn-accent" data-s="completed">${icon("check", 16)} Mark completed</button>` : ""}`,
  });

  const notes = () => m.el.querySelector("#notes").value.trim() || null;
  m.el.querySelector("#dPhoto")?.addEventListener("click", () => window.open(r.photo_url, "_blank"));
  m.el.querySelector("#saveNotes").onclick = async (e) => {
    setLoading(e.currentTarget, true);
    try {
      await api.updateRequest(r.id, { staff_notes: notes() });
      r.staff_notes = notes();
      toast("Notes saved", "success");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setLoading(e.currentTarget, false);
    }
  };
  m.el.querySelector("#logItem").onclick = () => {
    m.close();
    openTx({ requestId: r.id, type: "used", after: () => openRequest(r.id) });
  };
  m.el.querySelectorAll("[data-s]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (b.dataset.s === "transfer") {
          m.close();
          return openTransfer(r);
        }
        if (b.dataset.s === "rejected" && !(await confirmDialog(`Reject ${r.ticket}?`, { okText: "Reject", danger: true }))) return;
        m.close();
        setStatus(r, b.dataset.s, { staff_notes: notes() });
      })
  );
}

// "Not for this department" → send to the right department
function openTransfer(r) {
  const others = DEPT_KEYS.filter((k) => k !== r.department);
  const m = openModal({
    title: "Not for this department",
    body: `
      <p class="muted" style="margin-bottom:14px"><b>${esc(r.ticket)}</b> — ${esc(reqTitle(r))}. Send it to the department that handles it:</p>
      <div class="dept-choices" style="grid-template-columns:1fr 1fr">
        ${others
          .map(
            (k, i) => `<label class="dept-choice" data-dept="${k}"><input type="radio" name="tdept" value="${k}" ${i === 0 ? "checked" : ""}/><span>${icon(DEPARTMENTS[k].icon, 22)}${DEPARTMENTS[k].name}<small class="muted" style="font-weight:500;font-size:11.5px">${DEPARTMENTS[k].blurb}</small></span></label>`
          )
          .join("")}
      </div>
      <div class="field" style="margin-top:14px"><label for="treason">Reason (optional)</label><input class="input" id="treason" placeholder="e.g. Electrical issue, not furniture"/></div>`,
    footer: `<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-accent" id="doTransfer">${icon("swap", 16)} Transfer request</button>`,
  });
  m.el.querySelector("#doTransfer").onclick = async (e) => {
    const target = m.el.querySelector("input[name=tdept]:checked").value;
    const reason = m.el.querySelector("#treason").value.trim();
    setLoading(e.currentTarget, true);
    try {
      const note = `[Transferred from ${D.name} by ${me.full_name || me.username}${reason ? `: ${reason}` : ""}]`;
      await api.updateRequest(r.id, {
        department: target,
        status: "pending",
        staff_notes: [r.staff_notes, note].filter(Boolean).join("\n"),
        handled_by_name: me.full_name || me.username,
      });
      m.close();
      toast(`Sent to ${DEPARTMENTS[target].full}`, "success");
      await loadAll();
      route();
    } catch (err) {
      toast(err.message, "error");
      setLoading(e.currentTarget, false);
    }
  };
}

// ================================================================== INVENTORY
function viewInventory() {
  const items = S.items;
  const units = items.reduce((s, i) => s + Number(i.quantity || 0), 0);
  const low = items.filter((i) => i.quantity <= LOW_STOCK);
  const added = S.monthTx.filter((t) => t.type === "added").reduce((s, t) => s + t.quantity, 0);

  const act = shell.setActions(
    `<button class="btn btn-soft btn-sm" id="printQR">${icon("printer", 16)}<span>QR labels</span></button><button class="btn btn-accent btn-sm" id="addItem">${icon("plus", 16)}<span>Add item</span></button>`
  );
  act.querySelector("#addItem").onclick = () => openItemForm();
  act.querySelector("#printQR").onclick = () => printLabels(S.items);

  shell.view.innerHTML = `
    <div class="stats">
      ${stat("Items", items.length, "box", "accent", "Registered with QR codes")}
      ${stat("Units in stock", units, "list", "info", "Across all items")}
      ${stat("Low stock", low.length, "alert", low.length ? "danger" : "ok", `≤ ${LOW_STOCK} left`)}
      ${stat("Added this month", added, "plus", "ok", "Units received")}
    </div>
    <div class="card">
      <div class="toolbar"><div class="grow input-icon">${icon("search", 18)}<input class="input" id="isearch" placeholder="Search items, code, room…" value="${esc(S.itemSearch)}" style="height:38px"/></div></div>
      <div id="itemTable"></div>
    </div>`;
  shell.view.querySelector("#isearch").oninput = (e) => {
    S.itemSearch = e.target.value;
    draw();
  };
  draw();

  function draw() {
    const q = S.itemSearch.trim().toLowerCase();
    const rows = items.filter((i) => !q || [i.name, i.code, i.room, categoryLabel(i.category)].join(" ").toLowerCase().includes(q));
    const box = shell.view.querySelector("#itemTable");
    box.innerHTML = rows.length
      ? `<div class="table-wrap"><table class="tbl">
          <thead><tr><th>Item</th><th>Room</th><th class="num">Quantity</th><th style="text-align:right">Actions</th></tr></thead>
          <tbody>${rows
            .map(
              (i) => `<tr data-id="${i.id}">
                <td><div class="cell-flex"><button class="thumb" data-a="qr" title="Show QR code" style="cursor:pointer">${icon("qr", 20)}</button><div><div class="t-main">${esc(i.name)}</div><div class="t-sub"><span class="mono">${esc(i.code)}</span> · ${esc(categoryLabel(i.category))}</div></div></div></td>
                <td>${esc(i.room || "—")}</td>
                <td class="num"><span class="qty ${i.quantity <= LOW_STOCK ? "low" : ""}">${i.quantity}</span> <span class="t-sub">${esc(i.unit)}</span></td>
                <td><div class="actions-cell">
                  <button class="btn btn-sm btn-soft" data-a="added" title="Add stock">${icon("plus", 15)}<span>Add</span></button>
                  <button class="btn btn-sm btn-soft" data-a="used" title="Record used">${icon("minus", 15)}<span>Use</span></button>
                  <button class="btn btn-sm btn-soft" data-a="replaced" title="Record replaced">${icon("swap", 15)}<span>Replace</span></button>
                  <button class="icon-btn" data-a="hist" title="Service history" style="width:34px;height:34px">${icon("history", 15)}</button>
                  <button class="icon-btn" data-a="edit" title="Edit" style="width:34px;height:34px">${icon("edit", 15)}</button>
                  <button class="icon-btn" data-a="del" title="Delete" style="width:34px;height:34px">${icon("trash", 15)}</button>
                </div></td></tr>`
            )
            .join("")}</tbody></table></div>`
      : empty("box", "No items yet", "Add your first item — it gets a QR code you can print and stick on it.");
    box.querySelectorAll("tr[data-id]").forEach((tr) => {
      const it = items.find((i) => i.id === tr.dataset.id);
      tr.onclick = async (e) => {
        const b = e.target.closest("[data-a]");
        if (!b) return;
        const a = b.dataset.a;
        if (a === "qr") return showQR(it);
        if (a === "hist") return showAssetHistory(it);
        if (a === "edit") return openItemForm(it);
        if (a === "del") {
          if (!(await confirmDialog(`Delete "${it.name}" and its stock history?`, { okText: "Delete", danger: true }))) return;
          try {
            await api.deleteItem(it.id);
            toast("Item deleted", "success");
            await loadAll();
            route();
          } catch (err) {
            toast(err.message, "error");
          }
          return;
        }
        openTx({ itemId: it.id, type: a });
      };
    });
  }
}

function openItemForm(item = null) {
  const cats = CATEGORIES.filter((c) => c.dept === dept || c.key === "other");
  const m = openModal({
    title: item ? "Edit item" : "Add item",
    body: `
      <form id="itemForm" style="display:grid;gap:14px">
        <div class="field"><label for="iname">Item name</label><input class="input" id="iname" required value="${esc(item?.name || "")}" placeholder="e.g. Epson Projector EB-X51"/></div>
        <div class="grid-2">
          <div class="field"><label for="icat">Category</label><select class="select" id="icat">${cats.map((c) => `<option value="${c.key}" ${item?.category === c.key ? "selected" : ""}>${esc(c.label)}</option>`).join("")}</select></div>
          <div class="field"><label for="iroom">Room / location</label><input class="input" id="iroom" value="${esc(item?.room || "")}" placeholder="e.g. ComLab 1"/></div>
        </div>
        <div class="grid-2">
          <div class="field"><label for="iunit">Unit</label><input class="input" id="iunit" value="${esc(item?.unit || "pcs")}" placeholder="pcs, units, sets, m"/></div>
          ${item ? `<div class="field"><label>Current quantity</label><input class="input" value="${item.quantity}" disabled/><span class="hint">Change quantity with Add / Use / Replace.</span></div>`
                 : `<div class="field"><label for="iqty">Starting quantity</label><input class="input" id="iqty" type="number" min="0" step="1" value="1"/></div>`}
        </div>
        <p class="muted" style="font-size:12.5px">${icon("qr", 14)} A QR code is generated automatically for each item.</p>
      </form>`,
    footer: `<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-accent" id="saveItem">${icon("check", 16)} ${item ? "Save changes" : "Add item"}</button>`,
  });
  m.el.querySelector("#saveItem").onclick = async (e) => {
    const name = m.el.querySelector("#iname").value.trim();
    if (!name) return toast("Item name is required.", "error");
    const data = {
      name,
      category: m.el.querySelector("#icat").value,
      room: m.el.querySelector("#iroom").value.trim() || null,
      unit: m.el.querySelector("#iunit").value.trim() || "pcs",
      department: dept,
    };
    setLoading(e.currentTarget, true);
    try {
      if (item) await api.updateItem(item.id, data);
      else {
        const qty = Math.max(0, parseInt(m.el.querySelector("#iqty").value || "0", 10));
        const created = await api.createItem(data, qty);
        toast(`Added ${created.name}`, "success");
      }
      m.close();
      await loadAll();
      route();
    } catch (err) {
      toast(err.message, "error");
      setLoading(e.currentTarget, false);
    }
  };
}

// ------------------------------------------------------------------ asset service history
async function showAssetHistory(it) {
  const reqs = S.requests.filter((r) => r.item_id === it.id || (r.item_name && r.item_name === it.name)).sort(byNewest);
  const tx = (await api.listTransactions(dept)).filter((t) => t.item_id === it.id);
  const done = reqs.filter((r) => r.status === "completed");
  openModal({
    wide: true,
    title: `Service history · ${it.name}`,
    body: `
      <div class="stats" style="grid-template-columns:repeat(4,1fr)">
        ${stat("Repair requests", reqs.length, "inbox", "accent", "All time")}
        ${stat("Completed", done.length, "checkCircle", "ok", reqs.length ? Math.round((done.length / reqs.length) * 100) + "% resolved" : "—")}
        ${stat("On hand", it.quantity, "box", it.quantity <= LOW_STOCK ? "danger" : "info", esc(it.unit))}
        ${stat("Stock movements", tx.length, "swap", "warn", "Used · replaced · added")}
      </div>
      <div class="two-col" style="margin-top:18px">
        <div><div class="section-title">Repair requests</div><div class="mini-list">${reqs.length ? reqs.map((r) => `<div class="mini-row"><span><span class="mono">${esc(r.ticket)}</span> · ${esc(r.description.slice(0, 48))}</span>${statusBadge(r.status)}</div>`).join("") : `<span class="muted" style="font-size:13px">No requests for this item.</span>`}</div></div>
        <div><div class="section-title">Stock movements</div><div class="mini-list">${tx.length ? tx.map((t) => `<div class="mini-row"><span>${fmtDay(t.created_at)} · ${esc(t.note || "")}</span><span class="tx-${t.type}">${TX_TYPES[t.type].label} ${t.quantity}</span></div>`).join("") : `<span class="muted" style="font-size:13px">No movements recorded.</span>`}</div></div>
      </div>
      <p class="muted" style="font-size:12.5px;margin-top:14px">${icon("qr", 13)} <span class="mono">${esc(it.code)}</span> · ${esc(it.room || "No room")} · ${esc(categoryLabel(it.category))}</p>`,
  });
}

// ------------------------------------------------------------------ QR codes
let QR;
async function qrLib() {
  if (QR) return QR;
  for (const url of ["https://cdn.jsdelivr.net/npm/qrcode@1.5.3/+esm", "https://esm.sh/qrcode@1.5.3"]) {
    try {
      const mod = await import(url);
      QR = mod.default || mod;
      if (QR.toDataURL) return QR;
    } catch {}
  }
  throw new Error("Could not load the QR generator (check your internet connection).");
}
const siteURL = () => (CONFIG.PUBLIC_SITE_URL || location.origin).replace(/\/$/, "");
const qrText = (item) => `${siteURL()}/?item=${encodeURIComponent(item.code)}`;
async function qrData(item, width = 320) {
  return (await qrLib()).toDataURL(qrText(item), { margin: 1, width, errorCorrectionLevel: "M" });
}

async function showQR(item) {
  let src = "";
  try {
    src = await qrData(item, 400);
  } catch (e) {
    return toast(e.message, "error");
  }
  const m = openModal({
    title: item.name,
    body: `<div style="text-align:center">
        <div class="qr-label" style="display:inline-block;padding:18px"><img src="${src}" alt="QR code for ${esc(item.name)}" style="width:220px;height:220px"/>
        <div class="dept">${esc(D.full)}</div><strong>${esc(item.name)}</strong><small>${esc(item.code)}</small></div>
        <p class="muted" style="font-size:12.5px;margin-top:12px">Scanning opens the report page with this item filled in, and sends the request to ${esc(D.full)}.</p>
      </div>`,
    footer: `<a class="btn btn-soft" href="${src}" download="${esc(item.code)}.png">${icon("upload", 16)} Download PNG</a><button class="btn btn-accent" id="p1">${icon("printer", 16)} Print label</button>`,
  });
  m.el.querySelector("#p1").onclick = () => {
    m.close();
    printLabels([item]);
  };
}

async function printLabels(items) {
  if (!items.length) return toast("No items to print.", "error");
  try {
    const imgs = await Promise.all(items.map((i) => qrData(i, 280)));
    const area = document.getElementById("printArea");
    area.innerHTML = `<div class="print-head"><div><h2>${esc(D.full)} — QR Labels</h2><small>Cut along the dashed lines and stick each label on its item.</small></div><small>${fmtDay(new Date().toISOString())}</small></div>
      <div class="qr-sheet">${items.map((i, n) => `<div class="qr-label"><img src="${imgs[n]}" alt=""/><div class="dept">${esc(D.name)}</div><strong>${esc(i.name)}</strong><small>${esc(i.code)}</small>${i.room ? `<div style="font-size:11px">${esc(i.room)}</div>` : ""}</div>`).join("")}</div>`;
    document.body.classList.add("printing-qr");
    await new Promise((r) => setTimeout(r, 300));
    window.print();
  } catch (e) {
    toast(e.message, "error");
  }
}
window.addEventListener("afterprint", () => {
  document.body.classList.remove("printing-qr");
  const a = document.getElementById("printArea");
  if (a) a.innerHTML = "";
});

// ================================================================== STOCK LOG (used / replaced / added)
function txOptions(selected) {
  return S.items.map((i) => `<option value="${i.id}" ${i.id === selected ? "selected" : ""}>${esc(i.name)} — ${i.quantity} ${esc(i.unit)} left</option>`).join("");
}

function openTx({ itemId = null, type = "used", requestId = null, after = null } = {}) {
  if (!S.items.length) return toast("Add an item to the inventory first.", "error");
  const openReqs = S.requests.filter((r) => r.status !== "rejected").sort(byNewest).slice(0, 50);
  const m = openModal({
    title: "Record item quantity",
    body: `
      <div style="display:grid;gap:14px">
        <div class="segmented" id="txType">
          ${Object.entries(TX_TYPES).map(([k, v]) => `<label><input type="radio" name="txt" value="${k}" ${k === type ? "checked" : ""}/><span>${icon(k === "added" ? "plus" : k === "used" ? "minus" : "swap", 15)}${v.label}</span></label>`).join("")}
        </div>
        <div class="field"><label for="txItem">Item</label><select class="select" id="txItem">${txOptions(itemId)}</select></div>
        <div class="grid-2">
          <div class="field"><label for="txQty">Quantity</label><input class="input" id="txQty" type="number" min="1" step="1" value="1"/></div>
          <div class="field"><label for="txReq">For request <span class="muted">(optional)</span></label>
            <select class="select" id="txReq"><option value="">— none —</option>${openReqs.map((r) => `<option value="${r.id}" ${r.id === requestId ? "selected" : ""}>${esc(r.ticket)} · ${esc(reqTitle(r))}</option>`).join("")}</select></div>
        </div>
        <div class="field"><label for="txNote">Note</label><input class="input" id="txNote" placeholder="e.g. Replaced busted LED in Library"/></div>
      </div>`,
    footer: `<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-accent" id="saveTx">${icon("check", 16)} Save</button>`,
  });
  m.el.querySelector("#saveTx").onclick = async (e) => {
    const qty = parseInt(m.el.querySelector("#txQty").value, 10);
    if (!(qty > 0)) return toast("Quantity must be at least 1.", "error");
    setLoading(e.currentTarget, true);
    try {
      await api.addTransaction({
        item_id: m.el.querySelector("#txItem").value,
        department: dept,
        type: m.el.querySelector("input[name=txt]:checked").value,
        quantity: qty,
        request_id: m.el.querySelector("#txReq").value || null,
        note: m.el.querySelector("#txNote").value.trim() || null,
      });
      m.close();
      toast("Quantity recorded", "success");
      await loadAll();
      if (after) after();
      else route();
    } catch (err) {
      toast(err.message, "error");
      setLoading(e.currentTarget, false);
    }
  };
}

function viewStock() {
  const tx = S.monthTx;
  const sum = (t) => tx.filter((x) => x.type === t).reduce((s, x) => s + x.quantity, 0);
  const act = shell.setActions(`<button class="btn btn-accent btn-sm" id="newTx">${icon("plus", 16)}<span>Record quantity</span></button>`);
  act.querySelector("#newTx").onclick = () => openTx();
  const monthName = new Date().toLocaleString(undefined, { month: "long", year: "numeric" });

  shell.view.innerHTML = `
    <div class="stats" style="grid-template-columns:repeat(3,1fr)">
      ${stat("Added", sum("added"), "plus", "ok", `Units added · ${monthName}`)}
      ${stat("Used", sum("used"), "minus", "warn", `Units used · ${monthName}`)}
      ${stat("Replaced", sum("replaced"), "swap", "info", `Units replaced · ${monthName}`)}
    </div>
    <div class="card">
      <div class="card-head"><div><h3>This month's stock movements</h3><p class="muted" style="font-size:13px">Every quantity used, replaced or added</p></div></div>
      ${tx.length
        ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Item</th><th>Type</th><th class="num">Qty</th><th>Request</th><th>Note</th></tr></thead><tbody>
          ${tx
            .map((t) => {
              const r = S.requests.find((x) => x.id === t.request_id);
              return `<tr><td><div>${fmtDay(t.created_at)}</div><div class="t-sub">${timeAgo(t.created_at)}</div></td>
                <td><div class="t-main">${esc(t.item?.name)}</div><div class="t-sub mono">${esc(t.item?.code)}</div></td>
                <td><span class="tx-${t.type}">${TX_TYPES[t.type].label}</span></td>
                <td class="num"><span class="tx-${t.type}">${TX_TYPES[t.type].sign}${t.quantity}</span> <span class="t-sub">${esc(t.item?.unit || "")}</span></td>
                <td>${r ? `<span class="mono">${esc(r.ticket)}</span>` : `<span class="muted">—</span>`}</td>
                <td>${esc(t.note || "")}</td></tr>`;
            })
            .join("")}</tbody></table></div>`
        : empty("swap", "No movements yet this month", "Record items used, replaced or added with the button above.")}
    </div>`;
}

// ================================================================== MONTHLY REPORT (printable)
async function viewReport() {
  const act = shell.setActions(
    `<input type="month" class="input" id="rMonth" value="${S.reportMonth}" style="height:36px;width:auto"/><button class="btn btn-soft btn-sm" id="repCsv">${icon("upload", 16)}<span>CSV</span></button><button class="btn btn-accent btn-sm" id="printBtn">${icon("printer", 16)}<span>Print</span></button>`
  );
  act.querySelector("#rMonth").onchange = (e) => {
    S.reportMonth = e.target.value || monthKey(new Date());
    viewReport();
  };
  act.querySelector("#printBtn").onclick = () => window.print();
  act.querySelector("#repCsv").onclick = () => S.exportReport?.();

  const range = monthRange(S.reportMonth);
  const monthName = range[2].toLocaleString(undefined, { month: "long", year: "numeric" });
  shell.view.innerHTML = `<div class="card card-pad" style="text-align:center"><span class="spinner"></span></div>`;
  let tx = [];
  try {
    tx = await api.listTransactions(dept, range[0], range[1]);
  } catch (e) {
    toast(e.message, "error");
  }

  const reqs = S.requests.filter((r) => inRange(r.created_at, range)).sort(byOldest);
  const count = (s) => reqs.filter((r) => r.status === s).length;
  const completedIn = S.requests.filter((r) => r.status === "completed" && inRange(r.completed_at, range));
  const avgH = completedIn.length ? completedIn.reduce((s, r) => s + (new Date(r.completed_at) - new Date(r.created_at)) / 36e5, 0) / completedIn.length : 0;
  const rate = reqs.length ? Math.round((count("completed") / reqs.length) * 100) : 0;
  const rated = completedIn.filter((r) => r.rating);
  const avgRating = rated.length ? rated.reduce((a, r) => a + r.rating, 0) / rated.length : 0;

  const byCat = {};
  reqs.forEach((r) => (byCat[categoryLabel(r.category)] = (byCat[categoryLabel(r.category)] || 0) + 1));
  const catRows = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(1, ...catRows.map((c) => c[1]));
  const byPr = Object.keys(PRIORITY).map((p) => [PRIORITY[p], reqs.filter((r) => r.priority === p).length]);
  const maxPr = Math.max(1, ...byPr.map((p) => p[1]));

  const perItem = {};
  tx.forEach((t) => {
    const k = t.item_id;
    perItem[k] ||= { name: t.item?.name, code: t.item?.code, unit: t.item?.unit, added: 0, used: 0, replaced: 0 };
    perItem[k][t.type] += t.quantity;
  });
  const itemRows = Object.values(perItem).sort((a, b) => a.name.localeCompare(b.name));
  S.exportReport = () => {
    downloadCSV(`CampusFix_${D.name}_report_${S.reportMonth}.csv`, [
      [`${S.settings?.school_name || CONFIG.SCHOOL_NAME} — ${D.full} — Monthly Report`, monthName],
      [],
      ["Summary"], ["Requests received", reqs.length], ["Completed", count("completed")], ["Pending", count("pending")], ["In progress", count("in_progress")], ["Rejected", count("rejected")],
      ["Completion rate", rate + "%"], ["Average fix time (hours)", completedIn.length ? avgH.toFixed(1) : ""], ["Average satisfaction (1-5)", rated.length ? avgRating.toFixed(2) : ""],
      [],
      ["Item quantities", "Code", "Added", "Used", "Replaced"], ...itemRows.map((r) => [r.name, r.code, r.added, r.used, r.replaced]),
      [],
      ["Ticket", "Date", "Requested by", "Role", "Room", "Item / problem", "Priority", "Status", "Rating"],
      ...reqs.map((r) => [r.ticket, fmtDay(r.created_at), r.requester_name, r.requester_role, r.room, reqTitle(r), PRIORITY[r.priority], STATUS[r.status].label, r.rating || ""]),
    ]);
    toast("Report exported", "success");
  };
  const tot = (k) => itemRows.reduce((s, r) => s + r[k], 0);

  const bar = (label, n, max) => `<div class="bar-row"><span>${esc(label)}</span><div class="bar-track"><div class="bar-fill" style="width:${(n / max) * 100}%"></div></div><span class="num">${n}</span></div>`;

  shell.view.innerHTML = `
    <div class="print-only print-head">
      <div><h2>${esc(S.settings?.school_name || CONFIG.SCHOOL_NAME)} — ${esc(D.full)}</h2><div>Monthly Maintenance, Inventory &amp; Repair Report · <b>${esc(monthName)}</b></div></div>
      <small>Generated ${fmtDate(new Date().toISOString())}<br/>by ${esc(me.full_name || me.username)}</small>
    </div>
    <div class="no-print" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div><h2 style="font-size:20px">${esc(monthName)}</h2><p class="muted" style="font-size:13px">${esc(D.full)} · summary of requests and item quantities</p></div>
    </div>
    <div class="stats">
      ${stat("Requests received", reqs.length, "inbox", "accent", `${count("pending")} still pending`)}
      ${stat("Completed", count("completed"), "checkCircle", "ok", `${rate}% completion rate`)}
      ${stat("In progress", count("in_progress"), "wrench", "info", `${count("rejected")} rejected`)}
      ${stat("Avg. fix time", completedIn.length ? (avgH < 24 ? `${avgH.toFixed(1)}h` : `${(avgH / 24).toFixed(1)}d`) : "—", "clock", "warn", rated.length ? `Satisfaction ${avgRating.toFixed(1)}/5 (${rated.length} ratings)` : "From report to completion")}
    </div>
    <div class="two-col">
      <div class="card card-pad"><h3 style="font-size:15px;margin-bottom:14px">Requests by category</h3><div class="bars">${catRows.length ? catRows.map(([l, n]) => bar(l, n, maxCat)).join("") : `<span class="muted">No requests this month.</span>`}</div></div>
      <div class="card card-pad"><h3 style="font-size:15px;margin-bottom:14px">Requests by priority</h3><div class="bars">${byPr.map(([l, n]) => bar(l, n, maxPr)).join("")}</div></div>
    </div>
    <div class="card">
      <div class="card-head"><h3>Item quantities — used, replaced &amp; added</h3><span class="muted" style="font-size:13px">${tx.length} movements</span></div>
      ${itemRows.length
        ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Item</th><th class="num">Added</th><th class="num">Used</th><th class="num">Replaced</th></tr></thead><tbody>
          ${itemRows.map((r) => `<tr><td><div class="t-main">${esc(r.name)}</div><div class="t-sub mono">${esc(r.code)}</div></td><td class="num tx-added">${r.added}</td><td class="num tx-used">${r.used}</td><td class="num tx-replaced">${r.replaced}</td></tr>`).join("")}
          <tr><td class="t-main">Total</td><td class="num t-main">${tot("added")}</td><td class="num t-main">${tot("used")}</td><td class="num t-main">${tot("replaced")}</td></tr>
          </tbody></table></div>`
        : empty("box", "No item movements", "Nothing was used, replaced or added this month.")}
    </div>
    <div class="card">
      <div class="card-head"><h3>Request list</h3><span class="muted" style="font-size:13px">${reqs.length} request${reqs.length === 1 ? "" : "s"}</span></div>
      ${reqs.length
        ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Ticket</th><th>Date</th><th>Requested by</th><th>Room</th><th>Item / problem</th><th>Status</th></tr></thead><tbody>
          ${reqs.map((r) => `<tr><td class="mono">${esc(r.ticket)}</td><td>${fmtDay(r.created_at)}</td><td>${esc(r.requester_name)}<div class="t-sub">${esc(r.requester_role)}</div></td><td>${esc(r.room)}</td><td>${esc(reqTitle(r))}<div class="t-sub">${esc(r.description.slice(0, 80))}${r.description.length > 80 ? "…" : ""}</div></td><td>${statusBadge(r.status)}</td></tr>`).join("")}
          </tbody></table></div>`
        : empty("inbox", "No requests", "No requests were received this month.")}
    </div>
    <div class="print-only signatures"><div>Prepared by: ${esc(me.full_name || me.username)}</div><div>Noted by: Department Head</div></div>`;
}
