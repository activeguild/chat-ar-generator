import { readFileSync } from 'node:fs';
import { fireEvent, render } from '@testing-library/react';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { Mascot } from './Mascot';

describe('Mascot', () => {
  it.each([
    ['normal', '/mascot/normal.png'],
    ['thinking', '/mascot/thinking.png'],
    ['wink', '/mascot/wink.png'],
  ] as const)('表情 %s の画像を、読み上げない装飾として出す', (expression, src) => {
    const { container } = render(<Mascot expression={expression} />);
    const img = container.querySelector('img') as HTMLImageElement;
    // next/image は読み込みの失敗を拾うために src を付け直すので、絶対 URL になる
    expect(new URL(img.src).pathname).toBe(src);
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('loading', 'eager');
    expect(img).toHaveAttribute('data-expression', expression);
    expect(img.className).toBe('mascot');
  });

  it.each(['normal', 'thinking', 'wink'])(
    '表情 %s の画像は、丸で切れない正方形で、背景が透過している',
    (expression) => {
      const { width, height, data } = PNG.sync.read(
        readFileSync(`public/mascot/${expression}.png`),
      );
      expect(width).toBe(height);
      const radius = width / 2;
      let outside = 0;
      let inside = 0;
      for (let i = 0; i < width * height; i++) {
        if (data.readUInt8(i * 4 + 3) < 128) continue;
        const distance = Math.hypot(
          (i % width) + 0.5 - radius,
          Math.floor(i / width) + 0.5 - radius,
        );
        if (distance > radius) outside++;
        else inside++;
      }
      expect(outside).toBe(0);
      expect(inside).toBeGreaterThan(0);
    },
  );

  it.each(['normal', 'thinking', 'wink'])(
    '表情 %s の画像は、顔の輪郭から中央までが透けていない（奥の白目が背景と一緒に抜けない）',
    (expression) => {
      const { width, height, data } = PNG.sync.read(
        readFileSync(`public/mascot/${expression}.png`),
      );
      const holes: string[] = [];
      // 顔のある高さだけを見る（上は帽子、下は足の間に、抜けていてよい隙間がある）
      for (let y = Math.round(height * 0.45); y < height * 0.68; y++) {
        let entered = false;
        for (let x = 0; x < width / 2; x++) {
          const opaque = data.readUInt8((y * width + x) * 4 + 3) >= 128;
          if (entered && !opaque) holes.push(`${x},${y}`);
          entered ||= opaque;
        }
        expect(entered).toBe(true);
      }
      expect(holes).toEqual([]);
    },
  );

  it('呼び出し側のクラスを足せる', () => {
    const { container } = render(<Mascot expression="normal" className="extra" />);
    expect(container.querySelector('img')?.className).toBe('mascot extra');
  });

  it('画像を読めなかったら、壊れた画像を出さずに同じ大きさの空きに置き換える', () => {
    const { container } = render(<Mascot expression="thinking" className="extra" />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    const placeholder = container.firstElementChild as HTMLElement;
    expect(placeholder.tagName).toBe('SPAN');
    expect(placeholder.className).toBe('mascot extra');
    expect(placeholder).toHaveAttribute('aria-hidden', 'true');
    expect(placeholder).toHaveAttribute('data-expression', 'thinking');
  });

  it('表情が変わったら、読めなかった印を引き継がずに新しい画像を読む', () => {
    const { container, rerender } = render(<Mascot expression="normal" />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    rerender(<Mascot expression="wink" />);
    expect(new URL((container.querySelector('img') as HTMLImageElement).src).pathname).toBe(
      '/mascot/wink.png',
    );
  });
});
