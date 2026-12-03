import { api, isDemo } from "./api.js";
import { DEPARTMENTS } from "./constants.js";
import { icon, hydrateIcons, initTheme, registerSW, setLoading } from "./ui.js";

initTheme();
registerSW();

const $ = (s) => document.querySelector(s);
const PORTALS = {
  super: { name: "Super Admin", icon: "shield", sub: "Full access to all three department dashboards." },
  ...Object.fromEntries(
    Object.values(DEPARTMENTS).map((d) => [d.key, { name: d.full, icon: d.icon, sub: d.blurb }])
  ),
};

const portal = PORTALS[new URLSearchParams(location.search).get("portal")] ? new URLSearchParams(location.search).get("portal") : "super";
const P = PORTALS[portal];

document.body.dataset.dept = portal;
document.title = `CampusFix — ${P.name} Login`;
$("#badge").innerHTML = icon(P.icon, 28);
$("#title").textContent = `${P.name}`;
$("#subtitle").textContent = `Sign in to the ${portal === "super" ? "Super Admin" : P.name} dashboard. ${P.sub}`;
if (portal === "super") $("#regLink").classList.add("hidden");
else $("#regLink").href = `register.html?dept=${portal}`;

if (isDemo) {
  const b = $("#demoBanner");
  b.innerHTML = `${icon("sparkle", 15)} Demo mode — super admin is <b class="mono">admin</b> / <b class="mono">admin123</b>. Department accounts: use Register.`;
  b.classList.remove("hidden");
}

const dashFor = (dept) => (dept === "super" ? "super.html" : `dashboard.html?dept=${dept}`);

// Already signed in to this portal? go straight in.
api.getProfile().then((p) => {
  if (p && p.department === portal) location.replace(dashFor(p.department));
});

document.querySelector(".pw-toggle").addEventListener("click", (e) => {
  const inp = $("#password");
  inp.type = inp.type === "password" ? "text" : "password";
  e.currentTarget.innerHTML = icon(inp.type === "password" ? "eye" : "lock", 18);
});

function showErr(msg) {
  const el = $("#err");
  el.innerHTML = `${icon("alert", 18)}<span>${msg}</span>`;
  el.classList.remove("show");
  void el.offsetWidth;
  el.classList.add("show");
}

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const u = $("#username").value.trim();
  const pw = $("#password").value;
  if (!u || !pw) return showErr("Enter your username and password.");
  const btn = $("#loginBtn");
  setLoading(btn, true, "Signing in…");
  try {
    const profile = await api.signIn(u, pw);
    if (profile.department !== portal) {
      // Each portal only opens its own dashboard
      await api.signOut();
      const owner = profile.department === "super" ? "Super Admin" : DEPARTMENTS[profile.department]?.full;
      showErr(`Not for this department. This account belongs to <b>${owner}</b> — use that portal instead.`);
      return;
    }
    location.replace(dashFor(profile.department));
  } catch (err) {
    showErr(err.message || "Login failed.");
  } finally {
    setLoading(btn, false);
  }
});

hydrateIcons();
