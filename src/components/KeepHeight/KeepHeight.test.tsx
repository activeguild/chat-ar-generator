import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stubResizeObserver } from '../../../test/resizeObserver';
import { KeepHeight } from './KeepHeight';

/** jsdom は大きさを計算しないので、「中身の高さ」と min-height の大きいほうを返す */
let content = 0;
let width = 200;
let resize: ReturnType<typeof stubResizeObserver>;
beforeEach(() => {
  content = 0;
  width = 200;
  resize = stubResizeObserver();
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return Math.max(content, Number.parseFloat(this.style.minHeight) || 0);
  });
});

const box = () => screen.getByTestId('host').firstElementChild as HTMLElement | null;
const view = (item: string, height: number) => {
  content = height;
  return (
    <div data-testid="host">
      <KeepHeight resetKey={item}>{height > 0 ? <p>直してください</p> : null}</KeepHeight>
    </div>
  );
};

describe('KeepHeight', () => {
  it('中身が一度も無ければ、何も置かない', () => {
    render(view('a', 0));
    expect(box()).toBeNull();
  });

  it('中身が消えても低くなっても、いちばん高かったときの高さを残し、高くなれば広げる', () => {
    const { rerender } = render(view('a', 80));
    expect(box()).toHaveClass('box');
    expect(box()).toHaveStyle({ minHeight: '80px' });
    rerender(view('a', 0));
    expect(screen.queryByText('直してください')).toBeNull();
    expect(box()).toHaveStyle({ minHeight: '80px' });
    rerender(view('a', 40));
    expect(box()).toHaveStyle({ minHeight: '80px' });
    rerender(view('a', 120));
    expect(box()).toHaveStyle({ minHeight: '120px' });
  });

  it('resetKey が変わったら、いまの中身の高さから測り直す', () => {
    const { rerender } = render(view('a', 80));
    rerender(view('b', 40));
    expect(box()).toHaveStyle({ minHeight: '40px' });
    rerender(view('c', 0));
    expect(box()).toBeNull();
    rerender(view('a', 0));
    expect(box()).toBeNull();
  });

  it('幅が変わったら（端末の回転など）測り直す。高さだけが変わったときは残す', () => {
    const { rerender } = render(view('a', 80));
    content = 60;
    resize.fire();
    expect(box()).toHaveStyle({ minHeight: '80px' });
    width = 150;
    content = 110;
    resize.fire();
    expect(box()).toHaveStyle({ minHeight: '110px' });
    width = 300;
    content = 50;
    resize.fire();
    expect(box()).toHaveStyle({ minHeight: '50px' });
    rerender(view('a', 0));
    expect(box()).toHaveStyle({ minHeight: '50px' });
    width = 150;
    resize.fire();
    expect(box()).toBeNull();
  });

  it('描き直されずに中身だけが高くなったときも、その高さを残す', () => {
    const { rerender } = render(view('a', 80));
    content = 130;
    resize.fire();
    expect(box()).toHaveStyle({ minHeight: '130px' });
    rerender(view('a', 40));
    expect(box()).toHaveStyle({ minHeight: '130px' });
  });

  it('ResizeObserver の無いブラウザでも、最初に測った高さを残す', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const { rerender } = render(view('a', 80));
    rerender(view('a', 0));
    expect(box()).toHaveStyle({ minHeight: '80px' });
  });
});
