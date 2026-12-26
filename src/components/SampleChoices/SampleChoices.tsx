import { createComponentImplementation } from '@a2ui/react';
import { Catalog } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { Gift, Heart, Music2, Square, Star, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { LpSchema } from '../../lib/ar360/config';
import { type LookSample, SAMPLE_CHOICES_CATALOG_ID } from '../../lib/chat/a2ui';
import {
  playClearSoundSample,
  playSoundSample,
  playTapSoundSample,
  stopSoundSample,
} from '../../lib/ui/soundSample';
import { IconButton } from '../IconButton/IconButton';
import styles from './SampleChoices.module.scss';

type Props = {
  options: {
    label: string;
    value: string;
    image?: string;
    colors?: string[];
    look?: LookSample;
    /** 物の揺れ方の値 */
    motion?: string;
    /** 物の登場のしかた（前置きの付いた値） */
    entrance?: string;
    /** LP の見出しの飾りか開始ボタンの動き（前置きの付いた値） */
    accent?: string;
    /** 物を押したときの演出の値 */
    tap?: string;
    /** 弾ける代わりに、上から降るか（画像トラッキング） */
    tapFalls?: boolean;
    /** 画像を見つけたときの光の値（画像トラッキング） */
    foundLight?: string;
    /** 環境音の値 */
    sound?: string;
    /** 押したときの音の値 */
    tapSound?: string;
    /** クリアの音の値 */
    clearSound?: string;
  }[];
  multiple: boolean;
  /** A2UI のデータがまだ無い間は undefined */
  value: string[] | undefined;
  setValue: (value: string[]) => void;
  /** 格子の名前（読み上げ） */
  label?: string;
  /** 編集画面の右の細い列に置くか。2 列は並べる（1 列だと縦に長すぎて見比べられない） */
  narrow?: boolean;
};

// alt が空でも、読めない画像には壊れた印が出るため、読めなければ画像ごと外す
function Sample({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return <img className={styles.sample} src={src} alt="" onError={() => setBroken(true)} />;
}

function Colors({ colors }: { colors: string[] }) {
  return (
    <span className={styles.colors} aria-hidden="true">
      {colors.map((color, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 同じ色が 2 度出ることがあり、並びは変わらないため
        <span key={index} style={{ background: color }} />
      ))}
    </span>
  );
}

/** 開始画面（LP）の小さな見本。文字は例 */
function Look({ look }: { look: LookSample }) {
  return (
    <span
      className={`${styles.look} ${styles[`font-${look.font}`]}`}
      style={{ background: look.background, color: look.textColor }}
      aria-hidden="true"
    >
      <span className={styles.lookTitle}>タイトル</span>
      <span
        className={`${styles.lookButton} ${styles[look.buttonRadius]}`}
        style={{ background: look.buttonColor, color: look.buttonTextColor }}
      >
        はじめる
      </span>
    </span>
  );
}

/** 物の揺れ方の見本。左右の傾きが分かるように、丸くない印を動かす */
export function Motion({ motion }: { motion: string }) {
  return (
    <span className={styles.motion} aria-hidden="true">
      <Gift data-motion={motion} />
    </span>
  );
}

/** 物の登場のしかたの見本。登場をくり返す */
export function Entrance({ entrance }: { entrance: string }) {
  return (
    <span className={`${styles.motion} ${styles.entrance}`} aria-hidden="true">
      <Gift data-entrance={entrance} />
    </span>
  );
}

/** LP の見出しの飾りか、開始ボタンの動きの見本。文字は例 */
export function LpAccent({ accent }: { accent: string }) {
  return (
    <span className={styles.accent} aria-hidden="true">
      <span data-accent={accent}>{accent.startsWith('lpgo-') ? 'はじめる' : 'タイトル'}</span>
    </span>
  );
}

const TAP_PIECES = Array.from({ length: 10 }, (_, i) => i);

/** 物を押したときの演出の見本。粒が弾ける（降る）のをくり返す。粒の場所は CSS で決める */
export function Tap({ tap, falls }: { tap: string; falls: boolean }) {
  return (
    <span
      className={`${styles.motion} ${falls ? styles.tapFall : styles.tapBurst}`}
      aria-hidden="true"
    >
      <Gift />
      {tap !== 'none' &&
        TAP_PIECES.map((i) => (
          <span key={i} data-piece={tap}>
            {tap === 'hearts' && <Heart />}
            {tap === 'stars' && <Star />}
            {tap === 'notes' && <Music2 />}
          </span>
        ))}
    </span>
  );
}

const LIGHT_EDGES = ['top', 'right', 'bottom', 'left'];
const LIGHT_RINGS = [0, 1, 2];

/** 画像を見つけたときの光の見本。かざす画像の面を光が走り、中身の印が出るのをくり返す */
export function FoundLight({ light }: { light: string }) {
  return (
    <span className={styles.foundLight} data-light={light} aria-hidden="true">
      <span className={styles.lightTarget}>
        {light === 'frame' && (
          <span className={styles.lightFrame}>
            {LIGHT_EDGES.map((edge) => (
              <span key={edge} className={styles.lightEdge} data-edge={edge} />
            ))}
          </span>
        )}
        {light === 'sweep' && <span className={styles.lightRay} />}
        {light === 'ripple' &&
          LIGHT_RINGS.map((i) => <span key={i} className={styles.lightRing} />)}
      </span>
      {/* 光が替わったら作り直す。使い回すと、中身の動きだけが前の続きから始まり、光とずれる */}
      <Gift key={light} />
    </span>
  );
}

type ListenProps = {
  /** 鳴らし始める。止まったら onStop を呼び、鳴らせなければ false を返す */
  play: (onStop: () => void) => boolean;
  name: string;
};

/** 音の試し聞き。選ぶボタンの中には置けないので、見本の場所に重ねる */
function Listen({ play, name }: ListenProps) {
  const [state, setState] = useState<'idle' | 'playing' | 'failed'>('idle');
  const playing = useRef(false);
  useEffect(
    () => () => {
      if (playing.current) stopSoundSample();
    },
    [],
  );
  const change = (next: boolean) => {
    playing.current = next;
    setState(next ? 'playing' : 'idle');
  };
  const listen = () => {
    if (play(() => change(false))) change(true);
    else setState('failed');
  };
  return (
    <span className={styles.listen}>
      {state === 'failed' ? (
        <IconButton icon={VolumeX} label={`この端末では「${name}」を鳴らせません`} disabled />
      ) : (
        <IconButton
          icon={state === 'playing' ? Square : Volume2}
          label={state === 'playing' ? `「${name}」を止める` : `「${name}」を聞く`}
          onClick={state === 'playing' ? stopSoundSample : listen}
        />
      )}
    </span>
  );
}

function Sound({
  option: { sound, tapSound, clearSound, label },
}: {
  option: Props['options'][number];
}) {
  if (sound !== undefined) {
    return <Listen play={(onStop) => playSoundSample(sound, onStop)} name={label} />;
  }
  if (tapSound !== undefined) {
    return <Listen play={(onStop) => playTapSoundSample(tapSound, onStop)} name={label} />;
  }
  if (clearSound !== undefined) {
    return <Listen play={(onStop) => playClearSoundSample(clearSound, onStop)} name={label} />;
  }
  return null;
}

/**
 * 型・景色・形・周囲の演出・LP の部品の画像（docs/specs/preset-choice-samples.md など）や色の帯（docs/specs/color-choice-samples.md）・LP の見た目（docs/specs/look-choice-samples.md）の見本・物の揺れ方の動く見本（docs/specs/motion-choice-samples.md）・登場のしかたの動く見本（docs/specs/entrance-choice-samples.md）・LP の見出しの飾りと開始ボタンの動きの見本（docs/specs/lp-accent-choice-samples.md）・物を押したときの演出の動く見本（docs/specs/tap-choice-samples.md）・画像を見つけたときの光の動く見本（docs/specs/found-light-choice-samples.md）を見て、環境音・押したときの音は聞いて（docs/specs/sound-choice-samples.md・tap-sound-choice-samples.md）選ぶ選択肢。
 * 選び方は A2UI のチップと同じ。編集画面の形・並べ方・揺れ方・登場のしかた・押したときの演出・見つけたときの光・周囲の演出・LP の背景の模様・見出しの飾り・ボタンの動きの見本（SamplePicker）と環境音（docs/specs/editor-sound-samples.md）・押したときの音（docs/specs/ar360-tap-sound.md）・クリアの音（docs/specs/find-game-clear-sound.md）でも使う
 */
export function SampleChoices({
  options,
  multiple,
  value = [],
  setValue,
  label,
  narrow = false,
}: Props) {
  const choose = (chosen: string) => {
    if (!multiple) setValue([chosen]);
    else if (value.includes(chosen)) setValue(value.filter((v) => v !== chosen));
    else setValue([...value, chosen]);
  };
  return (
    <ul className={narrow ? `${styles.list} ${styles.narrow}` : styles.list} aria-label={label}>
      {options.map((option) => (
        <li key={option.value} className={styles.item}>
          <button
            type="button"
            className={styles.choice}
            aria-pressed={value.includes(option.value)}
            onClick={() => choose(option.value)}
          >
            {option.image !== undefined && <Sample src={option.image} />}
            {option.look !== undefined && <Look look={option.look} />}
            {option.colors !== undefined && <Colors colors={option.colors} />}
            {option.motion !== undefined && <Motion motion={option.motion} />}
            {option.entrance !== undefined && <Entrance entrance={option.entrance} />}
            {option.accent !== undefined && <LpAccent accent={option.accent} />}
            {option.tap !== undefined && <Tap tap={option.tap} falls={option.tapFalls === true} />}
            {option.foundLight !== undefined && <FoundLight light={option.foundLight} />}
            {(option.sound ?? option.tapSound ?? option.clearSound) !== undefined && (
              <span className={styles.sound} aria-hidden="true" />
            )}
            <span>{option.label}</span>
          </button>
          <Sound option={option} />
        </li>
      ))}
    </ul>
  );
}

const SampleChoicesApi = {
  name: 'SampleChoices',
  schema: z.object({
    options: z.array(
      z.object({
        label: z.string(),
        value: z.string(),
        image: z.string().optional(),
        colors: z.array(z.string()).optional(),
        look: z
          .object({
            background: z.string(),
            textColor: z.string(),
            buttonColor: z.string(),
            buttonTextColor: z.string(),
            font: LpSchema.shape.font,
            buttonRadius: LpSchema.shape.buttonRadius,
          })
          .optional(),
        motion: z.string().optional(),
        entrance: z.string().optional(),
        accent: z.string().optional(),
        tap: z.string().optional(),
        tapFalls: z.boolean().optional(),
        foundLight: z.string().optional(),
        sound: z.string().optional(),
        tapSound: z.string().optional(),
      }),
    ),
    multiple: z.boolean(),
    value: CommonSchemas.DynamicStringList,
  }),
};

/** basic カタログに、見本つきの選択肢を足したもの */
export const sampleChoicesCatalog = new Catalog(
  SAMPLE_CHOICES_CATALOG_ID,
  '1.0',
  [
    ...basicCatalog.components.values(),
    createComponentImplementation(SampleChoicesApi, ({ props }) => (
      <SampleChoices
        options={props.options}
        multiple={props.multiple}
        value={props.value}
        setValue={props.setValue}
      />
    )),
  ],
  [...basicCatalog.functions.values()],
  { themeSchema: basicCatalog.themeSchema },
);
