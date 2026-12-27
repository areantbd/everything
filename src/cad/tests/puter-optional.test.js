// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { puterWanted, rememberPuter, whenPuter } from '../src/platform.js';

const sdkScripts = () => document.querySelectorAll('script[src*="puter.com"]').length;

afterEach(() => {
  localStorage.clear();
  history.replaceState(null, '', location.pathname);
});

describe('the Puter SDK is loaded only where Puter is in use', () => {
  it('requests nothing on a first visit', async () => {
    expect(puterWanted()).toBe(false);
    expect(await whenPuter()).toBe(false);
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
