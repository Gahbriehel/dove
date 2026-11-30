import { redactUrl } from './redact-url.util';

/**
 * pino-http serializers that log only known-safe fields.
 *
 * pino's stdSerializers copy every request header (Authorization carries the
 * cron secret and member access tokens) and every route param (the profile
 * magic-link token). These serializers keep an allowlist instead, so a new
 * header or param can never leak by default.
 */

interface RawRequestLike {
  id?: unknown;
  method?: string;
  url?: string;
  originalUrl?: string;
  socket?: { remoteAddress?: string };
  raw?: RawRequestLike;
}

interface RawResponseLike {
  statusCode?: number;
  raw?: RawResponseLike;
}

export function serializeRequest(input: RawRequestLike) {
  // pino-http may hand us the wrapped request ({ raw }) or the raw one.
  const req = input?.raw ?? input;
  return {
    id: req?.id,
    method: req?.method,
    url: redactUrl(req?.originalUrl ?? req?.url),
    remoteAddress: req?.socket?.remoteAddress,
  };
}

export function serializeResponse(input: RawResponseLike) {
  const res = input?.raw ?? input;
  return { statusCode: res?.statusCode };
}
