import { useState } from 'react';
import { type Ar360Config, OBJECT_SHAPES } from '../../lib/ar360/config';
import {
  addObject,
  errorsFor,
  MAX_OBJECTS,
  removeObject,
  setLayoutType,
  switchBackground,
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
import styles from './SceneEditPanel.module.scss';

type Props = {
  config: Ar360Config;
  uploads: UploadedImage[];
  /** 編集中の設定の誤り（draftErrors） */
  errors: string[];
  /** 編集を始めたときの背景（種類を切り替えて戻したときに元の値へ戻す） */
  originalBackground: Ar360Config['background'] | null;
  selected: number | null;
  onSelect: (index: number) => void;
  onChange: (config: Ar360Config) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
};

type ObjectSpec = Ar360Config['objects'][number];
type Layout = Ar360Config['layout'];
type Background = Ar360Config['background'];
type Procedural = Extract<Background, { type: 'procedural' }>;

export const SHAPE_NAMES: Record<ObjectSpec['shape'], string> = {
  torusKnot: '結び目',
  icosahedron: '二十面体',
  octahedron: '八面体',
  torus: 'ドーナツ',
  dodecahedron: '十二面体',
  cone: '円すい',
  box: '立方体',
  sphere: '球',
  tetrahedron: '四面体',
};

const LAYOUTS = [
  { value: 'ring', label: 'ぐるり一周' },
  { value: 'arc', label: '前方に弧' },
  { value: 'front', label: '正面に並べる' },
  { value: 'scatter', label: 'ばらばら' },
  { value: 'manual', label: '個別に指定' },
] as const;

const POSITIONS = [
  { value: 'none', label: '出さない' },
  { value: 'top', label: '上' },
  { value: 'bottom', label: '下' },
] as const;

const UI_ITEMS = [
  { key: 'compass', label: '目盛り' },
  { key: 'viewToggle', label: '背景の切り替え' },
  { key: 'sound', label: '音のボタン' },
  { key: 'recenter', label: '正面をそろえる' },
  { key: 'counter', label: '見つけた数' },
] as const;

const FEATURES = [
  { key: 'findGame', label: '見つけるゲーム' },
  { key: 'spatialAudio', label: '立体音響' },
  { key: 'fireworks', label: '花火' },
  { key: 'walking', label: '歩いて近づく' },
] as const;

const objectName = (o: ObjectSpec, i: number) =>
  `${i + 1}. ${o.label === '' ? SHAPE_NAMES[o.shape] : o.label}`;

export function SceneEditPanel({
  config,
  uploads,
  errors,
  originalBackground,
  selected,
  onSelect,
  onChange,
  onUpload,
}: Props) {
  // 画像の背景に切り替えたいが、画像がまだ無い（アップロードを待つ）
  const [wantImageBackground, setWantImageBackground] = useState(false);
  const errorsAt = (path: string) => errorsFor(errors, path);
  const { objects, layout, background } = config;
  const current = selected === null ? undefined : objects[selected];
  const manual = layout.type === 'manual';

  const setObject = (index: number, patch: Partial<ObjectSpec>) =>
    onChange({
      ...config,
      objects: objects.map((o, i) => (i === index ? { ...o, ...patch } : o)),
    });
  const setLayout = (patch: Partial<Layout>) =>
    onChange({ ...config, layout: { ...layout, ...patch } as Layout });
  const setSky = (patch: Partial<Procedural>) =>
    onChange({ ...config, background: { ...(background as Procedural), ...patch } });

  const add = () => {
    onChange(addObject(config, selected));
    onSelect(objects.length);
  };
  const remove = (index: number) => {
    onChange(removeObject(config, index));
    onSelect(Math.min(index, objects.length - 2));
  };
  const setBackgroundType = (type: Background['type']) => {
    const next = switchBackground(config, type, uploads, originalBackground);
    setWantImageBackground(next === null);
    if (next !== null) onChange(next);
  };

  return (
    <div className={styles.panel}>
      <FieldGroup title="オブジェクト">
        <p className={styles.note}>プレビューで押して選び、ドラッグで方角と高さを動かせます</p>
        <ol className={styles.objects}>
          {objects.map((o, i) => (
            // オブジェクトに ID は無く、選択も番号で持つ
            // biome-ignore lint/suspicious/noArrayIndexKey: オブジェクトに ID が無いため
            <li key={i}>
              <button
                type="button"
                className={styles.objectName}
                aria-pressed={selected === i}
                onClick={() => onSelect(i)}
              >
                {objectName(o, i)}
              </button>
            </li>
          ))}
        </ol>
        <div className={styles.actions}>
          <Button variant="secondary" disabled={objects.length >= MAX_OBJECTS} onClick={add}>
            オブジェクトを足す
          </Button>
          <Button
            variant="secondary"
            disabled={current === undefined || objects.length <= 1}
            onClick={() => selected !== null && remove(selected)}
          >
            選んだものを削除
          </Button>
        </div>
      </FieldGroup>

      {current !== undefined && selected !== null && (
        <FieldGroup title={objectName(current, selected)}>
          <SelectField
            label="形"
            value={current.shape}
            options={OBJECT_SHAPES.map((s) => ({ value: s, label: SHAPE_NAMES[s] }))}
            onChange={(shape) => setObject(selected, { shape })}
          />
          <ColorField
            label="色"
            value={current.color}
            errors={errorsAt(`objects.${selected}.color`)}
            onChange={(color) => setObject(selected, { color })}
          />
          <TextField
            label="ラベル（12 文字まで）"
            value={current.label}
            errors={errorsAt(`objects.${selected}.label`)}
            onChange={(label) => setObject(selected, { label })}
          />
          <NumberField
            label="大きさ（0.2〜3）"
            value={current.scale ?? 1}
            min={0.2}
            max={3}
            step={0.1}
            errors={errorsAt(`objects.${selected}.scale`)}
            onChange={(scale) => setObject(selected, { scale })}
          />
          <NumberField
            label="高さ（-2〜5 m）"
            value={current.height ?? 0}
            min={-2}
            max={5}
            step={0.1}
            errors={errorsAt(`objects.${selected}.height`)}
            onChange={(height) => setObject(selected, { height })}
          />
          {manual ? (
            <>
              <NumberField
                label="方角（0〜359.9 度）"
                value={current.azimuth ?? 0}
                min={0}
                max={359.9}
                step={0.1}
                errors={errorsAt(`objects.${selected}.azimuth`)}
                onChange={(azimuth) => setObject(selected, { azimuth })}
              />
              <NumberField
                label="距離（1〜20 m）"
                value={current.distance ?? 5}
                min={1}
                max={20}
                step={0.1}
                errors={errorsAt(`objects.${selected}.distance`)}
                onChange={(distance) => setObject(selected, { distance })}
              />
            </>
          ) : (
            <p className={styles.note}>
              方角と距離は並べ方で決まります（動かすと「個別に指定」に切り替わります）
            </p>
          )}
        </FieldGroup>
      )}

      <FieldGroup title="並べ方">
        <SelectField
          label="並べ方"
          value={layout.type}
          options={LAYOUTS}
          onChange={(type) => onChange(setLayoutType(config, type))}
        />
        {layout.type !== 'manual' && (
          <NumberField
            label="距離（1〜20 m）"
            value={layout.distance}
            min={1}
            max={20}
            step={0.1}
            errors={errorsAt('layout.distance')}
            onChange={(distance) => setLayout({ distance })}
          />
        )}
        {layout.type === 'arc' && (
          <NumberField
            label="広がり（30〜330 度）"
            value={layout.width}
            min={30}
            max={330}
            step={1}
            errors={errorsAt('layout.width')}
            onChange={(width) => setLayout({ width })}
          />
        )}
        {layout.type === 'scatter' && (
          <NumberField
            label="ばらつきの種（0〜999999）"
            value={layout.seed}
            min={0}
            max={999999}
            step={1}
            errors={errorsAt('layout.seed')}
            onChange={(seed) => setLayout({ seed })}
          />
        )}
      </FieldGroup>

      <FieldGroup title="背景">
        <SelectField
          label="背景"
          value={wantImageBackground ? 'image' : background.type}
          options={[
            { value: 'procedural', label: '自動生成（空と山並み）' },
            { value: 'image', label: '360 度画像' },
          ]}
          onChange={setBackgroundType}
        />
        {(wantImageBackground || background.type === 'image') && (
          <ImagePicker
            label="360 度画像"
            purpose="background"
            uploads={uploads}
            value={background.type === 'image' ? background.file : null}
            onUpload={onUpload}
            onChange={(file) => {
              setWantImageBackground(false);
              onChange({ ...config, background: { type: 'image', file } });
            }}
          />
        )}
        {background.type === 'procedural' && !wantImageBackground && (
          <>
            <ColorField
              label="空の上"
              value={background.sky.top}
              errors={errorsAt('background.sky.top')}
              onChange={(top) => setSky({ sky: { ...background.sky, top } })}
            />
            <ColorField
              label="空の中ほど"
              value={background.sky.middle}
              errors={errorsAt('background.sky.middle')}
              onChange={(middle) => setSky({ sky: { ...background.sky, middle } })}
            />
            <ColorField
              label="地平線"
              value={background.sky.horizon}
              errors={errorsAt('background.sky.horizon')}
              onChange={(horizon) => setSky({ sky: { ...background.sky, horizon } })}
            />
            <NumberField
              label="星の数（0〜800）"
              value={background.stars}
              min={0}
              max={800}
              step={10}
              errors={errorsAt('background.stars')}
              onChange={(stars) => setSky({ stars })}
            />
            <SelectField
              label="太陽・月"
              value={background.celestial}
              options={[
                { value: 'sun', label: '太陽' },
                { value: 'moon', label: '月' },
                { value: 'none', label: '出さない' },
              ]}
              onChange={(celestial) => setSky({ celestial })}
            />
            <NumberField
              label="太陽・月の方角（0〜359 度）"
              value={background.celestialAzimuth}
              min={0}
              max={359}
              step={1}
              errors={errorsAt('background.celestialAzimuth')}
              onChange={(celestialAzimuth) => setSky({ celestialAzimuth })}
            />
            <ColorField
              label="遠くの山"
              value={background.mountains.far}
              errors={errorsAt('background.mountains.far')}
              onChange={(far) => setSky({ mountains: { ...background.mountains, far } })}
            />
            <ColorField
              label="近くの山"
              value={background.mountains.near}
              errors={errorsAt('background.mountains.near')}
              onChange={(near) => setSky({ mountains: { ...background.mountains, near } })}
            />
            <ColorField
              label="地面"
              value={background.ground}
              errors={errorsAt('background.ground')}
              onChange={(ground) => setSky({ ground })}
            />
            <ColorField
              label="地面の線"
              value={background.gridLine}
              errors={errorsAt('background.gridLine')}
              onChange={(gridLine) => setSky({ gridLine })}
            />
          </>
        )}
      </FieldGroup>

      <FieldGroup title="機能">
        {FEATURES.map((f) => (
          <CheckField
            key={f.key}
            label={f.label}
            checked={config.features[f.key]}
            onChange={(on) =>
              onChange({ ...config, features: { ...config.features, [f.key]: on } })
            }
          />
        ))}
      </FieldGroup>

      <FieldGroup title="体験中の UI">
        {UI_ITEMS.map((u) => (
          <SelectField
            key={u.key}
            label={u.label}
            value={config.ui[u.key]}
            options={POSITIONS}
            errors={errorsFor(errors, `ui.${u.key}`)}
            onChange={(position) =>
              onChange({ ...config, ui: { ...config.ui, [u.key]: position } })
            }
          />
        ))}
        <CheckField
          label="照準を出す"
          checked={config.ui.reticle}
          onChange={(reticle) => onChange({ ...config, ui: { ...config.ui, reticle } })}
        />
        {errorsFor(errors, 'ui', true).map((e) => (
          <p key={e} className={styles.error}>
            {e}
          </p>
        ))}
      </FieldGroup>
    </div>
  );
}
