'use client';

import Image from 'next/image';
import { useState } from 'react';
import styles from './Logo.module.scss';

const NAME = 'Chat de AR チャットで AR を作る';

/** トップのロゴ。何のページかを、代わりの文で読み上げにも伝える（docs/specs/top-page-look.md） */
export function Logo() {
  const [failed, setFailed] = useState(false);
  // next/image は代わりの文を透明にする。onError が無いと、画面が動き出す前の失敗に気づかず透明のまま残る
  if (failed) return <span className={styles.text}>{NAME}</span>;
  return (
    <Image
      className={styles.logo}
      src="/logo.png"
      alt={NAME}
      width={460}
      height={187}
      loading="eager"
      onError={() => setFailed(true)}
    />
  );
}
