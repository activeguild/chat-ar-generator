import { useEffect, useRef, useState } from 'react';
import type { Ar360Config } from '../../lib/ar360/config';
import { cropFront, drawPhotoSample } from '../../lib/ar360/photoSample';
import styles from './PhotoSample.module.scss';

type Props = {
  config: Ar360Config;
  /** 背景の 360 度画像の URL */
  background: string;
};

/** 撮影ボタンの写真のできあがりの見本（docs/specs/editor-photo-sample.md） */
export function PhotoSample({ config, background }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [front, setFront] = useState<{
    of: string;
    turn: number | undefined;
    picture: HTMLCanvasElement;
  } | null>(null);
  const { ui, lp } = config;
  const { turn } = config.background;
  const picture = front?.of === background && front.turn === turn ? front.picture : null;

  useEffect(() => {
    const image = new Image();
    let stale = false;
    image.onload = () => {
      // 元の画像は大きい（6144×3072 など）ので、描くたびに読み直さないよう、写す所だけを持つ
      if (!stale) setFront({ of: background, turn, picture: cropFront(image, turn) });
    };
    image.onerror = () => {
      if (!stale) console.error(new Error(`見本の背景を読めません: ${background}`));
    };
    image.src = background;
    return () => {
      stale = true;
    };
  }, [background, turn]);

  useEffect(() => {
    drawPhotoSample(canvas.current as HTMLCanvasElement, { ui, lp }, picture, new Date());
  }, [ui, lp, picture]);

  return (
    <figure className={styles.sample}>
      <canvas
        ref={canvas}
        className={`${styles.photo} ${styles[`font-${lp.font}`]}`}
        role="img"
        aria-label="撮った写真の見本"
      />
      <figcaption className={styles.note}>
        {ui.photoQr
          ? '撮った写真の見本（置いた物は写りません。QR コードは、https:// で公開したページで撮ると入ります）'
          : '撮った写真の見本（置いた物は写りません）'}
      </figcaption>
    </figure>
  );
}
