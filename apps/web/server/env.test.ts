import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

describe('parseEnv', () => {
  it('aplica valores por defecto seguros', () => {
    expect(parseEnv({})).toEqual({
      NODE_ENV: 'development',
      APP_BASE_URL: 'http://localhost:3000',
      LOG_LEVEL: 'info',
    });
  });

  it('rechaza valores invalidos', () => {
    expect(() => parseEnv({ LOG_LEVEL: 'verbose' })).toThrow();
    expect(() => parseEnv({ APP_BASE_URL: 'no-es-una-url' })).toThrow();
  });

  it('ignora variables ajenas y no las devuelve', () => {
    expect(parseEnv({ DATABASE_URL: 'secreto', PATH: '/bin' })).not.toHaveProperty('DATABASE_URL');
  });
});
