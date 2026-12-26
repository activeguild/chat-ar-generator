import { Upload } from 'lucide-react';
import { type Dispatch, type SetStateAction, useEffect, useId, useRef, useState } from 'react';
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
  /** separate なら、すぐ前の変更とまとめず、「元に戻す」の 1 回分にする */
  onChange: (file: string, separate?: boolean) => void;
  /** 新しい画像を送って保存する。失敗したら投げる（文言をそのまま出す） */
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
  /** 背景を透明にした画像を作って保存する。渡さない欄にはボタンを出さない */
  onCutOut?: CutOut;
  /** 並べ替えられる欄では、欄が別の画像に使い回されても元の画像に戻せるように、並び全体で持つ */
  cutsState?: CutsState;
};

/** 透明にした画像の名前から引く、元の画像 */
type Cuts = Map<string, { source: string; all: boolean }>;
export type CutsState = [Cuts, Dispatch<SetStateAction<Cuts>>];

export const useCuts = (): CutsState => useState<Cuts>(new Map());

/** all なら、絵に囲まれた所も透明にする。できなければ投げる（文言をそのまま出す） */
export type CutOut = (file: string, all: boolean) => Promise<UploadedImage>;

/** アップロード済みの画像から選ぶか、その場で新しくアップロードする */
export function ImagePicker({
  label,
  purpose,
  uploads,
  value,
  onChange,
  onUpload,
  onCutOut,
  cutsState,
}: Props) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  /** 誤りの文と、そのとき選んでいた画像。「元に戻す」などで別の画像に替わったら出さない */
  const [failed, setFailed] = useState<{ value: string | null; text: string } | null>(null);
  const error = failed?.value === value ? failed.text : null;
  const alert = useRef<HTMLParagraphElement>(null);
  // 欄が列の下の端にあると、下に足した理由が見えず、送れなかったことに気づけない。
  // 前の理由がまた出たとき（元に戻すなど）は、押している物がずれるので動かさない
  useEffect(() => {
    if (failed !== null) alert.current?.scrollIntoView({ block: 'nearest' });
  }, [failed]);
  const setError = (text: string) => setFailed({ value, text });
  const own = useCuts();
  const [cuts, setCuts] = cutsState ?? own;
  const cut = value === null ? undefined : cuts.get(value);
  const limits = purpose === 'lp' ? LP_IMAGE_LIMITS : UPLOAD_LIMITS;
  const message = purpose === 'lp' ? IMAGE_MESSAGES.lpImage : IMAGE_MESSAGES.badImage;
  const choices = uploads.filter((u) => withinLimits(u, limits));

  const save = async (make: () => Promise<UploadedImage>, separate?: boolean) => {
    setFailed(null);
    try {
      const image = await make();
      onChange(image.file, separate);
      return image;
    } catch (cause) {
      console.error(cause);
      setError(cause instanceof Error ? cause.message : message);
      return null;
    }
  };

  const upload = async (file: File) => {
    const refused = clientUploadError(file, purpose);
    if (refused !== null) {
      setError(refused);
      return;
    }
    setUploading(true);
    await save(() => onUpload(file, purpose));
    setUploading(false);
  };

  const cutOut = async (make: CutOut, source: string, all: boolean) => {
    const image = await save(() => make(source, all), true);
    if (image !== null) setCuts((before) => new Map(before).set(image.file, { source, all }));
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
            onChange={(e) => {
              setFailed(null);
              onChange(e.target.value);
            }}
          >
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
      {onCutOut !== undefined && value !== null && (
        <div className={styles.row}>
          {cut !== undefined ? (
            <>
              <Button variant="soft" onClick={() => onChange(cut.source, true)}>
                元の画像に戻す
              </Button>
              {!cut.all && (
                <Button variant="soft" onClick={() => void cutOut(onCutOut, cut.source, true)}>
                  囲まれた所も透明にする
                </Button>
              )}
            </>
          ) : (
            <Button variant="soft" onClick={() => void cutOut(onCutOut, value, false)}>
              背景を透明にする
            </Button>
          )}
        </div>
      )}
      <p className={styles.note}>{IMAGE_FIT_NOTE}</p>
      {error !== null && (
        <p ref={alert} className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
