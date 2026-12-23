import { describe, expect, it } from 'vitest';
import { exampleConfig } from '../ar360/examples';
import type { TimelineItem } from './types';
import {
  MAX_VERSIONS,
  recordVersion,
  type SavedVersion,
  startsOnCamera,
  versionSummaries,
} from './versions';

const config = exampleConfig('starHunt');
const at = '2026-12-23T01:00:00.000Z';
const user = (text: string): TimelineItem => ({ kind: 'user', text });
const saved = (version: number): SavedVersion => ({ version, savedAt: at, label: 'a', config });

const record = (overrides: Partial<Parameters<typeof recordVersion>[0]> = {}) => ({
  config,
  publishedVersion: 1,
  timeline: [] as TimelineItem[],
  versions: [] as SavedVersion[],
  ...overrides,
});

describe('recordVersion', () => {
  it('まだ残していない版の設定を、日時と直前のユーザーの発言つきで後ろに足す', () => {
    const versions = recordVersion(
      record({
        publishedVersion: 2,
        versions: [saved(1)],
        timeline: [user('夜の森'), user('もっと明るく'), { kind: 'assistant', text: '直しました' }],
      }),
      at,
    );
    expect(versions).toEqual([
      saved(1),
      { version: 2, savedAt: at, label: 'もっと明るく', config, startsOnScene: true },
    ]);
  });

  it('画像を添付した知らせも、きっかけの発言とみなす', () => {
    const timeline: TimelineItem[] = [user('夜の森'), { kind: 'notice', text: '画像をアップ' }];
    expect(recordVersion(record({ timeline }), at)[0]?.label).toBe('画像をアップ');
  });

  it('きっかけの発言が無ければ、AR のタイトルにする', () => {
    const timeline: TimelineItem[] = [{ kind: 'assistant', text: 'こんにちは' }];
    expect(recordVersion(record({ timeline }), at)[0]?.label).toBe('夜空の星さがし');
  });

  it('きっかけの発言は 1 行にまとめ、60 文字を超える分を省く', () => {
    const label = (text: string) => recordVersion(record({ timeline: [user(text)] }), at)[0]?.label;
    expect(label('場面: 店\n  言葉: 春')).toBe('場面: 店 言葉: 春');
    expect(label('あ'.repeat(60))).toBe('あ'.repeat(60));
    expect(label('あ'.repeat(61))).toBe(`${'あ'.repeat(60)}…`);
    // 絵文字の途中で切らない
    expect(label('🎄'.repeat(61))).toBe(`${'🎄'.repeat(60)}…`);
  });

  it('もう残している版・まだ書き出していないときは変えない', () => {
    const versions = [saved(1)];
    expect(recordVersion(record({ versions }), at)).toBe(versions);
    expect(recordVersion(record({ config: null, publishedVersion: 0 }), at)).toEqual([]);
  });

  it('20 個を超えたら古いものから消す', () => {
    const versions = Array.from({ length: MAX_VERSIONS - 1 }, (_, i) => saved(i + 1));
    const full = recordVersion(record({ versions, publishedVersion: 20 }), at);
    expect(full.map((v) => v.version)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    const over = recordVersion(record({ versions: full, publishedVersion: 21 }), at);
    expect(over.map((v) => v.version)).toEqual(Array.from({ length: 20 }, (_, i) => i + 2));
  });
});

describe('startsOnCamera', () => {
  it('いまの版に 360 度背景から始める印が無ければ、カメラから始まる前の作り', () => {
    const old = recordVersion(record(), at, {});
    expect(startsOnCamera({ publishedVersion: 1, versions: old })).toBe(true);
    expect(startsOnCamera({ publishedVersion: 1, versions: recordVersion(record(), at) })).toBe(
      false,
    );
    // まだ書き出していない・この送信で書き出し直した後
    expect(startsOnCamera({ publishedVersion: 0, versions: [] })).toBe(false);
    expect(startsOnCamera({ publishedVersion: 2, versions: old })).toBe(false);
  });
});

describe('versionSummaries', () => {
  it('新しい順に、設定を除いて返す', () => {
    expect(versionSummaries([saved(1), saved(2)])).toEqual([
      { version: 2, savedAt: at, label: 'a' },
      { version: 1, savedAt: at, label: 'a' },
    ]);
  });
});
