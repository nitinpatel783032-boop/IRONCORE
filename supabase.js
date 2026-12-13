/**
 * Supabase client (lazy-loaded).
 *
 * The SDK is only downloaded when SUPABASE_URL + SUPABASE_ANON_KEY are set in
 * config.js, so the site still works (with honest "not configured" states)
 * before the backend exists. Only the PUBLIC anon key is ever used here —
 * all protection comes from Row Level Security in database/schema.sql.
 */
import { CONFIG } from "./config.js";

export const isConfigured = () => Boolean(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);

let clientPromise = null;

/** Returns a shared Supabase client, or null when not configured. */
export function getClient() {
  if (!isConfigured()) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm").then(
      ({ createClient }) => createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true },
      })
    );
  }
  return clientPromise;
}

/** Public URL helper for files stored in the "media" bucket. */
export async function publicUrl(path) {
  const sb = await getClient();
  return sb ? sb.storage.from("media").getPublicUrl(path).data.publicUrl : "";
}

/**
 * Safe public read: returns rows, or null if Supabase is not configured /
 * the request failed (callers then keep their static fallback content).
 */
export async function fetchRows(table, build) {
  const sb = await getClient();
  if (!sb) return null;
  try {
    const q = build(sb.from(table).select("*"));
    const { data, error } = await q;
    if (error) throw error;
    return data;
  } catch (err) {
    console.warn(`[IRONCORE] Could not load "${table}" from Supabase:`, err.message || err);
    return null;
  }
}
