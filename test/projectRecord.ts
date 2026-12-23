import type { ProjectRecord } from '../src/lib/projects/store';
import { EMPTY_USAGE } from '../src/lib/projects/usage';

/** テストのプロジェクト（何も始めていない API の経路のもの）に overrides を重ねる */
export function projectRecord(overrides: Partial<ProjectRecord> = {}): ProjectRecord {
  return {
    id: '00000000-0000-4000-8000-000000000000',
    createdAt: '2026-12-04T00:00:00.000Z',
    updatedAt: '2026-12-04T00:00:00.000Z',
    title: null,
    config: null,
    publishedVersion: 0,
    pendingQuestion: null,
    pendingToolUseId: null,
    pendingToolResults: [],
    history: [],
    timeline: [],
    needsRetry: false,
    uploads: [],
    media: [],
    typedTexts: [],
    versions: [],
    backend: 'api',
    usage: EMPTY_USAGE,
    sessionId: null,
    retryPrompt: null,
    sendStart: null,
    ...overrides,
  };
}
