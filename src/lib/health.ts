// /api/health の応答。Route Handler と画面の両方がこの型を使う（片方だけ変えると型で落ちる）
export type HealthResponse = {
  status: 'ok';
  environment: string;
  // デプロイされているコミット SHA。ローカルでは 'local'
  version: string;
};

/** ビルド時に埋め込まれた環境名とコミット SHA から応答を作る（next.config.ts の env） */
export function currentHealth(): HealthResponse {
  return {
    status: 'ok',
    environment: process.env.APP_ENVIRONMENT ?? 'local',
    version: process.env.APP_VERSION ?? 'local',
  };
}
