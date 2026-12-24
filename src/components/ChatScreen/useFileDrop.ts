import { useEffect, useEffectEvent, useState } from 'react';
import { transferFiles } from '../../lib/ui/transferFiles';

/**
 * 画面のどこかに端末のファイルを落としたら onDrop を呼ぶ。accepting でない間は落とさせないが、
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
    // 部品から部品へ移ると、次の dragenter が前の dragleave より先に来る。最後に入った所から出たときだけ、外へ出たとみなす
    let entered: EventTarget | null = null;

    const listeners = new AbortController();
    /** ブラウザが開くのを止めてから listener を呼ぶ。fromDevice は、ページの中の画像ではなく端末のファイルか */
    const on = (
      type: 'dragenter' | 'dragover' | 'drop',
      listener: (event: DragEvent, data: DataTransfer, fromDevice: boolean) => void,
    ) =>
      window.addEventListener(
        type,
        (event) => {
          const data = event.dataTransfer;
          if (!data?.types.includes('Files')) return;
          event.preventDefault();
          // Chrome は、ページの中の画像（プレビューの中のものも）のドラッグにも Files を入れる。そのときは HTML も入る
          listener(event, data, !data.types.includes('text/html'));
        },
        { signal: listeners.signal },
      );

    on('dragenter', (event, _, fromDevice) => {
      entered = event.target;
      setOver(fromDevice);
    });
    on('dragover', (_, data, fromDevice) => {
      data.dropEffect = fromDevice && isAccepting() ? 'copy' : 'none';
    });
    window.addEventListener(
      'dragleave',
      (event) => {
        if (event.target === entered) setOver(false);
      },
      { signal: listeners.signal },
    );
    on('drop', (_, data, fromDevice) => {
      setOver(false);
      if (!fromDevice || !isAccepting()) return;
      const { files, folder } = transferFiles(data);
      if (files.length > 0) drop(files, folder);
    });
    return () => listeners.abort();
  }, []);

  return over;
}
