'use client';

import { useEffect, useState } from 'react';
import styles from './WaitNote.module.scss';

/** 短い返答では出さない。すぐ消える文は読めず、ちらついて見えるだけのため */
export const WAIT_NOTE_DELAY_MS = 10_000;

/** 返答が長引いたときに、かかる時間の目安と、離れていてよいことを伝える（docs/specs/chat-wait-note.md） */
export function WaitNote() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), WAIT_NOTE_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <span className={styles.note}>
      長いときは 2
      分ほどかかります。ほかのタブを見ていても大丈夫です。終わったら、タブの題名でお知らせします
    </span>
  );
}
