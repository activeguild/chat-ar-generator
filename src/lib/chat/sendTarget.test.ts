import { describe, expect, it } from 'vitest';
import type { Question, UploadPurpose } from '../projects/types';
import { pasteProblem, sendProblem, sendTarget } from './sendTarget';

const card = (purpose?: UploadPurpose): Question => ({
  id: 'q1',
  text: '送ってください',
  options: [],
  multiple: false,
  allowText: false,
  image: true,
  ...(purpose === undefined ? {} : { purpose }),
});
const png = new File(['a'], 'a.png', { type: 'image/png' });
const mp4 = new File(['a'], 'a.mp4', { type: 'video/mp4' });
const mp3 = new File(['a'], 'a.mp3', { type: 'audio/mpeg' });
const pdf = new File(['a'], 'a.pdf', { type: 'application/pdf' });

describe('sendTarget', () => {
  it('待っているカードが無い・ふつうの質問なら「画像を添付」と同じに送る', () => {
    expect(sendTarget(png, null)).toBeNull();
    expect(sendTarget(png, { ...card(), image: false })).toBeNull();
  });

  it.each([undefined, 'lp', 'background', 'target'] as const)(
    '画像のカード（%s）が待っていれば、そのカードから送る',
    (purpose) => {
      const question = card(purpose);
      expect(sendTarget(png, question)).toBe(question);
    },
  );

  it.each([
    ['video', mp4],
    ['audio', mp3],
  ] as const)(
    '%s のカードには合うファイルだけを送り、画像は「画像を添付」にまわす',
    (purpose, file) => {
      const question = card(purpose);
      expect(sendTarget(file, question)).toBe(question);
      expect(sendTarget(png, question)).toBeNull();
    },
  );
});

describe('種類が空で届く HEIC（Windows など、OS に登録の無いとき。image-formats.md の R4）', () => {
  it.each(['a.heic', 'IMG_1.HEIF'])('%s は画像として扱う', (name) => {
    const heic = new File(['a'], name);
    expect(sendTarget(heic, card('video'))).toBeNull();
    expect(pasteProblem([heic], false, null)).toBeNull();
  });

  it.each(['a.mp4', 'heic', 'a.heic.zip'])('%s は、種類が空でも画像とみなさない', (name) => {
    const file = new File(['a'], name);
    expect(sendTarget(file, card('video'))).toEqual(card('video'));
    expect(pasteProblem([file], false, null)).toBe(
      '貼り付けて送れるのは画像だけです。ほかのファイルは、画面に落とすか、ボタンから選んでください',
    );
  });
});

describe('sendProblem', () => {
  it('送ってよければ null', () => {
    expect(sendProblem([png], false, null)).toBeNull();
    expect(sendProblem([mp4], false, card('video'))).toBeNull();
    expect(sendProblem([png], false, card('video'))).toBeNull();
  });

  it('2 つ以上・フォルダは、それぞれの理由を返す', () => {
    expect(sendProblem([png, png], false, null)).toBe('ファイルは 1 つずつ送ってください');
    expect(sendProblem([new File([], 'dir')], true, null)).toBe(
      'フォルダは送れません。画像を送ってください',
    );
  });

  it('種類が合わないものは、送り先に合う文を返す', () => {
    expect(sendProblem([pdf], false, null)).toBe('JPEG・PNG・WebP・AVIF の画像を選んでください');
    expect(sendProblem([mp4], false, null)).toBe('JPEG・PNG・WebP・AVIF の画像を選んでください');
    expect(sendProblem([pdf], false, card('video'))).toBe(
      '動画は映像が H.264 の MP4 にしてください',
    );
  });
});

describe('pasteProblem', () => {
  it('画像は、どのカードが待っていても貼り付けて送れる', () => {
    expect(pasteProblem([png], false, null)).toBeNull();
    expect(pasteProblem([png], false, card('video'))).toBeNull();
  });

  it('動画・声・文書や、種類の分からないファイルは、見せられないので断る', () => {
    const message =
      '貼り付けて送れるのは画像だけです。ほかのファイルは、画面に落とすか、ボタンから選んでください';
    expect(pasteProblem([mp4], false, card('video'))).toBe(message);
    expect(pasteProblem([pdf], false, null)).toBe(message);
    expect(pasteProblem([mp4], false, null)).toBe(message);
    expect(pasteProblem([new File(['a'], 'a')], false, null)).toBe(message);
  });

  it('落としても送れないものは、落としたときと同じ理由を返す', () => {
    expect(pasteProblem([new File([], 'dir')], true, null)).toBe(
      'フォルダは送れません。画像を送ってください',
    );
    expect(pasteProblem([png, png], false, null)).toBe('ファイルは 1 つずつ送ってください');
    const gif = new File(['a'], 'a.gif', { type: 'image/gif' });
    expect(pasteProblem([gif], false, card('video'))).toBe(
      'JPEG・PNG・WebP・AVIF の画像を選んでください',
    );
  });
});
