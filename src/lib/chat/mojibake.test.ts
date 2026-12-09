import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { repairingShape, repairMojibake, repairStrings } from './mojibake';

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
    // UTF-8 の最後の範囲（先頭のバイトが 0xF4）
    const last = String.fromCodePoint(0x10fffd);
    expect(repairMojibake(garble(last))).toBe(last);
  });

  it('かな・漢字の化けは 2 文字以上続くときだけ戻す（1 文字だけならラテン文字の文として残す）', () => {
    for (const text of ['Café……', 'Né……', 'é…… ok', '(é……)', 'Café…… といった雰囲気', 'ARå±•']) {
      expect(repairMojibake(text)).toBe(text);
    }
    expect(repairMojibake(`AR${garble('展示')}`)).toBe('AR展示');
    // 2 バイト（Â・Ã）と 4 バイト（絵文字）は 1 文字でも戻す
    expect(repairMojibake(`Nice${garble('😀')}`)).toBe('Nice😀');
    expect(repairMojibake(`360${garble('°')}`)).toBe('360°');
  });

  it('2 バイトの化けは Â・Ã で始まるもの（° × é など）だけ戻す', () => {
    for (const text of ['Fuß…', '“CAFÉ”', 'Ü·', '«ÉTÉ»', '3×²']) {
      expect(repairMojibake(text)).toBe(text);
    }
    expect(repairMojibake(garble('°×é'))).toBe('°×é');
  });

  it('戻した文字が BOM（U+FEFF）でも消さない', () => {
    expect(repairMojibake(`${garble('\ufeffツ')}ABC`)).toBe('\ufeffツABC');
  });

  it('化けていない文字列は変えない', () => {
    for (const text of ['', 'ARツアー', 'Science Museum', 'café', 'é…', '©2026', 'Ã']) {
      expect(repairMojibake(text)).toBe(text);
    }
  });

  it('戻せる化けと戻せない並びが混じれば、戻せる部分だけ戻す', () => {
    expect(repairMojibake('ãƒ„ã‚¢ãƒ')).toBe('ツアãƒ');
    expect(repairMojibake(`${garble('ツアー')} voilà—`)).toBe('ツアー voilà—');
  });

  it('戻すのは Windows-1252 として 1 回読んだ形だけ（二重の化け・ISO-8859-1 の形は対象外）', () => {
    expect(repairMojibake(garble(garble('ツアー')))).not.toContain('ツ');
    // ISO-8859-1 として読んだ「ツ」（E3 83 84 → ã と C1 制御文字 2 つ）
    expect(repairMojibake('ã\u0083\u0084')).toBe('ã\u0083\u0084');
  });

  it('途中が欠けた化けは戻さずに残す', () => {
    expect(repairMojibake('ツアãƒ')).toBe('ツアãƒ');
    expect(repairMojibake('ãƒX')).toBe('ãƒX');
  });
});

describe('repairStrings', () => {
  it('入れ子の文字列をすべて戻し、文字列以外はそのまま残す', () => {
    const input = {
      text: garble('タイトルはどれ？'),
      options: [{ label: garble('科学館ARツアー'), value: 'a' }],
      multiple: false,
      count: 3,
      empty: null,
    };
    expect(repairStrings(input)).toEqual({
      text: 'タイトルはどれ？',
      options: [{ label: '科学館ARツアー', value: 'a' }],
      multiple: false,
      count: 3,
      empty: null,
    });
  });

  it('戻せない並び（途中が欠けた化け・化けていないラテン文字の文）はそのまま残す', () => {
    const input = ['ツアãƒ', 'Café…', 'café’s menu', 'voilà—', 'à€x', 'ô¿A'];
    expect(repairStrings(input)).toEqual(input);
  });
});

describe('repairingShape', () => {
  const shape = { title: z.string().max(4), tags: z.array(z.string().max(2)), count: z.number() };

  it('化けを戻してから検証する（化けたままなら文字数の上限を超える文字列も通る）', () => {
    const input = { title: garble('夜の森へ'), tags: [garble('星空')], count: 1 };
    expect(z.object(shape).safeParse(input).success).toBe(false);
    expect(z.object(repairingShape(shape)).parse(input)).toEqual({
      title: '夜の森へ',
      tags: ['星空'],
      count: 1,
    });
  });

  it('戻した後も上限を超えれば、元の検証どおりに弾く', () => {
    const input = { title: garble('夜の森へ行こう'), tags: [], count: 1 };
    expect(z.object(repairingShape(shape)).safeParse(input).success).toBe(false);
  });
});
