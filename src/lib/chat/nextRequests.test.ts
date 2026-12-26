import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { Ar360Config, LpBlock } from '../ar360/config';
import { EXAMPLES } from '../ar360/examples';
import type { ImageTrackingConfig } from '../imageTracking/config';
import { nextRequests } from './nextRequests';

const labels = (config: Ar360Config | ImageTrackingConfig) =>
  nextRequests(config).map((r) => r.label);

const logo: LpBlock = { type: 'logo', file: 'image-2.png', alt: '' };
const share: LpBlock = { type: 'share', text: '友だちに教える' };
const callout: LpBlock = { type: 'callout', title: '100 円引き', text: '', look: 'coupon' };
const text: LpBlock = { type: 'text', text: '本文' };
const button: LpBlock = { type: 'button', text: '始める' };

/** 360 度の案をすべて使っている設定 */
const full: Ar360Config = {
  ...editConfig,
  layout: { type: 'manual' },
  objects: editConfig.objects.map((o, i) => ({
    ...o,
    azimuth: i * 90,
    distance: 5,
    glow: i === 1,
    motion: i === 1 ? ('sway' as const) : undefined,
    decoy: i === 2,
    ...(i === 0 ? { info: { heading: 'りんご', text: '' } } : {}),
  })),
  lp: {
    ...editConfig.lp,
    blocks: [logo, button, callout, share],
    entrance: 'fade',
    pattern: 'dots',
    buttonMotion: 'ripple',
  },
  ui: { ...editConfig.ui, photo: 'bottom', photoCaption: '秋祭り', photoFrame: 'white' },
  features: {
    findGame: true,
    spatialAudio: false,
    fireworks: true,
    walking: false,
    ambient: { type: 'snow', colors: ['#FFFFFF'], amount: 'few' },
    completion: { type: 'message', heading: 'クリア', text: '' },
    tap: 'hearts',
    hideNames: true,
    findHint: true,
    clearScene: 'beach-day',
    clearSound: 'fanfare',
    linkLine: true,
    ambientSound: 'waves',
    tapSound: 'bell',
    entrance: 'drop',
  },
};

describe('nextRequests（360 度）', () => {
  it('まだ使っていないものを決まった順に、入力欄に入れる文つきで返す', () => {
    expect(nextRequests(editConfig).map((r) => [r.label, r.text])).toEqual([
      ['ロゴを入れる', '開始画面に、お店や会社のロゴを入れたいです。'],
      [
        '記念写真を撮れるようにする',
        '体験中に記念写真を撮れるように、撮影ボタンを付けてください。',
      ],
      ['見つけるゲームにする', '置いた物を見つけて遊べるゲームにしてください。'],
      [
        '押すと説明が出るようにする',
        '置いた物を押すと、その物の説明が出るようにしてください。伝えたいことは、',
      ],
      [
        '物を手に取って見られるようにする',
        '物を押すと、目の前で回しながら見られるようにしてください。',
      ],
      [
        'ほかの景色へも行けるようにする',
        '体験する人が、ほかの景色へも順に移れるようにしたいです。合う景色の候補を見せてください。',
      ],
      ['友だちに送るボタンを付ける', '開始画面に、友だちに送れる共有ボタンを付けてください。'],
      [
        '雪や紙吹雪を降らせる',
        '雪や紙吹雪のような周りの演出を付けたいです。雰囲気に合うものを提案してください。',
      ],
      [
        '景色に合う音を流す',
        '背景の景色に合う音（波や雨、小鳥の声など）を流したいです。合うものを提案してください。',
      ],
      ['花火を上げる', '花火が上がるようにしてください。'],
      [
        '押すと弾ける演出を付ける',
        '押すと紙吹雪などが出る演出を付けたいです。演出の候補を見せてください。',
      ],
      [
        '押すと音が鳴るようにする',
        '置いた物を押すと音が鳴るようにしたいです。雰囲気に合う音を提案してください。',
      ],
      ['開始画面に動きを付ける', '開始画面の文や画像が、順番に現れる動きを付けてください。'],
      [
        '開始ボタンを目立たせる',
        '開始ボタンに、目を引く動きを付けたいです。動きの候補を見せてください。',
      ],
      [
        '見出しに飾りを付ける',
        '開始画面の見出しに、飾りを付けたいです。合う飾りの候補を見せてください。',
      ],
      [
        '開始画面に模様を付ける',
        '開始画面の背景に模様を付けたいです。雰囲気に合うものを提案してください。',
      ],
      [
        '開始画面に載せるものを足す',
        '開始画面に、流れやお知らせなどの部品を足したいです。合う部品の候補を見せてください。',
      ],
      [
        '開始画面で景色を見せる',
        '開始画面の後ろで、体験の景色をゆっくり回して見せてください。文字は読みやすくしてください。',
      ],
      ['物を光らせる', '置いた物を光らせてください。'],
      [
        '登場のしかたを選ぶ',
        '置いた物が登場するときの動きを変えたいです。合う動きの候補を見せてください。',
      ],
      [
        '物に動きを付ける',
        '置いた物に、揺れたり弾んだりする動きを付けたいです。合う動きの候補を見せてください。',
      ],
      [
        '触らないと自動で見回すようにする',
        'しばらく触らないでいると、景色がゆっくり回って周りを見せるようにしてください。',
      ],
      ['物を順に線でつなぐ', '置いた物どうしを、順番に線でつないでください。'],
      ['物の並べ方を変える', '置いた物の並べ方を変えたいです。合う並べ方の候補を見せてください。'],
      ['背景の景色を選び直す', '背景の景色を変えたいです。合う景色の候補を見せてください。'],
      [
        '季節や行事に合わせる',
        'お正月や夏祭りなど、季節や行事に合わせて全体を変えたいです。合うものの候補を見せてください。',
      ],
      ['色や雰囲気を変える', '全体の色や雰囲気を変えたいです。案をいくつか出してください。'],
    ]);
  });

  it('全部使っていれば、景色と雰囲気の案だけを返す', () => {
    expect(labels(full)).toEqual([
      '背景の景色を選び直す',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
  });

  it('明示した「なし」も、使っていないとみなす', () => {
    const none: Ar360Config = {
      ...full,
      ui: { ...full.ui, photo: 'none', photoCaption: undefined, photoFrame: 'none' },
      features: {
        ...full.features,
        ambient: { type: 'none' },
        completion: { type: 'none' },
        tap: 'none',
        ambientSound: 'none',
        tapSound: 'none',
      },
    };
    expect(labels(none)).toEqual([
      '記念写真を撮れるようにする',
      'クリアのメッセージを出す',
      '雪や紙吹雪を降らせる',
      '景色に合う音を流す',
      '押すと弾ける演出を付ける',
      '押すと音が鳴るようにする',
      '背景の景色を選び直す',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
  });

  it('説明の付いた物が 1 つでもあるか、見つけるゲームが ON なら、説明の案を出さない（ar360-tap-info.md の R10）', () => {
    const label = '押すと説明が出るようにする';
    const info = { heading: 'りんご', text: '' };
    const objects = editConfig.objects.map((o, i) => (i === 1 ? { ...o, info } : o));
    expect(labels({ ...editConfig, objects })).not.toContain(label);
    expect(
      labels({ ...editConfig, features: { ...editConfig.features, findGame: true } }),
    ).not.toContain(label);
  });

  it('見つけるゲームが ON で説明が 1 つも無ければ、見つけると出る説明を案にする（find-game-info.md の R10）', () => {
    const request = {
      label: '見つけると説明が出るようにする',
      text: '見つけるゲームで、物を見つけたときに、その物の説明が出るようにしてください。伝えたいことは、',
    };
    const game = { ...editConfig, features: { ...editConfig.features, findGame: true } };
    const objects = editConfig.objects.map((o, i) =>
      i === 1 ? { ...o, info: { heading: 'りんご', text: '' } } : o,
    );
    expect(nextRequests(game)).toContainEqual(request);
    expect(nextRequests({ ...game, objects })).not.toContainEqual(request);
    expect(nextRequests(editConfig)).not.toContainEqual(request);
  });

  it('撮影ボタンがあって文字が空なら、写真の文字を案にする', () => {
    const request = nextRequests({ ...full, ui: { ...full.ui, photoCaption: '' } })[0];
    expect(request).toMatchObject({
      label: '写真に文字を入れる',
      text: '撮った写真に、お店やイベントの名前を入れたいです。入れる文字は、',
    });
  });

  it('撮影ボタンがあって枠が無ければ、文字の案の次に枠を案にする（photo-frame.md の R9）', () => {
    const ui = { ...full.ui, photoCaption: '' };
    expect(labels({ ...full, ui: { ...ui, photoFrame: undefined } }).slice(0, 2)).toEqual([
      '写真に文字を入れる',
      '写真に飾り枠を付ける',
    ]);
    expect(nextRequests({ ...full, ui: { ...full.ui, photoFrame: 'none' } })[0]).toEqual({
      label: '写真に飾り枠を付ける',
      text: '撮った写真に飾り枠を付けたいです。雰囲気に合うものを提案してください。',
    });
  });

  it('見つけるゲームが ON でクリアのメッセージが無ければ、その案を返す', () => {
    const request = nextRequests({
      ...full,
      features: { ...full.features, completion: undefined },
    })[0];
    expect(request).toMatchObject({
      label: 'クリアのメッセージを出す',
      text: '全部見つけたときに、メッセージを出したいです。伝えたいことは、',
    });
  });

  it('見つけるゲームが ON ではずれが無ければ、混ぜる案を返す', () => {
    const objects = full.objects.map((o) => ({ ...o, decoy: false }));
    expect(nextRequests({ ...full, objects })[0]).toMatchObject({
      label: 'はずれの物を混ぜる',
      text: '見つけるゲームに、はずれの物も混ぜてください。',
    });
    expect(nextRequests({ ...full, objects })[1]).toEqual({
      label: '番号の順に見つけてもらう',
      text: '見つけるゲームで、番号の順に見つけてもらうようにしてください。順番は、',
    });
    const ordered = { ...full, objects, features: { ...full.features, findOrder: true } };
    expect(labels(ordered)).toEqual([
      '背景の景色を選び直す',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
    // はずれと順番は一緒に使えない
    expect(labels(full)).not.toContain('番号の順に見つけてもらう');
    expect(labels({ ...full, objects: objects.slice(0, 1) })).not.toContain(
      '番号の順に見つけてもらう',
    );
    expect(labels({ ...full, objects: objects.slice(0, 2) })).toContain('番号の順に見つけてもらう');
    const off = { ...full, objects, features: { ...full.features, findGame: false } };
    expect(labels(off)).toEqual([
      '見つけるゲームにする',
      '物を手に取って見られるようにする',
      'ほかの景色へも行けるようにする',
      '触らないと自動で見回すようにする',
      '背景の景色を選び直す',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
  });

  it('見つけるゲームが ON で、はずれが無く、ヒントが OFF なら、ヒントを出す案を返す（find-game-hint.md の R9）', () => {
    const LABEL = '見つからないときヒントを出す';
    const make = (features: Partial<Ar360Config['features']>, decoy = false) =>
      nextRequests({
        ...editConfig,
        objects: editConfig.objects.map((o, i) => ({ ...o, decoy: decoy && i === 0 })),
        features: { ...editConfig.features, ...features },
      });
    expect(make({ findGame: true })).toContainEqual({
      label: LABEL,
      text: '見つけるゲームで、なかなか見つからないときに、残りの物がどちらにあるかのヒントを出してください。',
    });
    const labels = (requests: { label: string }[]) => requests.map((r) => r.label);
    expect(labels(make({ findGame: true, findHint: true }))).not.toContain(LABEL);
    expect(labels(make({ findGame: true }, true))).not.toContain(LABEL);
    expect(labels(make({ findGame: false }))).not.toContain(LABEL);
  });

  it('見つけるゲームが ON で名前を隠していなければ、隠す案を返す（ラベルのある物が無ければ出さない）', () => {
    const shown = { ...full, features: { ...full.features, hideNames: false } };
    expect(nextRequests(shown)).toEqual([
      {
        label: '見つけるまで名前を隠す',
        text: '見つけるゲームで、見つけるまで物の名前を隠してください。',
      },
      expect.objectContaining({ label: '背景の景色を選び直す' }),
      expect.objectContaining({ label: '季節や行事に合わせる' }),
      expect.objectContaining({ label: '色や雰囲気を変える' }),
    ]);
    const unnamed = { ...shown, objects: shown.objects.map((o) => ({ ...o, label: '' })) };
    expect(labels(unnamed)).toEqual([
      '背景の景色を選び直す',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
    const off = { ...shown, features: { ...shown.features, findGame: false } };
    expect(labels(off)).not.toContain('見つけるまで名前を隠す');
  });

  it('見つけるゲームが ON でクリアの音が無ければ、鳴らす案を返す', () => {
    for (const clearSound of ['none', undefined] as const) {
      const silent = { ...full, features: { ...full.features, clearSound } };
      expect(nextRequests(silent)[0]).toEqual({
        label: 'クリアしたら音が鳴るようにする',
        text: '見つけるゲームで、全部見つけたらお祝いの音が鳴るようにしてください。雰囲気に合う音を提案してください。',
      });
    }
  });

  it('見つけるゲームが ON で景色が変わらなければ、変える案を返す', () => {
    for (const clearScene of ['none', undefined] as const) {
      const still = { ...full, features: { ...full.features, clearScene } };
      expect(nextRequests(still)[0]).toEqual({
        label: '全部見つけたら景色を変える',
        text: '見つけるゲームで、全部見つけたら背景の景色が変わるようにしてください。合う景色の候補を見せてください。',
      });
      const off = { ...still, features: { ...still.features, findGame: false } };
      expect(labels(off)).not.toContain('全部見つけたら景色を変える');
    }
  });

  it('景色めぐりも全部見つけたときの景色も無いときだけ、景色を増やす案を返す（scene-tour.md の R11）', () => {
    const TOUR = 'ほかの景色へも行けるようにする';
    const make = (features: Partial<Ar360Config['features']>) =>
      labels({ ...editConfig, features: { ...editConfig.features, ...features } });
    expect(make({ sceneTour: [] })).toContain(TOUR);
    const toured = make({ sceneTour: ['beach-day'], findGame: true });
    expect(toured).not.toContain(TOUR);
    expect(toured).not.toContain('全部見つけたら景色を変える');
    expect(make({ clearScene: 'beach-day', findGame: true })).not.toContain(TOUR);
  });

  it('見つけるゲームも手に取って見るも OFF のときだけ、手に取る案を返す', () => {
    const PICK_UP = '物を手に取って見られるようにする';
    const make = (features: Partial<Ar360Config['features']>) =>
      labels({ ...editConfig, features: { ...editConfig.features, ...features } });
    expect(make({})).toContain(PICK_UP);
    expect(make({ pickUp: false })).toContain(PICK_UP);
    expect(make({ pickUp: true })).not.toContain(PICK_UP);
    expect(make({ findGame: true })).not.toContain(PICK_UP);
  });

  it('見つけるゲームも自動で見回すも OFF のときだけ、自動で見回す案を返す（ar360-auto-look.md の R8）', () => {
    const AUTO_LOOK = '触らないと自動で見回すようにする';
    const make = (features: Partial<Ar360Config['features']>) =>
      labels({ ...editConfig, features: { ...editConfig.features, ...features } });
    expect(make({})).toContain(AUTO_LOOK);
    expect(make({ autoLook: false })).toContain(AUTO_LOOK);
    expect(make({ autoLook: true })).not.toContain(AUTO_LOOK);
    expect(make({ findGame: true })).not.toContain(AUTO_LOOK);
  });

  it('つなげる物が 2 つ以上あり、線が無ければ、線でつなぐ案を返す（ar360-link-line.md の R12）', () => {
    const LINK = '物を順に線でつなぐ';
    const make = (features: Partial<Ar360Config['features']>, objects = editConfig.objects) =>
      labels({ ...editConfig, objects, features: { ...editConfig.features, ...features } });
    expect(make({})).toContain(LINK);
    expect(make({ findGame: true })).toContain(LINK);
    expect(make({ linkLine: false })).toContain(LINK);
    expect(make({ linkLine: true })).not.toContain(LINK);
    expect(make({}, editConfig.objects.slice(0, 1))).not.toContain(LINK);
    const orbiting = editConfig.objects.map((o, i) =>
      i > 0 ? { ...o, orbit: 'slow' as const } : o,
    );
    expect(make({}, orbiting)).not.toContain(LINK);
  });

  it('物が 2 つ以上で、手で場所を決めていなければ、並べ方を変える案を返す（layout-choice-samples.md の R7）', () => {
    const LAYOUT = '物の並べ方を変える';
    const make = (count: number, layout: Ar360Config['layout']) =>
      labels({ ...full, objects: full.objects.slice(0, count), layout });
    expect(make(2, { type: 'spiral', distance: 5 }).slice(-4)).toEqual([
      LAYOUT,
      '背景の景色を選び直す',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
    expect(make(1, { type: 'spiral', distance: 5 })).not.toContain(LAYOUT);
    expect(make(2, { type: 'manual' })).not.toContain(LAYOUT);
    expect(labels(itConfig)).not.toContain(LAYOUT);
  });

  it('登場のしかたがいつものふくらむ動きなら、登場のしかたを選ぶ案を返す（entrance-choice-samples.md の R8）', () => {
    const make = (entrance: Ar360Config['features']['entrance']) =>
      labels({
        ...full,
        objects: full.objects.map((o) => ({ ...o, motion: undefined })),
        features: { ...full.features, entrance },
      });
    for (const entrance of [undefined, 'pop'] as const) {
      const all = make(entrance);
      expect(all.indexOf('登場のしかたを選ぶ')).toBe(all.indexOf('物に動きを付ける') - 1);
    }
    for (const entrance of ['drop', 'rise', 'spin', 'none'] as const) {
      expect(make(entrance)).not.toContain('登場のしかたを選ぶ');
    }
  });

  it('どの物の揺れ方もいつものふわふわ浮く動きなら、動きを付ける案を返す（motion-choice-samples.md の R7）', () => {
    const MOTION = '物に動きを付ける';
    const make = (...motions: Ar360Config['objects'][number]['motion'][]) =>
      labels({
        ...full,
        layout: { type: 'ring', distance: 5 },
        objects: motions.map((motion, i) => ({
          ...(full.objects[i] as Ar360Config['objects'][number]),
          motion,
          decoy: undefined,
          glow: true,
        })),
      });
    expect(make(undefined, 'float').slice(-5)).toEqual([
      MOTION,
      '物の並べ方を変える',
      '背景の景色を選び直す',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
    expect(make('float')).toContain(MOTION);
    expect(make(undefined, 'bounce')).not.toContain(MOTION);
    expect(make('still')).not.toContain(MOTION);
  });

  it('開始画面に動きが無ければ、付ける案を返す', () => {
    for (const entrance of ['none', undefined] as const) {
      expect(labels({ ...full, lp: { ...full.lp, entrance } })).toEqual([
        '開始画面に動きを付ける',
        '背景の景色を選び直す',
        '季節や行事に合わせる',
        '色や雰囲気を変える',
      ]);
    }
  });

  it('開始ボタンに動きが無ければ、付ける案を返す（lp-button-motion.md の R8）', () => {
    for (const buttonMotion of ['none', undefined] as const) {
      expect(labels({ ...full, lp: { ...full.lp, buttonMotion } })).toEqual([
        '開始ボタンを目立たせる',
        '背景の景色を選び直す',
        '季節や行事に合わせる',
        '色や雰囲気を変える',
      ]);
    }
    const ripple = { ...full, lp: { ...full.lp, buttonMotion: 'ripple' as const } };
    expect(labels(ripple)).not.toContain('開始ボタンを目立たせる');
  });

  it('見出しがあって飾りが無ければ、付ける案を返す（lp-heading-mark.md の R8）', () => {
    const MARK = '見出しに飾りを付ける';
    const heading: LpBlock = { type: 'heading', text: '秋祭り', size: 'large' };
    const make = (lp: Partial<Ar360Config['lp']>) => labels({ ...full, lp: { ...full.lp, ...lp } });
    const blocks = [heading, ...full.lp.blocks];
    expect(make({ blocks })).toContain(MARK);
    expect(make({ blocks, headingMark: 'none' })).toContain(MARK);
    expect(make({ blocks, headingMark: 'underline' })).not.toContain(MARK);
    expect(make({})).not.toContain(MARK);
    // 部品が上限の 12 個でも、見出しがあるかどうかだけで決める
    const rest = Array.from({ length: 10 }, (): LpBlock => ({ type: 'text', text: '文' }));
    expect(make({ blocks: [heading, button, ...rest] })).toContain(MARK);
    expect(make({ blocks: [share, button, ...rest] })).not.toContain(MARK);
  });

  it('流れ・お知らせの枠などの部品が 1 つも無ければ、足す案を返す（lp-part-choice-samples.md の R6）', () => {
    const PART = '開始画面に載せるものを足す';
    const make = (blocks: LpBlock[]) => labels({ ...full, lp: { ...full.lp, blocks } });
    expect(make([logo, button, share])).toEqual([
      PART,
      '背景の景色を選び直す',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
    const steps: LpBlock = {
      type: 'steps',
      steps: ['A', 'B'].map((title) => ({ title, detail: '' })),
    };
    const others: LpBlock[] = [
      { type: 'faq', questions: [{ question: 'Q', answer: 'A' }] },
      { type: 'overview', rows: [{ label: '期間', value: '8/1〜8/31' }] },
      { type: 'photos', photos: [] },
      { type: 'countdown', label: '開催まで', at: '2026-08-01T10:00', done: '開催中です' },
      { type: 'lineup', entries: [] },
      { type: 'stats', figures: [] },
      { type: 'voices', voices: [] },
      { type: 'schedule', plans: [] },
      { type: 'logos', title: '', logos: [], plate: true },
      {
        type: 'compare',
        before: 'image-1.jpg',
        beforeLabel: '',
        after: 'image-1.jpg',
        afterLabel: '',
        shape: 'wide',
        caption: '',
      },
    ];
    for (const part of [callout, steps, ...others]) {
      expect(make([button, part]), part.type).not.toContain(PART);
    }
    const texts = (n: number) => Array.from({ length: n }, () => text);
    expect(make([button, ...texts(10)])).toContain(PART);
    expect(make([button, ...texts(11)])).not.toContain(PART);
  });

  it('単色・グラデーションの背景に模様が無ければ、敷く案を返す（lp-pattern.md の R8）', () => {
    const PATTERN = '開始画面に模様を付ける';
    const make = (lp: Partial<Ar360Config['lp']>) => labels({ ...full, lp: { ...full.lp, ...lp } });
    expect(make({ pattern: undefined })).toEqual([
      PATTERN,
      '開始画面で景色を見せる',
      '背景の景色を選び直す',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
    expect(
      make({
        pattern: 'none',
        background: { type: 'gradient', from: '#FFFFFF', to: '#EEEEEE' },
      }),
    ).toContain(PATTERN);
    expect(make({ pattern: 'none', background: { type: 'blurredPanorama' } })).not.toContain(
      PATTERN,
    );
    const image = { type: 'image', file: 'image-1.jpg', dim: 0.3 } as const;
    expect(make({ pattern: 'none', background: image })).not.toContain(PATTERN);
    // 模様を敷くと、いまの文字の色で読めなくなる
    const sea = { type: 'gradient', from: '#0A3F73', to: '#12708F' } as const;
    const colors = { textColor: '#FFFFFF', buttonColor: '#FFD23F' };
    expect(make({ pattern: 'none', background: sea, ...colors })).not.toContain(PATTERN);
    // 模様が無くても読みにくい
    const white = { type: 'solid', color: '#FFFFFF' } as const;
    expect(make({ pattern: 'none', background: white, textColor: '#FFE45C' })).not.toContain(
      PATTERN,
    );
    expect(make({ pattern: 'waves', background: { type: 'blurredPanorama' } })).not.toContain(
      PATTERN,
    );
  });

  it('開始画面で景色を見せる案は、画像・模様を選んでいない LP だけに返す（lp-turning-scenery.md の R7）', () => {
    const SCENERY = '開始画面で景色を見せる';
    const make = (background: Ar360Config['lp']['background'], pattern?: 'waves') =>
      labels({ ...full, lp: { ...full.lp, background, pattern } });
    const solid = { type: 'solid', color: '#FFFFFF' } as const;
    expect(make(solid)).toContain(SCENERY);
    expect(make({ type: 'blurredPanorama' })).toContain(SCENERY);
    expect(make(solid, 'waves')).not.toContain(SCENERY);
    expect(make({ type: 'image', file: 'image-1.jpg', dim: 0.3 })).not.toContain(SCENERY);
    expect(make({ type: 'turningPanorama', dim: 0.5 })).not.toContain(SCENERY);
  });

  it('開始画面の部品が上限（12 個）なら、部品を足す案を出さない', () => {
    const withBlocks = (texts: number) =>
      labels({
        ...full,
        lp: {
          ...full.lp,
          blocks: [button, ...Array.from({ length: texts }, () => text)],
        },
      });
    expect(withBlocks(11)).toEqual([
      '背景の景色を選び直す',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
    expect(withBlocks(10)).toEqual([
      'ロゴを入れる',
      '友だちに送るボタンを付ける',
      '開始画面に載せるものを足す',
      '背景の景色を選び直す',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
  });

  it('例「夜空の星さがし」の先頭の 4 つ', () => {
    const star = EXAMPLES.find((e) => e.id === 'starHunt') as (typeof EXAMPLES)[number];
    expect(labels(star.config).slice(0, 4)).toEqual([
      'ロゴを入れる',
      '記念写真を撮れるようにする',
      'はずれの物を混ぜる',
      '番号の順に見つけてもらう',
    ]);
  });
});

describe('nextRequests（画像トラッキング）', () => {
  type Part = ImageTrackingConfig['parts'][number];
  const at = { x: 0, y: 0, z: 0, size: 1, tilt: 0, appear: 'fade' } as const;
  const shape: Part = { type: 'shape', shape: 'box', color: '#FF0000', spin: true, ...at };
  const colors = { color: '#FFFFFF', textColor: '#14213D' };
  const buy = { label: '買う', url: 'https://example.com/' };
  const link: Part = { type: 'link', ...buy, ...colors, ...at };
  const card = (links: (typeof buy)[]): Part => ({
    type: 'card',
    heading: '新発売',
    text: '',
    links,
    ...colors,
    ...at,
  });

  const bare: ImageTrackingConfig = { ...itConfig, parts: [shape] };

  it('説明を付けられる部品（3D の形・画像・文字）があり、まだ 1 つも付いていないときだけ、説明の案を出す（part-tap-info.md の R11）', () => {
    const wanted = (...parts: Part[]) =>
      labels({ ...bare, parts }).includes('押すと説明が出るようにする');
    const text: Part = { type: 'text', text: 'A', color: '#FFFFFF', ...at };
    const image: Part = { type: 'image', file: 'image-2.png', ...at };
    const info = { heading: 'りんご', text: '' };
    expect([shape, text, image].map((p) => wanted(p))).toEqual([true, true, true]);
    expect(wanted(card([]), link)).toBe(false);
    expect(wanted(shape, { ...text, info })).toBe(false);
    // null は、説明が無いのと同じ
    expect(wanted(shape, { ...text, info: null })).toBe(true);
  });

  it('360 度だけの案は出さず、ページへの案内を足す', () => {
    expect(nextRequests(bare).map((r) => [r.label, r.text])).toEqual([
      ['ロゴを入れる', '開始画面に、お店や会社のロゴを入れたいです。'],
      ['申し込みや商品のページへ案内する', '押すとページが開くボタンを置きたいです。開く URL は、'],
      [
        '押すと説明が出るようにする',
        '置いた物を押すと、その物の説明が出るようにしてください。伝えたいことは、',
      ],
      [
        '物を手に取って見られるようにする',
        '物を押すと、目の前で回しながら見られるようにしてください。',
      ],
      ['友だちに送るボタンを付ける', '開始画面に、友だちに送れる共有ボタンを付けてください。'],
      [
        'PC の画面でも試せるようにする',
        'PC で開いた人が、画面に出したかざす画像にスマホをかざして試せるようにしてください。',
      ],
      [
        '見つけた瞬間に光らせる',
        'かざす画像を見つけた瞬間に、光が走る演出を付けたいです。雰囲気に合うものを提案してください。',
      ],
      [
        '雪や紙吹雪を降らせる',
        '雪や紙吹雪のような周りの演出を付けたいです。雰囲気に合うものを提案してください。',
      ],
      [
        '絵に合う音を流す',
        'かざす画像の絵に合う音（波や雨、小鳥の声など）を、画像が見えている間、流したいです。合うものを提案してください。',
      ],
      ['花火を上げる', '花火が上がるようにしてください。'],
      [
        '押すと弾ける演出を付ける',
        '押すと紙吹雪などが出る演出を付けたいです。演出の候補を見せてください。',
      ],
      [
        '押すと音が鳴るようにする',
        '置いた物を押すと音が鳴るようにしたいです。雰囲気に合う音を提案してください。',
      ],
      [
        '登場のしかたを選ぶ',
        '置いた物が登場するときの動きを変えたいです。合う動きの候補を見せてください。',
      ],
      [
        '物に動きを付ける',
        '置いた物に、揺れたり弾んだりする動きを付けたいです。合う動きの候補を見せてください。',
      ],
      ['開始画面に動きを付ける', '開始画面の文や画像が、順番に現れる動きを付けてください。'],
      [
        '開始ボタンを目立たせる',
        '開始ボタンに、目を引く動きを付けたいです。動きの候補を見せてください。',
      ],
      [
        '見出しに飾りを付ける',
        '開始画面の見出しに、飾りを付けたいです。合う飾りの候補を見せてください。',
      ],
      [
        '開始画面に模様を付ける',
        '開始画面の背景に模様を付けたいです。雰囲気に合うものを提案してください。',
      ],
      [
        '開始画面に載せるものを足す',
        '開始画面に、流れやお知らせなどの部品を足したいです。合う部品の候補を見せてください。',
      ],
      [
        '季節や行事に合わせる',
        'お正月や夏祭りなど、季節や行事に合わせて全体を変えたいです。合うものの候補を見せてください。',
      ],
      ['色や雰囲気を変える', '全体の色や雰囲気を変えたいです。案をいくつか出してください。'],
    ]);
  });

  it('リンクのボタンか、リンクのある解説カードがあれば、ページへの案内を出さない', () => {
    const LINK = '申し込みや商品のページへ案内する';
    expect(labels({ ...bare, parts: [shape, link] })).not.toContain(LINK);
    expect(labels({ ...bare, parts: [card([buy])] })).not.toContain(LINK);
    expect(labels({ ...bare, parts: [card([])] })).toContain(LINK);
  });

  it('画面に出る部品があり、大きく動く登場の仕方をまだ使っていないときだけ、登場のしかたを選ぶ案を出す（entrance-choice-samples.md の R8）', () => {
    const wanted = (...parts: Part[]) => labels({ ...bare, parts }).includes('登場のしかたを選ぶ');
    const text: Part = { type: 'text', text: 'A', color: '#FFFFFF', ...at };
    const video: Part = { type: 'video', file: 'video-1.mp4', fitImage: true, loop: true, ...at };
    for (const appear of ['instant', 'fade', 'pop'] as const) {
      expect(wanted({ ...text, appear })).toBe(true);
    }
    for (const appear of ['stand', 'drop', 'spin'] as const) {
      expect(wanted(shape, { ...text, appear })).toBe(false);
    }
    expect(wanted()).toBe(false);
    expect(wanted(video)).toBe(true);
    expect(wanted({ ...video, appear: 'drop' }, { ...text, appear: 'fade' })).toBe(false);
    // 声だけの部品の appear は使われないので数えない
    const narration: Part = { type: 'narration', file: 'audio-1.mp3', ...at, appear: 'drop' };
    expect(wanted(narration)).toBe(false);
    expect(wanted(narration, { ...text, appear: 'fade' })).toBe(true);
  });

  it('動きを付けられる部品があり、どれにも動きが付いていないときだけ、動きを付ける案を出す（motion-choice-samples.md の R7）', () => {
    const wanted = (...parts: Part[]) => labels({ ...bare, parts }).includes('物に動きを付ける');
    const text: Part = { type: 'text', text: 'A', color: '#FFFFFF', ...at };
    const image: Part = { type: 'image', file: 'image-2.png', ...at };
    expect([shape, text, image, link].map((p) => wanted(p))).toEqual([true, true, true, true]);
    expect(labels(itConfig)).not.toContain('物に動きを付ける');
    expect(wanted(shape, { ...text, motion: 'still' })).toBe(true);
    expect(wanted(shape, { ...text, motion: 'float' })).toBe(false);
  });

  it('手に取れる部品（説明の無い 3D の形か画像）があり、手に取って見る設定が OFF のときだけ、それを出す（part-pick-up.md の R12）', () => {
    const PICK_UP = '物を手に取って見られるようにする';
    const on = { ...bare.features, pickUp: true };
    const off = { ...bare.features, pickUp: false };
    const explained = { ...shape, info: { heading: 'りんご', text: '' } };
    expect(labels({ ...bare, parts: [shape] })).toContain(PICK_UP);
    expect(labels({ ...bare, parts: [shape], features: off })).toContain(PICK_UP);
    expect(labels({ ...bare, parts: [shape], features: on })).not.toContain(PICK_UP);
    expect(labels({ ...bare, parts: [explained] })).not.toContain(PICK_UP);
    expect(labels({ ...bare, parts: [explained, shape] })).toContain(PICK_UP);
    expect(labels({ ...bare, parts: [link] })).not.toContain(PICK_UP);
    const { type: _, shape: __, color: ___, spin: ____, ...placed } = shape;
    const photo = { ...placed, type: 'image' as const, file: 'image-2.png' };
    expect(labels({ ...bare, parts: [photo] })).toContain(PICK_UP);
    expect(labels({ ...bare, parts: [{ ...photo, info: explained.info }] })).not.toContain(PICK_UP);
  });

  it('部品が上限（20 個）なら、ページへの案内を出さない', () => {
    const LINK = '申し込みや商品のページへ案内する';
    const parts = (n: number) => Array.from({ length: n }, () => shape);
    expect(labels({ ...bare, parts: parts(20) })).not.toContain(LINK);
    expect(labels({ ...bare, parts: parts(19) })).toContain(LINK);
  });

  it('演出を全部使っていれば出さない', () => {
    const config: ImageTrackingConfig = {
      ...bare,
      target: { file: 'image-1.jpg', showOnPc: true },
      parts: [{ ...link, motion: 'pulse', appear: 'drop' }],
      lp: {
        ...bare.lp,
        blocks: [logo, button, callout, share],
        entrance: 'rise',
        pattern: 'dots',
        buttonMotion: 'shine',
      },
      features: {
        fireworks: true,
        ambient: { type: 'snow', colors: ['#FFFFFF'], amount: 'few' },
        tap: { type: 'confetti', colors: ['#FFFFFF'] },
        tapSound: 'bell',
        ambientSound: 'waves',
        foundLight: 'frame',
      },
    };
    expect(labels(config)).toEqual(['季節や行事に合わせる', '色や雰囲気を変える']);
    const still = { ...config, lp: { ...config.lp, entrance: 'none' as const } };
    expect(labels(still)).toEqual([
      '開始画面に動きを付ける',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
    for (const buttonMotion of ['none', undefined] as const) {
      expect(labels({ ...config, lp: { ...config.lp, buttonMotion } })).toEqual([
        '開始ボタンを目立たせる',
        '季節や行事に合わせる',
        '色や雰囲気を変える',
      ]);
    }
    const off = { ...config, features: { ...config.features, tap: { type: 'none' as const } } };
    expect(labels(off)).toEqual([
      '押すと弾ける演出を付ける',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
    const hidden = { ...config, target: { file: 'image-1.jpg', showOnPc: false } };
    expect(labels(hidden)).toEqual([
      'PC の画面でも試せるようにする',
      '季節や行事に合わせる',
      '色や雰囲気を変える',
    ]);
  });
});
