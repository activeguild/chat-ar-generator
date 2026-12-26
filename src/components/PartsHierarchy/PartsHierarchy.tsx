import {
  CalendarDays,
  Copy,
  type LucideIcon,
  Palette,
  Plus,
  ScanLine,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ImageTrackingConfig } from '../../lib/imageTracking/config';
import { PART_TYPES } from '../../lib/imageTracking/config';
import {
  addPart,
  canAddPart,
  canDuplicatePart,
  duplicatePart,
  newPart,
  PART_NAMES,
  partName,
  removePart,
} from '../../lib/imageTracking/editing';
import type { UploadedImage, UploadedMedia } from '../../lib/projects/types';
import { EditorRow } from '../EditorRow/EditorRow';
import styles from './PartsHierarchy.module.scss';

/** 一覧で選べる、部品以外の設定のまとまり */
export type PartsSection = 'colors' | 'season' | 'features' | 'ui' | 'target';

/** 画像トラッキングの 3D の編集画面で選んでいるもの */
export type PartsSelection =
  { kind: 'part'; index: number } | { kind: 'section'; section: PartsSection };

export const PARTS_SECTION_NAMES: Record<PartsSection, string> = {
  colors: '配色',
  season: '季節・行事',
  features: '機能',
  ui: '体験中の UI',
  target: 'かざす画像',
};

const SECTION_ICONS: Record<PartsSection, LucideIcon> = {
  colors: Palette,
  season: CalendarDays,
  features: Sparkles,
  ui: Smartphone,
  target: ScanLine,
};

type Props = {
  config: ImageTrackingConfig;
  uploads: UploadedImage[];
  media: UploadedMedia[];
  selection: PartsSelection | null;
  onSelect: (selection: PartsSelection) => void;
  onChange: (config: ImageTrackingConfig) => void;
};

/** 画像トラッキングの 3D の編集画面の左の一覧。部品と、配色・季節・行事・機能・体験中の UI・かざす画像（R15・R16） */
export function PartsHierarchy({ config, uploads, media, selection, onSelect, onChange }: Props) {
  const { parts } = config;
  const selectedPart = selection?.kind === 'part' ? selection.index : null;
  const add = (type: (typeof PART_TYPES)[number]) => {
    // 押せるのは canAddPart が通ったときだけなので、部品は作れる
    onChange(
      addPart(config, newPart(type, uploads, media) as ImageTrackingConfig['parts'][number]),
    );
    onSelect({ kind: 'part', index: parts.length });
  };
  const duplicate = (index: number) => {
    onChange(duplicatePart(config, index));
    onSelect({ kind: 'part', index: parts.length });
  };
  const remove = (index: number) => {
    onChange(removePart(config, index));
    onSelect({ kind: 'part', index: Math.min(index, parts.length - 2) });
  };
  return (
    <nav className={styles.hierarchy} aria-label="一覧">
      <h3 className={styles.title}>部品</h3>
      <ul className={styles.list}>
        {parts.map((p, i) => (
          <EditorRow
            // 部品に ID は無く、選択も番号で持つ
            // biome-ignore lint/suspicious/noArrayIndexKey: 部品に ID が無いため
            key={i}
            name={partName(p, i)}
            selected={selectedPart === i}
            onSelect={() => onSelect({ kind: 'part', index: i })}
            actions={[
              {
                id: 'duplicate',
                icon: Copy,
                label: '選んだ部品を複製',
                title: '選んだ部品を複製（Ctrl+D / ⌘D）',
                disabled: !canDuplicatePart(config, i),
                onClick: () => duplicate(i),
              },
              {
                id: 'remove',
                icon: Trash2,
                label: '選んだ部品を削除',
                title: '選んだ部品を削除（Delete）',
                disabled: parts.length <= 1,
                onClick: () => remove(i),
              },
            ]}
          />
        ))}
      </ul>
      <h3 className={styles.title}>部品を足す</h3>
      <div className={styles.adds}>
        {PART_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            className={styles.add}
            aria-label={`${PART_NAMES[type]}を足す`}
            disabled={!canAddPart(config, type, { uploads, media })}
            onClick={() => add(type)}
          >
            <Plus size={16} aria-hidden="true" />
            {PART_NAMES[type]}
          </button>
        ))}
      </div>
      <h3 className={styles.title}>シーン</h3>
      <ul className={styles.list}>
        {(Object.keys(PARTS_SECTION_NAMES) as PartsSection[]).map((section) => (
          <EditorRow
            key={section}
            name={PARTS_SECTION_NAMES[section]}
            icon={SECTION_ICONS[section]}
            selected={selection?.kind === 'section' && selection.section === section}
            onSelect={() => onSelect({ kind: 'section', section })}
          />
        ))}
      </ul>
    </nav>
  );
}
