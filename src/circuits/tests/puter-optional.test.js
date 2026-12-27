import { afterEach, describe, expect, it } from 'vitest';
import { loadPuter, puterWanted, rememberPuter, setPuterForTests } from '../src/app/puter.js';

const sdkScripts = () => document.querySelectorAll('script[src*="puter.com"]').length;

afterEach(() => {
  localStorage.clear();
  setPuterForTests(null);
  history.replaceState(null, '', location.pathname);
});

describe('the Puter SDK is loaded only where Puter is in use', () => {
  it('requests nothing on a first visit', async () => {
    expect(puterWanted()).toBe(false);
    expect(await loadPuter(10)).toBe(null);
    expect(sdkScripts()).toBe(0);
  });

  it('is wanted after signing in, until signing out', () => {
    rememberPuter(true);
    expect(puterWanted()).toBe(true);
    rememberPuter(false);
    expect(puterWanted()).toBe(false);
  });

  it('is wanted in a window the Puter desktop opened', () => {
    history.replaceState(null, '', '?puter.app_instance_id=1');
    expect(puterWanted()).toBe(true);
  });
});
