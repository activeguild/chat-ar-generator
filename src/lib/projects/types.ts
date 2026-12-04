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

export type PanoImage = { file: 'pano.jpg' | 'pano.png'; width: number; height: number };

/** 画面に返すプロジェクト。Claude に送る会話の生データ（history）は含めない */
export type ProjectView = {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string | null;
  config: Ar360Config | null;
  publishedVersion: number;
  pendingQuestion: Question | null;
  timeline: TimelineItem[];
  needsRetry: boolean;
  pano: PanoImage | null;
};

export type ProjectSummary = Pick<ProjectView, 'id' | 'title' | 'updatedAt'>;
