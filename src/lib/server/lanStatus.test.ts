// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LAN_REASONS, LAN_STATUS_FILE, readLanStatus, writeLanStatus } from './lanStatus';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'lan-status-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('lanStatus', () => {
  it('置き場所と理由の文言', () => {
    expect(LAN_STATUS_FILE).toBe(join('data', 'lan-status.json'));
    expect(LAN_REASONS).toEqual({
      port: '3001 番を使えませんでした',
      cert: '証明書を作れませんでした',
      address: 'LAN のアドレスが見つかりません',
    });
  });

  it('書いた状態を読み戻す。フォルダが無ければ作る', async () => {
    const file = join(dir, 'data', 'lan-status.json');
    writeLanStatus(file, { state: 'unavailable', reason: 'port' });
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({
      state: 'unavailable',
      reason: 'port',
    });
    expect(await readLanStatus(file)).toEqual({ state: 'unavailable', reason: 'port' });
    writeLanStatus(file, { state: 'ready' });
    expect(await readLanStatus(file)).toEqual({ state: 'ready' });
  });

  it('無い・壊れた・形の違うファイルは起動中として扱う', async () => {
    const file = join(dir, 'status.json');
    expect(await readLanStatus(file)).toEqual({ state: 'starting' });
    for (const text of ['{', '[]', '{"state":"other"}', '{"state":"unavailable","reason":"x"}']) {
      await writeFile(file, text);
      expect(await readLanStatus(file)).toEqual({ state: 'starting' });
    }
  });
});
