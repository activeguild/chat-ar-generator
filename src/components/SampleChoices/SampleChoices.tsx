import { createComponentImplementation } from '@a2ui/react';
import { Catalog } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { useState } from 'react';
import { z } from 'zod';
import { SAMPLE_CHOICES_CATALOG_ID } from '../../lib/chat/a2ui';
import styles from './SampleChoices.module.scss';

type Props = {
  options: { label: string; value: string; image?: string; colors?: string[] }[];
  multiple: boolean;
  /** A2UI のデータがまだ無い間は undefined */
  value: string[] | undefined;
  setValue: (value: string[]) => void;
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

/**
 * 型・景色・形の画像（docs/specs/preset-choice-samples.md など）や色の帯（docs/specs/color-choice-samples.md）の見本を見て選ぶ選択肢。
 * 選び方は A2UI のチップと同じ
 */
export function SampleChoices({ options, multiple, value = [], setValue }: Props) {
  const choose = (chosen: string) => {
    if (!multiple) setValue([chosen]);
    else if (value.includes(chosen)) setValue(value.filter((v) => v !== chosen));
    else setValue([...value, chosen]);
  };
  return (
    <ul className={styles.list}>
      {options.map((option) => (
        <li key={option.value}>
          <button
            type="button"
            className={styles.choice}
            aria-pressed={value.includes(option.value)}
            onClick={() => choose(option.value)}
          >
            {option.image !== undefined && <Sample src={option.image} />}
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
