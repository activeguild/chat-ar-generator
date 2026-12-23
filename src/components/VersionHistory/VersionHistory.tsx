import type { VersionSummary } from '../../lib/projects/types';
import styles from './VersionHistory.module.scss';

type Props = {
  /** 残っている版（新しい順） */
  versions: VersionSummary[];
  /** いま書き出している版 */
  current: number;
  disabled: boolean;
  onRestore: (version: number) => void;
};

const formatSavedAt = (iso: string) =>
  new Date(iso).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' });

export function VersionHistory({ versions, current, disabled, onRestore }: Props) {
  if (versions.length < 2) return null;
  return (
    <details className={styles.box}>
      <summary className={styles.summary}>前の内容に戻す</summary>
      <p className={styles.note}>
        書き出したときの内容に戻します。いまの内容もこの一覧に残るので、後で戻し直せます
      </p>
      <ol className={styles.list}>
        {versions.map(({ version, savedAt, label }) => (
          <li key={version} className={styles.item}>
            <div className={styles.text}>
              <p className={styles.version}>
                バージョン {version}
                <time className={styles.time} dateTime={savedAt}>
                  {formatSavedAt(savedAt)}
                </time>
              </p>
              <p className={styles.label}>{label}</p>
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
