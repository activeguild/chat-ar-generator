import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import type { Lp } from '../ar360/config';
import { lpNotice } from './lpNotice';
import { SYSTEM_PROMPT } from './prompt';

const lp = (change: Partial<Lp>): Lp => ({ ...editConfig.lp, ...change });
const solid = (color: string) => ({ type: 'solid', color }) as const;

const TEXT = 'LP の文字と背景の明るさが近く、屋外のスマホなどで読みにくくなっています。';
const BUTTON =
  'LP のボタンの文字とボタンの明るさが近く、屋外のスマホなどで読みにくくなっています。';
const HOW =
  '直して、もう一度書き出してください。ただし、ユーザーが指定した色（会話で話した・編集画面で選んだ色）は変えずに、読みにくいことと代わりの色を、色コードではなく色の名前でユーザーに伝えてください。';

const paleText = lp({ background: solid('#FFFFFF'), textColor: '#FFE45C' });
const darkButton = { buttonColor: '#1A1A2E', buttonTextColor: '#333333' };

describe('Claude への指示（chat-lp-readable.md の R8）', () => {
  it('LP の文字と下地の明るさを離すことと、指定された色は変えないことを書く', () => {
    expect(SYSTEM_PROMPT).toContain(
      'LP の文字の色は背景と、ボタンの文字の色はボタンと、明るさを大きく離して選ぶ',
    );
    expect(SYSTEM_PROMPT).toContain(
      'その文字の色をユーザーが前に話した・編集画面で選んでいたら、変えずに',
    );
  });
});

describe('lpNotice（chat-lp-readable.md）', () => {
  it('読みやすい色なら空文字', () => {
    expect(lpNotice(null, editConfig.lp)).toBe('');
  });

  it('模様のせいで直す色が無ければ、模様をやめることも案に入れる（lp-pattern.md の R6）', () => {
    const sea = lp({
      background: { type: 'gradient', from: '#0A3F73', to: '#12708F' },
      textColor: '#FFFFFF',
      buttonColor: '#FFD23F',
      buttonTextColor: '#222222',
    });
    expect(lpNotice(null, sea)).toBe('');
    expect(lpNotice(sea, { ...sea, pattern: 'waves' })).toBe(
      `${TEXT}どの文字の色でも読みにくさが残るので、背景の模様をなし（lp.pattern を none）にするか、背景（グラデーションは上と下の両方）をもっと明るい色か暗い色にしてください。ユーザーが選んだ・頼んだ模様は、確かめずにやめないでください。${HOW}`,
    );
  });

  it('前から読みにくい文字のことは、模様やボタンの色だけを変えても返さない（chat-lp-readable.md の R6）', () => {
    const pale = { ...paleText, buttonColor: '#1A1A2E', buttonTextColor: '#FFFFFF' };
    const dots: Lp = { ...pale, pattern: 'dots' };
    expect(lpNotice(pale, dots)).toBe('');
    expect(lpNotice(dots, { ...dots, buttonColor: '#222222' })).toBe('');
    expect(lpNotice(dots, pale)).toBe('');
    expect(lpNotice(dots, { ...dots, background: solid('#FFFFF0') })).toContain(TEXT);
  });

  it('模様を足して初めて読みにくくなったら返す', () => {
    const edge = lp({
      background: solid('#FFFFFF'),
      textColor: '#5E5E5E',
      buttonColor: '#222222',
      buttonTextColor: '#FFFFFF',
    });
    expect(lpNotice(null, edge)).toBe('');
    expect(lpNotice(edge, { ...edge, pattern: 'dots' })).toContain(TEXT);
  });

  it('文字と背景が近ければ、直す色と、直して書き出すことを返す', () => {
    expect(lpNotice(null, paleText)).toBe(
      `${TEXT}文字の色を濃い灰色（#222222）にしてください。${HOW}`,
    );
  });

  it('薄めて出る本文の色で見る（#5E5E5E は 4.53、#5F5F5F は 4.48）', () => {
    const on = (textColor: string) => lp({ background: solid('#FFFFFF'), textColor });
    expect(lpNotice(null, on('#5E5E5E'))).toBe('');
    expect(lpNotice(null, on('#5F5F5F'))).toContain(TEXT);
  });

  it('ボタンの文字とボタンが近いときも返し、両方なら直し方の文は 1 回だけ付ける', () => {
    const button = `${BUTTON}ボタンの文字の色を白（#FFFFFF）にしてください。`;
    expect(lpNotice(null, lp(darkButton))).toBe(`${button}${HOW}`);
    expect(lpNotice(null, { ...paleText, ...darkButton })).toBe(
      `${TEXT}文字の色を濃い灰色（#222222）にしてください。${button}${HOW}`,
    );
  });

  it('どの文字の色でも足りなければ、背景を変えるように返す', () => {
    const background = { type: 'gradient', from: '#000000', to: '#FFFFFF' } as const;
    expect(lpNotice(null, lp({ background, textColor: '#FFFFFF' }))).toBe(
      `${TEXT}どの文字の色でも読みにくさが残るので、背景（グラデーションは上と下の両方）をもっと明るい色か暗い色にしてください。${HOW}`,
    );
  });

  it('前の書き出しと同じ組み合わせなら返さず、どちらかの色が変われば返す', () => {
    expect(lpNotice(paleText, { ...paleText, font: 'mincho' })).toBe('');
    expect(lpNotice(paleText, { ...paleText, background: solid('#FFFFF0') })).toContain(TEXT);
    expect(lpNotice(paleText, { ...paleText, textColor: '#FFE45D' })).toContain(TEXT);
    const onDark = lp(darkButton);
    expect(lpNotice(onDark, lp(darkButton))).toBe('');
    expect(lpNotice(onDark, lp({ ...darkButton, buttonColor: '#1A1A2F' }))).toContain(BUTTON);
    expect(lpNotice(onDark, lp({ ...darkButton, buttonTextColor: '#343434' }))).toContain(BUTTON);
  });

  it('色コードの大文字・小文字だけの違いは、同じ色とみなす', () => {
    const lower = { ...paleText, background: solid('#ffffff'), textColor: '#ffe45c' };
    expect(lpNotice(paleText, lower)).toBe('');
  });

  it('読める色にした後で、元の読みにくい色に戻したら返す', () => {
    expect(lpNotice(editConfig.lp, paleText)).toContain(TEXT);
  });

  it('ボタンの色だけを変えたら、前から読みにくい文字のことは返さない', () => {
    const notice = lpNotice(paleText, { ...paleText, ...darkButton });
    expect(notice).toContain(BUTTON);
    expect(notice).not.toContain(TEXT);
  });

  it.each([{ type: 'blurredPanorama' }, { type: 'image', file: 'image-2.png', dim: 0.4 }] as const)(
    '背景が $type なら、文字と背景のことは返さず、ボタンのことだけ返す',
    (background) => {
      expect(lpNotice(null, lp({ background, textColor: '#777777' }))).toBe('');
      const notice = lpNotice(null, lp({ background, textColor: '#777777', ...darkButton }));
      expect(notice).toContain(BUTTON);
      expect(notice).not.toContain(TEXT);
    },
  );
});
