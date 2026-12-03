// Departments, categories and routing — keep in sync with supabase/schema.sql
export const DEPARTMENTS = {
  technical: {
    key: "technical",
    name: "Technical",
    full: "Technical Department",
    icon: "cpu",
    blurb: "Computer hardware, peripherals, AV & network",
  },
  maintenance: {
    key: "maintenance",
    name: "Maintenance",
    full: "Maintenance Department",
    icon: "wrench",
    blurb: "Aircon, appliances, electrical & building fixtures",
  },
  utility: {
    key: "utility",
    name: "Utility",
    full: "Utility Department",
    icon: "droplet",
    blurb: "Furniture, cleaning & general upkeep",
  },
};
export const DEPT_KEYS = ["technical", "maintenance", "utility"];

// Routing follows the proposal: Hardware/IT -> Technical; Appliances/Building -> Maintenance; Furniture/Upkeep -> Utility
export const CATEGORIES = [
  { key: "computer", label: "Computer / CPU", dept: "technical", icon: "monitor" },
  { key: "peripheral", label: "Monitor / Keyboard / Mouse", dept: "technical", icon: "cpu" },
  { key: "projector", label: "Projector / AV", dept: "technical", icon: "projector" },
  { key: "network", label: "Network / Wi-Fi", dept: "technical", icon: "wifi" },
  { key: "printer", label: "Printer", dept: "technical", icon: "printer" },
  { key: "aircon", label: "Aircon", dept: "maintenance", icon: "fan" },
  { key: "appliance", label: "TV / Fan / Appliance", dept: "maintenance", icon: "zap" },
  { key: "electrical", label: "Outlet / Wiring", dept: "maintenance", icon: "zap" },
  { key: "lighting", label: "Lights", dept: "maintenance", icon: "bulb" },
  { key: "plumbing", label: "Plumbing / Leak", dept: "maintenance", icon: "droplet" },
  { key: "door", label: "Door / Window / Lock", dept: "maintenance", icon: "door" },
  { key: "wall", label: "Wall / Ceiling / Floor", dept: "maintenance", icon: "brick" },
  { key: "furniture", label: "Chair / Desk / Table", dept: "utility", icon: "armchair" },
  { key: "cabinet", label: "Cabinet / Shelf / Podium", dept: "utility", icon: "box" },
  { key: "whiteboard", label: "Whiteboard / Board", dept: "utility", icon: "board" },
  { key: "cleaning", label: "Cleaning / Restroom", dept: "utility", icon: "trash" },
  { key: "other", label: "Other", dept: "utility", icon: "dots" },
];

export const categoryLabel = (k) => CATEGORIES.find((c) => c.key === k)?.label || "Other";
export const routeCategory = (k) => CATEGORIES.find((c) => c.key === k)?.dept || "utility";

export const STATUS = {
  pending: { label: "Pending", cls: "st-pending" },
  in_progress: { label: "In progress", cls: "st-progress" },
  completed: { label: "Completed", cls: "st-done" },
  rejected: { label: "Rejected", cls: "st-rejected" },
};

export const PRIORITY = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export const TX_TYPES = {
  added: { label: "Added", sign: "+" },
  used: { label: "Used", sign: "−" },
  replaced: { label: "Replaced", sign: "−" },
};
