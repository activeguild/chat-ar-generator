import { RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import type { NextRequest } from '../../lib/chat/nextRequests';
import { IconButton } from '../IconButton/IconButton';
import styles from './NextRequests.module.scss';

const PER_PAGE = 4;

type Props = {
  requests: NextRequest[];
  onPick: (text: string) => void;
  /** プレビューで押した物の頼み方のとき、いちばん上に出す見出しと「閉じる」（docs/specs/chat-point-object.md） */
  heading?: { title: string; onClose: () => void };
};

/** いまの設定でまだ使っていないことを、押すと入力欄に入る案として出す（docs/specs/next-requests.md） */
export function NextRequests({ requests, onPick, heading }: Props) {
  const [turns, setTurns] = useState(0);
  const start = (turns % Math.ceil(requests.length / PER_PAGE)) * PER_PAGE;
  return (
    <section aria-label={heading?.title ?? '次に頼めること'}>
      {heading && (
        <div className={styles.heading}>
          <p>{heading.title}</p>
          <IconButton icon={X} label="閉じる" variant="ghost" onClick={heading.onClose} />
        </div>
      )}
      <ul className={styles.list}>
        {requests.slice(start, start + PER_PAGE).map(({ label, text }) => (
          <li key={label}>
            <button type="button" className={styles.request} onClick={() => onPick(text)}>
              {label}
            </button>
          </li>
        ))}
        {requests.length > PER_PAGE && (
          <li>
            <IconButton
              icon={RefreshCw}
              label="ほかの案"
              variant="ghost"
              onClick={() => setTurns(turns + 1)}
            />
          </li>
        )}
      </ul>
    </section>
  );
}
