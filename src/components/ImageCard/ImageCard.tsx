'use client';

import { useRef } from 'react';
import type { Question } from '../../lib/projects/types';
import { Button } from '../Button/Button';
import styles from './ImageCard.module.scss';

type Props = {
  question: Question;
  /** 返答待ちのあいだは送れない */
  disabled: boolean;
  onFile: (file: File) => void;
  onSkip: () => void;
};

/** Claude が画像を頼むカード。画像を選んで送るか、使わないと答える */
export function ImageCard({ question, disabled, onFile, onSkip }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <section className={styles.card} aria-label="Claude からの画像の依頼" aria-busy={disabled}>
      <p className={styles.text}>{question.text}</p>
      <input
        ref={fileRef}
        className={styles.file}
        type="file"
        accept="image/jpeg,image/png"
        aria-label="依頼された画像"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // 同じファイルを選び直しても change が起きるよう、選択を空に戻す
          event.target.value = '';
          if (file !== undefined) onFile(file);
        }}
      />
      <div className={styles.actions}>
        <Button icon="image" disabled={disabled} onClick={() => fileRef.current?.click()}>
          画像を選ぶ
        </Button>
        <Button variant="secondary" disabled={disabled} onClick={onSkip}>
          画像を使わない
        </Button>
      </div>
    </section>
  );
}
