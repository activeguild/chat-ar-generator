import { describe, expect, it } from 'vitest';
import { MOJIBAKE_ERROR, repairInput, repairMojibake } from './mojibake';

/** UTF-8 のバイト列を Windows-1252 として読んだ形（仕様 R23 の文字化け）を作る */
function garble(text: string): string {
  return new TextDecoder('windows-1252').decode(new TextEncoder().encode(text));
}

describe('repairMojibake', () => {
  it('画面に出た選択肢の化けを元の文字に戻す', () => {
    expect(repairMojibake('科学館ARãƒ„ã‚¢ãƒ¼')).toBe('科学館ARツアー');
    expect(repairMojibake('360Â°ã‚µã‚¤ã‚¨ãƒ³ã‚¹ãƒŸãƒ¥ãƒ¼ã‚¸ã‚¢ãƒ ')).toBe(
      '360°サイエンスミュージアム',
    );
  });

  it('ひらがな・カタカナの全範囲（続きのバイト 0x80〜0xBF をすべて含む）を戻す', () => {
    const kana = Array.from({ length: 0x30ff - 0x3041 + 1 }, (_, i) =>
      String.fromCodePoint(0x3041 + i),
    ).join('');
    expect(repairMojibake(garble(kana))).toBe(kana);
  });

  it('2 バイト・4 バイトの文字も戻す', () => {
    expect(repairMojibake(garble('é°ñ'))).toBe('é°ñ');
    expect(repairMojibake(garble('🎆と🌕'))).toBe('🎆と🌕');
  });

  it('化けていない文字列は変えない', () => {
    for (const text of ['', 'ARツアー', 'Science Museum', 'café', 'é…', '©2026', 'Ã']) {
      expect(repairMojibake(text)).toBe(text);
    }
  });

  it('途中が欠けた化けは戻さずに残す', () => {
    expect(repairMojibake('ツアãƒ')).toBe('ツアãƒ');
    expect(repairMojibake('ãƒX')).toBe('ãƒX');
  });
});

describe('repairInput', () => {
  it('入れ子の文字列をすべて戻し、文字列以外はそのまま残す', () => {
    const input = {
      text: garble('タイトルはどれ？'),
      options: [{ label: garble('科学館ARツアー'), value: 'a' }],
      multiple: false,
      count: 3,
      empty: null,
    };
    expect(repairInput(input)).toEqual({
      ok: true,
      value: {
        text: 'タイトルはどれ？',
        options: [{ label: '科学館ARツアー', value: 'a' }],
        multiple: false,
        count: 3,
        empty: null,
      },
    });
  });

  it('戻した後に化けが残る（途中が欠けている）なら失敗にする', () => {
    expect(repairInput({ options: [{ label: 'ツアãƒ' }] })).toEqual({ ok: false });
    expect(repairInput(['Ã©', 'ã‚'])).toEqual({ ok: false });
  });

  it('3・4 バイトの始まりの文字（0xE0〜0xF4）と続きの文字（0x80〜0xBF）の組だけを残った化けとみなす', () => {
    // À は 0xC0・Á は 0xC1（始まりにならない）、õ は 0xF5（同じ）、À の後の A・À は続きにならない
    for (const text of ['Á€', 'õ€', 'À€', 'éA', 'éÀ', 'é', '€é']) {
      expect(repairInput(text)).toEqual({ ok: true, value: text });
    }
    // à は 0xE0 / ô は 0xF4 / ¿ は 0xBF / € は 0x80（どれも組として不完全なまま残る）
    for (const text of ['à€x', 'ô¿A', 'ã€x', 'é€']) {
      expect(repairInput(text)).toEqual({ ok: false });
    }
  });

  it('出し直しを求める文言', () => {
    expect(MOJIBAKE_ERROR).toBe(
      '文字化けした文字が含まれています。正しい文字で出し直してください。',
    );
  });
});
