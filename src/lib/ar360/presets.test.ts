import { describe, expect, it } from 'vitest';
import { type Ar360Config, PRESET_IDS, type PresetId, parseAr360Config } from './config';
import {
  AMBIENT_DEFAULT_COLORS,
  ambientOf,
  initialKey,
  PRESETS,
  type Preset,
  presetGuide,
} from './presets';

const base: Ar360Config = {
  title: '展示会',
  description: '',
  background: { type: 'scene', scene: 'magic-forest' },
  objects: Array.from({ length: 5 }, () => ({ shape: 'sphere', color: '#FF0000', label: '' })),
  layout: { type: 'ring', distance: 5 },
  features: { findGame: false, spatialAudio: false, fireworks: false, walking: false },
  lp: {
    align: 'center',
    verticalPosition: 'center',
    background: { type: 'solid', color: '#FBF7EF' },
    textColor: '#14213D',
    buttonColor: '#F2A541',
    buttonTextColor: '#14213D',
    font: 'gothic',
    buttonRadius: 'rounded',
    blocks: [{ type: 'button', text: '始める' }],
  },
  ui: {
    compass: 'none',
    viewToggle: 'none',
    sound: 'none',
    recenter: 'none',
    counter: 'none',
    reticle: false,
  },
};

// Claude がプリセットの初期値を当てるときと同じく、機能・並べ方の型・UI だけを変える
function applyPreset(config: Ar360Config, id: PresetId): Ar360Config {
  const p = preset(id);
  const distance = config.layout.type === 'manual' ? 5 : config.layout.distance;
  const layout: Ar360Config['layout'] =
    p.layout === 'scatter' ? { type: 'scatter', distance, seed: 1 } : { type: p.layout, distance };
  return { ...config, preset: id, features: p.features, layout, ui: p.ui };
}

const preset = (id: string) => {
  const found = PRESETS.find((p) => p.id === id);
  if (found === undefined) throw new Error(id);
  return found;
};

describe('PRESETS', () => {
  it('プリセットを設定の値と同じ順で持つ', () => {
    expect(PRESETS.map((p) => p.id)).toEqual([...PRESET_IDS]);
    expect(PRESETS.map((p) => p.label)).toEqual([
      'オブジェクトを飾る',
      '宝探し',
      '季節の風景',
      'お祝い',
      '空の花火',
    ]);
  });

  it.each(PRESET_IDS)('%s は合う目的と元にした事例を持つ', (id) => {
    expect(preset(id).purpose.length).toBeGreaterThan(0);
    expect(preset(id).examples.length).toBeGreaterThan(0);
  });

  // 新しい型かどうかを初期値で見分ける（docs/specs/preset-research.md の R12）
  it('どの 2 つのプリセットも、初期値（機能・並べ方の型・体験中の画面）が同じではない', () => {
    const initials = PRESETS.map(initialKey);
    expect(new Set(initials).size).toBe(PRESETS.length);
  });

  it.each(PRESET_IDS)(
    '%s の元にした事例に URL を書かない（Claude に渡すため、文に写されるおそれがある）',
    (id) => {
      expect(preset(id).examples).not.toMatch(/https?:|www\./);
    },
  );

  it.each(PRESET_IDS)('%s の初期値を当てた設定は検証を通る', (id) => {
    const result = parseAr360Config(applyPreset(base, id));
    expect(result.ok).toBe(true);
  });

  it('オブジェクトを飾る: 機能はすべて OFF・ぐるり一周', () => {
    const next = applyPreset(base, 'showcase');
    expect(next.preset).toBe('showcase');
    expect(next.features).toEqual({
      findGame: false,
      spatialAudio: false,
      fireworks: false,
      walking: false,
      ambient: { type: 'none' },
    });
    expect(next.layout).toEqual({ type: 'ring', distance: 5 });
  });

  it('宝探し: 見つけるゲーム・ばらばら・照準・見つけた数・花火', () => {
    const next = applyPreset(base, 'treasureHunt');
    expect(next.features.findGame).toBe(true);
    expect(next.features.fireworks).toBe(true);
    expect(next.layout.type).toBe('scatter');
    expect(next.ui.reticle).toBe(true);
    expect(next.ui.counter).not.toBe('none');
  });

  it('季節の風景: 雪の演出から始まる', () => {
    expect(applyPreset(base, 'seasonal').features.ambient).toEqual({
      type: 'snow',
      colors: AMBIENT_DEFAULT_COLORS.snow,
      amount: 'normal',
    });
  });

  it('お祝い: 紙吹雪・花火・立体音響', () => {
    const next = applyPreset(base, 'celebration');
    expect(next.features).toMatchObject({
      fireworks: true,
      spatialAudio: true,
      ambient: { type: 'confetti', colors: AMBIENT_DEFAULT_COLORS.confetti, amount: 'normal' },
    });
    expect(next.ui.sound).not.toBe('none');
  });

  it('空の花火: 花火だけ ON・正面に集める・音のボタン', () => {
    const next = applyPreset(base, 'skyFireworks');
    expect(next.preset).toBe('skyFireworks');
    expect(next.features).toEqual({
      findGame: false,
      spatialAudio: false,
      fireworks: true,
      walking: false,
      ambient: { type: 'none' },
    });
    expect(next.layout).toEqual({ type: 'front', distance: 5 });
    expect(next.ui).toEqual({
      compass: 'none',
      viewToggle: 'bottom',
      sound: 'bottom',
      recenter: 'bottom',
      counter: 'none',
      reticle: false,
    });
  });

  // 機能はまとめた質問の答えを優先する（ar360 の決定 127）。花火を前提にした指示を無条件に書くと、
  // 機能で花火を選ばなかったときも Claude が花火を ON にする
  it('空の花火の note は、花火を ON にしたときに限った指示にする', () => {
    const note = preset('skyFireworks').note ?? '';
    expect(note.startsWith('花火が ON のときは')).toBe(true);
    expect(note).not.toContain('主役は花火');
    expect(note).toContain('花火が OFF のときは LP の文で花火に触れない');
  });
});

describe('initialKey', () => {
  const celebration = preset('celebration');

  it('キーの順だけが違う初期値を同じとみなす', () => {
    const reordered: Preset = {
      ...celebration,
      id: 'showcase',
      features: {
        ambient: {
          amount: 'normal',
          colors: [...AMBIENT_DEFAULT_COLORS.confetti],
          type: 'confetti',
        },
        walking: false,
        fireworks: true,
        spatialAudio: true,
        findGame: false,
      },
      ui: {
        reticle: false,
        counter: 'none',
        recenter: 'bottom',
        sound: 'bottom',
        viewToggle: 'bottom',
        compass: 'none',
      },
    };
    expect(initialKey(reordered)).toBe(initialKey(celebration));
  });

  it('周囲の演出を省いた初期値を「なし」と同じとみなす', () => {
    const showcase = preset('showcase');
    const { ambient: _omitted, ...withoutAmbient } = showcase.features;
    expect(initialKey({ ...showcase, features: withoutAmbient })).toBe(initialKey(showcase));
  });

  it('機能・並べ方の型・体験中の画面のどれかが違えば別とみなす', () => {
    expect(initialKey({ ...celebration, layout: 'front' })).not.toBe(initialKey(celebration));
    expect(
      initialKey({ ...celebration, features: { ...celebration.features, walking: true } }),
    ).not.toBe(initialKey(celebration));
    expect(initialKey({ ...celebration, ui: { ...celebration.ui, compass: 'top' } })).not.toBe(
      initialKey(celebration),
    );
  });

  it('周囲の演出の色の大文字・小文字の違いは同じとみなす', () => {
    const lower: Preset = {
      ...celebration,
      features: {
        ...celebration.features,
        ambient: { type: 'confetti', colors: ['#ff4a53', '#4a8fff', '#ffd23f'], amount: 'normal' },
      },
    };
    expect(initialKey(lower)).toBe(initialKey(celebration));
  });

  it('周囲の演出の種類・色・量だけが違っても別とみなす', () => {
    const withAmbient = (ambient: NonNullable<Preset['features']['ambient']>): Preset => ({
      ...celebration,
      features: { ...celebration.features, ambient },
    });
    expect(initialKey(withAmbient(ambientOf('snow')))).not.toBe(initialKey(celebration));
    expect(
      initialKey(
        withAmbient({ type: 'confetti', colors: AMBIENT_DEFAULT_COLORS.confetti, amount: 'many' }),
      ),
    ).not.toBe(initialKey(celebration));
    expect(
      initialKey(withAmbient({ type: 'confetti', colors: ['#000000'], amount: 'normal' })),
    ).not.toBe(initialKey(celebration));
  });

  it('合う目的・元にした事例・note の違いは見ない', () => {
    expect(
      initialKey({ ...celebration, purpose: '別の目的', examples: '別の事例', note: undefined }),
    ).toBe(initialKey(celebration));
  });
});

describe('AMBIENT_DEFAULT_COLORS', () => {
  it('種類ごとに 1〜3 色の既定の色を持つ', () => {
    expect(AMBIENT_DEFAULT_COLORS).toEqual({
      snow: ['#FFFFFF'],
      petals: ['#FFB7C5', '#FFD9E2'],
      confetti: ['#FF4A53', '#4A8FFF', '#FFD23F'],
      sparkle: ['#FFF4C2', '#9FE7FF'],
      bubbles: ['#BDEBFF', '#FFD1F0', '#FFFFFF'],
      hearts: ['#FF5C8A', '#FF9EBB'],
      leaves: ['#D9452B', '#F2994A', '#C9A227'],
      notes: ['#FFFFFF', '#FFD54A', '#7FD6FF'],
      stars: ['#FFD84D', '#FFFFFF'],
      rain: ['#C8D8E8'],
      lanterns: ['#FFB347', '#FF8C42', '#FFD27F'],
      butterflies: ['#FFA03C', '#4FB3FF', '#FFE27A'],
      fireflies: ['#D8FF5C', '#A8F06A', '#FFF07A'],
      shootingStars: ['#FFFFFF', '#BFE3FF', '#FFE9B0'],
      rosePetals: ['#C8193C', '#E8607F', '#F9C6D0'],
      feathers: ['#FFFFFF', '#F6EEDF', '#DCE9F7'],
      balloons: ['#E8384F', '#FFC93C', '#2F6FED'],
    });
  });
});

describe('ambientOf', () => {
  it('既定の色の写しと量「ふつう」を返す（写しを変えても既定は変わらない）', () => {
    const ambient = ambientOf('petals');
    expect(ambient).toEqual({ type: 'petals', colors: ['#FFB7C5', '#FFD9E2'], amount: 'normal' });
    if (ambient.type !== 'none') ambient.colors.push('#000000');
    expect(AMBIENT_DEFAULT_COLORS.petals).toEqual(['#FFB7C5', '#FFD9E2']);
  });
});

describe('presetGuide', () => {
  it('Claude に渡す説明に、各プリセットの値・名前・目的・事例・初期値を入れる', () => {
    const guide = presetGuide();
    for (const p of PRESETS) {
      expect(guide).toContain(`${p.id}（${p.label}）`);
      expect(guide).toContain(p.purpose);
      expect(guide).toContain(p.examples);
    }
    for (const p of PRESETS) {
      if (p.note !== undefined) expect(guide).toContain(p.note);
    }
    expect(guide).toContain(
      '季節を聞き、冬は snow・春は petals・夏は bubbles・秋は leaves・季節を決めないときは sparkle にする',
    );
    expect(guide).toContain('行事は季節に読み替える（クリスマスは冬）');
    expect(guide).toContain('雪・桜・シャボン玉・落ち葉などが周りを満たす');
  });
});
