import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nestedScripts, preloads } from '../../../test/runtimeImports';
import { type Ar360Config, type LpBlock, STEP_ICONS } from './config';
import { placeObjects } from './layout';
import { renderAr360Page } from './page';

const config: Ar360Config = {
  title: '夜の森で探そう',
  description: '周りに隠れた光を見つけよう',
  background: { type: 'image', file: 'pano-1.jpg' },
  objects: [
    { shape: 'box', color: '#FF0000', label: 'A' },
    { shape: 'cone', color: '#00FF00', label: 'B' },
    { shape: 'sphere', color: '#0000FF', label: '' },
  ],
  layout: { type: 'ring', distance: 5 },
  lp: {
    align: 'center',
    verticalPosition: 'center',
    background: { type: 'solid', color: '#FBF7EF' },
    textColor: '#14213D',
    buttonColor: '#F2A541',
    buttonTextColor: '#14213D',
    font: 'gothic',
    buttonRadius: 'rounded',
    blocks: [
      { type: 'heading', text: 'LP の見出し', size: 'large' },
      { type: 'text', text: 'LP の本文' },
      { type: 'howTo' },
      { type: 'button', text: '始める' },
    ],
  },
  ui: {
    compass: 'top',
    viewToggle: 'bottom',
    sound: 'bottom',
    recenter: 'bottom',
    counter: 'top',
    reticle: true,
  },
  features: { findGame: true, spatialAudio: true, fireworks: true, walking: true },
};

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const render = (patch: Partial<Ar360Config> = {}) =>
  parse(renderAr360Page({ ...config, ...patch }));
const lp = (patch: Partial<Ar360Config['lp']>) => ({ lp: { ...config.lp, ...patch } });
const ui = (patch: Partial<Ar360Config['ui']>) => ({ ui: { ...config.ui, ...patch } });
const NO_FEATURES = { findGame: false, spatialAudio: false, fireworks: false, walking: false };
const NO_UI: Ar360Config['ui'] = {
  compass: 'none',
  viewToggle: 'none',
  sound: 'none',
  recenter: 'none',
  counter: 'none',
  reticle: false,
};
const ids = (el: Element | null | undefined) =>
  Array.from(el?.querySelectorAll('[id]') ?? []).map((e) => e.id);

describe('renderAr360Page の LP', () => {
  const blocks = (...items: LpBlock[]) => lp({ blocks: items });
  const intro = (doc: Document) =>
    Array.from(doc.querySelector('#start .intro')?.children ?? []).map((e) =>
      [e.tagName.toLowerCase(), ...e.classList].join('.'),
    );

  it('部品を設定の順に並べ、ページのタイトルと説明文は head に入れる', () => {
    const doc = render(
      blocks(
        { type: 'logo', file: 'image-3.png', alt: 'ロゴ' },
        { type: 'heading', text: '夜の宝探し', size: 'large' },
        { type: 'text', text: '星を 5 つ探そう' },
        { type: 'list', items: ['1 つめ', '2 つめ'] },
        { type: 'spacer', size: 'medium' },
        { type: 'button', text: '探しに行く' },
        { type: 'heading', text: '注意', size: 'small' },
        { type: 'howTo' },
      ),
    );
    expect(doc.title).toBe('夜の森で探そう');
    expect(doc.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      '周りに隠れた光を見つけよう',
    );
    expect(intro(doc)).toEqual([
      'img.lp-logo',
      'h1.lp-h-large',
      'p.lead',
      'ul.lp-list',
      'div.lp-spacer.lp-spacer-medium',
      'button',
      'h2.lp-h-small',
      'div.lp-how',
    ]);
    expect(doc.querySelector('#start h1')?.textContent).toBe('夜の宝探し');
    // 「使い方」のすぐ上に見出しがあれば、部品の見出しは出さない
    expect(Array.from(doc.querySelectorAll('#start h2')).map((e) => e.textContent)).toEqual([
      '注意',
    ]);
    expect(doc.querySelector('#start .lead')?.textContent).toBe('星を 5 つ探そう');
    expect(
      Array.from(doc.querySelectorAll('#start .lp-list li')).map((li) => li.textContent),
    ).toEqual(['1 つめ', '2 つめ']);
    expect(doc.querySelector('#start .lp-list')?.outerHTML).toBe(
      '<ul class="lp-list"><li>1 つめ</li><li>2 つめ</li></ul>',
    );
    expect(doc.querySelector('.lp-spacer')?.getAttribute('aria-hidden')).toBe('true');
    expect(doc.getElementById('go')?.textContent).toBe('探しに行く');
    // スクリプトを読み終えるまでは押せない（押しても何も起きないため）
    expect(doc.getElementById('go')).toHaveProperty('disabled', true);
  });

  it('見出しの大きさはクラスで、最初の見出しだけ h1 にする', () => {
    const doc = render(
      blocks(
        { type: 'heading', text: 'a', size: 'medium' },
        { type: 'heading', text: 'b', size: 'large' },
        { type: 'button', text: '始める' },
      ),
    );
    expect(intro(doc)).toEqual(['h1.lp-h-medium', 'h2.lp-h-large', 'button']);
  });

  it('画像とロゴは同じフォルダの画像を読み、幅・角丸・代わりの文を付ける', () => {
    const doc = render(
      blocks(
        { type: 'image', file: 'image-2.jpg', width: 'full', rounded: true, alt: '夜の森' },
        { type: 'image', file: 'image-4.png', width: 'small', rounded: false, alt: '' },
        { type: 'logo', file: 'image-3.png', alt: '' },
        { type: 'button', text: '始める' },
      ),
    );
    const imgs = Array.from(doc.querySelectorAll('#start img'));
    expect(imgs.map((i) => [i.getAttribute('src'), i.className, i.getAttribute('alt')])).toEqual([
      ['./image-2.jpg', 'lp-image lp-image-full lp-rounded', '夜の森'],
      ['./image-4.png', 'lp-image lp-image-small', ''],
      ['./image-3.png', 'lp-logo', ''],
    ]);
    expect(
      render(
        blocks(
          { type: 'image', file: 'image-2.jpg', width: 'medium', rounded: false, alt: '' },
          { type: 'button', text: 'a' },
        ),
      ).querySelector('#start img')?.className,
    ).toBe('lp-image lp-image-medium');
  });

  it.each([
    ['left', 'top', 'gothic', 'square'],
    ['center', 'center', 'mincho', 'rounded'],
    ['center', 'bottom', 'rounded', 'pill'],
  ] as const)(
    '揃え %s・縦 %s・書体 %s・ボタンの角 %s をクラスで指定する',
    (align, v, font, radius) => {
      expect(
        render(lp({ align, verticalPosition: v, font, buttonRadius: radius })).getElementById(
          'start',
        )?.className,
      ).toBe(`lp lp-align-${align} lp-v-${v} lp-font-${font} lp-btn-${radius}`);
    },
  );

  it('配色を CSS 変数で指定する（単色の背景）', () => {
    const style = render(
      lp({
        background: { type: 'solid', color: '#102040' },
        textColor: '#FFFFFF',
        buttonColor: '#F2A541',
        buttonTextColor: '#14213D',
      }),
    )
      .getElementById('start')
      ?.getAttribute('style');
    expect(style).toBe(
      '--lp-bg: #102040; --lp-text: #FFFFFF; --lp-button: #F2A541; --lp-button-text: #14213D',
    );
  });

  it('2 色のグラデーションの背景', () => {
    const doc = render(lp({ background: { type: 'gradient', from: '#102040', to: '#406080' } }));
    expect(doc.getElementById('start')?.getAttribute('style')).toContain(
      '--lp-bg: linear-gradient(#102040, #406080);',
    );
    expect(doc.getElementById('lpPano')).toBeNull();
    expect(doc.getElementById('lpImage')).toBeNull();
  });

  it('360 度背景をぼかして敷くときは、ぼかす下地を置く', () => {
    const doc = render(lp({ background: { type: 'blurredPanorama' } }));
    expect(doc.getElementById('start')?.getAttribute('style')).toContain('--lp-bg: #000000;');
    const pano = doc.getElementById('lpPano');
    expect(pano?.parentElement?.id).toBe('start');
    expect(pano?.getAttribute('aria-hidden')).toBe('true');
    expect(render().getElementById('lpPano')).toBeNull();
    // アップロードした画像は、ランタイムが敷く
    expect(pano?.hasAttribute('style')).toBe(false);
  });

  it('用意した景色をぼかして敷くときは、粗い景色を HTML に書く（scene-fast-preview.md の R5）', () => {
    const background = { type: 'scene', scene: 'sakura-day' } as const;
    const blurred = render({ background, ...lp({ background: { type: 'blurredPanorama' } }) });
    expect(blurred.getElementById('lpPano')?.getAttribute('style')).toBe(
      'background-image: url("./scene-sakura-day-preview.jpg")',
    );
    expect(render({ background }).getElementById('lpPano')).toBeNull();
    // 編集画面のプレビューでも同じ（まだ書き出していない景色も /ar/<ID>/ から読める）
    const preview = parse(
      renderAr360Page(
        { ...config, background, ...lp({ background: { type: 'blurredPanorama' } }) },
        { base: '/ar/p1/', mode: 'lp', view: null, selected: null, revision: 0 },
      ),
    );
    expect(preview.querySelector('base')?.getAttribute('href')).toBe('/ar/p1/');
    expect(preview.getElementById('lpPano')?.getAttribute('style')).toBe(
      'background-image: url("./scene-sakura-day-preview.jpg")',
    );
  });

  it('アップロードした画像の背景は、画像と暗くする度合いを下地に指定する', () => {
    const doc = render(lp({ background: { type: 'image', file: 'image-5.jpg', dim: 0.4 } }));
    expect(doc.getElementById('start')?.getAttribute('style')).toContain('--lp-bg: #000000;');
    const image = doc.getElementById('lpImage');
    expect(image?.parentElement?.id).toBe('start');
    expect(image?.getAttribute('aria-hidden')).toBe('true');
    expect(image?.getAttribute('style')).toBe(
      'background-image: url("./image-5.jpg"); --lp-dim: 0.4',
    );
    expect(doc.getElementById('lpPano')).toBeNull();
    expect(render().getElementById('lpImage')).toBeNull();
  });

  it('操作説明は ON の機能に合わせる', () => {
    expect(render().querySelector('#start .lp-how')?.textContent).toBe(
      '遊び方「許可」を選ぶ傾きに合わせて景色を動かすために使いますスマホを動かして見回すセンサーを使えないときは、画面をなぞって見回せます物を照準に合わせて待つ押しても見つけられますパソコンでの操作・拡大などパソコンでは、ドラッグ（または←・→キー）で見回せます。W・Sキー（または↑・↓キー）で前後に移動できます。360度画像の背景では、ピンチやマウスのホイールで拡大できます。「カメラ」を押すと、カメラに映る実際の景色に切り替わります。',
    );
    expect(
      render({ features: NO_FEATURES, ui: NO_UI }).querySelector('#start .lp-how')?.textContent,
    ).toBe(
      '使い方「許可」を選ぶ傾きに合わせて景色を動かすために使いますスマホを動かして見回すセンサーを使えないときは、画面をなぞって見回せますパソコンでの操作・拡大などパソコンでは、ドラッグ（または←・→・↑・↓キー）で見回せます。360度画像の背景では、ピンチやマウスのホイールで拡大できます。',
    );
    expect(render(blocks({ type: 'button', text: 'a' })).querySelector('.lp-how')).toBeNull();
  });

  it('照準を出さないときの操作説明は照準に触れない（見つめる判定は残る）', () => {
    const text = render(ui({ reticle: false })).querySelector('#start .lp-how')?.textContent;
    expect(text).toContain('物を画面の真ん中に合わせて待つ押しても見つけられます');
    expect(text).not.toContain('照準');
  });

  it('回る物があるときの操作説明は、押して見つけることを書く（回る物は見つめても見つからない）', () => {
    const base = config.objects[0] as Ar360Config['objects'][number];
    const orbiting = { ...base, orbit: 'slow' as const };
    const text = (patch: Partial<Ar360Config>) =>
      render(patch).querySelector('#start .lp-how')?.textContent;
    expect(text({ objects: [base, orbiting] })).toContain(
      '物を照準に合わせて待つ回っている物は、押して見つけます',
    );
    const all = text({ objects: [orbiting, orbiting] });
    expect(all).toContain('回っている物を押す押すと見つかります');
    expect(all).not.toContain('合わせて待つ');
    expect(text({ objects: [orbiting], features: NO_FEATURES })).not.toContain('見つけ');
  });

  it('はずれの物があれば、探す物だけを数え、照準を隠し、操作説明はタップだけにする', () => {
    const base = config.objects[0] as Ar360Config['objects'][number];
    const objects = [base, { ...base, decoy: true }, base, { ...base, decoy: true }];
    const doc = render({ objects });
    expect(doc.getElementById('count')?.textContent).toBe('見つけた 0 / 2');
    expect(doc.getElementById('done')?.textContent).toBe('2つ全部見つけました');
    expect(doc.getElementById('reticle')?.hasAttribute('hidden')).toBe(true);
    const text = doc.querySelector('#start .lp-how')?.textContent;
    expect(text).toContain('探している物を押すはずれの物も混ざっています');
    expect(text).not.toContain('合わせて待つ');
    // 見つけるゲームが OFF なら、はずれは効かない
    const off = render({ objects, features: NO_FEATURES, ui: NO_UI });
    expect(off.querySelector('#start .lp-how')?.textContent).not.toContain('はずれ');
    // 編集画面で OFF にしただけの間は、見つけた数の欄が残る
    const counting = render({ objects, features: NO_FEATURES, ui: { ...NO_UI, counter: 'top' } });
    expect(counting.getElementById('count')?.textContent).toBe('見つけた 0 / 4');
    // 全部が回っていても、はずれの説明だけにする
    const orbiting = objects.map((o) => ({ ...o, orbit: 'slow' as const }));
    const all = render({ objects: orbiting }).querySelector('#start .lp-how')?.textContent;
    expect(all).toContain('はずれの物も混ざっています');
    expect(all).not.toContain('回っている物');
  });

  it('文言の HTML は実行せず、記号は文字参照にする', () => {
    const html = renderAr360Page({
      ...config,
      title: `A & "B" 'C' <D>`,
      description: `x & 'y'`,
      ...blocks(
        { type: 'heading', text: '<img src=x onerror=alert(1)>', size: 'large' },
        { type: 'text', text: '<b>b</b>' },
        { type: 'list', items: ['<u>u</u>'] },
        { type: 'image', file: 'image-1.png', width: 'full', rounded: false, alt: '"><b>' },
        { type: 'logo', file: 'image-2.png', alt: `'<i>` },
        { type: 'button', text: '<i>go</i>' },
      ),
    });
    expect(html).toContain('<title>A &amp; &quot;B&quot; &#39;C&#39; &lt;D&gt;</title>');
    expect(html).toContain('<meta name="description" content="x &amp; &#39;y&#39;">');
    expect(html).toContain('alt="&quot;&gt;&lt;b&gt;"');
    const doc = parse(html);
    // ページ自身の絵（i.icon）は数えない
    expect(doc.querySelector('b, u, i:not(.icon)')).toBeNull();
    expect(doc.querySelectorAll('img')).toHaveLength(2);
    expect(doc.querySelector('#start h1')?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(doc.querySelector('#start .lp-list li')?.textContent).toBe('<u>u</u>');
    expect(doc.querySelector('.lp-logo')?.getAttribute('alt')).toBe(`'<i>`);
    expect(doc.getElementById('go')?.textContent).toBe('<i>go</i>');
  });

  it('注意書きは開始ボタンの下にも置け、文字のまま小さな文字の段落にする（R13・決定 188）', () => {
    const html = renderAr360Page({
      ...config,
      ...blocks(
        { type: 'heading', text: '見出し', size: 'large' },
        { type: 'button', text: '始める' },
        { type: 'note', text: '※ 周りに気をつけて\n<a href="https://example.com">x</a>' },
      ),
    });
    const doc = parse(html);
    expect(intro(doc)).toEqual(['h1.lp-h-large', 'button', 'p.lp-note']);
    const note = doc.querySelector('#start .lp-note');
    expect(note?.textContent).toBe('※ 周りに気をつけて\n<a href="https://example.com">x</a>');
    expect(doc.querySelector('#start a')).toBeNull();
  });

  it('区切り線は部品の間に区切りの要素として置く（R13・決定 206）', () => {
    const html = renderAr360Page({
      ...config,
      ...blocks(
        { type: 'text', text: '説明' },
        { type: 'divider' },
        { type: 'button', text: '始める' },
      ),
    });
    const doc = parse(html);
    // 線を薄くする不透明度を部品そのものに掛けると、編集画面の選んだ枠まで薄くなるので、線は中の擬似要素で描く
    expect(intro(doc)).toEqual(['p.lead', 'div.lp-divider', 'button']);
    expect(doc.querySelector('.lp-divider')?.getAttribute('role')).toBe('separator');
    // 中身を持たない（線は CSS の擬似要素。中身があると LP の編集画面で押せる範囲が変わる）
    expect(doc.querySelector('.lp-divider')?.innerHTML).toBe('');
  });

  it('よくある質問は、質問ごとに閉じた開閉の欄で出し、文は文字として出す（lp-faq.md の R1・R2）', () => {
    const doc = render(
      blocks(
        { type: 'button', text: '始める' },
        {
          type: 'faq',
          questions: [
            { question: '<b>有料</b>？', answer: '無料です\n<i>通信料</i>は別です' },
            { question: '期間は？', answer: '今月末まで' },
          ],
        },
      ),
    );
    expect(intro(doc)).toEqual(['button', 'div.lp-faq']);
    const items = [...doc.querySelectorAll<HTMLDetailsElement>('#start .lp-faq > details')];
    expect(items.map((d) => [d.open, d.children.length])).toEqual([
      [false, 2],
      [false, 2],
    ]);
    expect(items.map((d) => d.querySelector('summary')?.textContent)).toEqual([
      '<b>有料</b>？',
      '期間は？',
    ]);
    expect(items.map((d) => d.querySelector('p')?.textContent)).toEqual([
      '無料です\n<i>通信料</i>は別です',
      '今月末まで',
    ]);
  });

  it('開催概要は、項目と内容の組を並べた説明の一覧で出し、文は文字として出す（lp-overview.md の R1・R2）', () => {
    const doc = render(
      blocks(
        {
          type: 'overview',
          rows: [
            { label: '<b>期間</b>', value: '3 月 20 日から\n<i>雨天中止</i>' },
            { label: '参加費', value: '無料' },
          ],
        },
        { type: 'button', text: '始める' },
      ),
    );
    expect(intro(doc)).toEqual(['dl.lp-overview', 'button']);
    const rows = [...doc.querySelectorAll('#start .lp-overview > div')];
    expect(rows.map((r) => [...r.children].map((c) => [c.tagName, c.textContent]))).toEqual([
      [
        ['DT', '<b>期間</b>'],
        ['DD', '3 月 20 日から\n<i>雨天中止</i>'],
      ],
      [
        ['DT', '参加費'],
        ['DD', '無料'],
      ],
    ]);
    expect(doc.querySelector('.lp-overview b, .lp-overview i')).toBeNull();
  });

  it('流れは、番号つきの一覧で順に出し、空・空白だけの説明は出さず、文は文字として出す（lp-steps.md の R1・R2）', () => {
    const doc = render(
      blocks(
        { type: 'button', text: '始める' },
        {
          type: 'steps',
          steps: [
            { title: '<b>体験</b>する', detail: '' },
            { title: '見せる', detail: '1 階\n<i>受付</i>で', icon: 'none' },
            { title: '受け取る', detail: ' \n　' },
          ],
        },
      ),
    );
    expect(intro(doc)).toEqual(['button', 'ol.lp-steps']);
    const items = [...doc.querySelectorAll('#start .lp-steps > li > div')];
    expect(items.map((r) => [...r.children].map((c) => [c.tagName, c.textContent]))).toEqual([
      [['STRONG', '<b>体験</b>する']],
      [
        ['STRONG', '見せる'],
        ['P', '1 階\n<i>受付</i>で'],
      ],
      [['STRONG', '受け取る']],
    ]);
    expect(doc.querySelector('.lp-steps b, .lp-steps i')).toBeNull();
    // Safari は list-style: none の一覧を、role が無いと一覧として読み上げない
    expect(doc.querySelector('.lp-steps')?.getAttribute('role')).toBe('list');
  });

  it('絵のある手順は、丸に入れる絵を文の前に持つ。絵の無い手順は番号のまま（lp-step-icons.md の R2・R3）', () => {
    const doc = render(
      blocks(
        { type: 'button', text: '始める' },
        {
          type: 'steps',
          steps: [
            { title: '撮る', detail: '', icon: 'camera' },
            { title: '見せる', detail: '' },
            { title: '受け取る', detail: '', icon: 'gift' },
          ],
        },
      ),
    );
    expect(intro(doc)).toEqual(['button', 'ol.lp-steps.lp-steps-pictures']);
    expect(
      [...doc.querySelectorAll('.lp-steps > li')].map((li) => [
        li.className,
        li.querySelector('i')?.className,
        li.querySelector('i')?.getAttribute('aria-hidden'),
        li.lastElementChild?.textContent,
      ]),
    ).toEqual([
      ['lp-step-picture', 'icon icon-shoot', 'true', '撮る'],
      ['', undefined, undefined, '見せる'],
      ['lp-step-picture', 'icon icon-gift', 'true', '受け取る'],
    ]);
  });

  it('流れに選べる絵は、どれも ar360.css に形がある（lp-step-icons.md の R1）', async () => {
    const css = await readFile(join(process.cwd(), 'runtime', 'ar360.css'), 'utf8');
    for (const icon of STEP_ICONS) {
      const steps = [
        { title: '1', detail: '', icon },
        { title: '2', detail: '' },
      ];
      const doc = render(blocks({ type: 'button', text: '始める' }, { type: 'steps', steps }));
      const name = doc.querySelector('.lp-steps i')?.classList[1];
      expect(name).toBe(icon === 'camera' ? 'icon-shoot' : `icon-${icon}`);
      expect(css).toContain(`\n.${name} {\n  --icon: url(`);
    }
  });

  it('写真の並びは、順に画像と説明を出す。説明は文字として出し、空白だけなら出さない（lp-photos.md の R1・R2）', () => {
    const doc = render(
      blocks(
        { type: 'button', text: '始める' },
        {
          type: 'photos',
          photos: [
            { file: 'image-4.jpg', caption: '<b>店内</b>の様子' },
            { file: 'image-5.png', caption: ' 　' },
          ],
        },
      ),
    );
    expect(intro(doc)).toEqual(['button', 'ul.lp-photos']);
    const list = doc.querySelector('#start .lp-photos');
    // Safari は list-style: none の一覧を、role が無いと一覧として読み上げない。キーだけでも横に動かせる
    expect(list?.getAttribute('role')).toBe('list');
    expect(list?.getAttribute('tabindex')).toBe('0');
    expect(list?.getAttribute('aria-label')).toBe('写真');
    const items = [...(list?.children ?? [])].map((li) =>
      [...li.children].map((c) =>
        c.tagName === 'IMG'
          ? [c.getAttribute('src'), c.getAttribute('alt'), c.getAttribute('loading')]
          : [c.tagName, c.textContent],
      ),
    );
    expect(items).toEqual([
      // 説明があれば、同じ文を 2 回読ませない
      [
        ['./image-4.jpg', '', 'lazy'],
        ['SPAN', '<b>店内</b>の様子'],
      ],
      [['./image-5.png', '写真 2', 'lazy']],
    ]);
  });

  it('共有ボタンは、案内を出す場所と一緒に、置いた順で出す。読み終えるまで押せず、文言は文字として出す（lp-share-button.md の R1）', () => {
    const doc = parse(
      renderAr360Page({
        ...config,
        ...blocks(
          { type: 'button', text: '始める' },
          { type: 'share', text: '<b>友だち</b>に教える' },
        ),
      }),
    );
    expect(intro(doc)).toEqual(['button', 'div.lp-share']);
    const button = doc.querySelector<HTMLButtonElement>('#start .lp-share > button');
    expect(button?.textContent).toBe('<b>友だち</b>に教える');
    expect(button?.type).toBe('button');
    expect(button?.disabled).toBe(true);
    const note = doc.querySelector('#start .lp-share > [role="status"]');
    expect(note?.textContent).toBe('');
  });
});

describe('renderAr360Page の体験中の UI', () => {
  it('上と下に、選んだ部品を決まった順で置く。案内は常に下の先頭', () => {
    const doc = render();
    expect(ids(doc.querySelector('.hud-top'))).toEqual(['count', 'tape']);
    expect(ids(doc.querySelector('.hud-bottom'))).toEqual([
      'lookHint',
      'note',
      'snd',
      'reset',
      'mCam',
    ]);
    // 見つけた数と目盛りは 1 つの面に、操作は 1 段の帯にまとめる
    expect(ids(doc.querySelector('.hud-top > .status.has-tape'))).toEqual(['count', 'tape']);
    const dock = doc.querySelector('.hud-bottom > .dock');
    expect(ids(dock)).toEqual(['snd', 'reset', 'mCam']);
    expect(dock?.getAttribute('role')).toBe('group');
    expect(dock?.getAttribute('aria-label')).toBe('操作');
    const moved = render(
      ui({
        compass: 'bottom',
        counter: 'bottom',
        viewToggle: 'top',
        sound: 'top',
        recenter: 'top',
      }),
    );
    expect(ids(moved.querySelector('.hud-top'))).toEqual(['snd', 'reset', 'mCam']);
    expect(ids(moved.querySelector('.hud-bottom'))).toEqual(['lookHint', 'note', 'count', 'tape']);
  });

  it('撮影ボタンの無い帯に印を付ける（撮影までの秒を数えている間のカードが、撮影のある帯だけを残す）', () => {
    const doc = render({ ui: { ...NO_UI, sound: 'top', photo: 'bottom' } });
    const docks = [...doc.querySelectorAll('.dock')];
    expect(docks.map((dock) => dock.className)).toEqual(['dock no-shutter', 'dock']);
  });

  it('見つけた数だけの面と、目盛りの面を見分ける（説明を読む間は、目盛りだけを残す）', () => {
    const doc = render(ui({ counter: 'top', compass: 'bottom' }));
    expect(doc.querySelector('.hud-top > .status')?.className).toBe('status');
    expect(doc.querySelector('.hud-bottom > .status')?.className).toBe('status has-tape');
  });

  it('LP で選んだボタンの色・形と書体を、体験中にも使う', () => {
    const html = renderAr360Page(config);
    expect(html).toContain(
      '<body class="lp-font-gothic lp-btn-rounded" style="--lp-button: #F2A541; --lp-button-text: #14213D">',
    );
  });

  it('出さない部品は置かない（案内だけは残す）', () => {
    const doc = render({ features: NO_FEATURES, ui: NO_UI });
    expect(ids(doc.querySelector('.hud-top'))).toEqual([]);
    expect(ids(doc.querySelector('.hud-bottom'))).toEqual(['lookHint', 'note']);
    // 出すまでは空（docs/specs/ar360-look-hint.md）
    expect(doc.getElementById('lookHint')?.childNodes).toHaveLength(0);
    expect(doc.getElementById('lookHint')?.getAttribute('role')).toBe('status');
    expect(doc.getElementById('note')?.getAttribute('role')).toBe('status');
    expect(doc.getElementById('done')).toBeNull();
  });

  it('部品の文言と初期状態', () => {
    const doc = render();
    expect(doc.getElementById('tape')?.getAttribute('aria-label')).toBe('向きの目盛り');
    expect(doc.getElementById('count')?.textContent).toBe('見つけた 0 / 3');
    // 体験は 360 度画像の景色から始まる（scene-background.md の R7）
    expect(doc.getElementById('mCam')?.textContent).toBe('カメラ');
    expect(doc.getElementById('snd')?.textContent).toBe('音あり');
    expect(doc.getElementById('reset')?.textContent).toBe('正面へ');
    expect(doc.getElementById('reset')?.getAttribute('aria-label')).toBe('正面へ戻る');
    expect(doc.getElementById('done')?.textContent).toBe('3つ全部見つけました');
    expect(doc.getElementById('cam')?.hasAttribute('playsinline')).toBe(true);
  });

  it('照準は見つめる判定に使うため常に置き、出さない設定なら隠す', () => {
    expect(render().getElementById('reticle')?.hasAttribute('hidden')).toBe(false);
    const hidden = render(ui({ reticle: false })).getElementById('reticle');
    expect(hidden?.hasAttribute('hidden')).toBe(true);
    expect(hidden?.querySelector('#prog')).not.toBeNull();
  });

  it('見つけるゲームが ON なら、見つけた数を出さない設定でも完了の表示は置く', () => {
    const doc = render(ui({ counter: 'none' }));
    expect(doc.getElementById('done')).not.toBeNull();
    // 文字だけ消えて、地の付いた空の枠が残らない
    expect(doc.getElementById('count')).toBeNull();
    expect(render(ui({ counter: 'none', compass: 'none' })).querySelector('.status')).toBeNull();
  });
});

describe('renderAr360Page の撮影ボタン（R26）', () => {
  it('撮影ボタンは帯の真ん中に置き、写真のプレビューと白く光る幕も置く', () => {
    const bottom = render(ui({ photo: 'bottom' }));
    expect(ids(bottom.querySelector('.hud-bottom'))).toEqual([
      'lookHint',
      'note',
      'snd',
      'reset',
      'photo',
      'photoTimer',
      'mCam',
    ]);
    expect(bottom.getElementById('photo')?.getAttribute('aria-label')).toBe('撮影');
    expect(bottom.getElementById('photo')?.getAttribute('type')).toBe('button');
    const top = render(ui({ photo: 'top' }));
    expect(ids(top.querySelector('.hud-top'))).toEqual(['count', 'tape', 'photo', 'photoTimer']);
    expect(ids(top.querySelector('.hud-bottom'))).not.toContain('photo');
  });

  it('撮影のすぐ後にタイマーを置き、残りの秒数を出す所を空で置く（photo-timer.md）', () => {
    const doc = render(ui({ photo: 'bottom' }));
    const timer = doc.querySelector('#photo + #photoTimer');
    expect(timer?.textContent).toBe('タイマー');
    expect(timer?.getAttribute('aria-label')).toBe('タイマー なし');
    const count = doc.getElementById('photoCount');
    expect(count?.textContent).toBe('');
    expect(count?.getAttribute('role')).toBe('status');
    const none = render(ui({ photo: 'none' }));
    expect(none.getElementById('photoTimer')).toBeNull();
    expect(none.getElementById('photoCount')).toBeNull();
  });

  it('写真のプレビューは最初は隠し、「保存・共有」と「閉じる」を持つ', () => {
    const doc = render(ui({ photo: 'bottom' }));
    const view = doc.getElementById('photoView');
    expect(view?.hasAttribute('hidden')).toBe(true);
    expect(view?.getAttribute('role')).toBe('dialog');
    expect(view?.getAttribute('aria-modal')).toBe('true');
    expect(view?.getAttribute('aria-label')).toBe('撮影した写真');
    expect(view?.querySelector('img')?.id).toBe('photoImg');
    expect(view?.querySelector('img')?.getAttribute('alt')).toBe('撮影した写真');
    expect(
      Array.from(view?.querySelectorAll('button') ?? []).map((b) => [
        b.id,
        b.getAttribute('aria-label') ?? b.textContent,
      ]),
    ).toEqual([
      ['photoSave', '保存・共有'],
      ['photoClose', '閉じる'],
    ]);
    expect(doc.getElementById('flash')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('白く光る幕はプレビューの上に重なるよう、プレビューより後に置く（決定 159）', () => {
    const html = renderAr360Page({ ...config, ...ui({ photo: 'top' }) });
    expect(html.indexOf('<div id="flash"')).toBeGreaterThan(html.indexOf('<div id="photoView"'));
  });

  it('出さない・設定に無いときは、ボタンもプレビューも幕も置かない', () => {
    for (const doc of [render(ui({ photo: 'none' })), render()]) {
      expect(doc.getElementById('photo')).toBeNull();
      expect(doc.getElementById('photoView')).toBeNull();
      expect(doc.getElementById('flash')).toBeNull();
    }
  });

  it('どの機能とも組み合わせられる（機能をすべて OFF にしても出せる）', () => {
    const doc = render({ features: NO_FEATURES, ui: { ...NO_UI, photo: 'top' } });
    expect(ids(doc.querySelector('.hud-top'))).toEqual(['photo', 'photoTimer']);
  });
});

describe('renderAr360Page のクリアのメッセージ（R27）', () => {
  const withMessage = (heading: string, text: string) =>
    render({
      features: { ...config.features, completion: { type: 'message', heading, text } },
    });

  it('全部見つけたときのカードを隠して置き、個数・見出し・文・「もう一度遊ぶ」をこの順に、「閉じる」を先頭に持つ', () => {
    const doc = withMessage('クリアおめでとう！', '受付でこの画面を見せると\n記念品がもらえます');
    const done = doc.getElementById('done');
    expect(done?.classList.contains('card')).toBe(true);
    expect(done?.hasAttribute('hidden')).toBe(true);
    expect(done?.getAttribute('role')).toBe('dialog');
    expect(done?.getAttribute('aria-labelledby')).toBe('doneHeading');
    expect(
      Array.from(done?.querySelectorAll('p, h2, button') ?? []).map((e) => [
        e.tagName,
        e.id || e.className,
        e.getAttribute('aria-label') ?? e.textContent,
      ]),
    ).toEqual([
      ['BUTTON', 'doneClose', '閉じる'],
      ['P', 'done-count', '3つ全部見つけました'],
      ['H2', 'doneHeading', 'クリアおめでとう！'],
      ['P', 'done-text', '受付でこの画面を見せると\n記念品がもらえます'],
      ['BUTTON', 'doneReplay', 'もう一度遊ぶ'],
    ]);
    for (const id of ['doneReplay', 'doneClose']) {
      expect(doc.getElementById(id)?.getAttribute('type')).toBe('button');
    }
  });

  it.each(['top', 'bottom'] as const)(
    '撮影ボタンを出す（%s）なら、「もう一度遊ぶ」の前に「記念写真を撮る」を持つ（find-game-clear-photo.md）',
    (photo) => {
      const doc = render({
        ui: { ...config.ui, photo },
        features: {
          ...config.features,
          completion: { type: 'message', heading: 'おめでとう', text: '' },
        },
      });
      const buttons = Array.from(doc.querySelectorAll('#done button'));
      expect(buttons.map((e) => [e.id, e.textContent, e.getAttribute('type')])).toEqual([
        ['doneClose', '', 'button'],
        ['donePhoto', '記念写真を撮る', 'button'],
        ['doneReplay', 'もう一度遊ぶ', 'button'],
      ]);
    },
  );

  it('背の低い横長の画面で左右に並べられるよう、読む所とボタンを分けて持つ（find-game-clear-landscape.md）', () => {
    const doc = render({
      ui: { ...config.ui, photo: 'bottom' },
      features: {
        ...config.features,
        completion: { type: 'message', heading: 'おめでとう', text: '受付へどうぞ' },
      },
    });
    const box = doc.querySelector('#done > .done-box');
    expect(Array.from(box?.children ?? []).map((e) => e.className)).toEqual([
      'btn-close',
      'done-body',
      'done-actions',
    ]);
    const ids = (part: string) =>
      Array.from(box?.querySelectorAll(`${part} :is(p, h2, button)`) ?? []).map(
        (e) => e.id || e.className,
      );
    expect(ids('.done-body')).toEqual(['done-count', 'doneHeading', 'done-text']);
    expect(ids('.done-actions')).toEqual(['donePhoto', 'doneReplay']);
  });

  it('撮影ボタンも文も無いときは、読む所に個数と見出し、ボタンの所に「もう一度遊ぶ」だけを持つ', () => {
    const doc = withMessage('おめでとう', '');
    const parts = (part: string) =>
      Array.from(doc.querySelectorAll(`${part} :is(p, h2, button)`)).map(
        (e) => e.id || e.className,
      );
    expect(parts('.done-body')).toEqual(['done-count', 'doneHeading']);
    expect(parts('.done-actions')).toEqual(['doneReplay']);
  });

  describe('友だちに送るボタン（find-game-clear-share.md）', () => {
    const withShares = (texts: string[], overrides: Partial<Ar360Config> = {}) =>
      render({
        ui: { ...config.ui, photo: 'bottom' },
        features: {
          ...config.features,
          completion: { type: 'message', heading: 'おめでとう', text: '受付へどうぞ' },
        },
        lp: {
          ...config.lp,
          blocks: [
            { type: 'button', text: '始める' },
            ...texts.map((text) => ({ type: 'share' as const, text })),
          ],
        },
        ...overrides,
      });

    it('LP に共有ボタンがあれば、いちばん上のものと同じ文言のボタンを「もう一度遊ぶ」の前に、案内を文の最後に持つ（R1・R3）', () => {
      const doc = withShares(['<b>みんな</b>に', '友だちに教える']);
      const actions = Array.from(doc.querySelectorAll('.done-actions > button'));
      expect(
        actions.map((e) => [e.id, e.textContent, e.className, e.getAttribute('type')]),
      ).toEqual([
        ['donePhoto', '記念写真を撮る', 'btn btn-main', 'button'],
        ['doneShare', '<b>みんな</b>に', 'btn btn-line', 'button'],
        ['doneReplay', 'もう一度遊ぶ', 'btn btn-text', 'button'],
      ]);
      const note = doc.querySelector('.done-body > :last-child');
      expect([note?.id, note?.getAttribute('role'), note?.textContent]).toEqual([
        'doneShared',
        'status',
        '',
      ]);
    });

    it('撮影ボタンが無ければ、共有と「もう一度遊ぶ」だけを持つ', () => {
      const doc = withShares(['友だちに教える'], { ui: { ...config.ui, photo: 'none' } });
      expect(Array.from(doc.querySelectorAll('.done-actions > button')).map((e) => e.id)).toEqual([
        'doneShare',
        'doneReplay',
      ]);
    });

    it('LP に共有ボタンが無ければ、ボタンも案内も置かない（R6）', () => {
      const doc = withShares([]);
      expect(doc.getElementById('doneReplay')).not.toBeNull();
      expect(doc.getElementById('doneShare')).toBeNull();
      expect(doc.getElementById('doneShared')).toBeNull();
    });

    it('クリアのメッセージが無ければ、共有ボタンは LP だけに置く（R6）', () => {
      const doc = withShares(['友だちに教える'], { features: config.features });
      expect(doc.querySelector('.lp-share')).not.toBeNull();
      expect(doc.getElementById('doneShare')).toBeNull();
    });
  });

  it('撮影ボタンがあっても、クリアのメッセージが無ければ「記念写真を撮る」は置かない', () => {
    const doc = render({ ui: { ...config.ui, photo: 'bottom' } });
    expect(doc.getElementById('photo')).not.toBeNull();
    expect(doc.getElementById('donePhoto')).toBeNull();
  });

  it('撮影ボタンを none にしたら「記念写真を撮る」は置かない', () => {
    const doc = render({
      ui: { ...config.ui, photo: 'none' },
      features: {
        ...config.features,
        completion: { type: 'message', heading: 'おめでとう', text: '' },
      },
    });
    expect(doc.getElementById('doneReplay')).not.toBeNull();
    expect(doc.getElementById('donePhoto')).toBeNull();
  });

  it('文が空なら文の段落は置かない', () => {
    const done = withMessage('おめでとうございます', '').getElementById('done');
    expect(done?.querySelector('.done-text')).toBeNull();
    expect(done?.querySelector('h2')?.textContent).toBe('おめでとうございます');
  });

  it('見出しと文はタグとして解釈しない', () => {
    const html = renderAr360Page({
      ...config,
      features: {
        ...config.features,
        completion: { type: 'message', heading: '<b>太字</b>', text: '<img src=x>' },
      },
    });
    expect(html).toContain('<h2 id="doneHeading">&lt;b&gt;太字&lt;/b&gt;</h2>');
    expect(html).toContain('<p class="done-text">&lt;img src=x&gt;</p>');
  });

  const withCode = (code: string | undefined, text = 'お会計で使えます') =>
    render({
      features: {
        ...config.features,
        completion: {
          type: 'message',
          heading: 'クリア！',
          text,
          ...(code !== undefined && { code }),
        },
      },
    });

  it('コードがあれば、読む所の最後にコードと「コピー」と案内の場所を持つ（find-game-clear-code.md の R2）', () => {
    const doc = withCode('<b>AKI</b>');
    const body = doc.querySelector('.done-body');
    expect(Array.from(body?.children ?? []).map((e) => e.id || e.className)).toEqual([
      'done-count',
      'doneHeading',
      'done-text',
      'done-code',
    ]);
    expect(doc.getElementById('doneCode')?.textContent).toBe('<b>AKI</b>');
    expect(doc.getElementById('doneCode')?.getAttribute('translate')).toBe('no');
    const copy = doc.getElementById('doneCopy');
    expect(copy?.textContent).toBe('コピー');
    expect(copy?.getAttribute('type')).toBe('button');
    expect(copy?.getAttribute('aria-label')).toBe('コードをコピー');
    expect(doc.getElementById('doneCopied')?.getAttribute('role')).toBe('status');
    expect(doc.getElementById('doneCopied')?.textContent).toBe('');
    expect(withCode('AKI', '').querySelector('#doneHeading + .done-code')).not.toBeNull();
  });

  it('コードの前後の空白は、出さずコピーもさせない（同 R3）', () => {
    expect(withCode(' AKI  2026　').getElementById('doneCode')?.textContent).toBe('AKI  2026');
  });

  it('濁点・アクセントの分かれた文字は 1 文字にまとめ、ほかの字の形は変えない（同 R3）', () => {
    const shown = (code: string) => withCode(code).getElementById('doneCode')?.textContent;
    expect(shown('か\u3099んは\u309A e\u0301')).toBe('\u304C\u3093\u3071 \u00E9');
    expect(shown('\uFA19社❤\uFE0F')).toBe('\uFA19社❤\uFE0F');
  });

  it.each([undefined, ''])('コードが %j なら枠も「コピー」も置かない（同 R1）', (code) => {
    const doc = withCode(code);
    expect(doc.querySelector('.done-code')).toBeNull();
    expect(doc.getElementById('doneCopy')).toBeNull();
  });

  const withScratch = (codeScratch: boolean | undefined, code = 'AKI-2026') =>
    render({
      features: {
        ...config.features,
        completion: { type: 'message', heading: 'クリア！', text: '', code, codeScratch },
      },
    });

  it('こすって出すなら、コードの枠に重ねる面と「こすらずに見る」を持つ（find-game-scratch-code.md の R2）', () => {
    const doc = withScratch(true);
    const cover = doc.getElementById('doneCover');
    expect(cover?.tagName).toBe('CANVAS');
    expect(cover?.getAttribute('aria-hidden')).toBe('true');
    expect(cover?.previousElementSibling?.className).toBe('done-code');
    expect(cover?.previousElementSibling?.querySelector('#doneCopy')).not.toBeNull();
    const reveal = doc.querySelector('.done-body > .done-scratch > .done-cover-area + #doneReveal');
    expect(reveal?.textContent).toBe('こすらずに見る');
    expect(reveal?.getAttribute('type')).toBe('button');
    // 横向きの並びでは最後の子の下に余りを置くので、消えるボタンを最後の子にしない
    expect(doc.querySelector('.done-body')?.lastElementChild?.className).toBe('done-scratch');
  });

  it.each([
    [undefined, 'AKI-2026'],
    [false, 'AKI-2026'],
    [true, ''],
  ])(
    'codeScratch が %j・コードが %j なら、面も「こすらずに見る」も置かない（同 R1）',
    (on, code) => {
      const doc = withScratch(on, code);
      expect(doc.querySelector('#doneCover, #doneReveal, .done-scratch')).toBeNull();
      expect(doc.querySelectorAll('.done-body > .done-code')).toHaveLength(code ? 1 : 0);
    },
  );

  it('メッセージが無い・「なし」なら、いままでどおり 3 秒の表示だけを置く', () => {
    for (const doc of [
      render(),
      render({ features: { ...config.features, completion: { type: 'none' } } }),
    ]) {
      const done = doc.getElementById('done');
      expect(done?.classList.contains('card')).toBe(false);
      expect(done?.hasAttribute('hidden')).toBe(false);
      expect(done?.innerHTML).toBe('<span>3つ全部見つけました</span>');
      expect(doc.getElementById('doneClose')).toBeNull();
      expect(doc.getElementById('doneReplay')).toBeNull();
    }
  });
});

describe('renderAr360Page の HTML', () => {
  it('部品は 1 行ずつ置き、出さない部品・空の本文の場所には何も残さない', () => {
    const on = renderAr360Page(config);
    expect(on).toContain(
      '<div class="hud hud-top">\n  <div class="status has-tape"><button id="count" type="button" aria-haspopup="dialog"><span>見つけた 0 / 3</span><i class="icon icon-list" aria-hidden="true"></i></button><canvas id="tape" aria-label="向きの目盛り"></canvas></div>\n</div>',
    );
    expect(on).toContain('<div id="reticle" aria-hidden="true"><svg');
    expect(on).toContain('</svg></div>\n<div id="done">');
    const off = renderAr360Page({
      ...config,
      features: NO_FEATURES,
      ui: NO_UI,
      ...lp({ blocks: [{ type: 'button', text: '始める' }] }),
    });
    expect(off).toContain('<div class="hud hud-top">\n</div>');
    expect(off).toContain('<div id="reticle" aria-hidden="true" hidden><svg');
    expect(off).toContain('</svg></div>\n\n<div id="start"');
    expect(off).toContain(
      'style="--lp-bg: #FBF7EF; --lp-text: #14213D; --lp-button: #F2A541; --lp-button-text: #14213D">\n  <div class="intro">\n    <button id="go" type="button" disabled>始める</button>\n  </div>\n</div>',
    );
    expect(on).toContain(
      '<div class="intro">\n    <h1 class="lp-h-large">LP の見出し</h1>\n    <p class="lead">LP の本文</p>\n    <div class="lp-how"><h2>遊び方</h2>',
    );
  });
});

describe('renderAr360Page の読み込み', () => {
  it('three.js とランタイムを同じフォルダから読み、設定と配置を埋め込む', () => {
    const html = renderAr360Page(config);
    expect(html).toContain("import * as THREE from './three.module.js';");
    expect(html).toContain("import { startAr360 } from './ar360.js';");
    expect(html).toContain('<link rel="stylesheet" href="./ar360.css">');
    const json = parse(html).getElementById('ar-config')?.textContent ?? '';
    expect(JSON.parse(json)).toEqual({
      ...config,
      placements: placeObjects(config.objects, config.layout),
      panorama: 'pano-1.jpg',
    });
    expect(html).not.toMatch(/https?:\/\//);
  });

  it('用意した景色では、先に出す粗い景色の名前も渡す（scene-fast-preview.md の R2）', () => {
    const doc = render({ background: { type: 'scene', scene: 'sakura-day' } });
    expect(JSON.parse(doc.getElementById('ar-config')?.textContent ?? '')).toMatchObject({
      panorama: 'scene-sakura-day.jpg',
      panoramaPreview: 'scene-sakura-day-preview.jpg',
    });
  });

  it('ほかの JavaScript から読まれるファイルを、ページを開いたときに先に読み始める', () => {
    const doc = parse(renderAr360Page(config));
    expect(preloads(doc)).toContain('./three.core.js');
    expect(preloads(doc)).toEqual(nestedScripts('ar360.js'));
  });

  it('埋め込んだ設定から script を閉じられない', () => {
    const html = renderAr360Page({ ...config, description: '</script><script>alert(1)</script>' });
    const doc = parse(html);
    // 読み込みの見張り・設定・プログラム
    expect(doc.querySelectorAll('script')).toHaveLength(3);
    const json = doc.getElementById('ar-config')?.textContent ?? '';
    expect(JSON.parse(json).description).toBe('</script><script>alert(1)</script>');
  });
});

describe('renderAr360Page の編集用', () => {
  const editor = {
    base: '/ar/p1/',
    mode: 'scene' as const,
    view: { yaw: 30, pitch: -10 },
    selected: 1,
    revision: 3,
  };

  it('ファイルを読む場所を base で指定し、編集の指定を設定に入れる', () => {
    const html = renderAr360Page(config, editor);
    const doc = parse(html);
    expect(doc.querySelector('base')?.getAttribute('href')).toBe('/ar/p1/');
    // 画像はプロジェクトから、ランタイムと three.js は書き出した時点の写しではなくいまのものを読む
    expect(html).toContain('<link rel="stylesheet" href="/editor/ar360.css">');
    expect(html).toContain("import * as THREE from '/editor/three.module.js';");
    expect(html).toContain("import { startAr360 } from '/editor/ar360.js';");
    expect(html).not.toContain('./ar360');
    expect(html).not.toContain('./three');
    expect(preloads(doc)).toEqual([]);
    const json = JSON.parse(doc.getElementById('ar-config')?.textContent ?? '');
    expect(json.editor).toEqual({
      mode: 'scene',
      view: { yaw: 30, pitch: -10 },
      selected: 1,
      focus: false,
      revision: 3,
    });
    const focused = parse(renderAr360Page(config, { ...editor, mode: 'lp', focus: true }));
    expect(JSON.parse(focused.getElementById('ar-config')?.textContent ?? '').editor.focus).toBe(
      true,
    );
    expect(json.placements).toEqual(placeObjects(config.objects, config.layout));
  });

  it('base の記号は属性の外に出ない', () => {
    const doc = parse(renderAr360Page(config, { ...editor, base: '/ar/"><script>x</script>/' }));
    expect(doc.querySelector('base')?.getAttribute('href')).toBe('/ar/"><script>x</script>/');
    // 開いたことの知らせ・設定・読み込みの 3 つだけ
    expect(doc.querySelectorAll('script')).toHaveLength(3);
  });

  it('編集用のページは、ほかの読み込みより先に、開いたことを親の画面に知らせる', () => {
    const doc = parse(renderAr360Page(config, editor));
    expect(doc.querySelector('script')?.textContent).toBe(
      "window.parent.postMessage({ source: 'ar360-editor', type: 'opened' }, window.origin);",
    );
    expect(renderAr360Page(config)).not.toContain('opened');
  });

  it('編集用でも、利用者の文言のタグは文字として出す（チャット画面と同じオリジンで開くため）', () => {
    const attack = '</script><img src=x onerror="alert(1)">';
    const evil = {
      ...config,
      lp: { ...config.lp, blocks: [{ type: 'text' as const, text: attack }, ...config.lp.blocks] },
    };
    const doc = parse(renderAr360Page(evil, editor));
    expect(doc.querySelectorAll('script')).toHaveLength(3);
    expect(doc.querySelector('img[onerror]')).toBeNull();
    expect(doc.body.textContent).toContain(attack);
  });

  it('編集用でなければ base も editor も無い', () => {
    const html = renderAr360Page(config);
    expect(html).not.toContain('<base');
    expect(html).toMatch(/viewport-fit=cover">\n<title>/);
    const json = JSON.parse(parse(html).getElementById('ar-config')?.textContent ?? '');
    expect(json).not.toHaveProperty('editor');
  });
});
