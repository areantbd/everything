// Names the data model keeps in English, for the screen.

import { $data, $t } from '../i18n/index.js';
import { LAYERS } from '../model/layers.js';
import { PIN_TYPE_LABELS } from '../model/schema.js';

export const layerName = (id) => $t(LAYERS[id].name);
export const pinTypeLabel = (type) => $t(PIN_TYPE_LABELS[type]);
export const categoryLabel = (c) => $data(c);
