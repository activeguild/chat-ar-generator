import { ambientSampleImage, sampleAmbient } from '../ar/ambientSamples';
import { sampleEntrance } from '../ar/entranceSamples';
import { layoutSampleImage, sampleLayout } from '../ar/layoutSamples';
import { sampleLpAccent } from '../ar/lpAccentSamples';
import { lpPartSampleImage, sampleLpPart } from '../ar/lpPartSamples';
import { sampleMotion } from '../ar/motionSamples';
import { patternSampleImage, samplePattern } from '../ar/patternSamples';
import { photoFrameSampleImage, samplePhotoFrame } from '../ar/photoFrameSamples';
import { presetSampleImage, samplePreset } from '../ar/presetSamples';
import { sampleSeason, seasonSampleImage, seasonSettings } from '../ar/seasonSamples';
import { sampleShape, shapeSampleImage } from '../ar/shapeSamples';
import { sampleSound, sampleTapSound } from '../ar/soundSamples';
import { sampleTap } from '../ar/tapSamples';
import type { Lp } from '../ar360/config';
import { LOOK_EDIT_RULE, sampleTheme, themeBackground } from '../ar360/lpThemes';
import { SCENE_IDS } from '../ar360/scenes';
import { sampleFoundLight } from '../imageTracking/foundLightSamples';
import { TAP_DEFAULT_COLORS } from '../imageTracking/presets';
import type { Question, QuestionOption, QuestionPart, UploadPurpose } from '../projects/types';

// @a2ui/web_core の basic カタログ（v1.0）の ID。画面側は同じカタログで描画する
export const BASIC_CATALOG_ID = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';

/** basic カタログに見本つきの選択肢（SampleChoices）を足した、この画面だけのカタログの ID */
export const SAMPLE_CHOICES_CATALOG_ID =
  'https://github.com/activeguild/chat-ar-generator/a2ui/sample-choices/v1';

const sceneIds: readonly string[] = SCENE_IDS;

/** 選択肢の値が指す見本の画像（型・景色・置く物の形・周囲の演出・LP の背景の模様・写真の枠・並べ方・季節・行事・LP の部品）。無ければ undefined */
function sampleImage(value: string): string | undefined {
  const preset = samplePreset(value);
  if (preset !== undefined) return presetSampleImage(preset);
  if (sceneIds.includes(value)) return `/scenes/${value}.jpg`;
  const shape = sampleShape(value);
  if (shape !== undefined) return shapeSampleImage(shape);
  const ambient = sampleAmbient(value);
  if (ambient !== undefined) return ambientSampleImage(ambient);
  const pattern = samplePattern(value);
  if (pattern !== undefined) return patternSampleImage(pattern);
  const frame = samplePhotoFrame(value);
  if (frame !== undefined) return photoFrameSampleImage(frame);
  const layout = sampleLayout(value);
  if (layout !== undefined) return layoutSampleImage(layout);
  const season = sampleSeason(value);
  if (season !== undefined) return seasonSampleImage(season);
  const part = sampleLpPart(value);
  return part === undefined ? undefined : lpPartSampleImage(part);
}

/** LP の見た目のセットの見本。background は CSS の値 */
export type LookSample = Pick<
  Lp,
  'textColor' | 'buttonColor' | 'buttonTextColor' | 'font' | 'buttonRadius'
> & { background: string };

/** 選択肢の値が指す見た目のセットの見本。無ければ undefined */
function sampleLook(value: string): LookSample | undefined {
  const theme = sampleTheme(value);
  return theme && { ...theme.look, background: themeBackground(theme) };
}

/** 見本を付ける選択肢（値が型・景色・形・周囲の演出・模様・写真の枠・並べ方・季節・行事・LP の部品・見た目のセット・揺れ方・登場のしかた・LP の見出しの飾りと開始ボタンの動き・押したときの演出・見つけたときの光・環境音・押したときの音を指す・色が付いている）があるか（docs/specs/preset-choice-samples.md・look-choice-samples.md・scene-choice-samples.md・shape-choice-samples.md・ambient-choice-samples.md・pattern-choice-samples.md・photo-frame-choice-samples.md・layout-choice-samples.md・season-choice-samples.md・lp-part-choice-samples.md・motion-choice-samples.md・entrance-choice-samples.md・lp-accent-choice-samples.md・tap-choice-samples.md・found-light-choice-samples.md・sound-choice-samples.md・tap-sound-choice-samples.md・color-choice-samples.md の R1） */
const offersSamples = (options: QuestionOption[]) =>
  options.some(
    (o) =>
      sampleImage(o.value) !== undefined ||
      sampleTheme(o.value) !== undefined ||
      sampleMotion(o.value) !== undefined ||
      sampleEntrance(o.value) !== undefined ||
      sampleLpAccent(o.value) !== undefined ||
      sampleTap(o.value) !== undefined ||
      sampleFoundLight(o.value) !== undefined ||
      sampleSound(o.value) !== undefined ||
      sampleTapSound(o.value) !== undefined ||
      o.colors !== undefined,
  );

/** 画像のカードの選択肢。答えると formatAnswer がこのラベルを回答にする */
export const SKIP_IMAGE = { label: '画像を使わない', value: 'skip' } as const;

/**
 * アップロードのカードの「使わない」の選択肢（値は用途によらず SKIP_IMAGE.value）。
 * かざす画像は画像トラッキングに欠かせないので null（出さない。用意できなければチャット欄で伝えてもらう）
 */
export function skipOption(purpose: UploadPurpose): QuestionOption | null {
  if (purpose === 'target') return null;
  if (purpose === 'video') return { label: '動画を使わない', value: SKIP_IMAGE.value };
  if (purpose === 'audio') return { label: '声を使わない', value: SKIP_IMAGE.value };
  return { ...SKIP_IMAGE };
}

export const surfaceIdFor = (question: Question) => `q-${question.id}`;

type Component = { id: string; component: string; [key: string]: unknown };

/** 選択肢と自由記述欄。path はデータモデルの中で回答を入れる場所 */
function answerFields(
  q: Pick<QuestionPart, 'options' | 'multiple' | 'allowText'>,
  suffix: string,
  path: string,
): Component[] {
  const parts: Component[] = [];
  if (q.options.length > 0) {
    parts.push({
      id: `choices${suffix}`,
      component: 'ChoicePicker',
      variant: q.multiple ? 'multipleSelection' : 'mutuallyExclusive',
      displayStyle: 'chips',
      options: q.options,
      value: { '@path': `${path}/choices` },
    });
  }
  if (q.allowText) {
    parts.push({
      id: `free${suffix}`,
      component: 'TextField',
      label: '自由に書く（任意）',
      variant: 'longText',
      value: { '@path': `${path}/text` },
    });
  }
  return parts;
}

/** 値が置ける形を指す選択肢があるか。まとめた質問で見本を出すのは形だけ（docs/specs/first-card-shape-samples.md の R1・R2） */
export const offersShapes = (options: QuestionOption[]) =>
  options.some((o) => sampleShape(o.value) !== undefined);

/** まとめた質問の、形の見本を見て選ぶ選択肢 */
function shapeChoices(
  { options, multiple }: QuestionPart,
  suffix: string,
  path: string,
): Component {
  return {
    id: `choices${suffix}`,
    component: 'SampleChoices',
    options: options.map((o) => {
      const shape = sampleShape(o.value);
      return { ...o, ...(shape && { image: shapeSampleImage(shape) }) };
    }),
    multiple,
    value: { '@path': `${path}/choices` },
  };
}

/** 見本を見て選ぶ質問の選択肢。型・景色・形・周囲の演出・模様・写真の枠・並べ方・季節・行事・LP の部品の選択肢に見本の画像を（360 度の季節・行事には物の色の帯も）、見た目のセットの選択肢にその見た目を、揺れ方・登場のしかた・LP の見出しの飾りと開始ボタンの動き・押したときの演出・見つけたときの光の選択肢に見本を描くための値を、環境音・押したときの音の選択肢に聞くための値を付ける（色はそのまま渡る） */
function sampleChoices({ options, multiple }: Question): Component {
  return {
    id: 'choices',
    component: 'SampleChoices',
    options: options.map((o) => {
      const image = sampleImage(o.value);
      const look = sampleLook(o.value);
      const motion = sampleMotion(o.value);
      const sound = sampleSound(o.value);
      const tapSound = sampleTapSound(o.value);
      const tap = sampleTap(o.value);
      const foundLight = sampleFoundLight(o.value);
      const season = sampleSeason(o.value);
      return {
        ...o,
        ...(image && { image }),
        // 画像トラッキングは、色の変わる部品が無いことがあるので出さない
        ...(season && !season.parts && { colors: [...season.season.colors] }),
        ...(look && { look }),
        ...(motion && { motion }),
        // 同じ spin でも見え方が違うので、前置きの付いた値で動きを決める
        ...(sampleEntrance(o.value) && { entrance: o.value }),
        ...(sampleLpAccent(o.value) && { accent: o.value }),
        ...(tap && { tap: tap.tap, tapFalls: tap.falls }),
        ...(foundLight && { foundLight }),
        ...(sound && { sound }),
        ...(tapSound && { tapSound }),
      };
    }),
    multiple,
    value: { '@path': '/choices' },
  };
}

/** 「送信」より控えめに、A2UI の既定の見た目（枠線つき）にする */
function finishButton(context: Record<string, unknown>): Component[] {
  return [
    { id: 'finishLabel', component: 'Text', text: '残りはお任せで仕上げる' },
    {
      id: 'finish',
      component: 'Button',
      child: 'finishLabel',
      action: { event: { name: 'finish', context } },
    },
  ];
}

/** まとめた質問の部品。質問ごとに見出し・質問文・回答欄を 1 つの列にし、区切り線を挟む */
function bundleComponents(parts: QuestionPart[]): { ids: string[]; components: Component[] } {
  const ids: string[] = [];
  const components: Component[] = [];
  parts.forEach((part, i) => {
    if (i > 0) {
      ids.push(`divider${i}`);
      components.push({ id: `divider${i}`, component: 'Divider' });
    }
    const path = `/parts/${i}`;
    const fields = answerFields(part, `${i}`, path).map((field) =>
      field.component === 'ChoicePicker' && offersShapes(part.options)
        ? shapeChoices(part, `${i}`, path)
        : field,
    );
    ids.push(`part${i}`);
    components.push(
      {
        id: `part${i}`,
        component: 'Column',
        children: [`label${i}`, `text${i}`, ...fields.map((f) => f.id)],
      },
      { id: `label${i}`, component: 'Text', variant: 'caption', text: part.label },
      { id: `text${i}`, component: 'Text', text: part.text },
      ...fields,
    );
  });
  return { ids, components };
}

/**
 * 質問を A2UI v1.0 のメッセージ（サーフェスの作成・部品・データ）にする。
 * finishable なら「残りはお任せで仕上げる」も出す（docs/specs/chat-leave-rest.md）
 */
export function buildQuestionMessages(question: Question, finishable = false) {
  const surfaceId = surfaceIdFor(question);
  const lead: Component = { id: 'text', component: 'Text', text: question.text };
  const { parts } = question;
  const sampled =
    parts === undefined
      ? offersSamples(question.options)
      : parts.some((part) => offersShapes(part.options));
  let body: { ids: string[]; components: Component[] };
  let context: Record<string, unknown>;
  let data: Record<string, unknown>;
  if (parts !== undefined) {
    body = bundleComponents(parts);
    context = { questionId: question.id, parts: { '@path': '/parts' } };
    data = { parts: parts.map(() => ({ choices: [], text: '' })) };
  } else {
    const fields = answerFields(question, '', '').map((field) =>
      sampled && field.component === 'ChoicePicker' ? sampleChoices(question) : field,
    );
    body = { ids: fields.map((f) => f.id), components: fields };
    context = {
      questionId: question.id,
      choices: { '@path': '/choices' },
      text: { '@path': '/text' },
    };
    data = { choices: [], text: '' };
  }
  const components: Component[] = [
    {
      id: 'root',
      component: 'Column',
      children: ['text', ...body.ids, 'submit', ...(finishable ? ['finish'] : [])],
    },
    lead,
    ...body.components,
    { id: 'submitLabel', component: 'Text', text: '送信' },
    {
      id: 'submit',
      component: 'Button',
      child: 'submitLabel',
      variant: 'primary',
      action: { event: { name: 'answer', context } },
    },
    ...(finishable ? finishButton(context) : []),
  ];
  return [
    {
      version: '1.0' as const,
      createSurface: {
        surfaceId,
        catalogId: sampled ? SAMPLE_CHOICES_CATALOG_ID : BASIC_CATALOG_ID,
      },
    },
    { version: '1.0' as const, updateComponents: { surfaceId, components } },
    { version: '1.0' as const, updateDataModel: { surfaceId, path: '/', value: data } },
  ];
}

export type AnswerPart = { choices: string[]; text: string };
export type Answer = {
  questionId: string;
  choices: string[];
  text: string;
  /** まとめた質問への、質問ごとの回答（1 問の質問では無い） */
  parts?: AnswerPart[];
  /** 「残りはお任せで仕上げる」で送った */
  finish?: true;
};

/** 回答のうち、ユーザーが自由記述欄に打った文（空のものは除く） */
export function typedAnswerTexts(answer: { text: string; parts?: AnswerPart[] }): string[] {
  return [answer.text, ...(answer.parts ?? []).map((p) => p.text)]
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

function answerPartFrom(value: unknown): AnswerPart {
  const { choices, text } = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  return {
    choices: Array.isArray(choices) ? choices.filter((c) => typeof c === 'string') : [],
    text: typeof text === 'string' ? text.trim() : '',
  };
}

/** A2UI の「送信」「残りはお任せで仕上げる」のアクションから回答を取り出す */
export function answerFromAction(action: {
  name: string;
  context: Record<string, unknown>;
}): Answer | null {
  const { questionId, parts } = action.context;
  const finish = action.name === 'finish';
  if ((action.name !== 'answer' && !finish) || typeof questionId !== 'string') return null;
  const answer: Answer = Array.isArray(parts)
    ? { questionId, choices: [], text: '', parts: parts.map(answerPartFrom) }
    : { questionId, ...answerPartFrom(action.context) };
  return finish ? { ...answer, finish } : answer;
}

/** 質問の自由記述の上限（画面の記述欄も同じ） */
export const MAX_ANSWER_TEXT = 2000;

export const ANSWER_MESSAGES = {
  shape: '回答の形が正しくありません',
  empty: '選択肢を選ぶか、自由に書いてください',
  tooLong: '2000 文字以内で書いてください',
} as const;

export type FormattedAnswer = { ok: true; text: string } | { ok: false; error: string };

/** まとめた質問の空欄の回答。Claude にもこの文で渡し、案を任せる */
export const LEFT_TO_CLAUDE = 'お任せ';

/** 1 つの質問への回答を 1 行にする。何も答えていなければ空文字を返す（断るかどうかは呼び出し側が決める） */
function formatPart(
  question: Pick<QuestionPart, 'options' | 'multiple' | 'allowText'>,
  answer: AnswerPart,
): FormattedAnswer {
  const text = answer.text.trim();
  if (text.length > MAX_ANSWER_TEXT) return { ok: false, error: ANSWER_MESSAGES.tooLong };
  const options = answer.choices.map((value) => question.options.find((o) => o.value === value));
  const shapeError =
    options.some((o) => o === undefined) ||
    new Set(answer.choices).size !== answer.choices.length ||
    (!question.multiple && answer.choices.length > 1) ||
    (!question.allowText && text.length > 0);
  if (shapeError) return { ok: false, error: ANSWER_MESSAGES.shape };
  const labels = options.map((o) => o?.label).join('、');
  return { ok: true, text: [labels, text].filter((p) => p.length > 0).join(' / ') };
}

/**
 * 見本を見て選んだ型・景色・形・周囲の演出・模様・写真の枠・並べ方・季節・行事・LP の部品・揺れ方・登場のしかた・LP の見出しの飾りと開始ボタンの動き・押したときの演出・見つけたときの光・環境音・押したときの音・見た目・色を Claude に伝える文（見本の無い選択肢だけなら空）。
 * Claude の書いた選択肢の文とずれていても、選んだ見本のとおりに書き出させる
 */
export function sampleAnswerNote(options: QuestionOption[], choices: string[]): string {
  return (
    presetNote(choices) +
    sceneNote(choices) +
    shapeNote(choices) +
    ambientNote(choices) +
    patternNote(choices) +
    photoFrameNote(choices) +
    layoutNote(choices) +
    seasonNote(choices) +
    lpPartNote(choices) +
    motionNote(choices) +
    entranceNote(choices) +
    lpAccentNote(choices) +
    tapNote(choices) +
    foundLightNote(choices) +
    soundNote(choices) +
    tapSoundNote(choices) +
    lookNote(choices) +
    colorNote(options, choices)
  );
}

/** 型が決まる前かもしれない答えに、形をいつ使い、型に合わないときにどうするかを添える。「残りはお任せ」（型を聞かずに書き出す）でもぶつからない文にする */
const EARLY_SHAPE_NOTE =
  '\n（この形は、次に書き出すときに使う。この後に型を選んでもらう質問をするなら、選んでもらってから書き出す。画像に重ねる AR で、かざす画像の見方ではその形が見本のように見えないときは、見える形に替えて、替えたことを伝える）';

/**
 * 選んだ見本を Claude に伝える文。まとめた質問では、質問ごとの答えから形だけを見る（docs/specs/first-card-shape-samples.md の R4）。
 * まとめた質問は型を選ぶ前に出る（例から始めて作り直すときは、書き出し済みでも出る）。
 * 作りたいものを書いて始めると、形だけを 1 問で聞くこともあるので、書き出す前（unpublished）の 1 問も同じに扱う
 */
export function answerNote(
  question: Question,
  answer: Pick<Answer, 'choices' | 'parts'>,
  unpublished: boolean,
): string {
  const choices = question.parts
    ? (answer.parts ?? []).flatMap((part) => part.choices)
    : answer.choices;
  const note = question.parts ? shapeNote(choices) : sampleAnswerNote(question.options, choices);
  const early = question.parts !== undefined || unpublished;
  return early && shapeNote(choices) !== '' ? note + EARLY_SHAPE_NOTE : note;
}

function colorNote(options: QuestionOption[], choices: string[]): string {
  const picked = choices.flatMap((value) => {
    const option = options.find((o) => o.value === value);
    return option?.colors === undefined ? [] : [`「${option.label}」= ${option.colors.join('・')}`];
  });
  if (picked.length === 0) return '';
  return `\n（選んだ見本の色: ${picked.join('、')}。ユーザーはこの色を見て選んだので、この色で書き出す。自由に書いた直しがあれば、そこだけは書かれたとおりにする。書き出しの結果で LP の文字が読みにくいと返ってきたら、見本の色はユーザーが指定した色とは扱わず、結果にある直し方で直して、直したことを伝える（ユーザーが会話で話した色・編集画面で選んだ色が見本に入っていれば、その色だけは変えない）。色コードはユーザーに見せない）`;
}

function presetNote(choices: string[]): string {
  const presets = choices.map(samplePreset).filter((id) => id !== undefined);
  if (presets.length === 0) return '';
  return `\n（選んだ見本のプリセットの値: ${presets.join('、')}。ユーザーはこのプリセットの見本の絵を見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵に出ている物・色・景色・文字は例なので、この絵からは決めない。プリセットの値はユーザーに見せない）`;
}

function sceneNote(choices: string[]): string {
  const scenes = choices.filter((value) => sceneIds.includes(value));
  if (scenes.length === 0) return '';
  return `\n（選んだ見本の景色の id: ${scenes.join('、')}。ユーザーはこの id の見本の絵を見て選んだので、選択肢の文より id を優先する。id はユーザーに見せない）`;
}

function shapeNote(choices: string[]): string {
  const shapes = choices.map(sampleShape).filter((shape) => shape !== undefined);
  if (shapes.length === 0) return '';
  return `\n（選んだ見本の形の shape: ${shapes.join('、')}。ユーザーはこの形の見本の絵を見て選んだので、選択肢の文よりこの shape を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵の色は例なので、この絵からは色を決めない。shape の値はユーザーに見せない）`;
}

function ambientNote(choices: string[]): string {
  const types = choices.map(sampleAmbient).filter((type) => type !== undefined);
  if (types.length === 0) return '';
  return `\n（選んだ見本の周囲の演出の type: ${types.join('、')}。ユーザーはこの演出の見本の絵を見て選んだので、選択肢の文よりこの type を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵の色・量・景色は例なので、この絵からは決めない。type の値はユーザーに見せない）`;
}

function patternNote(choices: string[]): string {
  const patterns = choices.map(samplePattern).filter((pattern) => pattern !== undefined);
  if (patterns.length === 0) return '';
  return `\n（選んだ見本の LP の背景の模様の lp.pattern: ${patterns.join('、')}。ユーザーはこの模様の見本の絵を見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵の色と濃さは例で、本物はボタンの色でもっとうすく敷かれるので、この絵に合わせて LP の色を変えない。lp.pattern の値はユーザーに見せない）`;
}

function photoFrameNote(choices: string[]): string {
  const frames = choices.map(samplePhotoFrame).filter((frame) => frame !== undefined);
  if (frames.length === 0) return '';
  return `\n（選んだ見本の写真の枠の ui.photoFrame: ${frames.join('、')}。ユーザーはこの枠の見本の絵を見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵の写真は例なので、この絵に合わせて景色や置く物を変えない。color のふちは、見本の青ではなく LP の開始ボタンの色になるので、この絵に合わせて LP の色も変えない。撮影ボタンが無ければ、一緒に付けて書き出す。ui.photoFrame の値はユーザーに見せない）`;
}

function layoutNote(choices: string[]): string {
  const layouts = choices.map(sampleLayout).filter((layout) => layout !== undefined);
  if (layouts.length === 0) return '';
  return `\n（選んだ見本の並べ方の layout.type: ${layouts.join('、')}。ユーザーはこの並べ方の見本の絵を見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵の物の数・形・色・高さ・距離・広がりは例なので、この絵に合わせて置く物・景色・LP を変えない。layout.type の値はユーザーに見せない）`;
}

function seasonNote(choices: string[]): string {
  const [picked] = choices.flatMap((value) => sampleSeason(value) ?? []);
  if (picked === undefined) return '';
  return `\n（選んだ見本の季節・行事のセット: ${JSON.stringify(seasonSettings(picked))}。ユーザーはこのセットの見本の絵を見て選んだので、選択肢の文よりこの値を優先し、「季節・行事のセット」の当て方のとおりに書き出す。環境音も流れることは、質問の画面で伝えてある。自由に書いた直しがあれば、そこだけは書かれたとおりにする。値と色コードはユーザーに見せない）`;
}

function lpPartNote(choices: string[]): string {
  const parts = choices.map(sampleLpPart).filter((type) => type !== undefined);
  if (parts.length === 0) return '';
  return `\n（選んだ見本の LP の部品の lp.blocks[].type: ${parts.join('、')}。ユーザーはこの部品の見本の絵を見て選んだので、選択肢の文よりこの値を優先し、いまの LP に足す。置く場所・中身の書き方・いまの部品と内容が重なるときの扱いは、いつもの、その部品の決まりのとおりにする。足すと部品が 12 個を超えるときと、中身に要ることをユーザーがまだ話していないときは、書き出す前に聞く（勝手に減らさない・作らない）。残りを任されて聞けないときは、12 個に収まり、中身のそろっている部品だけを足し、見送った部品と、どうすれば足せるかを伝える。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵の文・写真・日時・値段・色は例なので、LP に写さない。lp.blocks[].type の値はユーザーに見せない）`;
}

function motionNote(choices: string[]): string {
  const motions = choices.map(sampleMotion).filter((motion) => motion !== undefined);
  if (motions.length === 0) return '';
  return `\n（選んだ見本の揺れ方の motion: ${motions.join('、')}。ユーザーはこの揺れ方の見本が動くのを見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。質問で揺れ方を選ぶ相手にした物だけに付け、ほかの物の揺れ方は変えない（付けてある motion は、同じ値を書く）。見本の形・色・動く幅・速さは例なので、物の形・色・大きさ・場所・自転・周りを回る動きは変えない。motion の値はユーザーに見せない）`;
}

function entranceNote(choices: string[]): string {
  const [picked] = choices.flatMap((value) => sampleEntrance(value) ?? []);
  if (picked === undefined) return '';
  const { field, entrance } = picked;
  const others =
    field === 'parts[].appear'
      ? `質問で登場の仕方を選ぶ相手にした部品だけに付け、ほかの部品の appear と、部品の delay・afterVideo は変えない（1 つの AR で 3 種類になってもよい）。${
          entrance === 'stand'
            ? 'stand を付けた部品が前後に近く並ぶときだけは、手前から順に出るように、その部品の delay を直す。'
            : ''
        }`
      : '';
  return `\n（選んだ見本の登場のしかたの ${field}: ${entrance}。ユーザーはこの登場の見本が動くのを見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。${others}見本の形・色・動く高さ・速さは例なので、物の形・色・大きさ・場所・出た後の動きは変えない。${field} の値はユーザーに見せない）`;
}

function lpAccentNote(choices: string[]): string {
  const [picked] = choices.flatMap((value) => sampleLpAccent(value) ?? []);
  if (picked === undefined) return '';
  const { field, accent } = picked;
  return `\n（選んだ見本の ${field}: ${accent}。ユーザーはこの見本を見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の文字と色は例なので、この見本に合わせて LP の文や色を変えない。${field} の値はユーザーに見せない）`;
}

// 編集画面で種類を選ぶだけで入る色。ユーザーが選んだ色と、設定からは見分けられない
const TAP_DEFAULTS = Object.values(TAP_DEFAULT_COLORS)
  .map((colors) => colors.join('・'))
  .join('、');

function tapNote(choices: string[]): string {
  const [picked] = choices.flatMap((value) => sampleTap(value) ?? []);
  if (picked === undefined) return '';
  const { field, tap, falls } = picked;
  const colors =
    falls && tap !== 'none'
      ? `粒の色（features.tap.colors）は、色を話していればその色にする。話していなければ、いまの演出の色を変えずに使い、かざす画像の上で見えにくければそのことを伝える。ただし、いまの演出が無いときと、いまの色が種類を選んだだけで入る既定の色（${TAP_DEFAULTS}）のままのときは、かざす画像の上で見え、選んだ種類に合う色に決め直す。`
      : '';
  return `\n（選んだ見本の ${field}: ${tap}。ユーザーはこの見本が動くのを見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の色・粒の量・速さは例なので、物の形・色・場所は変えない。${colors}押したときの音（features.tapSound）は、会話で頼まれた・同意された変更のほかは変えない。${field} の値はユーザーに見せない）`;
}

function foundLightNote(choices: string[]): string {
  const lights = choices.map(sampleFoundLight).filter((light) => light !== undefined);
  if (lights.length === 0) return '';
  return `\n（選んだ見本の features.foundLight: ${lights.join('、')}。ユーザーはこの見本が動くのを見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵と色は例なので、かざす画像・部品・LP の色は変えない。features.foundLight の値はユーザーに見せない）`;
}

function soundNote(choices: string[]): string {
  const sounds = choices.map(sampleSound).filter((sound) => sound !== undefined);
  if (sounds.length === 0) return '';
  return `\n（選んだ環境音の features.ambientSound: ${sounds.join('、')}。ユーザーはこの音を付けることに同意していて、その場で聞いて選べたので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。音のボタンが無ければ、ui.sound も一緒に付けて書き出す。景色は変えない。features.ambientSound の値はユーザーに見せない）`;
}

function tapSoundNote(choices: string[]): string {
  const sounds = choices.map(sampleTapSound).filter((sound) => sound !== undefined);
  if (sounds.length === 0) return '';
  return `\n（選んだ押したときの音の features.tapSound: ${sounds.join('、')}。ユーザーはこの音をその場で聞いて選べたので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。押したときの演出（features.tap）と音のボタン（ui.sound）は、会話で頼まれた・同意された変更のほかは変えない。features.tapSound の値はユーザーに見せない）`;
}

function lookNote(choices: string[]): string {
  const looks = choices.flatMap((value) => sampleTheme(value)?.look ?? []);
  if (looks.length === 0) return '';
  return `\n（選んだ見本の LP の見た目: ${looks.map((look) => JSON.stringify(look)).join('、')}。ユーザーはこの見た目の見本を見て選んだので、選択肢の文よりこの値を優先し、lp のこの 6 つの項目をこのとおりに書き出す。部品・揃え・縦の位置は変えない。${LOOK_EDIT_RULE}。見本の中の文字は例。値と色コードはユーザーに見せない）`;
}

/** まとめた質問への回答を「見出し: 答え」の行にする。空欄は「お任せ」、全部空欄なら断る */
function formatBundle(
  parts: QuestionPart[],
  answer: Pick<Answer, 'choices' | 'text' | 'parts'>,
): FormattedAnswer {
  const given = answer.parts;
  if (
    given === undefined ||
    given.length !== parts.length ||
    answer.choices.length > 0 ||
    answer.text.length > 0
  ) {
    return { ok: false, error: ANSWER_MESSAGES.shape };
  }
  const texts: string[] = [];
  for (const [i, part] of parts.entries()) {
    const result = formatPart(part, given[i] as AnswerPart);
    if (!result.ok) return result;
    // 1 つの質問の答えは 1 行にする（記述や選択肢の文言の改行を残すと、続きの行がどの質問の答えか分からなくなる）。
    // 長さの上限は送られた記述で見るため、formatPart の後で置き換える
    texts.push(result.text.replace(/\s*[\r\n]+\s*/g, ' '));
  }
  if (texts.every((t) => t.length === 0)) return { ok: false, error: ANSWER_MESSAGES.empty };
  const lines = parts.map((part, i) => `${part.label}: ${texts[i] || LEFT_TO_CLAUDE}`);
  return { ok: true, text: lines.join('\n') };
}

/**
 * 回答を人が読める形にする（チャットの吹き出しと Claude への返答に使う）。1 問の質問は 1 行、まとめた質問は質問ごとに 1 行。
 * 画面からは送れない形（質問に無い選択肢・単一選択への複数の選択・自由記述できない質問への記述・質問の数と合わない回答）は断る
 */
export function formatAnswer(
  question: Question,
  answer: Pick<Answer, 'choices' | 'text' | 'parts'>,
): FormattedAnswer {
  if (question.parts !== undefined) return formatBundle(question.parts, answer);
  if (answer.parts !== undefined) return { ok: false, error: ANSWER_MESSAGES.shape };
  const result = formatPart(question, answer);
  if (result.ok && result.text.length === 0) return { ok: false, error: ANSWER_MESSAGES.empty };
  return result;
}
