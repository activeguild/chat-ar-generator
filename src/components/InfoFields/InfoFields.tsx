import type { Info } from '../../lib/ar360/config';
import { CheckField, TextField } from '../EditFields/EditFields';
import styles from './InfoFields.module.scss';

type Props = {
  /** 付いていなければ null */
  info: Info | null;
  /** 付いている間、欄の下に出す文 */
  note: string;
  /** 欄（heading・text）の誤りを引く */
  errorsAt: (key: string) => string[];
  /** 外したら undefined を渡す */
  onChange: (info: Info | undefined) => void;
};

/** 押すと出る説明の欄（画像トラッキングは part-tap-info.md の R9、360 度は ar360-tap-info.md の R8） */
export function InfoFields({ info, note, errorsAt, onChange }: Props) {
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
          <p className={styles.note}>{note}</p>
        </>
      )}
    </>
  );
}

/** 押しても開かない編集画面で、確かめ方を伝える文 */
export const INFO_NOTE =
  '物に「＋」の印が付き、押すと画面の下に説明が出ます。この画面では押しても開かないので、確定した後のプレビューで確かめてください';
