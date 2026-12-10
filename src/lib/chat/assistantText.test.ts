import { describe, expect, it } from 'vitest';
import { assistantText } from './assistantText';

describe('assistantText', () => {
  it('日本語（かな・漢字）を含む行だけを画面に出す（英語の段取りのメモは出さない。決定 130）', () => {
    expect(
      assistantText([
        { type: 'text', text: 'Next: layout question.' },
        { type: 'tool_use' },
        { type: 'text', text: ' Next: layout.\n背景を夜空にしました ' },
        { type: 'text', text: 'カタカナ' },
        { type: 'text', text: '漢字' },
      ]),
    ).toEqual({ said: true, shown: '背景を夜空にしました\nカタカナ\n漢字' });
  });

  it('文はあるが日本語の行が無いときは、言ったことにして何も出さない（ターンを失敗にしない）', () => {
    expect(assistantText([{ type: 'text', text: 'Next: LP design.' }])).toEqual({
      said: true,
      shown: '',
    });
  });

  it('文が無いときは、言っていない', () => {
    const none = { said: false, shown: '' };
    expect(assistantText([{ type: 'text', text: '  ' }, { type: 'thinking' }])).toEqual(none);
    expect(assistantText([])).toEqual(none);
    // 文の無い text ブロックも空として扱う
    expect(assistantText([{ type: 'text' }])).toEqual(none);
  });
});
