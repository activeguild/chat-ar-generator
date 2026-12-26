import { Plus, Trash2 } from 'lucide-react';
import { HEX_COLOR } from '../../lib/ar360/config';
import { errorsFor } from '../../lib/ar360/editing';
import { LP_IMAGE_LIMITS, withinLimits } from '../../lib/ar360/images';
import {
  APPEARS,
  FOUND_LIGHTS,
  type FoundLight,
  type ImageTrackingConfig,
  type ImageTrackingPart,
  linkUrls,
  MAX_DELAY,
  MAX_LINKS,
  MAX_SLIDES,
  MIN_SLIDES,
  PART_MOTIONS,
  type Tap,
} from '../../lib/imageTracking/config';
import { partName, setPart, setPartSound } from '../../lib/imageTracking/editing';
import { imagePlaces } from '../../lib/imageTracking/placement';
import { TAP_DEFAULT_COLORS } from '../../lib/imageTracking/presets';
import type { ImagePurpose, UploadedImage, UploadedMedia } from '../../lib/projects/types';
import { inheritKey, itemKey } from '../../lib/ui/itemKey';
import { AlignParts } from '../AlignParts/AlignParts';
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
import { IconButton } from '../IconButton/IconButton';
import { type CutOut, ImagePicker } from '../ImagePicker/ImagePicker';
import { INFO_NOTE, InfoFields } from '../InfoFields/InfoFields';
import { KeepHeight } from '../KeepHeight/KeepHeight';
import { MediaPicker } from '../MediaPicker/MediaPicker';
import { MotionPicker } from '../MotionPicker/MotionPicker';
import { PalettePicker } from '../PalettePicker/PalettePicker';
import type { PartsSelection } from '../PartsHierarchy/PartsHierarchy';
import { PlacePicker } from '../PlacePicker/PlacePicker';
import {
  AmbientFields,
  AmbientSoundFields,
  TapSoundFields,
} from '../SceneInspector/SceneInspector';
import { SeasonPicker } from '../SeasonPicker/SeasonPicker';
import { ShapePicker } from '../ShapePicker/ShapePicker';
import { TapPicker } from '../TapPicker/TapPicker';
import styles from './PartsInspector.module.scss';

type Props = {
  config: ImageTrackingConfig;
  uploads: UploadedImage[];
  media: UploadedMedia[];
  /** 編集中の設定の誤り（draftErrors） */
  errors: string[];
  selection: PartsSelection | null;
  /** separate なら、続けて直しても「元に戻す」の別の 1 回分にする */
  onChange: (config: ImageTrackingConfig, separate?: boolean) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
  onUploadMedia: (file: File, kind: UploadedMedia['kind']) => Promise<UploadedMedia>;
  onCutOut: CutOut;
};

const POSITIONS = [
  { value: 'none', label: '出さない' },
  { value: 'top', label: '上' },
  { value: 'bottom', label: '下' },
] as const;

const APPEAR_NAMES: Record<(typeof APPEARS)[number], string> = {
  instant: 'すぐ出る',
  fade: 'ふわっと出る',
  pop: '飛び出す',
  stand: '起き上がる',
  drop: '手前から落ちてくる',
  spin: '回りながら現れる',
};

const CHARACTER_MEDIA = [
  { value: 'image', label: '透過 PNG' },
  { value: 'greenScreen', label: 'グリーンバックの動画' },
] as const;

const PLACEMENT = [
  { key: 'x', label: 'X（右が +）', min: -1.5, max: 1.5, step: 0.05 },
  { key: 'y', label: 'Y（上が +）', min: -1.5, max: 1.5, step: 0.05 },
  { key: 'z', label: 'Z（浮かせる高さ）', min: 0, max: 1, step: 0.05 },
  { key: 'size', label: '大きさ（画像の幅に対する割合）', min: 0.05, max: 2, step: 0.05 },
  { key: 'tilt', label: '傾き（0 = 寝かせる・90 = 立てる）', min: 0, max: 90, step: 1 },
] as const;

const MAX_LINES = 3;
const MAX_TAP_COLORS = 3;

const ORBIT_OPTIONS = [
  { value: 'none', label: '回さない' },
  { value: 'slow', label: 'ゆっくり' },
  { value: 'normal', label: 'ふつう' },
  { value: 'fast', label: 'はやい' },
] as const;

const MOTION_NAMES: Record<(typeof PART_MOTIONS)[number], string> = {
  still: '動かない',
  float: 'ふわふわ浮く',
  bounce: '弾む',
  sway: '左右に揺れる',
  pulse: '脈打つ',
};

const FOUND_LIGHT_NAMES: Record<FoundLight, string> = {
  none: 'なし',
  frame: '縁を走る光',
  sweep: '横切る光',
  ripple: '広がる輪',
};
const FOUND_LIGHT_OPTIONS = FOUND_LIGHTS.map((value) => ({
  value,
  label: FOUND_LIGHT_NAMES[value],
}));

const TAPS = [
  { value: 'none', label: '出さない' },
  { value: 'confetti', label: '紙吹雪' },
  { value: 'sparkle', label: 'きらめき' },
  { value: 'hearts', label: 'ハート' },
  { value: 'stars', label: '星' },
] as const;

/** 画像トラッキングの 3D の編集画面の右の設定（インスペクター。R16） */
export function PartsInspector({
  config,
  uploads,
  media,
  errors,
  selection,
  onChange,
  onUpload,
  onUploadMedia,
  onCutOut,
}: Props) {
  const errorsAt = (path: string) => errorsFor(errors, path);
  if (selection === null) {
    return <p className={styles.note}>左の一覧か 3D ビューで、直すものを選んでください</p>;
  }
  if (selection.kind === 'part') {
    const part = config.parts[selection.index];
    if (part === undefined) return null;
    return (
      <PartFields
        config={config}
        index={selection.index}
        part={part}
        uploads={uploads}
        media={media}
        errors={errors}
        onChange={onChange}
        onUpload={onUpload}
        onUploadMedia={onUploadMedia}
        onCutOut={onCutOut}
      />
    );
  }
  if (selection.section === 'colors') {
    return (
      <FieldGroup title="配色">
        <PalettePicker config={config} onChange={onChange} />
      </FieldGroup>
    );
  }
  if (selection.section === 'season') {
    return (
      <FieldGroup title="季節・行事">
        <SeasonPicker config={config} onChange={onChange} />
      </FieldGroup>
    );
  }
  if (selection.section === 'features') {
    return (
      <FieldGroup title="機能">
        <SelectField
          label="見つけたときの光"
          value={config.features.foundLight ?? 'none'}
          options={FOUND_LIGHT_OPTIONS}
          onChange={(foundLight) =>
            onChange({ ...config, features: { ...config.features, foundLight } })
          }
        />
        <p className={styles.note}>
          光の後に、中身が出ます。中央の「再生」で確かめられます。色は開始ボタンの色です
        </p>
        <CheckField
          label="花火"
          checked={config.features.fireworks}
          onChange={(fireworks) =>
            onChange({ ...config, features: { ...config.features, fireworks } })
          }
        />
        <AmbientFields
          ambient={config.features.ambient}
          errorsAt={errorsAt}
          onChange={(ambient, separate) =>
            onChange({ ...config, features: { ...config.features, ambient } }, separate)
          }
        />
        <TapFields
          tap={config.features.tap ?? { type: 'none' }}
          errorsAt={errorsAt}
          onChange={(tap, separate) =>
            onChange({ ...config, features: { ...config.features, tap } }, separate)
          }
        />
        <TapSoundFields
          value={config.features.tapSound ?? 'none'}
          note="編集画面では鳴りません。書き出したページで画面を押すと鳴ります"
          onChange={(tapSound, separate) => onChange(setPartSound(config, { tapSound }), separate)}
        />
        <AmbientSoundFields
          value={config.features.ambientSound ?? 'none'}
          note="編集画面では鳴りません。書き出したページで、画像が見えている間に流れます"
          canMute={config.ui.sound !== 'none'}
          onChange={(ambientSound, separate) =>
            onChange(setPartSound(config, { ambientSound }), separate)
          }
        />
        <CheckField
          label="手に取って見る"
          checked={config.features.pickUp === true}
          onChange={(pickUp) => onChange({ ...config, features: { ...config.features, pickUp } })}
        />
        {config.features.pickUp && (
          <p className={styles.note}>
            編集画面では動きません。書き出したページで物や写真を押すと、手元に来て、なぞって回せます
          </p>
        )}
      </FieldGroup>
    );
  }
  if (selection.section === 'target') {
    const { file, showOnPc } = config.target;
    return (
      <FieldGroup title="かざす画像">
        <CheckField
          label="PC で開いた人に、かざす画像を画面に出す"
          checked={showOnPc === true}
          onChange={(checked) =>
            onChange({ ...config, target: checked ? { file, showOnPc: true } : { file } })
          }
        />
        <p className={styles.note}>
          ポスターなどが手元に無くても、スマホを PC の画面にかざして試せます。https://
          で公開したページにだけ出ます。画像の差し替えは、チャットで頼んでください
        </p>
      </FieldGroup>
    );
  }
  return (
    <FieldGroup title="体験中の UI">
      <SelectField
        label="音のボタン"
        value={config.ui.sound}
        options={POSITIONS}
        errors={errorsAt('ui.sound')}
        onChange={(sound) => onChange({ ...config, ui: { sound } })}
      />
    </FieldGroup>
  );
}

type PartProps = Omit<Props, 'selection'> & { index: number; part: ImageTrackingPart };

/** 選んだ部品の項目。種類ごとの項目・置き場所・登場の仕方 */
function PartFields(props: PartProps) {
  const { config, index, part, uploads, errors, onChange } = props;
  const places = imagePlaces(config, uploads);
  const path = `parts.${index}`;
  const set = (patch: Record<string, unknown>, separate?: boolean) => {
    const next = setPart(config, index, patch);
    inheritKey(part, next.parts[index] as ImageTrackingPart);
    onChange(next, separate);
  };
  const errorsAt = (key: string) => errorsFor(errors, `${path}.${key}`);
  const fitted = part.type === 'video' && part.fitImage;
  // 3D の形は、傾きによらずいつも立つ
  const lies = fitted || (part.type !== 'shape' && part.tilt === 0);
  const narration = part.type === 'narration';
  const canOrbit = part.type === 'shape' || part.type === 'image' || part.type === 'text';
  // 動画の後に出せるのは、くり返さない動画があるとき（いま付いている印は外せるように出す）
  const video = config.parts.find((p) => p.type === 'video');
  const canWait =
    part.type !== 'video' && ((video !== undefined && !video.loop) || part.afterVideo === true);
  return (
    <div className={styles.panel}>
      <FieldGroup title={partName(part, index)}>
        <KindFields {...props} set={set} errorsAt={errorsAt} />
        {(part.type === 'shape' || part.type === 'image' || part.type === 'text') && (
          // 選び替えた・消したら、前の部品のアップロードの誤りを残さない
          <InfoFields
            key={itemKey(part)}
            info={part.info ?? null}
            note={INFO_NOTE}
            uploads={uploads}
            errorsAt={(key) => errorsAt(`info.${key}`)}
            onChange={(info) => set({ info })}
            onUpload={props.onUpload}
          />
        )}
      </FieldGroup>
      <FoldGroup title="置き場所" invalid={PLACEMENT.some((f) => errorsAt(f.key).length > 0)}>
        {narration ? (
          <p className={styles.note}>ナレーションは声だけなので、置き場所はありません</p>
        ) : fitted ? (
          <p className={styles.note}>画像にぴったり重ねるので、置き場所は画像に合わせます</p>
        ) : (
          <>
            {places !== null && (
              <PlacePicker places={places} at={part} onPick={(at) => set(at, true)} />
            )}
            <p className={styles.note}>かざす画像の中心が原点で、画像の幅を 1 とします</p>
            {PLACEMENT.map((f) => (
              <NumberField
                key={f.key}
                label={f.label}
                value={part[f.key]}
                min={f.min}
                max={f.max}
                step={f.step}
                errors={errorsAt(f.key)}
                // 空にした途中の値では動かさない（入れ直した値で動かす）
                onChange={(value) => {
                  if (!Number.isNaN(value)) set({ [f.key]: value });
                }}
              />
            ))}
          </>
        )}
      </FoldGroup>
      <FoldGroup
        title="登場"
        invalid={errorsAt('delay').length + errorsAt('afterVideo').length > 0}
      >
        {!narration && (
          <>
            <EntrancePicker
              label="登場の仕方"
              kind="appear"
              value={part.appear}
              options={APPEARS.map((a) => ({ value: a, label: APPEAR_NAMES[a] }))}
              onChange={(appear, separate) => set({ appear }, separate)}
            />
            <KeepHeight resetKey={path}>
              {part.appear === 'instant' ? null : (
                <p className={styles.note}>
                  {part.appear === 'stand' && lies
                    ? '寝かせた部品と、画像に重ねる動画は、起き上がらずにふわっと出ます'
                    : '「再生」を押すと登場の動きを確かめられます'}
                </p>
              )}
            </KeepHeight>
          </>
        )}
        <NumberField
          label={narration ? '流れるまでの待ち時間（秒）' : '出るまでの待ち時間（秒）'}
          value={part.delay ?? 0}
          min={0}
          max={MAX_DELAY}
          step={0.1}
          errors={errorsAt('delay')}
          onChange={(delay) => {
            if (!Number.isNaN(delay)) set({ delay });
          }}
        />
        {canOrbit && (
          <SelectField
            label="中心の周りを回る"
            value={part.orbit ?? 'none'}
            options={ORBIT_OPTIONS}
            onChange={(orbit) => set({ orbit: orbit === 'none' ? undefined : orbit })}
          />
        )}
        {(canOrbit || part.type === 'link') && (
          <>
            <MotionPicker
              label="出た後の動き"
              value={part.motion ?? 'still'}
              options={PART_MOTIONS.map((value) => ({ value, label: MOTION_NAMES[value] }))}
              onChange={(motion, separate) =>
                set({ motion: motion === 'still' ? undefined : motion }, separate)
              }
            />
            <KeepHeight resetKey={path}>
              {(part.motion ?? 'still') === 'still' ? null : (
                <p className={styles.note}>「再生」を押すと動きを確かめられます</p>
              )}
            </KeepHeight>
          </>
        )}
        {canWait && (
          <CheckField
            label={narration ? '動画が終わってから流す' : '動画が終わってから出す'}
            checked={part.afterVideo === true}
            errors={errorsAt('afterVideo')}
            onChange={(on) => set({ afterVideo: on ? true : undefined })}
          />
        )}
      </FoldGroup>
      <AlignParts
        config={config}
        index={index}
        hasError={(key) => errorsAt(key).length > 0}
        onChange={(next) => onChange(next, true)}
      />
      {errorsFor(errors, path, true).map((e) => (
        <p key={e} className={styles.error}>
          {e}
        </p>
      ))}
    </div>
  );
}

type KindProps = PartProps & {
  set: (patch: Record<string, unknown>, separate?: boolean) => void;
  errorsAt: (key: string) => string[];
};

/** 部品の種類ごとの項目 */
function KindFields({
  config,
  part,
  uploads,
  media,
  set,
  errorsAt,
  onUpload,
  onUploadMedia,
  onCutOut,
}: KindProps) {
  switch (part.type) {
    case 'video':
      return (
        <>
          <MediaPicker
            label="動画"
            kind="video"
            media={media}
            value={part.file}
            onChange={(file) => set({ file: file ?? '' })}
            onUpload={onUploadMedia}
          />
          <CheckField
            label="画像にぴったり重ねる"
            checked={part.fitImage}
            onChange={(fitImage) => set({ fitImage })}
          />
          <CheckField label="くり返す" checked={part.loop} onChange={(loop) => set({ loop })} />
        </>
      );
    case 'image':
      return (
        <ImagePicker
          label="画像"
          purpose="lp"
          uploads={uploads}
          value={part.file}
          onChange={(file, separate) => set({ file }, separate)}
          onUpload={onUpload}
          onCutOut={onCutOut}
        />
      );
    case 'shape':
      return (
        <>
          <ShapePicker
            value={part.shape}
            onChange={(shape, separate) => set({ shape }, separate)}
          />
          <ColorField
            label="色"
            value={part.color}
            errors={errorsAt('color')}
            onChange={(color) => set({ color })}
          />
          <CheckField label="自転する" checked={part.spin} onChange={(spin) => set({ spin })} />
        </>
      );
    case 'text':
      return (
        <>
          <TextField
            label="文字（30 文字まで・1 行）"
            value={part.text}
            errors={errorsAt('text')}
            onChange={(text) => set({ text })}
          />
          <ColorField
            label="色"
            value={part.color}
            errors={errorsAt('color')}
            onChange={(color) => set({ color })}
          />
        </>
      );
    case 'card':
      return (
        <CardFields
          config={config}
          part={part}
          uploads={uploads}
          set={set}
          errorsAt={errorsAt}
          onUpload={onUpload}
        />
      );
    case 'character':
      return (
        <CharacterFields
          part={part}
          uploads={uploads}
          media={media}
          set={set}
          errorsAt={errorsAt}
          onUpload={onUpload}
          onUploadMedia={onUploadMedia}
          onCutOut={onCutOut}
        />
      );
    case 'slides':
      return <SlidesFields part={part} uploads={uploads} set={set} onUpload={onUpload} />;
    case 'narration':
      return (
        <MediaPicker
          label="音声"
          kind="audio"
          media={media}
          value={part.file}
          onChange={(file) => set({ file: file ?? '' })}
          onUpload={onUploadMedia}
        />
      );
    case 'link':
      return (
        <>
          <TextField
            label="文言（20 文字まで）"
            value={part.label}
            errors={errorsAt('label')}
            onChange={(label) => set({ label })}
          />
          <TextField
            label="URL（https:// で始まる）"
            value={part.url}
            errors={errorsAt('url')}
            onChange={(url) => set({ url })}
          />
          <ColorField
            label="ボタンの色"
            value={part.color}
            errors={errorsAt('color')}
            onChange={(color) => set({ color })}
          />
          <ColorField
            label="文字の色"
            value={part.textColor}
            errors={errorsAt('textColor')}
            onChange={(textColor) => set({ textColor })}
          />
        </>
      );
  }
}

function CardFields({
  config,
  part,
  uploads,
  set,
  errorsAt,
  onUpload,
}: Pick<KindProps, 'config' | 'uploads' | 'set' | 'errorsAt' | 'onUpload'> & {
  part: Extract<ImageTrackingPart, { type: 'card' }>;
}) {
  const setLinks = (links: typeof part.links) => set({ links });
  return (
    <>
      <TextField
        label="見出し（30 文字まで）"
        value={part.heading}
        errors={errorsAt('heading')}
        onChange={(heading) => set({ heading })}
      />
      <TextField
        label="文（200 文字まで）"
        value={part.text}
        multiline
        errors={errorsAt('text')}
        onChange={(text) => set({ text })}
      />
      <ImagePicker
        label="画像（無くてもよい）"
        purpose="lp"
        uploads={uploads}
        value={part.file ?? null}
        onChange={(file) => set({ file })}
        onUpload={onUpload}
      />
      {part.file !== undefined && (
        <Button variant="soft" onClick={() => set({ file: undefined })}>
          画像を外す
        </Button>
      )}
      {part.links.map((link, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: リンクに ID が無く、同じ文言を 2 つ置けるため
        <div key={i} className={styles.link}>
          <TextField
            label={`リンク ${i + 1} の文言`}
            value={link.label}
            errors={errorsAt(`links.${i}.label`)}
            onChange={(label) =>
              setLinks(part.links.map((l, j) => (j === i ? { ...l, label } : l)))
            }
          />
          <TextField
            label={`リンク ${i + 1} の URL`}
            value={link.url}
            errors={errorsAt(`links.${i}.url`)}
            onChange={(url) => setLinks(part.links.map((l, j) => (j === i ? { ...l, url } : l)))}
          />
          <IconButton
            variant="ghost"
            icon={Trash2}
            label={`リンク ${i + 1} を消す`}
            onClick={() => setLinks(part.links.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      <Button
        variant="soft"
        disabled={linkUrls(config).length >= MAX_LINKS}
        onClick={() => setLinks([...part.links, { label: '詳しく見る', url: '' }])}
      >
        <Plus size={16} aria-hidden="true" />
        リンクを足す
      </Button>
      <ColorField
        label="背景の色"
        value={part.color}
        errors={errorsAt('color')}
        onChange={(color) => set({ color })}
      />
      <ColorField
        label="文字の色"
        value={part.textColor}
        errors={errorsAt('textColor')}
        onChange={(textColor) => set({ textColor })}
      />
    </>
  );
}

function CharacterFields({
  part,
  uploads,
  media,
  set,
  errorsAt,
  onUpload,
  onUploadMedia,
  onCutOut,
}: Pick<
  KindProps,
  'uploads' | 'media' | 'set' | 'errorsAt' | 'onUpload' | 'onUploadMedia' | 'onCutOut'
> & {
  part: Extract<ImageTrackingPart, { type: 'character' }>;
}) {
  const switchMedia = (next: 'image' | 'greenScreen') => {
    if (next === part.media) return;
    if (next === 'image') {
      // 画像は LP の画像の上限に入るいちばん新しいもの（無ければ空にして、選んでもらう）
      const file = uploads.findLast((u) => withinLimits(u, LP_IMAGE_LIMITS))?.file ?? '';
      set({ media: next, file, lines: ['こんにちは'] });
    } else {
      // グリーンバックの動画は、声と動きを動画に入れるので吹き出しと声を外す
      const file = media.findLast((m) => m.kind === 'video')?.file ?? '';
      set({ media: next, file, lines: [], voice: undefined });
    }
  };
  const setLines = (lines: string[]) => set({ lines });
  return (
    <>
      <SelectField
        label="素材"
        value={part.media}
        options={CHARACTER_MEDIA}
        onChange={switchMedia}
      />
      {part.media === 'image' ? (
        <>
          <ImagePicker
            label="キャラクターの画像"
            purpose="lp"
            uploads={uploads}
            value={part.file === '' ? null : part.file}
            onChange={(file, separate) => set({ file }, separate)}
            onUpload={onUpload}
            onCutOut={onCutOut}
          />
          {part.lines.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 吹き出しの文に ID が無く、同じ文を 2 つ置けるため
            <div key={i} className={styles.link}>
              <TextField
                label={`吹き出し ${i + 1}（60 文字まで）`}
                value={line}
                errors={errorsAt(`lines.${i}`)}
                onChange={(text) => setLines(part.lines.map((l, j) => (j === i ? text : l)))}
              />
              <IconButton
                variant="ghost"
                icon={Trash2}
                label={`吹き出し ${i + 1} を消す`}
                disabled={part.lines.length <= 1}
                onClick={() => setLines(part.lines.filter((_, j) => j !== i))}
              />
            </div>
          ))}
          <Button
            variant="soft"
            disabled={part.lines.length >= MAX_LINES}
            onClick={() => setLines([...part.lines, 'こんにちは'])}
          >
            <Plus size={16} aria-hidden="true" />
            吹き出しを足す
          </Button>
          <MediaPicker
            label="声"
            kind="audio"
            media={media}
            value={part.voice}
            optional
            onChange={(voice) => set({ voice })}
            onUpload={onUploadMedia}
          />
        </>
      ) : (
        <MediaPicker
          label="キャラクターの動画"
          kind="video"
          media={media}
          value={part.file}
          onChange={(file) => set({ file: file ?? '' })}
          onUpload={onUploadMedia}
        />
      )}
      {errorsAt('file').map((e) => (
        <p key={e} className={styles.error}>
          {e}
        </p>
      ))}
    </>
  );
}

function SlidesFields({
  part,
  uploads,
  set,
  onUpload,
}: Pick<KindProps, 'uploads' | 'set' | 'onUpload'> & {
  part: Extract<ImageTrackingPart, { type: 'slides' }>;
}) {
  const setFiles = (files: string[]) => set({ files });
  const latest = uploads.findLast((u) => withinLimits(u, LP_IMAGE_LIMITS))?.file;
  return (
    <>
      {part.files.map((file, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: ページに ID が無く、同じ画像を 2 回置けるため
        <div key={i} className={styles.link}>
          <ImagePicker
            label={`ページ ${i + 1}`}
            purpose="lp"
            uploads={uploads}
            value={file}
            onChange={(next) => setFiles(part.files.map((f, j) => (j === i ? next : f)))}
            onUpload={onUpload}
          />
          <IconButton
            variant="ghost"
            icon={Trash2}
            label={`ページ ${i + 1} を消す`}
            disabled={part.files.length <= MIN_SLIDES}
            onClick={() => setFiles(part.files.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      <Button
        variant="soft"
        disabled={part.files.length >= MAX_SLIDES || latest === undefined}
        onClick={() => setFiles([...part.files, latest as string])}
      >
        <Plus size={16} aria-hidden="true" />
        ページを足す
      </Button>
    </>
  );
}

/** タップの演出（R25）。種類を変えると、その種類の既定の色から始める */
function TapFields({
  tap,
  errorsAt,
  onChange,
}: {
  tap: Tap;
  errorsAt: (path: string) => string[];
  onChange: (tap: Tap, separate?: boolean) => void;
}) {
  return (
    <>
      <TapPicker
        label="タップの演出"
        kind="fall"
        value={tap.type}
        options={TAPS}
        onChange={(type, separate) =>
          onChange(
            type === 'none' ? { type } : { type, colors: [...TAP_DEFAULT_COLORS[type]] },
            separate,
          )
        }
      />
      <KeepHeight resetKey="tap">
        {tap.type === 'none' ? null : (
          <div className={styles.fields}>
            <p className={styles.note}>
              「再生」を押すと 1
              回降ります。書き出したページでは、画像が見えている間に画面を押すと降ります
            </p>
            {tap.colors.map((color, i) => (
              <ColorField
                // biome-ignore lint/suspicious/noArrayIndexKey: 同じ色を 2 つ置けるので、並び順のほかに区別するものが無い
                key={i}
                label={`タップの色 ${i + 1}`}
                value={color}
                errors={errorsAt(`features.tap.colors.${i}`)}
                onChange={(value) =>
                  onChange({ ...tap, colors: tap.colors.map((c, j) => (j === i ? value : c)) })
                }
                action={
                  <IconButton
                    variant="ghost"
                    icon={Trash2}
                    label={`タップの色 ${i + 1} を消す`}
                    disabled={tap.colors.length <= 1}
                    onClick={() =>
                      onChange({ ...tap, colors: tap.colors.filter((_, j) => j !== i) })
                    }
                  />
                }
              />
            ))}
            <Button
              variant="soft"
              disabled={tap.colors.length >= MAX_TAP_COLORS}
              onClick={() =>
                onChange({
                  ...tap,
                  // 打っている途中の色を写すと直す欄が増えるので、最後の正しい色（無ければ既定の色）を写す
                  colors: [
                    ...tap.colors,
                    tap.colors.findLast((c) => HEX_COLOR.test(c)) ??
                      (TAP_DEFAULT_COLORS[tap.type][0] as string),
                  ],
                })
              }
            >
              <Plus size={16} aria-hidden="true" />
              タップの色を足す
            </Button>
          </div>
        )}
      </KeepHeight>
    </>
  );
}
