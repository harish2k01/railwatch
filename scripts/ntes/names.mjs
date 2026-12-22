/** Existing stations keep the name they have (NTES abbreviates or respells many); only new codes take the NTES name. */
export const keepNames = (previous, next) => new Map([...next].map(([code, name]) => [code, previous.get(code)?.trim() || name]));
