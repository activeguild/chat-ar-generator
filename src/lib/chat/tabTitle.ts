export const APP_NAME = 'chat-ar-generator';

export type ChatTabState = {
  title: string | null;
  /** 「考えています…」を出している */
  thinking: boolean;
  /** 操作に失敗した、または再送が要る */
  failed: boolean;
  /** Claude の質問が答えを待っている */
  asked: boolean;
};

function mark({ thinking, failed, asked }: ChatTabState, unseen: boolean): string {
  if (thinking) return '考え中… ';
  if (!unseen) return '';
  if (failed) return '● 要確認 ';
  return asked ? '● 質問あり ' : '● 返答あり ';
}

/**
 * チャット画面のタブの題名。unseen は、待っていたものが終わったのを、まだ見ていないか。
 * タブは幅が狭く後ろから切れるので、印を先頭に置く
 */
export function tabTitle(state: ChatTabState, unseen: boolean): string {
  return `${mark(state, unseen)}${state.title ?? '無題'} | ${APP_NAME}`;
}
