import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { looks } from '../../../test/iconOf';
import { stubMatchMedia } from '../../../test/matchMedia';
import {
  ApiError,
  downloadZip,
  fetchDateMarks,
  fetchProject,
  fetchShare,
  restoreVersion,
  sendMessage,
} from '../../lib/api/projects';
import type { ProjectView } from '../../lib/projects/types';
import { EMPTY_USAGE } from '../../lib/projects/usage';
import { ChatScreen } from './ChatScreen';

vi.mock('../../lib/api/projects', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  downloadZip: vi.fn(),
  fetchDateMarks: vi.fn(async () => ({ version: 0, marks: [] })),
  fetchProject: vi.fn(),
  fetchShare: vi.fn(),
  restoreVersion: vi.fn(),
  sendMessage: vi.fn(),
}));

const HISTORY = '前の内容に戻す';
const SETTINGS = '設定';
const PHONE = 'スマホで開く';
const PUBLISH = '公開する';
const TITLES = [HISTORY, SETTINGS, PHONE, PUBLISH];

const version = (n: number) => ({
  version: n,
  savedAt: '2026-12-24T00:00:00.000Z',
  label: `発言 ${n}`,
});
const published: ProjectView = {
  id: 'p1',
  createdAt: '2026-12-24T00:00:00.000Z',
  updatedAt: '2026-12-24T00:00:00.000Z',
  title: '夜の森',
  config: editConfig,
  publishedVersion: 2,
  pendingQuestion: null,
  timeline: [{ kind: 'assistant', text: 'できました' }],
  needsRetry: false,
  uploads: editUploads,
  media: [],
  versions: [version(2), version(1)],
  restoring: null,
  backend: 'claude-code',
  usage: EMPTY_USAGE,
  waiting: false,
  blockedReason: null,
  awaitingStart: false,
};
const unpublished: ProjectView = { ...published, config: null, publishedVersion: 0, versions: [] };
const share = {
  status: 'ready' as const,
  url: 'https://192.0.2.2:3001/ar/p1/',
  qr: 'data:image/png;base64,AA',
  secure: true,
};

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => userEvent.click(button(name));
/** 開いている横の欄の名前 */
const opened = () => TITLES.filter((name) => screen.queryByRole('region', { name }) !== null);
const panel = (name: string) => within(screen.getByRole('region', { name }));
const composer = () => screen.getByLabelText('メッセージ');

async function open(view: ProjectView = published) {
  vi.mocked(fetchProject).mockResolvedValue(view);
  render(<ChatScreen projectId="p1" />);
  await screen.findByText('できました');
}

beforeEach(() => {
  stubMatchMedia(true);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(fetchShare).mockReset().mockResolvedValue(share);
  vi.mocked(restoreVersion).mockReset();
  vi.mocked(sendMessage).mockReset();
  vi.mocked(downloadZip).mockReset();
});

describe('横の欄（create-screen-look.md）', () => {
  it('いつもは閉じていて、見出しの行とプレビューの上に、開くボタンを並べる（R1・R2）', async () => {
    await open();
    expect(opened()).toEqual([]);
    const header = screen.getByRole('heading', { name: '夜の森' }).parentElement as HTMLElement;
    expect(
      [...header.querySelectorAll('a, button')].map((e) => e.getAttribute('aria-label')),
    ).toEqual(['一覧へ戻る', HISTORY, SETTINGS, 'チャットをたたむ']);
    expect(looks(button(HISTORY))).toEqual([HISTORY, HISTORY, '', 'rotate-ccw-clock']);
    expect(looks(button(SETTINGS))).toEqual([SETTINGS, SETTINGS, '', 'settings']);
    const preview = within(screen.getByRole('region', { name: 'プレビュー' }));
    expect(looks(preview.getByRole('button', { name: PHONE }))).toEqual([
      PHONE,
      PHONE,
      '',
      'smartphone',
    ]);
    expect(preview.getByRole('button', { name: PUBLISH })).toHaveTextContent(PUBLISH);
    for (const name of TITLES) expect(button(name)).toHaveAttribute('aria-expanded', 'false');
    for (const hidden of [/Claude の使用量/, 'ZIP でダウンロード', '印刷用の QR コードを作る']) {
      expect(screen.getByText(hidden)).not.toBeVisible();
    }
  });

  it('版が 1 つ・書き出す前・スマホで開く情報が無いときは、使えないものを出さない（R1・R2）', async () => {
    vi.mocked(fetchShare).mockResolvedValue(null);
    const names = () => TITLES.filter((name) => screen.queryByRole('button', { name }) !== null);
    await open({ ...published, versions: [version(2)] });
    expect(names()).toEqual([SETTINGS, PUBLISH]);
  });

  it('書き出す前は、設定だけを出す（R1・R2）', async () => {
    await open(unpublished);
    expect(TITLES.filter((name) => screen.queryByRole('button', { name }) !== null)).toEqual([
      SETTINGS,
    ]);
    expect(screen.queryByText('ZIP でダウンロード')).toBeNull();
  });

  it('「公開する」の欄に、書き出した設定の文を並べる（publish-text-check.md の R1）', async () => {
    await open({ ...published, config: { ...editConfig, title: '〇〇の森' } });
    await press(PUBLISH);
    const name = panel(PUBLISH).getByText('ページの名前');
    expect(name.nextElementSibling).toHaveTextContent('〇〇の森仮の文かもしれません');
    expect(panel(PUBLISH).getByText('確かめる所 1')).toBeVisible();
  });

  it('「公開する」を開くたびに、日付を確かめ直す（publish-date-check.md の R6）', async () => {
    vi.mocked(fetchDateMarks).mockClear();
    await open();
    await press(SETTINGS);
    expect(vi.mocked(fetchDateMarks)).not.toHaveBeenCalled();
    await press(PUBLISH);
    expect(vi.mocked(fetchDateMarks)).toHaveBeenCalledTimes(1);
    await press(SETTINGS);
    // 画面を開いたままにしている間に、日時が過ぎた
    vi.mocked(fetchDateMarks).mockResolvedValueOnce({
      version: published.publishedVersion,
      marks: [{ heading: 'ページ', index: 0, notes: ['過ぎています'] }],
    });
    await press(PUBLISH);
    expect(await panel(PUBLISH).findByText('確かめる所 1')).toBeVisible();
  });

  it('押したものの欄を開き、別のものを押すと入れ替わる（R3）', async () => {
    await open();
    await press(PUBLISH);
    expect(opened()).toEqual([PUBLISH]);
    expect(button(PUBLISH)).toHaveAttribute('aria-expanded', 'true');
    const controlled = document.getElementById(button(PUBLISH).getAttribute('aria-controls') ?? '');
    expect(controlled).toBe(screen.getByRole('region', { name: PUBLISH }));
    expect(panel(PUBLISH).getByRole('heading', { level: 2 })).toHaveTextContent(PUBLISH);
    expect(panel(PUBLISH).getByRole('button', { name: 'ZIP でダウンロード' })).toBeVisible();
    await press(SETTINGS);
    expect(opened()).toEqual([SETTINGS]);
    expect(button(PUBLISH)).toHaveAttribute('aria-expanded', 'false');
    expect(panel(SETTINGS).getByText(/実際の請求ではありません/)).toBeVisible();
    await press(PHONE);
    expect(panel(PHONE).getByRole('img', { name: 'スマホで開く QR コード' })).toBeVisible();
    await press(HISTORY);
    expect(opened()).toEqual([HISTORY]);
    expect(panel(HISTORY).getAllByRole('listitem')).toHaveLength(2);
  });

  it('開くと「閉じる」にフォーカスが移り、✕・Esc・同じボタンで閉じると、開いたボタンに戻る（R4）', async () => {
    await open();
    for (const close of [
      () => press('閉じる'),
      () => userEvent.keyboard('{Escape}'),
      () => press(SETTINGS),
    ]) {
      await press(SETTINGS);
      expect(button('閉じる')).toHaveFocus();
      await close();
      expect(opened()).toEqual([]);
      expect(button(SETTINGS)).toHaveFocus();
    }
  });

  it('ボタンを押してもフォーカスが移らないブラウザ（Safari）でも、閉じると開いたボタンに戻る（R4）', async () => {
    await open();
    await press(SETTINGS);
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(button(SETTINGS)).toHaveFocus();
  });

  it('Esc のほかのキーでは閉じず、閉じた後の Esc では何もしない（R4）', async () => {
    await open();
    await press(SETTINGS);
    await userEvent.keyboard('a');
    expect(opened()).toEqual([SETTINGS]);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(composer());
    await userEvent.keyboard('{Escape}');
    expect(composer()).toHaveFocus();
  });

  it('開いたままチャットに書いて送れる。書いている途中の Esc は、変換中なら閉じず、閉じてもフォーカスを動かさない（R4）', async () => {
    vi.mocked(sendMessage).mockResolvedValue(published);
    await open();
    await press(PUBLISH);
    await userEvent.type(composer(), '夜にして');
    await userEvent.click(button('送信'));
    expect(sendMessage).toHaveBeenCalledWith('p1', { kind: 'text', text: '夜にして' });
    expect(opened()).toEqual([PUBLISH]);
    await userEvent.type(composer(), '森');
    fireEvent.keyDown(composer(), { key: 'Escape', isComposing: true });
    // Safari は、変換中の印が付かず keyCode だけのことがある
    fireEvent.keyDown(composer(), { key: 'Escape', keyCode: 229 });
    expect(opened()).toEqual([PUBLISH]);
    fireEvent.keyDown(composer(), { key: 'Escape' });
    expect(opened()).toEqual([]);
    expect(composer()).toHaveFocus();
    expect(composer()).toHaveValue('森');
  });

  it('幅 768px 未満では欄が画面を覆うので、開いている間は後ろを操作させない（R4）', async () => {
    const media = stubMatchMedia(false);
    await open();
    const behind = () =>
      [composer(), document.querySelector('iframe')].map((e) => e?.closest('[inert]') !== null);
    expect(behind()).toEqual([false, false]);
    await press(SETTINGS);
    expect(behind()).toEqual([true, true]);
    expect(screen.getByRole('region', { name: SETTINGS }).closest('[inert]')).toBeNull();
    media.set(true);
    expect(behind()).toEqual([false, false]);
    media.set(false);
    await press('閉じる');
    expect(behind()).toEqual([false, false]);
  });

  it('画像を落とす・貼り付けると、画面を覆っている欄は閉じて結果を見せ、広い画面では開いたままにする', async () => {
    const media = stubMatchMedia(false);
    URL.createObjectURL = vi.fn(() => 'blob:a');
    URL.revokeObjectURL = vi.fn();
    await open();
    const data = (type: string) => ({
      types: ['Files'],
      files: [new File(['a'], 'a', { type })],
      items: [{ webkitGetAsEntry: () => ({ isDirectory: false }) }],
      getData: () => '',
    });
    const paste = () => fireEvent.paste(document.body, { clipboardData: data('image/png') });
    await press(SETTINGS);
    paste();
    expect(opened()).toEqual([]);
    expect(button('この画像を送る')).toBeVisible();
    await press(SETTINGS);
    fireEvent.drop(document.body, { dataTransfer: data('application/pdf') });
    expect(opened()).toEqual([]);
    expect(
      within(screen.getByRole('region', { name: 'チャット' })).getByRole('alert'),
    ).toBeVisible();
    media.set(true);
    await press(SETTINGS);
    paste();
    expect(opened()).toEqual([SETTINGS]);
  });

  it('編集画面を重ねている間は、欄を操作させず、Esc でも閉じない（R4）', async () => {
    await open();
    await press(PUBLISH);
    const region = screen.getByRole('region', { name: PUBLISH });
    expect(region.closest('[inert]')).toBeNull();
    await press('LP を編集');
    expect(region.closest('[inert]')).not.toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(opened()).toEqual([PUBLISH]);
  });

  it('閉じて開き直しても、入れた URL と作ったコードが残る（R5）', async () => {
    await open();
    await press(PUBLISH);
    const box = screen.getByText('サイトに埋め込むコードを作る').closest('details') as HTMLElement;
    await userEvent.click(screen.getByText('サイトに埋め込むコードを作る'));
    await userEvent.type(
      within(box).getByRole('textbox', { name: '置いた先の URL' }),
      'https://example.com/{Enter}',
    );
    await press('閉じる');
    await press(PUBLISH);
    expect(within(box).getByRole('textbox', { name: '置いた先の URL' })).toHaveValue(
      'https://example.com/',
    );
    expect(within(box).getByRole('textbox', { name: '埋め込むコード' })).toBeVisible();
  });

  it('ZIP を作っている途中で閉じても止めず、開き直すと結果が分かる（R3・R5）', async () => {
    let fail!: (cause: Error) => void;
    vi.mocked(downloadZip).mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    await open();
    await press(PUBLISH);
    await press('ZIP でダウンロード');
    await press('閉じる');
    expect(vi.mocked(downloadZip).mock.calls[0]?.[1]?.aborted).toBe(false);
    await act(async () => fail(new ApiError('ZIP を作れませんでした', 500)));
    await press(PUBLISH);
    expect(panel(PUBLISH).getByRole('alert')).toHaveTextContent('ZIP を作れませんでした');
    expect(panel(PUBLISH).getByRole('button', { name: 'ZIP でダウンロード' })).toBeEnabled();
  });

  it('戻せなかったときは、閉じていても「前の内容に戻す」を開いて理由を出す。フォーカスは動かさない（R6）', async () => {
    let fail!: (cause: Error) => void;
    vi.mocked(restoreVersion).mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    await open();
    await press(HISTORY);
    await press('バージョン 1 に戻す');
    await press('閉じる');
    await userEvent.click(composer());
    expect(opened()).toEqual([]);
    await act(async () => fail(new ApiError('戻せません', 500)));
    expect(panel(HISTORY).getByRole('alert')).toHaveTextContent('戻せません');
    expect(composer()).toHaveFocus();
    await press('閉じる');
    expect(opened()).toEqual([]);
    expect(button(HISTORY)).toHaveFocus();
  });

  it('戻している間に別の欄を開いていても、戻せなかったら入れ替わって理由を出す（R6）', async () => {
    let fail!: (cause: Error) => void;
    vi.mocked(restoreVersion).mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    await open();
    await press(HISTORY);
    await press('バージョン 1 に戻す');
    await press(PUBLISH);
    await act(async () => fail(new ApiError('戻せません', 500)));
    expect(opened()).toEqual([HISTORY]);
    expect(panel(HISTORY).getByRole('alert')).toHaveTextContent('戻せません');
  });

  it('戻せる版が無くなり、出す理由も無くなったら、空の欄を残さず閉じる', async () => {
    const one = { ...published, versions: [version(2)] };
    vi.mocked(restoreVersion).mockRejectedValue(new ApiError('もう残っていません', 400));
    vi.mocked(sendMessage).mockResolvedValue(one);
    await open();
    await press(HISTORY);
    vi.mocked(fetchProject).mockResolvedValue(one);
    await press('バージョン 1 に戻す');
    expect(panel(HISTORY).getByRole('alert')).toHaveTextContent('もう残っていません');
    await userEvent.type(composer(), '森');
    await userEvent.click(button('送信'));
    expect(opened()).toEqual([]);
    // ほかの欄は、版の数と関係なく開いたまま
    await press(SETTINGS);
    await userEvent.type(composer(), '夜');
    await userEvent.click(button('送信'));
    expect(opened()).toEqual([SETTINGS]);
  });

  it('Enter を押し続けても、移った先の「閉じる」や戻った先のボタンに続きが届かない（R4）', async () => {
    await open();
    const held = () =>
      fireEvent.keyDown(document.activeElement as Element, { key: 'Enter', repeat: true });
    await press(SETTINGS);
    // 続きを止めた（既定の動きをさせない）とき false
    expect(held()).toBe(false);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    await press('閉じる');
    expect(held()).toBe(false);
  });
});

describe('入力欄（create-screen-look.md R8）', () => {
  it('薄い文を出し、落とす・貼り付けることは「画像を添付」に重ねたときだけ出す', async () => {
    await open();
    expect(composer()).toHaveAttribute('placeholder', '変えたいところを書く');
    expect(button('画像を添付')).toHaveAttribute(
      'title',
      '画像を添付（落とすか貼り付けても送れます）',
    );
    expect(screen.queryByText(/落とすか貼り付けても/)).toBeNull();
  });

  it.each([
    ['返答を待つ間は、「公開する」の文が古いかもしれないと伝える', true],
    ['返答を待っていなければ、「公開する」の文について何も伝えない', false],
  ])('%s', async (_, waiting) => {
    await open({ ...published, waiting });
    await press(PUBLISH);
    const notice = panel(PUBLISH).queryByText(/AR を書き換えている途中です/);
    expect(notice !== null).toBe(waiting);
  });
});
