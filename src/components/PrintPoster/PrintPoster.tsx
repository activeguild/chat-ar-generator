import { type FormEvent, useId, useState } from 'react';
import { createPoster, type PosterStyle } from '../../lib/publish/printPoster';
import { Button } from '../Button/Button';
import styles from './PrintPoster.module.scss';

const DEFAULT_MESSAGE = 'アプリ不要・スマホのブラウザで AR を体験できます';
const NO_HEADING = '見出しを入れてください';
const FAILED = 'ポスターを作れませんでした。もう一度お試しください';

type Props = {
  projectId: string;
  /** 確かめた、置いた先の URL。まだ無ければ欄を出さない（入れた文は持ち続ける） */
  url: string | null;
  style: PosterStyle;
};

/** inputs は作ったときの入力。いまの入力と違えば出さない */
type Outcome = { inputs: string } & ({ png: string } | { error: string });

export function PrintPoster({ projectId, url, style }: Props) {
  const headingId = useId();
  const messageId = useId();
  const errorId = useId();
  const [editedHeading, setEditedHeading] = useState<string | null>(null);
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [last, setLast] = useState<Outcome | null>(null);

  if (url === null) return null;

  const heading = editedHeading ?? style.title;
  const poster = {
    heading: heading.trim(),
    message: message.trim(),
    url,
    color: style.color,
    textColor: style.textColor,
  };
  const inputs = JSON.stringify(poster);
  const outcome = last?.inputs === inputs ? last : null;
  const png = outcome !== null && 'png' in outcome ? outcome.png : null;
  const error = outcome !== null && 'error' in outcome ? outcome.error : null;
  const headingInvalid = error === NO_HEADING;

  const create = (event: FormEvent) => {
    event.preventDefault();
    if (poster.heading === '') {
      setLast({ inputs, error: NO_HEADING });
      return;
    }
    try {
      setLast({ inputs, png: createPoster(poster) });
    } catch (cause) {
      console.error(cause);
      setLast({ inputs, error: FAILED });
    }
  };

  return (
    <section className={styles.box} aria-label="A4 のポスター">
      <h3 className={styles.title}>A4 のポスター</h3>
      <form className={styles.form} noValidate onSubmit={create}>
        <label className={styles.label} htmlFor={headingId}>
          見出し（40 文字まで）
        </label>
        <input
          id={headingId}
          className={styles.input}
          type="text"
          autoComplete="off"
          maxLength={40}
          value={heading}
          aria-invalid={headingInvalid}
          aria-describedby={headingInvalid ? errorId : undefined}
          onChange={(event) => setEditedHeading(event.target.value)}
        />
        <label className={styles.label} htmlFor={messageId}>
          案内の文（60 文字まで）
        </label>
        <input
          id={messageId}
          className={styles.input}
          type="text"
          autoComplete="off"
          maxLength={60}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <Button type="submit" className={styles.create}>
          ポスターを作る
        </Button>
        {error !== null && (
          <p id={errorId} className={styles.error} role="alert">
            {error}
          </p>
        )}
      </form>
      {png !== null && (
        <div className={styles.result}>
          {/* biome-ignore lint/performance/noImgElement: ポスターは data URL の画像で、next/image の最適化は要らない */}
          <img
            className={styles.poster}
            src={png}
            alt="A4 のポスターの見本"
            width={240}
            height={340}
          />
          <div className={styles.resultText}>
            <p className={styles.note}>
              用紙サイズを A4 にして印刷し、貼る前にスマホで読み取れることを確かめてください
            </p>
            <a className={styles.save} href={png} download={`ar-${projectId}-poster.png`}>
              ポスターを保存（PNG）
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
