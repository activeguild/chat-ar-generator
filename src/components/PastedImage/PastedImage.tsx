import { useEffect, useState } from 'react';
import { Button } from '../Button/Button';
import styles from './PastedImage.module.scss';

type Props = {
  file: File;
  /** 返答待ちのあいだは送れない */
  disabled: boolean;
  /** この画像を送っている間。もう取り消せない */
  sending: boolean;
  onSend: () => void;
  onCancel: () => void;
};

/** 貼り付けた画像を、送る前に見せて確かめる（docs/specs/chat-drop-paste-image.md の R7） */
export function PastedImage({ file, disabled, sending, onSend, onCancel }: Props) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const created = URL.createObjectURL(file);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [file]);
  return (
    <section className={styles.pasted} aria-label="貼り付けた画像">
      {url !== undefined && (
        // biome-ignore lint/performance/noImgElement: ブラウザの中だけにある画像（blob:）は next/image で最適化できない
        <img className={styles.image} src={url} alt="貼り付けた画像の見本" />
      )}
      <div className={styles.actions}>
        <Button disabled={disabled} onClick={onSend}>
          この画像を送る
        </Button>
        <Button variant="outline" disabled={sending} onClick={onCancel}>
          やめる
        </Button>
      </div>
    </section>
  );
}
