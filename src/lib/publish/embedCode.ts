/**
 * 別のドメインの iframe の中では、ここに書いた機能しか使えない。生成ページ（runtime/）が使うものに、
 * 画像トラッキングのエンジンの説明が求める xr-spatial-tracking を足す（docs/specs/embed-code.md の決定 2）
 */
const ALLOW = [
  'camera',
  'gyroscope',
  'accelerometer',
  // iOS の Safari は、これも無いと傾きセンサー（deviceorientation）を届けない
  'magnetometer',
  'xr-spatial-tracking',
  'autoplay',
  'web-share',
  'clipboard-write',
  'screen-wake-lock',
].join('; ');

const ESCAPES: Record<string, string> = { '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' };

function attribute(value: string): string {
  return value.replace(/[&"<>]/g, (c) => ESCAPES[c] as string);
}

type Embed = { url: string; title: string; height: number };

/** AR ページを自分のサイトに埋め込む HTML */
export function embedCode({ url, title, height }: Embed): string {
  return `<iframe src="${attribute(url)}" title="${attribute(title)}" width="100%" height="${height}" style="border:0" loading="lazy" allow="${ALLOW}"></iframe>`;
}
