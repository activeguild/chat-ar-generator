import { useState } from 'react';
import type { NextRequest } from '../../lib/chat/nextRequests';
import styles from './NextRequests.module.scss';

const PER_PAGE = 4;

type Props = { requests: NextRequest[]; onPick: (text: string) => void };

/** いまの設定でまだ使っていないことを、押すと入力欄に入る案として出す（docs/specs/next-requests.md） */
export function NextRequests({ requests, onPick }: Props) {
  const [turns, setTurns] = useState(0);
  const start = (turns % Math.ceil(requests.length / PER_PAGE)) * PER_PAGE;
  return (
    <section className={styles.requests} aria-label="次に頼めること">
      <div className={styles.head}>
        <h2 className={styles.heading}>次に頼めること</h2>
        {requests.length > PER_PAGE && (
          <button type="button" className={styles.more} onClick={() => setTurns(turns + 1)}>
            ほかの案
          </button>
        )}
      </div>
      <p className={styles.lead}>押すと、メッセージの欄に文が入ります。直してから送れます。</p>
      <ul className={styles.list}>
        {requests.slice(start, start + PER_PAGE).map(({ label, text }) => (
          <li key={label}>
            <button type="button" className={styles.request} onClick={() => onPick(text)}>
              {label}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
