import { beforeEach, describe, expect, it } from 'vitest';
import { createAimGuide } from '../../../runtime/aim-guide.js';

const get = (id: string) => document.getElementById(id) as HTMLElement;
let aim: ReturnType<typeof createAimGuide>;

/** 毎フレームの進みを、合計が seconds になるまで渡す */
function pass(seconds: number) {
  for (let i = 0; i < seconds * 4; i += 1) aim.update(0.25);
}

beforeEach(() => {
  document.body.className = '';
  document.body.innerHTML =
    '<div id="guide" hidden><img alt=""><div role="status"><div id="aimTips" hidden></div></div></div>';
  aim = createAimGuide({ guide: get('guide'), tips: get('aimTips') });
});

describe('createAimGuide', () => {
  it('案内が 8 秒続くと、コツを出す（その前は出さない）', () => {
    aim.show();
    expect(get('guide').hidden).toBe(false);
    pass(7.75);
    expect(get('aimTips').hidden).toBe(true);
    expect(get('guide').classList.contains('with-tips')).toBe(false);
    pass(0.25);
    expect(get('aimTips').hidden).toBe(false);
    expect(get('guide').classList.contains('with-tips')).toBe(true);
    pass(20);
    expect(get('aimTips').hidden).toBe(false);
  });

  it('案内を出す前（カメラの許可を待つ間）は数えない', () => {
    pass(10);
    aim.show();
    pass(7.75);
    expect(get('aimTips').hidden).toBe(true);
  });

  it('見つけると案内もコツも消え、見失うと 0 から数え直す', () => {
    aim.show();
    pass(8);
    aim.hide();
    expect(get('guide').hidden).toBe(true);
    aim.show();
    expect(get('guide').hidden).toBe(false);
    expect(get('guide').classList.contains('with-tips')).toBe(false);
    expect(get('aimTips').hidden).toBe(true);
    pass(6);
    aim.hide();
    aim.show();
    pass(7.75);
    expect(get('aimTips').hidden).toBe(true);
    pass(0.25);
    expect(get('aimTips').hidden).toBe(false);
  });

  it('説明を読んでいる・手に取っているなどで案内を隠している間は数えず、見えてから 8 秒で出す', () => {
    aim.show();
    pass(5);
    get('guide').style.visibility = 'hidden';
    pass(10);
    expect(get('aimTips').hidden).toBe(true);
    get('guide').style.visibility = '';
    pass(7.75);
    expect(get('aimTips').hidden).toBe(true);
    pass(0.25);
    expect(get('aimTips').hidden).toBe(false);
  });

  it('始められない理由が出ていれば、後からカメラの映像が届いても案内を出さない', () => {
    document.body.classList.add('it-error');
    aim.show();
    expect(get('guide').hidden).toBe(true);
    pass(10);
    expect(get('aimTips').hidden).toBe(true);
  });
});
