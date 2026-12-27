// Choosing the language of the interface.

import { $t, LANGUAGES, type LanguageId, language, languagePref, resolveLanguage, saveLanguagePref } from '../i18n';
import type { Location } from '../platform/files';
import type { MenuItem } from '../ui/menu';
import { toast } from '../ui/overlay';
import type { App } from './app';
import type { FileOps } from './fileops';

type Choice = LanguageId | 'auto';

/** The part to open again after the reload, for this tab only. */
const REOPEN_KEY = 'parametric:reopen';

export const languageChoices = (): { value: Choice; label: string }[] =>
  [{ value: 'auto', label: $t('Automatic (browser language)') }, ...LANGUAGES.map((l) => ({ value: l.id, label: l.name }))];

export const languageMenu = (app: App): MenuItem[] =>
  languageChoices().map((l) => ({ label: l.label, checked: l.value === languagePref(), radio: true, run: () => void app.setLanguage(l.value) }));

/**
 * Shows the app in another language ('auto' follows the browser). Labels are
 * made once, when their modules load, so the page reloads: after asking about
 * unsaved work, and opening the saved part again. Returns whether it changed.
 */
export async function setLanguage(app: App, files: FileOps, id: Choice): Promise<boolean> {
  if (id === languagePref()) return true;
  const reload = resolveLanguage(id, navigator.languages) !== language();
  if (reload && !(await files.confirmDiscard($t('change the language')))) return false;
  if (!saveLanguagePref(id)) {
    toast({ kind: 'error', message: $t('The language could not be saved in this browser.') });
    return false;
  }
  if (!reload) { app.commands.changed(); return true; }
  try {
    if (app.location) sessionStorage.setItem(REOPEN_KEY, JSON.stringify({ location: app.location, name: app.store.doc.name }));
  } catch {
    /* the start screen shows instead, with the part in its recent ones */
  }
  // Saved or discarded above: the browser need not ask again.
  if (app.panel) await app.closePanel(false);
  app.store.dirty = false;
  location.reload();
  return true;
}

/** The part that was open when the language changed, once. */
export function partToReopen(): { location: Location; name: string } | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(REOPEN_KEY) ?? 'null') as { location: Location; name: string } | null;
    sessionStorage.removeItem(REOPEN_KEY);
    return kept?.location ? kept : null;
  } catch {
    return null;
  }
}
