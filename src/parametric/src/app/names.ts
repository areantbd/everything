// The names new things get ("Extrude1", "Sketch2"), in the language of the
// interface: they are the person's own text from then on, saved in the part
// and never translated again.

import { $tc } from '../i18n';
import { defaultBaseName, nextName as numbered } from '../model/features';
import type { FeatureType, PartDocument } from '../model/types';

/** Next free name made from an English base name, such as "Tab". */
export const nextName = (doc: PartDocument, base: string): string => numbered(doc, $tc('name', base));

export const defaultName = (doc: PartDocument, type: FeatureType, cut = false): string => nextName(doc, defaultBaseName(type, cut));

/** "Sketch1" of an example in the language of the interface. */
export const localName = (name: string): string => name.replace(/^(.*?)(\d+)$/, (_, base: string, n: string) => $tc('name', base) + n);
