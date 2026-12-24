import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { createCards } from '../../lib/publish/printCards';
import { createPop } from '../../lib/publish/printPop';
import {
  createPoster,
  loadPicture,
  type Poster,
  type PosterStyle,
} from '../../lib/publish/printPoster';
import { Button } from '../Button/Button';
import styles from './PrintPoster.module.scss';

const DEFAULT_MESSAGE = 'アプリ不要・スマホのブラウザで AR を体験できます';
const NO_HEADING = '見出しを入れてください';

const PICTURE_FAILED =
  '絵を読み込めませんでした。もう一度お試しください。チェックを外すと、絵の無いポスターを作れます';

type PaperKind = 'poster' | 'cards' | 'pop';

const PAPER_NAMES: Record<PaperKind, string> = {
  poster: 'ポスター',
  cards: '配るカード',
  pop: '卓上 POP ',
};

const PICTURE_LABELS: Record<PosterStyle['picture']['kind'], string> = {
  scene: 'ポスターに背景の景色を入れる',
  target: 'ポスターにかざす画像を入れる',
};

const POSTER_NOTE =
  '用紙サイズを A4 にして印刷し、貼る前にスマホで読み取れることを確かめてください';
const TARGET_POSTER_NOTE =
  '用紙サイズを A4 にして印刷し、貼る前に、スマホで QR コードを読み取って絵にかざし、AR が出ることを確かめてください';
const CARDS_NOTE =
  '用紙サイズを A4 にして厚めの紙に印刷し、「＋」の印に合わせて切ってください。配る前にスマホで読み取れることを確かめてください';
const POP_NOTE =
  '用紙サイズを A4 にして厚めの紙に印刷し、点線で折って三角に立て、「のりしろ」で留めてください。置く前にスマホで読み取れることを確かめてください';

type Props = {
  projectId: string;
  /** 確かめた、置いた先の URL。まだ無ければ欄を出さない（入れた文は持ち続ける） */
  url: string | null;
  style: PosterStyle;
};

/** inputs は作ったときの入力。いまの入力と違えば出さない */
type Made = { inputs: string; value: string };

const current = (made: Made | undefined, inputs: string) =>
  made?.inputs === inputs ? made.value : null;

export function PrintPoster({ projectId, url, style }: Props) {
  const headingId = useId();
  const messageId = useId();
  const errorId = useId();
  const [editedHeading, setEditedHeading] = useState<string | null>(null);
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [withPicture, setWithPicture] = useState(true);
  const [pngs, setPngs] = useState<Partial<Record<PaperKind, Made>>>({});
  const [failure, setFailure] = useState<Made>();
  const [loading, setLoading] = useState(false);

  const heading = editedHeading ?? style.title;
  const poster: Poster = {
    heading: heading.trim(),
    message: message.trim(),
    url: url ?? '',
    color: style.color,
    textColor: style.textColor,
  };
  const picture = withPicture ? style.picture : null;
  // カードと卓上 POP には絵が入らないので、絵が変わっても出したままにする
  const plainInputs = JSON.stringify(poster);
  const inputs = JSON.stringify({ poster, picture });
  // 絵を読む間に入力が変わったら、前の入力の結果で、いま出ている物を書き換えない
  const latest = useRef(inputs);
  useEffect(() => {
    latest.current = inputs;
  }, [inputs]);

  if (url === null) return null;

  const error = current(failure, inputs);
  const headingInvalid = error === NO_HEADING;
  const papers = [
    {
      kind: 'poster',
      png: current(pngs.poster, inputs),
      alt: 'A4 のポスターの見本',
      note: picture?.kind === 'target' ? TARGET_POSTER_NOTE : POSTER_NOTE,
    },
    {
      kind: 'cards',
      png: current(pngs.cards, plainInputs),
      alt: '配るカードを並べた紙の見本',
      note: CARDS_NOTE,
    },
    {
      kind: 'pop',
      png: current(pngs.pop, plainInputs),
      alt: '卓上 POP の紙の見本',
      note: POP_NOTE,
    },
  ] as const;

  const fail = (value: string) => setFailure({ inputs, value });

  const create = (kind: PaperKind, paperInputs: string, draw: () => string) => {
    try {
      const value = draw();
      setPngs((all) => ({ ...all, [kind]: { inputs: paperInputs, value } }));
    } catch (cause) {
      console.error(cause);
      fail(`${PAPER_NAMES[kind]}を作れませんでした。もう一度お試しください`);
    }
  };

  const makePoster = async () => {
    setFailure(undefined);
    if (poster.heading === '') {
      fail(NO_HEADING);
      return;
    }
    if (picture === null) {
      create('poster', inputs, () => createPoster(poster, null));
      return;
    }
    setLoading(true);
    try {
      const image = await loadPicture(`/ar/${projectId}/${picture.file}`);
      if (latest.current !== inputs) return;
      create('poster', inputs, () => createPoster(poster, { kind: picture.kind, image }));
    } catch (cause) {
      console.error(cause);
      if (latest.current === inputs) fail(PICTURE_FAILED);
    } finally {
      setLoading(false);
    }
  };

  /** 絵の入らない紙を作る */
  const makePlain = (kind: 'cards' | 'pop', draw: (paper: Poster) => string) => {
    setFailure(undefined);
    if (poster.heading === '') fail(NO_HEADING);
    else create(kind, plainInputs, () => draw(poster));
  };

  return (
    <section className={styles.box} aria-label="ポスター・カード・卓上 POP">
      <h3 className={styles.title}>ポスター・カード・卓上 POP</h3>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void makePoster();
        }}
      >
        <label className={styles.label} htmlFor={headingId}>
          見出し（40 文字まで）
        </label>
        <input
          id={headingId}
          className={styles.input}
          type="text"
          autoComplete="off"
          maxLength={40}
          value={heading}
          aria-invalid={headingInvalid}
          aria-describedby={headingInvalid ? errorId : undefined}
          onChange={(event) => setEditedHeading(event.target.value)}
        />
        <label className={styles.label} htmlFor={messageId}>
          案内の文（60 文字まで）
        </label>
        <input
          id={messageId}
          className={styles.input}
          type="text"
          autoComplete="off"
          maxLength={60}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={withPicture}
            onChange={(event) => setWithPicture(event.target.checked)}
          />
          {PICTURE_LABELS[style.picture.kind]}
        </label>
        <div className={styles.buttons}>
          <Button type="submit" disabled={loading}>
            {loading ? 'ポスターを作っています…' : 'ポスターを作る'}
          </Button>
          <Button onClick={() => makePlain('cards', createCards)}>配るカードを作る</Button>
          <Button onClick={() => makePlain('pop', createPop)}>卓上 POP を作る</Button>
        </div>
        {error !== null && (
          <p id={errorId} className={styles.error} role="alert">
            {error}
          </p>
        )}
      </form>
      {papers.map(
        ({ kind, png, alt, note }) =>
          png !== null && (
            <div key={kind} className={styles.result}>
              {/* biome-ignore lint/performance/noImgElement: 印刷する紙は data URL の画像で、next/image の最適化は要らない */}
              <img className={styles.paper} src={png} alt={alt} width={240} height={340} />
              <div className={styles.resultText}>
                <p className={styles.note}>{note}</p>
                <a className={styles.save} href={png} download={`ar-${projectId}-${kind}.png`}>
                  {PAPER_NAMES[kind]}を保存（PNG）
                </a>
              </div>
            </div>
          ),
      )}
    </section>
  );
}
