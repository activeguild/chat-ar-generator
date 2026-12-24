import {
  ALIGN_FIELDS,
  type AlignField,
  alignObjects,
  isAligned,
} from '../../lib/ar360/alignObjects';
import type { Ar360Config } from '../../lib/ar360/config';
import { FieldGroup } from '../EditFields/EditFields';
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
  return (
    <FieldGroup title="ほかの物にもそろえる">
      <div className={styles.list}>
        {(Object.keys(ALIGN_FIELDS) as AlignField[]).map((field) => (
          <button
            key={field}
            type="button"
            className={styles.field}
            aria-label={`${ALIGN_FIELDS[field]}をそろえる`}
            aria-pressed={isAligned(config, index, field)}
            disabled={hasError(field)}
            onClick={() => onChange(alignObjects(config, index, field))}
          >
            {ALIGN_FIELDS[field]}
          </button>
        ))}
      </div>
      <p className={styles.note}>
        押した項目が、ほかの {others} 個にも入ります。場所・ラベル・はずれは変わりません
      </p>
    </FieldGroup>
  );
}
