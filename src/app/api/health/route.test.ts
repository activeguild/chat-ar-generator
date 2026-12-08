// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { dynamic, GET } from './route';

describe('GET /api/health', () => {
  it('200 で環境名とコミット SHA を JSON で返す', async () => {
    vi.stubEnv('APP_ENVIRONMENT', 'prod');
    vi.stubEnv('APP_VERSION', 'abc1234');

    const response = GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    await expect(response.json()).resolves.toEqual({
      status: 'ok',
      environment: 'prod',
      version: 'abc1234',
    });
  });

  it('リクエストごとに応答を作る（ビルド時の静的化をしない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });
});
