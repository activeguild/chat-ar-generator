import { describe, expect, it } from 'vitest';
import type { Question, UploadPurpose } from '../projects/types';
import { sendProblem, sendTarget } from './sendTarget';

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
    expect(sendProblem([pdf], false, null)).toBe('JPEG か PNG の画像を選んでください');
    expect(sendProblem([mp4], false, null)).toBe('JPEG か PNG の画像を選んでください');
    expect(sendProblem([pdf], false, card('video'))).toBe(
      '動画は映像が H.264 の MP4 にしてください',
    );
  });
});
