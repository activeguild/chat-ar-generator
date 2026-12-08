import type { ClaudeBackend, Usage } from '../../lib/projects/types';
import { costUsd } from '../../lib/projects/usage';
import styles from './UsageSummary.module.scss';

/** 1 ドル未満は 1 回の送信の差が見えるよう小数 3 桁にする。桁数は丸めた後の値で決める（0.9996 は $1.00） */
export function formatUsd(value: number): string {
  const rounded = Number(value.toFixed(3));
  return `$${value.toFixed(rounded < 1 ? 3 : 2)}`;
}

const tokens = (value: number) => `${value.toLocaleString('en-US')} トークン`;

type Props = { usage: Usage; backend: ClaudeBackend };

export function UsageSummary({ usage, backend }: Props) {
  const rows: [string, number][] = [
    ['入力', usage.inputTokens],
    ['キャッシュの読み込み', usage.cacheReadTokens],
    ['キャッシュの書き込み', usage.cacheWriteTokens],
    ['出力', usage.outputTokens],
  ];
  return (
    <section className={styles.usage} aria-label="Claude の使用量">
      <details className={styles.details}>
        <summary className={styles.summary}>
          Claude の使用量 <strong>{formatUsd(costUsd(usage))}</strong>
        </summary>
        {backend === 'claude-code' && (
          <p className={styles.note}>
            API で払った場合の目安です。Claude Code
            のログインで動いているため、実際の請求ではありません
          </p>
        )}
        <dl className={styles.breakdown}>
          {rows.map(([label, value]) => (
            <div key={label} className={styles.row}>
              <dt>{label}</dt>
              <dd>{tokens(value)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}
