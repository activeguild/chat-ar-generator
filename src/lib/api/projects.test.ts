import { describe, expect, it, vi } from 'vitest';
import { IMAGE_MESSAGES } from '../ar360/images';
import { fitImage } from '../images/fitImage';
import { makePanoramaPreview } from '../images/panoramaPreview';
import { readImageColors } from '../images/readImageColors';
import {
  ApiError,
  addImage,
  addMedia,
  confirmEdit,
  createProject,
  DOWNLOAD_TIMEOUT_MS,
  downloadZip,
  fetchDateMarks,
  fetchProject,
  fetchProjects,
  fetchShare,
  NETWORK_ERROR,
  notAnswered,
  REQUEST_TIMEOUT_MS,
  restoreVersion,
  sendMessage,
  TURN_TIMEOUT_MS,
  uploadImage,
} from './projects';

vi.mock('../images/fitImage', () => ({ fitImage: vi.fn(async (file: File) => file) }));
vi.mock('../images/panoramaPreview', () => ({ makePanoramaPreview: vi.fn(async () => null) }));
vi.mock('../images/readImageColors', () => ({ readImageColors: vi.fn(async () => null) }));

function stubFetch(response: Response | Error | DOMException) {
  const fetchMock = vi.fn<typeof fetch>();
  if (response instanceof Response) fetchMock.mockResolvedValue(response);
  else fetchMock.mockRejectedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const project = { id: 'p1', timeline: [] };

describe('projects API', () => {
  it('一覧・作成・取得・共有のパスとメソッド', async () => {
    const fetchMock = stubFetch(Response.json({ projects: [{ id: 'p1' }] }));
    await expect(fetchProjects()).resolves.toEqual([{ id: 'p1' }]);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/projects');

    stubFetch(Response.json({ project }));
    const created = vi.mocked(fetch);
    await expect(createProject()).resolves.toEqual(project);
    expect(created.mock.calls[0]?.[0]).toBe('/api/projects');
    expect(created.mock.calls[0]?.[1]).toMatchObject({ method: 'POST' });
    expect(created.mock.calls[0]?.[1]?.body).toBeUndefined();

    const fromExample = stubFetch(Response.json({ project }));
    await expect(createProject({ example: 'starHunt' })).resolves.toEqual(project);
    expect(fromExample.mock.calls[0]?.[0]).toBe('/api/projects');
    expect(fromExample.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"example":"starHunt"}',
    });

    const fromCopy = stubFetch(Response.json({ project }));
    await expect(createProject({ copyFrom: 'p1' })).resolves.toEqual(project);
    expect(fromCopy.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      body: '{"copyFrom":"p1"}',
    });

    const get = stubFetch(Response.json({ project }));
    await expect(fetchProject('p1')).resolves.toEqual(project);
    expect(get.mock.calls[0]?.[0]).toBe('/api/projects/p1');

    const share = { url: 'u', qr: 'q', secure: true };
    const shareMock = stubFetch(Response.json({ share }));
    await expect(fetchShare('p1')).resolves.toEqual(share);
    expect(shareMock.mock.calls[0]?.[0]).toBe('/api/projects/p1/share');

    const dates = { version: 2, marks: [{ heading: 'ページ', index: 0, notes: ['a'] }] };
    const datesMock = stubFetch(Response.json(dates));
    await expect(fetchDateMarks('p1')).resolves.toEqual(dates);
    expect(datesMock.mock.calls[0]?.[0]).toBe('/api/projects/p1/dates');
  });

  it('メッセージは JSON で送る', async () => {
    const fetchMock = stubFetch(Response.json({ project }));
    await expect(sendMessage('p1', { kind: 'text', text: 'a' })).resolves.toEqual(project);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/projects/p1/messages');
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'content-type': 'application/json' });
    expect(init?.body).toBe('{"kind":"text","text":"a"}');
  });

  it('確定は edit に JSON で送り、Claude の返答まで待つ', async () => {
    const fetchMock = stubFetch(Response.json({ project }));
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const edit = { target: 'lp', baseVersion: 2, config: { title: 'a' } } as never;
    await expect(confirmEdit('p1', edit)).resolves.toEqual(project);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/projects/p1/edit');
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'content-type': 'application/json' });
    expect(init?.body).toBe('{"target":"lp","baseVersion":2,"config":{"title":"a"}}');
    expect(timeout).toHaveBeenCalledWith(TURN_TIMEOUT_MS);
  });

  it('前の内容に戻す依頼は restore に版を送り、Claude の返答まで待つ', async () => {
    const fetchMock = stubFetch(Response.json({ project }));
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await expect(restoreVersion('p1', 2)).resolves.toEqual(project);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/projects/p1/restore');
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', body: '{"version":2}' });
    const undoMock = stubFetch(Response.json({ project }));
    await restoreVersion('p1', 2, 3);
    expect(undoMock.mock.calls[0]?.[1]).toMatchObject({ body: '{"version":2,"baseVersion":3}' });
    expect(timeout).toHaveBeenCalledWith(TURN_TIMEOUT_MS);
  });

  it('画像はフォームの file で送る。画像のカードからなら questionId も付ける', async () => {
    const fetchMock = stubFetch(Response.json({ project }));
    const file = new File(['x'], 'a.png');
    await expect(uploadImage('p1', file, null, 'background')).resolves.toEqual(project);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/projects/p1/assets');
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
    const body = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    expect(body.get('file')).toBeInstanceOf(File);
    expect((body.get('file') as File).name).toBe('a.png');
    expect(body.has('questionId')).toBe(false);

    const card = stubFetch(Response.json({ project }));
    await uploadImage('p1', file, 'toolu_1', 'lp');
    const sent = card.mock.calls[0]?.[1]?.body as FormData;
    expect(sent.get('questionId')).toBe('toolu_1');
  });

  it('編集画面から画像を足す: 使い道を付けて images へ送り、プロジェクトと画像を返す', async () => {
    const image = { file: 'image-1.png', width: 2, height: 1, bytes: 33 };
    const fetchMock = stubFetch(Response.json({ project, image }));
    const file = new File(['x'], 'a.png');
    await expect(addImage('p1', file, 'lp')).resolves.toEqual({ project, image });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/projects/p1/images');
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
    const body = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    expect((body.get('file') as File).name).toBe('a.png');
    expect(body.get('purpose')).toBe('lp');
    const bg = stubFetch(Response.json({ project, image }));
    await addImage('p1', file, 'background');
    const sent = bg.mock.calls[0]?.[1]?.body as FormData;
    expect(sent.get('purpose')).toBe('background');
  });

  it('360 度背景に使う画像だけ、粗い画像を作って一緒に送る（scene-fast-preview.md の R8）', async () => {
    const rough = new Blob(['rough'], { type: 'image/jpeg' });
    const make = vi.mocked(makePanoramaPreview).mockResolvedValue(rough);
    const file = new File(['x'], 'a.png');
    const sent = async (run: () => Promise<unknown>) => {
      const fetchMock = stubFetch(Response.json({ project }));
      await run();
      const body = fetchMock.mock.calls[0]?.[1]?.body as FormData;
      const preview = body.get('preview');
      return preview === null ? null : (preview as File).size;
    };
    expect(await sent(() => uploadImage('p1', file, null, 'background'))).toBe(rough.size);
    expect(await sent(() => addImage('p1', file, 'background'))).toBe(rough.size);
    expect(make.mock.calls).toEqual([[file], [file]]);

    for (const purpose of ['lp', 'target', 'video', 'audio'] as const) {
      expect(await sent(() => uploadImage('p1', file, 'toolu_1', purpose))).toBeNull();
    }
    expect(await sent(() => addImage('p1', file, 'lp'))).toBeNull();
    expect(make).toHaveBeenCalledTimes(2);

    // 作れなかったときは、画像だけを送る
    make.mockResolvedValue(null);
    expect(await sent(() => uploadImage('p1', file, null, 'background'))).toBeNull();
  });

  it('会話で送る画像の主な色を読み取って一緒に送る。360 度背景のカード・動画・声・編集画面では読み取らない（image-colors.md の R1）', async () => {
    const colors = { main: [{ color: '#D7263D', share: 100 }] };
    const read = vi.mocked(readImageColors).mockResolvedValue(colors);
    const small = new File(['small'], 'small.png');
    vi.mocked(fitImage).mockResolvedValue(small);
    const file = new File(['x'], 'a.png');
    const sent = async (run: () => Promise<unknown>) => {
      const fetchMock = stubFetch(Response.json({ project }));
      await run();
      const body = fetchMock.mock.calls[0]?.[1]?.body as FormData;
      return body.get('colors');
    };
    expect(await sent(() => uploadImage('p1', file, null, 'background'))).toBe(
      JSON.stringify(colors),
    );
    expect(await sent(() => uploadImage('p1', file, 'toolu_1', 'lp'))).toBe(JSON.stringify(colors));
    expect(await sent(() => uploadImage('p1', file, 'toolu_1', 'target'))).toBe(
      JSON.stringify(colors),
    );
    // 縮めた後の、実際に送る画像から読む
    expect(read.mock.calls).toEqual([[small], [small], [small]]);
    for (const purpose of ['background', 'video', 'audio'] as const) {
      expect(await sent(() => uploadImage('p1', file, 'toolu_1', purpose))).toBeNull();
    }
    expect(await sent(() => addImage('p1', file, 'lp'))).toBeNull();
    expect(read).toHaveBeenCalledTimes(3);

    read.mockResolvedValue(null);
    expect(await sent(() => uploadImage('p1', file, 'toolu_1', 'lp'))).toBeNull();
  });

  it('画像は使い道の上限に縮めたものを送り、粗い画像もそこから作る（upload-auto-fit.md の R1）', async () => {
    const MB = 1024 * 1024;
    const small = new File(['small'], 'small.jpg', { type: 'image/jpeg' });
    const fit = vi.mocked(fitImage).mockResolvedValue(small);
    const make = vi.mocked(makePanoramaPreview).mockClear();
    const file = new File(['x'], 'big.jpg', { type: 'image/jpeg' });
    const sent = async (run: () => Promise<unknown>) => {
      const fetchMock = stubFetch(Response.json({ project }));
      await run();
      const body = fetchMock.mock.calls[0]?.[1]?.body as FormData;
      return (body.get('file') as File).name;
    };
    expect(await sent(() => uploadImage('p1', file, 'toolu_1', 'lp'))).toBe('small.jpg');
    expect(await sent(() => uploadImage('p1', file, null, 'background'))).toBe('small.jpg');
    expect(await sent(() => addImage('p1', file, 'lp'))).toBe('small.jpg');
    expect(fit.mock.calls).toEqual([
      [file, { bytes: 5 * MB, width: 4096, height: 4096 }, true],
      [file, { bytes: 10 * MB, width: 8192, height: 4096 }, true],
      [file, { bytes: 5 * MB, width: 4096, height: 4096 }, true],
    ]);
    expect(make.mock.calls).toEqual([[small]]);
    expect(await sent(() => uploadImage('p1', file, 'toolu_1', 'video'))).toBe('big.jpg');
    expect(fit).toHaveBeenCalledTimes(3);
  });

  it('360 度背景のカード・編集画面の背景・かざす画像は、軽くしない（light-photos.md の R4）', async () => {
    const small = new File(['small'], 'small.jpg', { type: 'image/jpeg' });
    const fit = vi.mocked(fitImage).mockClear().mockResolvedValue(small);
    const file = new File(['x'], 'big.jpg', { type: 'image/jpeg' });
    const sends = [
      () => uploadImage('p1', file, 'toolu_1', 'background'),
      () => uploadImage('p1', file, 'toolu_1', 'target'),
      () => addImage('p1', file, 'background'),
    ];
    for (const run of sends) {
      stubFetch(Response.json({ project }));
      await run();
    }
    expect(fit.mock.calls.map((call) => call[2])).toEqual([false, false, false]);
    // 透明にした画像は、画素数を変えずに保存する（image-cutout.md の R2）
    stubFetch(Response.json({ project }));
    await addImage('p1', file, 'lp', false);
    expect(fit).toHaveBeenLastCalledWith(file, expect.anything(), false);
  });

  it('縮められずに上限のバイト数を超えたままの画像は、送らずに断る（upload-auto-fit.md の R6）', async () => {
    const fetchMock = stubFetch(Response.json({ project }));
    const stuck = (size: number) => {
      const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
      Object.defineProperty(file, 'size', { value: size });
      vi.mocked(fitImage).mockResolvedValue(file);
      return file;
    };
    const MB = 1024 * 1024;
    await expect(addImage('p1', stuck(5 * MB + 1), 'lp')).rejects.toThrow(IMAGE_MESSAGES.lpImage);
    await expect(uploadImage('p1', stuck(10 * MB + 1), 'toolu_1', 'target')).rejects.toThrow(
      IMAGE_MESSAGES.badImage,
    );
    expect(fetchMock).not.toHaveBeenCalled();
    await addImage('p1', stuck(5 * MB), 'lp');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('編集画面から動画・声を足す（種類つきのフォームで送る）', async () => {
    const media = { file: 'video-1.mp4', kind: 'video', bytes: 1, seconds: 1 };
    const fetchMock = stubFetch(Response.json({ project, media }));
    const file = new File(['x'], 'a.mp4', { type: 'video/mp4' });
    await expect(addMedia('p1', file, 'video')).resolves.toEqual({ project, media });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/projects/p1/media');
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
    const body = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    expect((body.get('file') as File).name).toBe('a.mp4');
    expect(body.get('kind')).toBe('video');
  });

  it('失敗は API の文言とステータスを持つエラーにする', async () => {
    stubFetch(Response.json({ error: '前の返答を待っています' }, { status: 409 }));
    const error = await sendMessage('p1', { kind: 'start' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: '前の返答を待っています', status: 409 });
  });

  it('文言の無い失敗・JSON でない応答は通信失敗の文言にする', async () => {
    stubFetch(new Response('oops', { status: 500 }));
    await expect(fetchProjects()).rejects.toMatchObject({ message: NETWORK_ERROR, status: 500 });
    stubFetch(Response.json({ error: 1 }, { status: 502 }));
    await expect(fetchProjects()).rejects.toMatchObject({ message: NETWORK_ERROR, status: 502 });
    stubFetch(new Response('not json'));
    await expect(fetchProjects()).rejects.toMatchObject({ message: NETWORK_ERROR, status: 200 });
    expect(NETWORK_ERROR).toBe('通信に失敗しました。もう一度お試しください');
  });

  it('応答が届かない失敗（status が null）と、成功なのに本文が読めない失敗だけを「応答が届かない」とする', () => {
    expect(notAnswered(new ApiError(NETWORK_ERROR, null))).toBe(true);
    expect(notAnswered(new ApiError(NETWORK_ERROR, 200))).toBe(true);
    expect(notAnswered(new ApiError(NETWORK_ERROR, 299))).toBe(true);
    expect(notAnswered(new ApiError(NETWORK_ERROR, 199))).toBe(false);
    expect(notAnswered(new ApiError(NETWORK_ERROR, 300))).toBe(false);
    expect(notAnswered(new ApiError('前の返答を待っています', 409))).toBe(false);
    expect(notAnswered(new ApiError(NETWORK_ERROR, 500))).toBe(false);
    expect(notAnswered(new Error(NETWORK_ERROR))).toBe(false);
    expect(notAnswered(undefined)).toBe(false);
  });

  it('通信できないときは通信失敗の文言にしてログに残す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new TypeError('Failed to fetch');
    stubFetch(cause);
    await expect(fetchProject('p1')).rejects.toMatchObject({
      message: NETWORK_ERROR,
      status: null,
    });
    expect(log).toHaveBeenCalledWith(cause);
  });

  it('呼び出し側の中断はそのまま投げる', async () => {
    const controller = new AbortController();
    controller.abort();
    const cause = new DOMException('aborted', 'AbortError');
    stubFetch(cause);
    await expect(fetchProject('p1', controller.signal)).rejects.toBe(cause);
  });

  it('時間で打ち切る。返答を待つ依頼は長めにする', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    stubFetch(Response.json({ projects: [] }));
    await fetchProjects();
    stubFetch(Response.json({ project }));
    await sendMessage('p1', { kind: 'start' });
    stubFetch(Response.json({ project }));
    await uploadImage('p1', new File(['x'], 'a.png'), null, 'background');
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([15_000, 150_000, 150_000]);
    expect(REQUEST_TIMEOUT_MS).toBe(15_000);
    expect(TURN_TIMEOUT_MS).toBe(150_000);
  });

  it('呼び出し側の signal とタイムアウトを合わせて渡す', async () => {
    const fetchMock = stubFetch(Response.json({ projects: [] }));
    const controller = new AbortController();
    await fetchProjects(controller.signal);
    const signal = fetchMock.mock.calls[0]?.[1]?.signal;
    expect(signal?.aborted).toBe(false);
    controller.abort();
    expect(signal?.aborted).toBe(true);
  });
});

describe('downloadZip', () => {
  it('ZIP を Blob で受け取る。時間は長めに打ち切る', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetchMock = stubFetch(
      new Response(new Uint8Array([0x50, 0x4b]), {
        headers: { 'content-type': 'application/zip' },
      }),
    );
    const controller = new AbortController();
    const blob = await downloadZip('p1', controller.signal);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/projects/p1/download');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([0x50, 0x4b]));
    expect(blob.type).toBe('application/zip');
    expect(timeout).toHaveBeenCalledWith(DOWNLOAD_TIMEOUT_MS);
    expect(DOWNLOAD_TIMEOUT_MS).toBe(60_000);
    const signal = fetchMock.mock.calls[0]?.[1]?.signal;
    controller.abort();
    expect(signal?.aborted).toBe(true);
  });

  it('カードを渡すと、URL と画像を POST で送る。渡さなければ GET のまま', async () => {
    const plain = stubFetch(new Response('zip'));
    await downloadZip('p1');
    expect(plain.mock.calls[0]?.[1]?.method).toBeUndefined();
    const fetchMock = stubFetch(new Response('zip'));
    const card = {
      url: 'https://example.com/ar/',
      version: 1,
      withPicture: true,
      image: 'data:image/png;base64,AA',
    };
    await downloadZip('p1', undefined, card);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/projects/p1/download');
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(card),
    });
  });

  it('失敗は API の文言とステータスを持つ ApiError にする', async () => {
    stubFetch(Response.json({ error: '書き出している途中です' }, { status: 409 }));
    await expect(downloadZip('p1')).rejects.toMatchObject({
      message: '書き出している途中です',
      status: 409,
    });
    expect(await downloadZip('p1').catch((e: unknown) => e)).toBeInstanceOf(ApiError);
  });

  it('失敗の本文が JSON でなければ定型の文言にする', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    stubFetch(new Response('oops', { status: 500 }));
    await expect(downloadZip('p1')).rejects.toMatchObject({ message: NETWORK_ERROR, status: 500 });
    expect(log).toHaveBeenCalled();
  });

  it('通信できなければ定型の文言、呼び出し側の中断はそのまま投げる', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new TypeError('Failed to fetch');
    stubFetch(cause);
    await expect(downloadZip('p1')).rejects.toMatchObject({ message: NETWORK_ERROR, status: null });
    expect(log).toHaveBeenCalledWith(cause);

    const controller = new AbortController();
    controller.abort();
    const aborted = new DOMException('aborted', 'AbortError');
    stubFetch(aborted);
    await expect(downloadZip('p1', controller.signal)).rejects.toBe(aborted);
  });

  it('本文を読み切れなければ定型の文言にする', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = new Response('x');
    const cause = new TypeError('network error');
    vi.spyOn(response, 'blob').mockRejectedValue(cause);
    stubFetch(response);
    await expect(downloadZip('p1')).rejects.toMatchObject({ message: NETWORK_ERROR, status: 200 });
    expect(log).toHaveBeenCalledWith(cause);

    const controller = new AbortController();
    const aborted = new DOMException('aborted', 'AbortError');
    const cut = new Response('x');
    vi.spyOn(cut, 'blob').mockImplementation(async () => {
      controller.abort();
      throw aborted;
    });
    stubFetch(cut);
    await expect(downloadZip('p1', controller.signal)).rejects.toBe(aborted);
    expect(log).toHaveBeenCalledTimes(1);
  });
});
