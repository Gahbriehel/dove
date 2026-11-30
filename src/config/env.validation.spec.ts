import 'reflect-metadata';
import { validate } from './env.validation';

const base = {
  DATABASE_URL: 'mysql://user:pass@localhost:3306/dove',
  JWT_SECRET: 'secret',
  JWT_REFRESH_SECRET: 'refresh-secret',
};

describe('validate (env)', () => {
  describe('MEMBER_JWT_EXPIRES_IN', () => {
    it('defaults to 30d when unset', () => {
      expect(validate({ ...base }).MEMBER_JWT_EXPIRES_IN).toBe('30d');
    });

    it.each(['30d', '12h', '90m', '2w', '3600'])('accepts %s', (value) => {
      expect(
        validate({ ...base, MEMBER_JWT_EXPIRES_IN: value })
          .MEMBER_JWT_EXPIRES_IN,
      ).toBe(value);
    });

    it.each(['30days', '30 d', 'd30', ''])('rejects %p', (value) => {
      expect(() => validate({ ...base, MEMBER_JWT_EXPIRES_IN: value })).toThrow(
        /MEMBER_JWT_EXPIRES_IN/,
      );
    });
  });
});
