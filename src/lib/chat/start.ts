import { type ArConfig, isImageTracking } from '../ar/config';
import type { ImageTrackingConfig } from '../imageTracking/config';
import type { ProjectRecord } from '../projects/store';
import type { TurnInput } from './agent';
import { isEditBubble } from './edit';
import { LEGACY_START_MESSAGES, START_MESSAGE } from './prompt';
import { isSampleTarget } from './sampleTarget';
import { SET_AR_CONFIG, SET_IMAGE_TRACKING_CONFIG } from './tools';

/** 例から始めたプロジェクトの、会話の先頭の吹き出し */
export function exampleBubble(title: string): string {
  return `例「${title}」から始めます`;
}

const EXAMPLE_BUBBLE = /^例「.+」から始めます$/;

const EXAMPLE_START = 'ユーザーは用途別の例';

/** 前に作った AR を元に始めたプロジェクトの、会話の先頭の吹き出し */
export function copyBubble(title: string): string {
  return `「${title}」を元に、新しい AR を作ります`;
}

const COPY_BUBBLE = /^「.+」を元に、新しい AR を作ります$/s;

const COPY_START = 'ユーザーは前に作った AR';

type SampleNotes = {
  /** 見本の絵であることの説明 */
  note: string;
  /** 最初の 1 枚に入れる差し替えの質問 */
  question: string;
  /** 答えを受けた差し替えの手順 */
  swap: string;
};

/** かざす画像が例に付いていた見本のままのときに伝えること。見本の絵のまま配ると、ユーザーのポスターでは動かない */
function sampleNotes({ target }: ImageTrackingConfig): SampleNotes {
  // 設定ごと書き写されると見本のための true が残るので、値の由来も伝える（省いたときは showOnPc.ts が外す）
  const onPc = target.showOnPc
    ? '。target.showOnPc が true なのは見本を試せるようにするためなので、自分の画像に替えるときは target.showOnPc に false を書き、PC で見た人にも試してもらいたいと答えたときに true にする'
    : '';
  return {
    note: `かざす画像（${target.file}）は見本の絵で、ユーザーの物ではありません。見本のままでも試せますが、自分のポスターなどで使うには差し替えが要ります。`,
    question:
      '見出し「かざす画像」（自分のポスター・メニュー・カードなどの画像に替えるか、まずは見本のまま試すか）、',
    swap: `自分の画像に替えると答えたら、ask_user を image: true・purpose: "target" で呼んで画像を頼み、届いた画像を target.file に使う。部品は、新しい絵に合わない置き場所だけを直し、文字は変えない（変える言葉は、文字の質問の答えに従う）${onPc}。見本のままなら target はいまの設定のまま書く`,
  };
}

/**
 * 例から始めたことを Claude に伝える文（docs/specs/start-from-example.md・start-from-image-example.md）。
 * 版が 1 より進んでいれば、Claude に伝わる前に編集画面で直している（設定のタイトルは例の名前とは限らない）
 */
export function exampleMessage(config: ArConfig, version: number): string {
  const edited = version > 1;
  const begin = edited
    ? `${EXAMPLE_START}を選んで AR を作り始め、そのあと編集画面で自分で直しました。`
    : `${EXAMPLE_START}「${config.title}」を選んで AR を作り始めました。`;
  const note = edited
    ? 'これは出発点の見本に、ユーザーが手で直した所が混ざっているものです。手で直した所が分からないので、変えたいと言われた所だけを変えてください。'
    : 'これは出発点の見本で、文言・色・置く物はユーザーが決めたものではありません。これをユーザー自身のものに変えていきます。';
  const sample = isImageTracking(config) ? sampleNotes(config) : null;
  const count = sample === null ? 3 : 4;
  const steps =
    sample === null
      ? `2. 答えに合わせて ${SET_AR_CONFIG} で書き出し直し、`
      : `2. ${sample.swap}\n3. 答えに合わせて ${SET_IMAGE_TRACKING_CONFIG} で書き出し直し、`;
  const rest =
    sample === null
      ? 'その後は「360 度の進め方」の 4 から、まだ決まっていない項目だけを確かめてください。'
      : 'その後は「画像トラッキングの進め方」のとおり、まだ決まっていない項目だけを確かめてください。';
  return (
    `${begin}書き出しは済んでいて（バージョン ${version}）、ユーザーの画面のプレビューに出ています。\n` +
    `いまの設定:\n${JSON.stringify(config)}\n` +
    `${note}${sample?.note ?? ''}最初のまとめた 4 問とプリセットの提案はせず、次のように進めてください。\n` +
    `1. 例ができていることを 1 文で伝え、ask_user の questions で次の ${count} 問をまとめて聞く: 見出し「使う場面」（どこで・だれに見せるか）、${sample?.question ?? ''}見出し「載せる言葉」（お店・会社・イベントの名前や伝えたいこと。選択肢は出さず自由記述だけにする）、見出し「変えたい所」（色・雰囲気、置く物、機能、このままでよい、など。複数選択）\n` +
    `${steps}ask_user で「これでよいか・どこを変えたいか」を確認する。変えたいと言われていない所は、いまの設定のまま書く。空欄の質問は「お任せ」なので、いまの設定を残す\n` +
    `${rest}例とまったく違うものを作りたいと言われたら、「進め方（共通）」の 1 から始め直してかまいません。`
  );
}

const COPY_NOTICE_START = '元の AR は前の作りなので、新しい AR では次のように変わります。';

/** 前の作りで書き出した AR を元にしたとき、元のページと変わる所（versions.ts の note）を会話に出す文 */
export function copyNotice(note: string): string {
  return `${COPY_NOTICE_START}${note}`;
}

/**
 * 前に作った AR を元に始めたことを Claude に伝える文（docs/specs/duplicate-project.md）。
 * 版が 1 より進んでいれば、exampleMessage と同じく、伝わる前に編集画面で直している。
 * notice は、元のページと変わる所の知らせ（copyNotice。無ければ空文字）。
 * sampled は、かざす画像が例に付いていた見本のままか
 */
export function copyMessage(
  config: ArConfig,
  version: number,
  notice = '',
  sampled = false,
): string {
  const edited = version > 1;
  const begin = edited
    ? `${COPY_START} を元に新しい AR を作り始め、そのあと編集画面で自分で直しました。`
    : `${COPY_START}「${config.title}」を元に、新しい AR を作り始めました。`;
  const tool = isImageTracking(config) ? SET_IMAGE_TRACKING_CONFIG : SET_AR_CONFIG;
  const sample = sampled && isImageTracking(config) ? sampleNotes(config) : null;
  const ready =
    notice === ''
      ? '新しい AR ができていることを 1 文で伝え'
      : '新しい AR ができていることと、元の AR から変わった所を短く伝え（写した後にユーザーが直した所は、この文より前に直していても後に直しても、直した後の設定が正しいので伝えない）';
  return (
    `${begin}前の AR はそのまま残っています。前の AR の設定と素材を写し、書き出しは済んでいて（バージョン ${version}）、ユーザーの画面のプレビューに出ています。\n` +
    `いまの設定:\n${JSON.stringify(config)}\n` +
    `${notice === '' ? '' : `${notice}\n`}この中身はユーザーが前に作ったものなので、変えたいと言われた所だけを変えてください。${sample === null ? '' : `ただし、${sample.note}`}最初のまとめた 4 問とプリセットの提案はせず、次のように進めてください。\n` +
    `1. ${ready}、ask_user の questions で次の ${sample === null ? 3 : 4} 問をまとめて聞く: 見出し「使う場面」（今度はどこで・だれに見せるか）、${sample?.question ?? ''}見出し「変える言葉」（店名・商品名・日付など、前と変わる言葉。選択肢は出さず自由記述だけにする）、見出し「変えたい所」（色・雰囲気、置く物、画像、機能、このままでよい、など。複数選択）\n` +
    `${sample === null ? '2' : `2. ${sample.swap}\n3`}. 答えに合わせて ${tool} で書き出し直し、ask_user で「これでよいか・どこを変えたいか」を確認する。変えたいと言われていない所は、いまの設定のまま書く。空欄の質問は「お任せ」なので、いまの設定を残す\n` +
    'まったく違うものを作りたいと言われたら、「進め方（共通）」の 1 から始め直してかまいません。'
  );
}

/** 作りたいものを書いて始めたプロジェクトの、会話の先頭の吹き出し */
export function ideaBubble(idea: string): string {
  return `作りたいもの: ${idea}`;
}

const IDEA_BUBBLE = /^作りたいもの: (.+)$/s;

/**
 * 作りたいものを書いて始めたことを Claude に伝える文（docs/specs/start-from-idea.md）。書いた文は別の発言として続ける。
 * 書いた文が断られたときは、その発言だけを会話から外すので、続きが無くても意味が通る文にする
 */
const IDEA_BEGIN =
  'ユーザーは作りたいものを自分の言葉で書いて、AR を作り始めました。書いた文は、この次に続きます。';

export const IDEA_START =
  `${IDEA_BEGIN}\n` +
  'ユーザーは、足りない所をすべてあなたに任せています。質問や型の提案をせず、この返答で次のように作りきってください。\n' +
  '1. 書いた文に合うプリセットを 1 つ自分で選び、用途・雰囲気・オブジェクト・機能・LP・体験中の画面のうち書いていないことも、用途と体験に合うものにまとめて決めて、1 回で書き出す。書いた文にあった希望（数・色・場面・機能など）は、すべて設定に入れる\n' +
  '2. 店名・日付・期間・場所・料金・景品・URL などの事実は作らず、無くても成り立つ文にする。届いていない画像・動画・声は使わない（動画などの代わりは 3D の形や文字で組む）。先に同意が要る設定（環境音など）は、書いた文で頼まれているときだけ入れる\n' +
  '3. 書き出したら ask_user は呼ばず、何をどう決めたかと、どれも後から変えられることを 2〜3 文で伝えて終える。事実や素材が足りずに入れられなかったものがあれば、何があれば足せるかも伝える\n' +
  '質問してよいのは、書いた文が、ポスター・チラシ・商品のパッケージなど決めた画像にカメラをかざす AR を求めているときの、かざす画像だけです。書き出す前に ask_user を image: true・purpose: "target" で 1 回だけ呼んで頼み、届いたら、動画やリンクの URL など、ほかの素材・事実は聞かずに上の 1〜3 のとおり作りきる。画像を送る前に質問されたら、文で答えてから、同じカードをもう 1 度だけ出す。画像が無いと言われたら、カードは出さずに 360 度の AR で作りきり、画像があればかざす AR に作り直せると伝える。\n' +
  'ユーザーがチャット欄から画像も添付していたら、添付した画像の用途は聞いてよい。\n' +
  '作りきった後にユーザーが何かを送ったら、この決まりは終わりで、いつもどおり質問してよい。\n' +
  '書いた文が無いとき・何を作りたいか読み取れないとき・使い方などの質問だけのときは、作らずに（質問には短く答えてから）、「進め方（共通）」の 1 の 4 問（用途・雰囲気・オブジェクト・機能）から始めてください。';

type Published = Pick<ProjectRecord, 'config' | 'publishedVersion' | 'timeline' | 'uploads'>;

/** 会話の先頭の吹き出しが、こちらが作ったその形か */
function beganWith(timeline: ProjectRecord['timeline'], bubble: RegExp): boolean {
  const [first] = timeline;
  return first?.kind === 'user' && bubble.test(first.text);
}

/** 作りたいものを書いて始めたプロジェクトの、書いた文（そうでなければ null） */
function ideaOf([first]: ProjectRecord['timeline']): string | null {
  return first?.kind === 'user' ? (IDEA_BUBBLE.exec(first.text)?.[1] ?? null) : null;
}

/** 作りたいものを書いて始めたプロジェクトか */
export const fromIdea = ({ timeline }: Pick<ProjectRecord, 'timeline'>): boolean =>
  ideaOf(timeline) !== null;

/**
 * 会話を始めるときに Claude に送る文（1 つずつ別の発言にする）。
 * 例・前に作った AR から始めたプロジェクトは、開始の前から設定を持っている
 */
export function startTexts({ config, publishedVersion, timeline, uploads }: Published): string[] {
  const idea = ideaOf(timeline);
  if (idea !== null) return [IDEA_START, idea];
  if (config === null) return [START_MESSAGE];
  if (!beganWith(timeline, COPY_BUBBLE)) return [exampleMessage(config, publishedVersion)];
  const [, second] = timeline;
  const noticed = second?.kind === 'notice' && second.text.startsWith(COPY_NOTICE_START);
  const sampled = isImageTracking(config) && isSampleTarget(config, uploads);
  return [copyMessage(config, publishedVersion, noticed ? second.text : '', sampled)];
}

/**
 * 会話がまだ無いうちに、開始の依頼より先に別の送信（文・画像・編集）が来たとき、その前に付ける文（要らなければ null）。
 * 開始の依頼が届かなかった後に「再送」を押さずに続けると、Claude が例の設定や書いた文を知らないまま進めてしまうため
 */
export function missedStart(record: Published, input: TurnInput, begun: boolean): string[] | null {
  if (begun || input.kind === 'start' || input.kind === 'retry') return null;
  // 編集の確定・前の内容に戻したときは、record がその後の設定になっている。その知らせが続くので、ここでは前を伝える
  const source: Published =
    input.kind === 'edit' || input.kind === 'restore'
      ? { ...record, config: input.before, publishedVersion: input.version - 1 }
      : record;
  return source.config === null && ideaOf(source.timeline) === null ? null : startTexts(source);
}

/** Claude が依頼を断ったときに会話に出す文 */
export const REFUSAL_MESSAGE = 'この依頼には応えられませんでした。内容を変えて送ってください';

/**
 * 例・前に作った AR・書いた文から始めたことが Claude に伝わったと言えるか（どちらでもなければ、伝えることが無いので true）。
 * Claude Code は未ログインなどの失敗でも会話の ID を返すので、ID ではなく、Claude が一度でも答えたか・書き出したかで見る
 */
export function heardStart({
  timeline,
  publishedVersion,
}: Pick<ProjectRecord, 'timeline' | 'publishedVersion'>): boolean {
  const idea = ideaOf(timeline) !== null;
  if (!idea && !beganWith(timeline, EXAMPLE_BUBBLE) && !beganWith(timeline, COPY_BUBBLE)) {
    return true;
  }
  if (timeline.some((item) => item.kind === 'assistant' || item.kind === 'question')) return true;
  // 断ったのも、書いた文を読んだ返答。次の送信にまた付けると、同じ理由で断られ続ける
  if (idea && timeline.some((t) => t.kind === 'error' && t.text === REFUSAL_MESSAGE)) return true;
  // 文を出さずに書き出しだけをした回もある。最初の書き出し（1。書いた文から始めたときは無い）と、手の編集・前の内容に戻した分より版が進んでいれば、Claude が書き出している
  const edits = timeline.filter((item) => item.kind === 'user' && isEditBubble(item.text));
  return publishedVersion > (idea ? 0 : 1) + edits.length;
}

/**
 * この送信で、書いた文から質問せずに作りきるか。record は送信を入れる前のプロジェクト。
 * まだ伝わっていない書いた文を伝えるときと、作りきる返答がまだ書き出していない（かざす画像を待っている・失敗した・
 * 断られた・文だけで終わった）ときの続き。最初の 4 問のカードが出ていれば、答えた後はいつもどおり質問する
 */
export function makesFromIdea(
  record: Pick<
    ProjectRecord,
    'config' | 'timeline' | 'publishedVersion' | 'finishing' | 'pendingQuestion'
  >,
  input: TurnInput,
): boolean {
  if (input.kind !== 'start' && input.kind !== 'text') {
    // チャット欄から添付した画像（questionId が null）は、用途を聞いてから使う
    if (input.kind !== 'upload' || input.questionId === null) return false;
  }
  const { config, finishing, pendingQuestion } = record;
  const unmade = pendingQuestion === null || pendingQuestion.purpose === 'target';
  if (finishing === true && config === null && unmade) return true;
  // 知らせは、添付したまま届いていない画像。用途を聞いてから使うので、質問できるようにする
  const attached = record.timeline.some((item) => item.kind === 'notice');
  return fromIdea(record) && !heardStart(record) && !attached;
}

/** 開始の文としてこちらが作った文か（断られた送信を外すとき、こちらが作った文として残す） */
export function isStartMessage(text: string): boolean {
  return (
    text === START_MESSAGE ||
    LEGACY_START_MESSAGES.includes(text) ||
    text.startsWith(IDEA_BEGIN) ||
    text.startsWith(EXAMPLE_START) ||
    text.startsWith(COPY_START)
  );
}

/** まだ一度も Claude に送っていないか。例・前に作った AR・書いた文から始めたプロジェクトは、書き出しや吹き出しがあっても開始の前 */
export function awaitingStart(
  record: Pick<ProjectRecord, 'history' | 'sessionId' | 'retryPrompt'>,
): boolean {
  return record.history.length === 0 && record.sessionId === null && record.retryPrompt === null;
}
