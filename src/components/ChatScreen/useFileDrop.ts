import { useEffect, useEffectEvent, useState } from 'react';

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') === true;

/**
 * 画面のどこかにファイルを落としたら onDrop を呼ぶ。accepting でない間は落とさせないが、
 * ブラウザがファイルを開いて画面から離れることは、いつでも止める。返すのは、ファイルが画面の上にあるか
 */
export function useFileDrop(
  accepting: boolean,
  onDrop: (files: File[], folder: boolean) => void,
): boolean {
  const [over, setOver] = useState(false);
  const isAccepting = useEffectEvent(() => accepting);
  const drop = useEffectEvent(onDrop);

  useEffect(() => {
    // 画面の中の画像をドラッグしても、Chrome は types に Files を入れる
    let internal = false;
    // 部品から部品へ移ると、次の dragenter が前の dragleave より先に来る。最後に入った所から出たときだけ、外へ出たとみなす
    let entered: EventTarget | null = null;

    const listeners = new AbortController();
    const on = (type: 'dragstart' | 'dragend' | 'dragleave', listener: (e: DragEvent) => void) =>
      window.addEventListener(type, listener, { signal: listeners.signal });
    const onFile = (
      type: 'dragenter' | 'dragover' | 'drop',
      listener: (event: DragEvent, data: DataTransfer) => void,
    ) =>
      window.addEventListener(
        type,
        (event) => {
          if (internal || !hasFiles(event)) return;
          event.preventDefault();
          listener(event, event.dataTransfer as DataTransfer);
        },
        { signal: listeners.signal },
      );

    on('dragstart', () => {
      internal = true;
    });
    on('dragend', () => {
      internal = false;
    });
    onFile('dragenter', (event) => {
      entered = event.target;
      setOver(true);
    });
    onFile('dragover', (_, data) => {
      data.dropEffect = isAccepting() ? 'copy' : 'none';
    });
    on('dragleave', (event) => {
      if (event.target === entered) setOver(false);
    });
    onFile('drop', (_, data) => {
      setOver(false);
      if (!isAccepting()) return;
      const folder = [...data.items].some((i) => i.webkitGetAsEntry()?.isDirectory);
      const files = [...data.files];
      if (files.length > 0) drop(files, folder);
    });
    return () => listeners.abort();
  }, []);

  return over;
}
