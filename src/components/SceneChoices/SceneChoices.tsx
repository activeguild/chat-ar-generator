import { createComponentImplementation } from '@a2ui/react';
import { Catalog } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { useState } from 'react';
import { z } from 'zod';
import { SCENE_CHOICES_CATALOG_ID } from '../../lib/chat/a2ui';
import styles from './SceneChoices.module.scss';

type Props = {
  options: { label: string; value: string; image?: string }[];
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

/** 景色を見本の画像で選ぶ選択肢（docs/specs/scene-choice-samples.md）。選び方は A2UI のチップと同じ */
export function SceneChoices({ options, multiple, value = [], setValue }: Props) {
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
            <span>{option.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const SceneChoicesApi = {
  name: 'SceneChoices',
  schema: z.object({
    options: z.array(
      z.object({ label: z.string(), value: z.string(), image: z.string().optional() }),
    ),
    multiple: z.boolean(),
    value: CommonSchemas.DynamicStringList,
  }),
};

/** basic カタログに、見本つきの選択肢を足したもの */
export const sceneChoicesCatalog = new Catalog(
  SCENE_CHOICES_CATALOG_ID,
  '1.0',
  [
    ...basicCatalog.components.values(),
    createComponentImplementation(SceneChoicesApi, ({ props }) => (
      <SceneChoices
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
