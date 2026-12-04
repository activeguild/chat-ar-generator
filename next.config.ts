import type { NextConfig } from 'next';

// 環境名とコミット SHA はビルド時に埋め込む（APP_ENVIRONMENT / APP_VERSION。未指定ならローカルとして local）
const nextConfig: NextConfig = {
  env: {
    APP_ENVIRONMENT: process.env.APP_ENVIRONMENT ?? 'local',
    APP_VERSION: process.env.APP_VERSION ?? 'local',
  },
};

export default nextConfig;
