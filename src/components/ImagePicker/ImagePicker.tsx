import { useEffect, useId, useRef, useState } from 'react';
import {
  IMAGE_MESSAGES,
  LP_IMAGE_LIMITS,
  UPLOAD_LIMITS,
  withinLimits,
} from '../../lib/ar360/images';
import type { UploadedImage } from '../../lib/projects/types';
import { Button } from '../Button/Button';
import styles from './ImagePicker.module.scss';

export type ImagePurpose = 'lp' | 'background';

type Props = {
  label: string;
  purpose: ImagePurpose;
  uploads: UploadedImage[];
  /** 選んでいる画像の名前。無ければ null */
  value: string | null;
  onChange: (file: string) => void;
  /** アップロードが終わる前にこの欄が消えた（別の部品を選んだなど）ときに、保存した画像を知らせる */
  onUploadedAway?: (file: string) => void;
  /** 新しい画像を送って保存する。失敗したら投げる（文言をそのまま出す） */
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
};

/** アップロード済みの画像から選ぶか、その場で新しくアップロードする */
export function ImagePicker({
  label,
  purpose,
  uploads,
  value,
  onChange,
  onUploadedAway,
  onUpload,
}: Props) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 送っている間にも編集は続くので、終わったときは最新の設定から作られた onChange で知らせる。
  // 欄が消えていたら onChange は呼ばない（消えた時点の設定で上書きしてしまう）。代わりに onUploadedAway で知らせる
  const latest = useRef<((file: string) => void) | null>(onChange);
  const away = useRef(onUploadedAway);
  useEffect(() => {
    latest.current = onChange;
    away.current = onUploadedAway;
    return () => {
      latest.current = null;
    };
  }, [onChange, onUploadedAway]);
  const limits = purpose === 'lp' ? LP_IMAGE_LIMITS : UPLOAD_LIMITS;
  const message = purpose === 'lp' ? IMAGE_MESSAGES.lpImage : IMAGE_MESSAGES.badImage;
  const choices = uploads.filter((u) => withinLimits(u, limits));

  const upload = async (file: File) => {
    // 種類が分からないファイル（type が空）は送り、サーバーが中身で判定する
    const knownBad = file.type !== '' && !['image/jpeg', 'image/png'].includes(file.type);
    if (file.size > limits.bytes || knownBad) {
      setError(message);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const image = await onUpload(file, purpose);
      if (latest.current === null) away.current?.(image.file);
      else latest.current(image.file);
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
        <select
          id={id}
          className={styles.select}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
        >
          {value === null && <option value="">選んでください</option>}
          {choices.map((u) => (
            <option key={u.file} value={u.file}>
              {u.file}（{u.width}×{u.height}）
            </option>
          ))}
        </select>
        <input
          ref={fileRef}
          className={styles.file}
          type="file"
          accept="image/jpeg,image/png"
          aria-label={`${label}をアップロード`}
          onChange={(e) => {
            const file = e.target.files?.[0];
            // 同じファイルを選び直しても change が起きるよう、選択を空に戻す
            e.target.value = '';
            if (file !== undefined) void upload(file);
          }}
        />
        <Button variant="secondary" disabled={uploading} onClick={() => fileRef.current?.click()}>
          {uploading ? 'アップロード中…' : '新しくアップロード'}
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
