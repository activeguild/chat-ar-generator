import { currentHealth } from '../../../lib/health';

// ビルド時に静的な JSON にすると、デプロイ後の確認で古い応答がキャッシュから返りうる
export const dynamic = 'force-dynamic';

export function GET(): Response {
  return Response.json(currentHealth());
}
