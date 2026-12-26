import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { ArConfig } from '../ar/config';
import type { Ar360Config, LpBlock } from '../ar360/config';
import {
  addObject,
  moveBlock,
  moveObject,
  placeObjectAt,
  removeObject,
  reorderObject,
  setLayoutType,
  transformObject,
} from '../ar360/editing';
import { type PartTransform, transformPart } from '../imageTracking/editing';
import {
  canRedo,
  canUndo,
  changePlace,
  type EditAction,
  type EditHistory,
  editHistory,
  historyKey,
  startHistory,
} from './editHistory';

const start = (config: ArConfig = editConfig) => startHistory<string | null>(config, null);
const run = (history: EditHistory<string | null>, ...actions: EditAction<string | null>[]) =>
  actions.reduce(editHistory, history);
const change = (config: ArConfig, at = 0) => ({ type: 'change', config, at }) as const;
const select = (selection: string | null) => ({ type: 'select', selection }) as const;
const undo = { type: 'undo' } as const;
const redo = { type: 'redo' } as const;

const title = (text: string): ArConfig => ({ ...editConfig, title: text });
const lp = (patch: Partial<Ar360Config['lp']>, from: Ar360Config = editConfig): Ar360Config => ({
  ...from,
  lp: { ...from.lp, ...patch },
});

const ambient = (type: 'snow' | 'petals', ...more: string[]): Ar360Config => ({
  ...editConfig,
  features: {
    ...editConfig.features,
    ambient: { type, colors: ['#FFFFFF', ...more], amount: 'few' },
  },
});

describe('changePlace（続けて直した分をまとめる目印）', () => {
  it('文字・数・色・選択肢を 1 つ直したら、その欄の場所', () => {
    expect(changePlace(editConfig, title('星'))).toBe('title');
    expect(changePlace(editConfig, lp({ align: 'left' }))).toBe('lp.align');
    const blocks = editConfig.lp.blocks.map((b, i) =>
      i === 0 ? { ...b, text: '星の森' } : b,
    ) as Ar360Config['lp']['blocks'];
    expect(changePlace(editConfig, lp({ blocks }))).toBe('lp.blocks.0.text');
  });

  it('箇条書きは、行を増やしても・どの行を直しても 1 つの欄', () => {
    const list = (...items: string[]) =>
      lp({ blocks: [{ type: 'list', items }, ...editConfig.lp.blocks] });
    const place = 'lp.blocks.0.items';
    expect(changePlace(list('一'), list('一', ''))).toBe(place);
    expect(changePlace(list('一', ''), list('一', '二'))).toBe(place);
    expect(changePlace(list('一', '二'), list('三', '二'))).toBe(place);
  });

  it('よくある質問は、組ごと・質問と答えごとに別の欄。組を足す・消すはまとめない（lp-faq.md の R4）', () => {
    const faq = (...pairs: [string, string][]) =>
      lp({
        blocks: [
          { type: 'faq', questions: pairs.map(([question, answer]) => ({ question, answer })) },
          ...editConfig.lp.blocks,
        ],
      });
    const base = faq(['一', 'あ'], ['二', 'い']);
    expect(changePlace(base, faq(['壱', 'あ'], ['二', 'い']))).toBe(
      'lp.blocks.0.questions.0.question',
    );
    expect(changePlace(base, faq(['一', 'ア'], ['二', 'い']))).toBe(
      'lp.blocks.0.questions.0.answer',
    );
    expect(changePlace(base, faq(['一', 'あ'], ['弐', 'い']))).toBe(
      'lp.blocks.0.questions.1.question',
    );
    expect(changePlace(base, faq(['二', 'い']))).toBeNull();
    expect(changePlace(faq(['二', 'い']), base)).toBeNull();
  });

  it('開催概要は、行ごと・項目と内容ごとに別の欄。行を足す・消すはまとめない（lp-overview.md の R4）', () => {
    const overview = (...pairs: [string, string][]) =>
      lp({
        blocks: [
          { type: 'overview', rows: pairs.map(([label, value]) => ({ label, value })) },
          ...editConfig.lp.blocks,
        ],
      });
    const base = overview(['一', 'あ'], ['二', 'い']);
    expect(changePlace(base, overview(['壱', 'あ'], ['二', 'い']))).toBe(
      'lp.blocks.0.rows.0.label',
    );
    expect(changePlace(base, overview(['一', 'あ'], ['二', 'イ']))).toBe(
      'lp.blocks.0.rows.1.value',
    );
    expect(changePlace(base, overview(['二', 'い']))).toBeNull();
    expect(changePlace(overview(['二', 'い']), base)).toBeNull();
  });

  it('お知らせの枠は、見出し・文・見た目ごとに別の欄（lp-callout.md の R5）', () => {
    const callout = (patch: object = {}) =>
      lp({
        blocks: [
          { type: 'callout', title: '特典', text: '受付で', look: 'line', ...patch },
          ...editConfig.lp.blocks,
        ],
      });
    expect(changePlace(callout(), callout({ title: '来場特典' }))).toBe('lp.blocks.0.title');
    expect(changePlace(callout(), callout({ text: '1 階で' }))).toBe('lp.blocks.0.text');
    expect(changePlace(callout(), callout({ look: 'coupon' }))).toBe('lp.blocks.0.look');
  });

  it('紹介の一覧の印は、文を書き始める・空にするのも文の 1 つの欄で、見た目は別の欄（lp-lineup-badge.md の R4）', () => {
    const badged = (text: string, look = 'filled') =>
      lp({
        blocks: [
          {
            type: 'lineup',
            entries: [
              {
                file: '',
                name: 'カップ',
                sub: '',
                detail: '',
                ...(text !== '' && { badge: { text, look: look as 'filled' } }),
              },
            ],
          },
          ...editConfig.lp.blocks,
        ],
      });
    const place = 'lp.blocks.0.entries.0.badge.text';
    expect(changePlace(badged(''), badged('数'))).toBe(place);
    expect(changePlace(badged('数'), badged('数量'))).toBe(place);
    expect(changePlace(badged('数'), badged(''))).toBe(place);
    expect(changePlace(badged('数'), badged('数', 'line'))).toBe(
      'lp.blocks.0.entries.0.badge.look',
    );
    const typed = run(start(badged('')), change(badged('数'), 0), change(badged('数量'), 500));
    expect(run(typed, undo).present.config).toEqual(badged(''));
    const cleared = run(start(badged('数量')), change(badged('数'), 0), change(badged(''), 500));
    expect(run(cleared, undo).present.config).toEqual(badged('数量'));
  });

  it('流れは、手順ごと・見出しと説明ごとに別の欄。手順を足す・消すはまとめない（lp-steps.md の R4）', () => {
    const steps = (...pairs: [string, string][]) =>
      lp({
        blocks: [
          { type: 'steps', steps: pairs.map(([title, detail]) => ({ title, detail })) },
          ...editConfig.lp.blocks,
        ],
      });
    const base = steps(['一', ''], ['二', 'い']);
    expect(changePlace(base, steps(['壱', ''], ['二', 'い']))).toBe('lp.blocks.0.steps.0.title');
    expect(changePlace(base, steps(['一', ''], ['二', 'イ']))).toBe('lp.blocks.0.steps.1.detail');
    expect(changePlace(base, steps(['一', ''], ['二', 'い'], ['三', '']))).toBeNull();
    expect(changePlace(steps(['一', ''], ['二', 'い'], ['三', '']), base)).toBeNull();
  });

  it('写真の並びは、写真ごとに説明が別の欄。写真を足す・消すはまとめない（lp-photos.md の R4）', () => {
    const photos = (...captions: string[]) =>
      lp({
        blocks: [
          {
            type: 'photos',
            photos: captions.map((caption) => ({ file: 'image-2.png', caption })),
          },
          ...editConfig.lp.blocks,
        ],
      });
    const base = photos('一', '二');
    expect(changePlace(base, photos('一', '弐'))).toBe('lp.blocks.0.photos.1.caption');
    expect(changePlace(base, photos('一', '二', '三'))).toBeNull();
    expect(changePlace(photos('一', '二', '三'), base)).toBeNull();
    // 前後の入れ替えも 1 回ずつ戻す
    expect(changePlace(base, photos('二', '一'))).toBeNull();
  });

  it('見比べる写真は、欄ごとに別の欄。左右の入れ替えはまとめない（lp-compare.md の R5）', () => {
    const block = {
      type: 'compare',
      before: 'image-1.jpg',
      beforeLabel: '昔',
      after: 'image-2.png',
      afterLabel: '今',
      shape: 'wide',
      caption: '',
    } as const;
    const compare = (patch: object) =>
      lp({ blocks: [{ ...block, ...patch } as LpBlock, ...editConfig.lp.blocks] });
    const base = compare({});
    expect(changePlace(base, compare({ beforeLabel: '前' }))).toBe('lp.blocks.0.beforeLabel');
    expect(changePlace(base, compare({ caption: '駅前' }))).toBe('lp.blocks.0.caption');
    expect(changePlace(base, compare({ beforeLabel: '今', afterLabel: '昔' }))).toBeNull();
  });

  it('紹介の一覧は、組ごと・欄ごとに別の欄。写真を外す・組を足す・消す・動かすはまとめない（lp-lineup.md の R4）', () => {
    const entry = (name: string, patch: object = {}) => ({
      file: 'image-1.jpg',
      name,
      sub: '',
      detail: '',
      ...patch,
    });
    const lineup = (...entries: object[]) =>
      lp({ blocks: [{ type: 'lineup', entries } as LpBlock, ...editConfig.lp.blocks] });
    const [one, two] = [entry('一'), entry('二')];
    const base = lineup(one, two);
    for (const patch of [{ name: '弐' }, { sub: '450 円' }, { detail: '深煎り' }]) {
      const [field] = Object.keys(patch);
      expect(changePlace(base, lineup(one, entry('二', patch)))).toBe(
        `lp.blocks.0.entries.1.${field}`,
      );
    }
    const other = lineup(entry('一', { file: 'image-2.png' }), two);
    const none = lineup(entry('一', { file: '' }), two);
    expect(changePlace(base, other)).toBe('lp.blocks.0.entries.0.file');
    expect(changePlace(none, other)).toBe('lp.blocks.0.entries.0.file');
    expect(changePlace(other, none)).toBeNull();
    expect(changePlace(base, lineup(one, two, entry('三')))).toBeNull();
    expect(changePlace(base, lineup(one))).toBeNull();
    expect(changePlace(base, lineup(two, one))).toBeNull();
  });

  it('数字は、組ごと・欄ごとに別の欄。組を足す・消すはまとめない（lp-stats.md の R3）', () => {
    const stats = (...figures: object[]) =>
      lp({ blocks: [{ type: 'stats', figures } as LpBlock, ...editConfig.lp.blocks] });
    const one = { value: '50 年', label: '創業' };
    const two = { value: '120 店', label: '店舗' };
    const base = stats(one, two);
    expect(changePlace(base, stats({ ...one, value: '51 年' }, two))).toBe(
      'lp.blocks.0.figures.0.value',
    );
    expect(changePlace(base, stats({ ...one, label: '歴史' }, two))).toBe(
      'lp.blocks.0.figures.0.label',
    );
    expect(changePlace(base, stats(one, { ...two, value: '121 店' }))).toBe(
      'lp.blocks.0.figures.1.value',
    );
    expect(changePlace(base, stats(one, two, one))).toBeNull();
    expect(changePlace(base, stats(two))).toBeNull();
  });

  it('ロゴの並びは、見出し・ロゴごとの名前が別の欄。足す・消すはまとめない（lp-logos.md の R5）', () => {
    const logos = (title: string, ...list: object[]) =>
      lp({
        blocks: [
          { type: 'logos', title, logos: list, plate: true } as LpBlock,
          ...editConfig.lp.blocks,
        ],
      });
    const one = { file: 'image-1.png', name: '山田商店' };
    const two = { file: 'image-2.png', name: '' };
    const base = logos('協賛', one, two);
    expect(changePlace(base, logos('協力', one, two))).toBe('lp.blocks.0.title');
    expect(changePlace(base, logos('協賛', one, { ...two, name: '川' }))).toBe(
      'lp.blocks.0.logos.1.name',
    );
    expect(changePlace(base, logos('協賛', one, two, one))).toBeNull();
    expect(changePlace(base, logos('協賛', two))).toBeNull();
    expect(changePlace(base, logos('協賛', two, one))).toBeNull();
    const [head, ...rest] = base.lp.blocks;
    const bare = lp({ blocks: [{ ...head, plate: false } as LpBlock, ...rest] });
    expect(changePlace(base, bare)).toBeNull();
  });

  it('予定表は、予定ごと・欄ごとに別の欄。予定を足す・消すはまとめない（lp-schedule.md の R3）', () => {
    const schedule = (...plans: object[]) =>
      lp({ blocks: [{ type: 'schedule', plans } as LpBlock, ...editConfig.lp.blocks] });
    const one = { time: '10:00', title: '開場', detail: '' };
    const two = { time: '11:00', title: '太鼓', detail: '広場' };
    const base = schedule(one, two);
    expect(changePlace(base, schedule({ ...one, time: '9:00' }, two))).toBe(
      'lp.blocks.0.plans.0.time',
    );
    expect(changePlace(base, schedule(one, { ...two, detail: '' }))).toBe(
      'lp.blocks.0.plans.1.detail',
    );
    expect(changePlace(base, schedule(one, two, one))).toBeNull();
    expect(changePlace(base, schedule(two))).toBeNull();
  });

  it('お客様の声は、声ごと・欄ごとに別の欄。声を足す・消すはまとめない（lp-voices.md の R3）', () => {
    const voices = (...list: object[]) =>
      lp({ blocks: [{ type: 'voices', voices: list } as LpBlock, ...editConfig.lp.blocks] });
    const one = { text: '楽しい', by: '来場者' };
    const two = { text: '驚いた', by: '' };
    const base = voices(one, two);
    expect(changePlace(base, voices({ ...one, text: '楽しかった' }, two))).toBe(
      'lp.blocks.0.voices.0.text',
    );
    expect(changePlace(base, voices(one, { ...two, by: '社員' }))).toBe('lp.blocks.0.voices.1.by');
    expect(changePlace(base, voices(one, two, one))).toBeNull();
    expect(changePlace(base, voices(two))).toBeNull();
  });

  it('360 度: 1 つのオブジェクトの位置・向き・大きさは、まとめて 1 つの欄（無かった項目を足しても）', () => {
    const place = 'objects.1 の置き方';
    const moved = moveObject(editConfig, 1, 200, 2);
    // ぐるり一周から動かすと全体が「個別に指定」になるが、動かしたのは 1 つ
    expect(changePlace(editConfig, moved)).toBe(place);
    expect(changePlace(moved, moveObject(moved, 1, 210, 2))).toBe(place);
    expect(changePlace(moved, moveObject(moved, 1, 210, 3))).toBe(place);
    expect(changePlace(moved, placeObjectAt(moved, 1, { x: 1, y: 2, z: 9 }))).toBe(place);
    expect(changePlace(moved, transformObject(moved, 1, { scale: 2.5 }))).toBe(place);
    const turned = transformObject(editConfig, 1, { rotation: { x: 0, y: 4, z: 0 } });
    expect(changePlace(editConfig, turned)).toBe(place);
    const more = transformObject(turned, 1, { rotation: { x: 0, y: 45, z: 0 } });
    expect(changePlace(turned, more)).toBe(place);
    expect(changePlace(moved, moveObject(moved, 0, 10, 2))).toBe('objects.0 の置き方');
  });

  it('画像トラッキング: 1 つの部品の位置・大きさ・傾きは、まとめて 1 つの欄', () => {
    const place = 'parts.1 の置き方';
    const now = itConfig.parts[1] as PartTransform;
    const movePart = (to: Partial<PartTransform>) => transformPart(itConfig, 1, { ...now, ...to });
    expect(changePlace(itConfig, movePart({ x: 0.7 }))).toBe(place);
    expect(changePlace(itConfig, movePart({ y: 0.7, size: 1.9, tilt: 12 }))).toBe(place);
  });

  it('画像トラッキング: 部品の説明は、出す・やめるをまとめず、見出しと文は別の欄（part-tap-info.md の R9）', () => {
    const [first] = itConfig.parts;
    const withInfo = (info?: { heading: string; text: string }) =>
      ({ ...itConfig, parts: [{ ...first, type: 'text', info }] }) as ArConfig;
    const on = withInfo({ heading: '見出し', text: '' });
    expect(changePlace(withInfo(), on)).toBeNull();
    expect(changePlace(on, withInfo())).toBeNull();
    expect(changePlace(on, withInfo({ heading: 'り', text: '' }))).toBe('parts.0.info.heading');
    expect(changePlace(on, withInfo({ heading: '見出し', text: 'あ' }))).toBe('parts.0.info.text');
  });

  it('種類を選び直すと、色などが一緒に入れ替わっても、選んだ欄の場所', () => {
    const gradient = { type: 'gradient', from: '#000000', to: '#FFFFFF' } as const;
    const blurred = lp({ background: { type: 'blurredPanorama' } });
    expect(changePlace(editConfig, lp({ background: gradient }))).toBe('lp.background.type');
    expect(changePlace(lp({ background: gradient }), blurred)).toBe('lp.background.type');
    expect(changePlace(editConfig, ambient('snow'))).toBe('features.ambient.type');
    expect(changePlace(ambient('snow'), ambient('petals', '#FF0000'))).toBe(
      'features.ambient.type',
    );
    const arc = setLayoutType(editConfig, 'arc');
    const manual = setLayoutType(editConfig, 'manual');
    expect(changePlace(editConfig, arc)).toBe('layout.type');
    expect(changePlace(arc, setLayoutType(arc, 'front'))).toBe('layout.type');
    expect(changePlace(editConfig, manual)).toBe('layout.type');
    expect(changePlace(manual, setLayoutType(manual, 'front'))).toBe('layout.type');
  });

  it('説明の写真を選び直してすぐ外しても、まとめない（info-photo.md の R6）', () => {
    const info = (photo?: string) => ({
      ...editConfig,
      objects: editConfig.objects.map((o, n) =>
        n === 0 ? { ...o, info: { heading: '工場', text: '', photo } } : o,
      ),
    });
    expect(changePlace(info('image-1.jpg'), info('image-2.png'))).toBe('objects.0.info.photo');
    expect(changePlace(info('image-2.png'), info())).toBeNull();
  });

  it('ON/OFF・足す・消す・並べ替え・2 つ以上の欄が一度に変わる直し方は、まとめない（null）', () => {
    const findGame = { ...editConfig.features, findGame: !editConfig.features.findGame };
    expect(changePlace(editConfig, { ...editConfig, features: findGame })).toBeNull();
    expect(changePlace(editConfig, addObject(editConfig, null))).toBeNull();
    expect(changePlace(editConfig, removeObject(editConfig, 0))).toBeNull();
    const headings = lp({
      blocks: [
        { type: 'text', text: '一' },
        { type: 'text', text: '二' },
        { type: 'button', text: '開始' },
      ],
    });
    expect(changePlace(headings, moveBlock(headings, 0, 1))).toBeNull();
    expect(changePlace(ambient('snow'), ambient('snow', '#FF0000'))).toBeNull();
    expect(changePlace(ambient('snow'), editConfig)).toBeNull();
    const image = (file?: string) => ({
      ...itConfig,
      parts: [{ ...itConfig.parts[0], type: 'card', file }],
    });
    const chosen = image('image-1.png') as typeof itConfig;
    expect(changePlace(chosen, image('image-2.png') as typeof itConfig)).toBe('parts.0.file');
    expect(changePlace(chosen, image() as typeof itConfig)).toBeNull();
    // 種類の違う設定（編集の中では起きない）
    expect(changePlace(itConfig, editConfig)).toBeNull();
  });

  it('オブジェクトの並べ替えは、色や場所だけが違う 2 つを入れ替えてもまとめない（null）', () => {
    const box = { shape: 'box', color: '#111111', label: '' } as const;
    const swap = (first: object, second: object, layout: Ar360Config['layout']) => {
      const config: Ar360Config = {
        ...editConfig,
        layout,
        objects: [
          { ...box, ...first },
          { ...box, ...second },
        ],
      };
      return changePlace(config, reorderObject(config, 0, 1));
    };
    expect(swap({}, { color: '#222222' }, { type: 'ring', distance: 6 })).toBeNull();
    expect(
      swap({ azimuth: 0, distance: 5 }, { azimuth: 90, distance: 5 }, { type: 'manual' }),
    ).toBeNull();
    expect(swap({}, { scale: 2 }, { type: 'ring', distance: 6 })).toBeNull();
  });

  it('何も変わっていなければ null', () => {
    expect(changePlace(editConfig, structuredClone(editConfig))).toBeNull();
  });
});

describe('editHistory', () => {
  it('開いた直後は、戻すことも進めることもできない（しても何も変わらない）', () => {
    const history = start();
    expect(history.present).toEqual({ config: editConfig, selection: null });
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);
    expect(run(history, undo)).toBe(history);
    expect(run(history, redo)).toBe(history);
  });

  it('1 回分ずつ戻る・進む', () => {
    const history = run(start(), change(title('一'), 0), change(lp({ align: 'left' }), 0));
    expect(canUndo(history)).toBe(true);
    const once = run(history, undo);
    expect(once.present.config).toEqual(title('一'));
    expect(canUndo(once)).toBe(true);
    expect(canRedo(once)).toBe(true);
    const twice = run(once, undo);
    expect(twice.present.config).toBe(editConfig);
    expect(canUndo(twice)).toBe(false);
    const again = run(twice, redo, redo);
    expect(again.present.config).toEqual(lp({ align: 'left' }));
    expect(canRedo(again)).toBe(false);
  });

  it('戻すと直す直前に選んでいたもの、やり直すと戻す直前に選んでいたものを選ぶ', () => {
    const history = run(start(), select('2 つ目'), change(title('一')), select('背景'));
    expect(history.present.selection).toBe('背景');
    const undone = run(history, undo);
    expect(undone.present.selection).toBe('2 つ目');
    expect(run(undone, select('機能'), redo).present.selection).toBe('背景');
  });

  it('選ぶだけでは 1 回分に数えず、やり直せる分も消さない', () => {
    expect(canUndo(run(start(), select('背景')))).toBe(false);
    expect(canRedo(run(start(), change(title('一')), undo, select('背景')))).toBe(true);
  });

  it('同じ欄は、間がちょうど 1 秒までは 1 回分、それより長ければ別の 1 回分にする', () => {
    const typed = run(start(), change(title('一'), 0), change(title('一二'), 1000));
    expect(run(typed, undo).present.config).toBe(editConfig);
    const paused = run(start(), change(title('一'), 0), change(title('一二'), 1001));
    expect(run(paused, undo).present.config).toEqual(title('一'));
    // 間は、最初ではなく 1 つ前に直した時刻から測る
    const long = run(
      start(),
      change(title('一'), 0),
      change(title('一二'), 900),
      change(title('一二三'), 1800),
    );
    expect(run(long, undo).present.config).toBe(editConfig);
  });

  it('ぐるり一周のオブジェクトの X を続けて打っても（途中で「個別に指定」になる）、1 回で打つ前に戻る', () => {
    const at = (x: number, from: Ar360Config) => placeObjectAt(from, 0, { x, y: 0, z: -6 });
    const one = at(1, editConfig);
    const history = run(start(), change(one, 0), change(at(12, one), 100));
    expect(run(history, undo).present.config).toBe(editConfig);
  });

  it('続けて直しても、別の欄・まとめない直し方は別の 1 回分にする', () => {
    const both = run(
      start(),
      change(title('一'), 0),
      change({ ...title('一'), description: '説明' }, 10),
    );
    expect(run(both, undo).present.config).toEqual(title('一'));
    const one = addObject(editConfig, null);
    const added = run(start(), change(one, 0), change(addObject(one, null), 10));
    expect(run(added, undo).present.config).toBe(one);
  });

  it('まとめないと決めた直し方は、同じ物の大きさ・高さを続けて直しても 1 つずつ戻る（editor-align-objects.md の R8）', () => {
    const taller = { ...editConfig, objects: editConfig.objects.map((o) => ({ ...o, height: 1 })) };
    const bigger = { ...taller, objects: taller.objects.map((o) => ({ ...o, scale: 2 })) };
    const before = {
      ...bigger,
      objects: bigger.objects.map((o, i) => (i === 0 ? { ...o, height: 0, scale: 1 } : o)),
    };
    const sized = {
      ...before,
      objects: before.objects.map((o) => ({ ...o, scale: 2 })),
    };
    const separate = (config: ArConfig, at: number) => ({ ...change(config, at), separate: true });
    const history = run(start(before), separate(sized, 0), separate(bigger, 100));
    expect(history.past).toHaveLength(2);
    expect(run(history, undo).present.config).toEqual(sized);
    // 直後に同じ物を直しても、そろえた分とはまとめない
    expect(run(history, change(transformObject(bigger, 0, { scale: 3 }), 200)).past).toHaveLength(
      3,
    );
  });

  it('戻した・やり直した回数を数える（直した・選んだ・戻せる分が無いときは増えない）', () => {
    const on = { ...editConfig, features: { ...editConfig.features, findGame: true } };
    const changed = run(start(), undo, change(on, 0));
    expect(changed.revision).toBe(0);
    expect(run(changed, undo).revision).toBe(1);
    expect(run(changed, undo, redo, redo).revision).toBe(2);
    expect(run(changed, undo, change(on, 10)).revision).toBe(1);
  });

  it('ON/OFF は続けて切り替えても 1 つずつ戻る', () => {
    const on = { ...editConfig, features: { ...editConfig.features, findGame: true } };
    const history = run(start(), change(on, 0), change(structuredClone(editConfig), 10));
    expect(run(history, undo).present.config).toBe(on);
    expect(run(history, undo, undo).present.config).toBe(editConfig);
  });

  it('クリアのメッセージのチェックも、続けて切り替えて 1 つずつ戻る', () => {
    const withCompletion = (completion: Ar360Config['features']['completion']): Ar360Config => ({
      ...editConfig,
      features: { ...editConfig.features, findGame: true, completion },
    });
    const none = withCompletion({ type: 'none' });
    const message = withCompletion({ type: 'message', heading: 'クリア', text: '' });
    const history = run(startHistory(none, null), change(message, 0), change(none, 10));
    expect(run(history, undo).present.config).toBe(message);
    expect(run(history, undo, undo).present.config).toBe(none);
    // まとまりごと無かったとき
    const unset = withCompletion(undefined);
    expect(changePlace(unset, message)).toBeNull();
    const longer = withCompletion({ type: 'message', heading: 'クリア！', text: '' });
    expect(changePlace(message, longer)).toBe('features.completion.heading');
    const coded = withCompletion({ type: 'message', heading: 'クリア', text: '', code: 'A' });
    expect(changePlace(message, coded)).toBe('features.completion.code');
    // 切り替えは、続けて押しても 1 回ずつ戻せる
    const scratch = withCompletion({
      type: 'message',
      heading: 'クリア',
      text: '',
      code: 'A',
      codeScratch: true,
    });
    expect(changePlace(coded, scratch)).toBeNull();
  });

  it('いまの内容から次の設定を作る関数も渡せる。続けて渡した分は重なる', () => {
    const more = {
      type: 'change',
      config: ({ config }: { config: ArConfig }) => ({ ...config, title: `${config.title}+` }),
      at: 0,
    } as const;
    const history = run(start(title('あ')), more, more);
    expect(history.present).toEqual({ config: title('あ++'), selection: null });
  });

  it('戻した直後に同じ欄を直しても、戻した所から新しい 1 回分にする。やり直せる分は消える', () => {
    const history = run(
      start(),
      change(title('一'), 0),
      change(title('二'), 5000),
      undo,
      change(title('三'), 5100),
    );
    expect(canRedo(history)).toBe(false);
    expect(run(history, undo).present.config).toEqual(title('一'));
  });

  it('続けて直して元の値に戻ったら、何も起きない 1 回分を残さない', () => {
    const history = run(start(), change(title('一'), 0), change(title(editConfig.title), 100));
    expect(canUndo(history)).toBe(false);
    // 続けて別の値を打っても、直す前に戻せる
    const more = run(history, change(title('二'), 200));
    expect(run(more, undo).present.config).toEqual(editConfig);
  });

  it('中身の同じ設定が来ても 1 回分に数えず、やり直せる分も消さない', () => {
    const undone = run(start(), change(title('一'), 0), undo);
    const same = structuredClone(editConfig);
    const history = run(undone, change(same, 10));
    expect(history.present.config).toBe(same);
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(true);
  });

  it('新しい順に 100 回分まで戻せる', () => {
    const edits = Array.from({ length: 101 }, (_, i) => change(title(`${i + 1}`), i * 5000));
    const history = run(start(), ...edits);
    const back = run(history, ...Array.from({ length: 100 }, () => undo));
    expect(back.present.config).toEqual(title('1'));
    expect(canUndo(back)).toBe(false);
  });
});

describe('設定と選択をまとめて直す（edit）', () => {
  const edit = (next: ReturnType<typeof snapshot> | null) =>
    ({ type: 'edit', edit: () => next }) as const;
  const snapshot = (text: string, selection: string | null) => ({ config: title(text), selection });

  it('設定と選択を一度に変え、1 回分として戻る。中央のページの前の知らせと区別できるよう revision を進める', () => {
    const seen: unknown[] = [];
    const before = run(start(title('0')), select('a'));
    const after = editHistory(before, {
      type: 'edit',
      edit: (present) => {
        seen.push(present);
        return snapshot('1', 'b');
      },
    });
    expect(seen).toEqual([snapshot('0', 'a')]);
    expect(after.present).toEqual(snapshot('1', 'b'));
    expect(after.revision).toBe(before.revision + 1);
    // 番号がずれたのは edit のときだけで、戻しても進まない
    expect(before.renumbered).toBe(0);
    expect(after.renumbered).toBe(after.revision);
    expect(run(after, undo, redo).renumbered).toBe(after.revision);
    expect(run(after, undo).present).toEqual(snapshot('0', 'a'));
  });

  it('続けて直してもまとめず、やり直せる分は消え、100 回分までを残す', () => {
    const twice = run(
      start(title('0')),
      change(title('1')),
      edit(snapshot('2', null)),
      change(title('3')),
    );
    expect(run(twice, undo).present.config).toEqual(title('2'));
    expect(run(twice, undo, undo).present.config).toEqual(title('1'));
    expect(run(twice, undo, edit(snapshot('4', null))).future).toEqual([]);
    const many = Array.from({ length: 101 }, (_, i) => edit(snapshot(`${i + 1}`, null)));
    expect(run(start(title('0')), ...many).past).toHaveLength(100);
  });

  it('null なら何も変えない', () => {
    const before = run(start(title('0')), change(title('1')), undo);
    expect(editHistory(before, edit(null))).toBe(before);
  });
});

describe('historyKey', () => {
  const key = (name: string, options: KeyboardEventInit = {}) =>
    historyKey(new KeyboardEvent('keydown', { key: name, ...options }));

  it('元に戻す: Ctrl+Z / ⌘Z', () => {
    expect(key('z', { ctrlKey: true })).toBe('undo');
    expect(key('z', { metaKey: true })).toBe('undo');
    // Caps Lock が ON
    expect(key('Z', { ctrlKey: true })).toBe('undo');
  });

  it('やり直す: Ctrl+Shift+Z / ⌘⇧Z / Ctrl+Y', () => {
    expect(key('Z', { ctrlKey: true, shiftKey: true })).toBe('redo');
    expect(key('z', { metaKey: true, shiftKey: true })).toBe('redo');
    expect(key('y', { ctrlKey: true })).toBe('redo');
  });

  it('ほかのキー・変換中のキーは null', () => {
    expect(key('z')).toBeNull();
    expect(key('y')).toBeNull();
    expect(key('a', { ctrlKey: true })).toBeNull();
    expect(key('z', { ctrlKey: true, altKey: true })).toBeNull();
    expect(key('y', { metaKey: true })).toBeNull();
    expect(key('y', { ctrlKey: true, metaKey: true })).toBeNull();
    expect(key('y', { ctrlKey: true, shiftKey: true })).toBeNull();
    expect(key('z', { ctrlKey: true, isComposing: true })).toBeNull();
    expect(key('z', { ctrlKey: true, keyCode: 229 })).toBeNull();
  });
});
