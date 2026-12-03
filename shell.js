// Admin layout shell (sidebar + topbar + mobile bottom nav) shared by dashboard & super admin
import { api, isDemo } from "./api.js";
import { DEPARTMENTS, DEPT_KEYS } from "./constants.js";
import { icon, esc, initTheme } from "./ui.js";

/**
 * @param {object} o
 * @param {object} o.me        profile
 * @param {string} o.accent    'super' | dept key  (colour theme)
 * @param {object} o.header    {icon, title, sub}
 * @param {Array}  o.nav       [{key,label,icon}]
 * @param {string} o.active    active nav key
 * @param {(key)=>void} o.onNav
 * @param {string} [o.currentDept] dept dashboard currently open (for super switcher)
 */
export function mountShell(o) {
  const root = document.getElementById("root");
  document.body.dataset.dept = o.accent;
  const isSuper = o.me.department === "super";
  const initials = (o.me.full_name || o.me.username || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  const navHTML = (cls = "") =>
    o.nav
      .map(
        (n) =>
          `<button class="nav-item ${cls}" data-nav="${n.key}">${icon(n.icon, 19)}<span>${esc(n.label)}</span><span class="count" data-count="${n.key}"></span></button>`
      )
      .join("");

  const superLinks = isSuper
    ? `<div class="nav-label">Super admin</div>
       ${o.accent === "super" ? "" : `<a class="nav-item" href="super.html">${icon("grid", 19)}<span>Super Admin overview</span></a>`}
       ${DEPT_KEYS.map(
         (k) =>
           `<a class="nav-item ${o.currentDept === k ? "active" : ""}" data-dept="${k}" href="dashboard.html?dept=${k}" style="${o.currentDept === k ? "" : "color:var(--text-2)"}">${icon(DEPARTMENTS[k].icon, 19)}<span>${DEPARTMENTS[k].name}</span></a>`
       ).join("")}
       <a class="nav-item" href="register.html">${icon("users", 19)}<span>Register staff</span></a>`
    : "";

  root.innerHTML = `
  ${isDemo ? `<div class="demo-banner">${icon("sparkle", 15)} Demo mode — data is stored in this browser only.</div>` : ""}
  <div class="shell">
    <aside class="sidebar">
      <a class="brand" href="/admin.html">
        <span class="brand-mark">${icon("qr", 20)}</span>
        <span><span class="brand-name">Campus<b>Fix</b></span><span class="brand-sub">Staff Console</span></span>
      </a>
      <div class="side-dept">
        <span class="sd-ic">${icon(o.header.icon, 20)}</span>
        <div><strong>${esc(o.header.title)}</strong><small>${esc(o.header.sub)}</small></div>
      </div>
      ${o.nav.length ? `<div class="nav-label">Menu</div>${navHTML()}` : ""}
      ${superLinks}
      <div class="side-foot">
        <div class="me"><span class="avatar">${esc(initials)}</span><div style="min-width:0"><strong>${esc(o.me.full_name || o.me.username)}</strong><small>@${esc(o.me.username)} · ${isSuper ? "Super Admin" : esc(DEPARTMENTS[o.me.department]?.name || "")}</small></div></div>
        <div style="display:flex;gap:8px">
          <button class="btn btn-soft btn-sm" style="flex:1" data-theme-toggle-wide>${icon("moon", 16)}<span>Theme</span></button>
          <button class="btn btn-soft btn-sm" style="flex:1" data-logout>${icon("logout", 16)}<span>Log out</span></button>
        </div>
      </div>
    </aside>

    <div class="main">
      <header class="main-top">
        <div style="min-width:0">
          <div class="crumb" id="crumb"><span class="led"></span>${esc(o.header.title)} · Live</div>
          <h1 id="pageTitle"></h1>
        </div>
        <div class="actions">
          <span id="bellSlot"></span>
          <span class="clock" data-clock><span data-clock-text>--:--:--</span></span>
          <span id="pageActions" class="actions"></span>
          ${isSuper ? `<a class="icon-btn mobile-only" href="super.html" aria-label="Super admin overview">${icon("grid", 18)}</a>` : ""}
          <button class="icon-btn" data-theme-toggle></button>
          <button class="icon-btn mobile-only" data-logout aria-label="Log out">${icon("logout", 18)}</button>
        </div>
      </header>
      <section class="content" id="view"></section>
      <div id="printArea"></div>
    </div>
  </div>
  ${o.nav.length ? `<nav class="bottom-nav">${navHTML()}</nav>` : ""}`;

  initTheme();
  root.querySelector("[data-theme-toggle-wide]")?.addEventListener("click", () => document.querySelector(".main-top [data-theme-toggle]").click());
  root.querySelectorAll("[data-logout]").forEach((b) =>
    b.addEventListener("click", async () => {
      await api.signOut();
      location.replace(`login.html?portal=${o.me.department}`);
    })
  );
  root.querySelectorAll("[data-nav]").forEach((b) => b.addEventListener("click", () => o.onNav(b.dataset.nav)));

  return {
    view: root.querySelector("#view"),
    setActive(key) {
      root.querySelectorAll("[data-nav]").forEach((b) => b.classList.toggle("active", b.dataset.nav === key));
    },
    setTitle(t) {
      root.querySelector("#pageTitle").textContent = t;
      document.title = `${t} — CampusFix`;
    },
    setActions(html) {
      root.querySelector("#pageActions").innerHTML = html;
      return root.querySelector("#pageActions");
    },
    setCount(key, n) {
      root.querySelectorAll(`[data-count="${key}"]`).forEach((el) => (el.textContent = n ? String(n) : ""));
    },
  };
}

export function renderWall({ me, wantedDept }) {
  document.body.dataset.dept = wantedDept || "super";
  const own = me.department === "super" ? "super.html" : `dashboard.html?dept=${me.department}`;
  const ownName = me.department === "super" ? "Super Admin overview" : DEPARTMENTS[me.department].full;
  document.getElementById("root").innerHTML = `
    <div class="wall">
      <div class="card wall-card">
        <div class="wall-ic">${icon("ban", 40)}</div>
        <h1>Not for this department</h1>
        <p>You're signed in as <b>@${esc(me.username)}</b> from the <b>${esc(ownName)}</b>. You can't open the ${esc(DEPARTMENTS[wantedDept]?.full || "requested")} dashboard.</p>
        <div style="display:flex;gap:10px;justify-content:center;margin-top:22px;flex-wrap:wrap">
          <a class="btn btn-primary" href="${own}">${icon("arrowLeft", 16)} Go to my dashboard</a>
          <button class="btn btn-soft" id="wallLogout">${icon("logout", 16)} Switch account</button>
        </div>
      </div>
    </div>`;
  initTheme();
  document.getElementById("wallLogout").onclick = async () => {
    await api.signOut();
    location.replace(`login.html?portal=${wantedDept}`);
  };
}
