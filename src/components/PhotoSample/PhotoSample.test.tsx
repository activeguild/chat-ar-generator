import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import type { Ar360Config } from '../../lib/ar360/config';
import { cropFront, drawPhotoSample } from '../../lib/ar360/photoSample';
import { PhotoSample } from './PhotoSample';

vi.mock('../../lib/ar360/photoSample', () => ({
  cropFront: vi.fn(
    (image: { src: string }, turn?: number) =>
      `切り抜き ${image.src}${turn === undefined ? '' : ` ${turn} 度`}`,
  ),
  drawPhotoSample: vi.fn(),
}));

type FakeImage = { src: string; onload: () => void; onerror: () => void };
let images: FakeImage[];

beforeEach(() => {
  images = [];
  vi.mocked(cropFront).mockClear();
  vi.mocked(drawPhotoSample).mockClear();
  vi.stubGlobal(
    'Image',
    class {
      src = '';
      constructor() {
        images.push(this as unknown as FakeImage);
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const withUi = (ui: object): Ar360Config => ({ ...editConfig, ui: { ...editConfig.ui, ...ui } });
const gold = withUi({ photo: 'bottom', photoFrame: 'gold' });
const lastDraw = () => vi.mocked(drawPhotoSample).mock.lastCall;

describe('PhotoSample（editor-photo-sample.md）', () => {
  it('画像として伝わり、置いた物が写らないことを書く（R3・R7）。文字は LP の書体（R2）', () => {
    const mincho = { ...gold, lp: { ...gold.lp, font: 'mincho' as const } };
    render(<PhotoSample config={mincho} background="/ar/p1/a.jpg" />);
    const sample = screen.getByRole('img', { name: '撮った写真の見本' });
    expect(sample).toHaveClass('font-mincho');
    expect(screen.getByText('撮った写真の見本（置いた物は写りません）')).toBeInTheDocument();
  });

  it('QR コードを入れるときは、公開したページで撮ると入ることを添える（photo-qr.md の R8）', () => {
    render(
      <PhotoSample config={withUi({ photo: 'bottom', photoQr: true })} background="/ar/p1/a.jpg" />,
    );
    expect(
      screen.getByText(
        '撮った写真の見本（置いた物は写りません。QR コードは、https:// で公開したページで撮ると入ります）',
      ),
    ).toBeInTheDocument();
  });

  it('正面にした向きで切り抜き、向きが変わったら切り抜き直す（background-front.md の R5）', () => {
    const turned = (turn: number) => ({ ...gold, background: { ...gold.background, turn } });
    const { rerender } = render(<PhotoSample config={turned(90)} background="/ar/p1/a.jpg" />);
    act(() => images[0]?.onload());
    expect(lastDraw()?.[2]).toBe('切り抜き /ar/p1/a.jpg 90 度');
    rerender(<PhotoSample config={turned(-90)} background="/ar/p1/a.jpg" />);
    act(() => images[1]?.onload());
    expect(lastDraw()?.[2]).toBe('切り抜き /ar/p1/a.jpg -90 度');
  });

  it('背景を読み終わるまでは景色なしで描き、読めたら正面を入れて、今日の日付で描き直す（R4・R6）', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 25), toFake: ['Date'] });
    render(<PhotoSample config={gold} background="/ar/p1/a.jpg" />);
    const canvas = screen.getByRole('img');
    const { ui, lp } = gold;
    expect(lastDraw()).toEqual([canvas, { ui, lp }, null, new Date(2026, 11, 25)]);
    expect(images.map((i) => i.src)).toEqual(['/ar/p1/a.jpg']);
    act(() => images[0]?.onload());
    expect(lastDraw()?.[2]).toBe('切り抜き /ar/p1/a.jpg');
    vi.useRealTimers();
  });

  it('枠や文字を変えると、背景を読み直さずに描き直す（R4）', () => {
    const { rerender } = render(<PhotoSample config={gold} background="/ar/p1/a.jpg" />);
    act(() => images[0]?.onload());
    const next = withUi({ photo: 'bottom', photoFrame: 'snow', photoCaption: 'あ' });
    rerender(<PhotoSample config={next} background="/ar/p1/a.jpg" />);
    expect(lastDraw()?.[1].ui).toBe(next.ui);
    expect(lastDraw()?.[2]).toBe('切り抜き /ar/p1/a.jpg');
    expect(images).toHaveLength(1);
  });

  it('背景を変えると、前の景色を消して新しい景色を待つ。遅れて届いた前の景色は使わない（R3）', () => {
    const { rerender } = render(<PhotoSample config={gold} background="/ar/p1/a.jpg" />);
    act(() => images[0]?.onload());
    rerender(<PhotoSample config={gold} background="/ar/p1/b.jpg" />);
    expect(lastDraw()?.[2]).toBeNull();
    act(() => images[0]?.onload());
    expect(lastDraw()?.[2]).toBeNull();
    expect(cropFront).toHaveBeenCalledTimes(1);
    act(() => images[1]?.onload());
    expect(lastDraw()?.[2]).toBe('切り抜き /ar/p1/b.jpg');
  });

  it('背景を読めなければ、ログに残して景色なしのままにする（R6）。閉じた後の失敗は残さない', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = render(<PhotoSample config={gold} background="/ar/p1/a.jpg" />);
    act(() => images[0]?.onerror());
    expect(log).toHaveBeenCalledExactlyOnceWith(new Error('見本の背景を読めません: /ar/p1/a.jpg'));
    expect(lastDraw()?.[2]).toBeNull();
    unmount();
    images[0]?.onerror();
    expect(log).toHaveBeenCalledTimes(1);
  });
});
