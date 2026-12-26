import { ArrowDown, ArrowLeftRight, ArrowUp, ImageOff, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { type ArConfig, isImageTracking } from '../../lib/ar/config';
import { buttonMotionSample, headingMarkSample } from '../../lib/ar/lpAccentSamples';
import { patternSampleImage } from '../../lib/ar/patternSamples';
import {
  clearShare,
  type Lp,
  type LpBlock,
  lpMoves,
  MAX_FAQ,
  MAX_LINEUP,
  MAX_LOGOS,
  MAX_OVERVIEW,
  MAX_PHOTOS,
  MAX_PLANS,
  MAX_STATS,
  MAX_STEPS,
  MAX_VOICES,
  MIN_LOGOS,
  MIN_PHOTOS,
  MIN_PLANS,
  MIN_STEPS,
  type StepIcon,
  takesLpPattern,
} from '../../lib/ar360/config';
import { errorsFor, PANORAMA_LP_NAMES, switchLpBackground } from '../../lib/ar360/editing';
import { LP_IMAGE_LIMITS, withinLimits } from '../../lib/ar360/images';
import {
  type HardToRead,
  hardToRead,
  patternHurts,
  textProblem,
} from '../../lib/ar360/readability';
import type { ImagePurpose, UploadedImage } from '../../lib/projects/types';
import { inheritKey, itemKey } from '../../lib/ui/itemKey';
import { Button } from '../Button/Button';
import {
  CheckField,
  ColorField,
  DateTimeField,
  FieldGroup,
  NumberField,
  SelectField,
  TextField,
} from '../EditFields/EditFields';
import { IconButton } from '../IconButton/IconButton';
import { type CutOut, ImagePicker, useCuts } from '../ImagePicker/ImagePicker';
import { KeepHeight } from '../KeepHeight/KeepHeight';
import { LogoThemePicker } from '../LogoThemePicker/LogoThemePicker';
import { BLOCK_NAMES } from '../LpLayers/LpLayers';
import { LpThemePicker } from '../LpThemePicker/LpThemePicker';
import { SamplePicker } from '../SamplePicker/SamplePicker';
import styles from './LpInspector.module.scss';

type Props = {
  projectId: string;
  config: ArConfig;
  uploads: UploadedImage[];
  /** 編集中の設定の誤り（draftErrors） */
  errors: string[];
  /** 選んでいる部品。null なら全体の見た目を出す */
  selected: number | null;
  /** separate なら、続けて直しても「元に戻す」の別の 1 回分にする */
  onChange: (config: ArConfig, separate?: boolean) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
  onCutOut: CutOut;
};

const SIZES = [
  { value: 'small', label: '小' },
  { value: 'medium', label: '中' },
  { value: 'large', label: '大' },
] as const;
const PATTERN_NAMES = [
  { value: 'none', label: 'なし' },
  { value: 'dots', label: '水玉' },
  { value: 'stripes', label: 'しま' },
  { value: 'check', label: '市松' },
  { value: 'waves', label: '青海波' },
  { value: 'asanoha', label: '麻の葉' },
  { value: 'stars', label: '星' },
  { value: 'hearts', label: 'ハート' },
  { value: 'confetti', label: '紙吹雪' },
] as const;
const PATTERNS = PATTERN_NAMES.map((option) =>
  option.value === 'none'
    ? { ...option, blank: true as const }
    : { ...option, image: patternSampleImage(option.value) },
);
const HEADING_MARKS = (
  [
    { value: 'none', label: 'なし' },
    { value: 'marker', label: '蛍光ペン' },
    { value: 'underline', label: '短い下線' },
    { value: 'rays', label: '両わきの斜め線' },
  ] as const
).map((option) => ({ ...option, accent: headingMarkSample(option.value) }));
const BUTTON_MOTIONS = (
  [
    { value: 'none', label: '動きなし' },
    { value: 'ripple', label: '輪が広がる' },
    { value: 'shine', label: '光が横切る' },
  ] as const
).map((option) => ({ ...option, accent: buttonMotionSample(option.value) }));
// ぼかして敷くのは、360 度では背景、画像トラッキングではかざす画像（R13）
const backgrounds = (imageTracking: boolean) =>
  [
    { value: 'solid', label: '単色' },
    { value: 'gradient', label: 'グラデーション' },
    ...(imageTracking
      ? [{ value: 'blurredPanorama', label: 'かざす画像をぼかす' } as const]
      : ([
          { value: 'blurredPanorama', label: PANORAMA_LP_NAMES.blurredPanorama },
          { value: 'turningPanorama', label: PANORAMA_LP_NAMES.turningPanorama },
        ] as const)),
    { value: 'image', label: '画像' },
  ] as const;

/** LP の編集画面の右の設定。選んだ部品の設定、何も選んでいなければ全体の見た目 */
export function LpInspector({
  projectId,
  config,
  uploads,
  errors,
  selected,
  onChange,
  onUpload,
  onCutOut,
}: Props) {
  // 画像の背景に切り替えたいが、使える画像がまだ無い（アップロードを待つ）
  // 切り替えようとしたときの背景を覚え、元に戻すなどで背景が変わったら待つのをやめる
  const [wantImageFor, setWantImageFor] = useState<Lp['background'] | null>(null);
  if (wantImageFor !== null && wantImageFor !== config.lp.background) setWantImageFor(null);
  const wantImageBackground = wantImageFor === config.lp.background;
  const errorsAt = (path: string) => errorsFor(errors, path);
  const { lp } = config;
  const setLp = (patch: Partial<Lp>, separate?: boolean) =>
    onChange({ ...config, lp: { ...lp, ...patch } }, separate);
  const current = selected === null ? undefined : lp.blocks[selected];

  if (current !== undefined && selected !== null) {
    // 複製した部品は元と同じ物なので、中身ではなく位置で比べる
    const shared = isImageTracking(config) ? undefined : clearShare(config);
    const clearShareAt = lp.blocks.findIndex((block) => block === shared);
    return (
      <FieldGroup title={`${selected + 1} 番目: ${BLOCK_NAMES[current.type]}`}>
        <BlockFields
          index={selected}
          block={current}
          errors={(key) => errorsAt(`lp.blocks.${selected}.${key}`)}
          uploads={uploads}
          onChange={(block, separate) =>
            setLp({ blocks: lp.blocks.map((b, i) => (i === selected ? block : b)) }, separate)
          }
          onUpload={onUpload}
          onCutOut={onCutOut}
        />
        {selected === clearShareAt && (
          <p className={styles.note}>
            見つけるゲームのクリアのカードにも、同じ文言のボタンが出ます
          </p>
        )}
      </FieldGroup>
    );
  }

  const background = lp.background;
  const setBackgroundType = (type: Lp['background']['type']) => {
    const next = switchLpBackground(config, type, uploads);
    setWantImageFor(next === null ? background : null);
    if (next !== null) onChange(next);
  };

  // 同じセットを押し直すと設定は変わらず、画像を待ったままになる
  const applyTheme = (next: ArConfig, separate?: boolean) => {
    setWantImageFor(null);
    onChange(next, separate);
  };
  const logo = lp.blocks.find((block) => block.type === 'logo');

  return (
    <>
      {logo !== undefined && (
        <FieldGroup title="ロゴの色に合わせる">
          <LogoThemePicker
            config={config}
            logo={`/ar/${projectId}/${logo.file}`}
            // 白地と淡い色は背景の色しか違わないことがあり、続けて押すと「元に戻す」の 1 回分にまとまってしまう
            onChange={(next) => applyTheme(next, true)}
          />
        </FieldGroup>
      )}
      <FieldGroup title="見た目のセット">
        <LpThemePicker config={config} onChange={applyTheme} />
      </FieldGroup>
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
          options={backgrounds(isImageTracking(config))}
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
        {takesLpPattern(lp) && (
          <SamplePicker
            label="背景の模様"
            value={lp.pattern ?? 'none'}
            options={PATTERNS}
            note="見本の色と濃さは例です。本物はボタンの色で、もっとうすく敷かれます"
            onChange={(pattern, separate) => setLp({ pattern }, separate)}
          />
        )}
        {background.type === 'image' && (
          <ImagePicker
            label="背景の画像"
            purpose="lp"
            uploads={uploads}
            value={background.file}
            onUpload={onUpload}
            onChange={(file) => setLp({ background: { ...background, file } })}
          />
        )}
        {(background.type === 'image' || background.type === 'turningPanorama') && (
          <NumberField
            label="暗さ（0〜0.8）"
            value={background.dim}
            min={0}
            max={0.8}
            step={0.1}
            errors={errorsAt('lp.background.dim')}
            onChange={(dim) => setLp({ background: { ...background, dim } })}
          />
        )}
        {background.type === 'turningPanorama' && (
          <p className={styles.note}>この画面では、景色は止めて見せます</p>
        )}
        {wantImageBackground && (
          <ImagePicker
            label="背景の画像"
            purpose="lp"
            uploads={uploads}
            value={null}
            onUpload={onUpload}
            onChange={(file) => {
              setWantImageFor(null);
              setLp({ background: { type: 'image', file, dim: 0.3 } });
            }}
          />
        )}
        <div>
          <ColorField
            label="文字の色"
            value={lp.textColor}
            errors={errorsAt('lp.textColor')}
            onChange={(textColor) => setLp({ textColor })}
          />
          {/* 模様を替えて知らせが消えると列が縮み、下までスクロールしているときに模様の見本の位置がずれる */}
          <KeepHeight resetKey={JSON.stringify([background, lp.textColor])}>
            <ReadableHint
              problem={textProblem(lp)}
              text="文字"
              ground="背景"
              stop={patternHurts(lp) ? '背景の模様を「なし」にするか、' : ''}
              onFix={(textColor) => setLp({ textColor })}
            />
          </KeepHeight>
        </div>
        <ColorField
          label="ボタンの色"
          value={lp.buttonColor}
          errors={errorsAt('lp.buttonColor')}
          onChange={(buttonColor) => setLp({ buttonColor })}
        />
        <div>
          <ColorField
            label="ボタンの文字の色"
            value={lp.buttonTextColor}
            errors={errorsAt('lp.buttonTextColor')}
            onChange={(buttonTextColor) => setLp({ buttonTextColor })}
          />
          <ReadableHint
            problem={hardToRead(lp.buttonTextColor, [lp.buttonColor])}
            text="ボタンの文字"
            ground="ボタン"
            onFix={(buttonTextColor) => setLp({ buttonTextColor })}
          />
        </div>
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
        <SamplePicker
          label="見出しの飾り"
          value={lp.headingMark ?? 'none'}
          options={HEADING_MARKS}
          note="見本の文字と色は例です。飾りの色は、ボタンの色から決まります"
          onChange={(headingMark, separate) => setLp({ headingMark }, separate)}
        />
        <SelectField
          label="ボタンの角"
          value={lp.buttonRadius}
          options={[
            { value: 'square', label: '四角' },
            { value: 'rounded', label: '角丸' },
            { value: 'pill', label: '丸' },
          ]}
          onChange={(buttonRadius) => setLp({ buttonRadius })}
        />
        <SamplePicker
          label="ボタンの動き"
          value={lp.buttonMotion ?? 'none'}
          options={BUTTON_MOTIONS}
          note="見本の文字と色は例です。動きだけが変わります"
          onChange={(buttonMotion, separate) => setLp({ buttonMotion }, separate)}
        />
        <SelectField
          label="現れ方"
          value={lp.entrance ?? 'none'}
          options={[
            { value: 'none', label: '動きなし' },
            { value: 'fade', label: 'ふわっと現れる' },
            { value: 'rise', label: '下から浮かび上がる' },
          ]}
          onChange={(entrance) => setLp({ entrance })}
        />
        {lpMoves(lp) && (
          <p className={styles.note}>編集画面では動きません。確定した後のプレビューで動きます</p>
        )}
      </FieldGroup>
    </>
  );
}

type HintProps = {
  problem: HardToRead | null;
  text: string;
  ground: string;
  /** 直す色が無いとき、背景の色を変えるほかにできること */
  stop?: string;
  onFix: (color: string) => void;
};

/** 読みにくい色の知らせと、直すボタン（docs/specs/editor-lp-readable.md） */
function ReadableHint({ problem, text, ground, stop = '', onFix }: HintProps) {
  const fix = problem?.fix;
  return (
    // 出たことを読み上げるには、知らせが無い間も枠を置いておく必要がある
    <div className={problem === null ? undefined : styles.hint} aria-live="polite">
      {problem !== null && (
        <p>
          {text}と{ground}の明るさが近く、屋外のスマホなどで読みにくくなります
        </p>
      )}
      {fix === null && (
        <p>
          この背景では、どの文字の色でも読みにくさが残ります。{stop}
          背景（グラデーションは上と下の両方）を、もっと明るい色か暗い色にしてください
        </p>
      )}
      {fix && (
        <Button variant="soft" onClick={() => onFix(fix.color)}>
          {text}を{fix.name}にする
        </Button>
      )}
    </div>
  );
}

const CALLOUT_LOOK_NAMES = [
  { value: 'line', label: '枠線' },
  { value: 'coupon', label: 'クーポン風の破線' },
  { value: 'filled', label: '塗りつぶし' },
] as const;

const COMPARE_SHAPE_NAMES = [
  { value: 'wide', label: '横長' },
  { value: 'square', label: '正方形' },
  { value: 'tall', label: '縦長' },
] as const;

const BADGE_LOOK_NAMES = [
  { value: 'filled', label: '塗りつぶし' },
  { value: 'line', label: '枠線' },
] as const;

function BlockFields({
  index,
  block,
  errors,
  uploads,
  onChange,
  onUpload,
  onCutOut,
}: {
  /** LP の部品の中での位置（0 から） */
  index: number;
  block: LpBlock;
  errors: (key: string) => string[];
  uploads: UploadedImage[];
  onChange: (block: LpBlock, separate?: boolean) => void;
  onUpload: Props['onUpload'];
  onCutOut: CutOut;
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
    case 'note':
      return (
        <TextField
          label="文言（200 文字まで）"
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
    case 'share':
      return (
        <TextField
          label="文言（20 文字まで）"
          value={block.text}
          errors={errors('text')}
          onChange={(text) => onChange({ ...block, text })}
        />
      );
    case 'faq':
      return <FaqFields block={block} errors={errors} onChange={onChange} />;
    case 'overview':
      return <OverviewFields block={block} errors={errors} onChange={onChange} />;
    case 'steps':
      return <StepsFields block={block} errors={errors} onChange={onChange} />;
    case 'callout':
      return (
        <>
          <TextField
            label="見出し（20 文字まで）"
            value={block.title}
            errors={errors('title')}
            onChange={(title) => onChange({ ...block, title })}
          />
          <TextField
            label="文（100 文字まで。空でもよい）"
            multiline
            value={block.text}
            errors={errors('text')}
            onChange={(text) => onChange({ ...block, text })}
          />
          <SelectField
            label="枠の見た目"
            value={block.look}
            options={CALLOUT_LOOK_NAMES}
            onChange={(look) => onChange({ ...block, look })}
          />
        </>
      );
    case 'countdown':
      return (
        <>
          <TextField
            label="見出し（20 文字まで）"
            value={block.label}
            errors={errors('label')}
            onChange={(label) => onChange({ ...block, label })}
          />
          <DateTimeField
            label="日時（日本時間）"
            value={block.at}
            errors={errors('at')}
            onChange={(at) => onChange({ ...block, at })}
          />
          <TextField
            label="過ぎた後の文（40 文字まで）"
            value={block.done}
            errors={errors('done')}
            onChange={(done) => onChange({ ...block, done })}
          />
        </>
      );
    case 'photos':
      return (
        <PictureList
          name="写真"
          counter="枚目"
          pictures={block.photos.map(({ file, caption }) => ({ file, text: caption }))}
          min={MIN_PHOTOS}
          max={MAX_PHOTOS}
          textLabel={(number) => `説明 ${number}（40 文字まで。空でもよい）`}
          textErrors={(i) => errors(`photos.${i}.caption`)}
          uploads={uploads}
          onChange={(photos) =>
            onChange({
              ...block,
              photos: photos.map(({ file, text }) => ({ file, caption: text })),
            })
          }
          onUpload={onUpload}
        />
      );
    case 'logos':
      return (
        <>
          <TextField
            label="見出し（20 文字まで。空でもよい）"
            value={block.title}
            errors={errors('title')}
            onChange={(title) => onChange({ ...block, title })}
          />
          <CheckField
            label="ロゴの後ろに白い地を敷く"
            checked={block.plate}
            onChange={(plate) => onChange({ ...block, plate })}
          />
          <PictureList
            name="ロゴ"
            counter="つ目"
            pictures={block.logos.map(({ file, name }) => ({ file, text: name }))}
            min={MIN_LOGOS}
            max={MAX_LOGOS}
            textLabel={(number) => `名前 ${number}（読み上げ用。30 文字まで。空でもよい）`}
            textErrors={(i) => errors(`logos.${i}.name`)}
            uploads={uploads}
            onChange={(logos, separate) =>
              onChange(
                { ...block, logos: logos.map(({ file, text }) => ({ file, name: text })) },
                separate,
              )
            }
            onUpload={onUpload}
            onCutOut={onCutOut}
          />
        </>
      );
    case 'compare':
      return (
        <CompareFields
          // 写真の欄は送信に失敗した理由を覚えているので、別の部品に持ち越さない
          key={index}
          block={block}
          uploads={uploads}
          errors={errors}
          onChange={onChange}
          onUpload={onUpload}
        />
      );
    case 'stats':
      return <StatsFields block={block} errors={errors} onChange={onChange} />;
    case 'voices':
      return <VoicesFields block={block} errors={errors} onChange={onChange} />;
    case 'schedule':
      return <ScheduleFields block={block} errors={errors} onChange={onChange} />;
    case 'lineup':
      return (
        <LineupFields
          // 複製した一覧は、元と同じ組のオブジェクトを持つ
          key={index}
          block={block}
          uploads={uploads}
          errors={errors}
          onChange={onChange}
          onUpload={onUpload}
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
            onCutOut={onCutOut}
            onChange={(file, separate) => onChange({ ...block, file }, separate)}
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
            onCutOut={onCutOut}
            onChange={(file, separate) => onChange({ ...block, file }, separate)}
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
    case 'divider':
      return <p className={styles.note}>区切り線には設定がありません</p>;
  }
}

type FaqBlock = Extract<LpBlock, { type: 'faq' }>;

function FaqFields({
  block,
  errors,
  onChange,
}: {
  block: FaqBlock;
  errors: (key: string) => string[];
  onChange: (block: FaqBlock) => void;
}) {
  const { questions } = block;
  const set = (index: number, patch: Partial<FaqBlock['questions'][number]>) =>
    onChange({
      ...block,
      questions: questions.map((q, i) => (i === index ? { ...q, ...patch } : q)),
    });
  return (
    <>
      {questions.map(({ question, answer }, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 組に ID が無いため
        <div key={i} className={styles.pair}>
          <TextField
            label={`質問 ${i + 1}（60 文字まで）`}
            value={question}
            errors={errors(`questions.${i}.question`)}
            onChange={(value) => set(i, { question: value })}
          />
          <TextField
            label={`答え ${i + 1}（200 文字まで）`}
            multiline
            value={answer}
            errors={errors(`questions.${i}.answer`)}
            onChange={(value) => set(i, { answer: value })}
          />
          <IconButton
            variant="ghost"
            icon={Trash2}
            label={`${i + 1} つ目の質問を消す`}
            disabled={questions.length <= 1}
            onClick={() => onChange({ ...block, questions: questions.filter((_, k) => k !== i) })}
          />
        </div>
      ))}
      <Button
        variant="soft"
        disabled={questions.length >= MAX_FAQ}
        onClick={() =>
          onChange({ ...block, questions: [...questions, { question: '質問', answer: '答え' }] })
        }
      >
        <Plus size={16} aria-hidden="true" />
        質問を足す
      </Button>
    </>
  );
}

type OverviewBlock = Extract<LpBlock, { type: 'overview' }>;

function OverviewFields({
  block,
  errors,
  onChange,
}: {
  block: OverviewBlock;
  errors: (key: string) => string[];
  onChange: (block: OverviewBlock) => void;
}) {
  const { rows } = block;
  const set = (index: number, patch: Partial<OverviewBlock['rows'][number]>) =>
    onChange({ ...block, rows: rows.map((r, i) => (i === index ? { ...r, ...patch } : r)) });
  return (
    <>
      {rows.map(({ label, value }, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 行に ID が無いため
        <div key={i} className={styles.pair}>
          <TextField
            label={`項目 ${i + 1}（12 文字まで）`}
            value={label}
            errors={errors(`rows.${i}.label`)}
            onChange={(text) => set(i, { label: text })}
          />
          <TextField
            label={`内容 ${i + 1}（100 文字まで）`}
            multiline
            value={value}
            errors={errors(`rows.${i}.value`)}
            onChange={(text) => set(i, { value: text })}
          />
          <IconButton
            variant="ghost"
            icon={Trash2}
            label={`${i + 1} つ目の行を消す`}
            disabled={rows.length <= 1}
            onClick={() => onChange({ ...block, rows: rows.filter((_, k) => k !== i) })}
          />
        </div>
      ))}
      <Button
        variant="soft"
        disabled={rows.length >= MAX_OVERVIEW}
        onClick={() => onChange({ ...block, rows: [...rows, { label: '項目', value: '内容' }] })}
      >
        <Plus size={16} aria-hidden="true" />
        行を足す
      </Button>
    </>
  );
}

type StatsBlock = Extract<LpBlock, { type: 'stats' }>;

function StatsFields({
  block,
  errors,
  onChange,
}: {
  block: StatsBlock;
  errors: (key: string) => string[];
  onChange: (block: StatsBlock) => void;
}) {
  const { figures } = block;
  const set = (index: number, patch: Partial<StatsBlock['figures'][number]>) =>
    onChange({ ...block, figures: figures.map((f, i) => (i === index ? { ...f, ...patch } : f)) });
  return (
    <>
      {figures.map(({ value, label }, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 組に ID が無いため
        <div key={i} className={styles.pair}>
          <TextField
            label={`数字 ${i + 1}（単位も。10 文字まで）`}
            value={value}
            errors={errors(`figures.${i}.value`)}
            onChange={(text) => set(i, { value: text })}
          />
          <TextField
            label={`何の数字か ${i + 1}（16 文字まで）`}
            value={label}
            errors={errors(`figures.${i}.label`)}
            onChange={(text) => set(i, { label: text })}
          />
          <IconButton
            variant="ghost"
            icon={Trash2}
            label={`${i + 1} つ目の数字を消す`}
            disabled={figures.length <= 1}
            onClick={() => onChange({ ...block, figures: figures.filter((_, k) => k !== i) })}
          />
        </div>
      ))}
      <Button
        variant="soft"
        disabled={figures.length >= MAX_STATS}
        onClick={() => onChange({ ...block, figures: [...figures, { value: '0', label: '項目' }] })}
      >
        <Plus size={16} aria-hidden="true" />
        数字を足す
      </Button>
    </>
  );
}

type VoicesBlock = Extract<LpBlock, { type: 'voices' }>;

function VoicesFields({
  block,
  errors,
  onChange,
}: {
  block: VoicesBlock;
  errors: (key: string) => string[];
  onChange: (block: VoicesBlock) => void;
}) {
  const { voices } = block;
  const set = (index: number, patch: Partial<VoicesBlock['voices'][number]>) =>
    onChange({ ...block, voices: voices.map((v, i) => (i === index ? { ...v, ...patch } : v)) });
  return (
    <>
      {voices.map(({ text, by }, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 組に ID が無いため
        <div key={i} className={styles.pair}>
          <TextField
            label={`感想 ${i + 1}（120 文字まで）`}
            multiline
            value={text}
            errors={errors(`voices.${i}.text`)}
            onChange={(value) => set(i, { text: value })}
          />
          <TextField
            label={`話した人 ${i + 1}（20 文字まで。空なら出さない）`}
            value={by}
            errors={errors(`voices.${i}.by`)}
            onChange={(value) => set(i, { by: value })}
          />
          <IconButton
            variant="ghost"
            icon={Trash2}
            label={`${i + 1} つ目の声を消す`}
            disabled={voices.length <= 1}
            onClick={() => onChange({ ...block, voices: voices.filter((_, k) => k !== i) })}
          />
        </div>
      ))}
      <Button
        variant="soft"
        disabled={voices.length >= MAX_VOICES}
        onClick={() => onChange({ ...block, voices: [...voices, { text: '感想', by: '' }] })}
      >
        <Plus size={16} aria-hidden="true" />
        声を足す
      </Button>
    </>
  );
}

type ScheduleBlock = Extract<LpBlock, { type: 'schedule' }>;

function ScheduleFields({
  block,
  errors,
  onChange,
}: {
  block: ScheduleBlock;
  errors: (key: string) => string[];
  onChange: (block: ScheduleBlock) => void;
}) {
  const { plans } = block;
  const set = (index: number, patch: Partial<ScheduleBlock['plans'][number]>) =>
    onChange({ ...block, plans: plans.map((p, i) => (i === index ? { ...p, ...patch } : p)) });
  return (
    <>
      {plans.map(({ time, title, detail }, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 組に ID が無いため
        <div key={i} className={styles.pair}>
          <TextField
            label={`日時 ${i + 1}（20 文字まで）`}
            value={time}
            errors={errors(`plans.${i}.time`)}
            onChange={(value) => set(i, { time: value })}
          />
          <TextField
            label={`名前 ${i + 1}（30 文字まで）`}
            value={title}
            errors={errors(`plans.${i}.title`)}
            onChange={(value) => set(i, { title: value })}
          />
          <TextField
            label={`説明 ${i + 1}（100 文字まで。空なら出さない）`}
            multiline
            value={detail}
            errors={errors(`plans.${i}.detail`)}
            onChange={(value) => set(i, { detail: value })}
          />
          <IconButton
            variant="ghost"
            icon={Trash2}
            label={`${i + 1} つ目の予定を消す`}
            disabled={plans.length <= MIN_PLANS}
            onClick={() => onChange({ ...block, plans: plans.filter((_, k) => k !== i) })}
          />
        </div>
      ))}
      <Button
        variant="soft"
        disabled={plans.length >= MAX_PLANS}
        onClick={() =>
          onChange({ ...block, plans: [...plans, { time: '10:00', title: '予定', detail: '' }] })
        }
      >
        <Plus size={16} aria-hidden="true" />
        予定を足す
      </Button>
    </>
  );
}

type StepsBlock = Extract<LpBlock, { type: 'steps' }>;
type Step = StepsBlock['steps'][number];

const STEP_ICON_OPTIONS = [
  { value: 'none', label: 'なし（番号）' },
  { value: 'phone', label: 'スマホ' },
  { value: 'scan', label: '読み取る' },
  { value: 'camera', label: '撮る' },
  { value: 'search', label: '探す' },
  { value: 'store', label: 'お店' },
  { value: 'pin', label: '場所' },
  { value: 'ticket', label: 'チケット・クーポン' },
  { value: 'gift', label: 'プレゼント' },
  { value: 'stamp', label: 'スタンプ' },
  { value: 'pencil', label: '書く・申し込む' },
  { value: 'mail', label: 'メール' },
  { value: 'calendar', label: '日にち' },
  { value: 'bag', label: '買い物' },
  { value: 'share', label: '広める' },
  { value: 'check', label: '完了' },
] as const satisfies readonly { value: StepIcon | 'none'; label: string }[];

/** 絵を替えた手順。「なし」は、絵を選ぶ前と同じ形（icon を持たない）に戻す */
function withIcon({ icon: _, ...step }: Step, icon: StepIcon | 'none'): Step {
  return icon === 'none' ? step : { ...step, icon };
}

function StepsFields({
  block,
  errors,
  onChange,
}: {
  block: StepsBlock;
  errors: (key: string) => string[];
  onChange: (block: StepsBlock) => void;
}) {
  const { steps } = block;
  const replace = (index: number, step: Step) =>
    onChange({ ...block, steps: steps.map((s, i) => (i === index ? step : s)) });
  return (
    <>
      {steps.map((step, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 手順に ID が無いため
        <div key={i} className={styles.pair}>
          <TextField
            label={`見出し ${i + 1}（20 文字まで）`}
            value={step.title}
            errors={errors(`steps.${i}.title`)}
            onChange={(title) => replace(i, { ...step, title })}
          />
          <TextField
            label={`説明 ${i + 1}（100 文字まで。空でもよい）`}
            multiline
            value={step.detail}
            errors={errors(`steps.${i}.detail`)}
            onChange={(detail) => replace(i, { ...step, detail })}
          />
          <SelectField
            label={`絵 ${i + 1}`}
            value={step.icon ?? 'none'}
            options={STEP_ICON_OPTIONS}
            onChange={(icon) => replace(i, withIcon(step, icon))}
          />
          <IconButton
            variant="ghost"
            icon={Trash2}
            label={`${i + 1} つ目の手順を消す`}
            disabled={steps.length <= MIN_STEPS}
            onClick={() => onChange({ ...block, steps: steps.filter((_, k) => k !== i) })}
          />
        </div>
      ))}
      <Button
        variant="soft"
        disabled={steps.length >= MAX_STEPS}
        onClick={() => onChange({ ...block, steps: [...steps, { title: '手順', detail: '' }] })}
      >
        <Plus size={16} aria-hidden="true" />
        手順を足す
      </Button>
    </>
  );
}

type Picture = { file: string; text: string };

/** 画像と文の組の並び（写真の並び・ロゴの並び） */
function PictureList({
  name,
  counter,
  pictures,
  min,
  max,
  textLabel,
  textErrors,
  uploads,
  onChange,
  onUpload,
  onCutOut,
}: {
  /** 「写真」「ロゴ」 */
  name: string;
  /** 「枚目」「つ目」 */
  counter: string;
  pictures: Picture[];
  min: number;
  max: number;
  textLabel: (number: number) => string;
  textErrors: (index: number) => string[];
  uploads: UploadedImage[];
  onChange: (pictures: Picture[], separate?: boolean) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
  onCutOut?: CutOut;
}) {
  const cutsState = useCuts();
  const latest = uploads.findLast((u) => withinLimits(u, LP_IMAGE_LIMITS))?.file;
  const set = (index: number, patch: Partial<Picture>, separate?: boolean) =>
    onChange(
      pictures.map((p, i) => (i === index ? { ...p, ...patch } : p)),
      separate,
    );
  const move = (from: number, to: number) => {
    const next = [...pictures];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved as Picture);
    onChange(next);
  };
  return (
    <>
      {pictures.map(({ file, text }, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 画像に ID が無く、同じ画像を 2 回置けるため
        <div key={i} className={styles.pair}>
          <ImagePicker
            label={`${name} ${i + 1}`}
            purpose="lp"
            uploads={uploads}
            value={file}
            onUpload={onUpload}
            onCutOut={onCutOut}
            cutsState={cutsState}
            onChange={(next, separate) => set(i, { file: next }, separate)}
          />
          <TextField
            label={textLabel(i + 1)}
            value={text}
            errors={textErrors(i)}
            onChange={(value) => set(i, { text: value })}
          />
          <div className={styles.photoActions}>
            <IconButton
              variant="ghost"
              icon={ArrowUp}
              label={`${i + 1} ${counter}の${name}を前へ`}
              disabled={i === 0}
              onClick={() => move(i, i - 1)}
            />
            <IconButton
              variant="ghost"
              icon={ArrowDown}
              label={`${i + 1} ${counter}の${name}を後ろへ`}
              disabled={i === pictures.length - 1}
              onClick={() => move(i, i + 1)}
            />
            <IconButton
              variant="ghost"
              icon={Trash2}
              label={`${i + 1} ${counter}の${name}を消す`}
              disabled={pictures.length <= min}
              onClick={() => onChange(pictures.filter((_, k) => k !== i))}
            />
          </div>
        </div>
      ))}
      <Button
        variant="soft"
        disabled={pictures.length >= max || latest === undefined}
        onClick={() => onChange([...pictures, { file: latest as string, text: '' }])}
      >
        <Plus size={16} aria-hidden="true" />
        {name}を足す
      </Button>
    </>
  );
}

type CompareBlock = Extract<LpBlock, { type: 'compare' }>;

function CompareFields({
  block,
  uploads,
  errors,
  onChange,
  onUpload,
}: {
  block: CompareBlock;
  uploads: UploadedImage[];
  errors: (key: string) => string[];
  onChange: (block: CompareBlock) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
}) {
  return (
    <>
      <div className={styles.pair}>
        <ImagePicker
          label="左の写真"
          purpose="lp"
          uploads={uploads}
          value={block.before}
          onUpload={onUpload}
          onChange={(before) => onChange({ ...block, before })}
        />
        <TextField
          label="左の名前（10 文字まで。空でもよい）"
          value={block.beforeLabel}
          errors={errors('beforeLabel')}
          onChange={(beforeLabel) => onChange({ ...block, beforeLabel })}
        />
      </div>
      <div className={styles.pair}>
        <ImagePicker
          label="右の写真"
          purpose="lp"
          uploads={uploads}
          value={block.after}
          onUpload={onUpload}
          onChange={(after) => onChange({ ...block, after })}
        />
        <TextField
          label="右の名前（10 文字まで。空でもよい）"
          value={block.afterLabel}
          errors={errors('afterLabel')}
          onChange={(afterLabel) => onChange({ ...block, afterLabel })}
        />
      </div>
      <Button
        variant="soft"
        onClick={() =>
          onChange({
            ...block,
            before: block.after,
            beforeLabel: block.afterLabel,
            after: block.before,
            afterLabel: block.beforeLabel,
          })
        }
      >
        <ArrowLeftRight size={16} aria-hidden="true" />
        左右を入れ替える
      </Button>
      <SelectField
        label="枠の形"
        value={block.shape}
        options={COMPARE_SHAPE_NAMES}
        onChange={(shape) => onChange({ ...block, shape })}
      />
      <TextField
        label="説明（40 文字まで。空でもよい）"
        value={block.caption}
        errors={errors('caption')}
        onChange={(caption) => onChange({ ...block, caption })}
      />
    </>
  );
}

type LineupBlock = Extract<LpBlock, { type: 'lineup' }>;
type LineupEntry = LineupBlock['entries'][number];

/** 文を空にしたら印ごと外す */
function withBadge({ badge, ...entry }: LineupEntry, text: string): LineupEntry {
  return text === '' ? entry : { ...entry, badge: { text, look: badge?.look ?? 'filled' } };
}

/** 印の文があるときだけ出す */
function BadgeLookField({
  index,
  badge,
  onChange,
}: {
  index: number;
  badge: LineupEntry['badge'];
  onChange: (badge: NonNullable<LineupEntry['badge']>) => void;
}) {
  if (!badge) return null;
  return (
    <SelectField
      label={`印の見た目 ${index + 1}`}
      value={badge.look}
      options={BADGE_LOOK_NAMES}
      onChange={(look) => onChange({ ...badge, look })}
    />
  );
}

function LineupFields({
  block,
  uploads,
  errors,
  onChange,
  onUpload,
}: {
  block: LineupBlock;
  uploads: UploadedImage[];
  errors: (key: string) => string[];
  onChange: (block: LineupBlock) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
}) {
  const { entries } = block;
  const replace = (index: number, entry: LineupEntry) => {
    onChange({
      ...block,
      entries: entries.map((e, i) => (i === index ? inheritKey(e, entry) : e)),
    });
  };
  const move = (from: number, to: number) => {
    const next = [...entries];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved as LineupEntry);
    onChange({ ...block, entries: next });
  };
  return (
    <>
      {entries.map((entry, i) => (
        // 行は位置で使い回し、押したボタンのフォーカスを残す
        // biome-ignore lint/suspicious/noArrayIndexKey: 組に ID が無いため
        <div key={i} className={styles.pair}>
          <TextField
            label={`名前 ${i + 1}（30 文字まで）`}
            value={entry.name}
            errors={errors(`entries.${i}.name`)}
            onChange={(name) => replace(i, { ...entry, name })}
          />
          <TextField
            label={`印 ${i + 1}（10 文字まで。空なら出さない）`}
            value={entry.badge?.text ?? ''}
            errors={errors(`entries.${i}.badge.text`)}
            onChange={(text) => replace(i, withBadge(entry, text))}
          />
          <BadgeLookField
            index={i}
            badge={entry.badge}
            onChange={(badge) => replace(i, { ...entry, badge })}
          />
          <TextField
            label={`値段・肩書きなど ${i + 1}（30 文字まで。空でもよい）`}
            value={entry.sub}
            errors={errors(`entries.${i}.sub`)}
            onChange={(sub) => replace(i, { ...entry, sub })}
          />
          <TextField
            label={`説明 ${i + 1}（100 文字まで。空でもよい）`}
            multiline
            value={entry.detail}
            errors={errors(`entries.${i}.detail`)}
            onChange={(detail) => replace(i, { ...entry, detail })}
          />
          <ImagePicker
            key={itemKey(entry)}
            label={`写真 ${i + 1}（無くてもよい）`}
            purpose="lp"
            uploads={uploads}
            value={entry.file || null}
            onUpload={onUpload}
            onChange={(file) => replace(i, { ...entry, file })}
          />
          <div className={styles.photoActions}>
            <IconButton
              variant="ghost"
              icon={ImageOff}
              label={`${i + 1} つ目の写真を外す`}
              disabled={entry.file === ''}
              onClick={() => replace(i, { ...entry, file: '' })}
            />
            <IconButton
              variant="ghost"
              icon={ArrowUp}
              label={`${i + 1} つ目の紹介を前へ`}
              disabled={i === 0}
              onClick={() => move(i, i - 1)}
            />
            <IconButton
              variant="ghost"
              icon={ArrowDown}
              label={`${i + 1} つ目の紹介を後ろへ`}
              disabled={i === entries.length - 1}
              onClick={() => move(i, i + 1)}
            />
            <IconButton
              variant="ghost"
              icon={Trash2}
              label={`${i + 1} つ目の紹介を消す`}
              disabled={entries.length <= 1}
              onClick={() => onChange({ ...block, entries: entries.filter((_, k) => k !== i) })}
            />
          </div>
        </div>
      ))}
      <Button
        variant="soft"
        disabled={entries.length >= MAX_LINEUP}
        onClick={() =>
          onChange({
            ...block,
            entries: [...entries, { file: '', name: '名前', sub: '', detail: '' }],
          })
        }
      >
        <Plus size={16} aria-hidden="true" />
        紹介を足す
      </Button>
    </>
  );
}
