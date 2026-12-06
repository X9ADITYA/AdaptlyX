/**
 * Checks an origin against the explicit translation allowlist.
 * @param {string|null} origin Origin requesting translation.
 * @param {unknown} allowedOrigins Stored allowlist value.
 * @returns {boolean} Whether the origin has been allowed.
 */
export function isSiteAllowed(origin, allowedOrigins) {
  return Boolean(origin) && Array.isArray(allowedOrigins) && allowedOrigins.includes(origin);
}
