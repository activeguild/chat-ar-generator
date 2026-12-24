// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { lookTo, openArea, wayTo } from '../../../runtime/ar360.js';

const DEG = Math.PI / 180;
/** 方角（度）・距離・高さに置いた物の場所 */
const at = (azimuth: number, distance: number, height = 0) => ({
  x: Math.sin(azimuth * DEG) * distance,
  y: height,
  z: -Math.cos(azimuth * DEG) * distance,
});

describe('lookTo（物を画面の中央に映す向き。editor-look-at-selected.md の R2）', () => {
  it.each([
    ['正面から右', 0, 90, 90],
    ['正面から左', 0, 270, -90],
    ['北をまたいで右', 350, 100, 460],
    ['北をまたいで左', 10, 300, -60],
    ['何周も見回した後', 730, 20, 740],
    ['左に何周も見回した後', -730, 350, -730],
  ])('%s: %i 度を向いていて方角 %i 度なら、近い方から回って %i 度', (_name, from, azimuth, to) => {
    expect(lookTo(at(azimuth, 3), from * DEG).yaw / DEG).toBeCloseTo(to);
  });

  it('真後ろへは 180 度だけ回る', () => {
    expect(Math.abs(lookTo(at(180, 3), 0).yaw / DEG)).toBeCloseTo(180);
  });

  it('高さに合わせて見上げる・見下ろす', () => {
    expect(lookTo(at(90, 2, 2), 0).pitch / DEG).toBeCloseTo(45);
    expect(lookTo(at(90, 2, -2), 0).pitch / DEG).toBeCloseTo(-45);
  });

  it('ほぼ真上・真下でも、見回せる上限（80 度）まで', () => {
    expect(lookTo(at(0, 1, 5), 0).pitch / DEG).toBeCloseTo(78.69);
    expect(lookTo(at(0, 0.5, 5), 0).pitch / DEG).toBeCloseTo(80);
    expect(lookTo(at(0, 0.1, -2), 0).pitch / DEG).toBeCloseTo(-80);
  });

  it('raise の角度だけ、画面の中央より上に映す（info-tour.md の R4）', () => {
    expect(lookTo(at(90, 2, 2), 0, 15 * DEG).pitch / DEG).toBeCloseTo(30);
    expect(lookTo(at(0, 0.1, -2), 0, 15 * DEG).pitch / DEG).toBeCloseTo(-80);
  });
});

describe('openArea（説明のカードの上の、物が見える所。info-tour.md の R4・R5）', () => {
  // 上下の画角 90 度なら、画面の端は 1 m 先で中央から 1 m
  it('カードが下の 4 割を占めれば、上の端から 6 割までと、その中央を見る角度を返す', () => {
    const area = openArea(90 * DEG, 0.5, 0, 0.6);
    expect(area.width).toBeCloseTo(0.5);
    expect(area.above).toBeCloseTo(1);
    expect(area.below).toBeCloseTo(0.2);
    // 空いた所の中央は、画面の上の端から 3 割 = 中央から 0.4 上
    expect(area.raise / DEG).toBeCloseTo(21.8);
  });

  it('カードが半分より上まで来たら、中央より上だけを見える所とする', () => {
    expect(openArea(90 * DEG, 2, 0, 0.4).below).toBeCloseTo(-0.2);
  });
});

describe('openArea（上の端の部品）', () => {
  it('上の端の部品（方角の目盛りなど）に隠れる所も除く', () => {
    const area = openArea(90 * DEG, 0.5, 0.1, 0.6);
    expect(area.above).toBeCloseTo(0.8);
    expect(area.below).toBeCloseTo(0.2);
    // 空いた所の中央は、画面の上の端から 3.5 割 = 中央から 0.3 上
    expect(area.raise / DEG).toBeCloseTo(16.7);
  });
});

describe('wayTo（説明の出ている物がどちらにあるか。info-tour.md の R5）', () => {
  const area = { width: 0.5, above: 1, below: 0.2 };
  it.each([
    ['見える所', { x: 0.9, y: 1.9, z: -2 }, ''],
    ['見える所の下の端', { x: 0, y: -0.39, z: -2 }, ''],
    ['右の端の外', { x: 1.1, y: 0, z: -2 }, '右のほうにあります'],
    ['左の端の外', { x: -1.1, y: 0, z: -2 }, '左のほうにあります'],
    ['右の後ろ寄り', { x: 2, y: 0, z: 1 }, '右のほうにあります'],
    ['ほぼ真後ろ', { x: 0.5, y: 0, z: 2 }, '後ろのほうにあります'],
    ['ほぼ真後ろの左', { x: -0.5, y: 3, z: 2 }, '後ろのほうにあります'],
    ['上の端の外', { x: 0, y: 2.1, z: -2 }, '上のほうにあります'],
    ['カードの裏', { x: 0, y: -0.5, z: -2 }, '下のほうにあります'],
  ])('%s', (_name, place, text) => {
    expect(wayTo(place, area)).toBe(text);
  });
});
