import { type FormEvent, useId, useState } from 'react';
import { downloadZip } from '../../lib/api/projects';
import type { PosterStyle } from '../../lib/publish/printPoster';
import { parsePublicUrl } from '../../lib/publish/printQr';
import { CARD_HEIGHT, CARD_WIDTH, createShareCard } from '../../lib/publish/shareCard';
import { useZipDownload } from '../../lib/ui/useZipDownload';
import { Button } from '../Button/Button';
import styles from './ShareCard.module.scss';

type Props = {
  projectId: string;
  /** 書き出しの版。変わったら（AR を作り直したら）見本を作り直してもらう */
  version: number;
  /** カードの画像の見た目（印刷用のポスターと同じ） */
  style: PosterStyle;
};

type Outcome = { error: string } | { url: string; localOnly: boolean; image: string };

function makeCard(input: string, style: PosterStyle): Outcome {
  const parsed = parsePublicUrl(input, 'card');
  if (!parsed.ok) return { error: parsed.message };
  try {
    return { url: parsed.url, localOnly: parsed.localOnly, image: createShareCard(style) };
  } catch (cause) {
    console.error(cause);
    return { error: 'カードの画像を作れませんでした。もう一度お試しください' };
  }
}

export function ShareCard({ projectId, version, style }: Props) {
  // AR を作り直したら、前の画像と途中のダウンロードを捨てて始めからにする。入れた URL は残す
  const [input, setInput] = useState('');
  return (
    <details className={styles.box}>
      <summary className={styles.summary}>リンクを送ったときのカードを付ける</summary>
      <CardForm
        key={version}
        projectId={projectId}
        version={version}
        style={style}
        input={input}
        onInput={setInput}
      />
    </details>
  );
}

type FormProps = Props & { input: string; onInput: (input: string) => void };

function CardForm({ projectId, version, style, input, onInput }: FormProps) {
  const inputId = useId();
  const errorId = useId();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const { downloading, downloadError, download, cancelDownload } = useZipDownload();
  const error = outcome !== null && 'error' in outcome ? outcome.error : null;
  const made = outcome !== null && 'url' in outcome ? outcome : null;

  const create = (event: FormEvent) => {
    event.preventDefault();
    cancelDownload();
    setOutcome(makeCard(input, style));
  };

  return (
    <>
      <form className={styles.form} noValidate onSubmit={create}>
        <p className={styles.note}>
          LINE や SNS でリンクを送ったときに、タイトルと画像のカードが出るようにします。ZIP
          の中身を置く先の URL を入れてください
        </p>
        <p className={styles.note}>
          開くと別の URL に変わるとき（短縮 URL など）は、変わった後の URL を入れてください
        </p>
        <label className={styles.label} htmlFor={inputId}>
          置く先の URL
        </label>
        <div className={styles.row}>
          <input
            id={inputId}
            className={styles.input}
            type="url"
            autoComplete="off"
            placeholder="https://example.com/ar/"
            value={input}
            aria-invalid={error !== null}
            aria-describedby={error === null ? undefined : errorId}
            onChange={(event) => {
              onInput(event.target.value);
              cancelDownload();
              setOutcome(null);
            }}
          />
          <Button type="submit">カードを作る</Button>
        </div>
        {error !== null && (
          <p id={errorId} className={styles.error} role="alert">
            {error}
          </p>
        )}
      </form>
      {made !== null && (
        <div className={styles.result}>
          {made.localOnly && (
            <p className={styles.error} role="alert">
              同じネットワークの中でしか開けない URL のようです。LINE や SNS
              が画像を読めないので、カードは出ません
            </p>
          )}
          {/* biome-ignore lint/performance/noImgElement: data URL の画像で、next/image の最適化は要らない */}
          <img
            className={styles.card}
            src={made.image}
            alt="カードの画像の見本"
            width={CARD_WIDTH}
            height={CARD_HEIGHT}
          />
          <button
            type="button"
            className={styles.download}
            disabled={downloading}
            onClick={() =>
              void download(`ar-${projectId}-card.zip`, (signal) =>
                downloadZip(projectId, signal, { url: made.url, version, image: made.image }),
              )
            }
          >
            {downloading ? 'ダウンロードしています…' : 'カードを付けて ZIP でダウンロード'}
          </button>
          {downloadError !== null && (
            <p className={styles.error} role="alert">
              {downloadError}
            </p>
          )}
          <ul className={styles.steps}>
            <li>
              この ZIP の中身を、入れた URL に置いてください（前に置いた物はすべて置き換えます）
            </li>
            <li>
              AR を作り直したとき・置く場所を変えるときは、もう一度ここから ZIP を作ってください
            </li>
            <li>
              置いた後に、自分あてにリンクを送って確かめてください。前に送ったことのあるリンクでは、しばらく前の見え方のままのことがあります
            </li>
          </ul>
        </div>
      )}
    </>
  );
}
