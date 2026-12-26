import { Download } from 'lucide-react';
import { downloadZip } from '../../lib/api/projects';
import type { ArConfig } from '../../lib/ar/config';
import type { PosterStyle } from '../../lib/publish/printPoster';
import { useZipDownload } from '../../lib/ui/useZipDownload';
import { AnnounceText } from '../AnnounceText/AnnounceText';
import { Button } from '../Button/Button';
import { EmbedCode } from '../EmbedCode/EmbedCode';
import { PageTexts } from '../PageTexts/PageTexts';
import { PrintQr } from '../PrintQr/PrintQr';
import { ShareCard } from '../ShareCard/ShareCard';
import styles from './PublishPanel.module.scss';

type Props = {
  projectId: string;
  /** 書き出した回数 */
  version: number;
  /** 横の欄を開いている */
  open: boolean;
  /** ポスターとカードの見た目。設定を読めないプロジェクトでは渡さず、使う欄を出さない */
  poster?: PosterStyle;
  /** 書き出した設定。読めないプロジェクトでは null にして、文を確かめる欄と告知の文の欄を出さない */
  config: ArConfig | null;
  /** 返答を待っている */
  updating: boolean;
};

/** 作った AR を外に出す操作。横の欄の「公開する」の中身（docs/specs/create-screen-look.md） */
export function PublishPanel({ projectId, version, open, poster, config, updating }: Props) {
  const { downloading, downloadError, download } = useZipDownload();
  return (
    <>
      {config !== null && (
        <PageTexts
          projectId={projectId}
          version={version}
          open={open}
          config={config}
          updating={updating}
        />
      )}
      <div className={styles.download}>
        <Button
          className={styles.button}
          disabled={downloading}
          onClick={() =>
            void download(`ar-${projectId}.zip`, (signal) => downloadZip(projectId, signal))
          }
        >
          <Download size={18} aria-hidden="true" />
          {downloading ? 'ダウンロードしています…' : 'ZIP でダウンロード'}
        </Button>
        <p className={styles.note}>
          Web サーバー（HTTPS）に置くと、スマホで開けます。ファイルを直接開いても動きません
        </p>
        {downloadError !== null && (
          <p className={styles.error} role="alert">
            {downloadError}
          </p>
        )}
      </div>
      <PrintQr projectId={projectId} poster={poster} />
      <EmbedCode title={poster?.title ?? 'AR'} />
      {poster !== undefined && <ShareCard projectId={projectId} version={version} style={poster} />}
      {config !== null && <AnnounceText config={config} updating={updating} />}
    </>
  );
}
