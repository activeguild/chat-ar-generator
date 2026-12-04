import { describe, expect, it } from 'vitest';
import type { Ar360Config } from './config';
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
    layout: 'center',
    background: { type: 'solid', color: '#FBF7EF' },
    textColor: '#14213D',
    buttonColor: '#F2A541',
    buttonTextColor: '#14213D',
    heading: 'LP の見出し',
    body: 'LP の本文',
    button: '始める',
    showHowTo: true,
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
  it('見出し・本文・ボタンの文言は LP の設定から出し、ページのタイトルと説明文は head に入れる', () => {
    const doc = render();
    expect(doc.title).toBe('夜の森で探そう');
    expect(doc.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      '周りに隠れた光を見つけよう',
    );
    expect(doc.querySelector('#start h1')?.textContent).toBe('LP の見出し');
    expect(doc.querySelector('#start .lead')?.textContent).toBe('LP の本文');
    expect(doc.getElementById('go')?.textContent).toBe('始める');
    // スクリプトを読み終えるまでは押せない（押しても何も起きないため）
    expect(doc.getElementById('go')).toHaveProperty('disabled', true);
  });

  it('本文が空なら本文の段落を出さない', () => {
    expect(render(lp({ body: '' })).querySelector('#start .lead')).toBeNull();
  });

  it.each(['center', 'bottom', 'left'] as const)(
    'レイアウトの型 %s をクラスで指定する',
    (layout) => {
      expect(render(lp({ layout })).getElementById('start')?.className).toBe(`lp lp-${layout}`);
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
  });

  it('360 度背景をぼかして敷くときは、ぼかす下地を置く', () => {
    const doc = render(lp({ background: { type: 'blurredPanorama' } }));
    expect(doc.getElementById('start')?.getAttribute('style')).toContain('--lp-bg: #000000;');
    const pano = doc.getElementById('lpPano');
    expect(pano?.parentElement?.id).toBe('start');
    expect(pano?.getAttribute('aria-hidden')).toBe('true');
    expect(render().getElementById('lpPano')).toBeNull();
  });

  it('操作説明を出すかを選べ、出すときは ON の機能に合わせる', () => {
    expect(render(lp({ showHowTo: false })).querySelector('#start .small')).toBeNull();
    expect(render().querySelector('#start .small')?.textContent).toBe(
      'カメラと傾きセンサーの許可を求められたら「許可」を選んでください。画面中央の照準で見つめ続けるか、タップすると「見つけた」になります。パソコンや、センサーが使えない環境ではドラッグで見回せます。W・Sキー（または↑・↓キー）で前後に移動できます。',
    );
    expect(
      render({ features: NO_FEATURES, ui: NO_UI }).querySelector('#start .small')?.textContent,
    ).toBe(
      'カメラと傾きセンサーの許可を求められたら「許可」を選んでください。パソコンや、センサーが使えない環境ではドラッグで見回せます。',
    );
  });

  it('照準を出さないときの操作説明は照準に触れない（見つめる判定は残る）', () => {
    expect(render(ui({ reticle: false })).querySelector('#start .small')?.textContent).toBe(
      'カメラと傾きセンサーの許可を求められたら「許可」を選んでください。画面の中央で見つめ続けるか、タップすると「見つけた」になります。パソコンや、センサーが使えない環境ではドラッグで見回せます。W・Sキー（または↑・↓キー）で前後に移動できます。',
    );
  });

  it('文言の HTML は実行せず、記号は文字参照にする', () => {
    const html = renderAr360Page({
      ...config,
      title: `A & "B" 'C' <D>`,
      description: `x & 'y'`,
      ...lp({ heading: '<img src=x onerror=alert(1)>', body: '<b>b</b>', button: '<i>go</i>' }),
    });
    expect(html).toContain('<title>A &amp; &quot;B&quot; &#39;C&#39; &lt;D&gt;</title>');
    expect(html).toContain('<meta name="description" content="x &amp; &#39;y&#39;">');
    const doc = parse(html);
    expect(doc.querySelector('img, b, i')).toBeNull();
    expect(doc.querySelector('#start h1')?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(doc.getElementById('go')?.textContent).toBe('<i>go</i>');
  });
});

describe('renderAr360Page の体験中の UI', () => {
  it('上と下に、選んだ部品を決まった順で置く。案内は常に下の先頭', () => {
    const doc = render();
    expect(ids(doc.querySelector('.hud-top'))).toEqual(['tape', 'count']);
    expect(ids(doc.querySelector('.hud-bottom'))).toEqual([
      'note',
      'mCam',
      'mPano',
      'snd',
      'reset',
    ]);
    const moved = render(
      ui({
        compass: 'bottom',
        counter: 'bottom',
        viewToggle: 'top',
        sound: 'top',
        recenter: 'top',
      }),
    );
    expect(ids(moved.querySelector('.hud-top'))).toEqual(['mCam', 'mPano', 'snd', 'reset']);
    expect(ids(moved.querySelector('.hud-bottom'))).toEqual(['note', 'tape', 'count']);
  });

  it('出さない部品は置かない（案内だけは残す）', () => {
    const doc = render({ features: NO_FEATURES, ui: NO_UI });
    expect(ids(doc.querySelector('.hud-top'))).toEqual([]);
    expect(ids(doc.querySelector('.hud-bottom'))).toEqual(['note']);
    expect(doc.getElementById('note')?.getAttribute('role')).toBe('status');
    expect(doc.getElementById('done')).toBeNull();
  });

  it('部品の文言と初期状態', () => {
    const doc = render();
    expect(doc.getElementById('tape')?.getAttribute('aria-label')).toBe('向きの目盛り');
    expect(doc.getElementById('count')?.textContent).toBe('見つけた 0 / 3');
    expect(doc.getElementById('mCam')?.getAttribute('aria-pressed')).toBe('true');
    expect(doc.getElementById('mPano')?.textContent).toBe('360度画像');
    expect(doc.getElementById('snd')?.textContent).toBe('音あり');
    expect(doc.getElementById('reset')?.textContent).toBe('中央に戻って正面をそろえる');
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
    expect(render(ui({ counter: 'none' })).getElementById('done')).not.toBeNull();
  });
});

describe('renderAr360Page の HTML', () => {
  it('部品は 1 行ずつ置き、出さない部品・空の本文の場所には何も残さない', () => {
    const on = renderAr360Page(config);
    expect(on).toContain(
      '<div class="hud hud-top">\n  <canvas id="tape" aria-label="向きの目盛り"></canvas>\n  <div class="count" id="count">見つけた 0 / 3</div>\n</div>',
    );
    expect(on).toContain('<div id="reticle" aria-hidden="true"><svg');
    expect(on).toContain('</svg></div>\n<div id="done">');
    const off = renderAr360Page({
      ...config,
      features: NO_FEATURES,
      ui: NO_UI,
      ...lp({ body: '', showHowTo: false }),
    });
    expect(off).toContain('<div class="hud hud-top">\n</div>');
    expect(off).toContain('<div id="reticle" aria-hidden="true" hidden><svg');
    expect(off).toContain('</svg></div>\n\n<div id="start"');
    expect(off).toContain(
      'style="--lp-bg: #FBF7EF; --lp-text: #14213D; --lp-button: #F2A541; --lp-button-text: #14213D">\n  <div class="intro">',
    );
    expect(off).toContain('</h1>\n    <button id="go"');
    expect(renderAr360Page({ ...config, ...lp({ showHowTo: false }) })).toContain(
      '<p class="lead">LP の本文</p>\n    <button id="go"',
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
    });
    expect(html).not.toMatch(/https?:\/\//);
  });

  it('埋め込んだ設定から script を閉じられない', () => {
    const html = renderAr360Page({ ...config, description: '</script><script>alert(1)</script>' });
    const doc = parse(html);
    expect(doc.querySelectorAll('script')).toHaveLength(2);
    const json = doc.getElementById('ar-config')?.textContent ?? '';
    expect(JSON.parse(json).description).toBe('</script><script>alert(1)</script>');
  });
});
