import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { type ComponentProps, type ReactNode, useId, useState } from 'react';
import { HEX_COLOR } from '../../lib/ar360/config';
import { Button } from '../Button/Button';
import { IconButton } from '../IconButton/IconButton';
import styles from './EditFields.module.scss';

type FieldProps = { label: string; errors?: string[] };

function Errors({ id, errors }: { id: string; errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <p id={id} className={styles.error}>
      {errors.join(' / ')}
    </p>
  );
}

function Field({
  label,
  errors = [],
  children,
}: FieldProps & { children: (id: string, describedBy: string | undefined) => ReactNode }) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      {children(id, errors.length > 0 ? errorId : undefined)}
      <Errors id={errorId} errors={errors} />
    </div>
  );
}

export function TextField({
  value,
  onChange,
  multiline = false,
  ...field
}: FieldProps & { value: string; onChange: (value: string) => void; multiline?: boolean }) {
  return (
    <Field {...field}>
      {(id, describedBy) =>
        multiline ? (
          <textarea
            id={id}
            className={styles.input}
            rows={4}
            value={value}
            aria-invalid={describedBy !== undefined}
            aria-describedby={describedBy}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <input
            id={id}
            className={styles.input}
            value={value}
            aria-invalid={describedBy !== undefined}
            aria-describedby={describedBy}
            onChange={(e) => onChange(e.target.value)}
          />
        )
      }
    </Field>
  );
}

/** 日付と時刻の入力。値は 2026-12-31T18:00 の形で、消したとき・途中のときは空の文字を渡す */
export function DateTimeField({
  value,
  onChange,
  ...field
}: FieldProps & { value: string; onChange: (value: string) => void }) {
  return (
    <Field {...field}>
      {(id, describedBy) => (
        <input
          id={id}
          className={styles.input}
          type="datetime-local"
          // 書かないと、年が 6 桁まで入る
          max="9999-12-31T23:59"
          value={value}
          aria-invalid={describedBy !== undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

/** 数値の入力。空にしたときは NaN を渡す（設定の検証が「数にしてください」と返す） */
export function NumberField({
  value,
  onChange,
  min,
  max,
  step,
  ...field
}: FieldProps & {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
}) {
  // 空や「-」だけの途中（値は ''）を親が捨てても、欄を元の値へ戻さない。数として読めるものは親の値（範囲で止めたもの）を出す。
  // 空にしたときの親の値を覚え、親の値が変わったら（元に戻すなど）その値を出す
  const [emptyAt, setEmptyAt] = useState<number | null>(null);
  if (emptyAt !== null && !Object.is(emptyAt, value)) setEmptyAt(null);
  return (
    <Field {...field}>
      {(id, describedBy) => (
        <input
          id={id}
          className={styles.input}
          type="number"
          min={min}
          max={max}
          step={step}
          value={emptyAt !== null || Number.isNaN(value) ? '' : value}
          // 空にしたが親が捨てた（設定は元の数のまま）。編集画面の Ctrl+Z が、欄の数だけを戻すのに使う
          data-discarded={emptyAt === null ? undefined : ''}
          aria-invalid={describedBy !== undefined}
          aria-describedby={describedBy}
          onChange={(e) => {
            setEmptyAt(e.target.value === '' ? value : null);
            onChange(e.target.value === '' ? Number.NaN : Number(e.target.value));
          }}
          onBlur={() => setEmptyAt(null)}
        />
      )}
    </Field>
  );
}

/** 色。見本から選ぶか、#RRGGBB を書く */
export function ColorField({
  value,
  onChange,
  action,
  ...field
}: FieldProps & {
  value: string;
  onChange: (value: string) => void;
  /** 入力欄の右に並べるボタン（その色を消すなど） */
  action?: ReactNode;
}) {
  const valid = HEX_COLOR.test(value);
  return (
    <Field {...field}>
      {(id, describedBy) => (
        <div className={styles.color}>
          <input
            className={styles.swatch}
            type="color"
            aria-label={`${field.label}の見本`}
            value={valid ? value.toLowerCase() : ''}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
          />
          <input
            id={id}
            className={styles.input}
            value={value}
            aria-invalid={describedBy !== undefined}
            aria-describedby={describedBy}
            onChange={(e) => onChange(e.target.value)}
          />
          {action}
        </div>
      )}
    </Field>
  );
}

/** 1〜max 色の色の欄。それぞれの右の「消す」と、下の「足す」で数を変える */
export function ColorListFields({
  name,
  colors,
  max,
  fallback,
  errorsAt,
  onChange,
}: {
  /** 欄の名前（「花火の色」なら「花火の色 1」「花火の色を足す」） */
  name: string;
  colors: string[];
  max: number;
  /** 足すときに写せる正しい色が無ければ使う色 */
  fallback: string;
  errorsAt: (index: number) => string[];
  onChange: (colors: string[]) => void;
}) {
  return (
    <>
      {colors.map((color, i) => (
        <ColorField
          // biome-ignore lint/suspicious/noArrayIndexKey: 同じ色を 2 つ置けるので、並び順のほかに区別するものが無い
          key={i}
          label={`${name} ${i + 1}`}
          value={color}
          errors={errorsAt(i)}
          onChange={(value) => onChange(colors.map((c, j) => (j === i ? value : c)))}
          action={
            <IconButton
              variant="ghost"
              icon={Trash2}
              label={`${name} ${i + 1} を消す`}
              disabled={colors.length <= 1}
              onClick={() => onChange(colors.filter((_, j) => j !== i))}
            />
          }
        />
      ))}
      <Button
        variant="soft"
        disabled={colors.length >= max}
        // 打っている途中の色を写すと直す欄が増えるので、最後の正しい色を写す
        onClick={() => onChange([...colors, colors.findLast((c) => HEX_COLOR.test(c)) ?? fallback])}
      >
        <Plus size={16} aria-hidden="true" />
        {name}を足す
      </Button>
    </>
  );
}

/** 選択欄。端末ごとの矢印の代わりに、下向きの印を重ねる */
export function Select(props: ComponentProps<'select'>) {
  return (
    <div className={styles.selectBox}>
      <select className={styles.select} {...props} />
      <ChevronDown className={styles.selectMark} size={18} aria-hidden="true" />
    </div>
  );
}

export function SelectField<T extends string>({
  value,
  onChange,
  options,
  ...field
}: FieldProps & {
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
}) {
  return (
    <Field {...field}>
      {(id, describedBy) => (
        <Select
          id={id}
          value={value}
          aria-invalid={describedBy !== undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value as T)}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

export function CheckField({
  label,
  checked,
  errors = [],
  onChange,
}: FieldProps & { checked: boolean; onChange: (checked: boolean) => void }) {
  const errorId = useId();
  const invalid = errors.length > 0;
  return (
    <>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={checked}
          aria-invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
          onChange={(e) => onChange(e.target.checked)}
        />
        {label}
      </label>
      <Errors id={errorId} errors={errors} />
    </>
  );
}

/** パネルの見出しつきのまとまり */
export function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>{title}</legend>
      {children}
    </fieldset>
  );
}
