import { Check, CodeXml, Copy } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';
import { embedCode } from '../../lib/publish/embedCode';
import { parsePublicUrl } from '../../lib/publish/printQr';
import { useCopy } from '../../lib/ui/useCopy';
import { Button } from '../Button/Button';
import styles from './EmbedCode.module.scss';

const HEIGHTS = [
  { value: 400, label: '小さめ（400 px）' },
  { value: 520, label: 'ふつう（520 px）' },
  { value: 680, label: '大きめ（680 px）' },
];
const DEFAULT_HEIGHT = 520;

type Props = {
  /** AR のタイトル。埋め込んだ枠の読み上げに使う */
  title: string;
};

type Outcome = { error: string } | { url: string; localOnly: boolean };

export function EmbedCode({ title }: Props) {
  const inputId = useId();
  const heightId = useId();
  const errorId = useId();
  const [input, setInput] = useState('');
  const [height, setHeight] = useState(DEFAULT_HEIGHT);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const error = outcome !== null && 'error' in outcome ? outcome.error : null;
  const made = outcome !== null && 'url' in outcome ? outcome : null;

  const create = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parsePublicUrl(input, 'embed');
    setOutcome(parsed.ok ? parsed : { error: parsed.message });
  };

  return (
    <details className={styles.box}>
      <summary className={styles.summary}>
        <CodeXml className={styles.summaryIcon} size={18} aria-hidden="true" />
        サイトに埋め込むコードを作る
      </summary>
      <form className={styles.form} noValidate onSubmit={create}>
        <p className={styles.note}>
          ZIP の中身を置いた先の URL を入れてください。自分のサイトのページの中に AR
          を出すコードを作ります
        </p>
        <p className={styles.note}>
          開くと別の URL に変わるとき（www の付いた URL への転送・短縮 URL など）は、変わった後の
          URL を入れてください。変わる前の URL では、カメラとセンサーを使えません
        </p>
        <label className={styles.label} htmlFor={inputId}>
          置いた先の URL
        </label>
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
        {error !== null && (
          <p id={errorId} className={styles.error} role="alert">
            {error}
          </p>
        )}
        <label className={styles.label} htmlFor={heightId}>
          高さ
        </label>
        <div className={styles.row}>
          <select
            id={heightId}
            className={styles.select}
            value={height}
            onChange={(event) => {
              setHeight(Number(event.target.value));
              setOutcome(null);
            }}
          >
            {HEIGHTS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <Button type="submit">コードを作る</Button>
        </div>
      </form>
      {made !== null && (
        <Result code={embedCode({ url: made.url, title, height })} localOnly={made.localOnly} />
      )}
    </details>
  );
}

function Result({ code, localOnly }: { code: string; localOnly: boolean }) {
  const codeId = useId();
  const { copyState, copy } = useCopy();
  return (
    <div className={styles.result}>
      {localOnly && (
        <p className={styles.error} role="alert">
          同じネットワークの中でしか開けない URL
          のようです。お客さんのスマホで開けるか確かめてください
        </p>
      )}
      <label className={styles.label} htmlFor={codeId}>
        埋め込むコード
      </label>
      <textarea
        id={codeId}
        className={styles.code}
        readOnly
        rows={5}
        value={code}
        onFocus={(event) => event.currentTarget.select()}
        // 選んである文字を押すと、ブラウザが click の後に選択を外す。いったん外してから選ぶと残る
        onClick={(event) => {
          event.currentTarget.setSelectionRange(0, 0);
          event.currentTarget.select();
        }}
      />
      <button type="button" className={styles.copy} onClick={() => void copy(code)}>
        {copyState === 'copied' ? (
          <Check size={16} aria-hidden="true" />
        ) : (
          <Copy size={16} aria-hidden="true" />
        )}
        {copyState === 'copied' ? 'コピーしました' : 'コードをコピー'}
      </button>
      {copyState === 'failed' && (
        <p className={styles.error} role="alert">
          コピーできませんでした。コードを選んでコピーしてください
        </p>
      )}
      <ul className={styles.steps}>
        <li>
          コードを、AR を出したいページの HTML
          に貼ってください（ホームページ作成サービスでは「カスタム HTML」「埋め込み」などの部品）
        </li>
        <li>
          貼るページも https:// で始まる URL で公開してください。http://
          のページの中では、カメラとセンサーを使えません
        </li>
        <li>
          公開する前に、スマホで貼ったページを開き、開始ボタンから体験できることを確かめてください
        </li>
      </ul>
    </div>
  );
}
