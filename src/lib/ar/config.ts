import { z } from 'zod';
import { type Ar360Config, Ar360ConfigSchema, parseAr360Config } from '../ar360/config.ts';
import {
  type ImageTrackingConfig,
  ImageTrackingConfigSchema,
  parseImageTrackingConfig,
} from '../imageTracking/config.ts';

/** 作れる AR の設定。arType で見分ける（360 度は arType が無いことがある） */
export type ArConfig = Ar360Config | ImageTrackingConfig;

export type ArParseResult = { ok: true; config: ArConfig } | { ok: false; errors: string[] };

export function isImageTracking(config: ArConfig): config is ImageTrackingConfig {
  return config.arType === 'imageTracking';
}

/** 設定を arType で振り分けて確かめる。arType が imageTracking でないものは 360 度として確かめる */
export function parseArConfig(value: unknown): ArParseResult {
  const tagged =
    typeof value === 'object' &&
    value !== null &&
    (value as { arType?: unknown }).arType === 'imageTracking';
  return tagged ? parseImageTrackingConfig(value) : parseAr360Config(value);
}

/** 保存したプロジェクトを読むときの形の確かめ（相互の決まりは書き出す前に確かめているので、形だけを見る） */
export const ArConfigSchema = z.union([ImageTrackingConfigSchema, Ar360ConfigSchema]);
