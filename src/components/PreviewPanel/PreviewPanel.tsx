import type { ShareInfo } from '../../lib/projects/requests';
import styles from './PreviewPanel.module.scss';

type Props = {
  projectId: string;
  /** 書き出した回数。0 ならまだページが無い。変わるとプレビューを読み直す */
  version: number;
  share: ShareInfo | null;
};

export function PreviewPanel({ projectId, version, share }: Props) {
  return (
    <section className={styles.panel} aria-label="プレビュー">
      {version === 0 ? (
        <p className={styles.placeholder}>設定が決まると、ここにプレビューが出ます</p>
      ) : (
        <iframe
          key={version}
          className={styles.frame}
          title="AR のプレビュー"
          src={`/ar/${projectId}/?v=${version}`}
          allow="camera; gyroscope; accelerometer; magnetometer; autoplay"
        />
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
