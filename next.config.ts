import type { NextConfig } from 'next';

// 環境名とコミット SHA はビルド時に埋め込む（APP_ENVIRONMENT / APP_VERSION。未指定ならローカルとして local）
const nextConfig: NextConfig = {
  // 生成ページ /ar/<ID>/ は末尾の / が必要（ページの中から ./ar360.js などを相対で読む）。既定の / を外すリダイレクトを止める
  skipTrailingSlashRedirect: true,
  // 開発サーバーの起動時に AGENTS.md を書き出させない（エージェント向けの規約は CLAUDE.md に置く）
  agentRules: false,
  // esbuild（書き出す three.js の変換）は実行時に自分のバイナリを探すので、サーバーのバンドルに入れずに node_modules から読む
  serverExternalPackages: ['esbuild'],
  experimental: {
    // proxy（/api/*）を通る本文は既定で 10 MB に切り詰められる。いちばん大きい 50 MB の動画に multipart の分が足されても届くようにする
    proxyClientMaxBodySize: '51mb',
  },
  env: {
    APP_ENVIRONMENT: process.env.APP_ENVIRONMENT ?? 'local',
    APP_VERSION: process.env.APP_VERSION ?? 'local',
  },
};

export default nextConfig;
