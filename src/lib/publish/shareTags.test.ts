import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { renderArPage } from '../ar/page';
import { addShareTags, cardUrls, matchesPage } from './shareTags';

const IMAGE = 'https://example.com/ar/share-card.png';
const HTML = '<!doctype html><html><head><title>x</title></head><body></head></body></html>';

describe('cardUrls', () => {
  it.each([
    ['https://example.com/ar/', 'https://example.com/ar/'],
    ['https://example.com/ar', 'https://example.com/ar/'],
    ['https://example.com/ar/index.html', 'https://example.com/ar/index.html'],
    ['https://example.com/ar/INDEX.HTM', 'https://example.com/ar/INDEX.HTM'],
    ['https://example.com/ar/?a=1&b=/c#top', 'https://example.com/ar/?a=1&b=/c'],
    ['https://example.com/ar/index.html?a=1#top', 'https://example.com/ar/index.html?a=1'],
    ['https://example.com/ar?a=1', 'https://example.com/ar/?a=1'],
  ])('%s のページは %s、画像は同じフォルダ', (input, page) => {
    expect(cardUrls(input)).toEqual({ page, image: IMAGE });
  });

  it('点の入ったフォルダの名前を、ファイルと取り違えない', () => {
    expect(cardUrls('https://example.com/v1.2')).toEqual({
      page: 'https://example.com/v1.2/',
      image: 'https://example.com/v1.2/share-card.png',
    });
    expect(cardUrls('https://example.com')).toEqual({
      page: 'https://example.com/',
      image: 'https://example.com/share-card.png',
    });
  });
});

describe('matchesPage', () => {
  it.each([
    ['360 度', editConfig],
    ['画像トラッキング', itConfig],
  ])('%s: 同じ設定のページだけを通し、タイトル・説明・ボタンの色が違えば断る', (_, base) => {
    const config = { ...base, title: '星と"月"', description: 'A&B' };
    const html = renderArPage(config);
    expect(matchesPage(html, config, true)).toBe(true);
    for (const changed of [
      { title: '宝探し' },
      { description: '' },
      { lp: { ...base.lp, buttonColor: '#010203' } },
      { lp: { ...base.lp, buttonTextColor: '#010203' } },
    ]) {
      expect(matchesPage(html, { ...config, ...changed }, true)).toBe(false);
    }
  });
});

describe('matchesPage（カードに入る絵）', () => {
  it('360 度: 背景だけが違うページを断る。絵を入れないカードなら比べない', () => {
    const scene = (id: 'sakura-day' | 'beach-day') => ({
      ...editConfig,
      background: { type: 'scene' as const, scene: id },
    });
    const html = renderArPage(scene('sakura-day'));
    expect(matchesPage(html, scene('sakura-day'), true)).toBe(true);
    expect(matchesPage(html, scene('beach-day'), true)).toBe(false);
    expect(matchesPage(html, editConfig, true)).toBe(false);
    expect(matchesPage(html, scene('beach-day'), false)).toBe(true);
  });

  it('360 度: 正面の向きだけが違うページも断る。0 と省略は同じとみなす（background-front.md の R5）', () => {
    const at = (turn?: number) => ({
      ...editConfig,
      background: { type: 'scene' as const, scene: 'sakura-day' as const, turn },
    });
    const turned = renderArPage(at(90));
    expect(matchesPage(turned, at(90), true)).toBe(true);
    for (const turn of [undefined, 0, -90, 9]) {
      expect(matchesPage(turned, at(turn), true)).toBe(false);
    }
    expect(matchesPage(turned, at(), false)).toBe(true);
    expect(matchesPage(renderArPage(at(-90)), at(-90), true)).toBe(true);
    expect(matchesPage(renderArPage(at()), at(0), true)).toBe(true);
    expect(matchesPage(renderArPage(at(0)), at(), true)).toBe(true);
    expect(matchesPage(renderArPage(at()), at(90), true)).toBe(false);
  });

  it('画像トラッキング: かざす画像だけが違うページを断る', () => {
    const html = renderArPage(itConfig);
    expect(matchesPage(html, { ...itConfig, target: { file: 'image-11.jpg' } }, true)).toBe(false);
    expect(matchesPage(html, { ...itConfig, target: { file: 'mage-1.jpg' } }, true)).toBe(false);
  });
});

describe('addShareTags', () => {
  it('head の終わりに、タイトル・説明・URL・画像を足し、ほかは変えない', () => {
    const text = { title: '宝探し', description: '公園で星を探そう' };
    expect(addShareTags(HTML, 'https://example.com/ar?a=1&b=2', text)).toBe(
      `<!doctype html><html><head><title>x</title><meta property="og:type" content="website">
<meta property="og:title" content="宝探し">
<meta property="og:description" content="公園で星を探そう">
<meta property="og:url" content="https://example.com/ar/?a=1&amp;b=2">
<meta property="og:image" content="${IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
</head><body></head></body></html>`,
    );
  });

  it('タイトルの記号を HTML として壊れない形にし、説明が空なら書かない', () => {
    const text = { title: '"><b>A&B $&', description: '' };
    const html = addShareTags(HTML, 'https://example.com/ar/', text);
    expect(html).toContain(
      '<meta property="og:title" content="&quot;&gt;&lt;b&gt;A&amp;B $&amp;">',
    );
    expect(html).not.toContain('og:description');
  });

  it.each([
    ['360 度', editConfig],
    ['画像トラッキング', itConfig],
  ])('%s の生成ページの head に入る', (_, config) => {
    const html = addShareTags(renderArPage(config), 'https://example.com/ar/', config);
    const head = new DOMParser().parseFromString(html, 'text/html').head;
    const content = (name: string) =>
      head.querySelector(`meta[property="${name}"]`)?.getAttribute('content');
    expect(content('og:title')).toBe(config.title);
    expect(content('og:image')).toBe(IMAGE);
  });

  it('head の終わりが無ければ、カードの無い ZIP を黙って渡さず失敗にする', () => {
    const text = { title: 'x', description: '' };
    expect(() => addShareTags('<html>', 'https://example.com/', text)).toThrow(
      'index.html に </head> がありません',
    );
  });
});
