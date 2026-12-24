import { Download, Share2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useId, useState } from 'react';
import { downloadZip } from '../../lib/api/projects';
import type { ArLook } from '../../lib/publish/printPoster';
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
  style: ArLook;
};

type Outcome = { error: string } | { url: string; localOnly: boolean; image: string };

function makeCard(input: string, style: ArLook): Outcome {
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
  const inputId = useId();
  const errorId = useId();
  const [input, setInput] = useState('');
  const [made, setMade] = useState<{ version: number; outcome: Outcome } | null>(null);
  const { downloading, downloadError, download, cancelDownload } = useZipDownload();
  // AR を作り直したら（版が変わったら）前の画像は出さない。入力の途中のことがあるので、入力欄は作り直さない
  const outcome = made?.version === version ? made.outcome : null;
  const error = outcome !== null && 'error' in outcome ? outcome.error : null;
  const card = outcome !== null && 'url' in outcome ? outcome : null;

  const create = (event: FormEvent) => {
    event.preventDefault();
    cancelDownload();
    setMade({ version, outcome: makeCard(input, style) });
  };

  return (
    <details className={styles.box}>
      <summary className={styles.summary}>
        <Share2 className={styles.summaryIcon} size={18} aria-hidden="true" />
        リンクを送ったときのカードを付ける
      </summary>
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
              setInput(event.target.value);
              setMade(null);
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
      {card !== null && (
        <CardResult key={version} onLeave={cancelDownload}>
          {card.localOnly && (
            <p className={styles.error} role="alert">
              同じネットワークの中でしか開けない URL のようです。LINE や SNS
              が画像を読めないので、カードは出ません
            </p>
          )}
          {/* biome-ignore lint/performance/noImgElement: data URL の画像で、next/image の最適化は要らない */}
          <img
            className={styles.card}
            src={card.image}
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
                downloadZip(projectId, signal, { url: card.url, version, image: card.image }),
              )
            }
          >
            <Download size={16} aria-hidden="true" />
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
        </CardResult>
      )}
    </details>
  );
}

type ResultProps = { onLeave: () => void; children: ReactNode };

/** 見本が消えるとき（URL を変えた・AR を作り直した）に、途中のダウンロードも止める */
function CardResult({ onLeave, children }: ResultProps) {
  useEffect(() => onLeave, [onLeave]);
  return <div className={styles.result}>{children}</div>;
}
