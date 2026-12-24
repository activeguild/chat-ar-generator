import { Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { UploadedMedia } from '../../lib/projects/types';
import { clientUploadError, MEDIA_MESSAGES, UPLOAD_ACCEPT } from '../../lib/projects/uploadCheck';
import { Button } from '../Button/Button';
import { Select } from '../EditFields/EditFields';
import styles from './MediaPicker.module.scss';

type Kind = UploadedMedia['kind'];

/** 断られた理由を読めなかったときの文 */
const FALLBACK: Record<Kind, string> = {
  video: MEDIA_MESSAGES.videoBytes,
  audio: MEDIA_MESSAGES.audio,
};

type Props = {
  label: string;
  kind: Kind;
  media: UploadedMedia[];
  /** 選んでいるファイルの名前。選んでいないときは undefined か '' */
  value: string | undefined;
  /** 「なし」を選べる（声のように、無くてもよい欄） */
  optional?: boolean;
  onChange: (file: string | undefined) => void;
  /** 新しいファイルを送って保存する。失敗したら投げる（文言をそのまま出す） */
  onUpload: (file: File, kind: Kind) => Promise<UploadedMedia>;
};

/** アップロード済みの動画・声から選ぶか、その場で新しくアップロードする（R17） */
export function MediaPicker({
  label,
  kind,
  media,
  value,
  optional = false,
  onChange,
  onUpload,
}: Props) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choices = media.filter((m) => m.kind === kind);
  const empty = value === undefined || value === '';

  const upload = async (file: File) => {
    const refused = clientUploadError(file, kind);
    if (refused !== null) {
      setError(refused);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const saved = await onUpload(file, kind);
      onChange(saved.file);
    } catch (cause) {
      console.error(cause);
      setError(cause instanceof Error ? cause.message : FALLBACK[kind]);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className={styles.picker}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.row}>
        <div className={styles.choice}>
          <Select
            id={id}
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
          >
            {optional ? (
              <option value="">なし</option>
            ) : (
              empty && <option value="">選んでください</option>
            )}
            {choices.map((m) => (
              <option key={m.file} value={m.file}>
                {m.file}（{Math.round(m.seconds)} 秒）
              </option>
            ))}
          </Select>
        </div>
        <input
          ref={fileRef}
          className={styles.file}
          type="file"
          accept={UPLOAD_ACCEPT[kind]}
          aria-label={`${label}をアップロード`}
          onChange={(e) => {
            const file = e.target.files?.[0];
            // 同じファイルを選び直しても change が起きるよう、選択を空に戻す
            e.target.value = '';
            if (file !== undefined) void upload(file);
          }}
        />
        <Button
          variant="soft"
          className={styles.upload}
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={16} aria-hidden="true" />
          <span>
            {uploading ? (
              'アップロード中…'
            ) : (
              <>
                新しく
                <wbr />
                アップロード
              </>
            )}
          </span>
        </Button>
      </div>
      {error !== null && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
