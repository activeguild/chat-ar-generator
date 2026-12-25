'use client';

import { A2uiSurface, MarkdownComponentContext } from '@a2ui/react';
import { MessageProcessor } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { useEffect, useRef, useState } from 'react';
import {
  type Answer,
  answerFromAction,
  buildQuestionMessages,
  surfaceIdFor,
} from '../../lib/chat/a2ui';
import type { Question } from '../../lib/projects/types';
import { stopSoundSample } from '../../lib/ui/soundSample';
import { sampleChoicesCatalog } from '../SampleChoices/SampleChoices';
import styles from './QuestionCard.module.scss';

type Props = {
  question: Question;
  /** 返答待ちのあいだは送信できない */
  disabled: boolean;
  /** 「残りはお任せで仕上げる」を出すか */
  finishable: boolean;
  onAnswer: (answer: Answer) => void;
};

// A2UI の Text は Markdown の描画を画面に任せる。Claude の文を HTML として解釈しないよう、そのまま文字で出す
function PlainText({ markdown }: { markdown: string }) {
  return <span className={styles.text}>{markdown}</span>;
}

/** Claude の質問を A2UI のサーフェス（選択肢・自由記述・送信ボタン・残りを任せるボタン）で表示する */
export function QuestionCard({ question, disabled, finishable, onAnswer }: Props) {
  // A2UI の送信ボタンは作ったときの処理を呼ぶので、最新の props は ref から読む
  const latest = useRef({ disabled, onAnswer });
  useEffect(() => {
    latest.current = { disabled, onAnswer };
  });

  // 送った後は選択肢を押せない（止めるボタンも押せない）ので、試し聞きを止める
  useEffect(() => {
    if (disabled) stopSoundSample();
  }, [disabled]);

  const [surface] = useState(() => {
    const processor = new MessageProcessor([basicCatalog, sampleChoicesCatalog], (action) => {
      const answer = answerFromAction(action);
      if (answer === null || latest.current.disabled) return;
      latest.current.onAnswer(answer);
    });
    processor.processMessages(buildQuestionMessages(question, finishable));
    // 直前の processMessages が作るので必ずある（無ければ A2UI の検証で例外になっている）
    return processor.getSurface(surfaceIdFor(question)) as NonNullable<
      ReturnType<typeof processor.getSurface>
    >;
  });

  return (
    <section className={styles.card} aria-label="質問" aria-busy={disabled} inert={disabled}>
      <MarkdownComponentContext.Provider value={PlainText}>
        <A2uiSurface surface={surface} />
      </MarkdownComponentContext.Provider>
    </section>
  );
}
