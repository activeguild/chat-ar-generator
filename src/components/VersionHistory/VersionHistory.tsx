import { History } from 'lucide-react';
import type { VersionSummary } from '../../lib/projects/types';
import styles from './VersionHistory.module.scss';

type Props = {
  /** 残っている版（新しい順） */
  versions: VersionSummary[];
  /** いま書き出している版 */
  current: number;
  disabled: boolean;
  /** 戻している間（Claude の返答を待つ間も） */
  restoring: boolean;
  /** 戻せなかった理由 */
  error: string | null;
  onRestore: (version: number) => void;
};

const formatSavedAt = (iso: string) =>
  new Date(iso).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' });

export function VersionHistory({
  versions,
  current,
  disabled,
  restoring,
  error,
  onRestore,
}: Props) {
  // 取り直して残りが 1 つになっても、戻せなかった理由は出す
  const reason = error !== null && (
    <p className={styles.error} role="alert">
      {error}
    </p>
  );
  if (versions.length < 2) return reason;
  return (
    <details className={styles.box}>
      <summary className={styles.summary}>
        <History className={styles.summaryIcon} size={18} aria-hidden="true" />
        前の内容に戻す
      </summary>
      <p className={styles.note}>
        書き出したときの内容に戻します。いまの内容もこの一覧に残るので、後で戻し直せます
      </p>
      {restoring && <p className={styles.note}>戻しています…</p>}
      {reason}
      <ol className={styles.list}>
        {versions.map(({ version, savedAt, label, note }) => (
          <li key={version} className={styles.item}>
            <div className={styles.text}>
              <p className={styles.version}>
                バージョン {version}
                <time className={styles.time} dateTime={savedAt}>
                  {formatSavedAt(savedAt)}
                </time>
              </p>
              <p className={styles.label}>{label}</p>
              {note !== undefined && version !== current && (
                <p className={styles.note}>戻すと変わる所: {note}</p>
              )}
            </div>
            {version === current ? (
              <span className={styles.current}>いまの内容</span>
            ) : (
              <button
                type="button"
                className={styles.restore}
                aria-label={`バージョン ${version} に戻す`}
                disabled={disabled}
                onClick={() => onRestore(version)}
              >
                戻す
              </button>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}
