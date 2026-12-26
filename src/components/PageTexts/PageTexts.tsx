import { Check, Copy, ListChecks } from 'lucide-react';
import type { ArConfig } from '../../lib/ar/config';
import { countPlaceholders, pageTexts, plainTexts } from '../../lib/publish/pageTexts';
import { useCopy } from '../../lib/ui/useCopy';
import { useDateMarks } from '../../lib/ui/useDateMarks';
import { Button } from '../Button/Button';
import { PublishFold } from '../PublishFold/PublishFold';
import styles from './PageTexts.module.scss';

type Props = {
  projectId: string;
  /** 書き出した回数。変わったら、日付を確かめ直す */
  version: number;
  /** この欄のある横の欄を開いている。開くたびに、日付を確かめ直す */
  open: boolean;
  /** 書き出した設定 */
  config: ArConfig;
  /** 返答を待っている。AR ページは返答の途中で先に新しくなり、設定は返答の後に届く */
  updating: boolean;
};

/** AR ページに出る文を、公開の前にまとめて確かめる欄（docs/specs/publish-text-check.md） */
export function PageTexts({ projectId, version, open, config, updating }: Props) {
  const { copyState, copy } = useCopy();
  const { marks, failed, outdated, recheck } = useDateMarks(projectId, version, open);
  const sections = pageTexts(config);
  const notesAt = (heading: string, index: number) =>
    marks.find((mark) => mark.heading === heading && mark.index === index)?.notes ?? [];
  const placeholders = countPlaceholders(sections);
  // 仮の文と日付の印が同じ文に付いても、確かめる所は 1 つ
  const toCheck = sections.flatMap(({ heading, items }) =>
    items.filter(({ placeholder }, i) => placeholder || notesAt(heading, i).length > 0),
  ).length;
  return (
    <PublishFold
      icon={ListChecks}
      title="公開の前に、文を確かめる"
      badge={toCheck > 0 ? `確かめる所 ${toCheck}` : undefined}
      onOpen={recheck}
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
      {marks.length > 0 && (
        <p className={styles.warning}>
          過ぎた日時や、おかしい日付があるかもしれません。チャットで頼むか、編集画面で直せます
        </p>
      )}
      {failed && (
        <p className={styles.note} role="status">
          日付と曜日は確かめられませんでした。この欄を開き直すと、もう一度確かめます
        </p>
      )}
      {outdated && !updating && (
        <p className={styles.note} role="status">
          ほかの画面で書き出し直されたので、下の文は古いものです。ページを読み込み直してください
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
            {items.map(({ name, text, placeholder }, i) => {
              const notes = [
                ...(placeholder ? ['仮の文かもしれません'] : []),
                ...notesAt(heading, i),
              ];
              return (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: 並びだけが文を見分け、行は状態を持たない
                  key={i}
                  className={notes.length > 0 ? styles.marked : undefined}
                >
                  <dt className={styles.name}>{name}</dt>
                  <dd className={styles.text}>
                    {text}
                    {notes.map((note) => (
                      <span key={note} className={styles.mark}>
                        {note}
                      </span>
                    ))}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </PublishFold>
  );
}
