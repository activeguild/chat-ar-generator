import { describe, expect, it } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { projectRecord } from '../../../test/projectRecord';
import type { Lp, LpBlock } from '../ar360/config';
import { setConfig } from './setConfig';
import { missingStepIcons, withoutNoneIcons } from './stepIcons';
import { SET_AR_CONFIG } from './tools';

type Step = Extract<LpBlock, { type: 'steps' }>['steps'][number];
const step = (title: string, icon?: Step['icon']): Step => ({
  title,
  detail: '',
  ...(icon && { icon }),
});
const flow = (...flows: Step[][]): Lp => ({
  ...editConfig.lp,
  blocks: [
    { type: 'button', text: '始める' },
    ...flows.map((steps) => ({ type: 'steps' as const, steps })),
  ],
});
const before = flow(
  [step('体験する', 'scan'), step('帰る')],
  [step('見せる', 'store'), step('待つ')],
);

describe('missingStepIcons（lp-step-icons.md の R7）', () => {
  it('前に絵があったのに icon の無い手順があれば、その手順と前の絵を知らせる', () => {
    const next = flow(
      [step('体験する', 'scan'), step('帰る')],
      [step('お店で見せる'), step('待つ', 'none')],
    );
    expect(missingStepIcons(before, next)).toBe(
      '流れ（steps）の手順 「帰る」・「お店で見せる」 に icon がありません。前の設定では手順に絵が付いているので（「体験する」の scan・「見せる」の store）、すべての手順に icon を書いてください。変える依頼が無ければ前の絵を書き、絵を付けない手順には "none" を書きます',
    );
  });

  it('すべての手順に書いた・流れを消したなら断らない', () => {
    const written = flow([step('見せる', 'bag'), step('帰る', 'none')]);
    expect(missingStepIcons(before, written)).toBeNull();
    expect(missingStepIcons(before, flow())).toBeNull();
  });

  it('前の設定・流れ・絵が無ければ、省いてよい', () => {
    const plain = flow([step('体験する'), step('帰る', 'none')]);
    for (const previous of [null, flow(), plain]) {
      expect(missingStepIcons(previous, plain)).toBeNull();
    }
  });
});

describe('withoutNoneIcons', () => {
  it('「なし」だけを外し、絵とほかの部品はそのまま', () => {
    const lp = flow([step('体験する', 'none'), step('見せる', 'store'), step('帰る')]);
    expect(JSON.stringify(withoutNoneIcons(lp))).toBe(
      JSON.stringify(flow([step('体験する'), step('見せる', 'store'), step('帰る')])),
    );
  });
});

describe('setConfig（流れの手順の絵）', () => {
  const run = async (next: Lp) => {
    const record = projectRecord({ uploads: editUploads, config: { ...editConfig, lp: before } });
    const published: unknown[] = [];
    const outcome = await setConfig(
      record,
      SET_AR_CONFIG,
      { ...editConfig, lp: next },
      async (config) => void published.push(config.lp),
    );
    return { outcome, published, record };
  };

  it('icon を省いたら書き出さずに直させ、保存した設定を変えない', async () => {
    const { outcome, published, record } = await run(flow([step('体験する'), step('帰る')]));
    expect(outcome.ok).toBe(false);
    expect(outcome.text).toContain('「体験する」・「帰る」 に icon がありません');
    expect(published).toEqual([]);
    expect(record.config?.lp).toEqual(before);
  });

  it('「なし」は、icon を持たない形で書き出して保存する', async () => {
    const { outcome, published, record } = await run(
      flow([step('体験する', 'none'), step('帰る', 'gift')]),
    );
    expect(outcome.ok).toBe(true);
    const saved = flow([step('体験する'), step('帰る', 'gift')]);
    expect(published).toEqual([saved]);
    expect(JSON.stringify(record.config?.lp.blocks)).toBe(JSON.stringify(saved.blocks));
  });
});
