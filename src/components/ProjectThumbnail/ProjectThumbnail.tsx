import Image from 'next/image';
import { useState } from 'react';
import type { ProjectSummary } from '../../lib/projects/types';
import styles from './ProjectThumbnail.module.scss';

type Props = { src: ProjectSummary['thumbnail']; arType: ProjectSummary['arType'] };

/** 一覧の行の見本の画像（docs/specs/project-list-thumbnail.md）。名前が隣にあるので読み上げない飾りにする */
export function ProjectThumbnail({ src, arType }: Props) {
  const [failed, setFailed] = useState(false);
  // Chrome は大きさを指定した img が読めないと、alt="" でも壊れた画像の印を描く。同じ大きさの空きに置き換える
  if (src === null || failed) return <span className={styles.thumbnail} />;
  return (
    <Image
      // かざす画像は縦長が多く、枠いっぱいに切ると何の画像か分からない
      className={
        arType === 'imageTracking' ? `${styles.thumbnail} ${styles.whole}` : styles.thumbnail
      }
      src={src}
      alt=""
      // 2:1 の背景を高さ 64 の枠いっぱいに出すと、枠（96）より広い 128 の画像が要る。枠の大きさで読むとぼやける
      width={128}
      height={64}
      onError={() => setFailed(true)}
    />
  );
}
