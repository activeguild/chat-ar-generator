import type { ArConfig } from '../ar/config';
import type { ImageColors } from '../images/imageColors';

/** トップの「作りたいものを書いて始める」に書ける長さ */
export const MAX_IDEA_LENGTH = 300;

/** colors は配色を選ぶ質問の見本の色（#RRGGBB を 1〜5 色。docs/specs/color-choice-samples.md） */
export type QuestionOption = { label: string; value: string; colors?: string[] };

/** まとめた質問の 1 つ。label は回答の行の頭に付く見出し */
export type QuestionPart = {
  label: string;
  text: string;
  options: QuestionOption[];
  multiple: boolean;
  allowText: boolean;
};

/** 画像の使い道: lp = LP の画像・ロゴ・LP の背景（5 MB・4096×4096 まで）、background = 360 度背景（10 MB・8192×4096 まで） */
export type ImagePurpose = 'lp' | 'background';
/**
 * アップロードのカードの用途。target = 画像トラッキングのかざす画像（10 MB・短辺 480 以上・長辺 640〜4096）、
 * video = 動画（MP4・50 MB・60 秒まで）、audio = 声（MP3・5 MB・60 秒まで）
 */
export type UploadPurpose = ImagePurpose | 'target' | 'video' | 'audio';

export type Question = {
  id: string;
  /** まとめた質問（parts がある）では前置きの文 */
  text: string;
  options: QuestionOption[];
  multiple: boolean;
  allowText: boolean;
  /** アップロードのカードとして出す（選択肢は「画像を使わない」などの使わない選択だけ）。動画・声のカードも含む */
  image: boolean;
  /** アップロードのカードの用途。無いもの（用途を持つ前に保存したカード）は LP として扱う */
  purpose?: UploadPurpose;
  /** まとめた質問（2〜4 個）。このときは options が空で、multiple・allowText・image は false */
  parts?: QuestionPart[];
};

export type TimelineItem =
  | { kind: 'user'; text: string }
  // published: AI が AR ページを書き出した回の、AI の最後の発言（チャット画面でウィンクの表情にする）
  // changes: 前の内容から変わった所の名前（docs/specs/chat-change-summary.md）。空は変わっていない、無ければ何も出さない
  | { kind: 'assistant'; text: string; published?: true; changes?: string[] }
  | {
      kind: 'question';
      question: Question;
      answer: string | null;
      published?: true;
      changes?: string[];
    }
  | { kind: 'notice'; text: string }
  | { kind: 'error'; text: string };

/** アップロードした画像。file は `image-<番号>.jpg` / `.png`、bytes はファイルの大きさ */
export type UploadedImage = {
  file: string;
  width: number;
  height: number;
  bytes: number;
  /** かざす画像のカードでアップロードし、認識用のデータを作った画像。features は特徴点の数 */
  target?: { features: number };
  /** 360 度背景で先に出す粗い画像（image-<番号>-preview.jpg）を一緒に保存した画像 */
  preview?: true;
  /** 会話で送った画像から読み取った主な色（docs/specs/image-colors.md） */
  colors?: ImageColors;
  /** 例に付いていた見本のかざす画像（docs/specs/start-from-image-example.md）。ユーザーの物ではない */
  sample?: true;
};

/** アップロードした動画・声。file は `video-<番号>.mp4` / `audio-<番号>.mp3`、seconds は長さ（秒） */
export type UploadedMedia = {
  file: string;
  kind: 'video' | 'audio';
  bytes: number;
  seconds: number;
};

/**
 * Claude を呼んだ分のトークン数（このプロジェクトの合計）。cacheWriteTokens は 1 時間のものを含む書き込みの全体で、
 * cacheWrite1hTokens はそのうち 1 時間のもの（値段が違うため分けて持つ）
 */
export type Usage = {
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  cacheWrite1hTokens: number;
  outputTokens: number;
};

/** Claude とのやりとりの経路。api = Anthropic API、claude-code = 手元の Claude Code（開発者本人のローカル開発専用） */
export type ClaudeBackend = 'api' | 'claude-code';

/** 保存するプロジェクトのうち、画面に返してよい部分。Claude に送る会話の生データ（history）は含めない */
export type ProjectData = {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string | null;
  config: ArConfig | null;
  publishedVersion: number;
  pendingQuestion: Question | null;
  timeline: TimelineItem[];
  needsRetry: boolean;
  /** アップロードした画像（古い順）。使うのは、Claude が設定で名前を指した画像だけ */
  uploads: UploadedImage[];
  /** アップロードした動画・声（古い順） */
  media: UploadedMedia[];
  /** このプロジェクトを作った経路。別の経路では会話を続けられない */
  backend: ClaudeBackend;
  usage: Usage;
};

/** 書き出した内容の一覧の 1 行。label はきっかけになった発言（分からなければ AR のタイトル） */
export type VersionSummary = {
  version: number;
  savedAt: string;
  label: string;
  /** 前の作りで書き出した版なら、書き出し直すと変わること（頼んでいないのに変わるので、先に見せる） */
  note?: string;
};

/** 画面に返すプロジェクト。保存した内容に、サーバーがその時点の状態から決める項目を足したもの */
export type ProjectView = ProjectData & {
  /** Claude の返答を待っている（別のタブ・開き直す前に送った依頼を処理中） */
  waiting: boolean;
  /** 待っているのが前の内容に戻す依頼なら、戻す版。そうでなければ null */
  restoring: number | null;
  /** 続けられない理由（別の経路で作ったプロジェクト）。続けられるなら null */
  blockedReason: string | null;
  /** まだ一度も Claude に送っていない（作った直後）。画面が開始の依頼を送る */
  awaitingStart: boolean;
  /** 戻せる版（新しい順。いまの版を含む） */
  versions: VersionSummary[];
};

/**
 * トップの一覧の 1 行。arType は書き出した設定の種類（設定が無ければ null）、
 * published は一度でも書き出したか
 */
export type ProjectSummary = Pick<ProjectView, 'id' | 'title' | 'updatedAt'> & {
  arType: 'ar360' | 'imageTracking' | null;
  published: boolean;
  /** 見本の画像の場所（設定がまだ無ければ null） */
  thumbnail: string | null;
};
