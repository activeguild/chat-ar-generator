import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stubCanvas } from '../../../test/canvas';
import { iconOf } from '../../../test/iconOf';
import { ApiError, downloadZip } from '../../lib/api/projects';
import { loadPicture, type PosterStyle } from '../../lib/publish/printPoster';
import { ShareCard } from './ShareCard';

vi.mock('../../lib/api/projects', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/projects')>()),
  downloadZip: vi.fn(),
}));

vi.mock('../../lib/publish/printPoster', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/publish/printPoster')>()),
  loadPicture: vi.fn(),
}));

const IMAGE = 'data:image/png;base64,AA';
const style: PosterStyle = {
  title: '宝探し',
  color: '#e52e2e',
  textColor: '#ffffff',
  picture: { kind: 'scene', file: 'scene-sakura-day.jpg' },
};
const picture = Object.assign(new Image(), { width: 6144, height: 3072 }) as HTMLImageElement;
const SCENE_CHECK = 'カードに背景の景色を入れる';
const PICTURE_FAILED =
  '絵を読み込めませんでした。もう一度お試しください。チェックを外すと、絵の無いカードを作れます';
const sample = () => screen.queryByRole('img', { name: 'カードの画像の見本' });
const save = () => screen.getByRole('button', { name: 'カードを付けて ZIP でダウンロード' });

let clicked: [string, string | null][] = [];
beforeEach(() => {
  vi.mocked(downloadZip).mockReset();
  vi.mocked(loadPicture).mockReset().mockResolvedValue(picture);
  clicked = [];
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:zip'), revokeObjectURL: vi.fn() }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked.push([this.download, this.getAttribute('href')]);
  });
});

async function open(look = style) {
  const user = userEvent.setup();
  const view = render(<ShareCard projectId="p1" version={2} style={look} />);
  await user.click(screen.getByText('リンクを送ったときのカードを付ける'));
  return { user, view, input: screen.getByRole('textbox', { name: '置く先の URL' }) };
}

/** 終わらせるまで読み終わらない絵 */
function hangPicture() {
  let finish = (_: HTMLImageElement) => {};
  vi.mocked(loadPicture).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  return () => act(async () => finish(picture));
}

/** 中断されるまで終わらないダウンロード */
function hangDownload() {
  const signals: AbortSignal[] = [];
  vi.mocked(downloadZip).mockImplementation(
    (_id, signal) =>
      new Promise((_resolve, reject) => {
        signals.push(signal as AbortSignal);
        signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')));
      }),
  );
  return signals;
}

describe('ShareCard', () => {
  it('見出しの文字の前にアイコンを添える', async () => {
    await open();
    expect(iconOf(screen.getByText('リンクを送ったときのカードを付ける'))).toBe('share-2');
  });

  it('最初は閉じていて、開くと説明・URL・ボタンがある', async () => {
    const user = userEvent.setup();
    render(<ShareCard projectId="p1" version={2} style={style} />);
    const details = document.querySelector('details');
    expect(details).not.toHaveAttribute('open');
    await user.click(screen.getByText('リンクを送ったときのカードを付ける'));
    expect(details).toHaveAttribute('open');
    expect(
      screen.getByText(
        'LINE や SNS でリンクを送ったときに、タイトルと画像のカードが出るようにします。ZIP の中身を置く先の URL を入れてください',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        '開くと別の URL に変わるとき（短縮 URL など）は、変わった後の URL を入れてください',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'カードを作る' })).toHaveAttribute('type', 'submit');
    expect(sample()).toBeNull();
  });

  it('Enter で見本と使い方を出し、カードを付けた ZIP を保存する', async () => {
    const { texts } = stubCanvas(IMAGE);
    const blob = new Blob(['zip']);
    vi.mocked(downloadZip).mockResolvedValue(blob);
    const { user, input } = await open();
    await user.type(input, 'https://example.com/ar{Enter}');
    expect(sample()).toHaveAttribute('src', IMAGE);
    expect(texts()[0]?.text).toBe('宝探し');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'この ZIP の中身を、入れた URL に置いてください（前に置いた物はすべて置き換えます）',
      'AR を作り直したとき・置く場所を変えるときは、もう一度ここから ZIP を作ってください',
      '置いた後に、自分あてにリンクを送って確かめてください。前に送ったことのあるリンクでは、しばらく前の見え方のままのことがあります',
    ]);
    await user.click(save());
    await waitFor(() => expect(clicked).toEqual([['ar-p1-card.zip', 'blob:zip']]));
    expect(downloadZip).toHaveBeenCalledWith('p1', expect.any(AbortSignal), {
      url: 'https://example.com/ar',
      version: 2,
      withPicture: true,
      image: IMAGE,
    });
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
  });

  it.each([
    ['{Enter}', 'https:// で始まる URL を入れてください'],
    [
      'https://user@example.com/{Enter}',
      'URL からユーザー名とパスワードを外してください。リンクを受け取った人に見えてしまいます',
    ],
  ])('使えない URL（%s）は理由を出して見本を出さず、直すと消す', async (typed, message) => {
    const { user, input } = await open();
    await user.click(input);
    await user.keyboard(typed);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(message);
    expect(sample()).toBeNull();
    await user.type(input, 'a');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(input).toHaveAttribute('aria-invalid', 'false');
  });

  it('同じネットワークの中だけの URL は、見本と一緒に注意を出す', async () => {
    stubCanvas(IMAGE);
    const { user, input } = await open();
    await user.type(input, 'https://192.168.1.5:3001/ar/{Enter}');
    expect(sample()).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      '同じネットワークの中でしか開けない URL のようです。LINE や SNS が画像を読めないので、カードは出ません',
    );
    await user.click(screen.getByRole('checkbox', { name: SCENE_CHECK }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('画像を作れなければ案内を出し、原因をログに出す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    stubCanvas('data:,');
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'カードの画像を作れませんでした。もう一度お試しください',
    );
    expect(log).toHaveBeenCalledWith(expect.any(Error));
    expect(sample()).toBeNull();
  });

  it('ダウンロードの間は押せなくし、URL を変えると止めて見本を消す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    stubCanvas(IMAGE);
    const signals = hangDownload();
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    await user.click(save());
    expect(screen.getByRole('button', { name: 'ダウンロードしています…' })).toBeDisabled();
    await user.type(input, 'a');
    expect(signals[0]?.aborted).toBe(true);
    expect(sample()).toBeNull();
    await user.type(input, '{Enter}');
    expect(save()).toBeEnabled();
    expect(clicked).toEqual([]);
    expect(log).not.toHaveBeenCalled();
  });

  it('AR を作り直すと見本と途中のダウンロードを捨て、URL は残す。同じ版なら残す', async () => {
    stubCanvas(IMAGE);
    const signals = hangDownload();
    const { user, view, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    await user.click(save());
    view.rerender(<ShareCard projectId="p1" version={2} style={{ ...style }} />);
    expect(sample()).toBeInTheDocument();
    expect(signals[0]?.aborted).toBe(false);
    view.rerender(<ShareCard projectId="p1" version={3} style={style} />);
    expect(sample()).toBeNull();
    expect(signals[0]?.aborted).toBe(true);
    expect(clicked).toEqual([]);
    await user.click(input);
    view.rerender(<ShareCard projectId="p1" version={4} style={style} />);
    // 入力の途中に作り直しが終わっても、続きを打てる
    await user.keyboard('ar');
    expect(input).toHaveValue('https://example.com/ar');
    await user.keyboard('{Enter}');
    expect(save()).toBeEnabled();
  });

  it('ダウンロードの間に作り直すと、前の通信を止めて押せる状態に戻す', async () => {
    stubCanvas(IMAGE);
    const signals = hangDownload();
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    await user.click(save());
    await user.click(screen.getByRole('button', { name: 'カードを作る' }));
    expect(signals[0]?.aborted).toBe(true);
    expect(save()).toBeEnabled();
    expect(clicked).toEqual([]);
  });

  it('失敗したら API の文言を出し、もう一度押せる', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stubCanvas(IMAGE);
    vi.mocked(downloadZip).mockRejectedValue(new ApiError('書き出している途中です', 409));
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('書き出している途中です');
    expect(save()).toBeEnabled();
    vi.mocked(downloadZip).mockResolvedValueOnce(new Blob(['zip']));
    await user.click(save());
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(save());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.type(input, 'a');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('背景の正面の向きを、カードの絵の中央にする（background-front.md の R5）', async () => {
    const { images } = stubCanvas(IMAGE);
    const { user, input } = await open({ ...style, picture: { ...style.picture, turn: 90 } });
    await user.type(input, 'https://a.jp/ar/{Enter}');
    await vi.waitFor(() => expect(sample()).toBeInTheDocument());
    const [x = 0, , w = 0] = images()[0]?.from ?? [];
    expect(x + w / 2).toBe(4608);
  });

  it('チェックが付いていれば、AR のフォルダの絵を読んでカードに入れる', async () => {
    const { images } = stubCanvas(IMAGE);
    const { user, input } = await open();
    expect(screen.getByRole('checkbox', { name: SCENE_CHECK })).toBeChecked();
    await user.type(input, 'https://example.com/{Enter}');
    expect(loadPicture).toHaveBeenCalledExactlyOnceWith('/ar/p1/scene-sakura-day.jpg');
    expect(images().map((c) => c.image)).toEqual([picture]);
    expect(sample()).toBeInTheDocument();
  });

  it('画像トラッキングでは、かざす画像を入れる', async () => {
    const { images } = stubCanvas(IMAGE);
    const { user, input } = await open({
      ...style,
      picture: { kind: 'target', file: 'image-1.jpg' },
    });
    expect(screen.getByRole('checkbox', { name: 'カードにかざす画像を入れる' })).toBeChecked();
    await user.type(input, 'https://example.com/{Enter}');
    expect(loadPicture).toHaveBeenCalledExactlyOnceWith('/ar/p1/image-1.jpg');
    expect(images()[0]?.from).toEqual([0, 0, 6144, 3072]);
  });

  it('チェックを外すと見本が消えて途中のダウンロードも止まり、絵を読まずに作れる。戻すとまた出る', async () => {
    const { images } = stubCanvas(IMAGE);
    const signals = hangDownload();
    const { user, input } = await open();
    const check = screen.getByRole('checkbox', { name: SCENE_CHECK });
    await user.type(input, 'https://example.com/{Enter}');
    await user.click(save());
    await user.click(check);
    expect(sample()).toBeNull();
    expect(signals[0]?.aborted).toBe(true);
    await user.click(check);
    expect(sample()).toBeInTheDocument();
    expect(save()).toBeEnabled();
    await user.click(check);
    await user.click(screen.getByRole('button', { name: 'カードを作る' }));
    expect(sample()).toBeInTheDocument();
    expect(loadPicture).toHaveBeenCalledOnce();
    expect(images()).toHaveLength(1);
    await user.click(save());
    expect(downloadZip).toHaveBeenLastCalledWith(
      'p1',
      expect.any(AbortSignal),
      expect.objectContaining({ withPicture: false }),
    );
  });

  it('絵を読む間はボタンを押せず、その間に URL を変えたら、できた見本を出さない', async () => {
    stubCanvas(IMAGE);
    const finish = hangPicture();
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    expect(screen.getByRole('button', { name: 'カードを作っています…' })).toBeDisabled();
    expect(sample()).toBeNull();
    await user.type(input, 'a{Enter}');
    expect(loadPicture).toHaveBeenCalledOnce();
    await finish();
    expect(sample()).toBeNull();
    await user.type(input, '{Enter}');
    expect(sample()).toBeInTheDocument();
  });

  it('絵を読む間にチェックを外したら、絵の入った見本を出さない', async () => {
    stubCanvas(IMAGE);
    const finish = hangPicture();
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    await user.click(screen.getByRole('checkbox', { name: SCENE_CHECK }));
    await finish();
    expect(sample()).toBeNull();
    expect(screen.getByRole('button', { name: 'カードを作る' })).toBeEnabled();
  });

  it('絵を読む間に URL を変えたら、読めなかった理由も出さない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let fail = () => {};
    vi.mocked(loadPicture).mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = () => reject(new Error('404'));
      }),
    );
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    await user.type(input, 'a');
    await act(async () => fail());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'カードを作る' })).toBeEnabled();
  });

  it('絵を読む間に AR を作り直したら、できた見本を出さない', async () => {
    stubCanvas(IMAGE);
    const finish = hangPicture();
    const { user, view, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    view.rerender(<ShareCard projectId="p1" version={3} style={style} />);
    await finish();
    expect(sample()).toBeNull();
    expect(screen.getByRole('button', { name: 'カードを作る' })).toBeEnabled();
  });

  it('絵を読めなかったら理由を出し、チェックを外せば作れる', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { images } = stubCanvas(IMAGE);
    const cause = new Error('404');
    vi.mocked(loadPicture).mockRejectedValueOnce(cause);
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(PICTURE_FAILED);
    expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(input).not.toHaveAccessibleDescription();
    expect(log).toHaveBeenCalledWith(cause);
    await user.click(screen.getByRole('checkbox', { name: SCENE_CHECK }));
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'カードを作る' }));
    expect(sample()).toBeInTheDocument();
    expect(images()).toEqual([]);
  });

  it('使えない URL なら、絵を読まない', async () => {
    const { user, input } = await open();
    await user.type(input, 'http://example.com/{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('https:// で始まる URL を入れてください');
    expect(loadPicture).not.toHaveBeenCalled();
  });
});
