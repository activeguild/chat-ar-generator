import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { createCards } from '../../lib/publish/printCards';
import { createPop } from '../../lib/publish/printPop';
import {
  createPoster,
  type LoadedPicture,
  loadPicture,
  type Poster,
  type PosterStyle,
} from '../../lib/publish/printPoster';
import { createStickers } from '../../lib/publish/printStickers';
import type { QrLogo } from '../../lib/publish/qrLogo';
import { createSnsPost, POST } from '../../lib/publish/snsPost';
import { createSnsStory, STORY } from '../../lib/publish/snsStory';
import { createWideScreen, SCREEN } from '../../lib/publish/wideScreen';
import { Button, ButtonLink } from '../Button/Button';
import styles from './PrintPoster.module.scss';

const DEFAULT_MESSAGE = 'アプリ不要・スマホのブラウザで AR を体験できます';
const NO_HEADING = '見出しを入れてください';

type PaperKind = 'poster' | 'cards' | 'stickers' | 'pop' | 'post' | 'story' | 'screen';
/** 絵を入れられるもの。post はストーリーズの画像（story）と横長の画面の画像（screen）も一緒に作る */
type PictureKind = 'poster' | 'post';
type Drawn = Partial<Record<PaperKind, string>>;

const PAPER_NAMES: Record<PaperKind, string> = {
  poster: 'ポスター',
  cards: '配るカード',
  stickers: 'シール',
  pop: '卓上 POP ',
  post: 'SNS の画像',
  story: 'ストーリーズの画像',
  screen: '横長の画面の画像',
};

const PICTURE_FAILED: Record<PictureKind, string> = {
  poster:
    '絵を読み込めませんでした。もう一度お試しください。チェックを外すと、絵の無いポスターを作れます',
  post: '絵を読み込めませんでした。もう一度お試しください。チェックを外すと、絵の無い SNS の画像を作れます',
};

const PICTURE_LABELS: Record<PosterStyle['picture']['kind'], string> = {
  scene: 'ポスターと SNS の画像に背景の景色を入れる',
  target: 'ポスターと SNS の画像にかざす画像を入れる',
};

const POSTER_NOTE =
  '用紙サイズを A4 にして印刷し、貼る前にスマホで読み取れることを確かめてください';
const TARGET_POSTER_NOTE =
  '用紙サイズを A4 にして印刷し、貼る前に、スマホで QR コードを読み取って絵にかざし、AR が出ることを確かめてください';
const CARDS_NOTE =
  '用紙サイズを A4 にして厚めの紙に印刷し、「＋」の印に合わせて切ってください。配る前にスマホで読み取れることを確かめてください';
const STICKERS_NOTE =
  '用紙サイズを A4 にして、切れ目の無い A4 のシール用紙に印刷し、「＋」の印に合わせて切ってください。貼る前にスマホで読み取れることを確かめてください。案内の文は入りません';
const POP_NOTE =
  '用紙サイズを A4 にして厚めの紙に印刷し、点線で折って三角に立て、「のりしろ」で留めてください。置く前にスマホで読み取れることを確かめてください';
const POST_URL_TIP = '投稿の文やプロフィールにも URL を入れておくと、スマホで見た人も開けます';
const POST_NOTE = `投稿用の縦長（4:5）の画像です。投稿する前に、スマホで読み取れることを確かめてください。${POST_URL_TIP}`;
const TARGET_POST_NOTE = `投稿用の縦長（4:5）の画像です。投稿する前に、スマホで QR コードを読み取って絵にかざし、AR が出ることを確かめてください。${POST_URL_TIP}`;
const STORY_URL_TIP = 'ストーリーズでは、リンクスタンプに URL を入れると、スマホで見た人も開けます';
const STORY_NOTE = `ストーリーズや縦型の画面に出す縦長（9:16）の画像です。出す前に、スマホで読み取れることを確かめてください。${STORY_URL_TIP}`;
const TARGET_STORY_NOTE = `ストーリーズや縦型の画面に出す縦長（9:16）の画像です。出す前に、スマホで QR コードを読み取って絵にかざし、AR が出ることを確かめてください。${STORY_URL_TIP}`;
const SCREEN_USE = '店頭のテレビ・会場のスクリーン・スライドに出す横長（16:9）の画像です。';
const SCREEN_NOTE = `${SCREEN_USE}出す前に、見る人の場所からスマホで読み取れることを確かめてください`;
const TARGET_SCREEN_NOTE = `${SCREEN_USE}出す前に、見る人の場所からスマホで QR コードを読み取って絵にかざし、AR が出ることを確かめてください`;

const PREVIEW_WIDTH = 240;
const A4_PREVIEW_HEIGHT = 340;
const POST_PREVIEW_HEIGHT = (PREVIEW_WIDTH * POST.height) / POST.width;
const STORY_PREVIEW_HEIGHT = Math.round((PREVIEW_WIDTH * STORY.height) / STORY.width);
const SCREEN_PREVIEW_HEIGHT = (PREVIEW_WIDTH * SCREEN.height) / SCREEN.width;

type Props = {
  projectId: string;
  /** 確かめた、置いた先の URL。まだ無ければ欄を出さない（入れた文は持ち続ける） */
  url: string | null;
  style: PosterStyle;
  /** QR コードの真ん中に入れるロゴ */
  logo?: QrLogo | null | undefined;
};

/** inputs は作ったときの入力。いまの入力と違えば出さない */
type Made = { inputs: string; value: string };

const current = (made: Made | undefined, inputs: string) =>
  made?.inputs === inputs ? made.value : null;

export function PrintPoster({ projectId, url, style, logo }: Props) {
  const headingId = useId();
  const messageId = useId();
  const errorId = useId();
  const [editedHeading, setEditedHeading] = useState<string | null>(null);
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [withPicture, setWithPicture] = useState(true);
  const [pngs, setPngs] = useState<Partial<Record<PaperKind, Made>>>({});
  const [failure, setFailure] = useState<Made>();
  /** 絵を読んでいる間の、作っているもの */
  const [loading, setLoading] = useState<PictureKind | null>(null);

  const heading = editedHeading ?? style.title;
  const poster: Poster = {
    heading: heading.trim(),
    message: message.trim(),
    url: url ?? '',
    color: style.color,
    textColor: style.textColor,
    qrLogo: logo,
  };
  const picture = withPicture ? style.picture : null;
  // カードと卓上 POP には絵が入らないので、絵が変わっても出したままにする
  const plainInputs = JSON.stringify(poster);
  // シールには案内の文も入らないので、文が変わっても出したままにする
  const { message: _message, ...sticker } = poster;
  const stickerInputs = JSON.stringify(sticker);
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
      height: A4_PREVIEW_HEIGHT,
      alt: 'A4 のポスターの見本',
      note: picture?.kind === 'target' ? TARGET_POSTER_NOTE : POSTER_NOTE,
    },
    {
      kind: 'cards',
      png: current(pngs.cards, plainInputs),
      height: A4_PREVIEW_HEIGHT,
      alt: '配るカードを並べた紙の見本',
      note: CARDS_NOTE,
    },
    {
      kind: 'stickers',
      png: current(pngs.stickers, stickerInputs),
      height: A4_PREVIEW_HEIGHT,
      alt: 'シールを並べた紙の見本',
      note: STICKERS_NOTE,
    },
    {
      kind: 'pop',
      png: current(pngs.pop, plainInputs),
      height: A4_PREVIEW_HEIGHT,
      alt: '卓上 POP の紙の見本',
      note: POP_NOTE,
    },
    {
      kind: 'post',
      png: current(pngs.post, inputs),
      height: POST_PREVIEW_HEIGHT,
      alt: 'SNS の画像の見本',
      note: picture?.kind === 'target' ? TARGET_POST_NOTE : POST_NOTE,
    },
    {
      kind: 'story',
      png: current(pngs.story, inputs),
      height: STORY_PREVIEW_HEIGHT,
      alt: 'ストーリーズの画像の見本',
      note: picture?.kind === 'target' ? TARGET_STORY_NOTE : STORY_NOTE,
    },
    {
      kind: 'screen',
      png: current(pngs.screen, inputs),
      height: SCREEN_PREVIEW_HEIGHT,
      alt: '横長の画面の画像の見本',
      note: picture?.kind === 'target' ? TARGET_SCREEN_NOTE : SCREEN_NOTE,
    },
  ] as const;

  const fail = (value: string) => setFailure({ inputs, value });

  const create = (kind: PaperKind, paperInputs: string, draw: () => Drawn) => {
    try {
      const made = Object.entries(draw()).map(([paper, value]) => [
        paper,
        { inputs: paperInputs, value },
      ]);
      setPngs((all) => ({ ...all, ...Object.fromEntries(made) }));
    } catch (cause) {
      console.error(cause);
      fail(`${PAPER_NAMES[kind]}を作れませんでした。もう一度お試しください`);
    }
  };

  /** 絵の入るものを作る */
  const makePictured = async (
    kind: PictureKind,
    draw: (paper: Poster, loaded: LoadedPicture | null) => Drawn,
  ) => {
    setFailure(undefined);
    if (poster.heading === '') {
      fail(NO_HEADING);
      return;
    }
    if (picture === null) {
      create(kind, inputs, () => draw(poster, null));
      return;
    }
    setLoading(kind);
    try {
      const image = await loadPicture(`/ar/${projectId}/${picture.file}`);
      if (latest.current !== inputs) return;
      create(kind, inputs, () => draw(poster, { kind: picture.kind, turn: picture.turn, image }));
    } catch (cause) {
      console.error(cause);
      if (latest.current === inputs) fail(PICTURE_FAILED[kind]);
    } finally {
      setLoading(null);
    }
  };

  /** 絵の入らない紙を作る */
  const makePlain = (
    kind: 'cards' | 'stickers' | 'pop',
    paperInputs: string,
    draw: () => string,
  ) => {
    setFailure(undefined);
    if (poster.heading === '') fail(NO_HEADING);
    else create(kind, paperInputs, () => ({ [kind]: draw() }));
  };

  return (
    <section className={styles.box} aria-label="印刷する紙と SNS の画像">
      <h3 className={styles.title}>印刷する紙と SNS の画像</h3>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void makePictured('poster', (paper, loaded) => ({ poster: createPoster(paper, loaded) }));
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
          <Button type="submit" disabled={loading !== null}>
            {loading === 'poster' ? 'ポスターを作っています…' : 'ポスターを作る'}
          </Button>
          <Button onClick={() => makePlain('cards', plainInputs, () => createCards(poster))}>
            配るカードを作る
          </Button>
          <Button
            onClick={() => makePlain('stickers', stickerInputs, () => createStickers(sticker))}
          >
            シールを作る
          </Button>
          <Button onClick={() => makePlain('pop', plainInputs, () => createPop(poster))}>
            卓上 POP を作る
          </Button>
          <Button
            disabled={loading !== null}
            onClick={() =>
              void makePictured('post', (paper, loaded) => ({
                post: createSnsPost(paper, loaded),
                story: createSnsStory(paper, loaded),
                screen: createWideScreen(paper, loaded),
              }))
            }
          >
            {loading === 'post' ? 'SNS の画像を作っています…' : 'SNS の画像を作る'}
          </Button>
        </div>
        {error !== null && (
          <p id={errorId} className={styles.error} role="alert">
            {error}
          </p>
        )}
      </form>
      {papers.map(
        ({ kind, png, height, alt, note }) =>
          png !== null && (
            <div key={kind} className={styles.result}>
              {/* biome-ignore lint/performance/noImgElement: 作った絵は data URL の画像で、next/image の最適化は要らない */}
              <img
                className={styles.paper}
                src={png}
                alt={alt}
                width={PREVIEW_WIDTH}
                height={height}
              />
              <div className={styles.resultText}>
                <p className={styles.note}>{note}</p>
                <ButtonLink variant="compact" href={png} download={`ar-${projectId}-${kind}.png`}>
                  {PAPER_NAMES[kind]}を保存（PNG）
                </ButtonLink>
              </div>
            </div>
          ),
      )}
    </section>
  );
}
