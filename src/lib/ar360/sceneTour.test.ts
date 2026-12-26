import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSceneTour, createTourGuide } from '../../../runtime/scenery-tour.js';
import { editConfig } from '../../../test/editConfig';
import { type Ar360Config, keepOmitted, keptNotice, parseAr360Config } from './config';
import { sameConfig } from './editing';
import { renderAr360Page } from './page';

type Features = Partial<Ar360Config['features']>;
const sakura: Ar360Config['background'] = { type: 'scene', scene: 'sakura-day' };
const upload: Ar360Config['background'] = { type: 'image', file: 'image-1.jpg' };
function make(features: Features = {}, background = sakura): Ar360Config {
  return { ...editConfig, background, features: { ...editConfig.features, ...features } };
}
const tour = make({ sceneTour: ['beach-day', 'underwater-reef'] });

const SAME =
  'features.sceneTour: 同じ景色が 2 つあります。背景とも、ほかの景色とも違う景色にしてください';
const BOTH =
  'features.sceneTour: 全部見つけたときの景色（clearScene）とは一緒に使えません。どちらかをやめてください';

describe('景色めぐりの設定（scene-tour.md の R1・R2）', () => {
  it('用意した景色を 0〜3 個受け付ける。始めの景色はアップロードした画像でもよい', () => {
    for (const config of [
      make(),
      make({ sceneTour: [] }),
      tour,
      make({ sceneTour: ['beach-day', 'underwater-reef', 'city-night'] }),
      make({ sceneTour: ['sakura-day'] }, upload),
    ]) {
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
  });

  it('4 個・無い景色は断る', () => {
    const four = make({ sceneTour: ['beach-day', 'underwater-reef', 'city-night', 'classroom'] });
    expect(parseAr360Config(four)).toEqual({
      ok: false,
      errors: ['features.sceneTour: 3 個以下にしてください'],
    });
    const unknown = { ...make(), features: { ...make().features, sceneTour: ['moon-base'] } };
    expect(parseAr360Config(unknown)).toEqual({
      ok: false,
      errors: [expect.stringMatching(/^features\.sceneTour\.0: /)],
    });
  });

  it('同じ景色が 2 つある設定・背景と同じ景色を書いた設定は断る', () => {
    for (const sceneTour of [['beach-day', 'beach-day'], ['sakura-day']] as const) {
      expect(parseAr360Config(make({ sceneTour: [...sceneTour] }))).toEqual({
        ok: false,
        errors: [SAME],
      });
    }
  });

  it('効いている「全部見つけたときの景色」とは一緒に使えない', () => {
    const both = make({ sceneTour: ['beach-day'], clearScene: 'city-night', findGame: true });
    expect(parseAr360Config(both)).toEqual({ ok: false, errors: [BOTH] });
    for (const features of [
      { ...both.features, findGame: false },
      { ...both.features, sceneTour: [] },
      { ...both.features, clearScene: 'none' as const },
    ]) {
      expect(parseAr360Config({ ...both, features }).ok).toBe(true);
    }
  });

  it('「設定に無い」と空の並びは、変えていない扱いにする', () => {
    expect(sameConfig(make(), make({ sceneTour: [] }))).toBe(true);
    expect(sameConfig(make(), tour)).toBe(false);
  });
});

describe('書き忘れた景色めぐりの引き継ぎ（R10）', () => {
  const kept = (names: string) =>
    `features.sceneTour（${names}）は書かれていなかったので、前の値を残しました。景色めぐりをやめるときは features.sceneTour に [] を書いてください。`;

  const CLEAR_DROPPED =
    '景色めぐり（features.sceneTour）があるので、全部見つけたときの景色（features.clearScene）は引き継ぎませんでした。';

  it('省いた書き出しでは前の並びを残し、やめ方を伝える', () => {
    expect(keepOmitted(tour, make())).toEqual(tour);
    expect(keptNotice(tour, make())).toBe(kept('beach-day, underwater-reef'));
  });

  it('書いた値はそのまま使い、前が空なら伝えない', () => {
    const none = make({ sceneTour: [] });
    expect(keepOmitted(tour, none)).toEqual(none);
    expect(keptNotice(tour, none)).toBe('');
    expect(keptNotice(none, make())).toBe('');
    expect(keepOmitted(make(), make())).toEqual(make());
  });

  it('背景に選び直した景色だけを除いて残す', () => {
    const next = make({}, { type: 'scene', scene: 'beach-day' });
    expect(keepOmitted(tour, next).features.sceneTour).toEqual(['underwater-reef']);
    expect(keptNotice(tour, next)).toBe(kept('underwater-reef'));
    expect(keepOmitted(tour, make({}, upload)).features.sceneTour).toEqual([
      'beach-day',
      'underwater-reef',
    ]);
  });

  it('背景を替えて 1 つも残らなければ、無くなったことを伝える', () => {
    const before = make({ sceneTour: ['beach-day'] });
    const next = make({}, { type: 'scene', scene: 'beach-day' });
    expect(keepOmitted(before, next).features.sceneTour).toEqual([]);
    expect(keptNotice(before, next)).toBe(
      '背景が、景色めぐりの景色と同じになったので、景色めぐり（features.sceneTour）は無くなりました。続けるときは features.sceneTour に別の景色を書いてください。',
    );
  });

  it('効く「全部見つけたときの景色」を書いた書き出しでは引き継がず、そのことを伝える', () => {
    const dropped =
      '全部見つけたときの景色を書いたので、景色めぐり（features.sceneTour）は引き継ぎませんでした。';
    const next = make({ findGame: true, clearScene: 'city-night' });
    expect(keepOmitted(tour, next)).toEqual(next);
    expect(keptNotice(tour, next)).toBe(dropped);
    // 前から無い・自分で空と書いたなら伝えない
    expect(keptNotice(make({ findGame: true }), next)).toBe('');
    expect(keptNotice(tour, make({ ...next.features, sceneTour: [] }))).toBe('');
  });

  it('景色めぐりを書いた書き出しでは、省いた「全部見つけたときの景色」を引き継がない', () => {
    const before = make({ findGame: true, clearScene: 'city-night' });
    const next = make({ findGame: true, sceneTour: ['beach-day'] });
    expect(keepOmitted(before, next)).toEqual(next);
    expect(keptNotice(before, next)).toBe(CLEAR_DROPPED);
    const none = make({ findGame: true, sceneTour: [] });
    expect(keepOmitted(before, none).features.clearScene).toBe('city-night');
  });

  it('見つけるゲームを ON にしただけの書き出しでは、効いていた景色めぐりだけを残す', () => {
    // 見つけるゲームが OFF の間は clearScene が効かないので、両方を書いた設定がある
    const before = make({ sceneTour: ['beach-day'], clearScene: 'city-night' });
    const next = make({ findGame: true });
    const result = keepOmitted(before, next);
    expect(result).toEqual(make({ findGame: true, sceneTour: ['beach-day'] }));
    expect(parseAr360Config(result).ok).toBe(true);
    expect(keptNotice(before, next)).toBe(`${kept('beach-day')}${CLEAR_DROPPED}`);
  });
});

describe('ページの景色めぐり（R3・R7・R8）', () => {
  const open = (config: Ar360Config) => {
    const page = new DOMParser().parseFromString(renderAr360Page(config), 'text/html');
    return { page, passed: JSON.parse(page.getElementById('ar-config')?.textContent ?? '').tour };
  };
  const HOW = '画面の下の「‹」「›」を押すと、ほかの景色に移れます。';
  const withHowTo = (config: Ar360Config): Ar360Config => ({
    ...config,
    lp: { ...config.lp, blocks: [{ type: 'howTo' }, { type: 'button', text: '始める' }] },
  });

  it('下の帯に、前・次のボタンと、始めの景色の名前と数を出し、景色の画像の名前を渡す', () => {
    const { page, passed } = open(withHowTo(tour));
    const bar = page.querySelector('.hud-bottom .scene-tour');
    expect(
      [...(bar?.querySelectorAll('button') ?? [])].map(
        (b) => b.ariaLabel ?? b.getAttribute('aria-label'),
      ),
    ).toEqual(['前の景色', '次の景色']);
    expect(page.getElementById('sceneName')?.textContent).toBe('桜並木 1 / 3');
    expect(passed).toEqual([
      { name: '桜並木' },
      {
        name: '昼の海辺',
        panorama: 'scene-beach-day.jpg',
        panoramaPreview: 'scene-beach-day-preview.jpg',
      },
      {
        name: '海の中',
        panorama: 'scene-underwater-reef.jpg',
        panoramaPreview: 'scene-underwater-reef-preview.jpg',
      },
    ]);
    const more = [...page.querySelectorAll('details')].find((d) =>
      d.querySelector('summary')?.textContent?.includes('パソコンでの操作・拡大など'),
    );
    expect(more?.textContent).toContain(HOW);
  });

  it('始めの景色がアップロードした画像なら「はじめの景色」と出す', () => {
    const { page } = open(make({ sceneTour: ['beach-day'] }, upload));
    expect(page.getElementById('sceneName')?.textContent).toBe('はじめの景色 1 / 2');
  });

  it('景色めぐりが無ければ、帯も説明も出さない', () => {
    for (const config of [make(), make({ sceneTour: [] })]) {
      const { page, passed } = open(withHowTo(config));
      expect(page.querySelector('.scene-tour')).toBeNull();
      expect(page.body.textContent).not.toContain(HOW);
      expect(passed).toBeUndefined();
    }
  });
});

type Texture = { name: string; dispose: () => void };
type Kind = 'rough' | 'fine';

/** 景色 0・1・2 をめぐる。頼まれた画像は、テストから届ける・失敗させる */
function start({ instant = false } = {}) {
  const pending = new Map<string, { done: (tex: Texture) => void; failed: () => void }>();
  const asked: string[] = [];
  const told: [number, boolean][] = [];
  const byItself: boolean[] = [];
  const view = { shown: null as string | null, brightness: 1, chosen: 0 };
  const lost = vi.fn();
  const scenes = createSceneTour({
    count: 3,
    load: (i: number, kind: Kind, done: (tex: Texture) => void, failed: () => void) => {
      asked.push(`${i}-${kind}`);
      pending.set(`${i}-${kind}`, { done, failed });
    },
    show: (tex: Texture) => {
      view.shown = tex.name;
    },
    light: (brightness: number) => {
      view.brightness = brightness;
    },
    tell: (i: number, noPicture: boolean, auto: boolean) => {
      byItself.push(auto);
      view.chosen = i;
      told.push([i, noPicture]);
    },
    lost,
    instant,
  });
  const arrive = (name: string) => {
    const tex = { name, dispose: vi.fn() };
    pending.get(name)?.done(tex);
    return tex;
  };
  const fail = (name: string) => pending.get(name)?.failed();
  /** 始めの景色と、ほかの粗い景色が届いたところまで進める */
  const ready = () => {
    scenes.begin();
    const base = [arrive('0-rough'), arrive('0-fine')];
    scenes.prepare();
    arrive('1-rough');
    arrive('2-rough');
    asked.length = 0;
    return base;
  };
  return { scenes, view, asked, told, byItself, lost, arrive, fail, ready };
}

describe('景色を替える動き（R3〜R5）', () => {
  it('始めの景色は、粗い画像を出してから元の画像に替える。ほかの景色は、粗い画像だけを先に読む', () => {
    const { scenes, view, asked, arrive } = start();
    scenes.begin();
    expect(asked).toEqual(['0-rough', '0-fine']);
    arrive('0-rough');
    expect(view.shown).toBe('0-rough');
    arrive('0-fine');
    expect(view.shown).toBe('0-fine');
    scenes.prepare();
    expect(asked.slice(2)).toEqual(['1-rough', '2-rough']);
    scenes.update(1);
    expect(view).toEqual({ shown: '0-fine', brightness: 1, chosen: 0 });
  });

  it('粗い画像が後から届いても、元の画像のまま', () => {
    const { scenes, view, arrive } = start();
    scenes.begin();
    arrive('0-fine');
    arrive('0-rough');
    expect(view.shown).toBe('0-fine');
  });

  it('押すと名前がすぐ替わり、0.35 秒で暗くして替え、0.5 秒で明るくする。前の景色の元の画像は手放す', () => {
    const { scenes, view, asked, ready, arrive } = start();
    const [rough, fine] = ready();
    scenes.go(1);
    expect(view).toEqual({ shown: '0-fine', brightness: 1, chosen: 1 });
    expect(asked).toEqual(['1-fine']);
    scenes.update(0.175);
    expect(view.shown).toBe('0-fine');
    expect(view.brightness).toBeCloseTo(0.5);
    scenes.update(0.2);
    expect(view).toEqual({ shown: '1-rough', brightness: 0, chosen: 1 });
    expect(fine?.dispose).toHaveBeenCalledTimes(1);
    expect(rough?.dispose).toHaveBeenCalled();
    arrive('1-fine');
    expect(view.shown).toBe('1-fine');
    scenes.update(0.25);
    expect(view.brightness).toBeCloseTo(0.5);
    scenes.update(0.3);
    expect(view.brightness).toBe(1);
  });

  it('最後の次は最初、最初の前は最後。戻った景色の元の画像は読み直す', () => {
    const { scenes, view, asked, told, ready } = start();
    ready();
    scenes.go(-1);
    expect(view.chosen).toBe(2);
    scenes.update(1);
    expect(view.shown).toBe('2-rough');
    scenes.go(1);
    expect(view.chosen).toBe(0);
    expect(asked).toEqual(['2-fine', '0-fine']);
    expect(told).toEqual([
      [2, false],
      [0, false],
    ]);
    scenes.update(1);
    expect(view.shown).toBe('0-rough');
  });

  it('続けて押すと、途中の景色を見せずに最後に選んだ景色になる。通り過ぎた景色の画像は手放す', () => {
    const { scenes, view, ready, arrive } = start();
    ready();
    scenes.go(1);
    const passed = arrive('1-fine');
    scenes.update(0.1);
    scenes.go(1);
    expect(passed.dispose).toHaveBeenCalledTimes(1);
    scenes.update(0.3);
    expect(view).toMatchObject({ shown: '2-rough', chosen: 2 });
    // 通り過ぎた後に届いた分も手放す
    scenes.go(-1);
    scenes.go(1);
    const late = arrive('1-fine');
    expect(late.dispose).toHaveBeenCalledTimes(1);
    expect(view.shown).toBe('2-rough');
  });

  it('暗くなる途中で戻すと、元の景色のまま明るさが戻る', () => {
    const { scenes, view, ready } = start();
    ready();
    scenes.go(1);
    scenes.update(0.175);
    scenes.go(-1);
    scenes.update(0.25);
    expect(view).toEqual({ shown: '0-fine', brightness: 1, chosen: 0 });
  });

  it('画像がまだ無ければ、暗くせずに待ち、届いてから替える', () => {
    const { scenes, view, arrive, asked, told } = start();
    scenes.begin();
    arrive('0-fine');
    scenes.go(1);
    expect(told).toEqual([[1, true]]);
    expect(asked.slice(2)).toEqual(['1-rough', '1-fine']);
    scenes.update(3);
    expect(view).toEqual({ shown: '0-fine', brightness: 1, chosen: 1 });
    arrive('1-fine');
    scenes.update(0.35);
    expect(view.shown).toBe('1-fine');
  });

  it('どちらの画像も読めなければ、選んだ景色を戻して知らせる。もう一度押すと読み直す', () => {
    const { scenes, view, arrive, fail, lost, asked } = start();
    scenes.begin();
    arrive('0-fine');
    scenes.go(1);
    fail('1-rough');
    expect(lost).not.toHaveBeenCalled();
    fail('1-fine');
    expect(lost).toHaveBeenCalledTimes(1);
    expect(view).toEqual({ shown: '0-fine', brightness: 1, chosen: 0 });
    asked.length = 0;
    scenes.go(1);
    expect(asked).toEqual(['1-rough', '1-fine']);
  });

  it('元の画像だけを読めなければ、粗い景色を見せる', () => {
    const { scenes, view, ready, fail, lost } = start();
    ready();
    scenes.go(1);
    fail('1-fine');
    scenes.update(1);
    expect(view.shown).toBe('1-rough');
    expect(lost).not.toHaveBeenCalled();
  });

  it('粗い画像の無い景色では、離れても元の画像を持っておき、通信が切れても戻れる', () => {
    const { scenes, view, asked, arrive, fail } = start();
    scenes.begin();
    fail('0-rough');
    const fine = arrive('0-fine');
    scenes.prepare();
    arrive('1-rough');
    scenes.go(1);
    scenes.update(1);
    expect(view.shown).toBe('1-rough');
    // 描画のメモリからは下ろす
    expect(fine.dispose).toHaveBeenCalledTimes(1);
    asked.length = 0;
    scenes.go(-1);
    scenes.update(1);
    expect(view.shown).toBe('0-fine');
    expect(asked).toEqual(['0-rough']);
  });

  it('端末の「視差効果を減らす」では、暗くせずにすぐ替える', () => {
    const { scenes, view, ready, arrive } = start({ instant: true });
    ready();
    scenes.go(1);
    expect(view).toEqual({ shown: '1-rough', brightness: 1, chosen: 1 });
    arrive('1-fine');
    expect(view.shown).toBe('1-fine');
    scenes.update(1);
    expect(view.brightness).toBe(1);
  });
});

describe('触らないでいる間に、自動で次の景色へ進む（scene-tour-auto.md の R1・R3・R4）', () => {
  it('次の景色へ進み、最後の次は始めの景色。押したときと区別できるように伝える', () => {
    const { scenes, view, asked, byItself, ready } = start();
    ready();
    const seen: number[] = [];
    for (let i = 0; i < 3; i++) {
      scenes.advance();
      seen.push(view.chosen);
      scenes.update(1);
    }
    expect(seen).toEqual([1, 2, 0]);
    expect(view.shown).toBe('0-rough');
    expect(asked).toEqual(['1-fine', '2-fine', '0-fine']);
    scenes.go(1);
    expect(byItself).toEqual([true, true, true, false]);
  });

  it('届いていない景色は飛ばし、読めなかった画像を読み直しておく。失敗は知らせない', () => {
    const { scenes, view, asked, lost, arrive, fail } = start();
    scenes.begin();
    arrive('0-rough');
    arrive('0-fine');
    scenes.prepare();
    fail('1-rough');
    arrive('2-rough');
    asked.length = 0;
    scenes.advance();
    expect(view.chosen).toBe(2);
    expect(asked).toEqual(['1-rough', '2-fine']);
    fail('1-rough');
    expect(lost).not.toHaveBeenCalled();
    scenes.update(1);
    scenes.advance();
    scenes.update(1);
    arrive('1-rough');
    scenes.advance();
    expect(view.chosen).toBe(1);
  });

  it('1 つも届いていなければ、いまの景色のまま', () => {
    const { scenes, view, told, lost, arrive, fail } = start();
    scenes.begin();
    arrive('0-fine');
    // 先に読む前なら、始めの景色の読み込みの邪魔をしない
    scenes.advance();
    scenes.prepare();
    fail('1-rough');
    fail('2-rough');
    scenes.advance();
    expect(view).toEqual({ shown: '0-fine', brightness: 1, chosen: 0 });
    expect(told).toEqual([]);
    expect(lost).not.toHaveBeenCalled();
  });

  it('先に読む前は、画像を頼まない', () => {
    const { scenes, asked } = start();
    scenes.begin();
    asked.length = 0;
    scenes.advance();
    expect(asked).toEqual([]);
  });

  it('押した景色の画像が届かないまま、だれも触らなくなったら、届いている景色へ進む', () => {
    const { scenes, view, arrive } = start();
    scenes.begin();
    arrive('0-fine');
    scenes.prepare();
    scenes.go(1);
    // ほかに届いている景色が無ければ、見えている景色に戻す
    scenes.advance();
    expect(view.chosen).toBe(0);
    scenes.go(1);
    arrive('2-rough');
    scenes.advance();
    expect(view.chosen).toBe(2);
  });

  it('「‹」で選んだ景色が届かないときも、見えている景色に戻らず、ほかの届いている景色へ進む', () => {
    const { scenes, view, arrive } = start();
    scenes.begin();
    arrive('0-fine');
    scenes.prepare();
    arrive('1-rough');
    scenes.go(-1);
    expect(view.chosen).toBe(2);
    scenes.advance();
    expect(view.chosen).toBe(1);
  });

  it('替わっている途中なら、飛ばさずに待つ', () => {
    const { scenes, view, ready } = start();
    ready();
    scenes.go(1);
    scenes.update(0.1);
    scenes.advance();
    expect(view.chosen).toBe(1);
  });

  it('始めの景色を 1 枚も読めなかったときも読み直し、届いたら一巡に戻す', () => {
    const { scenes, view, asked, arrive, fail } = start();
    scenes.begin();
    fail('0-rough');
    fail('0-fine');
    scenes.prepare();
    arrive('1-rough');
    arrive('2-rough');
    asked.length = 0;
    scenes.advance();
    scenes.update(1);
    expect(view.chosen).toBe(1);
    expect(asked).toEqual(['0-rough', '0-fine', '1-fine']);
    // 粗い画像の無い景色（アップロードした古い画像など）でも、元の画像で戻れる
    fail('0-rough');
    const fine = arrive('0-fine');
    expect(fine.dispose).not.toHaveBeenCalled();
    scenes.advance();
    scenes.update(1);
    // 戻る前に粗い画像も届いたら、元の画像は手放す
    arrive('0-rough');
    expect(fine.dispose).toHaveBeenCalledTimes(1);
    scenes.advance();
    scenes.update(1);
    expect(view).toMatchObject({ shown: '0-rough', chosen: 0 });
  });
});

describe('景色の読み込みの案内（R5）', () => {
  const LOADING = '景色を読み込んでいます…';
  const BASE_LOST = '360度画像を読み込めませんでした。';
  const SCENE_LOST = '景色を読み込めませんでした。';
  function guide() {
    vi.useFakeTimers();
    const said = { text: LOADING };
    return {
      said,
      guide: createTourGuide((text: string) => {
        said.text = text;
      }),
    };
  }
  afterEach(() => {
    vi.useRealTimers();
  });

  it('始めの景色の粗い画像が出ても、元の画像が届くまでは読み込み中のまま。届いたら消す', () => {
    const { guide: g, said } = guide();
    g.show(0, false);
    expect(said.text).toBe(LOADING);
    g.show(0, true);
    g.settleBase(true);
    expect(said.text).toBe('');
  });

  it('始めの景色を読めなかった文は、始めの景色が見えている間だけ出す', () => {
    const { guide: g, said } = guide();
    g.choose(1, false);
    g.show(1, false);
    expect(said.text).toBe('');
    g.settleBase(false);
    expect(said.text).toBe('');
    g.choose(0, false);
    g.show(0, false);
    expect(said.text).toBe(BASE_LOST);
    g.show(0, true);
    expect(said.text).toBe('');
  });

  it('次の景色が届く前に戻ると、始めの景色を読めなかった文に戻る', () => {
    const { guide: g, said } = guide();
    g.settleBase(false);
    g.choose(1, true);
    expect(said.text).toBe(LOADING);
    g.choose(0, false);
    expect(said.text).toBe(BASE_LOST);
  });

  it('ほかの景色を読めなかった文は 6 秒で消え、暗いままなら始めの景色を読めなかった文に戻る', () => {
    const { guide: g, said } = guide();
    g.settleBase(false);
    g.choose(1, true);
    g.choose(0, false);
    g.lost();
    expect(said.text).toBe(SCENE_LOST);
    vi.advanceTimersByTime(5999);
    expect(said.text).toBe(SCENE_LOST);
    vi.advanceTimersByTime(1);
    expect(said.text).toBe(BASE_LOST);
  });

  it('読めなかった文が出ている間に押すと、すぐ消える', () => {
    const { guide: g, said } = guide();
    g.settleBase(true);
    g.lost();
    g.choose(0, false);
    expect(said.text).toBe('');
    g.lost();
    vi.advanceTimersByTime(3000);
    g.lost();
    vi.advanceTimersByTime(3000);
    expect(said.text).toBe(SCENE_LOST);
    vi.advanceTimersByTime(3000);
    expect(said.text).toBe('');
  });

  it('次の景色を待つ間に、見えている景色の画像が届いても、読み込み中のまま', () => {
    const { guide: g, said } = guide();
    g.show(0, false);
    g.choose(1, true);
    g.show(0, true);
    g.settleBase(true);
    expect(said.text).toBe(LOADING);
    g.show(1, false);
    expect(said.text).toBe('');
  });

  it('文が変わらなければ伝えない（ほかの知らせを消さない）', () => {
    const say = vi.fn();
    const g = createTourGuide(say);
    g.settleBase(true);
    g.choose(1, false);
    g.show(1, false);
    g.show(1, true);
    expect(say.mock.calls).toEqual([['']]);
  });
});
