import { Printer } from 'lucide-react';
import { type FormEvent, useId, useRef, useState } from 'react';
import { loadPicture, type PosterStyle } from '../../lib/publish/printPoster';
import { createPrintQr, type PrintQrImages, parsePublicUrl } from '../../lib/publish/printQr';
import { coloredGround, type QrLogo, WHITE } from '../../lib/publish/qrLogo';
import { Button, ButtonLink } from '../Button/Button';
import { PrintPoster } from '../PrintPoster/PrintPoster';
import { PublishFold } from '../PublishFold/PublishFold';
import styles from './PrintQr.module.scss';

type Props = {
  projectId: string;
  /** ポスターの見た目。渡さなければポスターの欄を出さない */
  poster?: PosterStyle;
};

type Result = PrintQrImages & { url: string; localOnly: boolean; logo: QrLogo | null };

const QR_FAILED = 'QR コードを作れませんでした。もう一度お試しください';
const LOGO_FAILED =
  'ロゴを読み込めませんでした。もう一度お試しください。チェックを外すと、ロゴの無い QR コードを作れます';

export function PrintQr({ projectId, poster }: Props) {
  const inputId = useId();
  const errorId = useId();
  const [input, setInput] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<{ message: string; of: 'url' | 'logo' | 'qr' } | null>(null);
  const [withLogo, setWithLogo] = useState(false);
  const [withGround, setWithGround] = useState(false);
  const [loading, setLoading] = useState(false);
  // 作っている間に入力が変わったら、前の URL の QR コードを出さない
  const latest = useRef(0);

  const wanted =
    withLogo && poster?.logo !== undefined
      ? { file: poster.logo, ground: withGround ? coloredGround(poster.color) : WHITE }
      : null;
  // 書き出し直してロゴや、下に敷く色が変わったら、前の QR コードを保存させない
  const upToDate = result?.logo?.file === wanted?.file && result?.logo?.ground === wanted?.ground;
  const shown = upToDate ? result : null;
  // 書き出し直してロゴが無くなったら、外すチェックも無いので、ロゴの失敗を出し続けない
  const alert = error?.of === 'logo' && wanted === null ? null : error;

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
      setError({ message: parsed.message, of: 'url' });
      return;
    }
    const request = latest.current;
    let reading = false;
    try {
      let logo: QrLogo | null = null;
      if (wanted !== null) {
        reading = true;
        setLoading(true);
        logo = { ...wanted, image: await loadPicture(`/ar/${projectId}/${wanted.file}`) };
        reading = false;
      }
      const images = await createPrintQr(parsed.url, logo);
      if (request === latest.current) setResult({ ...images, ...parsed, logo });
    } catch (cause) {
      console.error(cause);
      if (request === latest.current) {
        setError(reading ? { message: LOGO_FAILED, of: 'logo' } : { message: QR_FAILED, of: 'qr' });
      }
    } finally {
      setLoading(false);
    }
  };

  const submit = (
    <Button type="submit" disabled={loading}>
      {loading ? 'QR コードを作っています…' : 'QR コードを作る'}
    </Button>
  );

  return (
    <PublishFold icon={Printer} title="印刷用の QR コードを作る">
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
            aria-invalid={error?.of === 'url'}
            aria-describedby={error?.of === 'url' ? errorId : undefined}
            onChange={(event) => {
              setInput(event.target.value);
              clear();
            }}
          />
          {poster?.logo === undefined && submit}
        </div>
        {poster?.logo !== undefined && (
          <>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={withLogo}
                onChange={(event) => {
                  setWithLogo(event.target.checked);
                  clear();
                }}
              />
              QR コードの真ん中にロゴを入れる
            </label>
            <label className={styles.check}>
              <input
                type="checkbox"
                disabled={!withLogo}
                checked={withGround}
                onChange={(event) => {
                  setWithGround(event.target.checked);
                  clear();
                }}
              />
              ロゴの下に開始ボタンの色を敷く（白いロゴ向け）
            </label>
            {submit}
          </>
        )}
        {alert !== null && (
          <p id={errorId} className={styles.error} role="alert">
            {alert.message}
          </p>
        )}
      </form>
      {shown !== null && (
        <div className={styles.result}>
          {/* biome-ignore lint/performance/noImgElement: QR は data URL の画像で、next/image の最適化は要らない */}
          <img
            className={styles.qr}
            src={shown.png}
            alt="印刷用の QR コード"
            width={160}
            height={160}
          />
          <div className={styles.resultText}>
            <a className={styles.url} href={shown.url} target="_blank" rel="noreferrer">
              {shown.url}
            </a>
            {shown.localOnly && (
              <p className={styles.error} role="alert">
                同じネットワークの中でしか開けない URL
                のようです。お客さんのスマホで開けるか確かめてください
              </p>
            )}
            <p className={styles.note}>
              印刷する前に、スマホで読み取って開けることを確かめてください
            </p>
            <div className={styles.row}>
              <ButtonLink variant="compact" href={shown.png} download={`ar-${projectId}-qr.png`}>
                PNG で保存
              </ButtonLink>
              <ButtonLink variant="compact" href={shown.svg} download={`ar-${projectId}-qr.svg`}>
                SVG で保存
              </ButtonLink>
            </div>
          </div>
        </div>
      )}
      {poster !== undefined && (
        <PrintPoster
          projectId={projectId}
          url={shown?.url ?? null}
          style={poster}
          logo={shown?.logo}
        />
      )}
    </PublishFold>
  );
}
