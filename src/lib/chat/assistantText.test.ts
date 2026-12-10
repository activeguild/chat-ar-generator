import { describe, expect, it } from 'vitest';
import type { TimelineItem } from '../projects/types';
import {
  assistantText,
  HIDDEN_REPLY,
  HIDDEN_REPLY_PUBLISHED,
  withHiddenReply,
} from './assistantText';

describe('assistantText', () => {
  it('日本語（かな・漢字）を 1 文字も含まない塊だけを隠し、ほかは改行・英語の単語もそのまま出す（決定 130）', () => {
    expect(
      assistantText([
        { type: 'text', text: 'Next: layout question.' },
        { type: 'tool_use' },
        { type: 'text', text: ' タイトル案です。\n\nWinter Night\n\nいかがですか？ ' },
        { type: 'text', text: 'カタカナ' },
      ]),
    ).toEqual({
      said: true,
      hidden: true,
      shown: 'タイトル案です。\n\nWinter Night\n\nいかがですか？\nカタカナ',
    });
  });

  it('隠した塊が無ければ hidden は false', () => {
    expect(assistantText([{ type: 'text', text: '漢字' }])).toEqual({
      said: true,
      hidden: false,
      shown: '漢字',
    });
  });

  it('日本語の塊が無いときは、答えたことにして何も出さない（ターンを失敗にしない）', () => {
    expect(assistantText([{ type: 'text', text: 'Next: LP design.' }])).toEqual({
      said: true,
      hidden: true,
      shown: '',
    });
  });

  it('文が無いときは、答えていない', () => {
    const none = { said: false, hidden: false, shown: '' };
    expect(assistantText([{ type: 'text', text: '  ' }, { type: 'thinking' }])).toEqual(none);
    expect(assistantText([])).toEqual(none);
    // 文の無い text ブロックも空として扱う
    expect(assistantText([{ type: 'text' }])).toEqual(none);
  });
});

describe('withHiddenReply', () => {
  const user: TimelineItem = { kind: 'user', text: '進めて' };
  const fallback: TimelineItem = { kind: 'assistant', text: HIDDEN_REPLY };

  it('隠した返答があり、この回に吹き出しも質問も無ければ、決まった文を足す', () => {
    expect(withHiddenReply([user], 0, true, false)).toEqual([user, fallback]);
    expect(HIDDEN_REPLY).toBe('（返答を表示できませんでした。もう一度送ってください）');
  });

  it('この回に書き出していれば、送り直しを促さず、プレビューを更新したと伝える', () => {
    expect(withHiddenReply([user], 0, true, true)).toEqual([
      user,
      { kind: 'assistant', text: HIDDEN_REPLY_PUBLISHED },
    ]);
    expect(HIDDEN_REPLY_PUBLISHED).toBe(
      'プレビューを更新しました（返答の文は表示できませんでした）',
    );
  });

  it('この回に吹き出しか質問があれば・隠していなければ、そのまま返す', () => {
    const before: TimelineItem = { kind: 'assistant', text: '前の回' };
    const said: TimelineItem = { kind: 'assistant', text: 'はい' };
    const asked = {
      kind: 'question',
      question: {
        id: 'q',
        text: '？',
        options: [],
        multiple: false,
        allowText: true,
        image: false,
      },
      answer: null,
    } as TimelineItem;
    expect(withHiddenReply([user, said], 0, true, false)).toEqual([user, said]);
    expect(withHiddenReply([user, asked], 0, true, false)).toEqual([user, asked]);
    expect(withHiddenReply([user], 0, false, false)).toEqual([user]);
    // 前の回の吹き出しは数えない
    expect(withHiddenReply([before, user], 1, true, false)).toEqual([before, user, fallback]);
  });
});
