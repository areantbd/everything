/** A color's name for the screen, in the interface language. */
import { colorLabel as englishLabel } from '../core/colors.js';
import { $t } from '../i18n/index.js';

export function colorLabel(c) {
  const s = englishLabel(c);
  const n = /^Color (.+)$/.exec(s);
  return n ? $t('Color {0}', n[1]) : $t(s);
}
