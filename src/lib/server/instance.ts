import Anthropic from '@anthropic-ai/sdk';
import { createProjectService, defaultPaths, type ProjectService } from './projectService';

export { SERVICE_MESSAGES } from './projectService';

export const CLAUDE_TIMEOUT_MS = 120_000;

let service: ProjectService | null = null;

/** サーバーで 1 つだけ使うサービス（返答待ちのロックをリクエストをまたいで共有するため） */
export function projectService(): ProjectService {
  service ??= createProjectService({
    ...defaultPaths(process.cwd()),
    // 認証情報（ANTHROPIC_API_KEY / ant auth login）は依頼のたびに読む。無ければ create が CredentialsError で失敗する
    backend: 'api',
    createMessage: (params, signal) =>
      new Anthropic({ timeout: CLAUDE_TIMEOUT_MS, maxRetries: 1 }).beta.messages.create(params, {
        signal,
      }),
  });
  return service;
}
