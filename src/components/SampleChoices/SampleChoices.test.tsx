import { A2uiSurface } from '@a2ui/react';
import { MessageProcessor } from '@a2ui/web_core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildQuestionMessages, surfaceIdFor } from '../../lib/chat/a2ui';
import {
  playClearSoundSample,
  playSoundSample,
  playTapSoundSample,
  stopSoundSample,
} from '../../lib/ui/soundSample';
import { SampleChoices, sampleChoicesCatalog } from './SampleChoices';

vi.mock('../../lib/ui/soundSample', () => ({
  playClearSoundSample: vi.fn(),
  playSoundSample: vi.fn(),
  playTapSoundSample: vi.fn(),
  stopSoundSample: vi.fn(),
}));

const options = [
  { label: '昼の海辺', value: 'beach-day', image: '/scenes/beach-day.jpg' },
  { label: '海の中', value: 'underwater-reef', image: '/scenes/underwater-reef.jpg' },
  { label: 'おまかせ', value: 'any' },
];

const pressed = () =>
  screen
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.textContent);

describe('SampleChoices', () => {
  it('景色の選択肢には見本の画像と文を、ほかの選択肢には文だけを出す', () => {
    render(
      <SampleChoices options={options} multiple={false} value={undefined} setValue={vi.fn()} />,
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['昼の海辺', '海の中', 'おまかせ']);
    expect(buttons.map((b) => b.querySelector('img')?.getAttribute('src'))).toEqual([
      '/scenes/beach-day.jpg',
      '/scenes/underwater-reef.jpg',
      undefined,
    ]);
    expect(buttons[0]?.querySelector('img')).toHaveAttribute('alt', '');
    expect(pressed()).toEqual([]);
  });

  it('色の付いた選択肢には、書いた順に等しい幅で並べた色の帯を、文の上に出す（color-choice-samples.md の R1）', () => {
    render(
      <SampleChoices
        options={[
          { label: '紺と金', value: 'navy', colors: ['#14213D', '#FFFFFF', '#FCA311'] },
          { label: '赤だけ', value: 'red', colors: ['#D7263D'] },
          { label: 'おまかせ', value: 'any' },
        ]}
        multiple={false}
        value={[]}
        setValue={vi.fn()}
      />,
    );
    const [navy, red, any] = screen.getAllByRole('button') as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];
    const cells = (button: HTMLElement) =>
      [...(button.querySelector('.colors')?.children ?? [])].map(
        (cell) => (cell as HTMLElement).style.background,
      );
    expect(cells(navy)).toEqual(['rgb(20, 33, 61)', 'rgb(255, 255, 255)', 'rgb(252, 163, 17)']);
    expect(cells(red)).toEqual(['rgb(215, 38, 61)']);
    expect(navy.firstElementChild).toHaveClass('colors');
    expect(any.querySelector('.colors')).toBeNull();
    // 色コードは画面にも読み上げにも出さない
    expect(navy).toHaveAccessibleName('紺と金');
    expect(navy.querySelector('.colors')).toHaveAttribute('aria-hidden', 'true');
  });

  it('LP の見た目の付いた選択肢には、背景・文字・ボタンの小さな見本を文の上に出す（look-choice-samples.md の R1）', () => {
    const look = {
      background: 'linear-gradient(#0B1030, #2A2F6B)',
      textColor: '#FFFFFF',
      buttonColor: '#FFD166',
      buttonTextColor: '#1A1A2E',
      font: 'mincho',
      buttonRadius: 'pill',
    } as const;
    render(
      <SampleChoices
        options={[
          { label: '夜空', value: 'look-nightSky', look },
          { label: 'おまかせ', value: 'any' },
        ]}
        multiple={false}
        value={[]}
        setValue={vi.fn()}
      />,
    );
    const night = screen.getByRole('button', { name: '夜空' });
    const sample = night.firstElementChild as HTMLElement;
    expect(sample).toHaveClass('look', 'font-mincho');
    expect(sample).toHaveAttribute('aria-hidden', 'true');
    expect(sample.style.color).toBe('rgb(255, 255, 255)');
    expect(sample.style.background).toContain('linear-gradient');
    const button = screen.getByText('はじめる');
    expect(button).toHaveClass('lookButton', 'pill');
    expect(button.style.background).toBe('rgb(255, 209, 102)');
    expect(button.style.color).toBe('rgb(26, 26, 46)');
    expect(screen.getByRole('button', { name: 'おまかせ' }).querySelector('.look')).toBeNull();
  });

  it('ボタンの角の形のクラスは、書体のクラスと重ならない（角丸のボタンだけ書体が変わらない）', () => {
    const look = {
      background: '#FFFFFF',
      textColor: '#1A1A1A',
      buttonColor: '#0B5C9E',
      buttonTextColor: '#FFFFFF',
      font: 'rounded',
      buttonRadius: 'rounded',
    } as const;
    render(
      <SampleChoices
        options={[{ label: '海', value: 'look-sea', look }]}
        multiple={false}
        value={[]}
        setValue={vi.fn()}
      />,
    );
    const button = screen.getByText('はじめる');
    const sample = button.parentElement as HTMLElement;
    expect([...sample.classList].filter((name) => button.classList.contains(name))).toEqual([]);
  });

  it('見本を読めなければ画像だけを外し、選べるままにする', async () => {
    const setValue = vi.fn();
    render(<SampleChoices options={options} multiple={false} value={[]} setValue={setValue} />);
    const sea = screen.getByRole('button', { name: '海の中' });
    fireEvent.error(sea.querySelector('img') as HTMLImageElement);
    expect(sea.querySelector('img')).toBeNull();
    expect(screen.getByRole('button', { name: '昼の海辺' }).querySelector('img')).not.toBeNull();
    await userEvent.click(sea);
    expect(setValue).toHaveBeenCalledWith(['underwater-reef']);
  });

  it('1 つだけ選ぶ質問では、押した 1 つに替わり、押し直しても外れない', async () => {
    const setValue = vi.fn();
    render(
      <SampleChoices
        options={options}
        multiple={false}
        value={['beach-day']}
        setValue={setValue}
      />,
    );
    expect(pressed()).toEqual(['昼の海辺']);
    await userEvent.click(screen.getByRole('button', { name: '海の中' }));
    expect(setValue).toHaveBeenLastCalledWith(['underwater-reef']);
    await userEvent.click(screen.getByRole('button', { name: '昼の海辺' }));
    expect(setValue).toHaveBeenLastCalledWith(['beach-day']);
  });

  it('複数選べる質問では、押すたびに選ぶ・外す', async () => {
    const setValue = vi.fn();
    render(<SampleChoices options={options} multiple value={['beach-day']} setValue={setValue} />);
    await userEvent.click(screen.getByRole('button', { name: '海の中' }));
    expect(setValue).toHaveBeenLastCalledWith(['beach-day', 'underwater-reef']);
    await userEvent.click(screen.getByRole('button', { name: '昼の海辺' }));
    expect(setValue).toHaveBeenLastCalledWith([]);
  });

  it('細い列で使うときは、2 列は並ぶ格子にする', () => {
    const list = (narrow?: boolean) => {
      const { container, unmount } = render(
        <SampleChoices
          options={options}
          multiple={false}
          setValue={vi.fn()}
          value={[]}
          narrow={narrow}
        />,
      );
      const classes = container.querySelector('ul')?.className;
      unmount();
      return classes;
    };
    expect(list(true)).toBe('list narrow');
    expect(list()).toBe('list');
  });

  it('揺れ方の付いた選択肢には、その揺れ方で動く印を文の上に出す（motion-choice-samples.md の R1）', async () => {
    const setValue = vi.fn();
    render(
      <SampleChoices
        options={[
          { label: '弾む：元気に', value: 'motion-bounce', motion: 'bounce' },
          { label: '揺れない', value: 'motion-still', motion: 'still' },
          { label: 'おまかせ', value: 'any' },
        ]}
        multiple={false}
        value={[]}
        setValue={setValue}
      />,
    );
    const bounce = screen.getByRole('button', { name: '弾む：元気に' });
    const sample = bounce.firstElementChild as HTMLElement;
    expect(sample).toHaveClass('motion');
    expect(sample).toHaveAttribute('aria-hidden', 'true');
    expect(sample.querySelector('svg')).toHaveAttribute('data-motion', 'bounce');
    expect(
      screen.getByRole('button', { name: '揺れない' }).querySelector('[data-motion="still"]'),
    ).not.toBeNull();
    expect(screen.getByRole('button', { name: 'おまかせ' }).querySelector('svg')).toBeNull();
    // 揺れ方の値は、画面にも読み上げにも出さない
    expect(document.body.textContent).toBe('弾む：元気に揺れないおまかせ');
    await userEvent.click(bounce);
    expect(setValue).toHaveBeenCalledWith(['motion-bounce']);
  });

  it('登場のしかたの付いた選択肢には、その動きで登場する印を文の上に出す（entrance-choice-samples.md の R1）', async () => {
    const setValue = vi.fn();
    render(
      <SampleChoices
        options={[
          { label: '空から降ってくる', value: 'entrance-drop', entrance: 'entrance-drop' },
          { label: 'おまかせ', value: 'any' },
        ]}
        multiple={false}
        value={[]}
        setValue={setValue}
      />,
    );
    const drop = screen.getByRole('button', { name: '空から降ってくる' });
    const sample = drop.firstElementChild as HTMLElement;
    expect(sample).toHaveClass('motion', 'entrance');
    expect(sample).toHaveAttribute('aria-hidden', 'true');
    expect(sample.querySelector('svg')).toHaveAttribute('data-entrance', 'entrance-drop');
    expect(screen.getByRole('button', { name: 'おまかせ' }).querySelector('svg')).toBeNull();
    // 値は、画面にも読み上げにも出さない
    expect(document.body.textContent).toBe('空から降ってくるおまかせ');
    await userEvent.click(drop);
    expect(setValue).toHaveBeenCalledWith(['entrance-drop']);
  });

  it('物を押したときの演出の付いた選択肢には、箱の印と、弾ける（降る）粒の見本を文の上に出す（tap-choice-samples.md の R1）', async () => {
    const setValue = vi.fn();
    render(
      <SampleChoices
        options={[
          { label: '紙吹雪', value: 'tapburst-confetti', tap: 'confetti', tapFalls: false },
          { label: 'ハート', value: 'tapburst-hearts', tap: 'hearts', tapFalls: false },
          { label: 'きらめき', value: 'tapburst-sparkle', tap: 'sparkle', tapFalls: false },
          { label: '桜の花びら', value: 'tapburst-petals', tap: 'petals', tapFalls: false },
          { label: '音符', value: 'tapburst-notes', tap: 'notes', tapFalls: false },
          { label: '星', value: 'tapfall-stars', tap: 'stars', tapFalls: true },
          { label: 'なし', value: 'tapburst-none', tap: 'none', tapFalls: false },
          { label: '演出なし', value: 'tapfall-none', tap: 'none', tapFalls: true },
          { label: 'おまかせ', value: 'any' },
        ]}
        multiple={false}
        value={[]}
        setValue={setValue}
      />,
    );
    for (const [name, way, piece, icon, count] of [
      ['紙吹雪', 'tapBurst', 'confetti', null, 10],
      ['ハート', 'tapBurst', 'hearts', '.lucide-heart', 10],
      ['きらめき', 'tapBurst', 'sparkle', null, 10],
      ['桜の花びら', 'tapBurst', 'petals', null, 10],
      ['音符', 'tapBurst', 'notes', '.lucide-music-2', 10],
      ['星', 'tapFall', 'stars', '.lucide-star', 10],
      ['なし', 'tapBurst', 'none', null, 0],
      ['演出なし', 'tapFall', 'none', null, 0],
    ] as const) {
      const sample = screen.getByRole('button', { name }).firstElementChild as HTMLElement;
      expect(sample).toHaveClass('motion', way);
      expect(sample).toHaveAttribute('aria-hidden', 'true');
      expect(sample.querySelectorAll('.lucide-gift')).toHaveLength(1);
      const pieces = [...sample.querySelectorAll('[data-piece]')];
      expect(pieces).toHaveLength(count);
      expect(pieces.every((p) => p.getAttribute('data-piece') === piece)).toBe(true);
      expect(pieces.every((p) => (icon ? p.querySelector(icon) : !p.firstChild))).toBe(true);
    }
    expect(screen.getByRole('button', { name: 'おまかせ' }).querySelector('svg')).toBeNull();
    expect(document.body.textContent).not.toMatch(/tapburst-|tapfall-/);
    await userEvent.click(screen.getByRole('button', { name: '紙吹雪' }));
    expect(setValue).toHaveBeenCalledWith(['tapburst-confetti']);
  });

  it('見つけたときの光の付いた選択肢には、かざす画像の面を走る光と、中身の印の見本を文の上に出す（found-light-choice-samples.md の R1）', async () => {
    const setValue = vi.fn();
    render(
      <SampleChoices
        options={[
          { label: '縁を走る光', value: 'foundlight-frame', foundLight: 'frame' },
          { label: '横切る光', value: 'foundlight-sweep', foundLight: 'sweep' },
          { label: '広がる輪', value: 'foundlight-ripple', foundLight: 'ripple' },
          { label: '光なし', value: 'foundlight-none', foundLight: 'none' },
          { label: 'おまかせ', value: 'any' },
        ]}
        multiple={false}
        value={[]}
        setValue={setValue}
      />,
    );
    for (const [name, light, edges, rays, rings] of [
      ['縁を走る光', 'frame', 4, 0, 0],
      ['横切る光', 'sweep', 0, 1, 0],
      ['広がる輪', 'ripple', 0, 0, 3],
      ['光なし', 'none', 0, 0, 0],
    ] as const) {
      const sample = screen.getByRole('button', { name }).firstElementChild as HTMLElement;
      expect(sample).toHaveClass('foundLight');
      expect(sample).toHaveAttribute('aria-hidden', 'true');
      expect(sample).toHaveAttribute('data-light', light);
      expect(sample.querySelectorAll('.lucide-gift')).toHaveLength(1);
      expect(sample.querySelectorAll('.lightEdge')).toHaveLength(edges);
      expect(sample.querySelectorAll('.lightRay')).toHaveLength(rays);
      expect(sample.querySelectorAll('.lightRing')).toHaveLength(rings);
    }
    expect(screen.getByRole('button', { name: 'おまかせ' }).querySelector('svg')).toBeNull();
    expect(document.body.textContent).not.toContain('foundlight-');
    await userEvent.click(screen.getByRole('button', { name: '横切る光' }));
    expect(setValue).toHaveBeenCalledWith(['foundlight-sweep']);
  });

  it('LP の見出しの飾り・開始ボタンの動きの付いた選択肢には、その見本を文の上に出す（lp-accent-choice-samples.md の R1）', async () => {
    const setValue = vi.fn();
    render(
      <SampleChoices
        options={[
          { label: '蛍光ペン', value: 'lphead-marker', accent: 'lphead-marker' },
          { label: '輪が広がる', value: 'lpgo-ripple', accent: 'lpgo-ripple' },
          { label: '飾りなし', value: 'lphead-none', accent: 'lphead-none' },
          { label: '動きなし', value: 'lpgo-none', accent: 'lpgo-none' },
          { label: 'おまかせ', value: 'any' },
        ]}
        multiple={false}
        value={[]}
        setValue={setValue}
      />,
    );
    // 見本の中の「タイトル」「はじめる」は、読み上げの名前に入らない
    const marker = screen.getByRole('button', { name: '蛍光ペン' });
    const ripple = screen.getByRole('button', { name: '輪が広がる' });
    for (const [button, accent, text] of [
      [marker, 'lphead-marker', 'タイトル'],
      [ripple, 'lpgo-ripple', 'はじめる'],
      [screen.getByRole('button', { name: '飾りなし' }), 'lphead-none', 'タイトル'],
      [screen.getByRole('button', { name: '動きなし' }), 'lpgo-none', 'はじめる'],
    ] as const) {
      const sample = button.firstElementChild as HTMLElement;
      expect(sample).toHaveClass('accent');
      expect(sample).toHaveAttribute('aria-hidden', 'true');
      expect(sample.querySelector(`[data-accent="${accent}"]`)).toHaveTextContent(text);
    }
    expect(
      screen.getByRole('button', { name: 'おまかせ' }).querySelector('[data-accent]'),
    ).toBeNull();
    // 値は、画面にも読み上げにも出さない
    expect(document.body.textContent).not.toMatch(/lphead-|lpgo-/);
    await userEvent.click(marker);
    expect(setValue).toHaveBeenCalledWith(['lphead-marker']);
  });

  describe('環境音を聞く（sound-choice-samples.md）', () => {
    const sounds = [
      { label: '波', value: 'sound-waves', sound: 'waves' },
      { label: '風鈴', value: 'sound-windchime', sound: 'windchime' },
      { label: 'おまかせ', value: 'any' },
    ];
    const button = (name: string) => screen.getByRole('button', { name });

    beforeEach(() => {
      vi.mocked(playSoundSample).mockReset().mockReturnValue(true);
      vi.mocked(stopSoundSample).mockReset();
    });

    it('音のある選択肢にだけ「聞く」を出し、押しても選んだことにはしない', async () => {
      const setValue = vi.fn();
      render(<SampleChoices options={sounds} multiple={false} value={[]} setValue={setValue} />);
      expect(
        screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent),
      ).toEqual(['波', '「波」を聞く', '風鈴', '「風鈴」を聞く', 'おまかせ']);
      await userEvent.click(button('「風鈴」を聞く'));
      expect(playSoundSample).toHaveBeenCalledExactlyOnceWith('windchime', expect.any(Function));
      expect(setValue).not.toHaveBeenCalled();
      await userEvent.click(button('風鈴'));
      expect(setValue).toHaveBeenCalledWith(['sound-windchime']);
    });

    it('鳴っている間は「止める」になり、押すと止める。止まったら「聞く」に戻る', async () => {
      render(<SampleChoices options={sounds} multiple={false} value={[]} setValue={vi.fn()} />);
      await userEvent.click(button('「波」を聞く'));
      const onStop = vi.mocked(playSoundSample).mock.calls[0]?.[1] as () => void;
      vi.mocked(stopSoundSample).mockImplementation(() => onStop());
      await userEvent.click(button('「波」を止める'));
      expect(stopSoundSample).toHaveBeenCalledTimes(1);
      expect(button('「波」を聞く')).toBeEnabled();
    });

    it('別の音を聞くと、前の音は「聞く」に戻る。次の音を鳴らせなくても同じ', async () => {
      const play = vi.mocked(playSoundSample);
      const stopPrevious = () => play.mock.calls.at(-2)?.[1]();
      render(<SampleChoices options={sounds} multiple={false} value={[]} setValue={vi.fn()} />);
      await userEvent.click(button('「波」を聞く'));
      play.mockImplementation(() => {
        stopPrevious();
        return true;
      });
      await userEvent.click(button('「風鈴」を聞く'));
      expect(button('「波」を聞く')).toBeEnabled();
      expect(button('「風鈴」を止める')).toBeEnabled();
      play.mockImplementation(() => {
        stopPrevious();
        return false;
      });
      await userEvent.click(button('「波」を聞く'));
      expect(button('「風鈴」を聞く')).toBeEnabled();
      expect(button('この端末では「波」を鳴らせません')).toBeDisabled();
    });

    it('鳴っているときだけ、質問が消えたら止める', async () => {
      const list = (
        <SampleChoices options={sounds} multiple={false} value={[]} setValue={vi.fn()} />
      );
      render(list).unmount();
      expect(stopSoundSample).not.toHaveBeenCalled();
      const { unmount } = render(list);
      await userEvent.click(button('「波」を聞く'));
      unmount();
      expect(stopSoundSample).toHaveBeenCalledTimes(1);
    });

    it('鳴らせない端末では、そのことを名前で伝えて押せなくする。選ぶことはできる', async () => {
      vi.mocked(playSoundSample).mockReturnValue(false);
      const setValue = vi.fn();
      render(<SampleChoices options={sounds} multiple={false} value={[]} setValue={setValue} />);
      await userEvent.click(button('「波」を聞く'));
      expect(button('この端末では「波」を鳴らせません')).toBeDisabled();
      await userEvent.click(button('波'));
      expect(setValue).toHaveBeenCalledWith(['sound-waves']);
    });

    it('クリアの音は、クリアの音として聞かせる（find-game-clear-sound.md の R8）', async () => {
      vi.mocked(playClearSoundSample).mockReset().mockReturnValue(true);
      const sounds = [{ label: '和太鼓', value: 'taiko', clearSound: 'taiko' }];
      render(<SampleChoices options={sounds} multiple={false} value={[]} setValue={vi.fn()} />);
      await userEvent.click(button('「和太鼓」を聞く'));
      expect(playClearSoundSample).toHaveBeenCalledExactlyOnceWith('taiko', expect.any(Function));
      expect(button('「和太鼓」を止める')).toBeEnabled();
    });

    it('押したときの音は、環境音と違い 1 回だけの音で聞かせる（ar360-tap-sound.md の R8）', async () => {
      vi.mocked(playTapSoundSample).mockReset().mockReturnValue(true);
      const taps = [{ label: '太鼓', value: 'drum', tapSound: 'drum' }];
      render(<SampleChoices options={taps} multiple={false} value={[]} setValue={vi.fn()} />);
      await userEvent.click(button('「太鼓」を聞く'));
      expect(playTapSoundSample).toHaveBeenCalledExactlyOnceWith('drum', expect.any(Function));
      expect(playSoundSample).not.toHaveBeenCalled();
      expect(button('「太鼓」を止める')).toBeEnabled();
    });
  });

  it('質問のメッセージから作った A2UI のサーフェスの中で、押した選択肢がデータに入る', async () => {
    const question = {
      id: 'toolu_1',
      text: 'どの景色にしますか？',
      options: [
        ...options.map(({ label, value }) => ({ label, value })),
        { label: '紺と金', value: 'navy', colors: ['#14213D', '#FCA311'] },
        { label: '和', value: 'look-japanese' },
        { label: '波の音', value: 'sound-waves' },
        { label: '太鼓', value: 'tapsound-drum' },
        { label: '弾む', value: 'motion-bounce' },
        { label: '起き上がる', value: 'appear-stand' },
        { label: '光が横切る', value: 'lpgo-shine' },
        { label: '紙吹雪', value: 'tapburst-confetti' },
        { label: '星が降る', value: 'tapfall-stars' },
        { label: '広がる輪', value: 'foundlight-ripple' },
      ],
      multiple: false,
      allowText: false,
      image: false,
    };
    const processor = new MessageProcessor([sampleChoicesCatalog]);
    processor.processMessages(buildQuestionMessages(question));
    const surface = processor.getSurface(surfaceIdFor(question)) as NonNullable<
      ReturnType<typeof processor.getSurface>
    >;
    await act(async () => {
      render(<A2uiSurface surface={surface} />);
    });
    await userEvent.click(await screen.findByRole('button', { name: '海の中' }));
    expect(surface.dataModel.get('/choices')).toEqual(['underwater-reef']);
    expect(screen.getByRole('button', { name: '紺と金' }).querySelector('.colors')).not.toBeNull();
    expect(screen.getByRole('button', { name: '和' }).firstElementChild).toHaveClass('font-mincho');
    expect(screen.getByRole('button', { name: '「波の音」を聞く' })).toBeEnabled();
    vi.mocked(playTapSoundSample).mockReset().mockReturnValue(true);
    await userEvent.click(screen.getByRole('button', { name: '「太鼓」を聞く' }));
    expect(playTapSoundSample).toHaveBeenCalledExactlyOnceWith('drum', expect.any(Function));
    expect(
      screen.getByRole('button', { name: '弾む' }).querySelector('[data-motion="bounce"]'),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', { name: '起き上がる' }).querySelector('[data-entrance]'),
    ).toHaveAttribute('data-entrance', 'appear-stand');
    expect(
      screen.getByRole('button', { name: '光が横切る' }).querySelector('[data-accent]'),
    ).toHaveAttribute('data-accent', 'lpgo-shine');
    expect(screen.getByRole('button', { name: '星が降る' }).firstElementChild).toHaveClass(
      'tapFall',
    );
    expect(screen.getByRole('button', { name: '広がる輪' }).firstElementChild).toHaveAttribute(
      'data-light',
      'ripple',
    );
    expect(pressed()).toEqual(['海の中']);
  });

  it('まとめた質問で押した形は、その質問の答えにだけ入る（first-card-shape-samples.md の R1・R3）', async () => {
    const part = (label: string, options: { label: string; value: string }[]) => ({
      label,
      text: `${label}は？`,
      options,
      multiple: true,
      allowText: false,
    });
    const question = {
      id: 'q2',
      text: '教えてください',
      options: [],
      multiple: false,
      allowText: false,
      image: false,
      parts: [
        part('用途', [{ label: 'イベント', value: 'event' }]),
        part('オブジェクト', [
          { label: '星', value: 'shape-star' },
          { label: 'プレゼント箱', value: 'shape-gift' },
        ]),
      ],
    };
    const processor = new MessageProcessor([sampleChoicesCatalog]);
    processor.processMessages(buildQuestionMessages(question));
    const surface = processor.getSurface(surfaceIdFor(question)) as NonNullable<
      ReturnType<typeof processor.getSurface>
    >;
    await act(async () => {
      render(<A2uiSurface surface={surface} />);
    });
    await userEvent.click(await screen.findByRole('button', { name: '星' }));
    await userEvent.click(screen.getByRole('button', { name: 'プレゼント箱' }));
    await userEvent.click(screen.getByRole('button', { name: '星' }));
    expect(surface.dataModel.get('/parts/0/choices')).toEqual([]);
    expect(surface.dataModel.get('/parts/1/choices')).toEqual(['shape-gift']);
    expect(screen.getByRole('button', { name: '星' }).querySelector('img')).toHaveAttribute(
      'src',
      '/shapes/star.jpg',
    );
  });
});
