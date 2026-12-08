import { mkdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/**
 * 生成ページを LAN に出すサーバー（scripts/dev.ts が起動する）の状態。
 * そのサーバーは Next の開発サーバーとは別のプロセスなので、ファイルで渡す
 */
export type LanStatus =
  | { state: 'starting' }
  | { state: 'ready' }
  | { state: 'unavailable'; reason: 'port' | 'cert' };

export const LAN_STATUS_FILE = join('data', 'lan-status.json');

export const LAN_REASONS = {
  port: '3001 番を使えませんでした',
  cert: '証明書を作れませんでした',
  address: 'LAN のアドレスが見つかりません',
} as const;

export function writeLanStatus(file: string, status: LanStatus): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(status));
}

/** 読めない・知らない形のときは「起動中」として扱う（URL を出さない側に倒す） */
export async function readLanStatus(file: string): Promise<LanStatus> {
  let value: unknown;
  try {
    value = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return { state: 'starting' };
  }
  const status = value as Partial<{ state: unknown; reason: unknown }> | null;
  if (status?.state === 'ready') return { state: 'ready' };
  if (status?.state === 'unavailable' && (status.reason === 'port' || status.reason === 'cert')) {
    return { state: 'unavailable', reason: status.reason };
  }
  return { state: 'starting' };
}
