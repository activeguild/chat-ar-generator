import { describe, expect, it } from 'vitest';
import type { Ar360Config } from './config';
import { renderAr360Page } from './page';

const config: Ar360Config = {
  title: '夜の森で探そう',
  description: '周りに隠れた光を見つけよう',
  background: { type: 'image', file: 'pano.jpg' },
  objects: [
    { shape: 'box', color: '#FF0000', label: 'A' },
    { shape: 'cone', color: '#00FF00', label: 'B' },
    { shape: 'sphere', color: '#0000FF', label: '' },
  ],
  radius: 5,
  features: { findGame: true, spatialAudio: true, fireworks: true, walking: true },
};

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('renderAr360Page', () => {
  it('タイトルと説明文を表示し、開始ボタンを置く', () => {
    const doc = parse(renderAr360Page(config));
    expect(doc.title).toBe('夜の森で探そう');
    expect(doc.querySelector('h1')?.textContent).toBe('夜の森で探そう');
    expect(doc.querySelector('.intro p')?.textContent).toBe('周りに隠れた光を見つけよう');
    expect(doc.getElementById('go')?.textContent).toBe('カメラとセンサーを使って始める');
    // スクリプトを読み終えるまでは押せない（押しても何も起きないため）
    expect(doc.getElementById('go')).toHaveProperty('disabled', true);
  });

  it('説明文が空なら説明の段落を出さない', () => {
    const doc = parse(renderAr360Page({ ...config, description: '' }));
    expect(doc.querySelector('.intro p.lead')).toBeNull();
  });

  it('three.js とランタイムを同じフォルダから読み、設定を埋め込む', () => {
    const html = renderAr360Page(config);
    expect(html).toContain("import * as THREE from './three.module.js';");
    expect(html).toContain("import { startAr360 } from './ar360.js';");
    const doc = parse(html);
    const json = doc.getElementById('ar-config')?.textContent ?? '';
    expect(JSON.parse(json)).toEqual(config);
    expect(html).not.toMatch(/https?:\/\//);
  });

  it('タイトルの HTML を実行しない', () => {
    const doc = parse(renderAr360Page({ ...config, title: '<img src=x onerror=alert(1)>' }));
    expect(doc.querySelector('img')).toBeNull();
    expect(doc.querySelector('h1')?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(doc.title).toBe('<img src=x onerror=alert(1)>');
  });

  it('埋め込んだ設定から script を閉じられない', () => {
    const html = renderAr360Page({ ...config, description: '</script><script>alert(1)</script>' });
    const doc = parse(html);
    expect(doc.querySelectorAll('script')).toHaveLength(2);
    const json = doc.getElementById('ar-config')?.textContent ?? '';
    expect(JSON.parse(json).description).toBe('</script><script>alert(1)</script>');
  });

  it('見つけるゲームが ON なら件数と照準を出す', () => {
    const doc = parse(renderAr360Page(config));
    expect(doc.getElementById('count')?.textContent).toBe('見つけた 0 / 3');
    expect(doc.getElementById('reticle')).not.toBeNull();
    expect(doc.getElementById('done')?.textContent).toBe('3つ全部見つけました');
  });

  it('見つけるゲームが OFF なら件数・完了表示を出さず、照準は描画用に隠して置く', () => {
    const features = { ...config.features, findGame: false };
    const doc = parse(renderAr360Page({ ...config, features }));
    expect(doc.getElementById('count')).toBeNull();
    expect(doc.getElementById('done')).toBeNull();
    expect(doc.getElementById('reticle')?.hasAttribute('hidden')).toBe(true);
  });

  it('音を使う機能が無いときは音のボタンを出さない', () => {
    const features = { ...config.features, spatialAudio: false, fireworks: false };
    expect(parse(renderAr360Page({ ...config, features })).getElementById('snd')).toBeNull();
    const fw = { ...config.features, spatialAudio: false };
    expect(
      parse(renderAr360Page({ ...config, features: fw })).getElementById('snd'),
    ).not.toBeNull();
    const sa = { ...config.features, fireworks: false };
    expect(
      parse(renderAr360Page({ ...config, features: sa })).getElementById('snd'),
    ).not.toBeNull();
  });

  it('操作の説明は ON の機能に合わせる', () => {
    const on = parse(renderAr360Page(config)).querySelector('.intro .small')?.textContent;
    expect(on).toContain('W・Sキー');
    expect(on).toContain('見つめ続ける');
    const features = { findGame: false, spatialAudio: false, fireworks: false, walking: false };
    const off = parse(renderAr360Page({ ...config, features })).querySelector('.intro .small');
    expect(off?.textContent).not.toContain('W・Sキー');
    expect(off?.textContent).not.toContain('見つめ続ける');
    expect(off?.textContent).toContain('ドラッグで見回せます');
  });

  it('カメラと 360 度背景の切り替え・正面リセットを置く', () => {
    const doc = parse(renderAr360Page(config));
    expect(doc.getElementById('mCam')?.getAttribute('aria-pressed')).toBe('true');
    expect(doc.getElementById('mPano')?.textContent).toBe('360度画像');
    expect(doc.getElementById('reset')?.textContent).toBe('中央に戻って正面をそろえる');
    expect(doc.getElementById('cam')?.hasAttribute('playsinline')).toBe(true);
  });

  it('タイトルと説明文の記号は文字参照にする', () => {
    const html = renderAr360Page({ ...config, title: `A & "B" 'C' <D>`, description: `x & 'y'` });
    expect(html).toContain('<title>A &amp; &quot;B&quot; &#39;C&#39; &lt;D&gt;</title>');
    expect(html).toContain('<p class="lead">x &amp; &#39;y&#39;</p>');
  });

  it('操作の説明の全文', () => {
    const allOn = parse(renderAr360Page(config)).querySelector('.intro .small')?.textContent;
    expect(allOn).toBe(
      'カメラと傾きセンサーの許可を求められたら「許可」を選んでください。画面中央の照準で見つめ続けるか、タップすると「見つけた」になります。パソコンや、センサーが使えない環境ではドラッグで見回せます。W・Sキー（または↑・↓キー）で前後に移動できます。',
    );
    const features = { findGame: false, spatialAudio: false, fireworks: false, walking: false };
    const allOff = parse(renderAr360Page({ ...config, features })).querySelector('.intro .small');
    expect(allOff?.textContent).toBe(
      'カメラと傾きセンサーの許可を求められたら「許可」を選んでください。パソコンや、センサーが使えない環境ではドラッグで見回せます。',
    );
  });

  it('OFF の部品・空の説明文の場所には何も残さない', () => {
    const features = { findGame: false, spatialAudio: false, fireworks: false, walking: false };
    const html = renderAr360Page({ ...config, description: '', features });
    expect(html).toContain('<canvas id="tape" aria-label="向きの目盛り"></canvas>\n</div>');
    expect(html).toContain('    </div>\n  </div>\n  <button id="reset"');
    expect(html).toContain('</svg></div>\n\n<div id="start">');
    expect(html).toContain('</h1>\n    <p class="small">');
  });

  it('見つけるゲームが ON なら照準は隠さない', () => {
    const html = renderAr360Page(config);
    expect(html).toContain('<div id="reticle" aria-hidden="true"><svg');
    expect(parse(html).getElementById('reticle')?.hasAttribute('hidden')).toBe(false);
  });
});
