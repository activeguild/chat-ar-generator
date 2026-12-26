import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCards } from '../../lib/publish/printCards';
import { createPop } from '../../lib/publish/printPop';
import { createPoster, loadPicture, type PosterStyle } from '../../lib/publish/printPoster';
import { createStickers } from '../../lib/publish/printStickers';
import { createSnsPost } from '../../lib/publish/snsPost';
import { createSnsStory } from '../../lib/publish/snsStory';
import { createWideScreen } from '../../lib/publish/wideScreen';
import { PrintPoster } from './PrintPoster';

vi.mock('../../lib/publish/printPoster', () => ({
  createPoster: vi.fn(),
  loadPicture: vi.fn(),
}));
vi.mock('../../lib/publish/printCards', () => ({ createCards: vi.fn() }));
vi.mock('../../lib/publish/printPop', () => ({ createPop: vi.fn() }));
vi.mock('../../lib/publish/printStickers', () => ({ createStickers: vi.fn() }));
vi.mock('../../lib/publish/snsPost', () => ({
  createSnsPost: vi.fn(),
  POST: { width: 1080, height: 1350 },
}));
vi.mock('../../lib/publish/snsStory', () => ({
  createSnsStory: vi.fn(),
  STORY: { width: 1080, height: 1920 },
}));
vi.mock('../../lib/publish/wideScreen', () => ({
  createWideScreen: vi.fn(),
  SCREEN: { width: 1920, height: 1080 },
}));

const PNG = 'data:image/png;base64,AA';
const CARDS_PNG = 'data:image/png;base64,BB';
const POP_PNG = 'data:image/png;base64,CC';
const POST_PNG = 'data:image/png;base64,DD';
const STORY_PNG = 'data:image/png;base64,EE';
const SCREEN_PNG = 'data:image/png;base64,FF';
const STICKERS_PNG = 'data:image/png;base64,GG';
const URL = 'https://example.com/ar/';
const MESSAGE = 'アプリ不要・スマホのブラウザで AR を体験できます';
const style = { title: 'みんなの宝探し', color: '#e52e2e', textColor: '#ffffff' } as const;
const scene = { ...style, picture: { kind: 'scene', file: 'scene-sakura-day.jpg' } } as const;
const target = { ...style, picture: { kind: 'target', file: 'image-1.jpg' } } as const;
const SCENE_CHECK = 'ポスターと SNS の画像に背景の景色を入れる';
const TARGET_CHECK = 'ポスターと SNS の画像にかざす画像を入れる';
const image = new Image();

beforeEach(() => {
  vi.mocked(loadPicture).mockReset().mockResolvedValue(image);
  vi.mocked(createPoster).mockReset().mockReturnValue(PNG);
  vi.mocked(createCards).mockReset().mockReturnValue(CARDS_PNG);
  vi.mocked(createStickers).mockReset().mockReturnValue(STICKERS_PNG);
  vi.mocked(createPop).mockReset().mockReturnValue(POP_PNG);
  vi.mocked(createSnsPost).mockReset().mockReturnValue(POST_PNG);
  vi.mocked(createSnsStory).mockReset().mockReturnValue(STORY_PNG);
  vi.mocked(createWideScreen).mockReset().mockReturnValue(SCREEN_PNG);
});

function setup(url: string | null = URL, first: PosterStyle = scene) {
  const user = userEvent.setup();
  const { rerender } = render(<PrintPoster projectId="p1" url={url} style={first} />);
  return {
    user,
    update: (nextUrl: string | null, nextStyle: PosterStyle = first) =>
      rerender(<PrintPoster projectId="p1" url={nextUrl} style={nextStyle} />),
    heading: () => screen.getByRole('textbox', { name: '見出し（40 文字まで）' }),
    message: () => screen.getByRole('textbox', { name: '案内の文（60 文字まで）' }),
    create: () => user.click(screen.getByRole('button', { name: 'ポスターを作る' })),
    createCards: () => user.click(screen.getByRole('button', { name: '配るカードを作る' })),
    createStickers: () => user.click(screen.getByRole('button', { name: 'シールを作る' })),
    createPop: () => user.click(screen.getByRole('button', { name: '卓上 POP を作る' })),
    createPost: () => user.click(screen.getByRole('button', { name: 'SNS の画像を作る' })),
  };
}

describe('PrintPoster', () => {
  it('URL が無い間は欄を出さない', () => {
    setup(null);
    expect(screen.queryByRole('region', { name: '印刷する紙と SNS の画像' })).toBeNull();
  });

  it('見出しはタイトル、案内の文は決まった文から始まり、ポスターを作って保存できる', async () => {
    const { heading, message, create } = setup();
    expect(heading()).toHaveValue('みんなの宝探し');
    expect(heading()).toHaveAttribute('maxlength', '40');
    expect(message()).toHaveValue(MESSAGE);
    expect(message()).toHaveAttribute('maxlength', '60');
    expect(screen.queryByRole('img')).toBeNull();
    await create();
    expect(loadPicture).toHaveBeenCalledExactlyOnceWith('/ar/p1/scene-sakura-day.jpg');
    expect(createPoster).toHaveBeenCalledExactlyOnceWith(
      {
        heading: 'みんなの宝探し',
        message: MESSAGE,
        url: URL,
        color: '#e52e2e',
        textColor: '#ffffff',
      },
      { kind: 'scene', image },
    );
    expect(screen.getByRole('img', { name: 'A4 のポスターの見本' })).toHaveAttribute('src', PNG);
    const save = screen.getByRole('link', { name: 'ポスターを保存（PNG）' });
    expect(save).toHaveAttribute('href', PNG);
    expect(save).toHaveAttribute('download', 'ar-p1-poster.png');
    expect(
      screen.getByText(
        '用紙サイズを A4 にして印刷し、貼る前にスマホで読み取れることを確かめてください',
      ),
    ).toBeInTheDocument();
  });

  it('入力した文を前後の空白を除いて使い、Enter でも作れる。変えると前のポスターを消す', async () => {
    const { user, heading, message } = setup();
    await user.clear(message());
    await user.clear(heading());
    await user.type(heading(), ' 秋祭り {Enter}');
    expect(createPoster).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ heading: '秋祭り', message: '' }),
      { kind: 'scene', image },
    );
    expect(createCards).not.toHaveBeenCalled();
    expect(createPop).not.toHaveBeenCalled();
    expect(createSnsPost).not.toHaveBeenCalled();
    expect(screen.getByRole('img')).toBeInTheDocument();
    await user.type(message(), 'あ');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('見出しが空なら作らずに理由を出し、直すと消える', async () => {
    const { user, heading, create } = setup();
    await user.clear(heading());
    await user.type(heading(), ' 　');
    await create();
    expect(createPoster).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('見出しを入れてください');
    expect(heading()).toHaveAttribute('aria-invalid', 'true');
    expect(heading()).toHaveAccessibleDescription('見出しを入れてください');
    await user.type(heading(), '秋');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(heading()).toHaveAttribute('aria-invalid', 'false');
  });

  it('URL を直しても入れた文は残り、前の URL・前の色のポスターは出さない', async () => {
    const { user, heading, message, create, update } = setup();
    await user.clear(heading());
    await user.type(heading(), '秋祭り');
    await user.type(message(), '。');
    await create();
    await user.type(heading(), '！');
    expect(screen.queryByRole('img')).toBeNull();
    update(null);
    update('https://example.com/new/');
    expect(heading()).toHaveValue('秋祭り！');
    expect(message()).toHaveValue(`${MESSAGE}。`);
    expect(screen.queryByRole('img')).toBeNull();
    await create();
    expect(screen.getByRole('img')).toBeInTheDocument();
    update('https://example.com/new/', { ...scene, color: '#000000' });
    expect(screen.queryByRole('img')).toBeNull();
    update('https://example.com/new/', { ...scene, textColor: '#000000' });
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('見出しを直していなければ、タイトルが変わると見出しも変わる', () => {
    const { heading, update } = setup();
    update(URL, { ...scene, title: '夏の宝探し' });
    expect(heading()).toHaveValue('夏の宝探し');
  });

  it('作れなかったら理由を出し、もう一度作れる', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('canvas');
    vi.mocked(createPoster).mockImplementationOnce(() => {
      throw failure;
    });
    const { heading, create } = setup();
    await create();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'ポスターを作れませんでした。もう一度お試しください',
    );
    expect(heading()).toHaveAttribute('aria-invalid', 'false');
    expect(log).toHaveBeenCalledWith(failure);
    await create();
    expect(screen.getByRole('img')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('同じ文で配るカードを作って保存でき、先に作ったポスターも残る', async () => {
    const { create, createCards: cards } = setup();
    await create();
    await cards();
    expect(createCards).toHaveBeenCalledExactlyOnceWith({
      heading: 'みんなの宝探し',
      message: MESSAGE,
      url: URL,
      color: '#e52e2e',
      textColor: '#ffffff',
    });
    expect(createPoster).toHaveBeenCalledOnce();
    expect(screen.getByRole('img', { name: 'A4 のポスターの見本' })).toHaveAttribute('src', PNG);
    expect(screen.getByRole('img', { name: '配るカードを並べた紙の見本' })).toHaveAttribute(
      'src',
      CARDS_PNG,
    );
    const save = screen.getByRole('link', { name: '配るカードを保存（PNG）' });
    expect(save).toHaveAttribute('href', CARDS_PNG);
    expect(save).toHaveAttribute('download', 'ar-p1-cards.png');
    expect(
      screen.getByText(
        '用紙サイズを A4 にして厚めの紙に印刷し、「＋」の印に合わせて切ってください。配る前にスマホで読み取れることを確かめてください',
      ),
    ).toBeInTheDocument();
  });

  it('文を変えるとカードも消え、見出しが空なら作らない', async () => {
    const { user, heading, createCards: cards } = setup();
    await cards();
    await user.type(heading(), '！');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    await user.clear(heading());
    await cards();
    expect(createCards).toHaveBeenCalledOnce();
    expect(screen.getByRole('alert')).toHaveTextContent('見出しを入れてください');
  });

  it('URL・色が変わるとカードと卓上 POP も消え、カードを先に作ってもポスターと両方出せる', async () => {
    const { create, createCards: cards, createPop: makePop, update } = setup();
    await cards();
    await create();
    await makePop();
    expect(screen.getAllByRole('img')).toHaveLength(3);
    update('https://example.com/new/');
    expect(screen.queryByRole('img')).toBeNull();
    await cards();
    await makePop();
    update('https://example.com/new/', { ...scene, color: '#000000' });
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('カードを作れなかったら理由を出し、先に作ったポスターは残す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('canvas');
    vi.mocked(createCards).mockImplementationOnce(() => {
      throw failure;
    });
    const { create, createCards: cards } = setup();
    await create();
    await cards();
    expect(screen.getByRole('alert')).toHaveTextContent(
      '配るカードを作れませんでした。もう一度お試しください',
    );
    expect(log).toHaveBeenCalledWith(failure);
    expect(screen.getByRole('img', { name: 'A4 のポスターの見本' })).toBeInTheDocument();
    await cards();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  it('同じ見出しでシールを作って保存でき、先に作ったポスターも残る', async () => {
    const { create, createStickers: stickers } = setup();
    await create();
    await stickers();
    expect(createStickers).toHaveBeenCalledExactlyOnceWith({
      heading: 'みんなの宝探し',
      url: URL,
      color: '#e52e2e',
      textColor: '#ffffff',
    });
    expect(screen.getByRole('img', { name: 'A4 のポスターの見本' })).toHaveAttribute('src', PNG);
    const preview = screen.getByRole('img', { name: 'シールを並べた紙の見本' });
    expect(preview).toHaveAttribute('src', STICKERS_PNG);
    expect([preview.getAttribute('width'), preview.getAttribute('height')]).toEqual(['240', '340']);
    const save = screen.getByRole('link', { name: 'シールを保存（PNG）' });
    expect(save).toHaveAttribute('href', STICKERS_PNG);
    expect(save).toHaveAttribute('download', 'ar-p1-stickers.png');
    expect(
      screen.getByText(
        '用紙サイズを A4 にして、切れ目の無い A4 のシール用紙に印刷し、「＋」の印に合わせて切ってください。貼る前にスマホで読み取れることを確かめてください。案内の文は入りません',
      ),
    ).toBeInTheDocument();
  });

  it('シールは、入らない案内の文と絵のチェックを変えても残り、見出し・URL・色を変えると消える', async () => {
    const { user, heading, message, createStickers: stickers, update } = setup();
    const preview = () => screen.queryByRole('img', { name: 'シールを並べた紙の見本' });
    await stickers();
    await user.type(message(), '！');
    await user.click(screen.getByRole('checkbox', { name: SCENE_CHECK }));
    expect(preview()).toBeInTheDocument();
    await user.type(heading(), '！');
    expect(preview()).toBeNull();
    await stickers();
    update('https://example.com/new/');
    expect(preview()).toBeNull();
    await stickers();
    update('https://example.com/new/', { ...scene, color: '#000000' });
    expect(preview()).toBeNull();
  });

  it('シールにも QR コードのロゴが入り、ロゴが変わると消える。Enter では作らない', async () => {
    const user = userEvent.setup();
    const logo = { file: 'logo.png', image, ground: '#ffffff' };
    const paper = (nextLogo: typeof logo) => (
      <PrintPoster projectId="p1" url={URL} style={scene} logo={nextLogo} />
    );
    const { rerender } = render(paper(logo));
    const make = () => user.click(screen.getByRole('button', { name: 'シールを作る' }));
    await make();
    expect(createStickers).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ qrLogo: logo }),
    );
    rerender(paper({ ...logo, ground: '#e52e2e' }));
    expect(screen.queryByRole('img')).toBeNull();
    await make();
    rerender(paper({ ...logo, file: 'logo-2.png', ground: '#e52e2e' }));
    expect(screen.queryByRole('img')).toBeNull();
    await user.type(screen.getByRole('textbox', { name: '見出し（40 文字まで）' }), '{Enter}');
    expect(await screen.findByRole('img', { name: 'A4 のポスターの見本' })).toBeInTheDocument();
    expect(createStickers).toHaveBeenCalledTimes(2);
  });

  it('シールも見出しが空なら作らず、作れなければ理由を出して先に作ったポスターを残す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('canvas');
    const { user, heading, create, createStickers: stickers } = setup();
    await user.clear(heading());
    await stickers();
    expect(createStickers).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('見出しを入れてください');
    await user.type(heading(), '宝探し');
    expect(screen.queryByRole('alert')).toBeNull();
    await create();
    vi.mocked(createStickers).mockImplementationOnce(() => {
      throw failure;
    });
    await stickers();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'シールを作れませんでした。もう一度お試しください',
    );
    expect(log).toHaveBeenCalledWith(failure);
    expect(screen.getAllByRole('img')).toHaveLength(1);
    await stickers();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  it('同じ文で卓上 POP を作って保存でき、ほかの紙と 3 つとも出せる。文を変えると全部消える', async () => {
    const { user, heading, create, createCards: cards, createPop: makePop } = setup();
    await create();
    await cards();
    await makePop();
    expect(createPop).toHaveBeenCalledExactlyOnceWith({
      heading: 'みんなの宝探し',
      message: MESSAGE,
      url: URL,
      color: '#e52e2e',
      textColor: '#ffffff',
    });
    expect(screen.getAllByRole('img')).toHaveLength(3);
    expect(screen.getByRole('img', { name: '卓上 POP の紙の見本' })).toHaveAttribute(
      'src',
      POP_PNG,
    );
    const save = screen.getByRole('link', { name: '卓上 POP を保存（PNG）' });
    expect(save).toHaveAttribute('href', POP_PNG);
    expect(save).toHaveAttribute('download', 'ar-p1-pop.png');
    expect(
      screen.getByText(
        '用紙サイズを A4 にして厚めの紙に印刷し、点線で折って三角に立て、「のりしろ」で留めてください。置く前にスマホで読み取れることを確かめてください',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: SCENE_CHECK }));
    expect(screen.getByRole('img', { name: '卓上 POP の紙の見本' })).toBeInTheDocument();
    await user.type(heading(), '！');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('見出しが空なら卓上 POP も作らず、作れなかったら理由を出して先に作った紙を残す', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(createPop).mockImplementationOnce(() => {
      throw new Error('canvas');
    });
    const { user, heading, create, createPop: makePop } = setup();
    await create();
    await makePop();
    expect(screen.getByRole('alert')).toHaveTextContent(
      '卓上 POP を作れませんでした。もう一度お試しください',
    );
    expect(screen.getByRole('img', { name: 'A4 のポスターの見本' })).toBeInTheDocument();
    await makePop();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByRole('img')).toHaveLength(2);
    await user.clear(heading());
    await makePop();
    expect(screen.getByRole('alert')).toHaveTextContent('見出しを入れてください');
    expect(createPop).toHaveBeenCalledTimes(2);
  });

  it('チェックは初めから付いていて、外すと絵を読まずに、絵の無いポスターを作る', async () => {
    const { user, create } = setup();
    expect(screen.getByRole('checkbox', { name: SCENE_CHECK })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: SCENE_CHECK }));
    await create();
    expect(loadPicture).not.toHaveBeenCalled();
    expect(createPoster).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ heading: 'みんなの宝探し' }),
      null,
    );
    expect(screen.getByRole('img')).toBeInTheDocument();
  });

  it('かざす画像を入れたときは、かざして確かめるように書く', async () => {
    const { user, create } = setup(URL, target);
    expect(screen.getByRole('checkbox', { name: TARGET_CHECK })).toBeChecked();
    const note =
      '用紙サイズを A4 にして印刷し、貼る前に、スマホで QR コードを読み取って絵にかざし、AR が出ることを確かめてください';
    await create();
    expect(loadPicture).toHaveBeenCalledExactlyOnceWith('/ar/p1/image-1.jpg');
    expect(createPoster).toHaveBeenCalledWith(expect.anything(), { kind: 'target', image });
    expect(screen.getByText(note)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: TARGET_CHECK }));
    await create();
    expect(screen.queryByText(note)).toBeNull();
    expect(
      screen.getByText(
        '用紙サイズを A4 にして印刷し、貼る前にスマホで読み取れることを確かめてください',
      ),
    ).toBeInTheDocument();
  });

  it('チェックを変えるとポスターだけが消え、戻すとまた出る。絵が変わっても消える', async () => {
    const { user, create, createCards: cards, update } = setup();
    await create();
    await cards();
    const check = screen.getByRole('checkbox', { name: SCENE_CHECK });
    await user.click(check);
    expect(screen.queryByRole('img', { name: 'A4 のポスターの見本' })).toBeNull();
    expect(screen.getByRole('img', { name: '配るカードを並べた紙の見本' })).toBeInTheDocument();
    await user.click(check);
    expect(screen.getAllByRole('img')).toHaveLength(2);
    update(URL, { ...scene, picture: { kind: 'scene', file: 'scene-beach-day.jpg' } });
    expect(screen.queryByRole('img', { name: 'A4 のポスターの見本' })).toBeNull();
    expect(screen.getByRole('img', { name: '配るカードを並べた紙の見本' })).toBeInTheDocument();
  });

  it('背景の正面の向きを絵に渡し、向きが変わったら前のポスターを消す（background-front.md の R5）', async () => {
    const turned = (turn: number) => ({ ...scene, picture: { ...scene.picture, turn } });
    const { update, create } = setup();
    update(URL, turned(90));
    await create();
    expect(createPoster).toHaveBeenLastCalledWith(expect.anything(), {
      kind: 'scene',
      image,
      turn: 90,
    });
    expect(screen.getByRole('img', { name: 'A4 のポスターの見本' })).toBeInTheDocument();
    update(URL, turned(-90));
    expect(screen.queryByRole('img', { name: 'A4 のポスターの見本' })).toBeNull();
  });

  it('絵を読む間はボタンを押せず、その間に文を変えたら、できたポスターを出さない', async () => {
    let finish = (_: HTMLImageElement) => {};
    vi.mocked(loadPicture).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { user, heading, create } = setup();
    await create();
    expect(screen.getByRole('button', { name: 'ポスターを作っています…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'SNS の画像を作る' })).toBeDisabled();
    await user.type(heading(), '！{Enter}');
    expect(loadPicture).toHaveBeenCalledOnce();
    await act(async () => finish(image));
    expect(screen.queryByRole('img')).toBeNull();
    await create();
    expect(createPoster).toHaveBeenLastCalledWith(
      expect.objectContaining({ heading: 'みんなの宝探し！' }),
      { kind: 'scene', image },
    );
    expect(screen.getByRole('img')).toBeInTheDocument();
  });

  it.each([
    ['読めた', () => Promise.resolve(image)],
    ['読めなかった', () => Promise.reject(new Error('404'))],
  ])('絵を読む間に見出しを空にして出た誤りは、前の絵が%sときも消えない', async (_, end) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let finish = () => {};
    const wait = new Promise<void>((resolve) => {
      finish = resolve;
    });
    vi.mocked(loadPicture).mockReturnValueOnce(wait.then(end));
    const { user, heading, create, createCards: cards } = setup();
    await create();
    await user.clear(heading());
    await cards();
    await act(async () => finish());
    expect(screen.getByRole('alert')).toHaveTextContent('見出しを入れてください');
    expect(screen.getByRole('button', { name: 'ポスターを作る' })).toBeEnabled();
  });

  it('絵を読む間に文を元へ戻したら、前に作ったポスターを出したままにする', async () => {
    let finish = (_: HTMLImageElement) => {};
    const { user, heading, create } = setup();
    await create();
    await user.type(heading(), '！');
    vi.mocked(loadPicture).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await create();
    await user.type(heading(), '{Backspace}');
    await act(async () => finish(image));
    expect(screen.getByRole('img')).toBeInTheDocument();
  });

  it('絵を読む間に出た配るカードの誤りは、ポスターができても消えない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let finish = (_: HTMLImageElement) => {};
    vi.mocked(loadPicture).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    vi.mocked(createCards).mockImplementationOnce(() => {
      throw new Error('canvas');
    });
    const { create, createCards: cards } = setup();
    await create();
    await cards();
    await act(async () => finish(image));
    expect(screen.getByRole('img', { name: 'A4 のポスターの見本' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('配るカードを作れませんでした');
  });

  it('絵を読む間に作った配るカードは、ポスターができても残る', async () => {
    let finish = (_: HTMLImageElement) => {};
    vi.mocked(loadPicture).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { create, createCards: cards } = setup();
    await create();
    await cards();
    await act(async () => finish(image));
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  it('絵を読めなかったら理由を出し、チェックを外せば作れる', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('404');
    vi.mocked(loadPicture).mockRejectedValueOnce(failure);
    const { user, create } = setup();
    await create();
    expect(screen.getByRole('alert')).toHaveTextContent(
      '絵を読み込めませんでした。もう一度お試しください。チェックを外すと、絵の無いポスターを作れます',
    );
    expect(log).toHaveBeenCalledWith(failure);
    expect(createPoster).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'ポスターを作る' })).toBeEnabled();
    await user.click(screen.getByRole('checkbox', { name: SCENE_CHECK }));
    expect(screen.queryByRole('alert')).toBeNull();
    await create();
    expect(screen.getByRole('img')).toBeInTheDocument();
  });

  it('SNS の画像と同じ文と絵で、ストーリーズの画像も一緒に作って保存でき、一緒に消える', async () => {
    const { user, createCards: cards, createPost } = setup();
    await cards();
    await createPost();
    expect(loadPicture).toHaveBeenCalledOnce();
    expect(createSnsStory).toHaveBeenCalledExactlyOnceWith(
      {
        heading: 'みんなの宝探し',
        message: MESSAGE,
        url: URL,
        color: '#e52e2e',
        textColor: '#ffffff',
      },
      { kind: 'scene', image },
    );
    expect(screen.getAllByRole('img').map((img) => img.getAttribute('alt'))).toEqual([
      '配るカードを並べた紙の見本',
      'SNS の画像の見本',
      'ストーリーズの画像の見本',
      '横長の画面の画像の見本',
    ]);
    const preview = screen.getByRole('img', { name: 'ストーリーズの画像の見本' });
    expect(preview).toHaveAttribute('src', STORY_PNG);
    expect([preview.getAttribute('width'), preview.getAttribute('height')]).toEqual(['240', '427']);
    const save = screen.getByRole('link', { name: 'ストーリーズの画像を保存（PNG）' });
    expect(save).toHaveAttribute('href', STORY_PNG);
    expect(save).toHaveAttribute('download', 'ar-p1-story.png');
    expect(
      screen.getByText(
        'ストーリーズや縦型の画面に出す縦長（9:16）の画像です。出す前に、スマホで読み取れることを確かめてください。ストーリーズでは、リンクスタンプに URL を入れると、スマホで見た人も開けます',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'ポスターを作る',
      '配るカードを作る',
      'シールを作る',
      '卓上 POP を作る',
      'SNS の画像を作る',
    ]);
    const check = screen.getByRole('checkbox', { name: SCENE_CHECK });
    await user.click(check);
    expect(screen.getAllByRole('img')).toHaveLength(1);
    await user.click(check);
    expect(screen.getAllByRole('img')).toHaveLength(4);
    await user.click(check);
    await createPost();
    expect(createSnsStory).toHaveBeenLastCalledWith(expect.anything(), null);
  });

  it('SNS の画像と同じ文と絵で、横長の画面の画像も一緒に作って保存できる', async () => {
    const { user, createPost } = setup();
    await createPost();
    expect(createWideScreen).toHaveBeenCalledExactlyOnceWith(
      {
        heading: 'みんなの宝探し',
        message: MESSAGE,
        url: URL,
        color: '#e52e2e',
        textColor: '#ffffff',
      },
      { kind: 'scene', image },
    );
    const preview = screen.getByRole('img', { name: '横長の画面の画像の見本' });
    expect(preview).toHaveAttribute('src', SCREEN_PNG);
    expect([preview.getAttribute('width'), preview.getAttribute('height')]).toEqual(['240', '135']);
    const save = screen.getByRole('link', { name: '横長の画面の画像を保存（PNG）' });
    expect(save).toHaveAttribute('href', SCREEN_PNG);
    expect(save).toHaveAttribute('download', 'ar-p1-screen.png');
    expect(
      screen.getByText(
        '店頭のテレビ・会場のスクリーン・スライドに出す横長（16:9）の画像です。出す前に、見る人の場所からスマホで読み取れることを確かめてください',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: SCENE_CHECK }));
    expect(screen.queryByRole('img')).toBeNull();
    await createPost();
    expect(createWideScreen).toHaveBeenLastCalledWith(expect.anything(), null);
  });

  it('かざす画像を入れた横長の画面の画像は、かざして確かめるように書く', async () => {
    const { createPost } = setup(URL, target);
    await createPost();
    expect(createWideScreen).toHaveBeenCalledWith(expect.anything(), { kind: 'target', image });
    expect(
      screen.getByText(
        '店頭のテレビ・会場のスクリーン・スライドに出す横長（16:9）の画像です。出す前に、見る人の場所からスマホで QR コードを読み取って絵にかざし、AR が出ることを確かめてください',
      ),
    ).toBeInTheDocument();
  });

  it('かざす画像を入れたストーリーズの画像は、かざして確かめるように書く', async () => {
    const { createPost } = setup(URL, target);
    await createPost();
    expect(createSnsStory).toHaveBeenCalledWith(expect.anything(), { kind: 'target', image });
    expect(
      screen.getByText(
        'ストーリーズや縦型の画面に出す縦長（9:16）の画像です。出す前に、スマホで QR コードを読み取って絵にかざし、AR が出ることを確かめてください。ストーリーズでは、リンクスタンプに URL を入れると、スマホで見た人も開けます',
      ),
    ).toBeInTheDocument();
  });

  it.each([
    ['ストーリーズの画像', createSnsStory],
    ['横長の画面の画像', createWideScreen],
  ])('%sだけ描けないときは、どの画像も出さずに理由を出し、もう一度作れる', async (_, draw) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('canvas');
    vi.mocked(draw).mockImplementationOnce(() => {
      throw failure;
    });
    const { createPost } = setup();
    await createPost();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'SNS の画像を作れませんでした。もう一度お試しください',
    );
    expect(log).toHaveBeenCalledWith(failure);
    expect(screen.queryByRole('img')).toBeNull();
    await createPost();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByRole('img')).toHaveLength(3);
  });

  it('同じ文と絵で SNS の画像を作って保存でき、ほかの紙と一緒に出せる。文か絵を変えると消える', async () => {
    const { user, heading, create, createPop: makePop, createPost } = setup();
    await user.type(heading(), '！');
    await create();
    await makePop();
    await createPost();
    expect(loadPicture).toHaveBeenLastCalledWith('/ar/p1/scene-sakura-day.jpg');
    expect(createSnsPost).toHaveBeenCalledExactlyOnceWith(
      {
        heading: 'みんなの宝探し！',
        message: MESSAGE,
        url: URL,
        color: '#e52e2e',
        textColor: '#ffffff',
      },
      { kind: 'scene', image },
    );
    const preview = screen.getByRole('img', { name: 'SNS の画像の見本' });
    expect(preview).toHaveAttribute('src', POST_PNG);
    expect([preview.getAttribute('width'), preview.getAttribute('height')]).toEqual(['240', '300']);
    const save = screen.getByRole('link', { name: 'SNS の画像を保存（PNG）' });
    expect(save).toHaveAttribute('href', POST_PNG);
    expect(save).toHaveAttribute('download', 'ar-p1-post.png');
    expect(
      screen.getByText(
        '投稿用の縦長（4:5）の画像です。投稿する前に、スマホで読み取れることを確かめてください。投稿の文やプロフィールにも URL を入れておくと、スマホで見た人も開けます',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('img')).toHaveLength(5);
    await user.click(screen.getByRole('checkbox', { name: SCENE_CHECK }));
    expect(screen.queryByRole('img', { name: 'SNS の画像の見本' })).toBeNull();
    expect(screen.queryByRole('img', { name: 'A4 のポスターの見本' })).toBeNull();
    expect(screen.getByRole('img', { name: '卓上 POP の紙の見本' })).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: SCENE_CHECK }));
    expect(screen.getAllByRole('img')).toHaveLength(5);
    await user.click(screen.getByRole('checkbox', { name: SCENE_CHECK }));
    await createPost();
    expect(createSnsPost).toHaveBeenLastCalledWith(expect.anything(), null);
    await user.type(heading(), '！');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('かざす画像を入れた SNS の画像は、かざして確かめるように書く', async () => {
    const { createPost } = setup(URL, target);
    await createPost();
    expect(createSnsPost).toHaveBeenCalledWith(expect.anything(), { kind: 'target', image });
    expect(
      screen.getByText(
        '投稿用の縦長（4:5）の画像です。投稿する前に、スマホで QR コードを読み取って絵にかざし、AR が出ることを確かめてください。投稿の文やプロフィールにも URL を入れておくと、スマホで見た人も開けます',
      ),
    ).toBeInTheDocument();
  });

  it('SNS の画像の絵を読む間は、そのボタンだけの文を変え、ポスターも作れなくする', async () => {
    let done: (loaded: HTMLImageElement) => void = () => {};
    vi.mocked(loadPicture).mockReturnValueOnce(
      new Promise((resolve) => {
        done = resolve;
      }),
    );
    const { createPost } = setup();
    await createPost();
    expect(screen.getByRole('button', { name: 'SNS の画像を作っています…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'ポスターを作る' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '卓上 POP を作る' })).toBeEnabled();
    await act(async () => done(image));
    expect(screen.getByRole('button', { name: 'SNS の画像を作る' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'ポスターを作る' })).toBeEnabled();
    expect(screen.getByRole('img', { name: 'SNS の画像の見本' })).toBeInTheDocument();
  });

  it('SNS の画像を作れないとき（見出しが空・絵を読めない・描けない）は、理由を出す', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { user, heading, createPost } = setup();
    vi.mocked(loadPicture).mockRejectedValueOnce(new Error('decode'));
    await createPost();
    expect(screen.getByRole('alert')).toHaveTextContent(
      '絵を読み込めませんでした。もう一度お試しください。チェックを外すと、絵の無い SNS の画像を作れます',
    );
    vi.mocked(createSnsPost).mockImplementationOnce(() => {
      throw new Error('canvas');
    });
    await createPost();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'SNS の画像を作れませんでした。もう一度お試しください',
    );
    await user.clear(heading());
    await createPost();
    expect(screen.getByRole('alert')).toHaveTextContent('見出しを入れてください');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('絵を外すと、かざす画像の AR でも、読み取れることだけを確かめるように書く', async () => {
    const { user, createPost } = setup(URL, target);
    await user.click(screen.getByRole('checkbox', { name: TARGET_CHECK }));
    await createPost();
    expect(createSnsPost).toHaveBeenCalledExactlyOnceWith(expect.anything(), null);
    expect(
      screen.getByText(/投稿する前に、スマホで読み取れることを確かめてください/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/出す前に、スマホで読み取れることを確かめてください/),
    ).toBeInTheDocument();
  });

  it.each([
    ['URL', 'https://example.com/new/', scene],
    ['ボタンの色', URL, { ...scene, color: '#000000' }],
    ['ボタンの文字の色', URL, { ...scene, textColor: '#000000' }],
    ['絵', URL, { ...scene, picture: { kind: 'scene', file: 'scene-beach-day.jpg' } }],
  ] as const)('%sが変わると SNS の画像も消える', async (_, url, next) => {
    const { createPost, update } = setup();
    await createPost();
    expect(screen.getAllByRole('img')).toHaveLength(3);
    update(url, next);
    expect(screen.queryByRole('img')).toBeNull();
  });

  it.each([
    ['読めた', () => Promise.resolve(image)],
    ['読めなかった', () => Promise.reject(new Error('404'))],
  ])('SNS の画像の絵を読む間に見出しを変えたら、%sときも、画像も誤りも出さない', async (_, end) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let finish = () => {};
    const wait = new Promise<void>((resolve) => {
      finish = resolve;
    });
    vi.mocked(loadPicture).mockReturnValueOnce(wait.then(end));
    const { user, heading, createPost } = setup();
    await createPost();
    await user.type(heading(), '！');
    await act(async () => finish());
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'SNS の画像を作る' })).toBeEnabled();
  });

  it('SNS の画像の絵を読めなくても、チェックを外せば作れる。ボタンは決まった順に並ぶ', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { user, createPost } = setup();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'ポスターを作る',
      '配るカードを作る',
      'シールを作る',
      '卓上 POP を作る',
      'SNS の画像を作る',
    ]);
    vi.mocked(loadPicture).mockRejectedValueOnce(new Error('404'));
    await createPost();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: SCENE_CHECK }));
    expect(screen.queryByRole('alert')).toBeNull();
    await createPost();
    expect(createSnsPost).toHaveBeenCalledExactlyOnceWith(expect.anything(), null);
    expect(screen.getByRole('img', { name: 'SNS の画像の見本' })).toBeInTheDocument();
  });
});
