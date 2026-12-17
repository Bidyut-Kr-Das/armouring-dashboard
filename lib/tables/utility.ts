// When two utility names are the same utility, as SQL.
/** A utility name reduced for matching: lower case, the bracketed short name, punctuation and Ltd / Limited / Pvt / Private / Co dropped. */
export const UTIL_KEY = (col: string) => `btrim(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(${col}, '')), '\\([^)]*\\)', ' ', 'g'), '[^a-z0-9 ]', ' ', 'g'), '\\m(ltd|limited|pvt|private|co|company|the)\\M|\\s+', ' ', 'g'))`;

/** A pre-approved GTP's utility is the enquiry's: matched loosely, see tq-item-docs. */
export const sameUtility = (pUtil: string, eUtil: string) => `(${UTIL_KEY(pUtil)} = ${UTIL_KEY(eUtil)}
                   OR upper(btrim(${pUtil})) = upper(substring(${eUtil} FROM '\\(([^)]+)\\)'))
                   OR upper(substring(${pUtil} FROM '\\(([^)]+)\\)')) = upper(coalesce(substring(${eUtil} FROM '\\(([^)]+)\\)'), btrim(${eUtil}))))`;
