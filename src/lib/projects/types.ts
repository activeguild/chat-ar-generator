import type { Ar360Config } from '../ar360/config';

export type QuestionOption = { label: string; value: string };

export type Question = {
  id: string;
  text: string;
  options: QuestionOption[];
  multiple: boolean;
  allowText: boolean;
};

export type TimelineItem =
  | { kind: 'user'; text: string }
  | { kind: 'assistant'; text: string }
  | { kind: 'question'; question: Question; answer: string | null }
  | { kind: 'notice'; text: string }
  | { kind: 'error'; text: string };

/** アップロードした 360 度画像。file は `pano-<番号>.jpg` / `.png`（以前に作ったものは `pano.jpg` / `pano.png`） */
export type PanoImage = { file: string; width: number; height: number };

/** Claude とのやりとりの経路。api = Anthropic API、claude-code = 手元の Claude Code（開発者本人のローカル開発専用） */
export type ClaudeBackend = 'api' | 'claude-code';

/** 保存するプロジェクトのうち、画面に返してよい部分。Claude に送る会話の生データ（history）は含めない */
export type ProjectData = {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string | null;
  config: Ar360Config | null;
  publishedVersion: number;
  pendingQuestion: Question | null;
  timeline: TimelineItem[];
  needsRetry: boolean;
  /** アップロードした画像（古い順）。背景に使うのは、Claude が設定で名前を指した画像だけ */
  uploads: PanoImage[];
  /** このプロジェクトを作った経路。別の経路では会話を続けられない */
  backend: ClaudeBackend;
};

/** 画面に返すプロジェクト。保存した内容に、サーバーがその時点の状態から決める項目を足したもの */
export type ProjectView = ProjectData & {
  /** Claude の返答を待っている（別のタブ・開き直す前に送った依頼を処理中） */
  waiting: boolean;
  /** 続けられない理由（別の経路で作ったプロジェクト）。続けられるなら null */
  blockedReason: string | null;
};

export type ProjectSummary = Pick<ProjectView, 'id' | 'title' | 'updatedAt'>;
