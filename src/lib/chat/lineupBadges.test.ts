import { describe, expect, it } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { projectRecord } from '../../../test/projectRecord';
import type { Lp, LpBlock } from '../ar360/config';
import { missingLineupBadges, withoutNoBadges } from './lineupBadges';
import { setConfig } from './setConfig';
import { SET_AR_CONFIG } from './tools';

type Entry = Extract<LpBlock, { type: 'lineup' }>['entries'][number];
const entry = (name: string, badge?: Entry['badge']): Entry => ({
  file: '',
  name,
  sub: '',
  detail: '',
  ...(badge !== undefined && { badge }),
});
const LIMITED = { text: '数量限定', look: 'filled' } as const;
const SOLD_OUT = { text: '売り切れ', look: 'line' } as const;
const shop = (...lists: Entry[][]): Lp => ({
  ...editConfig.lp,
  blocks: [
    { type: 'button', text: '始める' },
    ...lists.map((entries) => ({ type: 'lineup' as const, entries })),
  ],
});
const before = shop([entry('カップ', LIMITED), entry('皿')], [entry('傘', SOLD_OUT)]);

describe('missingLineupBadges（lp-lineup-badge.md の R6）', () => {
  it('前に印があったのに badge の無い組があれば、その名前と前の印を知らせる', () => {
    const next = shop([entry('カップ', LIMITED), entry('皿')], [entry('雨傘')]);
    expect(missingLineupBadges(before, next)).toBe(
      '紹介の一覧（lineup）の 「皿」・「雨傘」 に badge がありません。前の設定では印が付いているので（「カップ」の「数量限定」（filled）・「傘」の「売り切れ」（line））、すべての組に badge を書いてください。変える依頼が無ければ前の印を書き、印を付けない組には null を書きます',
    );
  });

  it('すべての組に書いた・一覧を消したなら断らない', () => {
    expect(missingLineupBadges(before, shop([entry('傘', LIMITED), entry('皿', null)]))).toBeNull();
    expect(missingLineupBadges(before, shop())).toBeNull();
  });

  it('前の設定・一覧・印が無ければ、省いてよい', () => {
    const plain = shop([entry('カップ'), entry('皿', null)]);
    for (const previous of [null, shop(), plain]) {
      expect(missingLineupBadges(previous, plain)).toBeNull();
    }
  });
});

describe('withoutNoBadges', () => {
  it('null だけを外し、印とほかの部品はそのまま', () => {
    const lp = shop([entry('カップ', LIMITED), entry('皿', null), entry('傘')]);
    expect(JSON.stringify(withoutNoBadges(lp))).toBe(
      JSON.stringify(shop([entry('カップ', LIMITED), entry('皿'), entry('傘')])),
    );
  });
});

describe('setConfig（紹介の一覧の印）', () => {
  const run = async (next: Lp) => {
    const record = projectRecord({ uploads: editUploads, config: { ...editConfig, lp: before } });
    const published: Lp[] = [];
    const outcome = await setConfig(
      record,
      SET_AR_CONFIG,
      { ...editConfig, lp: next },
      async (config) => void published.push(config.lp),
    );
    return { outcome, published };
  };

  it('印を書き忘れた書き出しは断り、ページを変えない', async () => {
    const { outcome, published } = await run(shop([entry('カップ')]));
    expect(outcome.ok).toBe(false);
    expect(outcome.text).toContain('「カップ」 に badge がありません');
    expect(published).toEqual([]);
  });

  it('流れの絵も書き忘れていたら、両方の理由を 1 回で返す', async () => {
    const steps = (icon?: 'scan') => ({
      type: 'steps' as const,
      steps: [
        { title: '体験する', detail: '', ...(icon && { icon }) },
        { title: '帰る', detail: '', ...(icon && { icon }) },
      ],
    });
    const both = { ...before, blocks: [...before.blocks, steps('scan')] };
    const record = projectRecord({ uploads: editUploads, config: { ...editConfig, lp: both } });
    const next = shop([entry('カップ')]);
    const outcome = await setConfig(
      record,
      SET_AR_CONFIG,
      { ...editConfig, lp: { ...next, blocks: [...next.blocks, steps()] } },
      async () => {
        throw new Error('書き出さないはず');
      },
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.text).toContain('icon がありません');
    expect(outcome.text).toContain('badge がありません');
  });

  it('null は、印を持たない形で書き出す', async () => {
    const { outcome, published } = await run(shop([entry('カップ', LIMITED), entry('皿', null)]));
    expect(outcome.ok).toBe(true);
    expect(published).toEqual([shop([entry('カップ', LIMITED), entry('皿')])]);
    expect(JSON.stringify(published)).not.toContain('null');
  });
});
