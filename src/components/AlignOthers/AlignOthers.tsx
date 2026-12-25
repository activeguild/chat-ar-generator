import {
  ALIGN_FIELDS,
  type AlignField,
  alignFields,
  alignObjects,
  isAligned,
} from '../../lib/ar360/alignObjects';
import type { Ar360Config } from '../../lib/ar360/config';
import { FoldGroup } from '../FoldGroup/FoldGroup';
import { KeepHeight } from '../KeepHeight/KeepHeight';
import styles from './AlignOthers.module.scss';

type Props = {
  config: Ar360Config;
  /** 手本にする、選んでいる物 */
  index: number;
  /** 選んでいる物のその項目に誤りがあるか（誤った値をほかの物に広げない） */
  hasError: (field: AlignField) => boolean;
  onChange: (config: Ar360Config) => void;
};

/** 選んだ物の設定を、項目ごとに、ほかのすべての物にもそろえる（docs/specs/editor-align-objects.md） */
export function AlignOthers({ config, index, hasError, onChange }: Props) {
  const others = config.objects.length - 1;
  if (others < 1) return null;
  const items = alignFields(config).map((field) => ({
    name: ALIGN_FIELDS[field],
    aligned: isAligned(config, index, field),
    invalid: hasError(field),
    onAlign: () => onChange(alignObjects(config, index, field)),
  }));
  return (
    <AlignButtons
      title="ほかの物にもそろえる"
      resetKey={`objects.${index}`}
      groups={[{ items }]}
      note={`押した項目が、ほかの ${others} 個にも入ります。場所・ラベル・はずれは変わりません`}
    />
  );
}

type AlignItem = {
  name: string;
  /** 入れる先がすべて、もう同じか */
  aligned: boolean;
  /** 手本のその項目に誤りがあるか（誤った値をほかに広げない） */
  invalid: boolean;
  onAlign: () => void;
};

type AlignButtonsProps = {
  title: string;
  /** 手本にしている物（KeepHeight の resetKey） */
  resetKey: string;
  /** ボタンの段。label は、どこに入るかを段ごとに見せるときの見出し */
  groups: { label?: string; items: AlignItem[] }[];
  note: string;
};

/** 選んだ物の設定を、項目ごとのボタンでほかにもそろえる欄（docs/specs/editor-align-objects.md・editor-align-parts.md） */
export function AlignButtons({ title, resetKey, groups, note }: AlignButtonsProps) {
  return (
    <FoldGroup title={title}>
      {/* そろっている印（✓）が付いたり消えたりすると、折り返しの行数が変わる。列が縮むと、上の見本を続けて押したときにずれる */}
      <KeepHeight resetKey={resetKey}>
        <div className={styles.groups}>
          {groups.map(({ label, items }) => (
            <div key={label ?? ''} className={styles.group}>
              {label !== undefined && <p className={styles.label}>{label}</p>}
              <div className={styles.list}>
                {items.map(({ name, aligned, invalid, onAlign }) => (
                  <button
                    key={name}
                    type="button"
                    className={styles.field}
                    aria-label={`${name}をそろえる`}
                    aria-pressed={aligned}
                    disabled={invalid}
                    onClick={onAlign}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </KeepHeight>
      <p className={styles.note}>{note}</p>
    </FoldGroup>
  );
}
