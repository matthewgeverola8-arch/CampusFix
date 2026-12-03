import { api } from "./api.js";
import { DEPARTMENTS, DEPT_KEYS, categoryLabel, STATUS } from "./constants.js";
import { icon, esc, toast, fmtDay, timeAgo, registerSW, confirmDialog, downloadCSV } from "./ui.js";
import { mountShell, renderWall } from "./shell.js";
import { lineChart, donut, dailySeries } from "./charts.js";

registerSW();

const me = await api.getProfile();
if (!me) {
  location.replace("login.html?portal=super");
  await new Promise(() => {}); // stop here (page is redirecting)
}
if (me.department !== "super") {
  renderWall({ me, wantedDept: "super" });
  await new Promise(() => {}); // stop here: "Not for this department" screen shown
}

const shell = mountShell({
  me,
  accent: "super",
  header: { icon: "shield", title: "Super Admin", sub: "All departments" },
  nav: [
    { key: "overview", label: "Overview", icon: "grid" },
    { key: "staff", label: "Staff accounts", icon: "users" },
    { key: "settings", label: "School settings", icon: "settings" },
  ],
  onNav: (k) => (location.hash = k),
});

let SETTINGS = { overdue_hours: 72 };
try { SETTINGS = await api.getSettings(); } catch {}
const OH = () => Number(SETTINGS.overdue_hours) || 72;
const ohLabel = () => (OH() % 24 === 0 ? `${OH() / 24} day${OH() === 24 ? "" : "s"}` : `${OH()} hours`);
const VIEW = () => (["overview", "staff", "settings"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "overview");
const TITLES = { overview: "Overview", staff: "Staff accounts", settings: "School settings" };

async function render() {
  const v = VIEW();
  shell.setActive?.(v);
  shell.setTitle(TITLES[v]);
  if (v === "staff") return renderStaff();
  if (v === "settings") return renderSettings();
  return renderOverview();
}
api.listStaff().then((l) => shell.setCount("staff", l.filter((p) => p.status === "pending").length)).catch(() => {});
addEventListener("hashchange", render);

async function renderOverview() {
  let reqs = [], items = [];
  try {
    [reqs, items] = await Promise.all([api.listRequests(null), api.listItems(null)]);
  } catch (e) {
    toast(e.message, "error");
  }
  const now = new Date();
  const ms = new Date(now.getFullYear(), now.getMonth(), 1);
  const inMonth = (iso) => iso && new Date(iso) >= ms;

  const card = (k) => {
    const d = DEPARTMENTS[k];
    const r = reqs.filter((x) => x.department === k);
    const it = items.filter((x) => x.department === k);
    const pending = r.filter((x) => x.status === "pending");
    const oldest = pending.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))[0];
    const over = r.filter((x) => (x.status === "pending" || x.status === "in_progress") && (Date.now() - new Date(x.created_at)) / 36e5 > OH()).length;
    const rated = r.filter((x) => x.rating);
    return `<div class="card dept-card" data-dept="${k}">
      <div class="dc-head"><span class="dc-ic">${icon(d.icon, 22)}</span><div><h3>${d.full}</h3><small class="muted">${d.blurb}</small></div></div>
      <div class="dc-stats">
        <div class="dc-stat"><b style="color:var(--warn)">${pending.length}</b><small>Pending</small></div>
        <div class="dc-stat"><b style="color:var(--info)">${r.filter((x) => x.status === "in_progress").length}</b><small>In progress</small></div>
        <div class="dc-stat"><b style="color:var(--ok)">${r.filter((x) => x.status === "completed" && inMonth(x.completed_at)).length}</b><small>Done (month)</small></div>
      </div>
      <div class="mini-list">
        <div class="mini-row"><span>${icon("box", 14)} Items in inventory</span><b>${it.length}</b></div>
        <div class="mini-row"><span>${icon("alert", 14)} Low stock (≤ 5)</span><b style="color:${it.some((i) => i.quantity <= 5) ? "var(--danger)" : "inherit"}">${it.filter((i) => i.quantity <= 5).length}</b></div>
        <div class="mini-row"><span>${icon("clock", 14)} Oldest pending</span><b>${oldest ? timeAgo(oldest.created_at) : "—"}</b></div>
        <div class="mini-row"><span>${icon("alert", 14)} Overdue (over ${ohLabel()})</span><b style="color:${over ? "var(--danger)" : "inherit"}">${over}</b></div>
        <div class="mini-row"><span>${icon("sparkle", 14)} Satisfaction</span><b>${rated.length ? (rated.reduce((a, x) => a + x.rating, 0) / rated.length).toFixed(1) + " / 5" : "—"}</b></div>
      </div>
      <a class="btn btn-accent btn-block" href="dashboard.html?dept=${k}">Open ${d.name} dashboard ${icon("arrowRight", 16)}</a>
    </div>`;
  };

  const recent = [...reqs].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 12);
  const total = (s) => reqs.filter((r) => r.status === s).length;

  shell.view.innerHTML = `
    <div class="stats">
      ${stat("Requests this month", reqs.filter((r) => inMonth(r.created_at)).length, "inbox", "accent")}
      ${stat("Pending (all depts)", total("pending"), "clock", "warn")}
      ${stat("In progress", total("in_progress"), "wrench", "info")}
      ${stat("Completed this month", reqs.filter((r) => r.status === "completed" && inMonth(r.completed_at)).length, "checkCircle", "ok")}
    </div>
    <div class="dash-grid g-2-1">
      <div class="card panel">
        <div class="panel-head"><div><h3>Requests by department</h3><p>New requests per day · last 14 days · hover for details</p></div>
          <div class="viz-legend"><span class="lg"><span class="vt-key" style="background:var(--s-tech)"></span>Technical</span><span class="lg"><span class="vt-key" style="background:var(--s-maint)"></span>Maintenance</span><span class="lg"><span class="vt-key" style="background:var(--s-util)"></span>Utility</span></div></div>
        <div class="viz-chart" id="deptTrend"></div>
      </div>
      <div class="card panel">
        <div class="panel-head"><div><h3>Open workload</h3><p>Pending + in progress, by department</p></div></div>
        <div id="deptDonut"></div>
      </div>
    </div>
    <div class="dept-cards">${DEPT_KEYS.map(card).join("")}</div>
    <div class="card">
      <div class="card-head"><div><h3>Latest requests — all departments</h3><p class="muted" style="font-size:13px">Automatically routed on submission</p></div></div>
      ${recent.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Request</th><th>Department</th><th>Room</th><th>Status</th><th>Submitted</th></tr></thead><tbody>
        ${recent.map((r) => `<tr class="clickable" data-href="dashboard.html?dept=${r.department}#requests">
          <td><div class="t-main">${esc(r.item_name || categoryLabel(r.category))}</div><div class="t-sub"><span class="mono">${esc(r.ticket)}</span> · ${esc(r.requester_name)}</div></td>
          <td><span class="dept-pill" data-dept="${r.department}">${icon(DEPARTMENTS[r.department].icon, 13)} ${DEPARTMENTS[r.department].name}</span></td>
          <td>${esc(r.room)}</td>
          <td><span class="badge ${STATUS[r.status].cls}">${STATUS[r.status].label}</span></td>
          <td>${fmtDay(r.created_at)}<div class="t-sub">${timeAgo(r.created_at)}</div></td></tr>`).join("")}
      </tbody></table></div>` : `<div class="empty"><strong>No requests yet</strong></div>`}
    </div>`;
  const colors = { technical: "var(--s-tech)", maintenance: "var(--s-maint)", utility: "var(--s-util)" };
  const trend = DEPT_KEYS.map((k) => ({ k, ...dailySeries(reqs, "created_at", 14, (r) => r.department === k) }));
  lineChart(shell.view.querySelector("#deptTrend"), { labels: trend[0].labels, series: trend.map((t) => ({ name: DEPARTMENTS[t.k].name, color: colors[t.k], values: t.values })) });
  const openReq = reqs.filter((r) => r.status === "pending" || r.status === "in_progress");
  donut(shell.view.querySelector("#deptDonut"), { centerLabel: "open", parts: DEPT_KEYS.map((k) => ({ name: DEPARTMENTS[k].name, color: colors[k], value: openReq.filter((r) => r.department === k).length })) });
  shell.view.querySelectorAll("tr[data-href]").forEach((tr) => (tr.onclick = () => location.assign(tr.dataset.href)));
}

// ------------------------------------------------------------------ staff accounts
const ST = { pending: ["Waiting approval", "st-pending"], active: ["Active", "st-done"], disabled: ["Disabled", "st-rejected"] };
async function renderStaff() {
  let staff = [];
  try { staff = await api.listStaff(); } catch (e) { toast(e.message, "error"); }
  const waiting = staff.filter((p) => p.status === "pending");
  const row = (p) => {
    const D = DEPARTMENTS[p.department];
    const st = ST[p.status || "active"];
    const acts = p.department === "super" ? `<span class="muted" style="font-size:12px">Owner account</span>`
      : p.status === "pending" ? `<button class="btn btn-primary btn-sm" data-act="active" data-id="${p.id}">${icon("check", 14)} Approve</button><button class="btn btn-ghost btn-sm" data-act="disabled" data-id="${p.id}">Decline</button>`
      : p.status === "active" ? `<button class="btn btn-ghost btn-sm" data-act="disabled" data-id="${p.id}">${icon("x", 14)} Disable</button>`
      : `<button class="btn btn-soft btn-sm" data-act="active" data-id="${p.id}">Enable</button>`;
    return `<tr><td><div class="t-main">${esc(p.full_name)}</div><div class="t-sub mono">@${esc(p.username)}</div></td>
      <td>${D ? `<span class="dept-pill" data-dept="${p.department}">${icon(D.icon, 13)} ${D.name}</span>` : `<span class="dept-pill">${icon("shield", 13)} Super Admin</span>`}</td>
      <td><span class="badge ${st[1]}">${st[0]}</span></td>
      <td>${p.created_at ? fmtDay(p.created_at) : "—"}<div class="t-sub">${p.created_at ? timeAgo(p.created_at) : ""}</div></td>
      <td><div class="row-actions">${acts}</div></td></tr>`;
  };
  shell.view.innerHTML = `
    <div class="stats">
      ${stat("Staff accounts", staff.filter((p) => p.department !== "super").length, "users", "accent")}
      ${stat("Waiting approval", waiting.length, "clock", "warn")}
      ${stat("Active", staff.filter((p) => p.status === "active" && p.department !== "super").length, "checkCircle", "ok")}
      ${stat("Disabled", staff.filter((p) => p.status === "disabled").length, "x", "info")}
    </div>
    ${waiting.length ? `<div class="card notice-card">${icon("alert", 18)}<div><b>${waiting.length} account${waiting.length > 1 ? "s" : ""} waiting for approval.</b> New staff cannot sign in until you approve them. Approve only people you know work in that department.</div></div>` : ""}
    <div class="card">
      <div class="card-head"><div><h3>Staff accounts</h3><p class="muted" style="font-size:13px">Approve new registrations, or disable accounts of staff who have left</p></div>
        <a class="btn btn-soft btn-sm" href="register.html">${icon("plus", 14)} Register staff</a></div>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Name</th><th>Department</th><th>Status</th><th>Registered</th><th></th></tr></thead>
      <tbody>${[...waiting, ...staff.filter((p) => p.status !== "pending")].map(row).join("")}</tbody></table></div>
    </div>`;
  shell.view.querySelectorAll("[data-act]").forEach((b) => (b.onclick = async () => {
    const p = staff.find((x) => x.id === b.dataset.id);
    const act = b.dataset.act;
    if (act === "disabled" && !(await confirmDialog(`${p.full_name} (@${p.username}) will not be able to sign in. You can enable the account again later.`, { okText: p.status === "pending" ? "Decline" : "Disable", danger: true }))) return;
    try {
      await api.setStaffStatus(p.id, act);
      toast(act === "active" ? `${p.full_name} can now sign in` : `${p.full_name} was disabled`, "success");
      api.listStaff().then((l) => shell.setCount("staff", l.filter((x) => x.status === "pending").length));
      renderStaff();
    } catch (e) { toast(e.message, "error"); }
  }));
}

// ------------------------------------------------------------------ school settings
async function renderSettings() {
  try { SETTINGS = await api.getSettings(); } catch {}
  const S = SETTINGS;
  shell.view.innerHTML = `
    <div class="dash-grid g-1-1">
      <form class="card panel settings" id="setForm">
        <div class="panel-head"><div><h3>School profile & rules</h3><p>Applies to every dashboard and the report page</p></div></div>
        <div class="field"><label for="sName">School name</label><input class="input" id="sName" maxlength="80" value="${esc(S.school_name || "")}" required /><small class="hint">Shown on reports, printouts and the report page footer.</small></div>
        <div class="field"><label for="sOver">Mark requests as overdue after</label>
          <select class="select" id="sOver">${[24, 48, 72, 120, 168].map((h) => `<option value="${h}" ${OH() === h ? "selected" : ""}>${h / 24} day${h === 24 ? "" : "s"}</option>`).join("")}</select>
          <small class="hint">Open requests older than this get a red “Overdue” badge.</small></div>
        <label class="switch-row"><input type="checkbox" id="sAppr" ${S.require_approval ? "checked" : ""} /><span><b>Require approval for new staff</b><small>New accounts stay “Waiting approval” until you approve them under Staff accounts.</small></span></label>
        <div class="panel-head" style="margin-top:8px"><div><h3>Announcement</h3><p>A notice shown at the top of the report page</p></div></div>
        <div class="field"><label for="sAnn">Message</label><textarea class="textarea" id="sAnn" rows="3" maxlength="240" placeholder="e.g. 2F restrooms are under maintenance until Friday.">${esc(S.announcement || "")}</textarea></div>
        <label class="switch-row"><input type="checkbox" id="sAnnOn" ${S.announcement_on ? "checked" : ""} /><span><b>Show announcement</b><small>Turn off to hide it without deleting the text.</small></span></label>
        <button class="btn btn-primary" type="submit">${icon("check", 16)} Save settings</button>
      </form>
      <div class="card panel">
        <div class="panel-head"><div><h3>Data backup</h3><p>Download a copy of all records (CSV, opens in Excel)</p></div></div>
        <p class="muted" style="font-size:14px;margin-bottom:14px">Keep a monthly backup outside the system for audits. Files include every request, inventory item and stock movement from all departments.</p>
        <div class="backup-btns">
          <button class="btn btn-soft" data-bk="requests">${icon("inbox", 16)} All requests</button>
          <button class="btn btn-soft" data-bk="items">${icon("box", 16)} Inventory</button>
          <button class="btn btn-soft" data-bk="transactions">${icon("chart", 16)} Stock movements</button>
        </div>
        <div class="panel-head" style="margin-top:22px"><div><h3>Privacy</h3><p>Data Privacy Act of 2012 (RA 10173)</p></div></div>
        <p class="muted" style="font-size:14px">Reporters must agree to the privacy notice before submitting. Only staff of the handling department and the Super Admin can see request details.</p>
      </div>
    </div>`;
  shell.view.querySelector("#setForm").onsubmit = async (e) => {
    e.preventDefault();
    const patch = {
      school_name: shell.view.querySelector("#sName").value.trim(),
      overdue_hours: Number(shell.view.querySelector("#sOver").value),
      require_approval: shell.view.querySelector("#sAppr").checked,
      announcement: shell.view.querySelector("#sAnn").value.trim(),
      announcement_on: shell.view.querySelector("#sAnnOn").checked,
    };
    if (!patch.school_name) return toast("School name is required", "error");
    try { SETTINGS = { ...SETTINGS, ...(await api.updateSettings(patch)) }; toast("Settings saved", "success"); }
    catch (err) { toast(err.message, "error"); }
  };
  shell.view.querySelectorAll("[data-bk]").forEach((b) => (b.onclick = async () => {
    try {
      const all = await api.exportAll();
      const rows = all[b.dataset.bk] || [];
      if (!rows.length) return toast("Nothing to export yet");
      const cols = Object.keys(rows[0]).filter((c) => !/photo|password/i.test(c));
      const day = new Date().toISOString().slice(0, 10);
      downloadCSV(`campusfix-${b.dataset.bk}-${day}.csv`, [cols, ...rows.map((r) => cols.map((c) => (r[c] == null ? "" : typeof r[c] === "object" ? JSON.stringify(r[c]) : r[c])))]);
      toast(`Exported ${rows.length} rows`, "success");
    } catch (e) { toast(e.message, "error"); }
  }));
}

function stat(label, val, ic, tone) {
  return `<div class="card stat ${tone}"><div class="s-top"><span class="s-label">${esc(label)}</span><span class="s-ic">${icon(ic, 18)}</span></div><div class="s-val">${val}</div></div>`;
}

await render();
api.subscribe(null, () => VIEW() === "overview" && render());
setInterval(() => VIEW() === "overview" && render(), 60000);
