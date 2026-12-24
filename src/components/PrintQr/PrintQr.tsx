import { Printer } from 'lucide-react';
import { type FormEvent, useId, useRef, useState } from 'react';
import type { PosterStyle } from '../../lib/publish/printPoster';
import { createPrintQr, type PrintQrImages, parsePublicUrl } from '../../lib/publish/printQr';
import { Button } from '../Button/Button';
import { PrintPoster } from '../PrintPoster/PrintPoster';
import styles from './PrintQr.module.scss';

type Props = {
  projectId: string;
  /** ポスターの見た目。渡さなければポスターの欄を出さない */
  poster?: PosterStyle;
};

type Result = PrintQrImages & { url: string; localOnly: boolean };

export function PrintQr({ projectId, poster }: Props) {
  const inputId = useId();
  const errorId = useId();
  const [input, setInput] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 作っている間に入力が変わったら、前の URL の QR コードを出さない
  const latest = useRef(0);

  const clear = () => {
    latest.current += 1;
    setResult(null);
    setError(null);
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    clear();
    const parsed = parsePublicUrl(input);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    const request = latest.current;
    try {
      const images = await createPrintQr(parsed.url);
      if (request === latest.current) setResult({ ...images, ...parsed });
    } catch (cause) {
      console.error(cause);
      if (request === latest.current) {
        setError('QR コードを作れませんでした。もう一度お試しください');
      }
    }
  };

  return (
    <details className={styles.box}>
      <summary className={styles.summary}>
        <Printer className={styles.summaryIcon} size={18} aria-hidden="true" />
        印刷用の QR コードを作る
      </summary>
      <form className={styles.form} noValidate onSubmit={(event) => void create(event)}>
        <p className={styles.note}>
          ZIP の中身を置いた先の URL を入れてください。ポスターやチラシに載せる QR コードを作ります
        </p>
        <label className={styles.label} htmlFor={inputId}>
          置いた先の URL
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
              clear();
            }}
          />
          <Button type="submit">QR コードを作る</Button>
        </div>
        {error !== null && (
          <p id={errorId} className={styles.error} role="alert">
            {error}
          </p>
        )}
      </form>
      {result !== null && (
        <div className={styles.result}>
          {/* biome-ignore lint/performance/noImgElement: QR は data URL の画像で、next/image の最適化は要らない */}
          <img
            className={styles.qr}
            src={result.png}
            alt="印刷用の QR コード"
            width={160}
            height={160}
          />
          <div className={styles.resultText}>
            <a className={styles.url} href={result.url} target="_blank" rel="noreferrer">
              {result.url}
            </a>
            {result.localOnly && (
              <p className={styles.error} role="alert">
                同じネットワークの中でしか開けない URL
                のようです。お客さんのスマホで開けるか確かめてください
              </p>
            )}
            <p className={styles.note}>
              印刷する前に、スマホで読み取って開けることを確かめてください
            </p>
            <div className={styles.row}>
              <a className={styles.save} href={result.png} download={`ar-${projectId}-qr.png`}>
                PNG で保存
              </a>
              <a className={styles.save} href={result.svg} download={`ar-${projectId}-qr.svg`}>
                SVG で保存
              </a>
            </div>
          </div>
        </div>
      )}
      {poster !== undefined && (
        <PrintPoster projectId={projectId} url={result?.url ?? null} style={poster} />
      )}
    </details>
  );
}
