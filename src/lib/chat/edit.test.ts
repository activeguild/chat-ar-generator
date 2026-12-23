import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import { exampleConfig } from '../ar360/examples';
import {
  changedKeys,
  EDIT_TARGETS,
  editBubble,
  editMessage,
  isEditBubble,
  isEditMessage,
  replacedNotice,
  restoreBubble,
  restoreMessage,
  startNotice,
  unheardEdit,
  unheardUpgrade,
} from './edit';

describe('changedKeys', () => {
  it('変わった項目を、オブジェクトは 1 段深く、配列や値はその名前で返す（設定の項目の順）', () => {
    const before = {
      title: 'a',
      objects: [{ c: 1 }],
      lp: { align: 'left', blocks: [1], textColor: '#000000' },
      ui: { compass: 'none' },
    };
    const after = {
      title: 'b',
      objects: [{ c: 1 }],
      lp: { align: 'left', blocks: [1, 2], textColor: '#FFFFFF' },
      ui: { compass: 'none' },
    };
    expect(changedKeys(before, after)).toEqual(['title', 'lp.blocks', 'lp.textColor']);
  });

  it('周囲の演出だけを変えたら features.ambient（R25）', () => {
    const before = { features: { findGame: false } };
    const after = { features: { findGame: false, ambient: { type: 'snow' } } };
    expect(changedKeys(before, after)).toEqual(['features.ambient']);
  });

  it('撮影ボタンを 出さない にしただけなら、設定に無いのと同じで変わったものとしない（決定 162）', () => {
    const before = { title: 'a', ui: { compass: 'none' } };
    const none = { title: 'a', ui: { compass: 'none', photo: 'none' } };
    const top = { title: 'a', ui: { compass: 'none', photo: 'top' } };
    expect(changedKeys(before, none)).toEqual([]);
    expect(changedKeys(none, before)).toEqual([]);
    expect(changedKeys(before, top)).toEqual(['ui.photo']);
    expect(changedKeys(top, none)).toEqual(['ui.photo']);
  });

  it('押したときの演出の「出さない」は、設定に無いのと同じとみなす（ar360-tap-burst.md の R7）', () => {
    const before = { title: 'a', features: { findGame: true } };
    const none = { title: 'a', features: { findGame: true, tap: 'none' } };
    const hearts = { title: 'a', features: { findGame: true, tap: 'hearts' } };
    expect(changedKeys(before, none)).toEqual([]);
    expect(changedKeys(before, hearts)).toEqual(['features.tap']);
    expect(changedKeys(hearts, none)).toEqual(['features.tap']);
  });

  it('登場のしかたの「ふくらむ」は、設定に無いのと同じとみなす（ar360-entrance-style.md の R6）', () => {
    const before = { title: 'a', features: { findGame: true } };
    const pop = { title: 'a', features: { findGame: true, entrance: 'pop' } };
    const drop = { title: 'a', features: { findGame: true, entrance: 'drop' } };
    expect(changedKeys(before, pop)).toEqual([]);
    expect(changedKeys(before, drop)).toEqual(['features.entrance']);
  });

  it('写真の文字を空にしただけなら変わったものとせず、書いたら ui.photoCaption', () => {
    const before = { title: 'a', ui: { photo: 'top' } };
    const empty = { title: 'a', ui: { photo: 'top', photoCaption: '' } };
    const text = { title: 'a', ui: { photo: 'top', photoCaption: '#春フェス' } };
    expect(changedKeys(before, empty)).toEqual([]);
    expect(changedKeys(empty, before)).toEqual([]);
    expect(changedKeys(before, text)).toEqual(['ui.photoCaption']);
    expect(changedKeys(text, empty)).toEqual(['ui.photoCaption']);
  });

  it('クリアのメッセージを なし にしただけなら変わったものとせず、書いたら features.completion（決定 172）', () => {
    const before = { title: 'a', features: { findGame: true } };
    const none = { title: 'a', features: { findGame: true, completion: { type: 'none' } } };
    const message = {
      title: 'a',
      features: { findGame: true, completion: { type: 'message', heading: 'x', text: '' } },
    };
    expect(changedKeys(before, none)).toEqual([]);
    expect(changedKeys(none, before)).toEqual([]);
    expect(changedKeys(before, message)).toEqual(['features.completion']);
    expect(changedKeys(message, none)).toEqual(['features.completion']);
  });

  it('周囲の演出を なし に戻しただけなら、変わったものとしない（決定 122）', () => {
    const before = { title: 'a', features: { findGame: false } };
    const after = { title: 'b', features: { findGame: false, ambient: { type: 'none' } } };
    expect(changedKeys(before, after)).toEqual(['title']);
    expect(changedKeys(after, before)).toEqual(['title']);
  });

  it('片方にしか無い項目・型の変わった項目も変わったものとする', () => {
    expect(
      changedKeys(
        { a: 1, background: { type: 'image', file: 'x' } },
        { b: 2, background: 'z', layout: { type: 'manual' } },
      ),
    ).toEqual(['a', 'background', 'b', 'layout']);
    expect(
      changedKeys({ layout: { type: 'ring', distance: 5 } }, { layout: { type: 'manual' } }),
    ).toEqual(['layout.type', 'layout.distance']);
  });

  it('変わっていなければ空。前が無い（null）なら全部', () => {
    expect(changedKeys({ a: { b: 1 } }, { a: { b: 1 } })).toEqual([]);
    expect(changedKeys(null, { a: 1, b: { c: 2 } })).toEqual(['a', 'b']);
  });

  it('配列とオブジェクトは 1 段深くしない（配列同士は丸ごと比べる）', () => {
    expect(changedKeys({ a: [1, { x: 1 }] }, { a: [1, { x: 2 }] })).toEqual(['a']);
    expect(changedKeys({ a: [1] }, { a: { 0: 1 } })).toEqual(['a']);
    // 2 段目より深い変更は 2 段目の名前でまとめる
    expect(
      changedKeys(
        { lp: { background: { type: 'image', dim: 0 } } },
        { lp: { background: { type: 'solid', dim: 1 } } },
      ),
    ).toEqual(['lp.background']);
  });

  it('null とオブジェクトの入れ替わりは 1 段深くせず、その項目の名前で返す', () => {
    expect(changedKeys({ a: null }, { a: { b: 1 } })).toEqual(['a']);
    expect(changedKeys({ a: { b: 1 } }, { a: null })).toEqual(['a']);
  });
});

describe('editBubble', () => {
  it('吹き出しの文', () => {
    expect(editBubble('lp')).toBe('LP を手で編集しました');
    expect(editBubble('scene')).toBe('3D を手で編集しました');
    expect(EDIT_TARGETS).toEqual(['lp', 'scene']);
  });
});

describe('editMessage', () => {
  it('どこを手で編集したか・書き出しの版・変わった項目・いまの設定を Claude に伝える', () => {
    const before = { title: 'a', lp: { align: 'left' } };
    const after = { title: 'a', lp: { align: 'center' } };
    expect(editMessage('lp', before as never, after as never, 3)).toBe(
      'ユーザーが編集画面で LP を手で編集し、確定しました。書き出しは済んでいます（バージョン 3）。変わった項目: lp.align\n' +
        'いまの設定:\n{"title":"a","lp":{"align":"center"}}\n' +
        'これからはこの設定を元に変えてください（set_ar_config では、手で直した項目もこのとおりに書いてください）。編集を受け取ったことを短く伝えてください。',
    );
    expect(editMessage('scene', after as never, after as never, 1)).toContain(
      '編集画面で 3D を手で編集し、確定しました。書き出しは済んでいます（バージョン 1）。変わった項目: なし\n',
    );
  });

  it('画像トラッキングの設定なら、画像トラッキングの書き出しのツールで書くよう伝える', () => {
    const after = { arType: 'imageTracking', title: 'b' };
    expect(editMessage('lp', null, after as never, 2)).toContain(
      '（set_image_tracking_config では、手で直した項目もこのとおりに書いてください）',
    );
  });
});

describe('replacedNotice', () => {
  const scene = {
    ...exampleConfig('starHunt'),
    background: { type: 'scene', scene: 'sakura-day' },
  } as const;
  const NOTICE =
    '前の書き出しの背景は色で描いた絵でしたが、その作り方をやめたので、近い景色の「桜並木」に替わりました。背景の見た目が前と変わったことと、ほかの景色や自分の 360 度画像にもできることを、ユーザーに必ず伝えてください。';

  it('色で描いた背景が近い景色に置き換わっていて、背景を選び直していなければ、伝える文を返す', () => {
    expect(replacedNotice(true, scene, { ...scene, title: '別の題名' })).toBe(NOTICE);
    expect(editMessage('lp', scene, scene, 2, NOTICE).endsWith(NOTICE)).toBe(true);
    expect(restoreMessage(1, scene, scene, 2, NOTICE).endsWith(NOTICE)).toBe(true);
  });

  it('置き換わっていない・背景を選び直した・360 度でないときは空文字', () => {
    expect(replacedNotice(false, scene, scene)).toBe('');
    const beach = { ...scene, background: { type: 'scene', scene: 'beach-day' } } as const;
    expect(replacedNotice(true, scene, beach)).toBe('');
    const image = { ...scene, background: { type: 'image', file: 'image-1.jpg' } } as const;
    expect(replacedNotice(true, scene, image)).toBe('');
    expect(replacedNotice(true, null, scene)).toBe('');
    expect(replacedNotice(true, itConfig, scene)).toBe('');
    expect(replacedNotice(true, scene, itConfig)).toBe('');
  });
});

describe('startNotice', () => {
  const config = exampleConfig('starHunt');
  const NOTICE =
    '前の書き出しは開始するとカメラの映像が出ましたが、いまは 360 度背景から始まります。そのことと、カメラの映像（実際の景色）には、体験中の「カメラ」を押すと替わることを、ユーザーに必ず伝えてください。';

  it('体験の始まりが変わることと、カメラに替える方法を伝える', () => {
    expect(startNotice(true, config, config)).toBe(NOTICE);
    const none = { ...config, ui: { ...config.ui, viewToggle: 'none' } } as const;
    expect(startNotice(true, config, none)).toContain(
      'カメラの映像（実際の景色）には替えられません。実際の景色に重ねたいなら背景の切り替えを出せることを、ユーザーに必ず',
    );
  });

  it('始まりが変わらない・360 度でないときは空文字', () => {
    expect(startNotice(false, config, config)).toBe('');
    expect(startNotice(true, null, config)).toBe('');
    expect(startNotice(true, itConfig, config)).toBe('');
    expect(startNotice(true, config, itConfig)).toBe('');
  });

  it('届かなかった知らせにあれば伝え直す', () => {
    expect(unheardUpgrade(`編集しました。${NOTICE}`, config)).toBe(NOTICE);
  });
});

describe('isEditMessage', () => {
  it('editMessage の文だけを見分ける', () => {
    expect(isEditMessage(editMessage('lp', null, {} as never, 1))).toBe(true);
    expect(isEditMessage(' ユーザーが編集画面で LP を')).toBe(false);
    expect(isEditMessage('ユーザーが編集画面でLP')).toBe(false);
    expect(isEditMessage('LP を直して')).toBe(false);
  });
});

describe('restoreBubble・restoreMessage', () => {
  it('どの版に戻したか・新しい版・変わった項目・いまの設定を Claude に伝える', () => {
    expect(restoreBubble(2)).toBe('バージョン 2 に戻しました');
    const before = { title: 'b' };
    const after = { title: 'a' };
    const text = restoreMessage(2, before as never, after as never, 5);
    expect(text).toBe(
      'ユーザーが「前の内容に戻す」で、バージョン 2 の内容に戻しました。書き出しは済んでいます（バージョン 5）。変わった項目: title\n' +
        'いまの設定:\n{"title":"a"}\n' +
        'これからはこの設定を元に変えてください（set_ar_config では、戻って変わった項目もこのとおりに書いてください）。戻したことを受け取ったと短く伝えてください。',
    );
    expect(isEditMessage(text)).toBe(true);
  });

  it('画像トラッキングの設定に戻したら、画像トラッキングの書き出しのツールで書くよう伝える', () => {
    const after = { arType: 'imageTracking', title: 'b' };
    expect(restoreMessage(1, null, after as never, 2)).toContain(
      '（set_image_tracking_config では',
    );
  });
});

describe('unheardEdit', () => {
  const after = { title: 'a', background: { type: 'image' }, ui: {} } as never;

  it('Claude に届かなかった送信に編集・戻した知らせが入っていれば、いまの設定を伝える文を返す', () => {
    const note = `（前の知らせが届いていないかもしれないので、もう一度伝えます。ユーザーは設定を手で直したか、前の内容に戻しました。書き出しは済んでいます（バージョン 4）。\nいまの設定:\n{"title":"a","background":{"type":"image"},"ui":{}}\nこれからはこの設定を元に変えてください）`;
    const lost = [
      editMessage('lp', null, after, 3),
      `（ユーザーは質問には答えず）\n${restoreMessage(1, null, after, 3)}`,
      `${note}\n\n文字を大きく`,
    ];
    for (const text of lost) expect(unheardEdit(text, after, 4)).toBe(note);
  });

  it('背景が近い景色に替わった知らせが入っていれば、それも伝え直す（いまの背景に当てはまるときだけ）', () => {
    const config = exampleConfig('starHunt');
    const notice = replacedNotice(true, config, config);
    const lost = editMessage('lp', config, config, 2, notice);
    expect(unheardEdit(lost, config, 2)).toContain(notice);
    expect(unheardUpgrade(lost, config)).toBe(notice);
    expect(unheardUpgrade(lost, exampleConfig('aquarium'))).toBe('');
    expect(unheardUpgrade(lost, null)).toBe('');
    expect(unheardUpgrade('文字を大きく', config)).toBe('');
  });

  it('入っていなければ null', () => {
    expect(unheardEdit('文字を大きく', after, 4)).toBeNull();
  });
});

describe('isEditBubble', () => {
  it('手の編集と、前の内容に戻した吹き出しだけを見分ける', () => {
    for (const text of [editBubble('lp'), editBubble('scene'), restoreBubble(12)]) {
      expect(isEditBubble(text)).toBe(true);
    }
    expect(isEditBubble('バージョン 2 に戻しましたか')).toBe(false);
    expect(isEditBubble('夜の森')).toBe(false);
  });
});
