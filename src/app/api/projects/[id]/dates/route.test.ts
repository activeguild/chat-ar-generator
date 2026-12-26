// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exampleConfig } from '../../../../../lib/ar360/examples';

const h = vi.hoisted(() => ({ get: null as ((id: string) => Promise<unknown>) | null }));
vi.mock('../../../../../lib/server/instance', () => ({ projectService: () => ({ get: h.get }) }));

const { GET, dynamic } = await import('./route');
const get = () =>
  GET(new Request('http://localhost:3000/api/projects/p1/dates'), {
    params: Promise.resolve({ id: 'p1' }),
  });

const config = { ...exampleConfig('starHunt'), description: '12月31日（水）まで' };

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-26T12:00:00+09:00') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('GET /api/projects/<ID>/dates', () => {
  it('時計で決まるので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('いまの版と、サーバーの今日で判定した印を返す', async () => {
    const find = vi.fn(async () => ({ ok: true, value: { config, publishedVersion: 3 } }));
    h.get = find;
    const response = await get();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      version: 3,
      marks: [
        {
          heading: 'ページ',
          index: 1,
          notes: ['2026年12月31日は木曜日です。日付か曜日が違っているかもしれません'],
        },
      ],
    });
    expect(find).toHaveBeenCalledWith('p1');

    // 年が変われば、同じ文でも結果が変わる（2031年12月31日は水曜日）
    vi.setSystemTime(Date.parse('2031-12-01T12:00:00+09:00'));
    expect(await (await get()).json()).toEqual({ version: 3, marks: [] });
  });

  it('設定がまだ無ければ、印は無い', async () => {
    h.get = async () => ({ ok: true, value: { config: null, publishedVersion: 0 } });
    expect(await (await get()).json()).toEqual({ version: 0, marks: [] });
  });

  it('無いプロジェクトは 404', async () => {
    h.get = async () => ({ ok: false, status: 404, error: 'プロジェクトが見つかりません' });
    const response = await get();
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'プロジェクトが見つかりません' });
  });
});
