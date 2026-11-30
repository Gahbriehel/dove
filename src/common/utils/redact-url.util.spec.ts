import { redactUrl } from './redact-url.util';

describe('redactUrl', () => {
  it('redacts the profile token', () => {
    expect(redactUrl('/api/v1/profile/abc123def')).toBe(
      '/api/v1/profile/:token',
    );
  });

  it('keeps the query string', () => {
    expect(redactUrl('/api/v1/profile/abc123?x=1')).toBe(
      '/api/v1/profile/:token?x=1',
    );
  });

  it('leaves fixed profile routes and other urls alone', () => {
    for (const url of [
      '/api/v1/profile/claim',
      '/api/v1/profile/login',
      '/api/v1/profile/logout',
      '/api/v1/profile/me',
      '/api/v1/profile/me/pin',
      '/api/v1/profile/me/relatives',
      '/api/v1/people/123',
    ]) {
      expect(redactUrl(url)).toBe(url);
    }
  });

  it('redacts QR code tokens', () => {
    expect(redactUrl('/api/v1/qr/secret-reg-token.png')).toBe(
      '/api/v1/qr/:token.png',
    );
    expect(redactUrl('/api/v1/qr/secret-reg-token.png?size=2')).toBe(
      '/api/v1/qr/:token.png?size=2',
    );
  });

  it('redacts unsubscribe tokens', () => {
    expect(redactUrl('/api/v1/email/unsubscribe/unsub-secret')).toBe(
      '/api/v1/email/unsubscribe/:token',
    );
  });

  it('redacts sensitive query values and keeps the rest', () => {
    expect(
      redactUrl('/api/v1/things?page=2&token=abc&Secret=s3&limit=10'),
    ).toBe('/api/v1/things?page=2&token=[REDACTED]&Secret=[REDACTED]&limit=10');
  });

  it('drops the fragment', () => {
    expect(redactUrl('/api/v1/profile/abc#frag')).toBe(
      '/api/v1/profile/:token',
    );
  });

  it('handles empty input', () => {
    expect(redactUrl(undefined)).toBe('');
  });
});
