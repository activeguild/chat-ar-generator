import { describe, expect, it, vi } from 'vitest';
import { captionBand, photoDay, photoText } from '../../../runtime/photo-paper.js';

/** 1 文字の幅が文字の大きさと同じ書体（全角）で測ったふりをする */
const fullWidth = (count: number) => (fontSize: number) => fontSize * count;

describe('captionBand（写真の下に付ける文字の帯）', () => {
  it.each([
    [780, 1688],
    [1688, 780],
  ])('短い文字は、写真（%i×%i）の短い辺に合わせた大きさのまま', (width, height) => {
    const band = captionBand(width, height, fullWidth(8));
    expect(band.fontSize).toBeCloseTo(780 * 0.055, 5);
    // 文字の上下に、文字の半分より広い余白を取る
    expect(band.height).toBeGreaterThan(band.fontSize * 2);
    expect(Number.isInteger(band.height)).toBe(true);
  });

  it('全角 30 文字は、帯の幅の 9 割ちょうどまで縮める（1 行のまま、帯の高さは変えない）', () => {
    const short = captionBand(780, 1688, fullWidth(1));
    const long = captionBand(780, 1688, fullWidth(30));
    expect(long.fontSize * 30).toBeCloseTo(780 * 0.9, 5);
    expect(long.height).toBe(short.height);
  });

  it('30 文字を超えても、帯の幅の 9 割に収める（編集画面の見本では、打っている途中の長い文字も描く）', () => {
    const band = captionBand(540, 720, fullWidth(100));
    expect(band.fontSize * 100).toBeCloseTo(540 * 0.9, 5);
    expect(band.height).toBe(captionBand(540, 720, fullWidth(1)).height);
  });

  it('9 割にちょうど収まる長さなら縮めない', () => {
    const base = 1000 * 0.055;
    const band = captionBand(1000, 1000, () => 900);
    expect(band.fontSize).toBeCloseTo(base, 5);
    expect(captionBand(1000, 1000, () => 901).fontSize).toBeLessThan(base);
  });
});

describe('photoDay（撮った日付。photo-date.md の R1）', () => {
  it('年 4 桁・月と日 2 桁を点でつなぐ', () => {
    expect(photoDay(new Date(2026, 11, 25, 9, 5))).toBe('2026.12.25');
    expect(photoDay(new Date(2026, 0, 5, 23, 59, 59))).toBe('2026.01.05');
  });

  it.each([
    ['Asia/Tokyo', '2026.01.01'],
    ['America/New_York', '2025.12.31'],
  ])('端末の時間帯（%s）の日付にする', (zone, day) => {
    vi.stubEnv('TZ', zone);
    expect(photoDay(new Date('2025-12-31T15:30:00Z'))).toBe(day);
  });
});

describe('photoText（写真の下に入れる文字と日付。photo-date.md の R2）', () => {
  const measure = (text: string, size: number) => text.length * size;
  const DATE = '2026.12.25';
  const base = 780 * 0.055;
  type Line = { text: string; fontSize: number; dy: number };
  type TwoLines = [Line, Line];

  it('どちらも無ければ、帯を付けない', () => {
    expect(photoText(780, 1688, { caption: '', date: '' }, measure)).toEqual({
      height: 0,
      lines: [],
    });
  });

  it.each([
    ['文字だけ', { caption: '#春フェス', date: '' }, '#春フェス'],
    ['日付だけ', { caption: '', date: DATE }, DATE],
  ])('%s なら、いままでの文字の帯と同じ高さ・大きさで、中央に 1 行', (_name, content, text) => {
    const band = captionBand(780, 1688, (size: number) => measure(text, size));
    expect(photoText(780, 1688, content, measure)).toEqual({
      height: band.height,
      lines: [{ text, fontSize: band.fontSize, dy: 0 }],
    });
  });

  it.each([
    [780, 1688],
    [1688, 780],
  ])('両方あれば、文字の下に 7 割の大きさの日付を並べる（%i×%i）', (width, height) => {
    const { height: band, lines } = photoText(
      width,
      height,
      { caption: '#春フェス', date: DATE },
      measure,
    );
    expect(lines.map((l) => l.text)).toEqual(['#春フェス', DATE]);
    const [caption, date] = lines as TwoLines;
    expect(caption.fontSize).toBeCloseTo(base, 5);
    expect(date.fontSize).toBeCloseTo(base * 0.7, 5);
    // 2 行が重ならず、上下に同じだけ余白が残る
    const gap = date.dy - date.fontSize / 2 - (caption.dy + caption.fontSize / 2);
    const top = band / 2 + caption.dy - caption.fontSize / 2;
    const bottom = band / 2 - date.dy - date.fontSize / 2;
    expect(gap).toBeGreaterThan(date.fontSize * 0.3);
    expect(top).toBeGreaterThan(base * 0.7);
    expect(Math.abs(top - bottom)).toBeLessThan(1);
    expect(Number.isInteger(band)).toBe(true);
  });

  it('長い文字を縮めても、日付の大きさと帯の高さは変えない', () => {
    const short = photoText(780, 1688, { caption: 'あ', date: DATE }, measure);
    const long = photoText(780, 1688, { caption: 'あ'.repeat(30), date: DATE }, measure);
    expect((long.lines as TwoLines)[0].fontSize * 30).toBeCloseTo(780 * 0.9, 5);
    expect(long.lines[1]).toEqual(short.lines[1]);
    expect(long.height).toBe(short.height);
  });
});
