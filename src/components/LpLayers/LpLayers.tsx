import { useState } from 'react';
import type { ArConfig } from '../../lib/ar/config';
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
import { Button } from '../Button/Button';
import { SelectField } from '../EditFields/EditFields';
import { ImagePicker } from '../ImagePicker/ImagePicker';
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
};

const NEW_TYPES: NewBlockType[] = [
  'heading',
  'text',
  'list',
  'image',
  'logo',
  'howTo',
  'spacer',
  'note',
  'divider',
  'share',
  'faq',
];

/** 一覧に出す部品の名前（文言があれば先頭を添える） */
export function blockSummary(block: LpBlock): string {
  const name = BLOCK_NAMES[block.type];
  if ('text' in block) return `${name}: ${block.text}`;
  if (block.type === 'list') return `${name}: ${block.items[0] ?? ''}`;
  if (block.type === 'faq') {
    // 設定の検証と「消す」の制限で、質問は必ず 1 組以上ある
    return `${name}: ${(block.questions[0] as { question: string }).question}`;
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
  // ドラッグ中の部品の番号と、落とす先（その番号の部品の前。部品の数なら末尾）
  const [dragging, setDragging] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const blocks = config.lp.blocks;

  const add = (made: LpBlock) => {
    const next = addBlock(config, made);
    onChange(next);
    onSelect(next.lp.blocks.indexOf(made));
  };
  // 画像・ロゴは LP に使える画像が無いと作れない（その場でアップロードして足す）
  const addable = newBlock(newType, uploads);

  const move = (from: number, to: number) => {
    onChange(moveBlock(config, from, to));
    onSelect(to);
  };
  const drop = () => {
    if (dragging !== null && dropAt !== null) {
      const to = dropAt > dragging ? dropAt - 1 : dropAt;
      if (to !== dragging) move(dragging, to);
    }
    setDragging(null);
    setDropAt(null);
  };

  // 落とす先の線: その部品の前なら上、最後の部品のさらに後ろなら最後の部品の下
  const dropMark = (i: number) => {
    if (dropAt === i) return 'before';
    if (dropAt === blocks.length && i === blocks.length - 1) return 'after';
    return undefined;
  };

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
      <button
        type="button"
        className={styles.item}
        aria-pressed={selected === null}
        onClick={() => onSelect(null)}
      >
        ページ全体
      </button>
      <div className={styles.heading}>
        <h3 className={styles.title}>部品</h3>
        <button
          type="button"
          className={styles.icon}
          aria-label="選んだ部品を複製"
          title="選んだ部品を複製"
          disabled={selected === null || !canDuplicateBlock(config, selected)}
          onClick={() => duplicate(selected as number)}
        >
          ⧉
        </button>
      </div>
      <ol className={styles.blocks}>
        {blocks.map((block, i) => (
          <li
            // 部品は並べ替えるが ID を持たない。選択は番号で持つので、番号を key にする
            // biome-ignore lint/suspicious/noArrayIndexKey: 部品に ID が無いため
            key={i}
            className={styles.block}
            data-drop={dropMark(i)}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move';
              // Firefox はデータを入れないとドラッグを始めない
              e.dataTransfer.setData('text/plain', String(i));
              setDragging(i);
            }}
            onDragOver={(e) => {
              if (dragging === null) return;
              e.preventDefault();
              const box = e.currentTarget.getBoundingClientRect();
              setDropAt(e.clientY < box.top + box.height / 2 ? i : i + 1);
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop();
            }}
            onDragEnd={() => {
              setDragging(null);
              setDropAt(null);
            }}
          >
            <span className={styles.grip} aria-hidden="true">
              ⋮⋮
            </span>
            <button
              type="button"
              className={styles.item}
              aria-pressed={selected === i}
              onClick={() => onSelect(i)}
            >
              {blockSummary(block)}
            </button>
            <button
              type="button"
              className={styles.icon}
              aria-label={`${i + 1} 番目を上へ`}
              disabled={i === 0}
              onClick={() => move(i, i - 1)}
            >
              ↑
            </button>
            <button
              type="button"
              className={styles.icon}
              aria-label={`${i + 1} 番目を下へ`}
              disabled={i === blocks.length - 1}
              onClick={() => move(i, i + 1)}
            >
              ↓
            </button>
            <button
              type="button"
              className={styles.icon}
              aria-label={`${i + 1} 番目を削除`}
              disabled={block.type === 'button' || blocks.length <= 1}
              onClick={() => remove(i)}
            >
              ×
            </button>
          </li>
        ))}
      </ol>
      {errorsFor(errors, 'lp.blocks', true).map((e) => (
        <p key={e} className={styles.error}>
          {e}
        </p>
      ))}
      <div className={styles.add}>
        <SelectField
          label="足す部品"
          value={newType}
          options={NEW_TYPES.map((t) => ({ value: t, label: BLOCK_NAMES[t] }))}
          onChange={setNewType}
        />
        {addable === null && blocks.length < MAX_BLOCKS ? (
          <ImagePicker
            label="足す画像"
            purpose="lp"
            uploads={uploads}
            value={null}
            onUpload={onUpload}
            onChange={(file) =>
              add(
                newType === 'image'
                  ? { type: 'image', file, width: 'medium', rounded: false, alt: '' }
                  : { type: 'logo', file, alt: '' },
              )
            }
          />
        ) : (
          <Button
            variant="secondary"
            // 12 個のときは、画像の部品でも足せない（アップロードの欄も出さない）
            disabled={addable === null || blocks.length >= MAX_BLOCKS}
            onClick={() => add(addable as LpBlock)}
          >
            部品を足す
          </Button>
        )}
      </div>
    </nav>
  );
}
