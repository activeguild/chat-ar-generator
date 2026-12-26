import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import { nestedScripts, preloads } from '../../../test/runtimeImports';
import { type ImageTrackingConfig, parseImageTrackingConfig } from './config';
import { renderImageTrackingPage } from './page';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const HOW_TO =
  '使い方「許可」を選ぶカメラを使うために要りますカメラを画像に向ける画像の上に AR が現れます';
const embedded = (doc: Document) =>
  JSON.parse(doc.getElementById('ar-config')?.textContent ?? 'null');

describe('renderImageTrackingPage', () => {
  it('LP の「流れ」の手順に、絵を出す（lp-step-icons.md の R1）', () => {
    const steps = [
      { title: '読み取る', detail: '', icon: 'scan' as const },
      { title: '見せる', detail: '' },
    ];
    const blocks = [...itConfig.lp.blocks, { type: 'steps' as const, steps }];
    const doc = parse(renderImageTrackingPage({ ...itConfig, lp: { ...itConfig.lp, blocks } }));
    expect(
      [...doc.querySelectorAll('.lp-steps.lp-steps-pictures i')].map((e) => e.className),
    ).toEqual(['icon icon-scan']);
  });

  it('題名・説明・LP・案内・カメラの下地を出し、ランタイムを同じフォルダから読む', () => {
    const doc = parse(renderImageTrackingPage(itConfig));
    expect(doc.title).toBe('新商品のポスター');
    expect(doc.querySelector('meta[name="description"]')?.getAttribute('content')).toBe('');
    expect(
      Array.from(doc.querySelectorAll('link[rel="stylesheet"]')).map((l) => l.getAttribute('href')),
    ).toEqual(['./ar360.css', './image-tracking.css']);
    expect(doc.getElementById('xr')?.tagName).toBe('CANVAS');
    expect(doc.getElementById('gl')?.tagName).toBe('CANVAS');
    expect(doc.querySelector('#start h1')?.textContent).toBe('ポスターにかざそう');
    expect(doc.querySelector('#go')?.textContent).toBe('始める');
    const guide = doc.getElementById('guide');
    expect(guide?.hasAttribute('hidden')).toBe(true);
    expect(guide?.querySelector('img')?.getAttribute('src')).toBe('./image-1-guide.png');
    expect(guide?.textContent).toContain('この画像を、枠の中に大きく映してください');
    expect(guide?.querySelector('img')?.getAttribute('alt')).toBe('かざす画像');
    expect(guide?.className).toBe('sound-bottom');
    // 映し方のコツは、初めは隠しておき、出たら読み上げられる所に入れる
    const tips = guide?.querySelector('#aimTips');
    expect(tips?.hasAttribute('hidden')).toBe(true);
    expect(tips?.parentElement?.getAttribute('role')).toBe('status');
    expect(tips?.querySelector('p')?.textContent).toBe('見つからないときは');
    expect(Array.from(tips?.querySelectorAll('li') ?? [], (li) => li.textContent)).toEqual([
      '画像の全体を、画面に大きく映す',
      '光の反射や影がかからない向きにする',
      'スマホを止めて、ピントを合わせる',
    ]);
    const script = doc.querySelector('script[type="module"]')?.textContent ?? '';
    expect(script).toContain("from './three.module.js'");
    expect(script).toContain("from './image-tracking.js'");
    expect(script).toContain('startImageTracking(THREE');
    expect(doc.querySelector('base')).toBeNull();
    expect(embedded(doc)).toEqual(itConfig);
  });

  it('ほかの JavaScript から読まれるファイルを、ページを開いたときに先に読み始める', () => {
    const doc = parse(renderImageTrackingPage(itConfig));
    expect(preloads(doc)).toContain('./three.core.js');
    expect(preloads(doc)).toEqual(nestedScripts('image-tracking.js'));
  });

  it('LP で選んだボタンの色・形と書体を、体験中にも使う', () => {
    const { lp } = itConfig;
    const body = parse(renderImageTrackingPage(itConfig)).body;
    expect(body.className).toBe(`image-tracking lp-font-${lp.font} lp-btn-${lp.buttonRadius}`);
    expect(body.getAttribute('style')).toBe(
      `--lp-button: ${lp.buttonColor}; --lp-button-text: ${lp.buttonTextColor}`,
    );
  });

  it('ライセンス・クレジットの表記は画面に出さない（ライセンスは 8thwall-licenses.txt で配る）', () => {
    const html = renderImageTrackingPage(itConfig);
    expect(html).not.toMatch(/licen|8th ?wall|powered by/i);
  });

  it('音のボタンは設定の場所（上・下）に出し、none なら出さない', () => {
    const bottom = parse(renderImageTrackingPage(itConfig));
    expect(bottom.querySelector('.hud-bottom #snd')?.textContent).toBe('音あり');
    expect(bottom.querySelector('.hud-top #snd')).toBeNull();
    const top = parse(renderImageTrackingPage({ ...itConfig, ui: { sound: 'top' } }));
    expect(top.querySelector('.hud-top #snd')).not.toBeNull();
    const none = parse(renderImageTrackingPage({ ...itConfig, ui: { sound: 'none' } }));
    expect(none.getElementById('snd')).toBeNull();
    expect(none.querySelector('.hud-bottom #note')).not.toBeNull();
  });

  it('LP の注意書きを 360 度と同じ小さな文字の段落で出す（決定 191）', () => {
    const config: ImageTrackingConfig = {
      ...itConfig,
      lp: {
        ...itConfig.lp,
        blocks: [...itConfig.lp.blocks, { type: 'note', text: '※ 注意\n© 2026' }],
      },
    };
    expect(parseImageTrackingConfig(config)).toEqual({ ok: true, config });
    const doc = parse(renderImageTrackingPage(config));
    expect(doc.querySelector('#start .intro > p.lp-note:last-child')?.textContent).toBe(
      '※ 注意\n© 2026',
    );
  });

  it('LP の区切り線を 360 度と同じ要素で出す（決定 208）', () => {
    const config: ImageTrackingConfig = {
      ...itConfig,
      lp: { ...itConfig.lp, blocks: [{ type: 'divider' }, ...itConfig.lp.blocks] },
    };
    expect(parseImageTrackingConfig(config)).toEqual({ ok: true, config });
    const divider = parse(renderImageTrackingPage(config)).querySelector(
      '#start .intro > div.lp-divider:first-child',
    );
    expect(divider?.getAttribute('role')).toBe('separator');
    expect(divider?.innerHTML).toBe('');
  });

  it('LP のよくある質問を 360 度と同じ要素で出す（lp-faq.md の R1）', () => {
    const faq = { type: 'faq' as const, questions: [{ question: '有料？', answer: '無料です' }] };
    const config = { ...itConfig, lp: { ...itConfig.lp, blocks: [...itConfig.lp.blocks, faq] } };
    const item = parse(renderImageTrackingPage(config)).querySelector(
      '#start .intro > div.lp-faq:last-child > details',
    );
    expect(item?.textContent).toBe('有料？無料です');
  });

  it('LP の開催概要を 360 度と同じ要素で出す（lp-overview.md の R1）', () => {
    const overview = { type: 'overview' as const, rows: [{ label: '期間', value: '今月末まで' }] };
    const config = {
      ...itConfig,
      lp: { ...itConfig.lp, blocks: [...itConfig.lp.blocks, overview] },
    };
    const row = parse(renderImageTrackingPage(config)).querySelector(
      '#start .intro > dl.lp-overview:last-child > div',
    );
    expect(row?.innerHTML).toBe('<dt>期間</dt><dd>今月末まで</dd>');
  });

  it('LP の流れを 360 度と同じ要素で出す（lp-steps.md の R1）', () => {
    const steps = {
      type: 'steps' as const,
      steps: [
        { title: '体験する', detail: '' },
        { title: '見せる', detail: '店頭で' },
      ],
    };
    const config = { ...itConfig, lp: { ...itConfig.lp, blocks: [...itConfig.lp.blocks, steps] } };
    const items = parse(renderImageTrackingPage(config)).querySelectorAll(
      '#start .intro > ol.lp-steps:last-child > li',
    );
    expect([...items].map((li) => li.textContent)).toEqual(['体験する', '見せる店頭で']);
  });

  it('LP の写真の並びを 360 度と同じ要素で出す（lp-photos.md の R1）', () => {
    const photos = {
      type: 'photos' as const,
      photos: [
        { file: 'image-4.jpg', caption: '店内' },
        { file: 'image-5.jpg', caption: '' },
      ],
    };
    const config = { ...itConfig, lp: { ...itConfig.lp, blocks: [...itConfig.lp.blocks, photos] } };
    const images = parse(renderImageTrackingPage(config)).querySelectorAll(
      '#start .intro > ul.lp-photos:last-child > li > img',
    );
    expect([...images].map((i) => i.getAttribute('src'))).toEqual([
      './image-4.jpg',
      './image-5.jpg',
    ]);
  });

  it('LP のカウントダウンを 360 度と同じ要素で出す（lp-countdown.md の R1）', () => {
    const block = { label: '開催まで', at: '2026-12-31T18:00', done: '開催中です' };
    const blocks: ImageTrackingConfig['lp']['blocks'] = [
      ...itConfig.lp.blocks,
      { type: 'countdown', ...block },
    ];
    const config = { ...itConfig, lp: { ...itConfig.lp, blocks } };
    expect(parseImageTrackingConfig(config)).toEqual({ ok: true, config });
    const countdown = parse(renderImageTrackingPage(config)).querySelector<HTMLElement>(
      '#start .intro > .lp-countdown:last-child',
    );
    expect(countdown?.dataset).toMatchObject({ at: '2026-12-31T18:00+09:00', done: '開催中です' });
    expect(countdown?.querySelector('p')?.textContent).toBe('開催まで');
    expect(countdown?.querySelector('[role="timer"]')?.textContent).toBe('-日-時間-分-秒');
  });

  it('LP の共有ボタンを 360 度と同じ要素で出す（lp-share-button.md の R1）', () => {
    const config: ImageTrackingConfig = {
      ...itConfig,
      lp: { ...itConfig.lp, blocks: [...itConfig.lp.blocks, { type: 'share', text: '教える' }] },
    };
    expect(parseImageTrackingConfig(config)).toEqual({ ok: true, config });
    const share = parse(renderImageTrackingPage(config)).querySelector(
      '#start .intro > div.lp-share:last-child > button',
    );
    expect(share?.textContent).toBe('教える');
  });

  it('使い方の部品に、説明のある物があるときだけ、押せることを足す（part-tap-info.md の R8）', () => {
    const blocks: ImageTrackingConfig['lp']['blocks'] = [...itConfig.lp.blocks, { type: 'howTo' }];
    const howTo = (info?: { heading: string; text: string }) => {
      const at = { x: 0, y: 0, z: 0, size: 1, tilt: 0, appear: 'fade' } as const;
      const heart = { type: 'shape', shape: 'heart', color: '#FF0000', spin: false } as const;
      const parts = [...itConfig.parts, { ...heart, ...at, ...(info && { info }) }];
      const config = { ...itConfig, parts, lp: { ...itConfig.lp, blocks } };
      return parse(renderImageTrackingPage(config)).querySelector('#start .lp-how')?.textContent;
    };
    expect(howTo()).toBe(HOW_TO);
    expect(howTo({ heading: 'りんご', text: '' })).toBe(
      `${HOW_TO}「＋」の付いた物を押す説明が出ます`,
    );
  });

  it('使い方の部品に、手に取れる物があるときだけ、押すと手に取れることを足す（part-pick-up.md の R9）', () => {
    const at = { x: 0, y: 0, z: 0, size: 1, tilt: 0, appear: 'fade' } as const;
    const heart = { type: 'shape', shape: 'heart', color: '#FF0000', spin: false, ...at } as const;
    const photo = { type: 'image', file: 'image-1.jpg', ...at } as const;
    const text = { type: 'text', text: '新発売', color: '#FF0000', ...at } as const;
    const info = { heading: 'りんご', text: '' };
    const howTo = (parts: ImageTrackingConfig['parts'], pickUp?: boolean) => {
      const blocks: ImageTrackingConfig['lp']['blocks'] = [
        ...itConfig.lp.blocks,
        { type: 'howTo' },
      ];
      const features = { ...itConfig.features, ...(pickUp === undefined ? {} : { pickUp }) };
      const config = { ...itConfig, parts, features, lp: { ...itConfig.lp, blocks } };
      return parse(renderImageTrackingPage(config)).querySelector('#start .lp-how')?.textContent;
    };
    const TAKE = '物を押す手に取って、なぞって回しながら見られます';
    const INFO = '「＋」の付いた物を押す説明が出ます';
    expect(howTo([heart], true)).toBe(HOW_TO + TAKE);
    expect(howTo([photo], true)).toBe(HOW_TO + TAKE);
    expect(howTo([{ ...heart, info }, photo], true)).toBe(`${HOW_TO}「＋」の無い${TAKE}${INFO}`);
    expect(howTo([{ ...heart, info }, text], true)).toBe(HOW_TO + INFO);
    expect(howTo([text], true)).toBe(HOW_TO);
    expect(howTo([heart], false)).toBe(HOW_TO);
    expect(howTo([heart])).toBe(HOW_TO);
  });

  it('使い方の部品に、こすって出す部品があるときだけ、こすることを足す（part-scratch.md の R12）', () => {
    const howTo = (fields: { scratch?: boolean }) => {
      const at = { x: 0, y: 0, z: 0, size: 1, tilt: 0, appear: 'fade' } as const;
      const text = { type: 'text', text: '10% OFF', color: '#FF0000', ...at, ...fields } as const;
      const lp = { ...itConfig.lp, blocks: [...itConfig.lp.blocks, { type: 'howTo' as const }] };
      const page = renderImageTrackingPage({ ...itConfig, parts: [text], lp });
      return parse(page).querySelector('#start .lp-how')?.textContent;
    };
    expect(howTo({ scratch: true })).toBe(`${HOW_TO}銀色の面を指でこする隠れている物が出てきます`);
    expect(howTo({ scratch: false })).toBe(HOW_TO);
    expect(howTo({})).toBe(HOW_TO);
  });

  it('使い方の部品には画像トラッキングの使い方を出す', () => {
    const config: ImageTrackingConfig = {
      ...itConfig,
      lp: { ...itConfig.lp, blocks: [...itConfig.lp.blocks, { type: 'howTo' }] },
    };
    const doc = parse(renderImageTrackingPage(config));
    expect(doc.querySelector('#start .lp-how')?.textContent).toBe(HOW_TO);
    // 傾きセンサーは使わない。パソコンでは体験できないので、押すと開く欄も出さない
    expect(doc.querySelector('.lp-how details')).toBeNull();
  });

  it('「ぼかした背景」には、かざす画像をぼかして敷く', () => {
    const config: ImageTrackingConfig = {
      ...itConfig,
      lp: { ...itConfig.lp, background: { type: 'blurredPanorama' } },
    };
    const pano = parse(renderImageTrackingPage(config)).getElementById('lpPano');
    expect(pano?.getAttribute('style')).toBe('background-image: url("./image-1.jpg")');
  });

  it('文字は HTML として解釈させない（< を含む題名・JSON）', () => {
    const config = { ...itConfig, title: '</title><script>x</script>' };
    const html = renderImageTrackingPage(config);
    expect(parse(html).title).toBe('</title><script>x</script>');
    expect(html).not.toContain('<script>x');
  });

  it('編集のプレビューでは base と編集の指定を入れ、ランタイムをいまのものから読む', () => {
    const html = renderImageTrackingPage(itConfig, {
      base: '/ar/abc/',
      mode: 'lp',
      view: null,
      revision: 3,
      selected: 1,
    });
    const doc = parse(html);
    expect(doc.querySelector('base')?.getAttribute('href')).toBe('/ar/abc/');
    expect(doc.querySelector('link[rel="stylesheet"]')?.getAttribute('href')).toBe(
      '/editor/ar360.css',
    );
    expect(doc.querySelector('script[type="module"]')?.textContent).toContain(
      "from '/editor/image-tracking.js'",
    );
    expect(preloads(doc)).toEqual([]);
    expect(embedded(doc).editor).toEqual({
      mode: 'lp',
      view: null,
      selected: 1,
      focus: false,
      revision: 3,
    });
  });

  it('3D の編集画面（parts）では、three を /editor/ から読む importmap と、部品の編集の指定を入れる', () => {
    const html = renderImageTrackingPage(itConfig, {
      base: '/ar/abc/',
      mode: 'parts',
      selected: 2,
      gizmo: 'rotate',
      orbit: { azimuth: 0.5, elevation: 0.8, distance: 2 },
      still: true,
      revision: 3,
    });
    const doc = parse(html);
    expect(doc.querySelector('base')?.getAttribute('href')).toBe('/ar/abc/');
    const map = JSON.parse(doc.querySelector('script[type="importmap"]')?.textContent ?? 'null');
    expect(map).toEqual({ imports: { three: '/editor/three.module.js' } });
    // 先読みが importmap より前にあると、importmap が効かないブラウザがある
    expect(preloads(doc)).toEqual([]);
    // importmap はモジュールより前に置かないと効かない
    expect(html.indexOf('type="importmap"')).toBeLessThan(html.indexOf('type="module"'));
    expect(embedded(doc).editor).toEqual({
      mode: 'parts',
      selected: 2,
      gizmo: 'rotate',
      orbit: { azimuth: 0.5, elevation: 0.8, distance: 2 },
      still: true,
      revision: 3,
    });
  });

  it('LP の編集・書き出すページには importmap を入れない', () => {
    expect(renderImageTrackingPage(itConfig)).not.toContain('importmap');
    const lp = renderImageTrackingPage(itConfig, {
      base: '/',
      mode: 'lp',
      view: null,
      revision: 3,
      selected: null,
    });
    expect(lp).not.toContain('importmap');
  });
});
