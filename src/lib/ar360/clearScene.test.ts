import { describe, expect, it, vi } from 'vitest';
import { createSceneChange } from '../../../runtime/ar360.js';
import { editConfig } from '../../../test/editConfig';
import { type Ar360Config, keepOmitted, keptNotice, parseAr360Config } from './config';
import { sameConfig } from './editing';
import { renderAr360Page } from './page';

type Features = Partial<Ar360Config['features']>;
const cave: Ar360Config['background'] = { type: 'scene', scene: 'pirate-cave' };
const beach: Ar360Config['background'] = { type: 'scene', scene: 'beach-day' };
function game(features: Features = {}, background = cave): Ar360Config {
  return {
    ...editConfig,
    background,
    features: { ...editConfig.features, findGame: true, ...features },
  };
}
const toBeach = game({ clearScene: 'beach-day' });

describe('全部見つけたときの景色の設定（find-game-clear-scene.md の R1・R2・R9）', () => {
  it('用意した景色か none だけを受け付け、見つけるゲームが OFF でも断らない', () => {
    for (const config of [
      toBeach,
      game({ clearScene: 'none' }),
      game({ clearScene: 'beach-day', findGame: false }),
      game({ clearScene: 'beach-day' }, { type: 'image', file: 'image-1.jpg' }),
    ]) {
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
    const unknown = { ...game(), features: { ...game().features, clearScene: 'moon-base' } };
    expect(parseAr360Config(unknown)).toEqual({
      ok: false,
      errors: [expect.stringMatching(/^features\.clearScene: /)],
    });
  });

  it('背景と同じ景色は断る。見つけるゲームが OFF なら効かないので断らない', () => {
    expect(parseAr360Config(game({ clearScene: 'beach-day' }, beach))).toEqual({
      ok: false,
      errors: [
        'features.clearScene: 背景と同じ景色です。変わったことが分かるように別の景色にするか、変えないなら "none" にしてください',
      ],
    });
    const off = game({ clearScene: 'beach-day', findGame: false }, beach);
    expect(parseAr360Config(off)).toEqual({ ok: true, config: off });
  });

  it('省いた書き出しでは前の値を残し、やめ方を伝える', () => {
    expect(keepOmitted(toBeach, game())).toEqual(toBeach);
    expect(keptNotice(toBeach, game())).toBe(
      'features.clearScene（beach-day）は書かれていなかったので、前の値を残しました。全部見つけても景色を変えないときは features.clearScene に "none" を書いてください。',
    );
  });

  it('書いた値はそのまま使い、前が「変えない」なら伝えない', () => {
    const none = game({ clearScene: 'none' });
    expect(keepOmitted(toBeach, none)).toEqual(none);
    expect(keptNotice(toBeach, none)).toBe('');
    expect(keptNotice(none, game())).toBe('');
    expect(keepOmitted(game(), game())).toEqual(game());
  });

  it('背景を別の景色・アップロードした画像に変えても残す', () => {
    const image: Ar360Config['background'] = { type: 'image', file: 'image-1.jpg' };
    for (const background of [{ type: 'scene', scene: 'city-night' } as const, image]) {
      expect(keepOmitted(toBeach, game({}, background)).features.clearScene).toBe('beach-day');
    }
  });

  it('見つけるゲームを OFF にした書き出しでは引き継がない', () => {
    const next = game({ findGame: false });
    expect(keepOmitted(toBeach, next)).toEqual(next);
    expect(keptNotice(toBeach, next)).toBe('');
  });

  it('背景を同じ景色にした書き出しでは引き継がず、変わらなくなったことを伝える', () => {
    const next = game({}, beach);
    const dropped =
      '背景が、全部見つけたときの景色（beach-day）と同じになったので、features.clearScene は引き継がず、全部見つけても景色は変わりません。変えるときは features.clearScene に別の景色を書いてください。';
    expect(keepOmitted(toBeach, next)).toEqual(next);
    expect(keptNotice(toBeach, next)).toBe(dropped);
    // ほかに引き継いだものの文にも続ける
    const named = game({ clearScene: 'beach-day', hideNames: true });
    expect(keptNotice(named, next)).toMatch(/^features\.hideNames（true）は書かれていなかった/);
    expect(keptNotice(named, next).endsWith(dropped)).toBe(true);
    // 自分で「変えない」と書いた・前から変えないなら伝えない
    expect(keptNotice(toBeach, game({ clearScene: 'none' }, beach))).toBe('');
    expect(keptNotice(game({ clearScene: 'none' }), next)).toBe('');
  });

  it('「設定に無い」と none は、変えていない扱いにする', () => {
    expect(sameConfig(game(), game({ clearScene: 'none' }))).toBe(true);
    expect(sameConfig(game(), toBeach)).toBe(false);
  });
});

describe('ページに渡す、変わった後の景色（R1・R7）', () => {
  const passed = (config: Ar360Config) => {
    const page = new DOMParser().parseFromString(renderAr360Page(config), 'text/html');
    const { clearPanorama, clearPanoramaPreview } = JSON.parse(
      page.getElementById('ar-config')?.textContent ?? '',
    );
    return [clearPanorama, clearPanoramaPreview];
  };

  it('効くときだけ、元の画像と粗い景色の名前を渡す', () => {
    expect(passed(toBeach)).toEqual(['scene-beach-day.jpg', 'scene-beach-day-preview.jpg']);
    for (const config of [
      game(),
      game({ clearScene: 'none' }),
      game({ clearScene: 'beach-day', findGame: false }),
    ]) {
      expect(passed(config)).toEqual([undefined, undefined]);
    }
  });
});

type Texture = { name: string; dispose: () => void };
const texture = (name: string) => ({ name, dispose: vi.fn() });

/** 球に出ている画像と明るさを控える */
function sceneChange({ instant = false } = {}) {
  const view = { shown: null as string | null, brightness: 1 };
  const change = createSceneChange({
    show: (tex: Texture | null) => {
      view.shown = tex?.name ?? null;
    },
    light: (brightness: number) => {
      view.brightness = brightness;
    },
    instant,
  });
  return { view, change };
}

describe('景色の切り替え（R3〜R5）', () => {
  it('始めの景色は届いたらすぐ出し、粗い景色は捨てる', () => {
    const { view, change } = sceneChange();
    const rough = texture('rough');
    change.arrive('base', rough);
    expect(view.shown).toBe('rough');
    change.arrive('base', texture('cave'));
    expect(view).toEqual({ shown: 'cave', brightness: 1 });
    expect(rough.dispose).toHaveBeenCalledTimes(1);
  });

  it('全部見つけるまでは変えず、見つけたら 0.6 秒で暗くして替え、0.9 秒で明るくする', () => {
    const { view, change } = sceneChange();
    const base = texture('cave');
    change.arrive('base', base);
    change.arrive('clear', texture('beach'));
    change.update(10);
    expect(view).toEqual({ shown: 'cave', brightness: 1 });
    change.clear();
    change.update(0.3);
    expect(view.shown).toBe('cave');
    expect(view.brightness).toBeCloseTo(0.5);
    expect(base.dispose).not.toHaveBeenCalled();
    change.update(0.3);
    expect(view.shown).toBe('beach');
    expect(view.brightness).toBeCloseTo(0);
    expect(base.dispose).toHaveBeenCalledTimes(1);
    change.update(0.45);
    expect(view.brightness).toBeCloseTo(0.5);
    change.update(0.5);
    expect(view).toEqual({ shown: 'beach', brightness: 1 });
    // 終わった後は明るさを触らない
    view.brightness = 0.2;
    change.update(1);
    expect(view.brightness).toBe(0.2);
  });

  it('端末の「視差効果を減らす」では、暗くせずにすぐ替える', () => {
    const { view, change } = sceneChange({ instant: true });
    change.arrive('base', texture('cave'));
    change.arrive('clear', texture('beach'));
    change.clear();
    expect(view).toEqual({ shown: 'beach', brightness: 1 });
  });

  it('全部見つけたときに届いていなければ、届いてから替え、元の画像が届いたら差し替える', () => {
    const { view, change } = sceneChange();
    change.arrive('base', texture('cave'));
    change.clear();
    change.update(5);
    expect(view).toEqual({ shown: 'cave', brightness: 1 });
    const rough = texture('rough beach');
    change.arrive('clear', rough);
    change.update(0.6);
    expect(view.shown).toBe('rough beach');
    change.update(0.9);
    change.arrive('clear', texture('beach'));
    expect(view).toEqual({ shown: 'beach', brightness: 1 });
    expect(rough.dispose).toHaveBeenCalledTimes(1);
  });

  it('暗くなる途中で元の画像が届いたら、暗くし直さず、届いた方に替える', () => {
    const { view, change } = sceneChange();
    change.arrive('base', texture('cave'));
    change.arrive('clear', texture('rough beach'));
    change.clear();
    change.update(0.3);
    change.arrive('clear', texture('beach'));
    expect(view.shown).toBe('cave');
    change.update(0.3);
    expect(view.shown).toBe('beach');
  });

  it('遊び直すと、途中でも始めの景色と明るさに戻り、後から変わらない。また全部見つけると変わる', () => {
    const { view, change } = sceneChange();
    change.arrive('base', texture('cave'));
    const beachTexture = texture('beach');
    change.arrive('clear', beachTexture);
    change.clear();
    change.update(0.3);
    change.reset();
    change.update(5);
    expect(view).toEqual({ shown: 'cave', brightness: 1 });
    expect(beachTexture.dispose).not.toHaveBeenCalled();
    change.clear();
    change.update(0.6);
    expect(view.shown).toBe('beach');
    change.reset();
    expect(view).toEqual({ shown: 'cave', brightness: 1 });
    expect(beachTexture.dispose).toHaveBeenCalledTimes(1);
    change.clear();
    change.update(0.6);
    expect(view.shown).toBe('beach');
  });

  it('始めの景色を読めていなくても変わり、遊び直すと画像なしに戻る', () => {
    const { view, change } = sceneChange({ instant: true });
    change.arrive('clear', texture('beach'));
    change.clear();
    expect(view.shown).toBe('beach');
    change.reset();
    expect(view.shown).toBeNull();
  });

  it('変わった後に始めの景色が届いても、出さずに取っておく', () => {
    const { view, change } = sceneChange({ instant: true });
    change.arrive('clear', texture('beach'));
    change.clear();
    change.arrive('base', texture('cave'));
    expect(view.shown).toBe('beach');
    change.reset();
    expect(view.shown).toBe('cave');
  });
});
