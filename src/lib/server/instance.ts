import * as claudeAgentSdk from '@anthropic-ai/claude-agent-sdk';
import Anthropic from '@anthropic-ai/sdk';
import { resolveBackend } from './backend';
import { createProjectService, defaultPaths, type ProjectService } from './projectService';

export { SERVICE_MESSAGES } from './projectService';

export const CLAUDE_TIMEOUT_MS = 120_000;

/** 作業フォルダと環境変数から、このサーバーで使うサービスを作る */
export function createDefaultService(
  cwd: string,
  env: Record<string, string | undefined>,
): ProjectService {
  return createProjectService({
    ...defaultPaths(cwd),
    backend: resolveBackend(env),
    // 認証情報（ANTHROPIC_API_KEY / ant auth login）は依頼のたびに読む。無ければ create が CredentialsError で失敗する
    createMessage: (params, signal) =>
      new Anthropic({ timeout: CLAUDE_TIMEOUT_MS, maxRetries: 1 }).beta.messages.create(params, {
        signal,
      }),
    claudeCodeSdk: claudeAgentSdk,
  });
}

// 開発サーバーはルートごと・再読み込みのたびにモジュールを読み直すことがあるため、モジュールの変数ではなく
// globalThis に置く（返答待ちのロックが別のインスタンスに分かれると、二重に送れてしまう）
const SERVICE = Symbol.for('chat-ar-generator.projectService');
type ServiceHolder = { [SERVICE]?: ProjectService };

/** サーバーで 1 つだけ使うサービス（返答待ちのロックをリクエストをまたいで共有するため） */
export function projectService(): ProjectService {
  const holder = globalThis as ServiceHolder;
  holder[SERVICE] ??= createDefaultService(process.cwd(), process.env);
  return holder[SERVICE];
}
