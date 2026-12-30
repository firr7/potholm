// Everything about connecting that you may want to change is in this file.

/** Unique per game, so parties never see rooms of other Trystero apps. */
export const APP_ID = 'potholm-a-small-life-on-bad-roads';

/**
 * TURN servers, used when two players cannot reach each other directly (strict NATs, some mobile or office networks).
 * Empty by default. Example:
 *   { urls: 'turn:turn.example.com:3478', username: 'user', credential: 'secret' }
 * Anything here is public, because the game is a static site. Use short-lived or limited credentials.
 */
export const TURN_SERVERS = [];

/** Nostr relays used only to find each other. Empty = Trystero's own list. `?relay=wss://...` overrides it for one session. */
export const RELAY_URLS = [];
