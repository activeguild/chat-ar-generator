import { useState } from 'react';
import type { Ar360Config, LpBlock } from '../../lib/ar360/config';
import {
  addBlock,
  errorsFor,
  MAX_BLOCKS,
  moveBlock,
  type NewBlockType,
  newBlock,
  removeBlock,
  switchLpBackground,
} from '../../lib/ar360/editing';
import type { UploadedImage } from '../../lib/projects/types';
import { Button } from '../Button/Button';
import {
  CheckField,
  ColorField,
  FieldGroup,
  NumberField,
  SelectField,
  TextField,
} from '../EditFields/EditFields';
import { ImagePicker, type ImagePurpose } from '../ImagePicker/ImagePicker';
import styles from './LpEditPanel.module.scss';

type Props = {
  config: Ar360Config;
  uploads: UploadedImage[];
  /** 編集中の設定の誤り（draftErrors） */
  errors: string[];
  selected: number | null;
  onSelect: (index: number) => void;
  onChange: (config: Ar360Config) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
};

type Lp = Ar360Config['lp'];

export const BLOCK_NAMES: Record<LpBlock['type'], string> = {
  heading: '見出し',
  text: '文',
  list: '箇条書き',
  image: '画像',
  logo: 'ロゴ',
  button: '開始ボタン',
  howTo: '操作説明',
  spacer: '余白',
};

const NEW_TYPES: NewBlockType[] = ['heading', 'text', 'list', 'image', 'logo', 'howTo', 'spacer'];
const SIZES = [
  { value: 'small', label: '小' },
  { value: 'medium', label: '中' },
  { value: 'large', label: '大' },
] as const;
const BACKGROUNDS = [
  { value: 'solid', label: '単色' },
  { value: 'gradient', label: 'グラデーション' },
  { value: 'blurredPanorama', label: '360 度背景をぼかす' },
  { value: 'image', label: '画像' },
] as const;

/** 一覧に出す部品の名前（文言があれば先頭を添える） */
function blockSummary(block: LpBlock): string {
  const name = BLOCK_NAMES[block.type];
  if ('text' in block) return `${name}: ${block.text}`;
  if (block.type === 'list') return `${name}: ${block.items[0] ?? ''}`;
  if ('file' in block) return `${name}: ${block.file}`;
  return name;
}

export function LpEditPanel({
  config,
  uploads,
  errors,
  selected,
  onSelect,
  onChange,
  onUpload,
}: Props) {
  const [newType, setNewType] = useState<NewBlockType>('text');
  // 画像の背景に切り替えたいが、使える画像がまだ無い（アップロードを待つ）
  const [wantImageBackground, setWantImageBackground] = useState(false);
  const errorsAt = (path: string) => errorsFor(errors, path);
  const { lp } = config;
  const blocks = lp.blocks;
  const setLp = (patch: Partial<Lp>) => onChange({ ...config, lp: { ...lp, ...patch } });
  const setBlock = (index: number, block: LpBlock) =>
    setLp({ blocks: blocks.map((b, i) => (i === index ? block : b)) });
  const current = selected === null ? undefined : blocks[selected];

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

  const remove = (index: number) => {
    onChange(removeBlock(config, index));
    onSelect(Math.min(index, blocks.length - 2));
  };

  const background = lp.background;
  const setBackgroundType = (type: Lp['background']['type']) => {
    const next = switchLpBackground(config, type, uploads);
    setWantImageBackground(next === null);
    if (next !== null) onChange(next);
  };

  return (
    <div className={styles.panel}>
      <FieldGroup title="部品">
        <ol className={styles.blocks}>
          {blocks.map((block, i) => (
            // 部品は並べ替えるが ID を持たない。選択は番号で持つので、番号を key にする
            // biome-ignore lint/suspicious/noArrayIndexKey: 部品に ID が無いため
            <li key={i} className={styles.block}>
              <button
                type="button"
                className={styles.blockName}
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
      </FieldGroup>

      {current !== undefined && selected !== null && (
        <FieldGroup title={`${selected + 1} 番目: ${BLOCK_NAMES[current.type]}`}>
          <BlockFields
            block={current}
            errors={(key) => errorsAt(`lp.blocks.${selected}.${key}`)}
            uploads={uploads}
            onChange={(block) => setBlock(selected, block)}
            onUpload={onUpload}
          />
        </FieldGroup>
      )}

      <FieldGroup title="全体の見た目">
        <SelectField
          label="揃え"
          value={lp.align}
          options={[
            { value: 'left', label: '左揃え' },
            { value: 'center', label: '中央揃え' },
          ]}
          onChange={(align) => setLp({ align })}
        />
        <SelectField
          label="縦の位置"
          value={lp.verticalPosition}
          options={[
            { value: 'top', label: '上' },
            { value: 'center', label: '中央' },
            { value: 'bottom', label: '下' },
          ]}
          onChange={(verticalPosition) => setLp({ verticalPosition })}
        />
        <SelectField
          label="背景"
          value={wantImageBackground ? 'image' : background.type}
          options={BACKGROUNDS}
          onChange={setBackgroundType}
        />
        {background.type === 'solid' && (
          <ColorField
            label="背景の色"
            value={background.color}
            errors={errorsAt('lp.background.color')}
            onChange={(color) => setLp({ background: { ...background, color } })}
          />
        )}
        {background.type === 'gradient' && (
          <>
            <ColorField
              label="上の色"
              value={background.from}
              errors={errorsAt('lp.background.from')}
              onChange={(from) => setLp({ background: { ...background, from } })}
            />
            <ColorField
              label="下の色"
              value={background.to}
              errors={errorsAt('lp.background.to')}
              onChange={(to) => setLp({ background: { ...background, to } })}
            />
          </>
        )}
        {background.type === 'image' && (
          <>
            <ImagePicker
              label="背景の画像"
              purpose="lp"
              uploads={uploads}
              value={background.file}
              onUpload={onUpload}
              onChange={(file) => setLp({ background: { ...background, file } })}
            />
            <NumberField
              label="暗さ（0〜0.8）"
              value={background.dim}
              min={0}
              max={0.8}
              step={0.1}
              errors={errorsAt('lp.background.dim')}
              onChange={(dim) => setLp({ background: { ...background, dim } })}
            />
          </>
        )}
        {wantImageBackground && (
          <ImagePicker
            label="背景の画像"
            purpose="lp"
            uploads={uploads}
            value={null}
            onUpload={onUpload}
            onChange={(file) => {
              setWantImageBackground(false);
              setLp({ background: { type: 'image', file, dim: 0.3 } });
            }}
          />
        )}
        <ColorField
          label="文字の色"
          value={lp.textColor}
          errors={errorsAt('lp.textColor')}
          onChange={(textColor) => setLp({ textColor })}
        />
        <ColorField
          label="ボタンの色"
          value={lp.buttonColor}
          errors={errorsAt('lp.buttonColor')}
          onChange={(buttonColor) => setLp({ buttonColor })}
        />
        <ColorField
          label="ボタンの文字の色"
          value={lp.buttonTextColor}
          errors={errorsAt('lp.buttonTextColor')}
          onChange={(buttonTextColor) => setLp({ buttonTextColor })}
        />
        <SelectField
          label="書体"
          value={lp.font}
          options={[
            { value: 'gothic', label: 'ゴシック' },
            { value: 'mincho', label: '明朝' },
            { value: 'rounded', label: '丸ゴシック' },
          ]}
          onChange={(font) => setLp({ font })}
        />
        <SelectField
          label="ボタンの角"
          value={lp.buttonRadius}
          options={[
            { value: 'square', label: '角' },
            { value: 'rounded', label: '少し丸い' },
            { value: 'pill', label: '丸い' },
          ]}
          onChange={(buttonRadius) => setLp({ buttonRadius })}
        />
      </FieldGroup>
    </div>
  );
}

function BlockFields({
  block,
  errors,
  uploads,
  onChange,
  onUpload,
}: {
  block: LpBlock;
  errors: (key: string) => string[];
  uploads: UploadedImage[];
  onChange: (block: LpBlock) => void;
  onUpload: Props['onUpload'];
}) {
  switch (block.type) {
    case 'heading':
      return (
        <>
          <TextField
            label="文言（40 文字まで）"
            value={block.text}
            errors={errors('text')}
            onChange={(text) => onChange({ ...block, text })}
          />
          <SelectField
            label="大きさ"
            value={block.size}
            options={SIZES}
            onChange={(size) => onChange({ ...block, size })}
          />
        </>
      );
    case 'text':
      return (
        <TextField
          label="文言（300 文字まで）"
          multiline
          value={block.text}
          errors={errors('text')}
          onChange={(text) => onChange({ ...block, text })}
        />
      );
    case 'list':
      return (
        <TextField
          label="項目（1 行に 1 つ、6 つ・各 60 文字まで）"
          multiline
          value={block.items.join('\n')}
          errors={errors('items')}
          onChange={(text) => onChange({ ...block, items: text.split('\n') })}
        />
      );
    case 'button':
      return (
        <TextField
          label="文言（20 文字まで）"
          value={block.text}
          errors={errors('text')}
          onChange={(text) => onChange({ ...block, text })}
        />
      );
    case 'image':
      return (
        <>
          <ImagePicker
            label="画像"
            purpose="lp"
            uploads={uploads}
            value={block.file}
            onUpload={onUpload}
            onChange={(file) => onChange({ ...block, file })}
          />
          <SelectField
            label="幅"
            value={block.width}
            options={[
              { value: 'small', label: '小' },
              { value: 'medium', label: '中' },
              { value: 'full', label: 'いっぱい' },
            ]}
            onChange={(width) => onChange({ ...block, width })}
          />
          <CheckField
            label="角を丸める"
            checked={block.rounded}
            onChange={(rounded) => onChange({ ...block, rounded })}
          />
          <TextField
            label="代わりの文（60 文字まで）"
            value={block.alt}
            errors={errors('alt')}
            onChange={(alt) => onChange({ ...block, alt })}
          />
        </>
      );
    case 'logo':
      return (
        <>
          <ImagePicker
            label="画像"
            purpose="lp"
            uploads={uploads}
            value={block.file}
            onUpload={onUpload}
            onChange={(file) => onChange({ ...block, file })}
          />
          <TextField
            label="代わりの文（60 文字まで）"
            value={block.alt}
            errors={errors('alt')}
            onChange={(alt) => onChange({ ...block, alt })}
          />
        </>
      );
    case 'spacer':
      return (
        <SelectField
          label="大きさ"
          value={block.size}
          options={SIZES}
          onChange={(size) => onChange({ ...block, size })}
        />
      );
    case 'howTo':
      return <p className={styles.note}>操作説明の文は、機能の設定から作られます</p>;
  }
}
