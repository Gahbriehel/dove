/**
 * Routes whose path carries a secret token. Each pattern captures the part
 * before the token (kept) and matches the token itself (replaced).
 * Fixed sub-routes such as /profile/me are excluded so logs stay readable.
 */
const TOKEN_PATHS: Array<[RegExp, string]> = [
  // /profile/:token (magic link), but not /profile/claim, /login, /logout, /me...
  [/(\/profile\/)(?!(?:claim|login|logout|me)(?:[/?#]|$))[^/?#]+/, '$1:token'],
  // /qr/:token.png (registration QR codes)
  [/(\/qr\/)[^/?#]+?(\.png)?(?=[?#]|$)/, '$1:token$2'],
  // /email/unsubscribe/:token
  [/(\/email\/unsubscribe\/)[^/?#]+/, '$1:token'],
];

/** Query parameters whose values must never be logged. */
const SENSITIVE_QUERY_KEY =
  /^(token|access_token|refresh_token|code|secret|key|signature|sig|pin|password)$/i;

function redactQuery(query: string): string {
  return query
    .split('&')
    .map((pair) => {
      const eq = pair.indexOf('=');
      if (eq === -1) return pair;
      const key = pair.slice(0, eq);
      let decoded = key;
      try {
        decoded = decodeURIComponent(key);
      } catch {
        // keep the raw key
      }
      return SENSITIVE_QUERY_KEY.test(decoded) ? `${key}=[REDACTED]` : pair;
    })
    .join('&');
}

/** Replaces secret tokens in a URL (path and query) so it is safe to log. */
export function redactUrl(url: string | undefined): string {
  if (!url) return '';

  const hashIndex = url.indexOf('#');
  const withoutHash = hashIndex === -1 ? url : url.slice(0, hashIndex);
  const queryIndex = withoutHash.indexOf('?');
  let path = queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : withoutHash.slice(queryIndex + 1);

  for (const [pattern, replacement] of TOKEN_PATHS) {
    path = path.replace(pattern, replacement);
  }

  return query ? `${path}?${redactQuery(query)}` : path;
}
