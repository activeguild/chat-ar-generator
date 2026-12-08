import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ICON_NAMES, Icon, type IconName } from './Icon';

const svgOf = (container: HTMLElement) => {
  const svg = container.querySelector('svg');
  if (svg === null) throw new Error('svg が描かれていない');
  return svg;
};

describe('Icon', () => {
  it('装飾の svg を描く（読み上げない・currentColor・線だけ）', () => {
    const { container } = render(<Icon name="send" />);
    const svg = svgOf(container);
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.getAttribute('fill')).toBe('none');
    expect(svg.getAttribute('stroke')).toBe('currentColor');
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
  });

  it.each(ICON_NAMES)('%s は 1 つ以上の図形を持つ', (name) => {
    const { container } = render(<Icon name={name} />);
    expect(svgOf(container).children.length).toBeGreaterThan(0);
  });

  it('名前ごとに別の図形になる', () => {
    const shapes = ICON_NAMES.map((name) => {
      const { container, unmount } = render(<Icon name={name} />);
      const html = svgOf(container).innerHTML;
      unmount();
      return html;
    });
    expect(new Set(shapes).size).toBe(ICON_NAMES.length);
  });

  it('クラスは icon・大きさ・（spinner なら spin）・追加の順に、空白 1 つで並ぶ', () => {
    const plain = render(<Icon name="plus" />);
    expect(svgOf(plain.container).getAttribute('class')).toBe('icon md');
    const spin = render(<Icon name="spinner" size="sm" className="extra" />);
    expect(svgOf(spin.container).getAttribute('class')).toBe('icon sm spin extra');
  });

  it('大きさは既定が md、size で sm にできる', () => {
    const md = render(<Icon name="plus" />);
    expect(svgOf(md.container).getAttribute('class')).toContain('md');
    const sm = render(<Icon name="plus" size="sm" />);
    expect(svgOf(sm.container).getAttribute('class')).toContain('sm');
    expect(svgOf(sm.container).getAttribute('class')).not.toContain('md');
  });

  it('className を足せる', () => {
    const { container } = render(<Icon name="plus" className="extra" />);
    expect(svgOf(container).getAttribute('class')).toContain('extra');
  });

  it('spinner だけ回る印のクラスが付く', () => {
    const spin = render(<Icon name="spinner" />);
    expect(svgOf(spin.container).getAttribute('class')).toContain('spin');
    const other = render(<Icon name="plus" />);
    expect(svgOf(other.container).getAttribute('class')).not.toContain('spin');
  });

  it('用意していない名前は握りつぶさず例外を投げる', () => {
    expect(() => render(<Icon name={'nothing' as IconName} />)).toThrow('nothing');
  });
});
