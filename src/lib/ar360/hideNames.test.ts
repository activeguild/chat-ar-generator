import { describe, expect, it } from 'vitest';
import { countText, coveredLabel } from '../../../runtime/ar360.js';
import { editConfig } from '../../../test/editConfig';
import { type Ar360Config, keepOmitted, keptNotice, parseAr360Config } from './config';
import { sameConfig } from './editing';
import { renderAr360Page } from './page';

const base = editConfig.objects[0] as Ar360Config['objects'][number];
const objects = ['入口', '展示室', ''].map((label) => ({ ...base, label }));

type Features = Partial<Ar360Config['features']>;
function game(features: Features = {}, patch: Partial<Ar360Config> = {}): Ar360Config {
  return {
    ...editConfig,
    objects,
    lp: { ...editConfig.lp, blocks: [{ type: 'howTo' }, { type: 'button', text: '始める' }] },
    ui: { ...editConfig.ui, counter: 'top' },
    ...patch,
    features: { ...editConfig.features, findGame: true, ...features },
  };
}
const OFF = { ui: editConfig.ui };
const DECOYS = { objects: objects.map((o, i) => (i === 1 ? { ...o, decoy: true } : o)) };

describe('名前を隠す設定（find-game-hidden-names.md の R1・R7・R8）', () => {
  it('真偽値だけを受け付け、見つけるゲームが OFF・順番あり・はずれありでも断らない', () => {
    for (const config of [
      game({ hideNames: true }),
      game({ hideNames: false }),
      game({ hideNames: true, findGame: false }, OFF),
      game({ hideNames: true, findOrder: true }),
      game({ hideNames: true }, DECOYS),
    ]) {
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
    const yes = { ...game(), features: { ...game().features, hideNames: 'yes' } };
    expect(parseAr360Config(yes)).toEqual({
      ok: false,
      errors: ['features.hideNames: boolean にしてください'],
    });
  });

  it('省いた書き出しでは前の値を残し、やめ方を伝える', () => {
    expect(keepOmitted(game({ hideNames: true }), game())).toEqual(game({ hideNames: true }));
    expect(keptNotice(game({ hideNames: true }), game())).toBe(
      'features.hideNames（true）は書かれていなかったので、前の値を残しました。始めから名前を見せるときは features.hideNames に false を書いてください。',
    );
  });

  it('書いた値はそのまま使い、前が OFF なら伝えない', () => {
    const on = game({ hideNames: true });
    const off = game({ hideNames: false });
    expect(keepOmitted(on, off)).toEqual(off);
    expect(keptNotice(on, off)).toBe('');
    expect(keptNotice(off, game())).toBe('');
    expect(keptNotice(game(), game())).toBe('');
  });

  it('見つけるゲームを OFF にした書き出しでは引き継がない', () => {
    const next = game({ findGame: false }, OFF);
    expect(keepOmitted(game({ hideNames: true }), next)).toEqual(next);
    expect(keptNotice(game({ hideNames: true }), next)).toBe('');
  });

  it('見つける順番と両方を省いたら、両方を残して両方のやめ方を伝える', () => {
    const both = game({ findOrder: true, hideNames: true });
    expect(keepOmitted(both, game())).toEqual(both);
    expect(keptNotice(both, game())).toBe(
      'features.findOrder（true）と features.hideNames（true）は書かれていなかったので、前の値を残しました。どの順でも見つかるように戻すときは features.findOrder に false を書いてください。始めから名前を見せるときは features.hideNames に false を書いてください。',
    );
  });

  it('はずれを混ぜた書き出しでは、順番だけをやめて、名前は隠したままにする', () => {
    const both = game({ findOrder: true, hideNames: true });
    const next = game({}, DECOYS);
    expect(keepOmitted(both, next)).toEqual(game({ hideNames: true }, DECOYS));
    const notice = keptNotice(both, next);
    expect(notice).toContain('features.hideNames（true）は書かれていなかった');
    expect(notice).not.toContain('findOrder');
  });

  it('「設定に無い」と false は、変えていない扱いにする', () => {
    expect(sameConfig(game(), game({ hideNames: false }))).toBe(true);
    expect(sameConfig(game(), game({ hideNames: true }))).toBe(false);
  });
});

describe('名前を隠すページ（R3・R6）', () => {
  const page = (config: Ar360Config) =>
    new DOMParser().parseFromString(renderAr360Page(config), 'text/html');
  const count = (config: Ar360Config) => page(config).getElementById('count')?.textContent;

  it('順番と一緒なら、始めに探す物を番号だけで出す（体験中の表示と同じ文）', () => {
    const config = game({ hideNames: true, findOrder: true });
    expect(count(config)).toBe('見つけた 0 / 3\n次は 1');
    const coveredText = coveredLabel('1. 入口', 0, { hidden: true, ordered: true });
    expect(count(config)).toBe(countText(0, 3, { coveredText }));
    expect(count(game({ findOrder: true }))).toBe('見つけた 0 / 3\n次は 1. 入口');
    expect(count(game({ hideNames: true }))).toBe('見つけた 0 / 3');
  });

  it('操作説明に、見つけると名前が分かることを書く', () => {
    const text = (config: Ar360Config) => page(config).querySelector('#start .small')?.textContent;
    const sentence = '物の名前は、見つけると分かります。';
    expect(text(game({ hideNames: true }))).toContain(
      `タップすると「見つけた」になります。${sentence}`,
    );
    expect(text(game({ hideNames: false }))).not.toContain(sentence);
    expect(text(game({ hideNames: true, findGame: false }, OFF))).not.toContain(sentence);
    expect(text(game({ hideNames: true }, { objects: objects.slice(2) }))).not.toContain(sentence);
    expect(text(game({ hideNames: true }, { objects: objects.slice(1) }))).toContain(sentence);
    expect(text(game({ hideNames: true }, DECOYS))).toContain(
      `はずれの物も混ざっています。${sentence}`,
    );
  });
});

describe('見つけるまで出すラベル（R2・R3・R10）', () => {
  it('隠すなら「？」、順番があれば番号だけ、隠さなければ名前のまま', () => {
    expect(coveredLabel('入口', 0, { hidden: true, ordered: false })).toBe('？');
    expect(coveredLabel('', 2, { hidden: true, ordered: false })).toBe('？');
    expect(coveredLabel('2. 展示室', 1, { hidden: true, ordered: true })).toBe('2');
    expect(coveredLabel('2. 展示室', 1, { hidden: false, ordered: true })).toBe('2. 展示室');
    expect(coveredLabel('', 0, { hidden: false, ordered: false })).toBe('');
  });
});
