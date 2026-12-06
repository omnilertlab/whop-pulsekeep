// Shared public links for PulseKeep (client + server safe — no secrets).
// Single place for the outbound links the viral loop depends on.

/**
 * Whop App Store listing URL for the "Verified by PulseKeep" badge.
 * TODO (Phase 6): swap to the real listing URL once the app is published
 * (expected shape: https://whop.com/apps/pulsekeep). Until then the badge
 * links to the live production app — never a guessed or dead URL.
 */
export const APP_STORE_URL = "https://pulsekeep.yazduniaca.workers.dev";

/** Support contact — the only support email used anywhere in the app. */
export const SUPPORT_EMAIL = "hi@omnilert.tech";
