import { Fragment, useState } from 'react';
import {
  type Ar360Config,
  CLOUD_AMOUNTS,
  ENTRANCES,
  HEX_COLOR,
  OBJECT_MOTIONS,
  OBJECT_SHAPES,
  showsPhoto,
  TAP_BURSTS,
} from '../../lib/ar360/config';
import {
  DEFAULT_CITY,
  DEFAULT_CLOUD_COLOR,
  DEFAULT_SEA,
  errorsFor,
  objectPosition,
  placeObjectAt,
  setLayoutType,
  switchBackground,
  transformObject,
  type Vector3,
} from '../../lib/ar360/editing';
import { AMBIENT_DEFAULT_COLORS, ambientOf } from '../../lib/ar360/presets';
import type { ImagePurpose, UploadedImage } from '../../lib/projects/types';
import { Button } from '../Button/Button';
import {
  CheckField,
  ColorField,
  FieldGroup,
  NumberField,
  SelectField,
  TextField,
} from '../EditFields/EditFields';
import { ImagePicker } from '../ImagePicker/ImagePicker';
import { PalettePicker } from '../PalettePicker/PalettePicker';
import { objectName, type SceneSelection, SHAPE_NAMES } from '../SceneHierarchy/SceneHierarchy';
import { SkySetPicker } from '../SkySetPicker/SkySetPicker';
import styles from './SceneInspector.module.scss';

type Props = {
  config: Ar360Config;
  uploads: UploadedImage[];
  /** 編集中の設定の誤り（draftErrors） */
  errors: string[];
  /** 編集を始めたときの背景（種類を切り替えて戻したときに元の値へ戻す） */
  originalBackground: Ar360Config['background'] | null;
  selection: SceneSelection | null;
  onChange: (config: Ar360Config) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
};

type ObjectSpec = Ar360Config['objects'][number];
type Layout = Ar360Config['layout'];
type Background = Ar360Config['background'];
type Procedural = Extract<Background, { type: 'procedural' }>;

const LAYOUTS = [
  { value: 'ring', label: 'ぐるり一周' },
  { value: 'arc', label: '正面に弧' },
  { value: 'front', label: '正面に集める' },
  { value: 'scatter', label: 'ばらばら' },
  { value: 'spiral', label: 'らせん' },
  { value: 'manual', label: '個別に指定' },
] as const;

const ORBITS = [
  { value: 'none', label: '回さない' },
  { value: 'slow', label: 'ゆっくり' },
  { value: 'normal', label: 'ふつう' },
  { value: 'fast', label: 'はやい' },
] as const;

const MOTION_NAMES: Record<(typeof OBJECT_MOTIONS)[number], string> = {
  float: 'ふわふわ浮く',
  bounce: '弾む',
  sway: '左右に揺れる',
  pulse: '脈打つ',
  still: '揺れない',
};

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
  { key: 'photo', label: '撮影ボタン' },
] as const;

const FEATURES = [
  { key: 'findGame', label: '見つけるゲーム' },
  { key: 'spatialAudio', label: '立体音響' },
  { key: 'fireworks', label: '花火' },
  { key: 'walking', label: '歩いて近づく' },
] as const;

const AMBIENTS = [
  { value: 'none', label: 'なし' },
  { value: 'snow', label: '雪' },
  { value: 'petals', label: '桜' },
  { value: 'confetti', label: '紙吹雪' },
  { value: 'sparkle', label: 'きらめき' },
  { value: 'bubbles', label: 'シャボン玉' },
  { value: 'hearts', label: 'ハート' },
  { value: 'leaves', label: '落ち葉' },
  { value: 'notes', label: '音符' },
  { value: 'stars', label: '星' },
  { value: 'rain', label: '雨' },
  { value: 'lanterns', label: 'ランタン' },
] as const;

const TAP_BURST_NAMES: Record<(typeof TAP_BURSTS)[number], string> = {
  none: '出さない',
  confetti: '紙吹雪',
  sparkle: 'きらめき',
  hearts: 'ハート',
  stars: '星',
};

const ENTRANCE_NAMES: Record<(typeof ENTRANCES)[number], string> = {
  pop: 'ふくらむ',
  drop: '降ってくる',
  rise: '浮き上がる',
  spin: '回って現れる',
  none: '動きなし',
};

const AMOUNTS = [
  { value: 'few', label: '少なめ' },
  { value: 'normal', label: 'ふつう' },
  { value: 'many', label: '多め' },
] as const;

const MAX_AMBIENT_COLORS = 3;

const AXES = ['x', 'y', 'z'] as const;
const POSITION_LABELS: Record<(typeof AXES)[number], string> = {
  x: 'X（右が +）',
  y: 'Y（上が +）',
  z: 'Z（手前が +）',
};

/** 3D の編集画面の右の設定（インスペクター）。左の一覧か 3D ビューで選んだものの項目を出す */
export function SceneInspector({
  config,
  uploads,
  errors,
  originalBackground,
  selection,
  onChange,
  onUpload,
}: Props) {
  // 画像の背景に切り替えたいが、画像がまだ無い（アップロードを待つ）
  // 切り替えようとしたときの背景を覚え、元に戻すなどで背景が変わったら待つのをやめる
  const [wantImageFor, setWantImageFor] = useState<Background | null>(null);
  if (wantImageFor !== null && wantImageFor !== config.background) setWantImageFor(null);
  const wantImageBackground = wantImageFor === config.background;
  const errorsAt = (path: string, exact = false) => errorsFor(errors, path, exact);
  const { objects, layout, background } = config;

  const setLayout = (patch: Partial<Layout>) =>
    onChange({ ...config, layout: { ...layout, ...patch } as Layout });
  const setSky = (patch: Partial<Procedural>) =>
    onChange({ ...config, background: { ...(background as Procedural), ...patch } });
  const setBackgroundType = (type: Background['type']) => {
    const next = switchBackground(config, type, uploads, originalBackground);
    setWantImageFor(next === null ? background : null);
    if (next !== null) onChange(next);
  };

  if (selection === null) {
    return <p className={styles.note}>左の一覧か 3D ビューで、直すものを選んでください</p>;
  }
  if (selection.kind === 'object') {
    const index = selection.index;
    const current = objects[index];
    if (current === undefined) return null;
    return (
      <ObjectFields
        config={config}
        index={index}
        object={current}
        errorsAt={errorsAt}
        onChange={onChange}
      />
    );
  }
  return (
    <div className={styles.panel}>
      {selection.section === 'layout' && (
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
      )}
      {selection.section === 'background' && (
        <FieldGroup title="背景">
          <SelectField
            label="背景"
            value={wantImageBackground ? 'image' : background.type}
            options={[
              { value: 'procedural', label: '自動（山/街/海）' },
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
                setWantImageFor(null);
                onChange({ ...config, background: { type: 'image', file } });
              }}
            />
          )}
          {background.type === 'procedural' && !wantImageBackground && (
            <>
              <SkySetPicker
                background={background}
                blursIntoLp={config.lp.background.type === 'blurredPanorama'}
                onChange={setSky}
              />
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
                label="太陽・月・虹"
                value={background.celestial}
                options={[
                  { value: 'sun', label: '太陽' },
                  { value: 'moon', label: '月' },
                  { value: 'rainbow', label: '虹' },
                  { value: 'none', label: '出さない' },
                ]}
                onChange={(celestial) => setSky({ celestial })}
              />
              <NumberField
                label="太陽・月・虹の方角（0〜359 度）"
                value={background.celestialAzimuth}
                min={0}
                max={359}
                step={1}
                errors={errorsAt('background.celestialAzimuth')}
                onChange={(celestialAzimuth) => setSky({ celestialAzimuth })}
              />
              <GroundFields background={background} errorsAt={errorsAt} onChange={setSky} />
              <CloudFields
                clouds={background.clouds}
                errorsAt={errorsAt}
                onChange={(clouds) => setSky({ clouds })}
              />
            </>
          )}
        </FieldGroup>
      )}
      {selection.section === 'colors' && (
        <FieldGroup title="配色">
          <PalettePicker config={config} onChange={onChange} />
        </FieldGroup>
      )}
      {selection.section === 'features' && (
        <FieldGroup title="機能">
          {FEATURES.map((f) => (
            <Fragment key={f.key}>
              <CheckField
                label={f.label}
                checked={config.features[f.key]}
                onChange={(on) =>
                  onChange({ ...config, features: { ...config.features, [f.key]: on } })
                }
              />
              {/* 見つけるゲームのすぐ下に置く（決定 171） */}
              {f.key === 'findGame' && (
                <>
                  <FindOrderField
                    config={config}
                    errors={errorsAt('features.findOrder')}
                    onChange={(findOrder) =>
                      onChange({ ...config, features: { ...config.features, findOrder } })
                    }
                  />
                  <CompletionFields
                    config={config}
                    errors={errors}
                    onChange={(completion) =>
                      onChange({ ...config, features: { ...config.features, completion } })
                    }
                  />
                </>
              )}
            </Fragment>
          ))}
          <AmbientFields
            ambient={config.features.ambient ?? { type: 'none' }}
            errorsAt={errorsAt}
            onChange={(ambient) =>
              onChange({ ...config, features: { ...config.features, ambient } })
            }
          />
          <SelectField
            label="押したときの演出"
            value={config.features.tap ?? 'none'}
            options={TAP_BURSTS.map((value) => ({ value, label: TAP_BURST_NAMES[value] }))}
            onChange={(tap) => onChange({ ...config, features: { ...config.features, tap } })}
          />
          {(config.features.tap ?? 'none') !== 'none' && (
            <p className={styles.note}>
              編集画面では出ません。書き出したページでオブジェクトを押すと出ます
            </p>
          )}
          <SelectField
            label="登場のしかた"
            value={config.features.entrance ?? 'pop'}
            options={ENTRANCES.map((value) => ({ value, label: ENTRANCE_NAMES[value] }))}
            onChange={(entrance) =>
              onChange({ ...config, features: { ...config.features, entrance } })
            }
          />
          {!['pop', 'none'].includes(config.features.entrance ?? 'pop') && (
            <p className={styles.note}>
              編集画面では動きません。書き出したページで体験を始めたときに動きます
            </p>
          )}
        </FieldGroup>
      )}
      {selection.section === 'ui' && (
        <FieldGroup title="体験中の UI">
          {UI_ITEMS.map((u) => (
            <SelectField
              key={u.key}
              label={u.label}
              // 撮影ボタンの設定が無い既存のプロジェクトは「出さない」とみなす（決定 156）
              value={config.ui[u.key] ?? 'none'}
              options={POSITIONS}
              errors={errorsFor(errors, `ui.${u.key}`)}
              onChange={(position) =>
                onChange({ ...config, ui: { ...config.ui, [u.key]: position } })
              }
            />
          ))}
          {/* 撮影ボタンを出さなくしても、書いた文字は消さずに欄と理由を出したままにする（photo-caption.md の決定 7） */}
          {(showsPhoto(config.ui.photo) || Boolean(config.ui.photoCaption)) && (
            <TextField
              label="写真の文字（30 文字まで）"
              value={config.ui.photoCaption ?? ''}
              errors={errorsFor(errors, 'ui.photoCaption')}
              onChange={(photoCaption) =>
                onChange({ ...config, ui: { ...config.ui, photoCaption } })
              }
            />
          )}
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
      )}
    </div>
  );
}

/** 見つける順番（docs/specs/find-game-order.md）。見つけるゲームが OFF なら、すでに ON の設定を外すためだけに出す */
function FindOrderField({
  config,
  errors,
  onChange,
}: {
  config: Ar360Config;
  errors: string[];
  onChange: (findOrder: boolean) => void;
}) {
  const { findGame, findOrder = false } = config.features;
  if (!findGame && !findOrder) return null;
  return (
    <>
      <CheckField label="決めた順番で見つける" checked={findOrder} onChange={onChange} />
      {findOrder && (
        <p className={styles.note}>
          {findGame
            ? '左の一覧の順に、ラベルに番号が付きます。次の番号の物しか見つからず、ほかの物を押すと順番を案内します'
            : '見つけるゲームが OFF の間は、順番は付きません'}
        </p>
      )}
      {errors.map((e) => (
        <p key={e} className={styles.error}>
          {e}
        </p>
      ))}
    </>
  );
}

type Completion = NonNullable<Ar360Config['features']['completion']>;

/** ON にしたときの見出し（決定 171） */
const DEFAULT_COMPLETION_HEADING = 'おめでとうございます';

/**
 * クリアのメッセージ（R27）。見つけるゲームが ON のときに出す。OFF にしてもメッセージは消さず、
 * 欄と理由を出したままにする（黙って消すと書いた文が失われるため。決定 171）
 */
function CompletionFields({
  config,
  errors,
  onChange,
}: {
  config: Ar360Config;
  /** 編集中の設定の誤り（draftErrors） */
  errors: string[];
  onChange: (completion: Completion) => void;
}) {
  const completion = config.features.completion ?? { type: 'none' };
  if (!config.features.findGame && completion.type === 'none') return null;
  return (
    <>
      <CheckField
        label="クリアのメッセージを出す"
        checked={completion.type === 'message'}
        onChange={(on) =>
          onChange(
            on
              ? { type: 'message', heading: DEFAULT_COMPLETION_HEADING, text: '' }
              : { type: 'none' },
          )
        }
      />
      {completion.type === 'message' && (
        <>
          <TextField
            label="見出し（20 文字まで）"
            value={completion.heading}
            errors={errorsFor(errors, 'features.completion.heading')}
            onChange={(heading) => onChange({ ...completion, heading })}
          />
          <TextField
            label="文（120 文字まで）"
            multiline
            value={completion.text}
            errors={errorsFor(errors, 'features.completion.text')}
            onChange={(text) => onChange({ ...completion, text })}
          />
          {errorsFor(errors, 'features.completion', true).map((e) => (
            <p key={e} className={styles.error}>
              {e}
            </p>
          ))}
        </>
      )}
    </>
  );
}

export type AmbientSetting = NonNullable<Ar360Config['features']['ambient']>;

/**
 * 周囲の演出（R25。画像トラッキングの 3D の編集でも使う）。
 * 種類を変えると、その種類の既定の色・量「ふつう」から始める
 */
export function AmbientFields({
  ambient,
  errorsAt,
  onChange,
}: {
  ambient: AmbientSetting;
  /** features.ambient.colors.<番号> の誤りを引く */
  errorsAt: (path: string) => string[];
  onChange: (ambient: AmbientSetting) => void;
}) {
  const setAmbient = onChange;
  return (
    <>
      <SelectField
        label="周囲の演出"
        value={ambient.type}
        options={AMBIENTS}
        onChange={(type) => setAmbient(type === 'none' ? { type } : ambientOf(type))}
      />
      {ambient.type !== 'none' && (
        <>
          {ambient.colors.map((color, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 同じ色を 2 つ置けるので、並び順のほかに区別するものが無い
            <div key={i} className={styles.ambientColor}>
              <ColorField
                label={`色 ${i + 1}`}
                value={color}
                errors={errorsAt(`features.ambient.colors.${i}`)}
                onChange={(value) =>
                  setAmbient({
                    ...ambient,
                    colors: ambient.colors.map((c, j) => (j === i ? value : c)),
                  })
                }
              />
              <Button
                variant="secondary"
                disabled={ambient.colors.length <= 1}
                onClick={() =>
                  setAmbient({ ...ambient, colors: ambient.colors.filter((_, j) => j !== i) })
                }
              >
                色 {i + 1} を消す
              </Button>
            </div>
          ))}
          <Button
            variant="secondary"
            disabled={ambient.colors.length >= MAX_AMBIENT_COLORS}
            onClick={() =>
              setAmbient({
                ...ambient,
                // 打っている途中の色を写すと直す欄が増えるので、最後の正しい色（無ければ既定の色）を写す
                colors: [
                  ...ambient.colors,
                  ambient.colors.findLast((c) => HEX_COLOR.test(c)) ??
                    (AMBIENT_DEFAULT_COLORS[ambient.type][0] as string),
                ],
              })
            }
          >
            色を足す
          </Button>
          <SelectField
            label="量"
            value={ambient.amount}
            options={AMOUNTS}
            onChange={(amount) => setAmbient({ ...ambient, amount })}
          />
        </>
      )}
    </>
  );
}

/** 選んだオブジェクトの項目。位置は X・Y・Z（m）で見せ、方角・距離・高さに直して保存する */
function ObjectFields({
  config,
  index,
  object,
  errorsAt,
  onChange,
}: {
  config: Ar360Config;
  index: number;
  object: ObjectSpec;
  errorsAt: (path: string, exact?: boolean) => string[];
  onChange: (config: Ar360Config) => void;
}) {
  const setObject = (patch: Partial<ObjectSpec>) =>
    onChange({
      ...config,
      objects: config.objects.map((o, i) => (i === index ? { ...o, ...patch } : o)),
    });
  const position = objectPosition(config, index);
  const rotation: Vector3 = object.rotation ?? { x: 0, y: 0, z: 0 };
  const path = `objects.${index}`;
  return (
    <div className={styles.panel}>
      <FieldGroup title={objectName(object, index)}>
        <SelectField
          label="形"
          value={object.shape}
          options={OBJECT_SHAPES.map((s) => ({ value: s, label: SHAPE_NAMES[s] }))}
          onChange={(shape) => setObject({ shape })}
        />
        <ColorField
          label="色"
          value={object.color}
          errors={errorsAt(`${path}.color`)}
          onChange={(color) => setObject({ color })}
        />
        <CheckField
          label="光らせる"
          checked={object.glow === true}
          // 外したら項目ごと消す（省いたのと同じ。入れて外しただけなら変えていない扱いにする）
          onChange={(glow) =>
            onChange({
              ...config,
              objects: config.objects.map((o, i) => {
                if (i !== index) return o;
                const { glow: _, ...rest } = o;
                return glow ? { ...rest, glow: true } : rest;
              }),
            })
          }
        />
        {(config.features.findGame || object.decoy === true) && (
          <CheckField
            label="はずれにする"
            checked={object.decoy === true}
            // 光らせると同じく、外したら項目ごと消す
            onChange={(decoy) =>
              onChange({
                ...config,
                objects: config.objects.map((o, i) => {
                  if (i !== index) return o;
                  const { decoy: _, ...rest } = o;
                  return decoy ? { ...rest, decoy: true } : rest;
                }),
              })
            }
          />
        )}
        {object.decoy === true && (
          <p className={styles.note}>
            {config.features.findGame
              ? 'はずれがあると、押した物だけが答えになり、見つめても近づいても見つかりません。照準も出ません。ほかの物の後ろに隠れた物は押せないので、離して置いてください'
              : '見つけるゲームが OFF の間は、はずれになりません'}
          </p>
        )}
        {object.decoy === true &&
          errorsAt('objects', true).map((e) => (
            <p key={e} className={styles.error}>
              {e}
            </p>
          ))}
        <TextField
          label="ラベル（12 文字まで）"
          value={object.label}
          errors={errorsAt(`${path}.label`)}
          onChange={(label) => setObject({ label })}
        />
      </FieldGroup>
      <FieldGroup title="位置（m）">
        <p className={styles.note}>
          体験する人が原点。距離は 1〜20 m、高さは −2〜5 m の内側で止まります
        </p>
        <div className={styles.vector}>
          {AXES.map((axis) => (
            <NumberField
              key={axis}
              label={POSITION_LABELS[axis]}
              value={position[axis]}
              min={axis === 'y' ? -2 : -20}
              max={axis === 'y' ? 5 : 20}
              step={0.1}
              errors={errorsAt(`${path}.${axis === 'y' ? 'height' : 'distance'}`)}
              // 空にした途中の値では動かさない（ほかの軸まで崩れるため）。入れ直した値で動かす
              onChange={(value) => {
                if (!Number.isNaN(value)) {
                  onChange(placeObjectAt(config, index, { ...position, [axis]: value }));
                }
              }}
            />
          ))}
        </div>
        <SelectField
          label="周りを回る"
          value={object.orbit ?? 'none'}
          options={ORBITS}
          // 「回さない」は項目ごと消す（省いたのと同じ。選んで戻しただけなら変えていない扱いにする）
          onChange={(orbit) =>
            onChange({
              ...config,
              objects: config.objects.map((o, i) => {
                if (i !== index) return o;
                const { orbit: _, ...rest } = o;
                return orbit === 'none' ? rest : { ...rest, orbit };
              }),
            })
          }
        />
        {object.orbit !== undefined && (
          <p className={styles.note}>編集画面では始めの位置に止めて見せます</p>
        )}
        <SelectField
          label="揺れ方"
          value={object.motion ?? 'float'}
          options={OBJECT_MOTIONS.map((value) => ({ value, label: MOTION_NAMES[value] }))}
          // 「ふわふわ浮く」は、周りを回るの「回さない」と同じく項目ごと消す
          onChange={(motion) =>
            onChange({
              ...config,
              objects: config.objects.map((o, i) => {
                if (i !== index) return o;
                const { motion: _, ...rest } = o;
                return motion === 'float' ? rest : { ...rest, motion };
              }),
            })
          }
        />
        {(object.motion ?? 'float') !== 'float' && (
          <p className={styles.note}>「体験の視点」に切り替えると動きを確かめられます</p>
        )}
      </FieldGroup>
      <FieldGroup title="向き（度）">
        <div className={styles.vector}>
          {AXES.map((axis) => (
            <NumberField
              key={axis}
              label={`${axis.toUpperCase()} の向き`}
              value={rotation[axis]}
              min={-180}
              max={180}
              step={1}
              errors={errorsAt(`${path}.rotation.${axis}`)}
              onChange={(value) => {
                if (!Number.isNaN(value)) {
                  onChange(
                    transformObject(config, index, { rotation: { ...rotation, [axis]: value } }),
                  );
                }
              }}
            />
          ))}
        </div>
        <CheckField
          label="自転する"
          checked={object.spin !== false}
          onChange={(spin) => setObject({ spin })}
        />
      </FieldGroup>
      <FieldGroup title="大きさ">
        <NumberField
          label="大きさ（0.2〜3 倍）"
          value={object.scale ?? 1}
          min={0.2}
          max={3}
          step={0.1}
          errors={errorsAt(`${path}.scale`)}
          onChange={(scale) => setObject({ scale })}
        />
      </FieldGroup>
    </div>
  );
}

/**
 * 自動生成の背景の地面と遠くの景色（docs/specs/sea-background.md の R5、city-background.md の R4）。
 * 海・街並みにすると描かれない山と地面の欄は隠す。
 * 誤りのある欄は残す（隠すと、理由が分からないまま確定できない）
 */
function GroundFields({
  background,
  errorsAt,
  onChange,
}: {
  background: Procedural;
  errorsAt: (path: string) => string[];
  onChange: (patch: Partial<Procedural>) => void;
}) {
  const { mountains, ground, gridLine } = background;
  const water = background.water ?? { type: 'none' };
  const skyline = background.skyline ?? { type: 'none' };
  const showsGround = water.type === 'none';
  const showsMountains = showsGround && skyline.type === 'none';
  const landColors = [
    {
      label: '遠くの山',
      path: 'background.mountains.far',
      drawn: showsMountains,
      value: mountains.far,
      patch: (far: string) => ({ mountains: { ...mountains, far } }),
    },
    {
      label: '近くの山',
      path: 'background.mountains.near',
      drawn: showsMountains,
      value: mountains.near,
      patch: (near: string) => ({ mountains: { ...mountains, near } }),
    },
    {
      label: '地面',
      path: 'background.ground',
      drawn: showsGround,
      value: ground,
      patch: (color: string) => ({ ground: color }),
    },
    {
      label: '地面の線',
      path: 'background.gridLine',
      drawn: showsGround,
      value: gridLine,
      patch: (color: string) => ({ gridLine: color }),
    },
  ];
  return (
    <>
      <SelectField
        label="地面の種類"
        value={water.type}
        options={[
          { value: 'none', label: '地面' },
          { value: 'sea', label: '海' },
        ]}
        onChange={(type) => onChange({ water: type === 'sea' ? DEFAULT_SEA : { type } })}
      />
      {water.type === 'sea' && (
        <>
          <ColorField
            label="海の色"
            value={water.color}
            errors={errorsAt('background.water.color')}
            onChange={(color) => onChange({ water: { ...water, color } })}
          />
          <ColorField
            label="波の色"
            value={water.waveColor}
            errors={errorsAt('background.water.waveColor')}
            onChange={(waveColor) => onChange({ water: { ...water, waveColor } })}
          />
        </>
      )}
      <SelectField
        label="遠くの景色"
        value={skyline.type}
        options={[
          { value: 'none', label: showsGround ? '山並み' : '水平線だけ' },
          { value: 'city', label: '街並み' },
        ]}
        onChange={(type) => onChange({ skyline: type === 'city' ? DEFAULT_CITY : { type } })}
      />
      {skyline.type === 'city' && (
        <>
          <ColorField
            label="ビルの色"
            value={skyline.color}
            errors={errorsAt('background.skyline.color')}
            onChange={(color) => onChange({ skyline: { ...skyline, color } })}
          />
          <ColorField
            label="窓の明かり"
            value={skyline.windowColor}
            errors={errorsAt('background.skyline.windowColor')}
            onChange={(windowColor) => onChange({ skyline: { ...skyline, windowColor } })}
          />
        </>
      )}
      {landColors
        .filter(({ drawn, path }) => drawn || errorsAt(path).length > 0)
        .map(({ label, path, value, patch }) => (
          <ColorField
            key={path}
            label={label}
            value={value}
            errors={errorsAt(path)}
            onChange={(color) => onChange(patch(color))}
          />
        ))}
    </>
  );
}

type Clouds = NonNullable<Procedural['clouds']>;

const CLOUD_NAMES: Record<Clouds['amount'], string> = {
  none: 'なし',
  few: '少なめ',
  normal: 'ふつう',
  many: '多め',
};

/** 自動生成の背景の雲（R28）。なし以外のときだけ色の欄を出す（決定 195） */
function CloudFields({
  clouds,
  errorsAt,
  onChange,
}: {
  clouds: Procedural['clouds'];
  errorsAt: (path: string) => string[];
  onChange: (clouds: Clouds) => void;
}) {
  const current = clouds ?? { amount: 'none' };
  return (
    <>
      <SelectField
        label="雲"
        value={current.amount}
        options={(['none', ...CLOUD_AMOUNTS] as const).map((amount) => ({
          value: amount,
          label: CLOUD_NAMES[amount],
        }))}
        onChange={(amount) =>
          onChange(
            amount === 'none'
              ? { amount }
              : {
                  amount,
                  color: current.amount === 'none' ? DEFAULT_CLOUD_COLOR : current.color,
                },
          )
        }
      />
      {current.amount !== 'none' && (
        <ColorField
          label="雲の色"
          value={current.color}
          errors={errorsAt('background.clouds.color')}
          onChange={(color) => onChange({ ...current, color })}
        />
      )}
    </>
  );
}
