import { Check, Link as LinkIcon } from 'lucide-react';
import type { ShareInfo } from '../../lib/projects/requests';
import { useCopy } from '../../lib/ui/useCopy';
import { IconButton } from '../IconButton/IconButton';
import styles from './PhonePanel.module.scss';

/** 同じ Wi-Fi のスマホで開くための QR コードと URL。横の欄の「スマホで開く」の中身（docs/specs/create-screen-look.md） */
export function PhonePanel({ share }: { share: ShareInfo }) {
  const { copyState, copy } = useCopy();
  if (share.status === 'starting') {
    return <p className={styles.note}>生成ページを LAN に公開する準備をしています</p>;
  }
  if (share.status === 'unavailable') {
    return <p className={styles.note}>生成ページを LAN に公開できていません（{share.reason}）</p>;
  }
  const copied = copyState === 'copied';
  return (
    <div className={styles.share}>
      {/* biome-ignore lint/performance/noImgElement: QR は data URL の画像で、next/image の最適化は要らない */}
      <img
        className={styles.qr}
        src={share.qr}
        alt="スマホで開く QR コード"
        width={200}
        height={200}
      />
      <a className={styles.url} href={share.url} target="_blank" rel="noreferrer">
        {share.url}
      </a>
      <div className={styles.copy}>
        <IconButton
          icon={copied ? Check : LinkIcon}
          label={copied ? 'コピーしました' : 'URL をコピー'}
          onClick={() => void copy(share.url)}
        />
        {copied && <span aria-hidden="true">コピーしました</span>}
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
  );
}
