'use client';

import { createContext } from 'react';
import type { FieldPath } from '@rjsf/utils';

/** The path of the field whose parent found that the field's own value is what leaves its schema allowing no value, so
 * that the field keeps its `ui:field` or fallback UI for the user to correct the value; undefined for any other field.
 * The parent sets it because a condition of its own reading that value is out of the field's sight
 */
const OwnValueKeptContext = createContext<FieldPath | undefined>(undefined);

export default OwnValueKeptContext;
