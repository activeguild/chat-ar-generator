import { Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import {
  IMAGE_MESSAGES,
  LP_IMAGE_LIMITS,
  UPLOAD_LIMITS,
  withinLimits,
} from '../../lib/ar360/images';
import type { ImagePurpose, UploadedImage } from '../../lib/projects/types';
import { clientUploadError, IMAGE_FIT_NOTE, UPLOAD_ACCEPT } from '../../lib/projects/uploadCheck';
import { Button } from '../Button/Button';
import { Select } from '../EditFields/EditFields';
import styles from './ImagePicker.module.scss';

type Props = {
  label: string;
  purpose: ImagePurpose;
  uploads: UploadedImage[];
  /** 選んでいる画像の名前。無ければ null */
  value: string | null;
  onChange: (file: string) => void;
  /** 新しい画像を送って保存する。失敗したら投げる（文言をそのまま出す） */
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
};

/** アップロード済みの画像から選ぶか、その場で新しくアップロードする */
export function ImagePicker({ label, purpose, uploads, value, onChange, onUpload }: Props) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limits = purpose === 'lp' ? LP_IMAGE_LIMITS : UPLOAD_LIMITS;
  const message = purpose === 'lp' ? IMAGE_MESSAGES.lpImage : IMAGE_MESSAGES.badImage;
  const choices = uploads.filter((u) => withinLimits(u, limits));

  const upload = async (file: File) => {
    const refused = clientUploadError(file, purpose);
    if (refused !== null) {
      setError(refused);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const image = await onUpload(file, purpose);
      onChange(image.file);
    } catch (cause) {
      console.error(cause);
      setError(cause instanceof Error ? cause.message : message);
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
          <Select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
            {value === null && <option value="">選んでください</option>}
            {choices.map((u) => (
              <option key={u.file} value={u.file}>
                {u.file}（{u.width}×{u.height}）
              </option>
            ))}
          </Select>
        </div>
        <input
          ref={fileRef}
          className={styles.file}
          type="file"
          accept={UPLOAD_ACCEPT[purpose]}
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
      <p className={styles.note}>{IMAGE_FIT_NOTE}</p>
      {error !== null && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
