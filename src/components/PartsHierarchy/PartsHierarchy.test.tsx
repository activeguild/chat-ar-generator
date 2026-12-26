import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { iconOf, looks } from '../../../test/iconOf';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { ImageTrackingConfig } from '../../lib/imageTracking/config';
import type { UploadedImage, UploadedMedia } from '../../lib/projects/types';
import { PartsHierarchy, type PartsSelection } from './PartsHierarchy';

const uploads: UploadedImage[] = [{ file: 'image-2.png', width: 400, height: 400, bytes: 100 }];
const media: UploadedMedia[] = [{ file: 'video-1.mp4', kind: 'video', bytes: 100, seconds: 5 }];

function Harness({
  initial = itConfig,
  initialSelection = null,
  onChange = () => {},
  uploadsList = uploads,
  mediaList = media,
}: {
  initial?: ImageTrackingConfig;
  initialSelection?: PartsSelection | null;
  onChange?: (config: ImageTrackingConfig) => void;
  uploadsList?: UploadedImage[];
  mediaList?: UploadedMedia[];
}) {
  const [config, setConfig] = useState(initial);
  const [selection, setSelection] = useState(initialSelection);
  return (
    <>
      <PartsHierarchy
        config={config}
        uploads={uploadsList}
        media={mediaList}
        selection={selection}
        onSelect={setSelection}
        onChange={(next) => {
          setConfig(next);
          onChange(next);
        }}
      />
      <output aria-label="選択">{JSON.stringify(selection)}</output>
    </>
  );
}

const selected = () => JSON.parse(screen.getByLabelText('選択').textContent ?? 'null');

describe('PartsHierarchy', () => {
  it('複製・削除はアイコンだけで、重ねると名前が出る。足すは部品の名前も出す', () => {
    render(<Harness initialSelection={{ kind: 'part', index: 1 }} />);
    expect(screen.getAllByRole('button').slice(2, 4).map(looks)).toEqual([
      ['選んだ部品を複製', '選んだ部品を複製（Ctrl+D / ⌘D）', '', 'copy'],
      ['選んだ部品を削除', '選んだ部品を削除（Delete）', '', 'trash'],
    ]);
    const add = screen.getByRole('button', { name: '動画を足す' });
    expect(add).toHaveTextContent('動画');
    expect(iconOf(add)).toBe('plus');
  });

  it('部品の一覧と、配色・機能・体験中の UI・かざす画像を出し、押すと選ぶ', async () => {
    render(<Harness />);
    const items = screen.getAllByRole('button', { pressed: false });
    expect(items.map((b) => b.textContent)).toEqual([
      '1. 動画',
      '2. 新発売',
      '配色',
      '季節・行事',
      '機能',
      '体験中の UI',
      'かざす画像',
    ]);
    await userEvent.click(screen.getByRole('button', { name: '2. 新発売' }));
    expect(selected()).toEqual({ kind: 'part', index: 1 });
    expect(screen.getByRole('button', { name: '2. 新発売' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: '配色' }));
    expect(selected()).toEqual({ kind: 'section', section: 'colors' });
    await userEvent.click(screen.getByRole('button', { name: '季節・行事' }));
    expect(selected()).toEqual({ kind: 'section', section: 'season' });
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    expect(selected()).toEqual({ kind: 'section', section: 'features' });
    await userEvent.click(screen.getByRole('button', { name: '体験中の UI' }));
    expect(selected()).toEqual({ kind: 'section', section: 'ui' });
    await userEvent.click(screen.getByRole('button', { name: 'かざす画像' }));
    expect(selected()).toEqual({ kind: 'section', section: 'target' });
  });

  it('部品を足すと最後に入って選ばれる。動画が既にあると動画は足せない', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    expect(screen.getByRole('button', { name: '動画を足す' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '3D の形を足す' }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        parts: [...itConfig.parts, expect.objectContaining({ type: 'shape', x: 0, tilt: 90 })],
      }),
    );
    expect(selected()).toEqual({ kind: 'part', index: 2 });
    expect(screen.getByRole('button', { name: '3. 3D の形' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: 'キャラクターを足す' }));
    expect(screen.getByRole('button', { name: '4. キャラクター' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'キャラクターを足す' })).toBeDisabled();
  });

  it('選んだ部品を消すと、次の部品（無ければ前の部品）が選ばれる。最後の 1 個は消せない', async () => {
    render(<Harness initialSelection={{ kind: 'part', index: 1 }} />);
    await userEvent.click(screen.getByRole('button', { name: '選んだ部品を削除' }));
    expect(screen.queryByRole('button', { name: '2. 新発売' })).toBeNull();
    expect(selected()).toEqual({ kind: 'part', index: 0 });
    expect(screen.getByRole('button', { name: '選んだ部品を削除' })).toBeDisabled();
  });

  it('部品を選んでいないときは、複製も削除も出さない。シーンの項目には印を付ける', async () => {
    render(<Harness />);
    expect(screen.queryByRole('button', { name: /^選んだ部品を/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    expect(screen.queryByRole('button', { name: /^選んだ部品を/ })).toBeNull();
    const mark = (name: string) => iconOf(screen.getByRole('button', { name }));
    expect(['配色', '季節・行事', '機能', '体験中の UI', 'かざす画像'].map(mark)).toEqual([
      'palette',
      'calendar-days',
      'sparkles',
      'smartphone',
      'scan-line',
    ]);
  });

  it('部品が 20 個あると、どの部品も足せない', () => {
    const text = {
      type: 'text',
      text: 'a',
      color: '#000000',
      x: 0,
      y: 0,
      z: 0,
      size: 0.5,
      tilt: 0,
      appear: 'fade',
    } as const;
    render(<Harness initial={{ ...itConfig, parts: Array.from({ length: 20 }, () => text) }} />);
    for (const name of ['文字', '3D の形', '解説カード', 'リンクのボタン']) {
      expect(screen.getByRole('button', { name: `${name}を足す` })).toBeDisabled();
    }
  });
  it('ページ送り・ナレーションは、素材がそろっているときだけ足せ、1 つまで（R26）', async () => {
    const { unmount } = render(<Harness />);
    // 画像が 1 枚・音声が無い
    expect(screen.getByRole('button', { name: 'ページ送りを足す' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'ナレーションを足す' })).toBeDisabled();
    unmount();
    render(
      <Harness
        uploadsList={[...uploads, { file: 'image-3.jpg', width: 400, height: 400, bytes: 100 }]}
        mediaList={[...media, { file: 'audio-1.mp3', kind: 'audio', bytes: 100, seconds: 5 }]}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'ページ送りを足す' }));
    expect(screen.getByRole('button', { name: '3. ページ送り' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ページ送りを足す' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'ナレーションを足す' }));
    expect(screen.getByRole('button', { name: '4. ナレーション' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'ナレーションを足す' })).toBeDisabled();
  });

  it('選んだ部品を複製して選ぶ。動画では押せない', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const copy = () => screen.getByRole('button', { name: '選んだ部品を複製' });
    await userEvent.click(screen.getByRole('button', { name: '1. 動画' }));
    expect(copy()).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '2. 新発売' }));
    await userEvent.click(copy());
    expect(onChange).toHaveBeenLastCalledWith({
      ...itConfig,
      parts: [...itConfig.parts, { ...itConfig.parts[1], x: 0.85 }],
    });
    expect(selected()).toEqual({ kind: 'part', index: 2 });
  });
});
