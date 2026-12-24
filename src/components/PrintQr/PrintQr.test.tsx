import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { createPrintQr, type PrintQrImages } from '../../lib/publish/printQr';
import { PrintQr } from './PrintQr';

vi.mock('../../lib/publish/printQr', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/publish/printQr')>()),
  createPrintQr: vi.fn(),
}));

const images = { png: 'data:image/png;base64,AA', svg: 'data:image/svg+xml;charset=utf-8,B' };

beforeEach(() => {
  vi.mocked(createPrintQr).mockReset().mockResolvedValue(images);
});

async function open() {
  const user = userEvent.setup();
  render(<PrintQr projectId="p1" />);
  await user.click(screen.getByText('印刷用の QR コードを作る'));
  return { user, input: screen.getByRole('textbox', { name: '置いた先の URL' }) };
}

/** 結果を後から届ける createPrintQr */
function deferred() {
  let settle = (_images: PrintQrImages) => {};
  let fail = (_error: Error) => {};
  vi.mocked(createPrintQr).mockReturnValueOnce(
    new Promise((resolve, reject) => {
      settle = resolve;
      fail = reject;
    }),
  );
  return { settle, fail };
}

const LOCAL_ONLY =
  '同じネットワークの中でしか開けない URL のようです。お客さんのスマホで開けるか確かめてください';

describe('PrintQr', () => {
  it('見出しの文字の前にアイコンを添える', async () => {
    await open();
    expect(iconOf(screen.getByText('印刷用の QR コードを作る'))).toBe('printer');
  });

  it('最初は閉じていて、開くと説明と入力欄がある', async () => {
    const user = userEvent.setup();
    render(<PrintQr projectId="p1" />);
    const details = document.querySelector('details');
    expect(details).not.toHaveAttribute('open');
    await user.click(screen.getByText('印刷用の QR コードを作る'));
    expect(details).toHaveAttribute('open');
    expect(
      screen.getByText(
        'ZIP の中身を置いた先の URL を入れてください。ポスターやチラシに載せる QR コードを作ります',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('Enter で作り、絵・開く URL・確かめる案内・2 つの保存を出す', async () => {
    const { user, input } = await open();
    await user.type(input, ' https://example.com/ar/{Enter}');
    expect(await screen.findByRole('img', { name: '印刷用の QR コード' })).toHaveAttribute(
      'src',
      images.png,
    );
    expect(createPrintQr).toHaveBeenCalledExactlyOnceWith('https://example.com/ar/');
    const link = screen.getByRole('link', { name: 'https://example.com/ar/' });
    expect(link).toHaveAttribute('href', 'https://example.com/ar/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(
      screen.getByText('印刷する前に、スマホで読み取って開けることを確かめてください'),
    ).toBeInTheDocument();
    const png = screen.getByRole('link', { name: 'PNG で保存' });
    expect(png).toHaveAttribute('href', images.png);
    expect(png).toHaveAttribute('download', 'ar-p1-qr.png');
    const svg = screen.getByRole('link', { name: 'SVG で保存' });
    expect(svg).toHaveAttribute('href', images.svg);
    expect(svg).toHaveAttribute('download', 'ar-p1-qr.svg');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('同じネットワークの中だけの URL は、作ったうえで注意を出す', async () => {
    const { user, input } = await open();
    await user.type(input, 'https://192.168.1.5:3001/ar/x/');
    await user.click(screen.getByRole('button', { name: 'QR コードを作る' }));
    expect(await screen.findByRole('img')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(LOCAL_ONLY);
  });

  it('使えない URL は理由を出して作らず、入力を直すと消える', async () => {
    const { user, input } = await open();
    expect(input).toHaveAttribute('aria-invalid', 'false');
    await user.click(screen.getByRole('button', { name: 'QR コードを作る' }));
    expect(screen.getByRole('alert')).toHaveTextContent('https:// で始まる URL を入れてください');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('https:// で始まる URL を入れてください');
    expect(createPrintQr).not.toHaveBeenCalled();
    await user.type(input, 'h');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(input).toHaveAttribute('aria-invalid', 'false');
  });

  it('入力を変えると、前の URL の QR コードと保存を消す', async () => {
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    await screen.findByRole('img');
    await user.type(input, 'a');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('作っている間に入力が変わったら、遅れて届いた結果も失敗も出さない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { user, input } = await open();
    const first = deferred();
    await user.type(input, 'https://example.com/{Enter}');
    await user.type(input, 'a');
    await act(async () => first.settle(images));
    expect(screen.queryByRole('img')).toBeNull();

    const second = deferred();
    await user.type(input, '{Enter}');
    await user.type(input, 'b');
    await act(async () => second.fail(new Error('遅い失敗')));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('作れなかったら理由を出し、もう一度作れる', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('canvas');
    vi.mocked(createPrintQr).mockRejectedValueOnce(failure);
    const { user, input } = await open();
    await user.type(input, 'https://example.com/{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'QR コードを作れませんでした。もう一度お試しください',
    );
    expect(log).toHaveBeenCalledWith(failure);
    await user.click(screen.getByRole('button', { name: 'QR コードを作る' }));
    expect(await screen.findByRole('img')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ポスターの見た目を渡すと、QR コードを作った後にだけポスターの欄を出す', async () => {
    const user = userEvent.setup();
    const picture = { kind: 'scene', file: 'scene-beach-day.jpg' } as const;
    const poster = { title: '宝探し', color: '#e52e2e', textColor: '#ffffff', picture };
    render(<PrintQr projectId="p1" poster={poster} />);
    await user.click(screen.getByText('印刷用の QR コードを作る'));
    expect(
      screen.queryByRole('region', { name: 'ポスター・カード・卓上 POP・SNS の画像' }),
    ).toBeNull();
    await user.type(
      screen.getByRole('textbox', { name: '置いた先の URL' }),
      'https://example.com/{Enter}',
    );
    expect(
      await screen.findByRole('region', { name: 'ポスター・カード・卓上 POP・SNS の画像' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '見出し（40 文字まで）' })).toHaveValue('宝探し');
  });
});
