import { type ArConfig, isImageTracking } from '../ar/config';
import { escapeHtml } from '../ar360/escapeHtml';
import { panoramaFile } from '../ar360/scenes';
import { guideFile } from '../imageTracking/target';
import { CARD_HEIGHT, CARD_WIDTH } from './shareCard';

export const CARD_NAME = 'share-card.png';

/** 置く先の URL から、ページの URL と、カードの画像の URL を決める */
export function cardUrls(input: string): { page: string; image: string } {
  const page = new URL(input);
  page.hash = '';
  // ZIP の入口は index.html なので、.html で終わらなければフォルダ（v1.2 のような名前もある）
  if (!/(\/|\.html?)$/i.test(page.pathname)) page.pathname += '/';
  const image = new URL(CARD_NAME, page);
  return { page: page.href, image: image.href };
}

/** 書き出した index.html の、背景の正面の向き。書いていなければ画像の中央（LP の背景は turn を持たない） */
function pageTurn(html: string): number {
  return Number(/"background":\{[^{}]*"turn":(-?\d+)/.exec(html)?.[1] ?? 0);
}

/**
 * 書き出した index.html が、カードに使う設定（タイトル・説明・開始ボタンの色と、絵を入れたときはその絵）と同じ内容か。
 * 返答の途中でサーバーが止まると、AR ページだけが新しいまま、設定も版も前のものが残る
 * 絵を入れないカードでは絵を比べない（昔の「色で描く背景」のままのページは、設定だけが近い景色に置き換わっている）
 */
export function matchesPage(html: string, config: ArConfig, withPicture: boolean): boolean {
  const { title, description, lp } = config;
  if (withPicture && !isImageTracking(config)) {
    if (pageTurn(html) !== (config.background.turn ?? 0)) return false;
  }
  const picture = isImageTracking(config)
    ? `src="./${guideFile(config.target.file)}"`
    : `"panorama":"${panoramaFile(config.background)}"`;
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    `--lp-button: ${lp.buttonColor}; --lp-button-text: ${lp.buttonTextColor}`,
    ...(withPicture ? [picture] : []),
  ].every((part) => html.includes(part));
}

type CardText = { title: string; description: string };

/** 書き出した index.html の head に、カードの情報（OGP）を足す */
export function addShareTags(html: string, url: string, { title, description }: CardText): string {
  const end = html.indexOf('</head>');
  if (end === -1) throw new Error('index.html に </head> がありません');
  const { page, image } = cardUrls(url);
  const properties: [string, string][] = [
    ['og:type', 'website'],
    ['og:title', title],
    ...(description === '' ? [] : [['og:description', description] as [string, string]]),
    ['og:url', page],
    ['og:image', image],
    ['og:image:width', String(CARD_WIDTH)],
    ['og:image:height', String(CARD_HEIGHT)],
  ];
  const tags = [
    ...properties.map(
      ([name, value]) => `<meta property="${name}" content="${escapeHtml(value)}">`,
    ),
    '<meta name="twitter:card" content="summary_large_image">',
  ];
  return `${html.slice(0, end)}${tags.join('\n')}\n${html.slice(end)}`;
}
