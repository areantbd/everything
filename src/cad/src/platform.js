/**
 * Everything that touches Puter directly for identity: environment, sign-in
 * state, user and profile picture. The app works without signing in; cloud
 * files and settings sync need an account.
 */
const PIC_KEY = 'cad.profilePicture';

export function puterAvailable() {
  return typeof globalThis.puter !== 'undefined';
}

const SDK_URL = 'https://js.puter.com/v2/';
const USED_KEY = 'cad.usesPuter';
const LOAD_TIMEOUT = 20000;

/**
 * Whether to load the Puter SDK at the start: only where Puter is already in
 * use, that is in a window or tab the Puter desktop opened, or in a browser
 * that signed in before. Anywhere else nothing is requested from Puter until
 * the person signs in.
 */
export function puterWanted() {
  try {
    if ([...new URLSearchParams(location.search).keys()].some((k) => k.startsWith('puter.'))) return true;
    return localStorage.getItem(USED_KEY) === '1' || !!localStorage.getItem('puter.auth.token');
  } catch {
    return false;
  }
}

/** Remembers in this browser whether the person uses Puter here. */
export function rememberPuter(used) {
  try {
    if (used) localStorage.setItem(USED_KEY, '1');
    else localStorage.removeItem(USED_KEY);
  } catch {
    /* the SDK then loads again at the next sign-in */
  }
}

let loading = null;

/** Loads the Puter SDK. Resolves true once it is there, false when it cannot be loaded now. */
export function loadPuter() {
  if (puterAvailable()) return Promise.resolve(true);
  if (navigator.onLine === false) return Promise.resolve(false);
  loading ??= new Promise((resolve) => {
    const script = document.createElement('script');
    const done = () => {
      clearTimeout(timer);
      loading = null;
      if (!puterAvailable()) script.remove();
      resolve(puterAvailable());
    };
    const timer = setTimeout(done, LOAD_TIMEOUT);
    script.src = SDK_URL;
    script.async = true;
    script.addEventListener('load', done, { once: true });
    script.addEventListener('error', done, { once: true });
    document.head.append(script);
  });
  return loading;
}

let ready = null;

/**
 * Resolves true once the Puter SDK has loaded, or false at once where Puter is
 * not in use (see puterWanted). Loading never blocks drawing, and a failed
 * load (offline) is retried when the browser is back online.
 */
export function whenPuter() {
  if (puterAvailable()) return Promise.resolve(true);
  if (!puterWanted()) return Promise.resolve(false);
  ready ??= (async () => {
    while (!(await loadPuter())) {
      await new Promise((resolve) => {
        if (navigator.onLine === false) window.addEventListener('online', resolve, { once: true });
        else setTimeout(resolve, 30000);
      });
    }
    return true;
  })();
  return ready;
}

export function puterEnv() {
  try {
    return globalThis.puter?.env || 'web';
  } catch {
    return 'web';
  }
}

/** Inside the Puter desktop the user is always signed in and cannot sign out. */
export function canSignOut() {
  return puterEnv() !== 'app';
}

export async function isSignedIn() {
  if (!puterAvailable()) return false;
  try {
    return (await Promise.resolve(puter.auth.isSignedIn())) === true;
  } catch {
    return false;
  }
}

/** Must be called from a user gesture (opens a popup). */
export async function signIn() {
  await puter.auth.signIn();
}

export function signOut() {
  try {
    puter.auth.signOut();
  } catch {
    /* ignore */
  }
}

export async function getUser() {
  try {
    return await puter.auth.getUser();
  } catch {
    return null;
  }
}

/** Profile picture as a data URL, cached per user so it shows instantly next time. */
export function cachedProfilePicture(username) {
  try {
    const raw = JSON.parse(localStorage.getItem(PIC_KEY) || 'null');
    return raw && raw.user === username ? raw.url : null;
  } catch {
    return null;
  }
}

export async function fetchProfilePicture(username) {
  try {
    const url = await puter.auth.getProfilePicture?.();
    if (typeof url === 'string' && url.startsWith('data:image/') && url.length < 2_000_000) {
      try {
        localStorage.setItem(PIC_KEY, JSON.stringify({ user: username, url }));
      } catch {
        /* ignore quota */
      }
      return url;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function clearProfilePicture() {
  try {
    localStorage.removeItem(PIC_KEY);
  } catch {
    /* ignore */
  }
}
