import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { NextRequest } from '../../lib/chat/nextRequests';
import { IconButton } from '../IconButton/IconButton';
import styles from './NextRequests.module.scss';

const PER_PAGE = 4;

type Props = { requests: NextRequest[]; onPick: (text: string) => void };

/** いまの設定でまだ使っていないことを、押すと入力欄に入る案として出す（docs/specs/next-requests.md） */
export function NextRequests({ requests, onPick }: Props) {
  const [turns, setTurns] = useState(0);
  const start = (turns % Math.ceil(requests.length / PER_PAGE)) * PER_PAGE;
  return (
    <section aria-label="次に頼めること">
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
