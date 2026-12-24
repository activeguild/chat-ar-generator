import {
  Box,
  Check,
  Columns2,
  Download,
  Link as LinkIcon,
  type LucideIcon,
  PanelsTopLeft,
  Pencil,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { downloadZip } from '../../lib/api/projects';
import type { EditTarget } from '../../lib/chat/edit';
import type { ShareInfo } from '../../lib/projects/requests';
import type { PosterStyle } from '../../lib/publish/printPoster';
import { useCopy } from '../../lib/ui/useCopy';
import { useZipDownload } from '../../lib/ui/useZipDownload';
import { useWideScreen } from '../../lib/useWideScreen';
import { EmbedCode } from '../EmbedCode/EmbedCode';
import { IconButton } from '../IconButton/IconButton';
import { PrintQr } from '../PrintQr/PrintQr';
import { ShareCard } from '../ShareCard/ShareCard';
import styles from './PreviewPanel.module.scss';

type Props = {
  projectId: string;
  /** 書き出した回数。0 ならまだページが無い。変わるとプレビューを読み直す */
  version: number;
  share: ShareInfo | null;
  /** 印刷用のポスターの見た目。渡さなければポスターを作る欄を出さない */
  poster?: PosterStyle;
  /** 鉛筆のボタンで編集画面を開く。渡さなければ鉛筆を出さない */
  onEdit?: (target: EditTarget) => void;
  /** 鉛筆を押せない（返答待ち・続けられないプロジェクト） */
  editDisabled?: boolean;
  /** ZIP の欄の次に出すもの（前の内容に戻す欄） */
  history?: ReactNode;
};

type View = 'lp' | 'experience' | 'both';

const VIEWS: { value: View; label: string; Icon: LucideIcon }[] = [
  { value: 'lp', label: 'LP', Icon: PanelsTopLeft },
  { value: 'experience', label: '体験画面', Icon: Box },
  { value: 'both', label: '両方', Icon: Columns2 },
];

const ALLOW = 'camera; gyroscope; accelerometer; magnetometer; autoplay';

/** 編集画面はプレビューの上に重なるだけなので、流れている環境音を止める（runtime/ambient-sound.js が受け取る） */
function quietPreviews() {
  for (const frame of document.querySelectorAll('iframe')) {
    frame.contentWindow?.postMessage({ type: 'ar-quiet' }, window.location.origin);
  }
}

export function PreviewPanel({
  projectId,
  version,
  share,
  poster,
  onEdit,
  editDisabled = false,
  history,
}: Props) {
  const [view, setView] = useState<View>('both');
  const { downloading, downloadError, download } = useZipDownload();
  const { copyState, copy } = useCopy();

  const wide = useWideScreen();
  // 幅 768px 未満（スマホ）では編集しない
  const pencil = (target: EditTarget, label: string) =>
    onEdit !== undefined &&
    wide && (
      <button
        type="button"
        className={styles.pencil}
        aria-label={label}
        title={label}
        disabled={editDisabled}
        onClick={() => {
          quietPreviews();
          onEdit(target);
        }}
      >
        <Pencil size={18} aria-hidden="true" />
      </button>
    );
  const src = `/ar/${projectId}/?v=${version}`;
  return (
    <section className={styles.panel} aria-label="プレビュー">
      {version === 0 ? (
        <p className={styles.placeholder}>設定が決まると、ここにプレビューが出ます</p>
      ) : (
        <>
          <fieldset className={styles.switch} aria-label="プレビューの切り替え">
            {VIEWS.map((v) => (
              <button
                key={v.value}
                type="button"
                className={styles.switchButton}
                aria-pressed={view === v.value}
                onClick={() => setView(v.value)}
              >
                <v.Icon size={16} aria-hidden="true" />
                {v.label}
              </button>
            ))}
          </fieldset>
          <div className={styles.frames}>
            {view !== 'experience' && (
              <div className={styles.frameBox}>
                <iframe
                  key={`lp-${version}`}
                  className={styles.frame}
                  title="LP のプレビュー"
                  src={src}
                  allow={ALLOW}
                />
                {pencil('lp', 'LP を編集')}
              </div>
            )}
            {view !== 'lp' && (
              <div className={styles.frameBox}>
                <iframe
                  key={`experience-${version}`}
                  className={styles.frame}
                  title="体験画面のプレビュー"
                  src={`${src}&mode=experience`}
                  allow={ALLOW}
                />
                {pencil('scene', '3D を編集')}
              </div>
            )}
          </div>
        </>
      )}
      {version > 0 && (
        <div className={styles.downloadBox}>
          <button
            type="button"
            className={styles.download}
            disabled={downloading}
            onClick={() =>
              void download(`ar-${projectId}.zip`, (signal) => downloadZip(projectId, signal))
            }
          >
            <Download size={16} aria-hidden="true" />
            {downloading ? 'ダウンロードしています…' : 'ZIP でダウンロード'}
          </button>
          <p className={styles.note}>
            Web サーバー（HTTPS）に置くと、スマホで開けます。ファイルを直接開いても動きません
          </p>
          {downloadError !== null && (
            <p className={styles.error} role="alert">
              {downloadError}
            </p>
          )}
        </div>
      )}
      {version > 0 && history}
      {version > 0 && <PrintQr projectId={projectId} poster={poster} />}
      {version > 0 && <EmbedCode title={poster?.title ?? 'AR'} />}
      {version > 0 && poster !== undefined && (
        <ShareCard projectId={projectId} version={version} style={poster} />
      )}
      {version > 0 && share?.status === 'starting' && (
        <p className={styles.note}>生成ページを LAN に公開する準備をしています</p>
      )}
      {share?.status === 'unavailable' && (
        <p className={styles.note}>生成ページを LAN に公開できていません（{share.reason}）</p>
      )}
      {version > 0 && share?.status === 'ready' && (
        <div className={styles.share}>
          {/* biome-ignore lint/performance/noImgElement: QR は data URL の画像で、next/image の最適化は要らない */}
          <img
            className={styles.qr}
            src={share.qr}
            alt="スマホで開く QR コード"
            width={120}
            height={120}
          />
          <div className={styles.shareText}>
            <p className={styles.label}>スマホで開く</p>
            <a className={styles.url} href={share.url} target="_blank" rel="noreferrer">
              {share.url}
            </a>
            <div className={styles.copy}>
              <IconButton
                icon={copyState === 'copied' ? Check : LinkIcon}
                label={copyState === 'copied' ? 'コピーしました' : 'URL をコピー'}
                onClick={() => void copy(share.url)}
              />
              {copyState === 'copied' && <span aria-hidden="true">コピーしました</span>}
            </div>
            {copyState === 'failed' && (
              <p className={styles.error} role="alert">
                コピーできませんでした。URL を選んでコピーしてください
              </p>
            )}
            {!share.secure && (
              <p className={styles.note}>
                スマホのカメラとセンサーを使うには <code>pnpm dev:https</code> で起動してください
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
