import { ArrowDown, ArrowUp, Copy, PanelsTopLeft, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ArConfig } from '../../lib/ar/config';
import { LP_PART_TYPES, lpPartSampleImage } from '../../lib/ar/lpPartSamples';
import type { LpBlock } from '../../lib/ar360/config';
import {
  addBlock,
  canDuplicateBlock,
  duplicateBlock,
  errorsFor,
  MAX_BLOCKS,
  moveBlock,
  type NewBlockType,
  newBlock,
  removeBlock,
} from '../../lib/ar360/editing';
import type { ImagePurpose, UploadedImage } from '../../lib/projects/types';
import { useDragOrder } from '../../lib/ui/useDragOrder';
import { Button } from '../Button/Button';
import { EditorRow } from '../EditorRow/EditorRow';
import { ImagePicker } from '../ImagePicker/ImagePicker';
import { KeepHeight } from '../KeepHeight/KeepHeight';
import { SamplePicker } from '../SamplePicker/SamplePicker';
import styles from './LpLayers.module.scss';

type Props = {
  config: ArConfig;
  uploads: UploadedImage[];
  /** 編集中の設定の誤り（draftErrors） */
  errors: string[];
  selected: number | null;
  onSelect: (index: number | null) => void;
  onChange: (config: ArConfig) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
};

export const BLOCK_NAMES: Record<LpBlock['type'], string> = {
  heading: '見出し',
  text: '文',
  list: '箇条書き',
  image: '画像',
  logo: 'ロゴ',
  button: '開始ボタン',
  howTo: '操作説明',
  spacer: '余白',
  note: '注意書き',
  divider: '区切り線',
  share: '共有ボタン',
  faq: 'よくある質問',
  overview: '開催概要',
  steps: '流れ',
  photos: '写真の並び',
  countdown: 'カウントダウン',
  callout: 'お知らせの枠',
  lineup: '紹介の一覧',
  stats: '数字',
  compare: '見比べる写真',
  voices: 'お客様の声',
  logos: 'ロゴの並び',
  schedule: '予定表',
};

const PARTS = LP_PART_TYPES.map((value) => ({
  value,
  label: BLOCK_NAMES[value],
  image: lpPartSampleImage(value),
}));

/** 一覧に出す部品の名前（文言があれば先頭を添える） */
export function blockSummary(block: LpBlock): string {
  const name = BLOCK_NAMES[block.type];
  if (block.type === 'callout') return `${name}: ${block.title}`;
  if ('text' in block) return `${name}: ${block.text}`;
  if (block.type === 'list') return `${name}: ${block.items[0] ?? ''}`;
  if (block.type === 'faq') {
    // 設定の検証と「消す」の制限で、質問は必ず 1 組以上ある
    return `${name}: ${(block.questions[0] as { question: string }).question}`;
  }
  // 行・手順・紹介・数字・声・予定も、質問と同じく必ず 1 つ以上ある
  if (block.type === 'overview') return `${name}: ${(block.rows[0] as { label: string }).label}`;
  if (block.type === 'steps') return `${name}: ${(block.steps[0] as { title: string }).title}`;
  if (block.type === 'lineup') return `${name}: ${(block.entries[0] as { name: string }).name}`;
  if (block.type === 'stats') return `${name}: ${(block.figures[0] as { value: string }).value}`;
  if (block.type === 'schedule') return `${name}: ${(block.plans[0] as { title: string }).title}`;
  if (block.type === 'voices') return `${name}: ${(block.voices[0] as { text: string }).text}`;
  if (block.type === 'countdown') return `${name}: ${block.label}`;
  if (block.type === 'photos') return `${name}: ${block.photos.length} 枚`;
  if (block.type === 'logos') {
    return `${name}: ${block.title.trim() === '' ? `${block.logos.length} 個` : block.title}`;
  }
  if (block.type === 'compare') {
    const labels = [block.beforeLabel, block.afterLabel].filter((label) => label.trim() !== '');
    return labels.length === 0 ? name : `${name}: ${labels.join('・')}`;
  }
  if ('file' in block) return `${name}: ${block.file}`;
  return name;
}

/** LP の編集画面の左の一覧（レイヤー）。部品の選択・並べ替え・追加・削除 */
export function LpLayers({
  config,
  uploads,
  errors,
  selected,
  onSelect,
  onChange,
  onUpload,
}: Props) {
  const [newType, setNewType] = useState<NewBlockType>('text');
  const blocks = config.lp.blocks;

  const add = (made: LpBlock) => {
    const next = addBlock(config, made);
    onChange(next);
    onSelect(next.lp.blocks.indexOf(made));
  };
  // 画像・ロゴ・写真の並び・見比べる写真・ロゴの並びは LP に使える画像が無いと作れない（その場でアップロードして足す）
  const addable = newBlock(newType, uploads);

  const move = (from: number, to: number) => {
    onChange(moveBlock(config, from, to));
    onSelect(to);
  };
  const drag = useDragOrder(blocks.length, move);

  const duplicate = (index: number) => {
    onChange(duplicateBlock(config, index));
    onSelect(index + 1);
  };
  const remove = (index: number) => {
    onChange(removeBlock(config, index));
    onSelect(Math.min(index, blocks.length - 2));
  };

  return (
    <nav className={styles.layers} aria-label="部品の一覧">
      <ul className={styles.blocks}>
        <EditorRow
          name="ページ全体"
          icon={PanelsTopLeft}
          selected={selected === null}
          onSelect={() => onSelect(null)}
        />
      </ul>
      <h3 className={styles.title}>部品</h3>
      <ol className={styles.blocks} {...drag.list}>
        {blocks.map((block, i) => (
          <EditorRow
            // 部品は並べ替えるが ID を持たない。選択は番号で持つので、番号を key にする
            // biome-ignore lint/suspicious/noArrayIndexKey: 部品に ID が無いため
            key={i}
            name={blockSummary(block)}
            selected={selected === i}
            onSelect={() => onSelect(i)}
            drag={drag.row(i)}
            actions={[
              {
                id: 'up',
                icon: ArrowUp,
                label: `${i + 1} 番目を上へ`,
                disabled: i === 0,
                onClick: () => move(i, i - 1),
              },
              {
                id: 'down',
                icon: ArrowDown,
                label: `${i + 1} 番目を下へ`,
                disabled: i === blocks.length - 1,
                onClick: () => move(i, i + 1),
              },
              {
                id: 'duplicate',
                icon: Copy,
                label: '選んだ部品を複製',
                title: '選んだ部品を複製（Ctrl+D / ⌘D）',
                disabled: !canDuplicateBlock(config, i),
                onClick: () => duplicate(i),
              },
              {
                id: 'remove',
                icon: Trash2,
                label: `${i + 1} 番目を削除`,
                title: `${i + 1} 番目を削除（Delete）`,
                disabled: block.type === 'button' || blocks.length <= 1,
                onClick: () => remove(i),
              },
            ]}
          />
        ))}
      </ol>
      {errorsFor(errors, 'lp.blocks', true).map((e) => (
        <p key={e} className={styles.error}>
          {e}
        </p>
      ))}
      <div className={styles.add}>
        <SamplePicker
          label="足す部品"
          value={newType}
          options={PARTS}
          note="見本の文・写真・色は例です。足した後に直せます"
          onChange={(type) => setNewType(type)}
        />
        {/* 背の高いアップロードの欄が消えると列が縮み、下までスクロールしていると、上の見本がずれる */}
        <KeepHeight resetKey="">
          <div className={styles.action}>
            {addable === null && blocks.length < MAX_BLOCKS ? (
              <ImagePicker
                label="足す画像"
                purpose="lp"
                uploads={uploads}
                value={null}
                onUpload={onUpload}
                onChange={(file) =>
                  add(
                    // アップロードした画像だけで作る。上限に収まる画像なので、必ず作れる
                    newBlock(newType, [{ file, width: 1, height: 1, bytes: 1 }]) as LpBlock,
                  )
                }
              />
            ) : (
              <Button
                variant="soft"
                // 12 個のときは、画像の部品でも足せない（アップロードの欄も出さない）
                disabled={addable === null || blocks.length >= MAX_BLOCKS}
                onClick={() => add(addable as LpBlock)}
              >
                <Plus size={16} aria-hidden="true" />
                部品を足す
              </Button>
            )}
          </div>
        </KeepHeight>
      </div>
    </nav>
  );
}
