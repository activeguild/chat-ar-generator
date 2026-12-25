import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import type { Lp } from '../ar360/config';
import { keepLpOmitted } from './lpOmitted';

const lp = (entrance?: Lp['entrance']): Lp => ({
  ...editConfig.lp,
  ...(entrance !== undefined && { entrance }),
});

describe('keepLpOmitted（lp-entrance.md の R6）', () => {
  it('省いた書き出しでは前の動きを残し、やめ方を伝える', () => {
    for (const entrance of ['fade', 'rise'] as const) {
      expect(keepLpOmitted(lp(entrance), lp())).toEqual({
        lp: lp(entrance),
        notice: `lp.entrance（${entrance}）は書かれていなかったので、前の値を残しました。動きをやめるときは lp.entrance に "none" を書いてください。`,
      });
    }
  });

  it('書いた値はそのまま使う', () => {
    for (const entrance of ['none', 'fade'] as const) {
      expect(keepLpOmitted(lp('rise'), lp(entrance))).toEqual({ lp: lp(entrance), notice: '' });
    }
  });

  it('前の設定が無い・前も動きなしなら、何も足さず伝えない', () => {
    for (const previous of [null, lp(), lp('none')]) {
      expect(keepLpOmitted(previous, lp())).toEqual({ lp: lp(), notice: '' });
    }
  });
});

describe('keepLpOmitted（lp-pattern.md の R7）', () => {
  const KEPT =
    'lp.pattern（waves）は書かれていなかったので、前の値を残しました。模様をやめるときは lp.pattern に "none" を書いてください。';
  const waves: Lp = { ...lp(), pattern: 'waves' };

  it('省いた書き出しでは前の模様を残し、やめ方を伝える', () => {
    expect(keepLpOmitted(waves, lp())).toEqual({ lp: waves, notice: KEPT });
  });

  it('書いた値はそのまま使い、前が「なし」なら何も足さない', () => {
    const none: Lp = { ...lp(), pattern: 'none' };
    expect(keepLpOmitted(waves, none)).toEqual({ lp: none, notice: '' });
    expect(keepLpOmitted(none, lp())).toEqual({ lp: lp(), notice: '' });
  });

  it('動きも模様も省いたら、両方を残して両方を伝える', () => {
    const both: Lp = { ...lp('rise'), pattern: 'waves' };
    const { lp: kept, notice } = keepLpOmitted(both, lp());
    expect(kept).toEqual(both);
    expect(notice).toContain('lp.entrance（rise）は');
    expect(notice).toContain(KEPT);
  });
});

describe('keepLpOmitted（lp-button-motion.md の R7）', () => {
  it('省いた書き出しでは前のボタンの動きを残し、やめ方を伝える', () => {
    for (const buttonMotion of ['ripple', 'shine'] as const) {
      const previous: Lp = { ...lp(), buttonMotion };
      expect(keepLpOmitted(previous, lp())).toEqual({
        lp: previous,
        notice: `lp.buttonMotion（${buttonMotion}）は書かれていなかったので、前の値を残しました。ボタンの動きをやめるときは lp.buttonMotion に "none" を書いてください。`,
      });
    }
  });

  it('書いた値はそのまま使い、前が「なし」なら何も足さない', () => {
    const none: Lp = { ...lp(), buttonMotion: 'none' };
    expect(keepLpOmitted({ ...lp(), buttonMotion: 'shine' }, none)).toEqual({
      lp: none,
      notice: '',
    });
    expect(keepLpOmitted(none, lp())).toEqual({ lp: lp(), notice: '' });
  });
});

describe('keepLpOmitted（lp-heading-mark.md の R7）', () => {
  it('省いた書き出しでは前の見出しの飾りを残し、やめ方を伝える。none を書けばやめる', () => {
    const previous: Lp = { ...lp(), headingMark: 'rays' };
    expect(keepLpOmitted(previous, lp())).toEqual({
      lp: previous,
      notice:
        'lp.headingMark（rays）は書かれていなかったので、前の値を残しました。見出しの飾りをやめるときは lp.headingMark に "none" を書いてください。',
    });
    const none: Lp = { ...lp(), headingMark: 'none' };
    expect(keepLpOmitted(previous, none)).toEqual({ lp: none, notice: '' });
    expect(keepLpOmitted(none, lp())).toEqual({ lp: lp(), notice: '' });
  });
});

describe('keepLpOmitted（流れの手順の絵。lp-step-icons.md の R7）', () => {
  type Step = Extract<Lp['blocks'][number], { type: 'steps' }>['steps'][number];
  const step = (title: string, icon?: Step['icon']): Step => ({
    title,
    detail: '',
    ...(icon && { icon }),
  });
  const flow = (...flows: Step[][]): Lp => ({
    ...lp(),
    blocks: [
      { type: 'button', text: '始める' },
      ...flows.map((steps) => ({ type: 'steps' as const, steps })),
    ],
  });
  const before = flow([step('体験する', 'scan'), step('見せる', 'store'), step('帰る')]);
  const icons = (config: Lp) =>
    config.blocks.flatMap((b) => (b.type === 'steps' ? [b.steps.map((s) => s.icon)] : []));

  it('省いた手順に前の絵を残し、やめ方を伝える', () => {
    const next = flow([step('体験する'), step('見せる'), step('帰る')]);
    expect(keepLpOmitted(before, next)).toEqual({
      lp: before,
      notice:
        '流れ（steps）の手順の icon（「体験する」の scan・「見せる」の store）は書かれていなかったので、前の値を残しました。絵をやめるときは、その手順の icon に "none" を書いてください。',
    });
  });

  const lostNotice = (list: string) =>
    `前の流れ（steps）の手順の icon（${list}）は、いまのどの手順のものか決められないので外しました。まだ使うなら、合う手順の icon に書いてください。`;
  const flows = (...titles: string[][]) => flow(...titles.map((ts) => ts.map((t) => step(t))));

  it.each([
    [
      '並べ替えた手順は見出しで探す',
      [['帰る', '見せる', '体験する']],
      [[undefined, 'store', 'scan']],
    ],
    [
      '見出しを変えた手順は、ほかが動いていなければ同じ場所の絵を残す',
      [['遊ぶ', '見せる', '帰る']],
      [['scan', 'store', undefined]],
    ],
    [
      '足した手順には付けない',
      [['着く', '体験する', '見せる', '帰る']],
      [[undefined, 'scan', 'store', undefined]],
    ],
    ['消した手順の絵は知らせない', [['見せる', '帰る']], [['store', undefined]]],
    [
      '新しい手順の場所が、動いた手順の前の場所でも付けない',
      [['書く', '体験する', '帰る']],
      [[undefined, 'scan', undefined]],
    ],
  ])('%s', (_, titles, expected) => {
    expect(icons(keepLpOmitted(before, flows(...titles)).lp)).toEqual(expected);
  });

  it('決められずに外した絵は、Claude に伝える。消しただけなら伝えない', () => {
    // 見出しが全部違えば、別の案内に替わったとみて付けない
    const other = keepLpOmitted(before, flows(['着く', '書く', '出す']));
    expect(icons(other.lp)).toEqual([[undefined, undefined, undefined]]);
    expect(other.notice).toBe(lostNotice('「体験する」の scan・「見せる」の store'));
    expect(keepLpOmitted(before, flows(['見せる', '帰る'])).notice).not.toContain('外しました');
    // 絵を選び直した手順だけなら、行き先を聞かない
    const chosen = flow([step('着く', 'pin'), step('帰る')]);
    expect(keepLpOmitted(before, chosen)).toEqual({ lp: chosen, notice: '' });
  });

  it('同じ見出しの手順は、数が前と同じときだけ上から順に残す', () => {
    const twice = flow([step('手順', 'pin'), step('手順', 'gift'), step('帰る')]);
    expect(icons(keepLpOmitted(twice, flows(['着く', '手順', '手順', '帰る'])).lp)).toEqual([
      [undefined, 'pin', 'gift', undefined],
    ]);
    const { lp: added, notice } = keepLpOmitted(twice, flows(['手順', '手順', '手順', '帰る']));
    expect(icons(added)).toEqual([[undefined, undefined, undefined, undefined]]);
    expect(notice).toBe(lostNotice('「手順」の pin・「手順」の gift'));
  });

  it('書いた絵はそのまま使い、none は絵を付ける前の形にする。何も伝えない', () => {
    const next = flow([step('体験する', 'none'), step('見せる', 'bag'), step('帰る')]);
    expect(keepLpOmitted(before, next)).toEqual({
      lp: flow([step('体験する'), step('見せる', 'bag'), step('帰る')]),
      notice: '',
    });
    expect(JSON.stringify(keepLpOmitted(before, next).lp)).not.toContain('none');
  });

  it('流れが 2 つあれば、片方を消しても並べ替えても、同じ見出しの手順に残す', () => {
    const two = flow(
      [step('応募する', 'pencil'), step('当選を待つ', 'mail')],
      [step('来店する', 'store'), step('受け取る', 'gift')],
    );
    expect(icons(keepLpOmitted(two, flows(['来店する', '受け取る'])).lp)).toEqual([
      ['store', 'gift'],
    ]);
    expect(
      icons(keepLpOmitted(two, flows(['来店する', '受け取る'], ['応募する', '待つ'])).lp),
    ).toEqual([
      ['store', 'gift'],
      ['pencil', undefined],
    ]);
    expect(keepLpOmitted(null, flows(['a', 'b']))).toEqual({ lp: flows(['a', 'b']), notice: '' });
  });
});
