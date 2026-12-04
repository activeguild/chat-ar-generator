import { describe, expect, it, vi } from 'vitest';
import { currentHealth } from './health';

describe('currentHealth', () => {
  it('ビルド時に埋め込まれた環境名とコミット SHA を返す', () => {
    vi.stubEnv('APP_ENVIRONMENT', 'stg');
    vi.stubEnv('APP_VERSION', '516a86e');

    expect(currentHealth()).toEqual({ status: 'ok', environment: 'stg', version: '516a86e' });
  });

  it('埋め込まれていないときは local を返す', () => {
    vi.stubEnv('APP_ENVIRONMENT', undefined);
    vi.stubEnv('APP_VERSION', undefined);

    expect(currentHealth()).toEqual({ status: 'ok', environment: 'local', version: 'local' });
  });
});
