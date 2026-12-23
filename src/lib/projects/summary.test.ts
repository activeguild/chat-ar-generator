import { describe, expect, it } from 'vitest';
import type { ArConfig } from '../ar/config';
import { projectSummary } from './summary';

// 種類の見分けに使うのは arType だけなので、ほかの項目は省いた設定で確かめる
const config = (value: object) => value as ArConfig;
const scene = { background: { type: 'scene', scene: 'beach-day' } };
const base = { id: 'p', title: '夜の森', updatedAt: '2026-12-22T00:00:00.000Z' };

describe('projectSummary', () => {
  it('画像トラッキングの設定を書き出したものは imageTracking・書き出し済み', () => {
    expect(
      projectSummary({
        ...base,
        config: config({ arType: 'imageTracking', target: { file: 'image-2.jpg' } }),
        publishedVersion: 1,
      }),
    ).toEqual({
      ...base,
      arType: 'imageTracking',
      published: true,
      thumbnail: '/ar/p/image-2.jpg',
    });
  });

  it('arType の無い設定・arType が ar360 の設定は 360 度', () => {
    expect(
      projectSummary({
        ...base,
        config: config({ title: '夜の森', ...scene }),
        publishedVersion: 3,
      }),
    ).toEqual({
      ...base,
      arType: 'ar360',
      published: true,
      thumbnail: '/scenes/beach-day.jpg',
    });
    expect(
      projectSummary({
        ...base,
        config: config({ arType: 'ar360', ...scene }),
        publishedVersion: 2,
      }),
    ).toEqual({
      ...base,
      arType: 'ar360',
      published: true,
      thumbnail: '/scenes/beach-day.jpg',
    });
  });

  it('設定の無いものは種類を出さず、publishedVersion が 0 なら書き出し前', () => {
    expect(projectSummary({ ...base, title: null, config: null, publishedVersion: 0 })).toEqual({
      ...base,
      title: null,
      arType: null,
      published: false,
      thumbnail: null,
    });
  });

  it('書き出しの状態は publishedVersion で決める（0 は前・1 は済み）', () => {
    const c = config({ title: 'a', ...scene });
    expect(projectSummary({ ...base, config: c, publishedVersion: 0 }).published).toBe(false);
    expect(projectSummary({ ...base, config: c, publishedVersion: 1 }).published).toBe(true);
  });

  it('設定が無いのに publishedVersion が 1 以上なら、種類は出さず書き出し済みにする（決定 6）', () => {
    expect(projectSummary({ ...base, config: null, publishedVersion: 1 })).toEqual({
      ...base,
      arType: null,
      published: true,
      thumbnail: null,
    });
  });

  it('アップロードした 360 度画像の背景は、その画像を見本にする', () => {
    const c = config({ background: { type: 'image', file: 'image-3.png' } });
    expect(projectSummary({ ...base, config: c, publishedVersion: 1 }).thumbnail).toBe(
      '/ar/p/image-3.png',
    );
  });

  it('設定・履歴など一覧に要らない項目は返さない', () => {
    const summary = projectSummary({
      ...base,
      config: config({ title: 'a', ...scene }),
      publishedVersion: 1,
      timeline: [],
    } as Parameters<typeof projectSummary>[0]);
    expect(Object.keys(summary).sort()).toEqual([
      'arType',
      'id',
      'published',
      'thumbnail',
      'title',
      'updatedAt',
    ]);
  });
});
