import { initTheme, hydrateIcons, toast } from "./ui.js";
import { CONFIG } from "./config.js";

initTheme();
hydrateIcons();

document.getElementById("leadForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = (id) => document.getElementById(id).value.trim();
  const subject = `CampusFix pilot inquiry — ${v("lSchool")}`;
  const body = `Hello CampusFix team,\n\nName: ${v("lName")}\nSchool: ${v("lSchool")}\nRole: ${v("lRole")}\n\n${v("lMsg")}\n`;
  location.href = `mailto:${CONFIG.SALES_EMAIL || ""}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  toast("Opening your e-mail app…", "success");
});
