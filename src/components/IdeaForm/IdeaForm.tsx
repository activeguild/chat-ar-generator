import { type FormEvent, useId, useState } from 'react';
import { MAX_IDEA_LENGTH } from '../../lib/projects/types';
import { Button } from '../Button/Button';
import styles from './IdeaForm.module.scss';

type Props = {
  disabled: boolean;
  /** この欄から作っている最中か（ほかのボタンから作っている間は、押せないだけで文言は変えない） */
  creating: boolean;
  onSubmit: (idea: string) => void;
};

/** 作りたいものを書いて AR を作り始める欄（docs/specs/start-from-idea.md） */
export function IdeaForm({ disabled, creating, onSubmit }: Props) {
  const id = useId();
  const [text, setText] = useState('');
  const idea = text.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(idea);
  };
  return (
    <form className={styles.form} onSubmit={submit}>
      <h2 className={styles.heading}>
        <label htmlFor={id}>作りたいものを書いて始める</label>
      </h2>
      <textarea
        id={id}
        className={styles.input}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="例: 夏祭りで、金魚を 5 匹集めるゲームを作りたい"
        rows={3}
        maxLength={MAX_IDEA_LENGTH}
      />
      <Button type="submit" disabled={disabled || idea.length === 0}>
        {creating ? '作成中…' : 'この内容で作る'}
      </Button>
    </form>
  );
}
