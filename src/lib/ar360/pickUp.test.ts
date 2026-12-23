import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { type Ar360Config, keepOmitted, keptNotice, parseAr360Config } from './config';
import { sameConfig } from './editing';
import { renderAr360Page } from './page';

type Features = Partial<Ar360Config['features']>;
function make(features: Features = {}): Ar360Config {
  return {
    ...editConfig,
    lp: { ...editConfig.lp, blocks: [{ type: 'howTo' }, { type: 'button', text: '始める' }] },
    features: { ...editConfig.features, ...features },
  };
}

describe('手に取って見る設定（ar360-pick-up.md の R1・R9・R10）', () => {
  it('真偽値だけを受け付け、見つけるゲームが ON でも断らない', () => {
    for (const config of [
      make({ pickUp: true }),
      make({ pickUp: false }),
      make({ pickUp: true, findGame: true }),
    ]) {
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
    const yes = { ...make(), features: { ...make().features, pickUp: 'yes' } };
    expect(parseAr360Config(yes)).toEqual({
      ok: false,
      errors: ['features.pickUp: boolean にしてください'],
    });
  });

  it('省いた書き出しでは前の値を残し、やめ方を伝える', () => {
    expect(keepOmitted(make({ pickUp: true }), make())).toEqual(make({ pickUp: true }));
    expect(keptNotice(make({ pickUp: true }), make())).toBe(
      'features.pickUp（true）は書かれていなかったので、前の値を残しました。手に取って見るのをやめるときは features.pickUp に false を書いてください。',
    );
  });

  it('書いた値はそのまま使い、前が OFF なら伝えない', () => {
    const on = make({ pickUp: true });
    const off = make({ pickUp: false });
    expect(keepOmitted(on, off)).toEqual(off);
    expect(keptNotice(on, off)).toBe('');
    expect(keptNotice(off, make())).toBe('');
    expect(keptNotice(make(), make())).toBe('');
  });

  it('見つけるゲームを ON にした書き出しでは引き継がない', () => {
    const next = make({ findGame: true });
    expect(keepOmitted(make({ pickUp: true }), next)).toEqual(next);
    expect(keptNotice(make({ pickUp: true }), next)).toBe('');
  });

  it('「設定に無い」と false は、変えていない扱いにする', () => {
    expect(sameConfig(make(), make({ pickUp: false }))).toBe(true);
    expect(sameConfig(make(), make({ pickUp: true }))).toBe(false);
  });
});

describe('手に取って見るページ（R8）', () => {
  it('操作説明に、手に取れることを書く。効かないときは書かない', () => {
    const text = (config: Ar360Config) =>
      new DOMParser()
        .parseFromString(renderAr360Page(config), 'text/html')
        .querySelector('#start .small')?.textContent;
    const sentence = '物をタップすると、手に取って、なぞって回しながら見られます。';
    expect(text(make({ pickUp: true }))).toContain(sentence);
    for (const off of [make(), make({ pickUp: false }), make({ pickUp: true, findGame: true })]) {
      expect(text(off)).not.toContain(sentence);
    }
  });
});
