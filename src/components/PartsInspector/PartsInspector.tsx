import { OBJECT_SHAPES } from '../../lib/ar360/config';
import { errorsFor } from '../../lib/ar360/editing';
import { LP_IMAGE_LIMITS, withinLimits } from '../../lib/ar360/images';
import {
  APPEARS,
  type ImageTrackingConfig,
  type ImageTrackingPart,
  linkUrls,
  MAX_LINKS,
} from '../../lib/imageTracking/config';
import { partName, setPart } from '../../lib/imageTracking/editing';
import type { ImagePurpose, UploadedImage, UploadedMedia } from '../../lib/projects/types';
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
import { MediaPicker } from '../MediaPicker/MediaPicker';
import type { PartsSelection } from '../PartsHierarchy/PartsHierarchy';
import { SHAPE_NAMES } from '../SceneHierarchy/SceneHierarchy';
import { AmbientFields } from '../SceneInspector/SceneInspector';
import styles from './PartsInspector.module.scss';

type Props = {
  config: ImageTrackingConfig;
  uploads: UploadedImage[];
  media: UploadedMedia[];
  /** 編集中の設定の誤り（draftErrors） */
  errors: string[];
  selection: PartsSelection | null;
  onChange: (config: ImageTrackingConfig) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
  onUploadMedia: (file: File, kind: UploadedMedia['kind']) => Promise<UploadedMedia>;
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
      />
    );
  }
  if (selection.section === 'features') {
    return (
      <FieldGroup title="機能">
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
          onChange={(ambient) => onChange({ ...config, features: { ...config.features, ambient } })}
        />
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
  const { config, index, part, errors, onChange } = props;
  const path = `parts.${index}`;
  const set = (patch: Record<string, unknown>) => onChange(setPart(config, index, patch));
  const errorsAt = (key: string) => errorsFor(errors, `${path}.${key}`);
  const fitted = part.type === 'video' && part.fitImage;
  // 動画の後に出せるのは、くり返さない動画があるとき（いま付いている印は外せるように出す）
  const video = config.parts.find((p) => p.type === 'video');
  const canWait =
    part.type !== 'video' && ((video !== undefined && !video.loop) || part.afterVideo === true);
  return (
    <div className={styles.panel}>
      <FieldGroup title={partName(part, index)}>
        <KindFields {...props} set={set} errorsAt={errorsAt} />
      </FieldGroup>
      <FieldGroup title="置き場所">
        {fitted ? (
          <p className={styles.note}>画像にぴったり重ねるので、置き場所は画像に合わせます</p>
        ) : (
          <>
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
      </FieldGroup>
      <FieldGroup title="登場">
        <SelectField
          label="登場の仕方"
          value={part.appear}
          options={APPEARS.map((a) => ({ value: a, label: APPEAR_NAMES[a] }))}
          onChange={(appear) => set({ appear })}
        />
        {canWait && (
          <CheckField
            label="動画が終わってから出す"
            checked={part.afterVideo === true}
            onChange={(on) => set({ afterVideo: on ? true : undefined })}
          />
        )}
        {errorsAt('afterVideo').map((e) => (
          <p key={e} className={styles.error}>
            {e}
          </p>
        ))}
      </FieldGroup>
      {errorsFor(errors, path, true).map((e) => (
        <p key={e} className={styles.error}>
          {e}
        </p>
      ))}
    </div>
  );
}

type KindProps = PartProps & {
  set: (patch: Record<string, unknown>) => void;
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
          onChange={(file) => set({ file })}
          onUpload={onUpload}
        />
      );
    case 'shape':
      return (
        <>
          <SelectField
            label="形"
            value={part.shape}
            options={OBJECT_SHAPES.map((s) => ({ value: s, label: SHAPE_NAMES[s] }))}
            onChange={(shape) => set({ shape })}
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
        <Button variant="secondary" onClick={() => set({ file: undefined })}>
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
          <Button
            variant="secondary"
            onClick={() => setLinks(part.links.filter((_, j) => j !== i))}
          >
            リンク {i + 1} を消す
          </Button>
        </div>
      ))}
      <Button
        variant="secondary"
        disabled={linkUrls(config).length >= MAX_LINKS}
        onClick={() => setLinks([...part.links, { label: '詳しく見る', url: '' }])}
      >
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
}: Pick<KindProps, 'uploads' | 'media' | 'set' | 'errorsAt' | 'onUpload' | 'onUploadMedia'> & {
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
            onChange={(file) => set({ file })}
            onUpload={onUpload}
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
              <Button
                variant="secondary"
                disabled={part.lines.length <= 1}
                onClick={() => setLines(part.lines.filter((_, j) => j !== i))}
              >
                吹き出し {i + 1} を消す
              </Button>
            </div>
          ))}
          <Button
            variant="secondary"
            disabled={part.lines.length >= MAX_LINES}
            onClick={() => setLines([...part.lines, 'こんにちは'])}
          >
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
