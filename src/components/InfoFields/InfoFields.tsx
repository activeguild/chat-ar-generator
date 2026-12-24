import { type Info, MAX_LOT_OTHERS, type ObjectInfo } from '../../lib/ar360/config';
import { Button } from '../Button/Button';
import { CheckField, TextField } from '../EditFields/EditFields';
import styles from './InfoFields.module.scss';

type Props = {
  /** 付いていなければ null */
  info: ObjectInfo | null;
  /** 付いている間、欄の下に出す文 */
  note: string;
  /** くじ（ar360-tap-lot.md）にできるか。360 度だけ */
  lot?: boolean;
  /** 欄（heading・text・others.0.heading など）の誤りを引く */
  errorsAt: (key: string) => string[];
  /** 外したら undefined を渡す */
  onChange: (info: ObjectInfo | undefined) => void;
};

/** 見出しと文の 2 つの欄。name は「説明」「結果 2」など、at は誤りの場所の頭 */
function ResultFields({
  name,
  at,
  value,
  errorsAt,
  onChange,
}: {
  name: string;
  at: string;
  value: Info;
  errorsAt: Props['errorsAt'];
  onChange: (patch: Partial<Info>) => void;
}) {
  return (
    <>
      <TextField
        label={`${name}の見出し（30 文字まで）`}
        value={value.heading}
        errors={errorsAt(`${at}heading`)}
        onChange={(heading) => onChange({ heading })}
      />
      <TextField
        label={`${name}の文（200 文字まで）`}
        value={value.text}
        multiline
        errors={errorsAt(`${at}text`)}
        onChange={(text) => onChange({ text })}
      />
    </>
  );
}

/** くじの、2 つ目からの結果 */
function OtherResults({
  others,
  errorsAt,
  onChange,
}: {
  others: Info[];
  errorsAt: Props['errorsAt'];
  onChange: (others: Info[]) => void;
}) {
  return (
    <>
      {others.map((result, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 結果に ID が無いため
        <div key={i} className={styles.result}>
          <ResultFields
            name={`結果 ${i + 2} `}
            at={`others.${i}.`}
            value={result}
            errorsAt={errorsAt}
            onChange={(patch) =>
              onChange(others.map((other, k) => (k === i ? { ...other, ...patch } : other)))
            }
          />
          <Button
            variant="secondary"
            aria-label={`結果 ${i + 2} を消す`}
            disabled={others.length === 1}
            onClick={() => onChange(others.filter((_, k) => k !== i))}
          >
            消す
          </Button>
        </div>
      ))}
      <Button
        variant="secondary"
        disabled={others.length >= MAX_LOT_OTHERS}
        onClick={() => onChange([...others, newResult(others.length + 2)])}
      >
        結果を足す
      </Button>
    </>
  );
}

const newResult = (number: number): Info => ({ heading: `結果 ${number}`, text: '' });

/** 押すと出る説明の欄（画像トラッキングは part-tap-info.md の R9、360 度は ar360-tap-info.md の R8・ar360-tap-lot.md の R5） */
export function InfoFields({ info, note, lot = false, errorsAt, onChange }: Props) {
  const others = info?.others ?? null;
  return (
    <>
      <CheckField
        label="押すと説明を出す"
        checked={info !== null}
        onChange={(on) => onChange(on ? { heading: '見出し', text: '' } : undefined)}
      />
      {info !== null && (
        <>
          {lot && (
            <CheckField
              label="くじにする（押すたびに、結果のどれか 1 つが出る）"
              checked={others !== null}
              onChange={(on) => {
                const { others: _, ...single } = info;
                onChange(on ? { ...single, others: [newResult(2)] } : single);
              }}
            />
          )}
          <ResultFields
            name={others === null ? '説明' : '結果 1 '}
            at=""
            value={info}
            errorsAt={errorsAt}
            onChange={(patch) => onChange({ ...info, ...patch })}
          />
          {others !== null && (
            <OtherResults
              others={others}
              errorsAt={errorsAt}
              onChange={(next) => onChange({ ...info, others: next })}
            />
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
