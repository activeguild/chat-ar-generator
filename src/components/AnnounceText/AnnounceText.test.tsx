import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { exampleConfig } from '../../lib/ar360/examples';
import { announceTexts, xLength } from '../../lib/publish/announceText';
import { AnnounceText } from './AnnounceText';

const TITLE = '告知の文を作る';
const PAGE = 'https://example.com/ar/';
const config = exampleConfig('starHunt');
const texts = announceTexts(config, PAGE);
const COPY_SHORT = '短い文をコピー';
const COPY_LONG = 'くわしい文をコピー';
const COPIED = 'コピーしました';
const FAILED = 'コピーできませんでした。文を選んでコピーしてください';
const SHORTENED = '長いので、説明や開催概要の一部を省いています';
const WAITING =
  'AR を書き換えている途中です。下の文は、書き換える前のものかもしれません。返答が届いてから、直してコピーしてください';

const short = () =>
  screen.queryByRole<HTMLTextAreaElement>('textbox', { name: 'X などに投稿する短い文' });
const long = () =>
  screen.queryByRole<HTMLTextAreaElement>('textbox', {
    name: 'LINE・メール・Instagram に載せるくわしい文',
  });

const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

async function make(url = PAGE, over = config) {
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(writeText);
  const view = render(<AnnounceText config={over} updating={false} />);
  await user.click(screen.getByText(TITLE));
  const input = screen.getByRole('textbox', { name: '置いた先の URL' });
  await user.type(input, `${url}{Enter}`);
  return { user, input, ...view };
}

describe('AnnounceText', () => {
  it('最初は閉じていて、アイコン・説明・URL の欄・ボタンだけがある', () => {
    render(<AnnounceText config={config} updating={false} />);
    expect(document.querySelector('details')).not.toHaveAttribute('open');
    expect(iconOf(screen.getByText(TITLE))).toBe('megaphone');
    expect(
      screen.getByText(
        'SNS・LINE・メールで AR を知らせる文を、AR ページの内容から作ります。ZIP の中身を置いた先の URL を入れてください',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('文を作る')).toBeInTheDocument();
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('URL を入れて Enter で、短い文とくわしい文を、直せる欄に出す', async () => {
    await make();
    expect(short()).toHaveValue(texts.short);
    expect(long()).toHaveValue(texts.long);
    expect(short()).not.toHaveAttribute('readonly');
    expect(screen.getByText('文はここで直せます。ハッシュタグなども足してください')).toHaveClass(
      'note',
    );
    expect(
      screen.getByText(
        'Instagram の投稿の文では URL を押せないので、プロフィールにも URL を入れてください',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(SHORTENED)).toBeNull();
  });

  it('入り切らずに省いたときは、そう伝える', async () => {
    await make(PAGE, { ...config, description: '星'.repeat(200) });
    expect(screen.getByText(SHORTENED)).toBeInTheDocument();
  });

  it('短い文を直すと数え直し、280 を超えたら知らせる。コピーは押せる', async () => {
    await make();
    const count = xLength(texts.short);
    const field = short() as HTMLTextAreaElement;
    expect(field).toHaveAccessibleDescription(`X の数え方で ${count} / 280（目安）`);
    fireEvent.change(field, { target: { value: `${texts.short}あ` } });
    expect(field).toHaveAccessibleDescription(`X の数え方で ${count + 2} / 280（目安）`);
    fireEvent.change(field, { target: { value: 'あ'.repeat(140) } });
    expect(screen.getByText('X の数え方で 280 / 280（目安）')).toHaveClass('note');
    fireEvent.change(field, { target: { value: `${'あ'.repeat(140)}a` } });
    expect(
      screen.getByText('X の数え方で 281 / 280（目安）。長すぎて投稿できないかもしれません'),
    ).toHaveClass('error');
    expect(screen.getByRole('button', { name: COPY_SHORT })).toBeEnabled();
  });

  it('直した後の文をコピーし、もう片方をコピーすると、印はそちらだけになって 2 秒で戻る', async () => {
    await make();
    vi.useFakeTimers();
    fireEvent.change(short() as HTMLElement, { target: { value: '星さがし #星' } });
    const press = (name: string) =>
      act(async () => {
        fireEvent.click(screen.getByRole('button', { name }));
      });
    expect(iconOf(screen.getByRole('button', { name: COPY_SHORT }))).toBe('copy');
    await press(COPY_SHORT);
    expect(writeText).toHaveBeenLastCalledWith('星さがし #星');
    expect(iconOf(screen.getByRole('button', { name: COPIED }))).toBe('check');
    expect(screen.queryByRole('button', { name: COPY_SHORT })).toBeNull();

    await press(COPY_LONG);
    expect(writeText).toHaveBeenLastCalledWith(texts.long);
    expect(screen.getAllByRole('button', { name: COPIED })).toHaveLength(1);
    expect(screen.getByRole('button', { name: COPY_SHORT })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByRole('button', { name: COPIED })).toBeNull();
    expect(screen.getByRole('button', { name: COPY_LONG })).toBeInTheDocument();
  });

  it.each([
    ['できた', () => Promise.resolve()],
    ['できなかった', () => Promise.reject(new Error('denied'))],
  ])('前のコピーが%s結果を、終わっていない次のコピーのボタンに出さない', async (_name, first) => {
    const { user } = await make();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    writeText.mockImplementationOnce(first);
    await user.click(screen.getByRole('button', { name: COPY_SHORT }));
    writeText.mockReturnValueOnce(new Promise(() => {}));
    await user.click(screen.getByRole('button', { name: COPY_LONG }));
    expect(screen.getByRole('button', { name: COPY_LONG })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: COPY_SHORT })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('コピーできなければ、押したボタンの下に理由を出す', async () => {
    const { user } = await make();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new Error('denied');
    writeText.mockRejectedValue(cause);
    await user.click(screen.getByRole('button', { name: COPY_LONG }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(FAILED);
    expect(alert.previousElementSibling).toBe(screen.getByRole('button', { name: COPY_LONG }));
    expect(log).toHaveBeenCalledWith(cause);
  });

  it('使えない URL は理由を出し、文を作らない。打ち直すと理由も文も消える', async () => {
    const { user, input } = await make('http://example.com/');
    expect(screen.getByRole('alert')).toHaveTextContent('https:// で始まる URL を入れてください');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(
      'http:// の URL では、スマホのカメラとセンサーを使えません。https:// で始まる URL を入れてください',
    );
    expect(short()).toBeNull();

    await user.clear(input);
    expect(screen.queryByRole('alert')).toBeNull();
    await user.type(input, 'https://taro@example.com/{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'URL からユーザー名とパスワードを外してください。告知を見た人に見えてしまいます',
    );
    await user.clear(input);
    await user.type(input, `${PAGE}{Enter}`);
    expect(short()).toHaveValue(texts.short);
    await user.type(input, 'a');
    expect(short()).toBeNull();
    expect(long()).toBeNull();
  });

  it('同じネットワークの中でしか開けない URL は、知らせて文も出す', async () => {
    await make('https://192.168.1.5/');
    expect(screen.getByRole('alert')).toHaveTextContent(
      '同じネットワークの中でしか開けない URL のようです。お客さんのスマホで開けるか確かめてください',
    );
    expect(short()?.value).toContain('https://192.168.1.5/');
  });

  it('文の元が変わらない書き出し直しでは直した分を残し、変わったら作り直す', async () => {
    const { rerender } = await make();
    fireEvent.change(short() as HTMLElement, { target: { value: '直した短い文' } });
    fireEvent.change(long() as HTMLElement, { target: { value: '直したくわしい文' } });
    rerender(<AnnounceText config={{ ...config, objects: [] }} updating={false} />);
    expect(short()).toHaveValue('直した短い文');
    expect(long()).toHaveValue('直したくわしい文');

    const renamed = { ...config, title: '流れ星さがし' };
    rerender(<AnnounceText config={renamed} updating={false} />);
    expect(short()).toHaveValue(announceTexts(renamed, PAGE).short);
    expect(long()).toHaveValue(announceTexts(renamed, PAGE).long);
  });

  it('返答を待つ間は知らせてコピーを止め、届いたら戻す', async () => {
    const { rerender } = await make();
    expect(screen.queryByText(WAITING)).toBeNull();
    rerender(<AnnounceText config={config} updating={true} />);
    expect(screen.getByText(WAITING)).toHaveClass('error');
    expect(screen.getByRole('button', { name: COPY_SHORT })).toBeDisabled();
    expect(screen.getByRole('button', { name: COPY_LONG })).toBeDisabled();
    rerender(<AnnounceText config={config} updating={false} />);
    expect(screen.queryByText(WAITING)).toBeNull();
    expect(screen.getByRole('button', { name: COPY_SHORT })).toBeEnabled();
  });
});
