import { describe, expect, it, vi } from 'vitest';
import { createFindHint, nearestInView } from '../../../runtime/find-hint.js';
import { editConfig } from '../../../test/editConfig';
import { type Ar360Config, keepOmitted, keptNotice, parseAr360Config } from './config';
import { sameConfig } from './editing';

const base = editConfig.objects[0] as Ar360Config['objects'][number];
const objects = ['入口', '展示室', '庭'].map((label) => ({ ...base, label }));
function game(
  features: Partial<Ar360Config['features']> = {},
  patch: Partial<Ar360Config> = {},
): Ar360Config {
  return {
    ...editConfig,
    objects,
    ...patch,
    features: { ...editConfig.features, findGame: true, ...features },
  };
}
const DECOYS = { objects: objects.map((o, i) => (i === 1 ? { ...o, decoy: true } : o)) };

describe('ヒントを出す設定（find-game-hint.md の R1・R7・R8）', () => {
  it('真偽値だけを受け付け、効かない設定（見つけるゲーム OFF・はずれあり）でも断らない', () => {
    for (const config of [
      game({ findHint: true }),
      game({ findHint: false }),
      game({ findHint: true, findGame: false }),
      game({ findHint: true }, DECOYS),
    ]) {
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
    const yes = { ...game(), features: { ...game().features, findHint: 'yes' } };
    expect(parseAr360Config(yes)).toEqual({
      ok: false,
      errors: ['features.findHint: boolean にしてください'],
    });
  });

  it('省いた書き出しでは前の値を残し、やめ方を伝える', () => {
    const on = game({ findHint: true });
    expect(keepOmitted(on, game())).toEqual(on);
    expect(keptNotice(on, game())).toBe(
      'features.findHint（true）は書かれていなかったので、前の値を残しました。見つからないときのヒントをやめるときは features.findHint に false を書いてください。',
    );
  });

  it('書いた値はそのまま使い、前が OFF なら伝えない', () => {
    const on = game({ findHint: true });
    const off = game({ findHint: false });
    expect(keepOmitted(on, off)).toEqual(off);
    expect(keptNotice(on, off)).toBe('');
    expect(keptNotice(off, game())).toBe('');
    expect(keptNotice(game(), game())).toBe('');
  });

  it('見つけるゲームを OFF にした・はずれを混ぜた書き出しでは引き継がない', () => {
    for (const next of [game({ findGame: false }), game({}, DECOYS)]) {
      expect(keepOmitted(game({ findHint: true }), next)).toEqual(next);
      expect(keptNotice(game({ findHint: true }), next)).toBe('');
    }
  });

  it('「設定に無い」と false は、変えていない扱いにする', () => {
    expect(sameConfig(game(), game({ findHint: false }))).toBe(true);
    expect(sameConfig(game(), game({ findHint: true }))).toBe(false);
  });
});

describe('いま見ている向きにいちばん近い物（R3）', () => {
  const at = (deg: number, height = 0, distance = 4) => {
    const rad = (deg * Math.PI) / 180;
    return { deg, at: { x: Math.sin(rad) * distance, y: height, z: -Math.cos(rad) * distance } };
  };
  const toward = (deg: number) => {
    const { x, z } = at(deg, 0, 1).at;
    return { x, y: 0, z };
  };

  it('距離ではなく向きで選び、真後ろ（180 度）をまたいでも近いほうを選ぶ', () => {
    expect(nearestInView(toward(0), [at(100, 0, 1), at(-60, 0, 9)])?.deg).toBe(-60);
    expect(nearestInView(toward(170), [at(100), at(-150)])?.deg).toBe(-150);
  });

  it('高さの違いも見る', () => {
    expect(nearestInView(toward(0), [at(20, 8), at(40)])?.deg).toBe(40);
  });

  it('物が無ければ null。体験する人と同じ所にある物でも壊れない', () => {
    expect(nearestInView(toward(0), [])).toBeNull();
    const here = { at: { x: 0, y: 0, z: 0 } };
    expect(nearestInView(toward(0), [here])).toBe(here);
  });
});

describe('ヒントの出し方（R2〜R5）', () => {
  const FRAME = 1 / 50;
  const OUT = 'まだ見つけていない物は、矢印の先です';
  const IN = 'まだ見つけていない物は、画面の中です';
  function setup(ordered = false) {
    const state = { visible: false, item: { id: 1 } as { id: number } | null };
    const point = vi.fn((_item: unknown) => state.visible);
    const pick = vi.fn(() => state.item);
    const hint = createFindHint({ pick, point, ordered });
    const wait = (seconds: number, busy = false) => {
      let text = '';
      for (let i = 0; i < Math.round(seconds / FRAME); i++) text = hint.step(FRAME, busy);
      return text;
    };
    return { state, point, pick, hint, wait };
  }

  it('20 秒までは出さず、過ぎると矢印と文を出し、見つけるまで同じ物を指し続ける', () => {
    const { state, point, pick, wait } = setup();
    expect(wait(19.9)).toBe('');
    expect(point).not.toHaveBeenCalled();
    expect(wait(0.2)).toBe(OUT);
    const first = state.item;
    state.item = { id: 2 };
    expect(wait(30)).toBe(OUT);
    expect(pick).toHaveBeenCalledTimes(1);
    expect(point).toHaveBeenLastCalledWith(first);
  });

  it('画面の中に入って 0.5 秒たつと文を替え、外れると戻す。端で揺れている間は替えない', () => {
    const { state, wait } = setup();
    wait(20.1);
    state.visible = true;
    expect(wait(0.4)).toBe(OUT);
    state.visible = false;
    wait(0.1);
    state.visible = true;
    expect(wait(0.4)).toBe(OUT);
    expect(wait(0.2)).toBe(IN);
    state.visible = false;
    expect(wait(0.4)).toBe(IN);
    expect(wait(0.2)).toBe(OUT);
  });

  it('出ている間に隠す（説明を読んでいる）と、矢印も文も消え、戻すと同じ物を指す（find-game-info.md の R5）', () => {
    const { state, point, pick, hint, wait } = setup();
    const first = state.item;
    expect(wait(20.1)).toBe(OUT);
    expect(hint.step(FRAME, true, true)).toBe('');
    expect(point).toHaveBeenLastCalledWith(null);
    expect(hint.step(FRAME, false, false)).toBe(OUT);
    expect(point).toHaveBeenLastCalledWith(first);
    expect(pick).toHaveBeenCalledTimes(1);
  });

  it('始めから画面の中にあれば、始めから「画面の中」と出す', () => {
    const { state, wait } = setup();
    state.visible = true;
    expect(wait(20.1)).toBe(IN);
  });

  // 行数が変わると、見える所の下の端（案内の上の端）が動き、物が入ったり外れたりを繰り返す
  it('「矢印の先」と「画面の中」の文は、替わっても行数が変わらないように同じ字数にする', () => {
    for (const ordered of [false, true]) {
      const { state, wait } = setup(ordered);
      const out = wait(20.1);
      state.visible = true;
      const inside = wait(1);
      expect(inside).not.toBe(out);
      expect(inside).toHaveLength(out.length);
    }
  });

  it('決めた順番のゲームでは「次に見つける物」と出す', () => {
    const { state, wait } = setup(true);
    expect(wait(20.1)).toBe('次に見つける物は、矢印の先です');
    state.visible = true;
    expect(wait(1)).toBe('次に見つける物は、画面の中です');
  });

  it('見つける（reset）と、矢印と文を消して 20 秒数え直し、次の物を選び直す', () => {
    const { state, point, hint, wait } = setup();
    wait(20.1);
    hint.reset();
    expect(point).toHaveBeenLastCalledWith(null);
    state.item = { id: 2 };
    expect(wait(19.9)).toBe('');
    expect(wait(0.2)).toBe(OUT);
    expect(point).toHaveBeenLastCalledWith({ id: 2 });
  });

  it('出る前に見つけたときは、数え直すだけで矢印に触らない', () => {
    const { point, hint, wait } = setup();
    wait(15);
    hint.reset();
    expect(wait(15)).toBe('');
    expect(point).not.toHaveBeenCalled();
  });

  it('一覧や写真を見ている間は数えない。出ているヒントは、見回せるので向きを直し続ける', () => {
    const { state, wait } = setup();
    wait(10);
    expect(wait(60, true)).toBe('');
    expect(wait(9.9)).toBe('');
    expect(wait(0.2)).toBe(OUT);
    state.visible = true;
    expect(wait(1, true)).toBe(IN);
  });

  it('残りの物が無ければ出さない', () => {
    const { state, point, wait } = setup();
    state.item = null;
    expect(wait(30)).toBe('');
    expect(point).not.toHaveBeenCalled();
  });
});
