// Chooses the data backend: Supabase when configured, otherwise a local demo store.
import { CONFIG } from "./config.js";

export const isDemo =
  !CONFIG.SUPABASE_URL ||
  CONFIG.SUPABASE_URL.includes("YOUR_") ||
  !CONFIG.SUPABASE_ANON_KEY ||
  CONFIG.SUPABASE_ANON_KEY.includes("YOUR_");

const mod = isDemo ? await import("./backend-demo.js") : await import("./backend-supabase.js");

/**
 * api surface (both backends implement the same functions):
 *  signIn(username, password)            -> profile {id, username, full_name, department}
 *  signUp({fullName, username, password, department}) -> profile
 *  signOut()
 *  getProfile()                           -> profile | null
 *  getItemByCode(code)                    -> item | null           (public)
 *  submitRequest(payload, photoBlob)      -> {ticket, department}  (public)
 *  trackRequest(ticket)                   -> request | null        (public)
 *  listRequests(dept|null)                -> request[] newest first
 *  updateRequest(id, patch)               -> request
 *  listItems(dept|null)                   -> item[]
 *  createItem(item, initialQty)           -> item
 *  updateItem(id, patch)                  -> item
 *  deleteItem(id)
 *  addTransaction({item_id,type,quantity,request_id,note}) -> tx
 *  listTransactions(dept|null, fromISO, toISO) -> tx[] (with item {name,code,unit})
 *  subscribe(dept|null, callback)         -> unsubscribe()
 */
export const api = mod.default;
