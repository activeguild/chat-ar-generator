import { describe, expect, it } from 'vitest';
import {
  parseCreateRequest,
  parseEditRequest,
  parseMessageRequest,
  parseRestoreRequest,
  parseShareCardRequest,
} from './requests';
import { MAX_IDEA_LENGTH } from './types';

function pngHeader(width: number, height: number, size = 24): Buffer {
  const data = Buffer.alloc(size);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  data.write('IHDR', 12, 'ascii');
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  return data;
}
const dataUrl = (data: Buffer, type = 'image/png') =>
  `data:${type};base64,${data.toString('base64')}`;

describe('parseCreateRequest', () => {
  it('例の id だけを受け付ける', () => {
    expect(parseCreateRequest({ example: 'starHunt' })).toEqual({ example: 'starHunt' });
    for (const value of [null, {}, { example: 'none' }, { example: 'starHunt', extra: 1 }, 'a']) {
      expect(parseCreateRequest(value)).toBeNull();
    }
  });

  it('元にするプロジェクトの ID を受け付ける。例と一緒・文字でないもの・長すぎるものは断る', () => {
    expect(parseCreateRequest({ copyFrom: 'p1' })).toEqual({ copyFrom: 'p1' });
    expect(parseCreateRequest({ copyFrom: 'a'.repeat(100) })).not.toBeNull();
    for (const value of [
      { copyFrom: 1 },
      { copyFrom: 'a'.repeat(101) },
      { copyFrom: 'p1', example: 'starHunt' },
    ]) {
      expect(parseCreateRequest(value)).toBeNull();
    }
  });

  it('作りたいものの文を、前後の空白を除いて受け付ける。空・長すぎるもの・文字でないものは断る', () => {
    expect(MAX_IDEA_LENGTH).toBe(300);
    expect(parseCreateRequest({ idea: ' 夏祭り\n金魚 \n' })).toEqual({ idea: '夏祭り\n金魚' });
    expect(parseCreateRequest({ idea: 'あ'.repeat(300) })).not.toBeNull();
    for (const value of [
      { idea: '' },
      { idea: ' \n　' },
      { idea: 'あ'.repeat(301) },
      { idea: 1 },
      { idea: '夏祭り', example: 'starHunt' },
    ]) {
      expect(parseCreateRequest(value)).toBeNull();
    }
  });
});

describe('parseMessageRequest', () => {
  it('開始・再送・書き込み・回答を受け付ける', () => {
    expect(parseMessageRequest({ kind: 'start' })).toEqual({ kind: 'start' });
    expect(parseMessageRequest({ kind: 'retry' })).toEqual({ kind: 'retry' });
    expect(parseMessageRequest({ kind: 'text', text: 'a'.repeat(2000) })).toEqual({
      kind: 'text',
      text: 'a'.repeat(2000),
    });
    const pointed = { kind: 'text', text: '3 番目の物を消して', baseVersion: 0 };
    expect(parseMessageRequest(pointed)).toEqual(pointed);
    for (const baseVersion of [-1, 1.5, '1']) {
      expect(parseMessageRequest({ ...pointed, baseVersion })).toBeNull();
    }
    const answer = { kind: 'answer', questionId: 'q', choices: ['a'], text: '' };
    expect(parseMessageRequest(answer)).toEqual(answer);
    const finish = { ...answer, finish: true };
    expect(parseMessageRequest(finish)).toEqual(finish);
    expect(parseMessageRequest({ ...answer, finish: false })).toBeNull();
  });

  it('知らない種類・余分な項目・長すぎる値は null', () => {
    expect(parseMessageRequest({ kind: 'upload' })).toBeNull();
    expect(parseMessageRequest({ kind: 'start', extra: 1 })).toBeNull();
    expect(parseMessageRequest({ kind: 'text', text: 'a'.repeat(2001) })).toBeNull();
    expect(parseMessageRequest({ kind: 'text' })).toBeNull();
    const answer = { kind: 'answer', questionId: 'q', choices: [], text: '' };
    expect(parseMessageRequest({ ...answer, questionId: 'q'.repeat(201) })).toBeNull();
    expect(parseMessageRequest({ ...answer, questionId: 'q'.repeat(200) })).not.toBeNull();
    // 質問の選択肢・記述の上限は formatAnswer が「回答の形」として見る。ここは極端に大きい本文だけを断る
    expect(parseMessageRequest({ ...answer, choices: Array(101).fill('a') })).toBeNull();
    expect(parseMessageRequest({ ...answer, choices: Array(100).fill('a') })).not.toBeNull();
    expect(parseMessageRequest({ ...answer, choices: ['a'.repeat(1001)] })).toBeNull();
    expect(parseMessageRequest({ ...answer, choices: ['a'.repeat(1000)] })).not.toBeNull();
    expect(parseMessageRequest({ ...answer, text: 'a'.repeat(100_001) })).toBeNull();
    expect(parseMessageRequest({ ...answer, text: 'a'.repeat(100_000) })).not.toBeNull();
    expect(parseMessageRequest(null)).toBeNull();
  });

  it('まとめた質問への回答（質問ごとの選択と記述）を受け付ける', () => {
    const answer = {
      kind: 'answer',
      questionId: 'q',
      choices: [],
      text: '',
      parts: [
        { choices: ['a'], text: '' },
        { choices: [], text: '森' },
      ],
    };
    expect(parseMessageRequest(answer)).toEqual(answer);
  });

  it('まとめた質問への回答の、極端に大きい本文・余分な項目は null', () => {
    const answer = { kind: 'answer', questionId: 'q', choices: [], text: '' };
    const part = { choices: [], text: '' };
    // 質問の数との食い違いは formatAnswer が「回答の形」として見る
    expect(parseMessageRequest({ ...answer, parts: Array(11).fill(part) })).toBeNull();
    expect(parseMessageRequest({ ...answer, parts: Array(10).fill(part) })).toEqual({
      ...answer,
      parts: Array(10).fill(part),
    });
    expect(
      parseMessageRequest({ ...answer, parts: [{ ...part, choices: Array(101).fill('a') }] }),
    ).toBeNull();
    expect(
      parseMessageRequest({ ...answer, parts: [{ ...part, choices: ['a'.repeat(1001)] }] }),
    ).toBeNull();
    expect(
      parseMessageRequest({ ...answer, parts: [{ ...part, text: 'a'.repeat(100_001) }] }),
    ).toBeNull();
    expect(
      parseMessageRequest({ ...answer, parts: [{ ...part, text: 'a'.repeat(100_000) }] }),
    ).toEqual({ ...answer, parts: [{ ...part, text: 'a'.repeat(100_000) }] });
    expect(parseMessageRequest({ ...answer, parts: [{ ...part, extra: 1 }] })).toBeNull();
    expect(parseMessageRequest({ ...answer, parts: [{ choices: [] }] })).toBeNull();
  });
});

describe('parseEditRequest', () => {
  it('対象・版・設定を受け付ける（設定の中身はここでは見ない）', () => {
    expect(parseEditRequest({ target: 'lp', baseVersion: 0, config: { x: 1 } })).toEqual({
      target: 'lp',
      baseVersion: 0,
      config: { x: 1 },
    });
    expect(parseEditRequest({ target: 'scene', baseVersion: 3, config: null })).toEqual({
      target: 'scene',
      baseVersion: 3,
      config: null,
    });
  });

  it('知らない対象・負や小数の版・余分な項目は null', () => {
    expect(parseEditRequest({ target: 'ui', baseVersion: 1, config: {} })).toBeNull();
    expect(parseEditRequest({ target: 'lp', baseVersion: -1, config: {} })).toBeNull();
    expect(parseEditRequest({ target: 'lp', baseVersion: 1.5, config: {} })).toBeNull();
    expect(parseEditRequest({ target: 'lp', baseVersion: '1', config: {} })).toBeNull();
    expect(parseEditRequest({ target: 'lp', baseVersion: 1, config: {}, x: 1 })).toBeNull();
    expect(parseEditRequest({ baseVersion: 1, config: {} })).toBeNull();
    expect(parseEditRequest(null)).toBeNull();
  });
});

describe('parseRestoreRequest', () => {
  it('1 以上の整数の版だけを受け付ける', () => {
    expect(parseRestoreRequest({ version: 1 })).toEqual({ version: 1 });
    expect(parseRestoreRequest({ version: 1, baseVersion: 2 })).toEqual({
      version: 1,
      baseVersion: 2,
    });
    for (const baseVersion of [0, 1.5, '2', null]) {
      expect(parseRestoreRequest({ version: 1, baseVersion })).toBeNull();
    }
    for (const value of [null, {}, { version: 0 }, { version: 1.5 }, { version: '1' }]) {
      expect(parseRestoreRequest(value)).toBeNull();
    }
    expect(parseRestoreRequest({ version: 1, config: {} })).toBeNull();
  });
});

describe('parseShareCardRequest', () => {
  const url = 'https://example.com/ar/';
  const version = 1;
  const withPicture = true;
  const png = pngHeader(1200, 630);

  it('https の URL と、1200 × 630 の PNG を受け付け、URL をそろえて画像をバイトで返す', () => {
    expect(
      parseShareCardRequest({
        url: ' https://EXAMPLE.com/ar/ ',
        version: 3,
        withPicture: false,
        image: dataUrl(png),
      }),
    ).toEqual({ url, version: 3, withPicture: false, image: png });
  });

  it('大きさの違う PNG・JPEG・画像でない物・使えない URL・余分な項目は断る', () => {
    // SOF0 に 1200 × 630 と書いた JPEG
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0x02, 0x76, 0x04, 0xb0, 3, 0]);
    for (const value of [
      null,
      {},
      { url, version, withPicture },
      { version, withPicture, image: dataUrl(png) },
      { url, withPicture, image: dataUrl(png) },
      { url, version, image: dataUrl(png) },
      { url, version, withPicture: 'yes', image: dataUrl(png) },
      { url, version: 0, withPicture, image: dataUrl(png) },
      { url, version, withPicture, image: dataUrl(pngHeader(1200, 629)) },
      { url, version, withPicture, image: dataUrl(pngHeader(1201, 630)) },
      { url, version, withPicture, image: dataUrl(jpeg) },
      { url, version, withPicture, image: dataUrl(png, 'image/jpeg') },
      { url, version, withPicture, image: 'data:image/png;base64,' },
      { url: 'http://example.com/', version, withPicture, image: dataUrl(png) },
      { url: 'https://user@example.com/', version, withPicture, image: dataUrl(png) },
      { url, version, withPicture, image: dataUrl(png), extra: 1 },
    ]) {
      expect(parseShareCardRequest(value)).toBeNull();
    }
  });

  it('URL は 300 文字まで', () => {
    const long = (length: number) => url + 'a'.repeat(length - url.length);
    const image = dataUrl(png);
    expect(parseShareCardRequest({ url: long(300), version, withPicture, image })?.url).toBe(
      long(300),
    );
    expect(parseShareCardRequest({ url: long(301), version, withPicture, image })).toBeNull();
  });

  it('画像は 2 MB ちょうどまで', () => {
    const limit = 2 * 1024 * 1024;
    const image = (size: number) => dataUrl(pngHeader(1200, 630, size));
    expect(
      parseShareCardRequest({ url, version, withPicture, image: image(limit) })?.image.length,
    ).toBe(limit);
    expect(
      parseShareCardRequest({ url, version, withPicture, image: image(limit + 1) }),
    ).toBeNull();
  });
});
