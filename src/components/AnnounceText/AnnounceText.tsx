import { Check, Copy, Megaphone } from 'lucide-react';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import type { ArConfig } from '../../lib/ar/config';
import {
  type AnnounceTexts,
  announceTexts,
  X_LIMIT,
  xLength,
} from '../../lib/publish/announceText';
import { parsePublicUrl } from '../../lib/publish/printQr';
import { useCopy } from '../../lib/ui/useCopy';
import { Button } from '../Button/Button';
import { PublishFold } from '../PublishFold/PublishFold';
import styles from './AnnounceText.module.scss';

type Props = {
  /** 書き出した設定 */
  config: ArConfig;
  /** 返答を待っている。AR ページは返答の途中で先に新しくなり、設定は返答の後に届く */
  updating: boolean;
};

type Outcome = { error: string } | { url: string; localOnly: boolean };

/** SNS・LINE・メールに貼る告知の文を作る欄（docs/specs/announce-text.md） */
export function AnnounceText({ config, updating }: Props) {
  const inputId = useId();
  const errorId = useId();
  const [input, setInput] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const error = outcome !== null && 'error' in outcome ? outcome.error : null;
  const made = outcome !== null && 'url' in outcome ? outcome : null;
  const texts = made && announceTexts(config, made.url);

  const create = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parsePublicUrl(input, 'announce');
    setOutcome(parsed.ok ? parsed : { error: parsed.message });
  };

  return (
    <PublishFold icon={Megaphone} title="告知の文を作る">
      <form className={styles.form} noValidate onSubmit={create}>
        <p className={styles.note}>
          SNS・LINE・メールで AR を知らせる文を、AR ページの内容から作ります。ZIP の中身を置いた先の
          URL を入れてください
        </p>
        <label className={styles.label} htmlFor={inputId}>
          置いた先の URL
        </label>
        <div className={styles.row}>
          <input
            id={inputId}
            className={styles.input}
            type="url"
            autoComplete="off"
            placeholder="https://example.com/ar/"
            value={input}
            aria-invalid={error !== null}
            aria-describedby={error === null ? undefined : errorId}
            onChange={(event) => {
              setInput(event.target.value);
              setOutcome(null);
            }}
          />
          <Button type="submit">文を作る</Button>
        </div>
        {error !== null && (
          <p id={errorId} className={styles.error} role="alert">
            {error}
          </p>
        )}
      </form>
      {made?.localOnly && (
        <p className={styles.error} role="alert">
          同じネットワークの中でしか開けない URL
          のようです。お客さんのスマホで開けるか確かめてください
        </p>
      )}
      {/* 元の内容が変わったときだけ作り直す。変わらなければ、手で直した分を残す */}
      {texts !== null && <Drafts key={JSON.stringify(texts)} texts={texts} updating={updating} />}
    </PublishFold>
  );
}

type Kind = 'short' | 'long';

function Drafts({ texts, updating }: { texts: AnnounceTexts; updating: boolean }) {
  const countId = useId();
  const [short, setShort] = useState(texts.short);
  const [long, setLong] = useState(texts.long);
  // クリップボードは 1 つなので、「コピーしました」も最後に押したほうにだけ出す
  const [pressed, setPressed] = useState<Kind>('short');
  const { copyState, copy } = useCopy();
  const length = xLength(short);
  const count = `X の数え方で ${length} / ${X_LIMIT}（目安）`;
  const copyButton = (kind: Kind, label: string, text: string) => {
    const state = pressed === kind ? copyState : 'idle';
    return (
      <>
        <Button
          variant="compact"
          className={styles.copy}
          disabled={updating}
          onClick={() => {
            setPressed(kind);
            void copy(text);
          }}
        >
          {state === 'copied' ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <Copy size={16} aria-hidden="true" />
          )}
          {state === 'copied' ? 'コピーしました' : label}
        </Button>
        {state === 'failed' && (
          <p className={styles.error} role="alert">
            コピーできませんでした。文を選んでコピーしてください
          </p>
        )}
      </>
    );
  };

  return (
    <div className={styles.result}>
      <p className={styles.note}>文はここで直せます。ハッシュタグなども足してください</p>
      {updating && (
        <p className={styles.error}>
          AR
          を書き換えている途中です。下の文は、書き換える前のものかもしれません。返答が届いてから、直してコピーしてください
        </p>
      )}
      <Draft label="X などに投稿する短い文" rows={9} value={short} onChange={setShort} by={countId}>
        <p id={countId} className={length > X_LIMIT ? styles.error : styles.note}>
          {length > X_LIMIT ? `${count}。長すぎて投稿できないかもしれません` : count}
        </p>
        {texts.shortened && (
          <p className={styles.note}>長いので、説明や開催概要の一部を省いています</p>
        )}
      </Draft>
      {copyButton('short', '短い文をコピー', short)}
      <Draft
        label="LINE・メール・Instagram に載せるくわしい文"
        rows={12}
        value={long}
        onChange={setLong}
      >
        <p className={styles.note}>
          Instagram の投稿の文では URL を押せないので、プロフィールにも URL を入れてください
        </p>
      </Draft>
      {copyButton('long', 'くわしい文をコピー', long)}
    </div>
  );
}

type DraftProps = {
  label: string;
  rows: number;
  value: string;
  onChange: (value: string) => void;
  /** 欄の説明になる要素の id */
  by?: string;
  children: ReactNode;
};

function Draft({ label, rows, value, onChange, by, children }: DraftProps) {
  const id = useId();
  return (
    <>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        className={styles.text}
        rows={rows}
        value={value}
        aria-describedby={by}
        onChange={(event) => onChange(event.target.value)}
      />
      {children}
    </>
  );
}
