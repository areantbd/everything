import { $t } from '../i18n';
// Every Puter SDK call goes through this module so the app works the same
// with or without Puter (signed out, offline, or in tests).

export interface PuterFSItem {
  id?: string;
  uid?: string;
  name: string;
  path: string;
  is_dir?: boolean;
  isDir?: boolean;
  size?: number | null;
  modified?: number;
  read?: () => Promise<Blob>;
}

export interface PuterSDK {
  env?: string;
  appID?: string;
  /** Closes the app's window (inside the Puter desktop). */
  exit?(): void;
  auth: {
    isSignedIn(): boolean;
    signIn(opts?: Record<string, unknown>): Promise<unknown>;
    signOut(): Promise<void> | void;
    getUser(): Promise<{ username: string; uuid: string }>;
    getProfilePicture?(): Promise<string | null>;
  };
  fs: {
    write(path: string, data: Blob | string, opts?: Record<string, unknown>): Promise<PuterFSItem>;
    read(path: string): Promise<Blob>;
    readdir(path: string, opts?: Record<string, unknown>): Promise<PuterFSItem[]>;
    delete(path: string, opts?: Record<string, unknown>): Promise<void>;
    rename(path: string, name: string): Promise<PuterFSItem>;
    move?(source: string, destination: string, opts?: Record<string, unknown>): Promise<PuterFSItem>;
    stat(path: string): Promise<PuterFSItem>;
    mkdir(path: string, opts?: Record<string, unknown>): Promise<PuterFSItem>;
  };
  kv: {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown): Promise<boolean>;
    del(key: string): Promise<boolean>;
  };
  ui?: {
    showOpenFilePicker?(opts?: Record<string, unknown>): Promise<PuterFSItem | PuterFSItem[]> & { undefinedOnCancel?: Promise<PuterFSItem | PuterFSItem[] | undefined> };
    showSaveFilePicker?(data?: Blob | string, name?: string): Promise<PuterFSItem> & { undefinedOnCancel?: Promise<PuterFSItem | undefined> };
    onLaunchedWithItems?(fn: (items: PuterFSItem[]) => void): void;
    wasLaunchedWithItems?(): boolean;
    setWindowTitle?(title: string): void;
    onWindowClose?(fn: () => void): void;
  };
}

declare global {
  interface Window {
    puter?: PuterSDK;
  }
}

let sdk: PuterSDK | null = null;
let accountGeneration = 0;
const kvWrites = new Map<string, Promise<boolean>>();

function invalidateQueuedKVWrites() {
  accountGeneration++;
}

const SDK_URL = 'https://js.puter.com/v2/';
const USED_KEY = 'parametric:uses-puter';

/**
 * Whether to load the SDK at the start: only where Puter is already in use,
 * that is in a window or tab the Puter desktop opened, or in a browser that
 * signed in before. Anywhere else nothing is requested from Puter until the
 * person signs in.
 */
export function puterWanted(): boolean {
  try {
    if ([...new URLSearchParams(location.search).keys()].some((k) => k.startsWith('puter.'))) return true;
    return localStorage.getItem(USED_KEY) === '1' || !!localStorage.getItem('puter.auth.token');
  } catch {
    return false;
  }
}

/** Remembers in this browser whether the person uses Puter here. */
function rememberPuter(used: boolean) {
  try {
    if (used) localStorage.setItem(USED_KEY, '1');
    else localStorage.removeItem(USED_KEY);
  } catch {
    /* the SDK then loads again at the next sign-in */
  }
}

/** Loads the SDK script; resolves to false when it fails or takes longer than `timeoutMs`. */
function loadScript(timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    // A deployment may still have the tag in its index.html.
    let el = document.querySelector<HTMLScriptElement>(`script[src^="${SDK_URL}"]`);
    if (!el) {
      el = document.createElement('script');
      el.src = SDK_URL;
      el.async = true;
    }
    const script = el;
    const timer = setTimeout(() => resolve(false), timeoutMs);
    const done = (ok: boolean) => () => {
      clearTimeout(timer);
      // A failed load leaves nothing behind, so the next request tries again.
      if (!ok) script.remove();
      resolve(ok);
    };
    script.addEventListener('load', done(true), { once: true });
    script.addEventListener('error', done(false), { once: true });
    if (!script.isConnected) document.head.append(script);
  });
}

/** Loads the SDK where it is wanted (at the start, or `asked` for by signing in) and returns it or null. */
export async function loadPuter(timeoutMs = 5000, asked = false): Promise<PuterSDK | null> {
  if (sdk) return sdk;
  if (typeof window === 'undefined') return null;
  if (!window.puter && (asked || puterWanted()) && typeof document !== 'undefined' && navigator.onLine !== false) await loadScript(timeoutMs);
  sdk = window.puter ?? null;
  return sdk;
}

export const puter = () => sdk;
export function setPuterForTests(p: PuterSDK | null) {
  invalidateQueuedKVWrites();
  kvWrites.clear();
  sdk = p;
}

/** 'app' inside the Puter desktop, 'web' on a normal website, 'none' without the SDK. */
export function env(): string {
  return sdk?.env || 'none';
}

let windowTitle = '';
/**
 * Inside the Puter desktop the window and its taskbar entry show the app's
 * own title, not the page's: they name the part (and its unsaved changes) too.
 */
export function setWindowTitle(title: string) {
  if (env() !== 'app' || title === windowTitle || typeof sdk?.ui?.setWindowTitle !== 'function') return;
  windowTitle = title;
  try {
    sdk.ui.setWindowTitle(title);
  } catch {
    /* the desktop keeps its title */
  }
}

/** Inside the Puter desktop the session belongs to the desktop: no sign-out. */
export const canSignOut = () => env() !== 'app' && isSignedIn();

export function isSignedIn(): boolean {
  try {
    return !!sdk?.auth?.isSignedIn?.();
  } catch {
    return false;
  }
}

/** Cloud storage is usable without triggering a sign-in prompt. */
export const cloudAvailable = () => !!sdk?.fs && (env() === 'app' || isSignedIn());

let pictureCache: { value: string | null; at: number } | null = null;

export async function getUser(): Promise<{ username: string } | null> {
  if (!sdk || !cloudAvailable()) return null;
  try {
    return await sdk.auth.getUser();
  } catch {
    return null;
  }
}

/** Profile picture as a data URL, or null. Cached briefly in memory only. */
export async function getProfilePicture(): Promise<string | null> {
  if (!sdk?.auth?.getProfilePicture || !cloudAvailable()) return null;
  if (pictureCache && Date.now() - pictureCache.at < (pictureCache.value ? 300_000 : 60_000)) return pictureCache.value;
  let value: string | null = null;
  try {
    const pic = await sdk.auth.getProfilePicture();
    value = typeof pic === 'string' && pic.startsWith('data:image/') && pic.length < 2_000_000 ? pic : null;
  } catch {
    value = null;
  }
  pictureCache = { value, at: Date.now() };
  return value;
}

export async function signIn(): Promise<boolean> {
  // Asked for by the person: nothing was requested from Puter before.
  if (!sdk) await loadPuter(20_000, true);
  if (!sdk) throw new Error($t('Puter is not available right now. Check your connection and try again.'));
  invalidateQueuedKVWrites();
  pictureCache = null;
  try {
    await sdk.auth.signIn();
  } catch (e) {
    const code = (e as { error?: string })?.error;
    if (code === 'auth_window_closed') return false;
    if (code === 'popup_blocked') throw new Error($t('The sign-in window was blocked. Allow pop-ups for this site and try again.'));
    throw e;
  }
  const ok = isSignedIn();
  if (ok) rememberPuter(true);
  return ok;
}

/** The account changed without signIn or signOut (puter.js's <puter-user-menu>): drops what belonged to the previous one. */
export function accountChanged() {
  invalidateQueuedKVWrites();
  pictureCache = null;
}

export async function signOut(): Promise<void> {
  if (!sdk) return;
  invalidateQueuedKVWrites();
  pictureCache = null;
  await sdk.auth.signOut();
  rememberPuter(false);
}

/** True when an error from puter.fs means the path does not exist. */
export function isMissing(err: unknown): boolean {
  const e = err as { code?: string; error?: { code?: string }; message?: string; status?: number; name?: string };
  const code = e?.code || e?.error?.code || e?.message || '';
  // NotFoundError: a file missing from browser storage (OPFS).
  return /subject_does_not_exist|not_found|does not exist|404/i.test(String(code)) || e?.status === 404 || e?.name === 'NotFoundError';
}

/** True when Puter refused a change for lack of permission (a share made view only, say). */
export function isPermissionError(err: unknown): boolean {
  const e = err as { code?: string; status?: number } | null;
  return e?.status === 403 || /^(forbidden|access_denied|permission_denied|not_authorized)$/.test(String(e?.code ?? ''));
}

/**
 * True when Puter could not be reached: a fetch() failure (Chrome, Firefox and
 * Safari wording), a request the SDK rejects with its XMLHttpRequest because it
 * got no answer, or one that timed out.
 */
export function isNetworkError(err: unknown): boolean {
  const e = err as { code?: string; message?: string; status?: number; readyState?: unknown } | null;
  if (!e) return false;
  if (typeof e.readyState === 'number' && e.status === 0) return true;
  if (e.code === 'request_timeout') return true;
  return err instanceof TypeError && /failed to fetch|networkerror|load failed/i.test(e.message ?? '');
}

/** Human readable error text for storage failures. */
export function storageError(err: unknown): string {
  const e = err as { code?: string; message?: string; status?: number; name?: string };
  if (e?.code === 'storage_limit_reached' || e?.status === 413) return $t('Your Puter storage is full. Free up space or upgrade your plan, then save again.');
  if (e?.status === 429 || e?.code === 'too_many_requests') return $t('Too many requests right now. Wait a moment and try again.');
  if (isPermissionError(err)) return $t('You do not have permission to change this file (it may be shared with you as view only). Save your own copy with Save As.');
  if (e?.code === 'request_timeout') return $t('Puter took too long to answer. Check your connection and try again.');
  if (isNetworkError(err)) return $t('Puter could not be reached. Check your connection and try again.');
  if (e?.status === 401) return $t('Your Puter session has ended. Sign in again, then try again.');
  if (e?.name === 'QuotaExceededError') return $t('This browser has run out of storage space for parts. Delete parts you no longer need, download this one, or sign in to save it to your Puter cloud.');
  return e?.message || $t('Something went wrong while talking to Puter.');
}

/** Puter timestamps are Unix seconds; normalise to milliseconds. */
export const toMs = (t?: number) => (!t ? 0 : t < 1e12 ? t * 1000 : t);

// Settings live in one small KV entry read on load and written on change:
// never one key per setting, to keep reads and writes minimal.
export const KV_SETTINGS_KEY = 'parametric:settings:v1';

export async function kvGet<T>(key: string): Promise<T | undefined> {
  if (!sdk?.kv || !cloudAvailable()) return undefined;
  try {
    const v = await sdk.kv.get(key);
    return (v ?? undefined) as T | undefined;
  } catch {
    return undefined;
  }
}

export async function kvSet(key: string, value: unknown): Promise<boolean> {
  if (!sdk?.kv || !cloudAvailable()) return false;
  const target = sdk, generation = accountGeneration;
  let snapshot: unknown;
  try {
    snapshot = structuredClone(value);
  } catch {
    return false;
  }
  const write = async () => {
    // A queued preference belongs to the session that requested it.
    if (target !== sdk || generation !== accountGeneration || !cloudAvailable()) return false;
    try {
      await target.kv.set(key, snapshot);
      return true;
    } catch {
      return false;
    }
  };
  // Different keys are independent; writes to one key must reach storage in
  // request order, even when an earlier call is slow or fails.
  const previous = kvWrites.get(key);
  const result = previous ? previous.then(write) : write();
  kvWrites.set(key, result);
  void result.then(() => { if (kvWrites.get(key) === result) kvWrites.delete(key); });
  return result;
}
