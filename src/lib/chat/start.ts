import type { ArConfig } from '../ar/config';
import type { ProjectRecord } from '../projects/store';
import type { TurnInput } from './agent';
import { LEGACY_START_MESSAGES, START_MESSAGE } from './prompt';

/** 例から始めたプロジェクトの、会話の先頭の吹き出し */
export function exampleBubble(title: string): string {
  return `例「${title}」から始めます`;
}

const EXAMPLE_START = 'ユーザーは用途別の例「';

/** 例から始めたことを Claude に伝える文（docs/specs/start-from-example.md） */
export function exampleMessage(config: ArConfig): string {
  return (
    `${EXAMPLE_START}${config.title}」を選んで AR を作り始めました。書き出しは済んでいて（バージョン 1）、ユーザーの画面のプレビューに出ています。\n` +
    `いまの設定:\n${JSON.stringify(config)}\n` +
    'これは出発点の見本で、文言・色・置く物はユーザーが決めたものではありません。これをユーザー自身のものに変えていきます。最初のまとめた 4 問とプリセットの提案はせず、次のように進めてください。\n' +
    '1. 例ができていることを 1 文で伝え、ask_user の questions で次の 3 問をまとめて聞く: 見出し「使う場面」（どこで・だれに見せるか）、見出し「載せる言葉」（お店・会社・イベントの名前や伝えたいこと。選択肢は出さず自由記述だけにする）、見出し「変えたい所」（色・雰囲気、置く物、機能、このままでよい、など。複数選択）\n' +
    '2. 答えに合わせて set_ar_config で書き出し直し、ask_user で「これでよいか・どこを変えたいか」を確認する。変えたいと言われていない所は、いまの設定のまま書く。空欄の質問は「お任せ」なので、いまの設定を残す\n' +
    'その後は「360 度の進め方」の 4 から、まだ決まっていない項目だけを確かめてください。例とまったく違うものを作りたいと言われたら、「進め方（共通）」の 1 から始め直してかまいません。'
  );
}

/** 会話を始めるときに Claude に送る文。例から始めたプロジェクトは、開始の前から設定を持っている */
export function startMessage({ config }: Pick<ProjectRecord, 'config'>): string {
  return config === null ? START_MESSAGE : exampleMessage(config);
}

/**
 * 会話がまだ無いうちに、開始の依頼より先に別の送信（文・画像・編集）が来たとき、その前に付ける文（要らなければ null）。
 * 開始の依頼が届かなかった後に「再送」を押さずに続けると、Claude が例の設定を知らないまま作り直してしまうため
 */
export function missedStart(
  record: Pick<ProjectRecord, 'config'>,
  kind: TurnInput['kind'],
  begun: boolean,
): string | null {
  if (begun || kind === 'start' || kind === 'retry' || record.config === null) return null;
  return startMessage(record);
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
