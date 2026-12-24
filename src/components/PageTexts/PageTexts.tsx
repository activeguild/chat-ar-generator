import { Check, Copy, ListChecks } from 'lucide-react';
import type { ArConfig } from '../../lib/ar/config';
import { countPlaceholders, pageTexts, plainTexts } from '../../lib/publish/pageTexts';
import { useCopy } from '../../lib/ui/useCopy';
import { Button } from '../Button/Button';
import { PublishFold } from '../PublishFold/PublishFold';
import styles from './PageTexts.module.scss';

type Props = {
  /** 書き出した設定 */
  config: ArConfig;
  /** 返答を待っている。AR ページは返答の途中で先に新しくなり、設定は返答の後に届く */
  updating: boolean;
};

/** AR ページに出る文を、公開の前にまとめて確かめる欄（docs/specs/publish-text-check.md） */
export function PageTexts({ config, updating }: Props) {
  const { copyState, copy } = useCopy();
  const sections = pageTexts(config);
  const placeholders = countPlaceholders(sections);
  return (
    <PublishFold
      icon={ListChecks}
      title="公開の前に、文を確かめる"
      badge={placeholders > 0 ? `確かめる所 ${placeholders}` : undefined}
    >
      <p className={styles.note}>
        AR
        ページに出る文です。日付・場所・料金・名前に間違いが無いか確かめてください。画像・動画・声の中の文は入っていません
      </p>
      {updating && (
        <p className={styles.warning}>
          AR
          を書き換えている途中です。下の文は、書き換える前のものかもしれません。返答が届いてから確かめてください
        </p>
      )}
      {placeholders > 0 && (
        <p className={styles.warning}>
          「〇〇」のような、仮の文が残っているかもしれません。チャットで頼むか、編集画面で直せます
        </p>
      )}
      <Button
        variant="compact"
        className={styles.copy}
        disabled={updating}
        onClick={() => void copy(plainTexts(sections))}
      >
        {copyState === 'copied' ? (
          <Check size={16} aria-hidden="true" />
        ) : (
          <Copy size={16} aria-hidden="true" />
        )}
        {copyState === 'copied' ? 'コピーしました' : '全部の文をコピー'}
      </Button>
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
    </PublishFold>
  );
}
