import { type RefObject, useEffect, useEffectEvent } from 'react';
import { transferFiles } from '../../lib/ui/transferFiles';

/** 貼り付けを受ける欄か。composer のほかの入力欄に貼り付けたものは、チャットに送るつもりのものではない */
function isOtherField(target: EventTarget | undefined, composer: HTMLElement | null): boolean {
  return (
    target !== composer &&
    target instanceof Element &&
    target.closest('input, textarea, [contenteditable]') !== null
  );
}

/** file: の場所は、日本語や空白が符号になっているので、名前と比べられる形に戻す */
function readable(line: string): string {
  if (!line.startsWith('file:')) return line;
  try {
    return decodeURIComponent(line);
  } catch (error) {
    // 符号として読めない % を含む場所。そのままの文字で比べる
    console.error(error);
    return line;
  }
}

/**
 * ファイルをコピーしたときに OS が入れる、名前か場所の行か。
 * 末尾だけを比べると、名前で終わる URL や文も当てはまるので、場所の形をした行だけで見る
 */
function isPlaceOf(line: string, name: string): boolean {
  if (line === name) return true;
  if (!/^(file:|\/|\\\\|[A-Za-z]:[\\/])/.test(line)) return false;
  const place = readable(line).normalize();
  return place.endsWith(`/${name}`) || place.endsWith(`\\${name}`);
}

/** Web ページの画像をコピーしたときの URL か。表計算ソフトの URL だけのセルは、HTML の中にも文字がある */
function isCopiedImageUrl(text: string, data: DataTransfer): boolean {
  if (!/^https?:\/\/\S+$/.test(text)) return false;
  const html = new DOMParser().parseFromString(data.getData('text/html'), 'text/html');
  return html.body.textContent.trim() === '';
}

/**
 * ファイルのほかに文字も入っているか。文字とみなさないのは、ファイルをコピーしたときに OS が一緒に入れる名前や場所と、
 * Web ページの画像をコピーしたときにブラウザが一緒に入れる画像の URL
 */
function hasOwnText(data: DataTransfer, files: File[]): boolean {
  const text = data.getData('text/plain').normalize().trim();
  if (text === '' || isCopiedImageUrl(text, data)) return false;
  const names = files.map((file) => file.name.normalize());
  const isName = (line: string) => names.some((name) => isPlaceOf(line, name));
  return !text.split(/[\r\n]+/).every(isName);
}

/** 画面にファイルを貼り付けたら onPaste を呼ぶ。文字も一緒に入っているときは、文字の貼り付けに任せる */
export function useImagePaste(
  accepting: boolean,
  composer: RefObject<HTMLElement | null>,
  onPaste: (files: File[], folder: boolean) => void,
) {
  const paste = useEffectEvent((event: ClipboardEvent) => {
    const data = event.clipboardData;
    // 影の DOM の中の入力欄も見分けられるよう、target ではなく経路の先頭を見る
    if (!accepting || data === null || isOtherField(event.composedPath()[0], composer.current)) {
      return;
    }
    const { files, folder } = transferFiles(data);
    if (files.length === 0 || hasOwnText(data, files)) return;
    event.preventDefault();
    onPaste(files, folder);
  });
  useEffect(() => {
    const listener = (event: ClipboardEvent) => paste(event);
    window.addEventListener('paste', listener);
    return () => window.removeEventListener('paste', listener);
  }, []);
}
