import type { Info } from '../../lib/ar360/config';
import type { ImagePurpose, UploadedImage } from '../../lib/projects/types';
import { Button } from '../Button/Button';
import { CheckField, TextField } from '../EditFields/EditFields';
import { ImagePicker } from '../ImagePicker/ImagePicker';
import styles from './InfoFields.module.scss';

type Props = {
  /** 付いていなければ null */
  info: Info | null;
  /** 付いている間、欄の下に出す文 */
  note: string;
  uploads: UploadedImage[];
  /** 欄（heading・text）の誤りを引く */
  errorsAt: (key: string) => string[];
  /** 外したら undefined を渡す */
  onChange: (info: Info | undefined) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
};

/** 押すと出る説明の欄（画像トラッキングは part-tap-info.md の R9、360 度は ar360-tap-info.md の R8、写真は info-photo.md の R6） */
export function InfoFields({ info, note, uploads, errorsAt, onChange, onUpload }: Props) {
  return (
    <>
      <CheckField
        label="押すと説明を出す"
        checked={info !== null}
        onChange={(on) => onChange(on ? { heading: '見出し', text: '' } : undefined)}
      />
      {info !== null && (
        <>
          <TextField
            label="説明の見出し（30 文字まで）"
            value={info.heading}
            errors={errorsAt('heading')}
            onChange={(heading) => onChange({ ...info, heading })}
          />
          <TextField
            label="説明の文（200 文字まで）"
            value={info.text}
            multiline
            errors={errorsAt('text')}
            onChange={(text) => onChange({ ...info, text })}
          />
          <ImagePicker
            label="説明の写真（無くてもよい）"
            purpose="lp"
            uploads={uploads}
            value={info.photo ?? null}
            onChange={(photo) => onChange({ ...info, photo })}
            onUpload={onUpload}
          />
          {info.photo !== undefined && (
            <Button variant="soft" onClick={() => onChange({ ...info, photo: undefined })}>
              写真を外す
            </Button>
          )}
          <p className={styles.note}>{note}</p>
        </>
      )}
    </>
  );
}

/** 押しても開かない編集画面で、確かめ方を伝える文 */
export const INFO_NOTE =
  '物に「＋」の印が付き、押すと画面の下に説明が出ます。この画面では押しても開かないので、確定した後のプレビューで確かめてください';
