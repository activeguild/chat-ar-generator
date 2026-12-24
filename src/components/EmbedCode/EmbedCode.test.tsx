import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { embedCode } from '../../lib/publish/embedCode';
import { EmbedCode } from './EmbedCode';

afterEach(() => {
  vi.useRealTimers();
});

const URL_LABEL = '置いた先の URL';

async function open() {
  const user = userEvent.setup();
  render(<EmbedCode title="宝探し" />);
  await user.click(screen.getByText('サイトに埋め込むコードを作る'));
  return { user, input: screen.getByRole('textbox', { name: URL_LABEL }) };
}

const code = () => screen.queryByRole('textbox', { name: '埋め込むコード' });

describe('EmbedCode', () => {
  it('見出しの文字の前にアイコンを添える', async () => {
    await open();
    expect(iconOf(screen.getByText('サイトに埋め込むコードを作る'))).toBe('code-xml');
  });

  it('最初は閉じていて、開くと説明・URL・高さ・ボタンがある', async () => {
    const user = userEvent.setup();
    render(<EmbedCode title="宝探し" />);
    const details = document.querySelector('details');
    expect(details).not.toHaveAttribute('open');
    await user.click(screen.getByText('サイトに埋め込むコードを作る'));
    expect(details).toHaveAttribute('open');
    expect(
      screen.getByText(
        'ZIP の中身を置いた先の URL を入れてください。自分のサイトのページの中に AR を出すコードを作ります',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        '開くと別の URL に変わるとき（www の付いた URL への転送・短縮 URL など）は、変わった後の URL を入れてください。変わる前の URL では、カメラとセンサーを使えません',
      ),
    ).toBeInTheDocument();
    const height = screen.getByRole('combobox', { name: '高さ' });
    expect(height).toHaveDisplayValue('ふつう（520 px）');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      '小さめ（400 px）',
      'ふつう（520 px）',
      '大きめ（680 px）',
    ]);
    expect(code()).toBeNull();
  });

  it('Enter で作り、コードと使い方を出す', async () => {
    const { user, input } = await open();
    await user.type(input, ' https://example.com/ar/{Enter}');
    expect(code()).toHaveValue(
      embedCode({ url: 'https://example.com/ar/', title: '宝探し', height: 520 }),
    );
    expect(code()).toHaveAttribute('readonly');
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'コードを、AR を出したいページの HTML に貼ってください（ホームページ作成サービスでは「カスタム HTML」「埋め込み」などの部品）',
      '貼るページも https:// で始まる URL で公開してください。http:// のページの中では、カメラとセンサーを使えません',
      '公開する前に、スマホで貼ったページを開き、開始ボタンから体験できることを確かめてください',
    ]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('選んだ高さで作り、高さを変えると前のコードを消す', async () => {
    const { user, input } = await open();
    await user.type(input, 'https://example.com/');
    const height = screen.getByRole('combobox', { name: '高さ' });
    await user.selectOptions(height, '大きめ（680 px）');
    await user.click(screen.getByRole('button', { name: 'コードを作る' }));
    expect(code()).toHaveValue(
      embedCode({ url: 'https://example.com/', title: '宝探し', height: 680 }),
    );
    await user.selectOptions(height, '小さめ（400 px）');
    expect(code()).toBeNull();
  });

  it('URL を変えると前のコードを消す', async () => {
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    expect(code()).not.toBeNull();
    await user.type(input, 'a');
    expect(code()).toBeNull();
  });

  it.each([
    [' ', 'https:// で始まる URL を入れてください'],
    [
      'http://example.com/',
      'http:// の URL では、スマホのカメラとセンサーを使えません。https:// で始まる URL を入れてください',
    ],
    [
      'https://user@example.com/',
      'URL からユーザー名とパスワードを外してください。サイトを見た人に見えてしまいます',
    ],
    [
      'http://user@example.com/',
      'URL からユーザー名とパスワードを外してください。サイトを見た人に見えてしまいます',
    ],
  ])('使えない URL「%s」は理由を出して作らず、直すと消える', async (text, message) => {
    const { user, input } = await open();
    await user.type(input, `${text}{Enter}`);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(message);
    expect(code()).toBeNull();
    await user.type(input, 'h');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(input).toHaveAttribute('aria-invalid', 'false');
  });

  it('同じネットワークの中だけの URL は、作ったうえで注意を出す', async () => {
    const { user, input } = await open();
    await user.type(input, 'https://192.168.1.5:3001/ar/x/{Enter}');
    expect(code()).not.toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(
      '同じネットワークの中でしか開けない URL のようです。お客さんのスマホで開けるか確かめてください',
    );
  });

  it('高さを変えると、誤りも注意も消す', async () => {
    const { user, input } = await open();
    const height = screen.getByRole('combobox', { name: '高さ' });
    await user.type(input, '{Enter}');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.selectOptions(height, '大きめ（680 px）');
    expect(screen.queryByRole('alert')).toBeNull();
    await user.type(input, 'https://my-pc/{Enter}');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.selectOptions(height, '小さめ（400 px）');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('コピーすると 2 秒間「コピーしました」になる', async () => {
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    vi.useFakeTimers();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'コードをコピー' }));
    });
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      embedCode({ url: 'https://example.com/', title: '宝探し', height: 520 }),
    );
    act(() => vi.advanceTimersByTime(1999));
    expect(screen.getByRole('button', { name: 'コピーしました' })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('button', { name: 'コードをコピー' })).toBeInTheDocument();
  });

  it('コピーできなければ理由を出し、欄に触れるとコード全体を選べる', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    const failure = new Error('denied');
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(failure);
    await user.click(screen.getByRole('button', { name: 'コードをコピー' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'コピーできませんでした。コードを選んでコピーしてください',
    );
    expect(log).toHaveBeenCalledWith(failure);
    const area = screen.getByRole<HTMLTextAreaElement>('textbox', { name: '埋め込むコード' });
    act(() => area.focus());
    const selected = () => [area.selectionStart, area.selectionEnd];
    expect(selected()).toEqual([0, area.value.length]);
    // フォーカスがあるままもう一度押したとき
    const reset = vi.spyOn(area, 'setSelectionRange');
    fireEvent.click(area);
    expect(selected()).toEqual([0, area.value.length]);
    // 選んだままだとブラウザが click の後に選択を外す。jsdom では起きないので、先に外したことを見る
    expect(reset).toHaveBeenCalledExactlyOnceWith(0, 0);
  });
});
