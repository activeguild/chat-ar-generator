import { describe, expect, it, vi } from 'vitest';
import type { HealthResponse } from '../health';
import { fetchHealth, HEALTH_TIMEOUT_MS } from './health';

const ok: HealthResponse = { status: 'ok', environment: 'local', version: 'local' };

function stubFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function passedSignal(fetchMock: ReturnType<typeof stubFetch>): AbortSignal {
  const signal = fetchMock.mock.calls[0]?.[1]?.signal;
  if (!signal) throw new Error('fetch was called without a signal');
  return signal;
}

describe('fetchHealth', () => {
  it('/api/health を呼び、200 の本文を返す', async () => {
    const fetchMock = stubFetch(Response.json(ok));

    await expect(fetchHealth()).resolves.toEqual(ok);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/health');
  });

  it.each([404, 500, 503])('%i はステータス付きのエラーにする', async (status) => {
    stubFetch(Response.json(ok, { status }));

    await expect(fetchHealth()).rejects.toThrow(`health request failed: ${status}`);
  });

  it.each([
    ['null', null],
    ['文字列', 'ok'],
    ['別の形の JSON', { error: 'Service Unavailable' }],
    ['未知の status', { ...ok, status: 'degraded' }],
    ['environment が文字列でない', { ...ok, environment: 1 }],
    ['version が文字列でない', { ...ok, version: undefined }],
  ])('本文が想定の形でない（%s）ときはエラーにする', async (_name, body) => {
    stubFetch(Response.json(body));

    await expect(fetchHealth()).rejects.toThrow('health response has an unexpected shape');
  });

  it('本文が JSON でないときはエラーにする', async () => {
    stubFetch(new Response('<html></html>', { status: 200 }));

    await expect(fetchHealth()).rejects.toThrow(SyntaxError);
  });

  it('通信エラーは呼び出し元へ伝播する', async () => {
    const failure = new TypeError('Failed to fetch');
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(failure));

    await expect(fetchHealth()).rejects.toBe(failure);
  });

  describe('打ち切り', () => {
    it('10 秒のタイムアウトで通信を打ち切る', async () => {
      const timeout = new AbortController();
      const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
      const fetchMock = stubFetch(Response.json(ok));

      await fetchHealth();

      expect(HEALTH_TIMEOUT_MS).toBe(10_000);
      expect(timeoutSpy).toHaveBeenCalledWith(10_000);
      const signal = passedSignal(fetchMock);
      expect(signal.aborted).toBe(false);
      timeout.abort();
      expect(signal.aborted).toBe(true);
    });

    it('呼び出し側の signal でもタイムアウトでも打ち切れる', async () => {
      const timeout = new AbortController();
      vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
      const caller = new AbortController();

      const byCaller = stubFetch(Response.json(ok));
      await fetchHealth(caller.signal);
      expect(passedSignal(byCaller).aborted).toBe(false);
      caller.abort();
      expect(passedSignal(byCaller).aborted).toBe(true);

      const byTimeout = stubFetch(Response.json(ok));
      await fetchHealth(new AbortController().signal);
      expect(passedSignal(byTimeout).aborted).toBe(false);
      timeout.abort();
      expect(passedSignal(byTimeout).aborted).toBe(true);
    });
  });
});
