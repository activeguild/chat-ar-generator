'use client';

import { useRef } from 'react';
import { cardPurpose } from '../../lib/ar360/images';
import { skipOption } from '../../lib/chat/a2ui';
import type { Question, UploadPurpose } from '../../lib/projects/types';
import { IMAGE_FIT_NOTE, imageSendRule, UPLOAD_ACCEPT } from '../../lib/projects/uploadCheck';
import { Button } from '../Button/Button';
import styles from './UploadCard.module.scss';

type Props = {
  question: Question;
  /** 返答待ちのあいだは送れない */
  disabled: boolean;
  onFile: (file: File) => void;
  onSkip: () => void;
};

const NOUN: Record<UploadPurpose, string> = {
  lp: '画像',
  background: '画像',
  target: '画像',
  video: '動画',
  audio: '声',
};

/** Claude が画像・動画・声を頼むカード。ファイルを選んで送るか、使わないと答える */
export function UploadCard({ question, disabled, onFile, onSkip }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const purpose = cardPurpose(question);
  const noun = NOUN[purpose];
  const skip = skipOption(purpose);
  return (
    <section className={styles.card} aria-label={`${noun}の依頼`} aria-busy={disabled}>
      <p className={styles.text}>{question.text}</p>
      <input
        ref={fileRef}
        className={styles.file}
        type="file"
        accept={UPLOAD_ACCEPT[purpose]}
        aria-label={`依頼された${noun}`}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // 同じファイルを選び直しても change が起きるよう、選択を空に戻す
          event.target.value = '';
          if (file !== undefined) onFile(file);
        }}
      />
      <div className={styles.actions}>
        <Button disabled={disabled} onClick={() => fileRef.current?.click()}>
          {noun}を選ぶ
        </Button>
        {skip !== null && (
          <Button variant="secondary" disabled={disabled} onClick={onSkip}>
            {skip.label}
          </Button>
        )}
      </div>
      {imageSendRule(purpose) !== null && <p className={styles.note}>{IMAGE_FIT_NOTE}</p>}
    </section>
  );
}
