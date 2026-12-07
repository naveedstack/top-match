export const DEFAULT_LIMIT = 50;
const MIN_LIMIT = 1;
const MAX_LIMIT = 100;

// URL params are null when absent, and Number(null) and Number("") are both 0, a valid
// integer. Without this check a missing ?limit= became a page size of 1.
function parseInteger(raw: string | null): number | null {
  if (raw === null || raw.trim() === "") {
    return null;
  }
  const value = Number(raw);
  return Number.isInteger(value) ? value : null;
}

/** Page size from the URL: the default when missing or invalid, clamped to 1–100. */
export function parseLimit(raw: string | null): number {
  const value = parseInteger(raw);
  if (value === null) {
    return DEFAULT_LIMIT;
  }
  return Math.min(MAX_LIMIT, Math.max(MIN_LIMIT, value));
}

/** Row offset from the URL: 0 when missing, invalid, or negative. */
export function parseOffset(raw: string | null): number {
  const value = parseInteger(raw);
  return value === null || value < 0 ? 0 : value;
}
