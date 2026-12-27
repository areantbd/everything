import { afterEach, expect, it } from 'vitest';
import { kvSet, loadPuter, setPuterForTests, signIn, signOut } from '../src/platform/puter';

// The SDK resolves set() once written; these tests exercise caller ordering.
// https://github.com/HeyPuter/puter/blob/8b64cc50762c01f0b8f6cbb7164640d4f2f5bc86/src/puter-js/src/modules/kv/set.js
afterEach(() => setPuterForTests(null));

function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}

it.each([false, true])('keeps same-key writes ordered when the first write fails: %s', async (fails) => {
  const pending = gate();
  const calls: unknown[] = [];
  let stored: unknown;
  setPuterForTests({ env: 'app', fs: {}, kv: { set: async (_key: string, value: unknown) => {
    calls.push(value);
    if (calls.length === 1) { await pending.promise; if (fails) throw new Error('Offline'); }
    stored = value;
    return true;
  } } } as never);
  const first = kvSet('settings', 'first');
  const second = kvSet('settings', 'second');
  expect(calls).toEqual(['first']);
  pending.release();
  expect(await first).toBe(!fails);
  expect(await second).toBe(true);
  expect(calls).toEqual(['first', 'second']);
  expect(stored).toBe('second');
});

it('snapshots queued values and allows unrelated keys to write independently', async () => {
  const pending = gate();
  const calls: [string, unknown][] = [];
  setPuterForTests({ env: 'app', fs: {}, kv: { set: async (key: string, value: unknown) => {
    calls.push([key, value]);
    if (calls.length === 1) await pending.promise;
    return true;
  } } } as never);
  const first = kvSet('settings', { units: 'IPS' });
  const value = { units: 'MKS' };
  const second = kvSet('settings', value);
  value.units = 'CGS';
  expect(await kvSet('other', 7)).toBe(true);
  expect(calls).toEqual([['settings', { units: 'IPS' }], ['other', 7]]);
  pending.release();
  await Promise.all([first, second]);
  expect(calls[2]).toEqual(['settings', { units: 'MKS' }]);
});

it.each(['sign out', 'sign in'])('does not send queued old preferences after %s changes the session', async (action) => {
  const pending = gate();
  let user = 'A', signedIn = true;
  const calls: [string, unknown][] = [];
  setPuterForTests({ env: 'web', fs: {}, auth: {
    isSignedIn: () => signedIn,
    signIn: async () => { signedIn = true; user = 'B'; },
    signOut: async () => { signedIn = false; },
  }, kv: { set: async (_key: string, value: unknown) => {
    calls.push([user, value]);
    if (calls.length === 1) await pending.promise;
    return true;
  } } } as never);
  const first = kvSet('settings', 'first');
  const stale = kvSet('settings', 'stale');
  if (action === 'sign out') await signOut();
  await signIn();
  const latest = kvSet('settings', 'new');
  pending.release();
  expect(await Promise.all([first, stale, latest])).toEqual([true, false, true]);
  expect(calls).toEqual([['A', 'first'], ['B', 'new']]);
});

it('does not retain signed-out writes for a later sign-in', async () => {
  let signedIn = false;
  const calls: unknown[] = [];
  setPuterForTests({ env: 'web', fs: {}, auth: {
    isSignedIn: () => signedIn, signIn: async () => { signedIn = true; },
  }, kv: { set: async (_key: string, value: unknown) => { calls.push(value); return true; } } } as never);
  expect(await kvSet('settings', 'offline')).toBe(false);
  await signIn();
  expect(await kvSet('settings', 'online')).toBe(true);
  expect(calls).toEqual(['online']);
});

it('does not load or wait for the SDK where Puter is not in use', async () => {
  const g = globalThis as { window?: unknown };
  const previous = g.window;
  g.window = {};
  try {
    const started = Date.now();
    expect(await loadPuter(60_000)).toBeNull();
    // Not the full wait: the deadline is a minute away.
    expect(Date.now() - started).toBeLessThan(30_000);
  } finally {
    g.window = previous;
  }
});

it('explains the errors the SDK rejects with when Puter cannot be reached', async () => {
  const { storageError } = await import('../src/platform/puter');
  const reach = 'Puter could not be reached. Check your connection and try again.';
  // A request that got no answer: the SDK rejects with its XMLHttpRequest.
  expect(storageError({ readyState: 4, status: 0, responseText: '' })).toBe(reach);
  expect(storageError(new TypeError('Failed to fetch'))).toBe(reach);
  expect(storageError({ message: 'Request timed out.', code: 'request_timeout' })).toMatch(/took too long/);
  expect(storageError({ status: 401, message: 'Unauthorized' })).toMatch(/session has ended/);
  // Error bodies keep their own messages.
  expect(storageError({ code: 'item_with_same_name_exists', message: 'An entry named `a` already exists' })).toBe('An entry named `a` already exists');
});

it('wants the SDK at the start only where Puter is in use', async () => {
  const { puterWanted } = await import('../src/platform/puter');
  const g = globalThis as Record<string, unknown>;
  const kept = [Object.getOwnPropertyDescriptor(g, 'location'), Object.getOwnPropertyDescriptor(g, 'localStorage')];
  const store = new Map<string, string>();
  const at = (search: string) => Object.defineProperty(g, 'location', { value: { search }, configurable: true });
  Object.defineProperty(g, 'localStorage', { value: { getItem: (k: string) => store.get(k) ?? null }, configurable: true });
  try {
    at('');
    expect(puterWanted()).toBe(false);
    at('?puter.app_instance_id=1');
    expect(puterWanted()).toBe(true);
    at('');
    store.set('parametric:uses-puter', '1');
    expect(puterWanted()).toBe(true);
    store.clear();
    store.set('puter.auth.token', 'x');
    expect(puterWanted()).toBe(true);
  } finally {
    for (const [i, k] of ['location', 'localStorage'].entries()) {
      if (kept[i]) Object.defineProperty(g, k, kept[i]!);
      else delete g[k];
    }
  }
});

it('leaves index.html without a script from Puter', async () => {
  const { readFileSync } = await import('node:fs');
  expect(new TextDecoder().decode(readFileSync(new URL('../index.html', import.meta.url)))).not.toMatch(/js\.puter\.com/);
});
