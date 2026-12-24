import { Download, Share2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { downloadZip } from '../../lib/api/projects';
import { type LoadedPicture, loadPicture, type PosterStyle } from '../../lib/publish/printPoster';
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

/** badUrl は、URL を直してもらう誤りか */
type Outcome =
  { error: string; badUrl: boolean } | { url: string; localOnly: boolean; image: string };

const PICTURE_LABELS: Record<PosterStyle['picture']['kind'], string> = {
  scene: 'カードに背景の景色を入れる',
  target: 'カードにかざす画像を入れる',
};
const PICTURE_FAILED =
  '絵を読み込めませんでした。もう一度お試しください。チェックを外すと、絵の無いカードを作れます';
const DRAW_FAILED = 'カードの画像を作れませんでした。もう一度お試しください';

function failed(cause: unknown, error: string): Outcome {
  console.error(cause);
  return { error, badUrl: false };
}

export function ShareCard({ projectId, version, style }: Props) {
  const inputId = useId();
  const errorId = useId();
  const [input, setInput] = useState('');
  const [withPicture, setWithPicture] = useState(true);
  const [loading, setLoading] = useState(false);
  /** inputs は作ったときの入力。いまの入力と違えば出さない */
  const [made, setMade] = useState<{ inputs: string; outcome: Outcome } | null>(null);
  const { downloading, downloadError, download, cancelDownload } = useZipDownload();
  // AR を作り直したら（版が変わったら）前の画像は出さない。入力の途中のことがあるので、入力欄は作り直さない
  const inputs = JSON.stringify({ version, input, withPicture });
  const outcome = made?.inputs === inputs ? made.outcome : null;
  // 絵を読む間に入力が変わったら、前の入力の結果で、いま出ている物を書き換えない
  const latest = useRef(inputs);
  useEffect(() => {
    latest.current = inputs;
  }, [inputs]);
  const failure = outcome !== null && 'error' in outcome ? outcome : null;
  const card = outcome !== null && 'url' in outcome ? outcome : null;

  const makeCard = async (url: string, localOnly: boolean): Promise<Outcome> => {
    const { kind, file } = style.picture;
    let picture: LoadedPicture | null = null;
    try {
      if (withPicture) picture = { kind, image: await loadPicture(`/ar/${projectId}/${file}`) };
    } catch (cause) {
      return failed(cause, PICTURE_FAILED);
    }
    try {
      return { url, localOnly, image: createShareCard(style, picture) };
    } catch (cause) {
      return failed(cause, DRAW_FAILED);
    }
  };

  const create = async () => {
    cancelDownload();
    const parsed = parsePublicUrl(input, 'card');
    if (!parsed.ok) {
      setMade({ inputs, outcome: { error: parsed.message, badUrl: true } });
      return;
    }
    setMade(null);
    setLoading(true);
    const next = await makeCard(parsed.url, parsed.localOnly);
    setLoading(false);
    if (latest.current === inputs) setMade({ inputs, outcome: next });
  };

  return (
    <details className={styles.box}>
      <summary className={styles.summary}>
        <Share2 className={styles.summaryIcon} size={18} aria-hidden="true" />
        リンクを送ったときのカードを付ける
      </summary>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void create();
        }}
      >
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
        <input
          id={inputId}
          className={styles.input}
          type="url"
          autoComplete="off"
          placeholder="https://example.com/ar/"
          value={input}
          aria-invalid={failure?.badUrl === true}
          aria-describedby={failure?.badUrl === true ? errorId : undefined}
          onChange={(event) => setInput(event.target.value)}
        />
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={withPicture}
            onChange={(event) => setWithPicture(event.target.checked)}
          />
          {PICTURE_LABELS[style.picture.kind]}
        </label>
        <Button type="submit" disabled={loading}>
          {loading ? 'カードを作っています…' : 'カードを作る'}
        </Button>
        {failure !== null && (
          <p id={errorId} className={styles.error} role="alert">
            {failure.error}
          </p>
        )}
      </form>
      {card !== null && (
        <CardResult key={inputs} onLeave={cancelDownload}>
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
                downloadZip(projectId, signal, {
                  url: card.url,
                  version,
                  withPicture,
                  image: card.image,
                }),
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
