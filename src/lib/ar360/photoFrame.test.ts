import { describe, expect, it } from 'vitest';
import {
  confettiPieces,
  drawFrame,
  frameColors,
  frameLayout,
} from '../../../runtime/photo-frame.js';
import { PHOTO_FRAMES } from './config';

const lp = { buttonColor: '#d23b5b', buttonTextColor: '#fff0f0' };

describe('frameLayout（写真に枠を継ぎ足した紙の大きさ）', () => {
  it('「なし」で文字も無ければ、画面の描画と同じ大きさ', () => {
    expect(frameLayout(780, 1688, 'none', 0)).toMatchObject({
      x: 0,
      y: 0,
      width: 780,
      height: 1688,
    });
  });

  it('「なし」で文字があれば、いままでどおり帯の高さだけ下に伸ばし、文字を帯の中央に置く', () => {
    expect(frameLayout(780, 1688, 'none', 112)).toEqual({
      x: 0,
      y: 0,
      width: 780,
      height: 1800,
      captionY: 1744,
    });
  });

  it.each(['white', 'color', 'confetti', 'gold'])(
    '%s は、四方に短い辺の 6%% のふちを足す',
    (frame) => {
      const paper = { x: 47, y: 47, width: 874, height: 1782 };
      expect(frameLayout(780, 1688, frame, 0)).toMatchObject(paper);
      // 横長でも短い辺で決まる
      expect(frameLayout(1688, 780, frame, 0)).toMatchObject({ width: 1782, height: 874 });
    },
  );

  it('instant は、下のふちだけ短い辺の 22% にする', () => {
    expect(frameLayout(780, 1688, 'instant', 0)).toMatchObject({
      x: 47,
      y: 47,
      width: 874,
      height: 1907,
    });
  });

  it('文字があれば、下のふちを文字の帯に線と離す幅を足した高さまで広げ、ふちの中央に置く', () => {
    const bottom = 112 + 35;
    expect(frameLayout(780, 1688, 'gold', 112)).toMatchObject({
      height: 47 + 1688 + bottom,
      captionY: 47 + 1688 + bottom / 2,
    });
    // instant の下のふちは、もとから足りている
    expect(frameLayout(780, 1688, 'instant', 112)).toMatchObject({ height: 1907 });
  });
});

describe('frameColors（枠の地と文字の色）', () => {
  it('「なし」の帯と「ボタンの色」は、LP の開始ボタンの色', () => {
    const colors = { ground: lp.buttonColor, text: lp.buttonTextColor };
    expect(frameColors('none', lp)).toEqual(colors);
    expect(frameColors('color', lp)).toEqual(colors);
  });

  it('ほかの枠は、ボタンの色によらず読める濃い色の文字', () => {
    for (const frame of ['white', 'instant', 'confetti']) {
      expect(frameColors(frame, lp)).toEqual({ ground: '#ffffff', text: '#2b2b2b' });
    }
    expect(frameColors('gold', lp)).toEqual({ ground: '#fffaf0', text: '#5c4413' });
  });
});

// 文字は、下のふちの中央に短い辺の 5.5% の大きさで入る
const captionTop = (paper: { captionY: number }, short: number) =>
  paper.captionY - (short * 0.055) / 2;

describe('confettiPieces（紙吹雪）', () => {
  it.each([
    ['縦長', 390, 844],
    ['横長', 844, 390],
    ['正方形', 600, 600],
  ])('%s で、四辺すべてに散らし、紙からも写真・文字にもはみ出さない', (_name, width, height) => {
    const short = Math.min(width, height);
    const paper = frameLayout(width, height, 'confetti', Math.round(short * 0.055 * 2.6));
    const pieces = confettiPieces(paper.width, paper.height, short);
    // 紙片の中心から角までの長さ
    const half = Math.hypot(short * 0.011, short * 0.006);
    const captionBottom = paper.height - (captionTop(paper, short) + short * 0.055);
    const sides = new Set<string>();
    for (const { x, y } of pieces) {
      const edges: [string, number][] = [
        ['上', y],
        ['左', x],
        ['右', paper.width - x],
        ['下', paper.height - y],
      ];
      const [side, depth] = edges.sort((a, b) => a[1] - b[1])[0] as [string, number];
      sides.add(side);
      expect(depth - half).toBeGreaterThan(0);
      expect(depth + half).toBeLessThan(side === '下' ? captionBottom : paper.x);
    }
    expect(sides.size).toBe(4);
  });

  it('同じ大きさなら、いつも同じ並び', () => {
    expect(confettiPieces(874, 1782, 780)).toEqual(confettiPieces(874, 1782, 780));
  });

  it.each([
    [780, 0],
    [0, 1688],
  ])('描画の大きさが %i×%i（埋め込みの欄を閉じたなど）なら 1 つも散らさない', (width, height) => {
    // 間隔も 0 になるので、散らそうとすると終わらない
    expect(confettiPieces(width, height, 0)).toEqual([]);
  });

  it('5 色を使う', () => {
    expect(new Set(confettiPieces(874, 1782, 780).map((p) => p.color)).size).toBe(5);
  });
});

describe('drawFrame', () => {
  const draw = (frame: string) => {
    const calls: [string, ...unknown[]][] = [];
    const g = new Proxy({} as Record<string, unknown>, {
      get: (target, key: string) =>
        key in target
          ? target[key]
          : (...args: unknown[]) =>
              calls.push([key, ...args, target.strokeStyle, target.fillStyle]),
    });
    const paper = frameLayout(780, 1688, frame, 112);
    drawFrame(g, paper, 780, frame, frameColors(frame, lp));
    const lines = calls.filter(([name]) => name === 'strokeRect');
    return { calls, lines, paper, lineWidth: g.lineWidth as number };
  };

  it.each([...PHOTO_FRAMES])('%s は、紙の全体を地の色で塗ってから飾る', (frame) => {
    const { calls, paper } = draw(frame);
    expect(calls[0]).toEqual([
      'fillRect',
      0,
      0,
      paper.width,
      paper.height,
      undefined,
      frameColors(frame, lp).ground,
    ]);
  });

  it('線は「なし」に無く、color は文字の色で 1 本、gold は金で 2 本', () => {
    expect(draw('none').calls).toHaveLength(1);
    expect(draw('color').lines.map((l) => l[5])).toEqual([lp.buttonTextColor]);
    expect(draw('gold').lines.map((l) => l[5])).toEqual(['#b08d3a', '#b08d3a']);
  });

  it.each(['color', 'gold'])('%s の線は、写真にも文字にも重ならない', (frame) => {
    const { lines, paper, lineWidth } = draw(frame);
    const inner = (lines.at(-1)?.[1] as number) + lineWidth / 2;
    expect(inner).toBeLessThan(paper.x);
    expect(inner).toBeLessThan(paper.height - (captionTop(paper, 780) + 780 * 0.055));
  });

  it('紙吹雪は confetti にだけ描き、紙片の数だけ塗る', () => {
    const { calls, paper } = draw('confetti');
    const painted = calls.filter(([name]) => name === 'fill' || name === 'fillRect').length - 1;
    expect(painted).toBe(confettiPieces(paper.width, paper.height, 780).length);
    expect(draw('white').calls.filter(([name]) => name === 'fillRect')).toHaveLength(1);
  });
});
