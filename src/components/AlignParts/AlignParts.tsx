import {
  alignPartFields,
  alignPartKeys,
  alignPartName,
  alignParts,
  isPartAligned,
  type PartAlignField,
} from '../../lib/imageTracking/alignParts';
import type { ImageTrackingConfig, ImageTrackingPart } from '../../lib/imageTracking/config';
import { PART_NAMES } from '../../lib/imageTracking/editing';
import { AlignButtons } from '../AlignOthers/AlignOthers';

type Props = {
  config: ImageTrackingConfig;
  /** 手本にする、選んでいる部品 */
  index: number;
  /** 選んでいる部品の、設定のその場所に誤りがあるか（誤った値をほかの部品に広げない） */
  hasError: (key: string) => boolean;
  onChange: (config: ImageTrackingConfig) => void;
};

/** 選んだ部品の設定を、項目ごとに、ほかの部品にもそろえる（docs/specs/editor-align-parts.md） */
export function AlignParts({ config, index, hasError, onChange }: Props) {
  const { same, any } = alignPartFields(config, index);
  const { type } = config.parts[index] as ImageTrackingPart;
  const others = config.parts.filter((part, i) => i !== index && part.type === type).length;
  const items = (fields: PartAlignField[]) =>
    fields.map((field) => ({
      name: alignPartName(field),
      aligned: isPartAligned(config, index, field),
      invalid: alignPartKeys(field).some(hasError),
      onAlign: () => onChange(alignParts(config, index, field)),
    }));
  const groups = [
    { label: `同じ種類（${PART_NAMES[type]}）のほかの ${others} 個に`, items: items(same) },
    { label: '種類を問わず、ほかの部品に', items: items(any) },
  ].filter((group) => group.items.length > 0);
  if (groups.length === 0) return null;
  return (
    <AlignButtons
      title="ほかの部品にもそろえる"
      resetKey={`parts.${index}`}
      groups={groups}
      note="場所（X・Y）・文字・画像・リンクは変わりません。その設定の無い部品はそのままです"
    />
  );
}
