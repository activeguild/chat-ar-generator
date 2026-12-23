import { type ArConfig, isImageTracking } from '../ar/config';
import type { ImageTrackingConfig } from '../imageTracking/config';

/** 置いた物（画像トラッキングでは 3D の形とタップの演出）の色をまとめて変える配色のセット（docs/specs/editor-palette.md） */
export type Palette = { name: string; colors: readonly string[] };

export const PALETTES: readonly Palette[] = [
  { name: 'はっきり', colors: ['#F2994A', '#2EC4B6', '#FFD166', '#EF476F', '#118AB2'] },
  { name: 'パステル', colors: ['#FFC6D9', '#BDE0FE', '#CDEAC0', '#FFF1B6', '#D7C6FF'] },
  { name: 'さくら', colors: ['#F7A8C4', '#FFD6E3', '#E56B94', '#FFFFFF', '#B8D8A8'] },
  { name: '海', colors: ['#0B6FB8', '#38B6D8', '#9BE3E8', '#F4F1DE', '#FF8A6B'] },
  { name: '森', colors: ['#2F7D4F', '#8BBF5A', '#D9C36A', '#A4683B', '#F2E9D0'] },
  { name: '夕焼け', colors: ['#FF7A45', '#FFB347', '#E8507A', '#8A4FBF', '#FFE0A3'] },
  { name: '夜に映える色', colors: ['#FF3CAC', '#00E5FF', '#B6FF3B', '#FFE93B', '#9B5CFF'] },
  { name: 'クリスマス', colors: ['#C81E3A', '#1E8E3E', '#F4C542', '#FFFFFF'] },
  { name: '金と白', colors: ['#D4AF37', '#FFFFFF', '#B88A2A', '#F7E7B4'] },
  { name: '和の色', colors: ['#C73E3A', '#264E86', '#E6B422', '#F7F2E7', '#5B8C5A'] },
];

const colorAt = ({ colors }: Palette, index: number) => colors[index % colors.length] as string;

const tapColors = ({ features: { tap } }: ImageTrackingConfig): string[] =>
  tap === undefined || tap.type === 'none' ? [] : tap.colors;

/** 配色で変わる色のまとまり。まとまりごとに 1 色目から割り当てる */
function colorGroups(config: ArConfig): string[][] {
  if (!isImageTracking(config)) return [config.objects.map((o) => o.color)];
  return [config.parts.flatMap((p) => (p.type === 'shape' ? [p.color] : [])), tapColors(config)];
}

/** 配色で変わる色が 1 つでもあるか */
export const hasPaletteColors = (config: ArConfig) => colorGroups(config).some((g) => g.length > 0);

/** 全部の色が、この配色を割り当てたとおりか */
export const usesPalette = (config: ArConfig, palette: Palette) =>
  colorGroups(config).every((group) =>
    group.every((color, i) => color.toUpperCase() === colorAt(palette, i)),
  );

function applyToParts(config: ImageTrackingConfig, palette: Palette): ImageTrackingConfig {
  let shapes = 0;
  const parts = config.parts.map((p) => {
    if (p.type !== 'shape') return p;
    const color = colorAt(palette, shapes);
    shapes += 1;
    return { ...p, color };
  });
  const { tap } = config.features;
  if (tap === undefined || tap.type === 'none') return { ...config, parts };
  const colors = tap.colors.map((_, i) => colorAt(palette, i));
  return { ...config, parts, features: { ...config.features, tap: { ...tap, colors } } };
}

/** 一覧の順に配色の色を割り当てる（足りなければ最初の色に戻る）。色のほかは変えない */
export function applyPalette<T extends ArConfig>(config: T, palette: Palette): T;
export function applyPalette(config: ArConfig, palette: Palette): ArConfig {
  // 小文字で書かれた同じ色を大文字に直すだけの変更を作らない（元に戻す・確定が、見た目の変わらない変更で押せてしまう）
  if (usesPalette(config, palette)) return config;
  if (isImageTracking(config)) return applyToParts(config, palette);
  return {
    ...config,
    objects: config.objects.map((o, i) => ({ ...o, color: colorAt(palette, i) })),
  };
}
