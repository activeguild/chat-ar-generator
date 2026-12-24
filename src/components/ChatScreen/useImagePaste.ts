import { type RefObject, useEffect, useEffectEvent } from 'react';

/** 貼り付けを受ける欄か。composer のほかの入力欄に貼り付けたものは、チャットに送るつもりのものではない */
function isOtherField(target: EventTarget | undefined, composer: HTMLElement | null): boolean {
  return (
    target !== composer &&
    target instanceof Element &&
    target.closest('input, textarea, [contenteditable]') !== null
  );
}

/** ファイルのほかに文字も入っているか。ファイルをコピーすると、OS がその名前や場所を文字としても入れるので、それは除く */
function hasOwnText(data: DataTransfer, files: File[]): boolean {
  const text = data.getData('text/plain').normalize().trim();
  if (text === '') return false;
  const names = files.map((file) => file.name.normalize());
  return !text.split(/[\r\n]+/).every((line) => names.some((name) => line.endsWith(name)));
}

/** 画面にファイルを貼り付けたら onPaste を呼ぶ。文字も一緒に入っているときは、文字の貼り付けに任せる */
export function useImagePaste(
  accepting: boolean,
  composer: RefObject<HTMLElement | null>,
  onPaste: (files: File[]) => void,
) {
  const paste = useEffectEvent((event: ClipboardEvent) => {
    const data = event.clipboardData;
    // 影の DOM の中の入力欄も見分けられるよう、target ではなく経路の先頭を見る
    if (!accepting || data === null || isOtherField(event.composedPath()[0], composer.current)) {
      return;
    }
    const files = [...data.files];
    if (files.length === 0 || hasOwnText(data, files)) return;
    event.preventDefault();
    onPaste(files);
  });
  useEffect(() => {
    const listener = (event: ClipboardEvent) => paste(event);
    window.addEventListener('paste', listener);
    return () => window.removeEventListener('paste', listener);
  }, []);
}
