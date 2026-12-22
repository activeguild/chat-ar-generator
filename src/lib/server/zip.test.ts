// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createZip } from './zip';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'zip-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

type Listed = { name: string; method: number; date: number[]; size: number; data: string };

// 実装と別の実装（Python の zipfile）で読み、CRC まで確かめる
const READER = `
import base64, json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    bad = z.testzip()
    print(json.dumps({"bad": bad, "entries": [
        {"name": i.filename, "method": i.compress_type, "date": list(i.date_time),
         "size": i.file_size, "data": base64.b64encode(z.read(i)).decode()}
        for i in z.infolist()]}))
`;

async function readZip(zip: Buffer): Promise<{ bad: string | null; entries: Listed[] }> {
  const path = join(dir, 'out.zip');
  await writeFile(path, zip);
  return JSON.parse(execFileSync('python3', ['-I', '-c', READER, path], { encoding: 'utf8' }));
}

const DATE = new Date(2026, 11, 22, 13, 5, 42);

describe('createZip', () => {
  it('ファイルを ZIP の直下に入れ、別の実装で読んでも中身・名前・日時が同じ', async () => {
    const html = Buffer.from('<!doctype html>\n'.repeat(200));
    const png = randomBytes(4096);
    const empty = Buffer.alloc(0);
    const listed = await readZip(
      createZip(
        [
          { name: 'index.html', data: html },
          { name: 'image-1.png', data: png },
          { name: 'empty.js', data: empty },
        ],
        DATE,
      ),
    );
    expect(listed.bad).toBeNull();
    expect(listed.entries.map((e) => [e.name, e.size, e.date])).toEqual([
      ['index.html', html.length, [2026, 12, 22, 13, 5, 42]],
      ['image-1.png', 4096, [2026, 12, 22, 13, 5, 42]],
      ['empty.js', 0, [2026, 12, 22, 13, 5, 42]],
    ]);
    expect(Buffer.from(listed.entries[0]?.data as string, 'base64').equals(html)).toBe(true);
    expect(Buffer.from(listed.entries[1]?.data as string, 'base64').equals(png)).toBe(true);
    expect(listed.entries[2]?.data).toBe('');
  });

  it('小さくなるものは deflate（8）、小さくならないものは無圧縮（0）で入れる', async () => {
    const listed = await readZip(
      createZip(
        [
          { name: 'a.js', data: Buffer.from('x'.repeat(1000)) },
          { name: 'b.mp4', data: randomBytes(1000) },
          { name: 'c.js', data: Buffer.alloc(0) },
        ],
        DATE,
      ),
    );
    expect(listed.entries.map((e) => e.method)).toEqual([8, 0, 0]);
  });

  it('秒は 2 秒刻みに切り捨てる（ZIP の日時の決まり）', async () => {
    const listed = await readZip(
      createZip([{ name: 'a.js', data: Buffer.from('a') }], new Date(2030, 0, 1, 0, 0, 59)),
    );
    expect(listed.entries[0]?.date).toEqual([2030, 1, 1, 0, 0, 58]);
  });

  it('ファイルが無くても、空の ZIP として読める', async () => {
    const zip = createZip([], DATE);
    expect(zip.length).toBe(22);
    expect((await readZip(zip)).entries).toEqual([]);
  });
});
