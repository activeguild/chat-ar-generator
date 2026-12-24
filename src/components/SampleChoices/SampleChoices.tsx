import { createComponentImplementation } from '@a2ui/react';
import { Catalog } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { useState } from 'react';
import { z } from 'zod';
import { LpSchema } from '../../lib/ar360/config';
import { type LookSample, SAMPLE_CHOICES_CATALOG_ID } from '../../lib/chat/a2ui';
import styles from './SampleChoices.module.scss';

type Props = {
  options: { label: string; value: string; image?: string; colors?: string[]; look?: LookSample }[];
  multiple: boolean;
  /** A2UI のデータがまだ無い間は undefined */
  value: string[] | undefined;
  setValue: (value: string[]) => void;
  /** 格子の名前（読み上げ） */
  label?: string;
  className?: string;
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

/**
 * 型・景色・形・周囲の演出の画像（docs/specs/preset-choice-samples.md など）や色の帯（docs/specs/color-choice-samples.md）・LP の見た目（docs/specs/look-choice-samples.md）の見本を見て選ぶ選択肢。
 * 選び方は A2UI のチップと同じ。編集画面の形の見本（ShapePicker）でも使う
 */
export function SampleChoices({
  options,
  multiple,
  value = [],
  setValue,
  label,
  className,
}: Props) {
  const choose = (chosen: string) => {
    if (!multiple) setValue([chosen]);
    else if (value.includes(chosen)) setValue(value.filter((v) => v !== chosen));
    else setValue([...value, chosen]);
  };
  return (
    <ul className={[styles.list, className].filter(Boolean).join(' ')} aria-label={label}>
      {options.map((option) => (
        <li key={option.value}>
          <button
            type="button"
            className={styles.choice}
            aria-pressed={value.includes(option.value)}
            onClick={() => choose(option.value)}
          >
            {option.image !== undefined && <Sample src={option.image} />}
            {option.look !== undefined && <Look look={option.look} />}
            {option.colors !== undefined && <Colors colors={option.colors} />}
            <span>{option.label}</span>
          </button>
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
