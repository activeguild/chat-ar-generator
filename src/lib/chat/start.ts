import { type ArConfig, isImageTracking } from '../ar/config';
import type { ImageTrackingConfig } from '../imageTracking/config';
import type { ProjectRecord } from '../projects/store';
import type { TurnInput } from './agent';
import { isEditBubble } from './edit';
import { LEGACY_START_MESSAGES, START_MESSAGE } from './prompt';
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

type SampleTarget = {
  /** 見本の絵であることの説明 */
  note: string;
  /** 最初の 1 枚に入れる差し替えの質問 */
  question: string;
  /** 答えを受けた差し替えの手順 */
  swap: string;
};

/** かざす画像が例に付いていた見本のままのときに伝えること。見本の絵のまま配ると、ユーザーのポスターでは動かない */
function sampleTarget({ target }: ImageTrackingConfig): SampleTarget {
  // 省いた書き出しは前の true を残す（showOnPc.ts）ので、見本のための値だと伝えないとユーザーの画像にも付いたままになる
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
  const sample = isImageTracking(config) ? sampleTarget(config) : null;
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
  const sample = sampled && isImageTracking(config) ? sampleTarget(config) : null;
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
export const IDEA_START =
  'ユーザーは作りたいものを自分の言葉で書いて、AR を作り始めました。書いた文は、この次に続きます。\n' +
  '書いた文から分かることは聞き直さず、次のように進めてください。\n' +
  '1. 受け取った内容を 1 文で言い直してから、「進め方（共通）」の 1 の 4 問（用途・雰囲気・オブジェクト・機能）のうち、書いた文から分からないものだけを、同じ見出しと決まりで 1 枚の ask_user にまとめて聞く（questions は 2〜4 問のときに使い、1 問だけなら使わずに text で聞く）。選択肢は、書いた文の内容に合うものにする。4 問とも分かるときは聞かずに 2 へ進む\n' +
  '2. 「進め方（共通）」の 2（プリセットの提案）から、いつもどおり進める。書いた文にあった希望は、聞かなかったものも含めて設定に入れる\n' +
  '書いた文が無いとき・何を作りたいか読み取れないときは、「進め方（共通）」の 1 から始めてください。';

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
  const sampled =
    isImageTracking(config) &&
    uploads.some(({ file, sample }) => sample === true && file === config.target.file);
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
  const fromIdea = ideaOf(timeline) !== null;
  if (!fromIdea && !beganWith(timeline, EXAMPLE_BUBBLE) && !beganWith(timeline, COPY_BUBBLE)) {
    return true;
  }
  if (timeline.some((item) => item.kind === 'assistant' || item.kind === 'question')) return true;
  // 断ったのも、書いた文を読んだ返答。次の送信にまた付けると、同じ理由で断られ続ける
  if (fromIdea && timeline.some((t) => t.kind === 'error' && t.text === REFUSAL_MESSAGE))
    return true;
  // 文を出さずに書き出しだけをした回もある。最初の書き出し（1。書いた文から始めたときは無い）と、手の編集・前の内容に戻した分より版が進んでいれば、Claude が書き出している
  const edits = timeline.filter((item) => item.kind === 'user' && isEditBubble(item.text));
  return publishedVersion > (fromIdea ? 0 : 1) + edits.length;
}

/** 開始の文としてこちらが作った文か（断られた送信を外すとき、こちらが作った文として残す） */
export function isStartMessage(text: string): boolean {
  return (
    text === START_MESSAGE ||
    LEGACY_START_MESSAGES.includes(text) ||
    text === IDEA_START ||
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
