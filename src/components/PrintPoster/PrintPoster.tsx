import { type FormEvent, useId, useState } from 'react';
import { createCards } from '../../lib/publish/printCards';
import { createPoster, type Poster, type PosterStyle } from '../../lib/publish/printPoster';
import { Button } from '../Button/Button';
import styles from './PrintPoster.module.scss';

const DEFAULT_MESSAGE = 'アプリ不要・スマホのブラウザで AR を体験できます';
const NO_HEADING = '見出しを入れてください';

type Paper = {
  kind: 'poster' | 'cards';
  name: string;
  draw: (poster: Poster) => string;
  alt: string;
  note: string;
};

const POSTER: Paper = {
  kind: 'poster',
  name: 'ポスター',
  draw: createPoster,
  alt: 'A4 のポスターの見本',
  note: '用紙サイズを A4 にして印刷し、貼る前にスマホで読み取れることを確かめてください',
};
const CARDS: Paper = {
  kind: 'cards',
  name: '配るカード',
  draw: createCards,
  alt: '配るカードを並べた紙の見本',
  note: '用紙サイズを A4 にして厚めの紙に印刷し、「＋」の印に合わせて切ってください。配る前にスマホで読み取れることを確かめてください',
};

type Props = {
  projectId: string;
  /** 確かめた、置いた先の URL。まだ無ければ欄を出さない（入れた文は持ち続ける） */
  url: string | null;
  style: PosterStyle;
};

/** inputs は作ったときの入力。いまの入力と違えば出さない。pngs は、その入力で作れた紙 */
type Outcome = {
  inputs: string;
  pngs: Partial<Record<Paper['kind'], string>>;
  error: string | null;
};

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
  const pngs = outcome?.pngs ?? {};
  const error = outcome?.error ?? null;
  const headingInvalid = error === NO_HEADING;

  const create = ({ kind, name, draw }: Paper) => {
    if (poster.heading === '') {
      setLast({ inputs, pngs, error: NO_HEADING });
      return;
    }
    try {
      setLast({ inputs, pngs: { ...pngs, [kind]: draw(poster) }, error: null });
    } catch (cause) {
      console.error(cause);
      setLast({ inputs, pngs, error: `${name}を作れませんでした。もう一度お試しください` });
    }
  };

  return (
    <section className={styles.box} aria-label="ポスターと配るカード">
      <h3 className={styles.title}>ポスターと配るカード</h3>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          create(POSTER);
        }}
      >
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
        <div className={styles.buttons}>
          <Button type="submit">ポスターを作る</Button>
          <Button onClick={() => create(CARDS)}>配るカードを作る</Button>
        </div>
        {error !== null && (
          <p id={errorId} className={styles.error} role="alert">
            {error}
          </p>
        )}
      </form>
      {[POSTER, CARDS].map(({ kind, name, alt, note }) => {
        const png = pngs[kind];
        return (
          png !== undefined && (
            <div key={kind} className={styles.result}>
              {/* biome-ignore lint/performance/noImgElement: 印刷する紙は data URL の画像で、next/image の最適化は要らない */}
              <img className={styles.paper} src={png} alt={alt} width={240} height={340} />
              <div className={styles.resultText}>
                <p className={styles.note}>{note}</p>
                <a className={styles.save} href={png} download={`ar-${projectId}-${kind}.png`}>
                  {name}を保存（PNG）
                </a>
              </div>
            </div>
          )
        );
      })}
    </section>
  );
}
