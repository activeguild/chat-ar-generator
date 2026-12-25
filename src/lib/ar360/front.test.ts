import { describe, expect, it } from 'vitest';
import { skyAngle } from '../../../runtime/ar360.js';
import { type Ar360Config, keepOmitted, keptNotice, parseAr360Config } from './config';
import { sameConfig } from './editing';
import { EXAMPLES } from './examples';
import { frontText, stripShift, withTurn } from './front';
import { renderAr360Page } from './page';
import type { Background } from './scenes';

const base = (EXAMPLES[0] as (typeof EXAMPLES)[number]).config as Ar360Config;
const make = (background: Background): Ar360Config => ({ ...base, background });
const beach = (turn?: number): Background => ({
  type: 'scene',
  scene: 'beach-day',
  ...(turn !== undefined && { turn }),
});
const photo = (turn?: number): Background => ({
  type: 'image',
  file: 'image-1.jpg',
  ...(turn !== undefined && { turn }),
});

describe('背景の正面の向き（background-front.md）', () => {
  it('R1: 省略・-180〜180 の整数を通し、それ以外は断る', () => {
    for (const make1 of [beach, photo]) {
      for (const turn of [undefined, 0, 90, -180, 180]) {
        const config = make(make1(turn));
        expect(parseAr360Config(config)).toEqual({ ok: true, config });
      }
      for (const turn of [181, -181, 1.5, '90']) {
        const result = parseAr360Config(make(make1(turn as number)));
        expect(result).toMatchObject({
          ok: false,
          errors: [expect.stringMatching(/^background\.turn: /)],
        });
      }
    }
  });

  it('R2: 省略・0 なら画像の中央、右へ 90 度なら中央から右へ 90 度の所を正面へ回す', () => {
    expect(skyAngle(undefined)).toBeCloseTo(-Math.PI / 2);
    expect(skyAngle(0)).toBeCloseTo(-Math.PI / 2);
    expect(skyAngle(90)).toBeCloseTo(0);
    expect(skyAngle(-90)).toBeCloseTo(-Math.PI);
  });

  it('R2: 書き出したページに向きを渡す', () => {
    const page = new DOMParser().parseFromString(renderAr360Page(make(photo(90))), 'text/html');
    const { background } = JSON.parse(page.getElementById('ar-config')?.textContent ?? '');
    expect(background).toEqual(photo(90));
  });

  it('R3: 向きを言葉にする', () => {
    expect([0, 1, 90, -1, 180, -180].map(frontText)).toEqual([
      '画像の中央',
      '画像の中央から右へ 1 度',
      '画像の中央から右へ 90 度',
      '画像の中央から左へ 1 度',
      '画像の中央の反対側',
      '画像の中央の反対側',
    ]);
  });

  it('R3: 見本を左へずらす割合は、いつも 1 枚分より小さい', () => {
    expect([0, 90, 180, -90, -180].map(stripShift)).toEqual([0, 0.25, 0.5, 0.75, 0.5]);
  });

  it('R3: 中央に戻したら項目ごと消し、ほかの項目は残す', () => {
    expect(withTurn(beach(90), 0)).toEqual(beach());
    expect(withTurn(photo(), -45)).toEqual(photo(-45));
  });

  it('R1: 0 は、書いていないのと同じとみなす（編集画面で中央に戻しただけで「変更あり」にしない）', () => {
    for (const make1 of [beach, photo]) {
      expect(sameConfig(make(make1(0)), make(make1()))).toBe(true);
      expect(sameConfig(make(make1(0)), make(make1(90)))).toBe(false);
      expect(sameConfig(make(make1()), make(make1(90)))).toBe(false);
    }
  });

  it('R6: 同じ背景で書き忘れたら前の値を残し、戻し方を伝える', () => {
    for (const make1 of [beach, photo]) {
      const previous = make(make1(90));
      expect(keepOmitted(previous, make(make1())).background).toEqual(make1(90));
      expect(keptNotice(previous, make(make1()))).toBe(
        'background.turn（90）は書かれていなかったので、前の値を残しました。画像の中央を正面に戻すときは background.turn に 0 を書いてください。',
      );
      expect(keepOmitted(previous, make(make1(0))).background).toEqual(make1(0));
      expect(keptNotice(previous, make(make1(0)))).toBe('');
    }
  });

  it('R4・R6: 別の景色・画像に替えたら引き継がず、前が中央なら伝えない', () => {
    const forest: Background = { type: 'scene', scene: 'bamboo-path' };
    const other: Background = { type: 'image', file: 'image-2.jpg' };
    for (const [before, after] of [
      [beach(90), forest],
      [beach(90), photo()],
      [photo(90), other],
      [beach(), beach()],
      [beach(0), beach()],
    ] as const) {
      expect(keptNotice(make(before), make(after))).toBe('');
      expect(keepOmitted(make(before), make(after)).background.turn ?? 0).toBe(0);
    }
  });
});
