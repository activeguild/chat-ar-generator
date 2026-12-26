import { Plus, Trash2 } from 'lucide-react';
import { type ComponentProps, Fragment, useState } from 'react';
import { ambientSampleImage } from '../../lib/ar/ambientSamples';
import {
  AMBIENT_SOUNDS,
  type AmbientSound,
  type Ar360Config,
  CLEAR_SOUNDS,
  type ClearSound,
  canLink,
  ENTRANCES,
  HEX_COLOR,
  hasDecoys,
  MAX_TOUR_SCENES,
  OBJECT_MOTIONS,
  PHOTO_FRAMES,
  showsPhoto,
  TAP_BURSTS,
  TAP_SOUNDS,
  type TapSound,
  tourScenes,
} from '../../lib/ar360/config';
import {
  errorsFor,
  objectPosition,
  panoramaLpName,
  placeObjectAt,
  setLayoutType,
  switchBackground,
  transformObject,
  type Vector3,
} from '../../lib/ar360/editing';
import { withTurn } from '../../lib/ar360/front';
import { decoratesPhoto } from '../../lib/ar360/photoSample';
import { AMBIENT_DEFAULT_COLORS, ambientOf } from '../../lib/ar360/presets';
import {
  panoramaFile,
  panoramaPreviewFile,
  SCENES,
  type SceneId,
  sceneName,
} from '../../lib/ar360/scenes';
import type { ImagePurpose, UploadedImage } from '../../lib/projects/types';
import { inheritKey, itemKey } from '../../lib/ui/itemKey';
import { AlignOthers } from '../AlignOthers/AlignOthers';
import { Button } from '../Button/Button';
import {
  CheckField,
  ColorField,
  FieldGroup,
  NumberField,
  SelectField,
  TextField,
} from '../EditFields/EditFields';
import { EntrancePicker } from '../EntrancePicker/EntrancePicker';
import { FoldGroup } from '../FoldGroup/FoldGroup';
import { FrontPicker } from '../FrontPicker/FrontPicker';
import { IconButton } from '../IconButton/IconButton';
import { ImagePicker } from '../ImagePicker/ImagePicker';
import { INFO_NOTE, InfoFields } from '../InfoFields/InfoFields';
import { KeepHeight } from '../KeepHeight/KeepHeight';
import { LayoutPicker } from '../LayoutPicker/LayoutPicker';
import { MotionPicker } from '../MotionPicker/MotionPicker';
import { PalettePicker } from '../PalettePicker/PalettePicker';
import { PhotoSample } from '../PhotoSample/PhotoSample';
import { SampleChoices } from '../SampleChoices/SampleChoices';
import { SamplePicker } from '../SamplePicker/SamplePicker';
import { objectName, type SceneSelection } from '../SceneHierarchy/SceneHierarchy';
import { ScenePicker } from '../ScenePicker/ScenePicker';
import { SeasonPicker } from '../SeasonPicker/SeasonPicker';
import { ShapePicker } from '../ShapePicker/ShapePicker';
import { TapPicker } from '../TapPicker/TapPicker';
import styles from './SceneInspector.module.scss';

type Props = {
  projectId: string;
  config: Ar360Config;
  uploads: UploadedImage[];
  /** 編集中の設定の誤り（draftErrors） */
  errors: string[];
  /** 編集を始めたときの背景（種類を切り替えて戻したときに元の値へ戻す） */
  originalBackground: Ar360Config['background'] | null;
  selection: SceneSelection | null;
  /** separate なら、続けて直しても「元に戻す」の別の 1 回分にする */
  onChange: (config: Ar360Config, separate?: boolean) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
};

type ObjectSpec = Ar360Config['objects'][number];
type Layout = Ar360Config['layout'];
type Background = Ar360Config['background'];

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

const ambientSample = <T extends Exclude<AmbientSetting['type'], 'none'>>(
  value: T,
  label: string,
) => ({
  value,
  label,
  image: ambientSampleImage(value),
});

const AMBIENTS = [
  { value: 'none', label: 'なし', blank: true },
  ambientSample('snow', '雪'),
  ambientSample('petals', '桜'),
  ambientSample('confetti', '紙吹雪'),
  ambientSample('sparkle', 'きらめき'),
  ambientSample('bubbles', 'シャボン玉'),
  ambientSample('hearts', 'ハート'),
  ambientSample('leaves', '落ち葉'),
  ambientSample('notes', '音符'),
  ambientSample('stars', '星'),
  ambientSample('rain', '雨'),
  ambientSample('lanterns', 'ランタン'),
  ambientSample('butterflies', '蝶'),
  ambientSample('fireflies', 'ホタル'),
  ambientSample('shootingStars', '流れ星'),
  ambientSample('rosePetals', 'バラの花びら'),
  ambientSample('feathers', '羽'),
] as const;

const PHOTO_FRAME_NAMES: Record<(typeof PHOTO_FRAMES)[number], string> = {
  none: 'なし',
  white: '白いふち',
  instant: 'インスタント写真風',
  color: 'ボタンの色のふち',
  confetti: '紙吹雪のふち',
  gold: '金の二重線',
  sakura: '桜のふち',
  snow: '雪の結晶のふち',
  hearts: 'ハートのふち',
  stars: '星空のふち',
  maple: '紅葉のふち',
  halloween: 'ハロウィンのふち',
  seigaiha: '青海波のふち',
  balloons: '風船のふち',
};

const TAP_BURST_NAMES: Record<(typeof TAP_BURSTS)[number], string> = {
  none: '出さない',
  confetti: '紙吹雪',
  sparkle: 'きらめき',
  hearts: 'ハート',
  stars: '星',
};

const AMBIENT_SOUND_NAMES: Record<AmbientSound, string> = {
  none: 'なし',
  waves: '波',
  rain: '雨',
  wind: '風',
  birds: '小鳥',
  insects: '虫の声',
  underwater: '水の中',
  stream: '川のせせらぎ',
  fire: 'たき火',
  cicadas: 'セミの声',
  windchime: '風鈴',
  musicbox: 'オルゴール',
  matsuri: 'お祭りの太鼓',
  sleigh: '冬の鈴',
};

const SOUND_OPTIONS = AMBIENT_SOUNDS.map((value) => ({ value, label: AMBIENT_SOUND_NAMES[value] }));
const SOUND_SAMPLES = SOUND_OPTIONS.map((option) =>
  option.value === 'none' ? option : { ...option, sound: option.value },
);

const TAP_SOUND_NAMES: Record<TapSound, string> = {
  none: 'なし',
  pop: 'ポン',
  bell: 'ベル',
  sparkle: 'キラキラ',
  water: '水のしずく',
  drum: '太鼓',
  koto: '琴',
  coin: 'ゲームのコイン',
};

const TAP_SOUND_OPTIONS = TAP_SOUNDS.map((value) => ({ value, label: TAP_SOUND_NAMES[value] }));
const TAP_SOUND_SAMPLES = TAP_SOUND_OPTIONS.map((option) =>
  option.value === 'none' ? option : { ...option, tapSound: option.value },
);

const CLEAR_SOUND_NAMES: Record<ClearSound, string> = {
  none: 'なし',
  fanfare: 'ファンファーレ',
  chime: 'お祝いの鐘',
  taiko: '和太鼓',
};

const CLEAR_SOUND_OPTIONS = CLEAR_SOUNDS.map((value) => ({
  value,
  label: CLEAR_SOUND_NAMES[value],
}));
const CLEAR_SOUND_SAMPLES = CLEAR_SOUND_OPTIONS.map((option) =>
  option.value === 'none' ? option : { ...option, clearSound: option.value },
);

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

/** 見つけるゲームの物に付ける説明の欄に添える文（docs/specs/find-game-info.md の R9） */
const foundNote = (decoy: boolean) =>
  `${decoy ? 'はずれの物は、押すと説明が出ます' : '見つけると、画面の下に説明が出ます'}。その後は「＋」の印を押すと、また読めます。この画面では開かないので、確定した後のプレビューで確かめてください`;

/** 3D の編集画面の右の設定（インスペクター）。左の一覧か 3D ビューで選んだものの項目を出す */
export function SceneInspector({
  projectId,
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
  const { photoDate = false, photoQr = false, photoFrame = 'none' } = config.ui;

  const setLayout = (patch: Partial<Layout>) =>
    onChange({ ...config, layout: { ...layout, ...patch } as Layout });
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
        uploads={uploads}
        errorsAt={errorsAt}
        onChange={onChange}
        onUpload={onUpload}
      />
    );
  }
  return (
    <div className={styles.panel}>
      {selection.section === 'layout' && (
        <FieldGroup title="並べ方">
          {/* 型ごとの欄は見本の下に置く。上で出入りすると、続けて押したときに隣の見本に当たる */}
          <LayoutPicker
            value={layout.type}
            onChange={(type, separate) => onChange(setLayoutType(config, type), separate)}
          />
          {/* 欄が消えて列が縮むと、下までスクロールしているときに見本の位置がずれる */}
          <KeepHeight resetKey="layout">
            {layout.type === 'manual' ? null : (
              <div className={styles.panel}>
                <NumberField
                  label="距離（1〜20 m）"
                  value={layout.distance}
                  min={1}
                  max={20}
                  step={0.1}
                  errors={errorsAt('layout.distance')}
                  onChange={(distance) => setLayout({ distance })}
                />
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
              </div>
            )}
          </KeepHeight>
        </FieldGroup>
      )}
      {selection.section === 'background' && (
        <FieldGroup title="背景">
          <SelectField
            label="背景"
            value={wantImageBackground ? 'image' : background.type}
            options={[
              { value: 'scene', label: '用意した景色' },
              { value: 'image', label: '自分の 360 度画像' },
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
          {!wantImageBackground && (
            <FoldGroup title="正面の向きを変える">
              <FrontPicker
                image={`/ar/${projectId}/${panoramaPreviewFile(background, uploads) ?? panoramaFile(background)}`}
                turn={background.turn ?? 0}
                onChange={(turn) => onChange({ ...config, background: withTurn(background, turn) })}
              />
            </FoldGroup>
          )}
          {background.type === 'scene' && !wantImageBackground && (
            <ScenePicker
              value={background.scene}
              lpBackgroundName={panoramaLpName(config.lp)}
              onChange={(scene) => {
                // いまと同じ景色を押し直しても、選んだ正面の向きを残す
                if (scene !== background.scene) {
                  onChange({ ...config, background: { type: 'scene', scene } });
                }
              }}
            />
          )}
        </FieldGroup>
      )}
      {selection.section === 'colors' && (
        <FieldGroup title="配色">
          <PalettePicker config={config} onChange={onChange} />
        </FieldGroup>
      )}
      {selection.section === 'season' && (
        <FieldGroup title="季節・行事">
          <SeasonPicker config={config} onChange={onChange} />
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
                  <HideNamesField
                    config={config}
                    onChange={(hideNames) =>
                      onChange({ ...config, features: { ...config.features, hideNames } })
                    }
                  />
                  <FindHintField
                    config={config}
                    onChange={(findHint) =>
                      onChange({ ...config, features: { ...config.features, findHint } })
                    }
                  />
                  <PickUpField
                    config={config}
                    onChange={(pickUp) =>
                      onChange({ ...config, features: { ...config.features, pickUp } })
                    }
                  />
                  <AutoLookField
                    config={config}
                    onChange={(autoLook) =>
                      onChange({ ...config, features: { ...config.features, autoLook } })
                    }
                  />
                  <LinkLineField
                    config={config}
                    onChange={(linkLine) =>
                      onChange({ ...config, features: { ...config.features, linkLine } })
                    }
                  />
                  <ClearSceneField
                    config={config}
                    errors={errorsAt('features.clearScene')}
                    onChange={(clearScene) =>
                      onChange({ ...config, features: { ...config.features, clearScene } })
                    }
                  />
                  <ClearSoundFields
                    config={config}
                    onChange={(clearSound, separate) =>
                      onChange(
                        { ...config, features: { ...config.features, clearSound } },
                        separate,
                      )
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
            onChange={(ambient, separate) =>
              onChange({ ...config, features: { ...config.features, ambient } }, separate)
            }
          />
          <TapPicker
            label="押したときの演出"
            kind="burst"
            value={config.features.tap ?? 'none'}
            options={TAP_BURSTS.map((value) => ({ value, label: TAP_BURST_NAMES[value] }))}
            onChange={(tap, separate) =>
              onChange({ ...config, features: { ...config.features, tap } }, separate)
            }
          />
          <KeepHeight resetKey="tap">
            {(config.features.tap ?? 'none') === 'none' ? null : (
              <p className={styles.note}>
                3D ビューでは出ません。書き出したページでオブジェクトを押すと出ます
              </p>
            )}
          </KeepHeight>
          <TapSoundFields
            value={config.features.tapSound ?? 'none'}
            note="3D ビューでは鳴りません。書き出したページで物を押すと鳴ります"
            onChange={(tapSound, separate) =>
              onChange({ ...config, features: { ...config.features, tapSound } }, separate)
            }
          />
          <EntrancePicker
            label="登場のしかた"
            kind="entrance"
            value={config.features.entrance ?? 'pop'}
            options={ENTRANCES.map((value) => ({ value, label: ENTRANCE_NAMES[value] }))}
            onChange={(entrance, separate) =>
              onChange({ ...config, features: { ...config.features, entrance } }, separate)
            }
          />
          <KeepHeight resetKey="entrance">
            {['pop', 'none'].includes(config.features.entrance ?? 'pop') ? null : (
              <p className={styles.note}>
                3D ビューでは動きません。書き出したページで体験を始めたときに動きます
              </p>
            )}
          </KeepHeight>
          <AmbientSoundFields
            value={config.features.ambientSound ?? 'none'}
            note="3D ビューでは鳴りません。書き出したページで体験を始めると流れます"
            canMute={config.ui.sound !== 'none'}
            onChange={(ambientSound, separate) =>
              onChange({ ...config, features: { ...config.features, ambientSound } }, separate)
            }
          />
          <SceneTourFields
            config={config}
            errors={errorsFor(errors, 'features.sceneTour')}
            onChange={(sceneTour) =>
              onChange({ ...config, features: { ...config.features, sceneTour } })
            }
          />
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
          {showsPhoto(config.ui.photo) && (
            <CheckField
              label="撮った日付を入れる"
              checked={photoDate}
              onChange={(value) => onChange({ ...config, ui: { ...config.ui, photoDate: value } })}
            />
          )}
          {showsPhoto(config.ui.photo) && (
            <CheckField
              label="この AR の QR コードを入れる"
              checked={photoQr}
              onChange={(value) => onChange({ ...config, ui: { ...config.ui, photoQr: value } })}
            />
          )}
          {showsPhoto(config.ui.photo) && (
            <SelectField
              label="写真の枠"
              value={photoFrame}
              options={PHOTO_FRAMES.map((value) => ({ value, label: PHOTO_FRAME_NAMES[value] }))}
              onChange={(value) => onChange({ ...config, ui: { ...config.ui, photoFrame: value } })}
            />
          )}
          {decoratesPhoto(config) && (
            <PhotoSample
              config={config}
              background={`/ar/${projectId}/${panoramaFile(background)}`}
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

/** 見つけるまで名前を隠す（docs/specs/find-game-hidden-names.md）。見つけるゲームが OFF なら、すでに ON の設定を外すためだけに出す */
function HideNamesField({
  config,
  onChange,
}: {
  config: Ar360Config;
  onChange: (hideNames: boolean) => void;
}) {
  const { findGame, hideNames = false } = config.features;
  if (!findGame && !hideNames) return null;
  return (
    <>
      <CheckField label="見つけるまで名前を隠す" checked={hideNames} onChange={onChange} />
      {hideNames && (
        <p className={styles.note}>
          {findGame
            ? '体験では、ラベルが「？」（順番があれば番号だけ）になり、見つけると名前が出ます'
            : '見つけるゲームが OFF の間は、名前は隠れません'}
        </p>
      )}
    </>
  );
}

/** 見つからないときのヒント（docs/specs/find-game-hint.md）。見つけるゲームが OFF なら、すでに ON の設定を外すためだけに出す */
function FindHintField({
  config,
  onChange,
}: {
  config: Ar360Config;
  onChange: (findHint: boolean) => void;
}) {
  const { findGame, findHint = false } = config.features;
  if (!findGame && !findHint) return null;
  const note = hasDecoys(config)
    ? 'はずれの物がある間は、答えが分かってしまうので出ません'
    : '編集画面では出ません。書き出したページで 20 秒の間 1 つも見つからないと、残りの物の向きを矢印と文で知らせます';
  return (
    <>
      <CheckField label="見つからないときヒントを出す" checked={findHint} onChange={onChange} />
      {findHint && (
        <p className={styles.note}>
          {findGame ? note : '見つけるゲームが OFF の間は、ヒントは出ません'}
        </p>
      )}
    </>
  );
}

/** 手に取って見る（docs/specs/ar360-pick-up.md）。見つけるゲームが ON なら、すでに ON の設定を外すためだけに出す */
function PickUpField({
  config,
  onChange,
}: {
  config: Ar360Config;
  onChange: (pickUp: boolean) => void;
}) {
  const { findGame, pickUp = false } = config.features;
  if (findGame && !pickUp) return null;
  return (
    <>
      <CheckField label="手に取って見る" checked={pickUp} onChange={onChange} />
      {pickUp && (
        <p className={styles.note}>
          {findGame
            ? '見つけるゲームが ON の間は、手に取れません'
            : '編集画面では動きません。書き出したページで物を押すと、目の前に来て、なぞって回せます'}
        </p>
      )}
    </>
  );
}

/** 自動で見回す（docs/specs/ar360-auto-look.md）。見つけるゲームが ON なら、すでに ON の設定を外すためだけに出す */
function AutoLookField({
  config,
  onChange,
}: {
  config: Ar360Config;
  onChange: (autoLook: boolean) => void;
}) {
  const { findGame, autoLook = false } = config.features;
  if (findGame && !autoLook) return null;
  return (
    <>
      <CheckField label="触らないと自動で見回す" checked={autoLook} onChange={onChange} />
      {autoLook && (
        <p className={styles.note}>
          {findGame
            ? '見つけるゲームが ON の間は、自動で回りません'
            : '編集画面では動きません。書き出したページを PC などで開き、6 秒触らないでいると、景色がゆっくり回ります'}
        </p>
      )}
    </>
  );
}

function linkLineNote(config: Ar360Config): string {
  if (!canLink(config)) {
    return 'つなげる物が 2 つ以上あるときに出ます（周りを回る物・はずれは、つなぎません）';
  }
  return config.features.findGame
    ? '「体験の視点」では、全部つながった形で見えます。書き出したページでは、見つけた物から順につながります'
    : '「体験の視点」で見えます。つなぐ順番は、左の一覧の順です';
}

/** 物を順に線でつなぐ（docs/specs/ar360-link-line.md） */
function LinkLineField({
  config,
  onChange,
}: {
  config: Ar360Config;
  onChange: (linkLine: boolean) => void;
}) {
  const { linkLine = false } = config.features;
  return (
    <>
      <CheckField label="物を順に線でつなぐ" checked={linkLine} onChange={onChange} />
      {linkLine && <p className={styles.note}>{linkLineNote(config)}</p>}
    </>
  );
}

/** 全部見つけたときに替わる景色（docs/specs/find-game-clear-scene.md）。見つけるゲームが OFF なら、選んである設定を戻すためだけに出す */
function ClearSceneField({
  config,
  errors,
  onChange,
}: {
  config: Ar360Config;
  errors: string[];
  onChange: (clearScene: SceneId | 'none') => void;
}) {
  const { background, features } = config;
  const { findGame, clearScene = 'none' } = features;
  if (!findGame && clearScene === 'none') return null;
  // いまの背景は選ばせない。後から背景を同じ景色にしたときは、選んであるものとして残す
  const scenes = SCENES.filter(
    ({ id }) => id === clearScene || background.type !== 'scene' || id !== background.scene,
  );
  return (
    <>
      <SelectField
        label="全部見つけたときの景色"
        value={clearScene}
        options={[
          { value: 'none', label: '変えない' },
          ...scenes.map(({ id, name }) => ({ value: id, label: name })),
        ]}
        errors={errors}
        onChange={onChange}
      />
      {clearScene !== 'none' && (
        <>
          <img
            className={styles.sample}
            src={`/scenes/${clearScene}.jpg`}
            alt={`${sceneName(clearScene)}の見本`}
          />
          <p className={styles.note}>
            {findGame
              ? '編集画面では変わりません。書き出したページで全部見つけると変わります'
              : '見つけるゲームが OFF の間は、景色は変わりません'}
          </p>
        </>
      )}
    </>
  );
}

/** 触らないでいる間に自動で進むことの添え書き（docs/specs/scene-tour-auto.md の R6） */
function tourAutoNote({ features: { findGame, autoLook = false } }: Ar360Config): string {
  if (findGame) return '';
  return autoLook
    ? '。「触らないと自動で見回す」も ON なので、触らないでいる間は、回り始めてから 20 秒ごとに次の景色へ自動で進みます'
    : '。「触らないと自動で見回す」も ON にすると、触らないでいる間に、次の景色へ自動で進みます';
}

/**
 * 景色めぐり（docs/specs/scene-tour.md の R9）。選んだ数の次の 1 つまで欄を出す。
 * 後から背景を同じ景色にしたときは、選んであるものとして残す
 */
function SceneTourFields({
  config,
  errors,
  onChange,
}: {
  config: Ar360Config;
  errors: string[];
  onChange: (sceneTour: SceneId[]) => void;
}) {
  const { background } = config;
  const tour = tourScenes(config);
  const taken: string[] = background.type === 'scene' ? [background.scene, ...tour] : tour;
  const rows = [...tour, 'none' as const].slice(0, MAX_TOUR_SCENES);
  return (
    <>
      {rows.map((scene, i) => (
        <SelectField
          // biome-ignore lint/suspicious/noArrayIndexKey: 欄は番号そのもの（2 つ目の景色）を表す
          key={i}
          label={`${i + 2} つ目の景色`}
          value={scene}
          options={[
            { value: 'none', label: 'なし' },
            ...SCENES.filter(({ id }) => id === scene || !taken.includes(id)).map(
              ({ id, name }) => ({ value: id, label: name }),
            ),
          ]}
          onChange={(next: SceneId | 'none') =>
            onChange([
              ...tour.slice(0, i),
              ...(next === 'none' ? [] : [next]),
              ...tour.slice(i + 1),
            ])
          }
        />
      ))}
      {errors.map((e) => (
        <p key={e} className={styles.error}>
          {e}
        </p>
      ))}
      {tour.length > 0 && (
        <div className={styles.tour}>
          {tour.map((scene) => (
            <img
              key={scene}
              className={styles.sample}
              src={`/scenes/${scene}.jpg`}
              alt={`${sceneName(scene)}の見本`}
            />
          ))}
        </div>
      )}
      <p className={styles.note}>
        {tour.length > 0
          ? `体験する人が、画面の下の「‹」「›」で順に移れます。置いた物は、どの景色でも同じ場所にあります${tourAutoNote(config)}`
          : '選ぶと、体験する人がほかの景色へ順に移れます'}
      </p>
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
          <TextField
            label="クーポンコード・合言葉（20 文字まで）"
            value={completion.code ?? ''}
            errors={errorsFor(errors, 'features.completion.code')}
            onChange={(code) => onChange({ ...completion, code })}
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
  /** separate なら、続けて選んでも「元に戻す」の別の 1 回分にする */
  onChange: (ambient: AmbientSetting, separate?: boolean) => void;
}) {
  const setAmbient = onChange;
  return (
    <>
      <SamplePicker
        label="周囲の演出"
        value={ambient.type}
        options={AMBIENTS}
        note="見本の景色・色・粒の量は例です。別の演出を選ぶと、下の色と量も、その演出に合うものに変わります。きらめき・ホタル・流れ星は、暗い景色や画像の上で映えます"
        onChange={(type, separate) =>
          setAmbient(type === 'none' ? { type } : ambientOf(type), separate)
        }
      />
      <KeepHeight resetKey="ambient">
        {ambient.type === 'none' ? null : (
          <div className={styles.panel}>
            {ambient.colors.map((color, i) => (
              <ColorField
                // biome-ignore lint/suspicious/noArrayIndexKey: 同じ色を 2 つ置けるので、並び順のほかに区別するものが無い
                key={i}
                label={`色 ${i + 1}`}
                value={color}
                errors={errorsAt(`features.ambient.colors.${i}`)}
                onChange={(value) =>
                  setAmbient({
                    ...ambient,
                    colors: ambient.colors.map((c, j) => (j === i ? value : c)),
                  })
                }
                action={
                  <IconButton
                    variant="ghost"
                    icon={Trash2}
                    label={`色 ${i + 1} を消す`}
                    disabled={ambient.colors.length <= 1}
                    onClick={() =>
                      setAmbient({ ...ambient, colors: ambient.colors.filter((_, j) => j !== i) })
                    }
                  />
                }
              />
            ))}
            <Button
              variant="soft"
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
              <Plus size={16} aria-hidden="true" />
              色を足す
            </Button>
            <SelectField
              label="量"
              value={ambient.amount}
              options={AMOUNTS}
              onChange={(amount) => setAmbient({ ...ambient, amount })}
            />
          </div>
        )}
      </KeepHeight>
    </>
  );
}

/** 選んだオブジェクトの項目。位置は X・Y・Z（m）で見せ、方角・距離・高さに直して保存する */
function ObjectFields({
  config,
  index,
  object,
  uploads,
  errorsAt,
  onChange,
  onUpload,
}: Pick<Props, 'config' | 'uploads' | 'onChange' | 'onUpload'> & {
  index: number;
  object: ObjectSpec;
  errorsAt: (path: string, exact?: boolean) => string[];
}) {
  const setObject = (patch: Partial<ObjectSpec>, separate?: boolean) =>
    onChange(
      {
        ...config,
        objects: config.objects.map((o, i) =>
          i === index ? inheritKey(o, { ...o, ...patch }) : o,
        ),
      },
      separate,
    );
  const position = objectPosition(config, index);
  const rotation: Vector3 = object.rotation ?? { x: 0, y: 0, z: 0 };
  const path = `objects.${index}`;
  return (
    <div className={styles.panel}>
      <FieldGroup title={objectName(object, index)}>
        <ShapePicker
          value={object.shape}
          onChange={(shape, separate) => setObject({ shape }, separate)}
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
        {/* 選び替えた・消したら、前の物のアップロードの誤りを残さない */}
        <InfoFields
          key={itemKey(object)}
          info={object.info ?? null}
          note={config.features.findGame ? foundNote(object.decoy === true) : INFO_NOTE}
          uploads={uploads}
          errorsAt={(key) => errorsAt(`${path}.info.${key}`)}
          onChange={(info) => setObject({ info })}
          onUpload={onUpload}
        />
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
      <FoldGroup
        title="位置（m）"
        invalid={errorsAt(`${path}.height`).length + errorsAt(`${path}.distance`).length > 0}
      >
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
      </FoldGroup>
      <FoldGroup title="向き（度）" invalid={errorsAt(`${path}.rotation`).length > 0}>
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
      </FoldGroup>
      <FoldGroup title="動き">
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
        <MotionPicker
          label="揺れ方"
          value={object.motion ?? 'float'}
          options={OBJECT_MOTIONS.map((value) => ({ value, label: MOTION_NAMES[value] }))}
          // 「ふわふわ浮く」は、周りを回るの「回さない」と同じく項目ごと消す
          onChange={(motion, separate) =>
            onChange(
              {
                ...config,
                objects: config.objects.map((o, i) => {
                  if (i !== index) return o;
                  const { motion: _, ...rest } = o;
                  return motion === 'float' ? rest : { ...rest, motion };
                }),
              },
              separate,
            )
          }
        />
        <KeepHeight resetKey={path}>
          {(object.motion ?? 'float') === 'float' ? null : (
            <p className={styles.note}>「体験の視点」に切り替えると動きを確かめられます</p>
          )}
        </KeepHeight>
        <CheckField
          label="自転する"
          checked={object.spin !== false}
          onChange={(spin) => setObject({ spin })}
        />
      </FoldGroup>
      <AlignOthers
        config={config}
        index={index}
        hasError={(field) => errorsAt(`${path}.${field}`).length > 0}
        onChange={(next) => onChange(next, true)}
      />
    </div>
  );
}

type SoundFieldsProps<T extends string> = {
  value: T;
  /** 選んでいる間だけ見せる添え書き */
  note: string;
  onChange: (sound: T, separate?: boolean) => void;
};

/** 音の選択欄と、聞いて選ぶ格子 */
function SoundFields<T extends string>({
  label,
  options,
  samples,
  value,
  note,
  onChange,
}: SoundFieldsProps<T> & {
  label: string;
  options: { value: T; label: string }[];
  samples: ComponentProps<typeof SampleChoices>['options'];
}) {
  return (
    <>
      <SelectField
        label={label}
        value={value}
        options={options}
        onChange={(sound) => onChange(sound)}
      />
      <FoldGroup title={`${label}を聞いて選ぶ`}>
        <SampleChoices
          label={`${label}の見本`}
          narrow
          options={samples}
          multiple={false}
          value={[value]}
          setValue={([sound]) => {
            if (sound !== value) onChange(sound as T, true);
          }}
        />
      </FoldGroup>
      {/* 場所を空けておく理由は、環境音の添え書きと同じ */}
      <p className={`${styles.note} ${value === 'none' ? styles.reserved : ''}`}>{note}</p>
    </>
  );
}
/** 押したときの音の欄（360 度・画像トラッキング） */
export function TapSoundFields(props: SoundFieldsProps<TapSound>) {
  return (
    <SoundFields
      label="押したときの音"
      options={TAP_SOUND_OPTIONS}
      samples={TAP_SOUND_SAMPLES}
      {...props}
    />
  );
}

/** クリアの音（docs/specs/find-game-clear-sound.md）。見つけるゲームが OFF なら、選んである設定を戻すためだけに出す */
function ClearSoundFields({
  config,
  onChange,
}: {
  config: Ar360Config;
  onChange: SoundFieldsProps<ClearSound>['onChange'];
}) {
  const { findGame, clearSound = 'none' } = config.features;
  if (!findGame && clearSound === 'none') return null;
  if (!findGame) {
    return (
      <>
        <SelectField
          label="クリアの音"
          value={clearSound}
          options={CLEAR_SOUND_OPTIONS}
          onChange={(sound) => onChange(sound)}
        />
        <p className={styles.note}>見つけるゲームが OFF の間は、クリアの音は鳴りません</p>
      </>
    );
  }
  return (
    <SoundFields
      label="クリアの音"
      options={CLEAR_SOUND_OPTIONS}
      samples={CLEAR_SOUND_SAMPLES}
      value={clearSound}
      note="3D ビューでは鳴りません。書き出したページで全部見つけると鳴ります"
      onChange={onChange}
    />
  );
}

/** 環境音の欄（360 度・画像トラッキング）。note は TapSoundFields と同じ。canMute は、体験する人が音を消せるか */
export function AmbientSoundFields({
  value,
  note,
  canMute,
  onChange,
}: {
  value: AmbientSound;
  note: string;
  canMute: boolean;
  onChange: (sound: AmbientSound, separate?: boolean) => void;
}) {
  return (
    <>
      <SelectField
        label="環境音"
        value={value}
        options={SOUND_OPTIONS}
        onChange={(sound) => onChange(sound)}
      />
      <FoldGroup title="環境音を聞いて選ぶ">
        <SampleChoices
          label="環境音の見本"
          narrow
          options={SOUND_SAMPLES}
          multiple={false}
          value={[value]}
          setValue={([sound]) => {
            if (sound !== value) onChange(sound as AmbientSound, true);
          }}
        />
      </FoldGroup>
      {/* 見本より上に出す・「なし」で場所ごと消すと、見本の位置が動いて、続けて押したときに隣に当たる */}
      <div className={`${styles.notes} ${value === 'none' ? styles.reserved : ''}`}>
        <p className={styles.note}>{note}</p>
        {!canMute && (
          <p className={styles.note}>
            音を消せるように、体験中の UI で「音のボタン」を出すのがおすすめです
          </p>
        )}
      </div>
    </>
  );
}
