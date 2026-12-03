// DEMO backend — stores everything in this browser's localStorage.
// Used automatically when config.js has no Supabase keys, so you can try the UI.
import { routeCategory } from "./constants.js";

const KEY = "campusfix_demo_db_v5";
const SESSION = "campusfix_demo_session";

const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const code = () => "ITM-" + Math.random().toString(36).slice(2, 10).toUpperCase().padEnd(8, "0");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const daysAgo = (d, h = 9) => {
  const t = new Date();
  t.setDate(t.getDate() - d);
  t.setHours(h, 15, 0, 0);
  return t.toISOString();
};

function seed() {
  const items = [
    { name: "Monoblock Chair", category: "furniture", department: "utility", room: "Room 201", quantity: 24, unit: "pcs" },
    { name: "Door Knob Set", category: "door", department: "maintenance", room: "Stockroom A", quantity: 6, unit: "sets" },
    { name: "Steel Filing Cabinet", category: "cabinet", department: "utility", room: "Room 105", quantity: 3, unit: "pcs" },
    { name: "Desktop PC — Lab 1", category: "computer", department: "technical", room: "ComLab 1", quantity: 30, unit: "units" },
    { name: "Epson Projector", category: "projector", department: "technical", room: "AVR", quantity: 4, unit: "units" },
    { name: "HDMI Cable 3m", category: "projector", department: "technical", room: "IT Office", quantity: 12, unit: "pcs" },
    { name: "LED Tube 18W", category: "lighting", department: "maintenance", room: "Supply Room", quantity: 40, unit: "pcs" },
    { name: "Split-type Aircon 1.5HP", category: "aircon", department: "maintenance", room: "Supply Room", quantity: 4, unit: "pcs" },
    { name: "Student Armchair", category: "furniture", department: "utility", room: "Supply Room", quantity: 10, unit: "pcs" },
  ].map((i, n) => ({ id: uid(), code: code(), created_at: daysAgo(40 - n), ...i }));

  const byName = (n) => items.find((i) => i.name === n);
  let seq = 1;
  const mk = (r) => ({
    id: uid(),
    ticket: `REQ-${new Date().toISOString().slice(2, 4)}${new Date().toISOString().slice(5, 7)}-${String(seq++).padStart(4, "0")}`,
    item_id: null,
    item_name: null,
    photo_url: null,
    priority: "normal",
    status: "pending",
    staff_notes: null,
    handled_by: null,
    handled_by_name: null,
    transferred_from: null,
    completed_at: null,
    updated_at: r.created_at,
    ...r,
    department: r.item_id ? items.find((i) => i.id === r.item_id).department : routeCategory(r.category),
  });

  const requests = [
    mk({ requester_name: "Prof. Ana Santos", requester_role: "Instructor", room: "ComLab 1", category: "computer", item_id: byName("Desktop PC — Lab 1").id, item_name: "Desktop PC — Lab 1", description: "PC #14 won't boot, shows a black screen after the logo.", priority: "high", created_at: daysAgo(5, 8) }),
    mk({ requester_name: "Mark Dela Cruz", requester_role: "Student", room: "Room 201", category: "furniture", description: "Two chairs at the back have broken legs.", created_at: daysAgo(4, 10) }),
    mk({ requester_name: "Joy Reyes", requester_role: "Student", room: "Faculty Room", category: "aircon", description: "Aircon is not cooling and drips water.", priority: "urgent", created_at: daysAgo(3, 13) }),
    mk({ requester_name: "Engr. Paolo Lim", requester_role: "Instructor", room: "AVR", category: "projector", item_id: byName("Epson Projector").id, item_name: "Epson Projector", description: "Projector image is very dim and flickers.", created_at: daysAgo(2, 9) }),
    mk({ requester_name: "Carla Mendoza", requester_role: "Student", room: "Library", category: "lighting", description: "3 lights near the reading area are busted.", created_at: daysAgo(1, 15) }),
    mk({ requester_name: "Prof. Ben Torres", requester_role: "Instructor", room: "Room 105", category: "cabinet", description: "Cabinet door hinge is broken, hard to open.", status: "in_progress", created_at: daysAgo(6, 11), handled_by_name: "Utility Staff" }),
    mk({ requester_name: "Liza Gomez", requester_role: "Student", room: "ComLab 2", category: "network", description: "No internet on the left row of PCs.", status: "completed", created_at: daysAgo(8, 9), completed_at: daysAgo(7, 16), handled_by_name: "Tech Staff", staff_notes: "Replaced faulty switch port." }),
  ];

  // ---- extra history so the dashboards show realistic trends (deterministic) ----
  let rs = 42;
  const rnd = () => ((rs = (rs * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const people = [["Mark Villanueva","Student"],["Prof. Liza Ramos","Instructor"],["Kyle Tan","Student"],["Ana Lim","Staff"],["Jessa Cruz","Student"],["Engr. Noel Diaz","Instructor"],["Rhea Gomez","Student"],["Paul Uy","Staff"],["Bea Santos","Student"],["Prof. Dan Reyes","Instructor"]];
  const rooms = ["ComLab 1","ComLab 2","Room 201","Room 204","Room 105","AVR","Library","Faculty Room","Canteen","2F Restroom","Registrar","Gymnasium"];
  const cats = [["computer","PC won't turn on"],["peripheral","Keyboard keys not working"],["projector","Projector has no display"],["network","Wi-Fi keeps disconnecting"],["printer","Printer paper jam"],["aircon","Aircon not cooling"],["appliance","Electric fan not spinning"],["electrical","Outlet has no power"],["lighting","Light tube flickering"],["plumbing","Faucet leaking"],["door","Door lock is broken"],["furniture","Armchair backrest broken"],["cabinet","Cabinet door hinge loose"],["whiteboard","Whiteboard surface stained"],["cleaning","Restroom needs cleaning"]];
  for (let i = 0; i < 48; i++) {
    const d = Math.floor(rnd() * 30) + 1;
    const created = new Date(); created.setDate(created.getDate() - d); created.setHours(7 + Math.floor(rnd() * 10), Math.floor(rnd() * 60), 0, 0);
    const [cat, text] = pick(cats); const [who, role] = pick(people);
    const r = rnd();
    let status = d > 6 ? (r < 0.82 ? "completed" : r < 0.9 ? "rejected" : "in_progress") : (r < 0.45 ? "completed" : r < 0.7 ? "in_progress" : "pending");
    const done = status === "completed" ? new Date(created.getTime() + (2 + rnd() * 70) * 36e5) : null;
    if (done && done > new Date()) status = "in_progress";
    requests.push(mk({ requester_name: who, requester_role: role, room: pick(rooms), category: cat, description: text + ".",
      priority: pick(["low","normal","normal","normal","high","urgent"]), status, created_at: created.toISOString(),
      updated_at: (done && status === "completed" ? done : created).toISOString(), completed_at: status === "completed" ? done.toISOString() : null,
      handled_by_name: status === "pending" ? null : "Department Staff" }));
  }
  requests.sort((a, b) => a.created_at.localeCompare(b.created_at)).forEach((r, i) => (r.ticket = `REQ-${r.created_at.slice(2, 4)}${r.created_at.slice(5, 7)}-${String(i + 1).padStart(4, "0")}`));
  seq = requests.length + 1;

  const txns = [
    { item_id: byName("LED Tube 18W").id, type: "used", quantity: 3, note: "Library lights" },
    { item_id: byName("HDMI Cable 3m").id, type: "replaced", quantity: 1, note: "AVR projector cable" },
    { item_id: byName("Monoblock Chair").id, type: "added", quantity: 10, note: "New delivery" },
    ...Array.from({ length: 22 }, (_, k) => {
      const it = items[k % items.length];
      return { item_id: it.id, type: ["used", "replaced", "added", "used"][k % 4], quantity: 1 + (k % 3), note: ["Repair", "Replacement", "Restock", "Repair"][k % 4], day: 2 + ((k * 7) % 27) };
    }),
  ].map((t, n) => ({
    id: uid(),
    request_id: null,
    created_by: null,
    created_at: daysAgo(t.day ?? (3 - n), 14),
    department: items.find((i) => i.id === t.item_id).department,
    ...t,
  }));

  // satisfaction ratings on some completed requests + history logs for every request
  const comments = ["Fast and clean fix, thank you!", "Fixed the same day.", "Works now, but took a while.", "Very helpful staff.", "Good job."];
  const logs = [];
  requests.forEach((r, i) => {
    logs.push({ id: uid(), request_id: r.id, action: "created", from_value: null, to_value: "pending", note: `Submitted by ${r.requester_name}`, actor: r.requester_name, created_at: r.created_at });
    if (r.status !== "pending") {
      const started = new Date(new Date(r.created_at).getTime() + 2 * 36e5).toISOString();
      if (r.status === "rejected") logs.push({ id: uid(), request_id: r.id, action: "status", from_value: "pending", to_value: "rejected", note: null, actor: "Department Staff", created_at: started });
      else logs.push({ id: uid(), request_id: r.id, action: "status", from_value: "pending", to_value: "in_progress", note: null, actor: r.handled_by_name || "Department Staff", created_at: started });
    }
    if (r.status === "completed") {
      logs.push({ id: uid(), request_id: r.id, action: "status", from_value: "in_progress", to_value: "completed", note: r.staff_notes, actor: r.handled_by_name || "Department Staff", created_at: r.completed_at });
      if (i % 3 !== 0) { r.rating = [5, 4, 5, 3, 4][i % 5]; r.rating_comment = comments[i % comments.length]; r.rated_at = r.completed_at; }
    }
  });

  return {
    settings: { school_name: "ACLC College of Mandaue", overdue_hours: 72, require_approval: true,
      announcement: "Heads up: 2F restrooms are under maintenance until Friday. Please use the 1F restrooms.", announcement_on: true },
    logs,
    profiles: [
      { id: uid(), username: "admin", password: "admin123", full_name: "Super Admin", department: "super", status: "active", created_at: daysAgo(60) },
      { id: uid(), username: "technical", password: "staff123", full_name: "Mark Villanueva", department: "technical", status: "active", created_at: daysAgo(50) },
      { id: uid(), username: "maintenance", password: "staff123", full_name: "Jose Ramirez", department: "maintenance", status: "active", created_at: daysAgo(50) },
      { id: uid(), username: "utility", password: "staff123", full_name: "Ana Dela Peña", department: "utility", status: "active", created_at: daysAgo(48) },
      { id: uid(), username: "kevin.tech", password: "staff123", full_name: "Kevin Sarmiento", department: "technical", status: "pending", created_at: daysAgo(1) },
    ],
    items,
    requests,
    txns,
    seq,
  };
}

const load = () => {
  try {
    const db = JSON.parse(localStorage.getItem(KEY));
    if (db && db.profiles) return db;
  } catch {}
  const db = seed();
  save(db);
  return db;
};
const save = (db) => localStorage.setItem(KEY, JSON.stringify(db));
const pub = (p) => p && { id: p.id, username: p.username, full_name: p.full_name, department: p.department, status: p.status || "active", created_at: p.created_at };

const listeners = new Set();
const emit = (payload) => listeners.forEach((l) => l(payload));
window.addEventListener("storage", (e) => {
  if (e.key === KEY) emit({ eventType: "SYNC" });
});

function blobToDataURL(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}

const api = {
  async signIn(username, password) {
    await sleep(250);
    const db = load();
    const u = String(username).trim().toLowerCase();
    const p = db.profiles.find((x) => x.username === u && x.password === password);
    if (!p) throw new Error("Wrong username or password.");
    if ((p.status || "active") === "pending") throw new Error("Your account is waiting for Super Admin approval.");
    if (p.status === "disabled") throw new Error("This account has been disabled. Contact the Super Admin.");
    localStorage.setItem(SESSION, p.id);
    return pub(p);
  },

  async signUp({ fullName, username, password, department }) {
    await sleep(250);
    const db = load();
    const u = String(username).trim().toLowerCase();
    if (!["maintenance", "technical", "utility"].includes(department)) throw new Error("Choose a department.");
    if (db.profiles.some((x) => x.username === u)) throw new Error("That username is already taken.");
    const needs = (db.settings?.require_approval ?? true);
    const p = { id: uid(), username: u, password, full_name: fullName, department, status: needs ? "pending" : "active", created_at: new Date().toISOString() };
    db.profiles.push(p);
    save(db);
    return pub(p);
  },

  async signOut() {
    localStorage.removeItem(SESSION);
  },

  // ---- settings (public read; Super Admin write) ----
  async getSettings() {
    return { school_name: "Campus", overdue_hours: 72, require_approval: true, announcement: "", announcement_on: false, ...(load().settings || {}) };
  },
  async updateSettings(patch) {
    const me = await api.getProfile();
    if (me?.department !== "super") throw new Error("Only the Super Admin can change settings.");
    const db = load();
    db.settings = { ...(db.settings || {}), ...patch };
    save(db);
    return db.settings;
  },
  // ---- staff management (Super Admin) ----
  async listStaff() {
    const me = await api.getProfile();
    if (me?.department !== "super") throw new Error("Only the Super Admin can manage staff.");
    return load().profiles.map(pub).sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  },
  async setStaffStatus(id, status) {
    const me = await api.getProfile();
    if (me?.department !== "super") throw new Error("Only the Super Admin can manage staff.");
    const db = load();
    const p = db.profiles.find((x) => x.id === id);
    if (!p || p.department === "super") throw new Error("This account cannot be changed.");
    p.status = status;
    save(db);
    return pub(p);
  },
  async exportAll() {
    const db = load();
    return { requests: db.requests, items: db.items, transactions: db.txns };
  },

  async getProfile() {
    const id = localStorage.getItem(SESSION);
    if (!id) return null;
    const p = load().profiles.find((x) => x.id === id);
    if (!p || (p.status && p.status !== "active")) return null;
    return pub(p);
  },

  async getItemByCode(c) {
    const db = load();
    const it = db.items.find((i) => i.code.toUpperCase() === String(c).trim().toUpperCase());
    return it ? { id: it.id, code: it.code, name: it.name, category: it.category, department: it.department, room: it.room } : null;
  },

  async submitRequest(p, photoBlob) {
    await sleep(400);
    const db = load();
    const item = p.item_code ? db.items.find((i) => i.code === p.item_code) : null;
    const now = new Date();
    const ticket = `REQ-${now.toISOString().slice(2, 4)}${now.toISOString().slice(5, 7)}-${String(db.seq++).padStart(4, "0")}`;
    const r = {
      id: uid(),
      ticket,
      requester_name: p.requester_name,
      requester_role: p.requester_role || "Student",
      room: p.room,
      category: p.category || "other",
      item_id: item?.id || null,
      item_name: p.item_name || item?.name || null,
      description: p.description,
      photo_url: photoBlob ? await blobToDataURL(photoBlob) : null,
      priority: p.priority || "normal",
      department: item ? item.department : routeCategory(p.category),
      status: "pending",
      staff_notes: null,
      handled_by: null,
      handled_by_name: null,
      transferred_from: null,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      completed_at: null,
    };
    db.requests.push(r);
    (db.logs ||= []).push({ id: uid(), request_id: r.id, action: "created", from_value: null, to_value: "pending", note: `Submitted by ${r.requester_name}`, actor: r.requester_name, created_at: r.created_at });
    save(db);
    emit({ eventType: "INSERT", new: r });
    return { ticket: r.ticket, department: r.department };
  },

  async trackRequest(ticket) {
    await sleep(200);
    const r = load().requests.find((x) => x.ticket.toUpperCase() === String(ticket).trim().toUpperCase());
    if (!r) return null;
    const { ticket: t, status, department, category, room, item_name, created_at, updated_at, completed_at, transferred_from, rating, rating_comment } = r;
    return { ticket: t, status, department, category, room, item_name, created_at, updated_at, completed_at, transferred_from, rating, rating_comment };
  },

  // open requests that look like the same problem (same scanned item, or same room + category)
  async findOpenRequests({ item_code, room, category }) {
    const db = load();
    const item = item_code ? db.items.find((i) => i.code === item_code) : null;
    const norm = (x) => String(x || "").trim().toLowerCase();
    return db.requests
      .filter((r) => (r.status === "pending" || r.status === "in_progress") &&
        ((item && r.item_id === item.id) || (norm(r.room) === norm(room) && r.category === category && category !== "other")))
      .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5)
      .map(({ ticket, status, created_at, item_name, category, room }) => ({ ticket, status, created_at, item_name, category, room }));
  },

  async rateRequest(ticket, rating, comment) {
    const db = load();
    const r = db.requests.find((x) => x.ticket.toUpperCase() === String(ticket).trim().toUpperCase());
    if (!r || r.status !== "completed") throw new Error("Only completed requests can be rated.");
    if (r.rating) throw new Error("This request was already rated.");
    r.rating = Math.max(1, Math.min(5, Number(rating))); r.rating_comment = comment || null; r.rated_at = new Date().toISOString();
    (db.logs ||= []).push({ id: uid(), request_id: r.id, action: "rated", from_value: null, to_value: String(r.rating), note: comment || null, actor: r.requester_name, created_at: r.rated_at });
    save(db);
    emit({ eventType: "UPDATE", new: r });
    return true;
  },

  async listLogs(requestId) {
    return (load().logs || []).filter((l) => l.request_id === requestId).sort((a, b) => a.created_at.localeCompare(b.created_at));
  },

  async listRequests(dept) {
    const me = await api.getProfile();
    if (!me) throw new Error("Please log in.");
    if (dept && me.department !== "super" && me.department !== dept) throw new Error("Not for this department.");
    const scope = dept || (me.department === "super" ? null : me.department);
    return load()
      .requests.filter((r) => !scope || r.department === scope)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async updateRequest(id, patch) {
    const db = load();
    const r = db.requests.find((x) => x.id === id);
    if (!r) throw new Error("Request not found.");
    const old = { ...r };
    Object.assign(r, patch, { updated_at: new Date().toISOString() });
    if (patch.department && patch.department !== old.department) {
      r.transferred_from = old.department;
      r.status = "pending";
    }
    if (r.status === "completed" && old.status !== "completed") r.completed_at = new Date().toISOString();
    if (r.status !== "completed") r.completed_at = null;
    const at = new Date().toISOString(), actor = patch.handled_by_name || "Staff";
    db.logs ||= [];
    if (r.department !== old.department) db.logs.push({ id: uid(), request_id: r.id, action: "transfer", from_value: old.department, to_value: r.department, note: null, actor, created_at: at });
    else if (r.status !== old.status) db.logs.push({ id: uid(), request_id: r.id, action: "status", from_value: old.status, to_value: r.status, note: patch.staff_notes || null, actor, created_at: at });
    save(db);
    emit({ eventType: "UPDATE", new: r });
    return r;
  },

  async listItems(dept) {
    return load()
      .items.filter((i) => !dept || i.department === dept)
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async createItem(item, initialQty = 0) {
    const db = load();
    const it = { id: uid(), code: code(), created_at: new Date().toISOString(), unit: "pcs", category: "other", ...item, quantity: 0 };
    db.items.push(it);
    save(db);
    if (initialQty > 0) {
      await api.addTransaction({ item_id: it.id, type: "added", quantity: initialQty, note: "Initial stock" });
      it.quantity = initialQty;
    }
    return it;
  },

  async updateItem(id, patch) {
    const db = load();
    const it = db.items.find((i) => i.id === id);
    const { quantity, ...rest } = patch;
    Object.assign(it, rest);
    save(db);
    return it;
  },

  async deleteItem(id) {
    const db = load();
    db.items = db.items.filter((i) => i.id !== id);
    db.txns = db.txns.filter((t) => t.item_id !== id);
    save(db);
  },

  async addTransaction(tx) {
    const db = load();
    const it = db.items.find((i) => i.id === tx.item_id);
    if (!it) throw new Error("Item not found.");
    const q = Number(tx.quantity);
    if (!(q > 0)) throw new Error("Quantity must be at least 1.");
    if (tx.type !== "added" && it.quantity < q) throw new Error(`Not enough stock (only ${it.quantity} left).`);
    it.quantity += tx.type === "added" ? q : -q;
    const t = {
      id: uid(),
      item_id: it.id,
      department: it.department,
      type: tx.type,
      quantity: q,
      request_id: tx.request_id || null,
      note: tx.note || null,
      created_at: new Date().toISOString(),
    };
    db.txns.push(t);
    save(db);
    return t;
  },

  async listTransactions(dept, fromISO, toISO) {
    const db = load();
    return db.txns
      .filter((t) => (!dept || t.department === dept) && (!fromISO || t.created_at >= fromISO) && (!toISO || t.created_at < toISO))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((t) => {
        const it = db.items.find((i) => i.id === t.item_id);
        return { ...t, item: it ? { name: it.name, code: it.code, unit: it.unit } : { name: "(deleted item)", code: "", unit: "" } };
      });
  },

  subscribe(_dept, cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
};

export default api;
