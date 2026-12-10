import { describe, expect, it } from 'vitest';
import { shownAssistantText } from './assistantText';

describe('shownAssistantText', () => {
  it('日本語（かな・漢字）を含む文だけを前後の空白を除いてつなぐ（英語の段取りのメモは出さない。決定 130）', () => {
    expect(
      shownAssistantText([
        { type: 'text', text: 'Next: layout question.' },
        { type: 'tool_use' },
        { type: 'text', text: ' 次は並べ方です ' },
        { type: 'text', text: 'カタカナ' },
        { type: 'text', text: '漢字' },
      ]),
    ).toBe('次は並べ方です\nカタカナ\n漢字');
  });

  it('出せる文が無ければ空文字', () => {
    expect(shownAssistantText([{ type: 'text', text: 'Next: LP design.' }])).toBe('');
    expect(shownAssistantText([{ type: 'text', text: '  ' }, { type: 'thinking' }])).toBe('');
    expect(shownAssistantText([])).toBe('');
    // 文の無い text ブロックも空として扱う
    expect(shownAssistantText([{ type: 'text' }])).toBe('');
  });
});
