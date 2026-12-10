import { describe, expect, it } from 'vitest';
import { validLabels } from './questionLabels';

describe('validLabels', () => {
  it('空でなく、改行・コロンを含まず、重ならない見出しだけを受け付ける', () => {
    expect(validLabels(['用途', '雰囲気'])).toBe(true);
    expect(validLabels(['用途', ''])).toBe(false);
    expect(validLabels(['用途', '用途'])).toBe(false);
    for (const bad of ['a\nb', 'a\rb', 'a:b', 'a：b']) {
      expect(validLabels(['用途', bad])).toBe(false);
    }
  });
});
