import { Check, Copy, ListChecks } from 'lucide-react';
import type { ArConfig } from '../../lib/ar/config';
import { countPlaceholders, pageTexts, plainTexts } from '../../lib/publish/pageTexts';
import { useCopy } from '../../lib/ui/useCopy';
import styles from './PageTexts.module.scss';

/**
 * 保存した設定が AR ページと同じか。返答の途中では AR ページだけが先に新しくなり（waiting）、
 * 途中で止まると、食い違ったまま残ることがある（interrupted）
 */
export type PageState = 'settled' | 'waiting' | 'interrupted';

type Props = {
  /** 書き出した設定 */
  config: ArConfig;
  state: PageState;
};

const NOTICES: Record<Exclude<PageState, 'settled'>, string> = {
  waiting:
    'AR を書き換えている途中です。下の文は、書き換える前のものかもしれません。返答が届いてから確かめてください',
  interrupted:
    '前の返答が途中で止まったので、下の文が AR ページと違うかもしれません。「再送」を押して、返答が届いてから確かめてください',
};

/** AR ページに出る文を、公開の前にまとめて確かめる欄（docs/specs/publish-text-check.md） */
export function PageTexts({ config, state }: Props) {
  const { copyState, copy } = useCopy();
  const sections = pageTexts(config);
  const placeholders = countPlaceholders(sections);
  return (
    <details className={styles.box}>
      <summary className={styles.summary}>
        <ListChecks className={styles.summaryIcon} size={18} aria-hidden="true" />
        公開の前に、文を確かめる
        {placeholders > 0 && <span className={styles.count}>確かめる所 {placeholders}</span>}
      </summary>
      <p className={styles.note}>
        AR
        ページに出る文です。日付・場所・料金・名前に間違いが無いか確かめてください。画像・動画・声の中の文は入っていません
      </p>
      {state !== 'settled' && <p className={styles.warning}>{NOTICES[state]}</p>}
      {placeholders > 0 && (
        <p className={styles.warning}>
          「〇〇」のような、仮の文が残っているかもしれません。チャットで頼むか、編集画面で直せます
        </p>
      )}
      <button
        type="button"
        className={styles.copy}
        disabled={state !== 'settled'}
        onClick={() => void copy(plainTexts(sections))}
      >
        {copyState === 'copied' ? (
          <Check size={16} aria-hidden="true" />
        ) : (
          <Copy size={16} aria-hidden="true" />
        )}
        {copyState === 'copied' ? 'コピーしました' : '全部の文をコピー'}
      </button>
      {copyState === 'failed' && (
        <p className={styles.warning} role="alert">
          コピーできませんでした。文を選んでコピーしてください
        </p>
      )}
      <p className={styles.note}>メールやチャットに貼って、ほかの人にも確かめてもらえます</p>
      {sections.map(({ heading, items }) => (
        <section key={heading} className={styles.section}>
          <h3 className={styles.heading}>{heading}</h3>
          <dl className={styles.items}>
            {items.map(({ name, text, placeholder }, i) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: 並びだけが文を見分け、行は状態を持たない
                key={i}
                className={placeholder ? styles.marked : undefined}
              >
                <dt className={styles.name}>{name}</dt>
                <dd className={styles.text}>
                  {text}
                  {placeholder && <span className={styles.mark}>仮の文かもしれません</span>}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </details>
  );
}
