/**
 * IRONCORE — central configuration.
 * This is the ONLY file you need to edit to change contact details and
 * connect Supabase. Never put a Supabase *service-role* key here: only the
 * public "anon" key is safe in frontend code (security comes from RLS).
 */

export const CONFIG = {
  // ⚠️ PLACEHOLDER demo number (country code + number, digits only, no "+").
  // Replace with the real gym WhatsApp number before going live.
  WHATSAPP_NUMBER: "910000000000",

  BRAND: "IRONCORE",
  TAGLINE: "BUILT DIFFERENT. LIVE STRONG.",

  // ⚠️ Demo business details (shown in footer/contact). Replace for a real client.
  BUSINESS: {
    email: "hello@ironcore.example",
    phone: "+91 00000 00000",
    address: "Demo Address, Your City, India",
    // Opening hours shown on site; admin "Settings" can override from the database.
    hours: [
      ["Monday – Friday", "5:00 AM – 11:00 PM"],
      ["Saturday", "6:00 AM – 10:00 PM"],
      ["Sunday", "7:00 AM – 8:00 PM"],
    ],
  },

  // Supabase (Settings → API in your Supabase dashboard).
  // Leave empty until you have created your project; the site then shows
  // honest "not configured" messages instead of pretending to save data.
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
};

/** Pre-filled WhatsApp message templates. */
export const WA_MESSAGES = {
  membership: "Hi IRONCORE! I'd like to know more about your membership plans.",
  trial: "Hi IRONCORE! I'd like to book a free trial session.",
  training: "Hi IRONCORE! I'm interested in personal training. Could you share details?",
  general: "Hi IRONCORE! I have a question.",
};

/** Build a wa.me link for a message key (or a custom string). */
export function waLink(keyOrText = "general") {
  const text = WA_MESSAGES[keyOrText] ?? keyOrText;
  return `https://wa.me/${CONFIG.WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}
