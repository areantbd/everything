// Every Puter SDK call goes through this module so the rest of the app works
// the same with or without Puter (signed out, offline, or in tests).

let sdk = null;

const SDK_URL = 'https://js.puter.com/v2/';
const USED_KEY = 'circuits:uses-puter';

/**
 * Whether to load the SDK at the start: only where Puter is already in use,
 * that is in a window or tab the Puter desktop opened, or in a browser that
 * signed in before. Anywhere else nothing is requested from Puter until the
 * person signs in.
 */
export function puterWanted() {
  try {
    if ([...new URLSearchParams(location.search).keys()].some((k) => k.startsWith('puter.'))) return true;
    return localStorage.getItem(USED_KEY) === '1' || !!localStorage.getItem('puter.auth.token');
  } catch { return false; }
}

/** Remembers in this browser whether the person uses Puter here. */
export function rememberPuter(used) {
  try {
    if (used) localStorage.setItem(USED_KEY, '1');
    else localStorage.removeItem(USED_KEY);
  } catch { /* the SDK then loads again at the next sign-in */ }
}

let script = null;

function addScript() {
  if (script?.isConnected) return script;
  // A deployment may still have the tag in its index.html.
  let el = document.querySelector(`script[src^="${SDK_URL}"]`);
  if (!el) {
    el = document.createElement('script');
    el.src = SDK_URL;
    el.async = true;
  }
  // A failed load leaves nothing behind, so the next request tries again.
  el.addEventListener('error', () => { el.remove(); if (script === el) script = null; }, { once: true });
  script = el;
  if (!el.isConnected) document.head.append(el);
  return el;
}

/** Resolves true once the script has run, false when it fails or takes longer than `timeoutMs`. */
function scriptLoaded(el, timeoutMs) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    const done = (ok) => () => { clearTimeout(timer); resolve(ok); };
    el.addEventListener('load', done(true), { once: true });
    el.addEventListener('error', done(false), { once: true });
  });
}

/**
 * The SDK at the start: loaded and waited for briefly where Puter is in use
 * (see puterWanted), or null.
 */
export async function loadPuter(timeoutMs = 5000) {
  if (sdk || typeof window === 'undefined') return sdk;
  if (!window.puter && puterWanted() && navigator.onLine !== false) await scriptLoaded(addScript(), timeoutMs);
  sdk = window.puter || null;
  return sdk;
}

/** Loads the SDK because the person asked to sign in. Returns it, or null when Puter cannot be reached. */
export async function connectPuter(timeoutMs = 20000) {
  if (sdk) return sdk;
  if (!window.puter && navigator.onLine !== false) await scriptLoaded(addScript(), timeoutMs);
  sdk = window.puter || null;
  return sdk;
}

/**
 * After loadPuter() gave up waiting: calls `fn` if the SDK script still
 * arrives (a slow connection), so the session is not left without an account
 * and cloud storage.
 */
export function onPuterArrived(fn) {
  if (sdk || !script) return;
  script.addEventListener('load', () => {
    if (sdk || !window.puter) return;
    sdk = window.puter;
    fn(sdk);
  }, { once: true });
}

export const puter = () => sdk;
export function setPuterForTests(p) { sdk = p; }

/** 'app' inside the Puter desktop, 'web' on a normal website, or 'none'. */
export function env() {
  return sdk?.env || 'none';
}

export function isSignedIn() {
  try { return !!sdk?.auth?.isSignedIn?.(); } catch { return false; }
}

/** Cloud storage is available when running as a Puter app or signed in. */
export const cloudAvailable = () => !!sdk?.fs && (env() === 'app' || isSignedIn());

const pictureCache = new Map();

export async function getUser() {
  if (!sdk) return null;
  try { return await sdk.auth.getUser(); } catch { return null; }
}

/** Profile picture as a data URL, or null. Cached briefly in memory only. */
export async function getProfilePicture() {
  if (!sdk?.auth?.getProfilePicture) return null;
  const hit = pictureCache.get('me');
  if (hit && Date.now() - hit.at < (hit.value ? 300_000 : 60_000)) return hit.value;
  let value = null;
  try {
    const pic = await sdk.auth.getProfilePicture();
    value = typeof pic === 'string' && pic.startsWith('data:image/') ? pic : null;
  } catch { value = null; }
  pictureCache.set('me', { value, at: Date.now() });
  return value;
}

export async function signIn() {
  if (!sdk) throw new Error('Puter is not available');
  const res = await sdk.auth.signIn();
  pictureCache.clear();
  return res;
}

/** The account changed without signIn or signOut here (puter.js's <puter-user-menu>): drops the previous one's picture. */
export function accountChanged() {
  pictureCache.clear();
}

export async function signOut() {
  if (!sdk) return;
  pictureCache.clear();
  await sdk.auth.signOut();
}

/** True when an error from puter.fs means the path does not exist. */
export function isMissing(err) {
  const code = err?.code || err?.error?.code || err?.message || '';
  // NotFoundError: the browser's own file storage (OPFS) has no such file.
  if (err?.name === 'NotFoundError') return true;
  return /subject_does_not_exist|not_found|does not exist|404/i.test(String(code)) || err?.status === 404;
}

/** Puter timestamps are Unix seconds; normalise to milliseconds. */
export const toMs = (t) => (!t ? 0 : t < 1e12 ? t * 1000 : t);

// Settings live in one small KV entry (a single item read on load and written
// on change), never in a per-setting key, to keep reads and writes minimal.
export const KV_SETTINGS_KEY = 'circuits:settings:v1';

export async function kvGet(key) {
  if (!sdk?.kv || !cloudAvailable()) return undefined;
  try { return await sdk.kv.get(key); } catch { return undefined; }
}

export async function kvSet(key, value) {
  if (!sdk?.kv || !cloudAvailable()) return false;
  try { await sdk.kv.set(key, value); return true; } catch { return false; }
}
