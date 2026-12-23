import { describe, expect, it, vi } from 'vitest';
import { loadPanorama } from '../../../runtime/ar360.js';

type Texture = { name: string; dispose: () => void };

/** 読み込みの終わり方をテストから決める */
function start(files: { panorama: string; panoramaPreview: string | undefined }) {
  const pending = new Map<string, { done: (tex: Texture) => void; failed: () => void }>();
  const shown: string[] = [];
  const show = (tex: Texture) => shown.push(tex.name);
  const finished = vi.fn();
  const withoutPreview = vi.fn();
  loadPanorama(
    (url: string, done: (tex: Texture) => void, failed: () => void) =>
      pending.set(url, { done, failed }),
    files,
    show,
    finished,
    withoutPreview,
  );
  const arrive = (name: string) => {
    const dispose = vi.fn();
    pending.get(name)?.done({ name, dispose });
    return dispose;
  };
  return { requested: [...pending.keys()], arrive, pending, shown, finished, withoutPreview };
}

const FILES = { panorama: 'full.jpg', panoramaPreview: 'rough.jpg' };

describe('360 度背景の読み込み（scene-fast-preview.md の R2〜R4・R8）', () => {
  it('粗い景色を先に頼み、届いたら出し、元の景色が届いたら替える。終わりは元の景色で知らせる', () => {
    const { requested, arrive, shown, finished, withoutPreview } = start(FILES);
    expect(requested).toEqual(['rough.jpg', 'full.jpg']);
    const dispose = arrive('rough.jpg');
    expect(shown).toEqual(['rough.jpg']);
    expect(dispose).not.toHaveBeenCalled();
    expect(finished).not.toHaveBeenCalled();
    arrive('full.jpg');
    expect(shown).toEqual(['rough.jpg', 'full.jpg']);
    expect(finished.mock.calls).toEqual([[true]]);
    expect(withoutPreview).not.toHaveBeenCalled();
  });

  it('元の景色が先に届いたら、後から届いた粗い景色は出さずに捨てる', () => {
    const { arrive, shown, finished } = start(FILES);
    arrive('full.jpg');
    const dispose = arrive('rough.jpg');
    expect(shown).toEqual(['full.jpg']);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(finished.mock.calls).toEqual([[true]]);
  });

  it('元の景色を読めなくても、粗い景色は先でも後でも出す', () => {
    for (const roughFirst of [true, false]) {
      const { arrive, pending, shown, finished } = start(FILES);
      if (roughFirst) arrive('rough.jpg');
      pending.get('full.jpg')?.failed();
      if (!roughFirst) arrive('rough.jpg');
      expect(shown).toEqual(['rough.jpg']);
      expect(finished.mock.calls).toEqual([[false]]);
    }
  });

  it('粗い景色を読めなければそれを知らせ、終わりは元の景色だけで決まる', () => {
    const { arrive, pending, shown, finished, withoutPreview } = start(FILES);
    expect(withoutPreview).not.toHaveBeenCalled();
    pending.get('rough.jpg')?.failed();
    expect(withoutPreview).toHaveBeenCalledTimes(1);
    expect(finished).not.toHaveBeenCalled();
    arrive('full.jpg');
    expect(shown).toEqual(['full.jpg']);
    expect(finished.mock.calls).toEqual([[true]]);
  });

  it('アップロードした画像では、その画像だけを頼む', () => {
    const { requested, arrive, shown, withoutPreview } = start({
      panorama: 'image-1.jpg',
      panoramaPreview: undefined,
    });
    expect(requested).toEqual(['image-1.jpg']);
    expect(withoutPreview).toHaveBeenCalledTimes(1);
    arrive('image-1.jpg');
    expect(shown).toEqual(['image-1.jpg']);
  });
});
