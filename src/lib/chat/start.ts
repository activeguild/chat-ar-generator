import type { ArConfig } from '../ar/config';
import type { ProjectRecord } from '../projects/store';
import type { TurnInput } from './agent';
import { EDIT_TARGETS, editBubble } from './edit';
import { LEGACY_START_MESSAGES, START_MESSAGE } from './prompt';

/** 例から始めたプロジェクトの、会話の先頭の吹き出し */
export function exampleBubble(title: string): string {
  return `例「${title}」から始めます`;
}

const EXAMPLE_BUBBLE = /^例「.+」から始めます$/;

const EDIT_BUBBLES = new Set(EDIT_TARGETS.map(editBubble));

const EXAMPLE_START = 'ユーザーは用途別の例';

/**
 * 例から始めたことを Claude に伝える文（docs/specs/start-from-example.md）。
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
  return (
    `${begin}書き出しは済んでいて（バージョン ${version}）、ユーザーの画面のプレビューに出ています。\n` +
    `いまの設定:\n${JSON.stringify(config)}\n` +
    `${note}最初のまとめた 4 問とプリセットの提案はせず、次のように進めてください。\n` +
    '1. 例ができていることを 1 文で伝え、ask_user の questions で次の 3 問をまとめて聞く: 見出し「使う場面」（どこで・だれに見せるか）、見出し「載せる言葉」（お店・会社・イベントの名前や伝えたいこと。選択肢は出さず自由記述だけにする）、見出し「変えたい所」（色・雰囲気、置く物、機能、このままでよい、など。複数選択）\n' +
    '2. 答えに合わせて set_ar_config で書き出し直し、ask_user で「これでよいか・どこを変えたいか」を確認する。変えたいと言われていない所は、いまの設定のまま書く。空欄の質問は「お任せ」なので、いまの設定を残す\n' +
    'その後は「360 度の進め方」の 4 から、まだ決まっていない項目だけを確かめてください。例とまったく違うものを作りたいと言われたら、「進め方（共通）」の 1 から始め直してかまいません。'
  );
}

type Published = Pick<ProjectRecord, 'config' | 'publishedVersion'>;

/** 会話を始めるときに Claude に送る文。例から始めたプロジェクトは、開始の前から設定を持っている */
export function startMessage({ config, publishedVersion }: Published): string {
  return config === null ? START_MESSAGE : exampleMessage(config, publishedVersion);
}

/**
 * 会話がまだ無いうちに、開始の依頼より先に別の送信（文・画像・編集）が来たとき、その前に付ける文（要らなければ null）。
 * 開始の依頼が届かなかった後に「再送」を押さずに続けると、Claude が例の設定を知らないまま作り直してしまうため
 */
export function missedStart(record: Published, input: TurnInput, begun: boolean): string | null {
  if (begun || input.kind === 'start' || input.kind === 'retry') return null;
  // 編集の確定では record が編集後の設定になっている。編集の知らせが続くので、ここでは編集の前を伝える
  const source: Published =
    input.kind === 'edit' ? { config: input.before, publishedVersion: input.version - 1 } : record;
  return source.config === null ? null : startMessage(source);
}

/**
 * 例から始めたことが Claude に伝わったと言えるか（例から始めていなければ、伝えることが無いので true）。
 * Claude Code は未ログインなどの失敗でも会話の ID を返すので、ID ではなく、Claude が一度でも答えたか・書き出したかで見る
 */
export function heardStart({
  timeline,
  publishedVersion,
}: Pick<ProjectRecord, 'timeline' | 'publishedVersion'>): boolean {
  const [first] = timeline;
  if (first?.kind !== 'user' || !EXAMPLE_BUBBLE.test(first.text)) return true;
  if (timeline.some((item) => item.kind === 'assistant' || item.kind === 'question')) return true;
  // 文を出さずに書き出しだけをした回もある。例の書き出し（1）と手の編集の分より版が進んでいれば、Claude が書き出している
  const edits = timeline.filter((item) => item.kind === 'user' && EDIT_BUBBLES.has(item.text));
  return publishedVersion > 1 + edits.length;
}

/** 開始の文としてこちらが作った文か（断られた送信を外すとき、こちらが作った文として残す） */
export function isStartMessage(text: string): boolean {
  return (
    text === START_MESSAGE || LEGACY_START_MESSAGES.includes(text) || text.startsWith(EXAMPLE_START)
  );
}

/** まだ一度も Claude に送っていないか。例から始めたプロジェクトは、書き出しと吹き出しがあっても開始の前 */
export function awaitingStart(
  record: Pick<ProjectRecord, 'history' | 'sessionId' | 'retryPrompt'>,
): boolean {
  return record.history.length === 0 && record.sessionId === null && record.retryPrompt === null;
}
