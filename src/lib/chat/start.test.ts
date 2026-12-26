import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import { projectRecord } from '../../../test/projectRecord';
import { exampleConfig } from '../ar360/examples';
import { imageExample } from '../imageTracking/examples';
import { MESSAGES } from './agent';
import { editBubble, restoreBubble } from './edit';
import { LEGACY_START_MESSAGES, START_MESSAGE, SYSTEM_PROMPT } from './prompt';
import {
  awaitingStart,
  copyBubble,
  copyMessage,
  copyNotice,
  exampleBubble,
  exampleMessage,
  heardStart,
  IDEA_START,
  ideaBubble,
  isStartMessage,
  makesFromIdea,
  missedStart,
  startTexts,
} from './start';

const config = exampleConfig('starHunt');
const fromExample = [{ kind: 'user' as const, text: exampleBubble(config.title) }];
const fromCopy = [{ kind: 'user' as const, text: copyBubble(config.title) }];

describe('例から始めたときの文', () => {
  it('吹き出しに例の名前を出す', () => {
    expect(exampleBubble('夜空の星さがし')).toBe('例「夜空の星さがし」から始めます');
  });

  it('Claude に、例の名前・設定・書き出し済みであることと、まとめた 4 問をしないことを伝える', () => {
    const text = exampleMessage(config, 1);
    expect(text).toContain('ユーザーは用途別の例「夜空の星さがし」を選んで');
    expect(text).toContain('書き出しは済んでいて（バージョン 1）');
    expect(text).toContain(`いまの設定:\n${JSON.stringify(config)}\n`);
    expect(text).toContain('最初のまとめた 4 問とプリセットの提案はせず');
    for (const label of ['使う場面', '載せる言葉', '変えたい所']) {
      expect(text).toContain(`見出し「${label}」`);
    }
  });

  it('360 度の例の文は、画像トラッキングの例を足した後も変わらない', () => {
    expect(exampleMessage(config, 1)).toBe(
      'ユーザーは用途別の例「夜空の星さがし」を選んで AR を作り始めました。書き出しは済んでいて（バージョン 1）、ユーザーの画面のプレビューに出ています。\n' +
        `いまの設定:\n${JSON.stringify(config)}\n` +
        'これは出発点の見本で、文言・色・置く物はユーザーが決めたものではありません。これをユーザー自身のものに変えていきます。最初のまとめた 4 問とプリセットの提案はせず、次のように進めてください。\n' +
        '1. 例ができていることを 1 文で伝え、ask_user の questions で次の 3 問をまとめて聞く: 見出し「使う場面」（どこで・だれに見せるか）、見出し「載せる言葉」（お店・会社・イベントの名前や伝えたいこと。選択肢は出さず自由記述だけにする）、見出し「変えたい所」（色・雰囲気、置く物、機能、このままでよい、など。複数選択）\n' +
        '2. 答えに合わせて set_ar_config で書き出し直し、ask_user で「これでよいか・どこを変えたいか」を確認する。変えたいと言われていない所は、いまの設定のまま書く。空欄の質問は「お任せ」なので、いまの設定を残す\n' +
        'その後は「360 度の進め方」の 4 から、まだ決まっていない項目だけを確かめてください。例とまったく違うものを作りたいと言われたら、「進め方（共通）」の 1 から始め直してかまいません。',
    );
  });

  it('システムプロンプトにも、例から始めたときは進め方の 1・2 を飛ばすと書いてある', () => {
    expect(SYSTEM_PROMPT).toContain('用途別の例を選んで始めたと伝えられたときは、下の 1・2 をせず');
  });
});

describe('画像トラッキングの例から始めたときの文', () => {
  const { config: poster } = imageExample('festivalPoster');

  it('かざす画像が見本の絵であることと、4 問を聞いて差し替えることを、画像トラッキングのツールで伝える', () => {
    const text = exampleMessage(poster, 1);
    expect(text).toContain('ユーザーは用途別の例「花火の上がるポスター」を選んで');
    expect(text).toContain(`いまの設定:\n${JSON.stringify(poster)}\n`);
    expect(text).toContain('かざす画像（image-1.jpg）は見本の絵');
    expect(text).toContain('次の 4 問をまとめて聞く');
    for (const label of ['使う場面', 'かざす画像', '載せる言葉', '変えたい所']) {
      expect(text).toContain(`見出し「${label}」`);
    }
    expect(text).toContain('purpose: "target"');
    expect(text).toContain('set_image_tracking_config で書き出し直し');
    expect(text).not.toContain('set_ar_config');
    expect(text).not.toContain('360 度の進め方');
    expect(isStartMessage(text)).toBe(true);
  });

  it('自分の画像に替えるときは、見本のための「PC の画面にかざす画像を出す」を引き継がせない', () => {
    const { config } = imageExample('festivalPoster');
    const rule = '自分の画像に替えるときは target.showOnPc に false を書き';
    expect(exampleMessage(config, 1)).toContain(rule);
    // 編集画面でオフにした後は、見本の値が残っていない
    const off = { ...config, target: { file: config.target.file } };
    expect(exampleMessage(off, 2)).not.toContain('showOnPc');
  });

  it('伝わる前に手で直していても、見本の絵であることを伝える', () => {
    const text = exampleMessage({ ...poster, title: '山田カフェ' }, 2);
    expect(text).toContain('編集画面で自分で直しました');
    expect(text).toContain('手で直した所が混ざっている');
    expect(text).toContain('かざす画像（image-1.jpg）は見本の絵');
    expect(text).not.toContain('例「山田カフェ」');
  });

  it('360 度の例には、かざす画像のことを書かない', () => {
    expect(exampleMessage(config, 1)).not.toContain('かざす画像');
    expect(exampleMessage(config, 1)).toContain('次の 3 問をまとめて聞く');
    expect(exampleMessage(config, 1)).not.toContain('set_image_tracking_config');
  });
});

describe('手で直した後に伝える文', () => {
  const edited = { ...config, title: '山田カフェ' };

  it('いまの版を書き、手で直した所を見本扱いしない。直した後のタイトルを例の名前として書かない', () => {
    const text = exampleMessage(edited, 2);
    expect(text).toContain('書き出しは済んでいて（バージョン 2）');
    expect(text).toContain('編集画面で自分で直しました');
    expect(text).toContain('手で直した所が混ざっている');
    expect(text).not.toContain('例「山田カフェ」');
    expect(text).not.toContain('ユーザーが決めたものではありません');
    expect(text).toContain(`いまの設定:\n${JSON.stringify(edited)}\n`);
    expect(isStartMessage(text)).toBe(true);
  });

  it('編集の確定が先に来たら、編集する前の例の設定と版で伝える', () => {
    const edit = {
      kind: 'edit',
      target: 'lp',
      before: config,
      config: edited,
      version: 2,
    } as const;
    const record = { config: edited, publishedVersion: 2, uploads: [], timeline: fromExample };
    expect(missedStart(record, edit, false)).toEqual([exampleMessage(config, 1)]);
    expect(missedStart(record, { kind: 'text', text: 'a' }, false)).toEqual([
      exampleMessage(edited, 2),
    ]);
    expect(missedStart(record, edit, true)).toBeNull();
    const restore = { kind: 'restore', from: 1, before: edited, config, version: 3 } as const;
    const restored = { config, publishedVersion: 3, uploads: [], timeline: fromExample };
    expect(missedStart(restored, restore, false)).toEqual([exampleMessage(edited, 2)]);
  });

  it('例から始めていないとき・開始と再送のときは付けない', () => {
    const none = { config: null, publishedVersion: 0, uploads: [], timeline: [] };
    expect(missedStart(none, { kind: 'text', text: 'a' }, false)).toBeNull();
    const example = { config, publishedVersion: 1, uploads: [], timeline: fromExample };
    expect(missedStart(example, { kind: 'start' }, false)).toBeNull();
    expect(missedStart(example, { kind: 'retry' }, false)).toBeNull();
  });
});

describe('前に作った AR を元に始めたときの文', () => {
  it('吹き出しに元の AR の名前を出す', () => {
    expect(copyBubble('夜の森')).toBe('「夜の森」を元に、新しい AR を作ります');
  });

  it('Claude に、元の名前・設定・書き出し済みであることと、まとめた 4 問をしないことを伝える', () => {
    const text = copyMessage(config, 1);
    expect(text).toContain('前に作った AR「夜空の星さがし」を元に、新しい AR を作り始めました');
    expect(text).toContain('前の AR はそのまま残っています');
    expect(text).toContain('書き出しは済んでいて（バージョン 1）');
    expect(text).toContain(`いまの設定:\n${JSON.stringify(config)}\n`);
    expect(text).toContain('最初のまとめた 4 問とプリセットの提案はせず');
    for (const label of ['使う場面', '変える言葉', '変えたい所']) {
      expect(text).toContain(`見出し「${label}」`);
    }
    expect(text).toContain('1. 新しい AR ができていることを 1 文で伝え');
    expect(text).not.toContain('用途別の例');
    expect(text).not.toContain('編集画面で');
  });

  it('AR の種類に合う書き出しのツールを伝える', () => {
    expect(copyMessage(config, 1)).toContain('set_ar_config で書き出し直し');
    expect(copyMessage(config, 1)).not.toContain('set_image_tracking_config');
    expect(copyMessage(itConfig, 1)).toContain('set_image_tracking_config で書き出し直し');
    expect(copyMessage(itConfig, 1)).not.toContain('set_ar_config');
  });

  describe('見本のかざす画像のまま写したとき', () => {
    const { config: sample } = imageExample('festivalPoster');
    const image = { file: 'image-1.jpg', width: 1200, height: 1600, bytes: 1 };
    const record = { config: sample, publishedVersion: 1, timeline: fromCopy };

    it('見本の絵であることと、差し替えの質問・手順を伝える', () => {
      const [text] = startTexts({ ...record, uploads: [{ ...image, sample: true }] });
      expect(text).toContain('かざす画像（image-1.jpg）は見本の絵');
      expect(text).toContain('次の 4 問をまとめて聞く');
      expect(text).toContain('見出し「かざす画像」');
      expect(text).toContain('purpose: "target"');
      expect(text).toContain('自分の画像に替えるときは target.showOnPc に false を書き');
      // ユーザーが前に決めた文字と置き場所を、画像を替えただけで書き換えさせない
      expect(text).toContain('部品は、新しい絵に合わない置き場所だけを直し、文字は変えない');
    });

    it('伝わる前に手で直していても、見本の絵であることを伝える', () => {
      const uploads = [{ ...image, sample: true as const }];
      const [text] = startTexts({ ...record, publishedVersion: 2, uploads });
      expect(text).toContain('そのあと編集画面で自分で直しました');
      expect(text).toContain('かざす画像（image-1.jpg）は見本の絵');
    });

    it('自分の画像に替えた後の写しでは、見本のことを書かない', () => {
      const uploads = [
        { ...image, sample: true as const },
        { ...image, file: 'image-2.jpg' },
      ];
      const swapped = { ...sample, target: { file: 'image-2.jpg', showOnPc: true } };
      expect(startTexts({ ...record, config: swapped, uploads })).toEqual([
        copyMessage(swapped, 1),
      ]);
      expect(copyMessage(swapped, 1)).not.toContain('見本');
      expect(copyMessage(swapped, 1)).not.toContain('showOnPc に');
      expect(copyMessage(swapped, 1)).toContain('次の 3 問をまとめて聞く');
    });
  });

  it('伝わる前に手で直していたら、直した後のタイトルを元の名前として書かない', () => {
    const text = copyMessage({ ...config, title: '山田カフェ' }, 2);
    expect(text).toContain('そのあと編集画面で自分で直しました');
    expect(text).toContain('書き出しは済んでいて（バージョン 2）');
    expect(text).not.toContain('AR「山田カフェ」');
    expect(text).toContain('1. 新しい AR ができていることを 1 文で伝え');
    expect(text).not.toContain('同じ内容');
  });

  it('開始の依頼より先に別の送信が来たら、写しの文を前に付ける', () => {
    const edited = { ...config, title: '山田カフェ' };
    const record = { config: edited, publishedVersion: 2, uploads: [], timeline: fromCopy };
    const edit = {
      kind: 'edit',
      target: 'lp',
      before: config,
      config: edited,
      version: 2,
    } as const;
    expect(missedStart(record, edit, false)).toEqual([copyMessage(config, 1)]);
    expect(missedStart(record, { kind: 'text', text: 'a' }, false)).toEqual([
      copyMessage(edited, 2),
    ]);
  });

  it('前の作りの AR を元にしたときは、替わった所の知らせを Claude にも伝える', () => {
    const notice = copyNotice('背景が近い景色の「昼の海辺」に替わります。');
    expect(notice).toBe(
      '元の AR は前の作りなので、新しい AR では次のように変わります。背景が近い景色の「昼の海辺」に替わります。',
    );
    const record = {
      config,
      publishedVersion: 1,
      uploads: [],
      timeline: [...fromCopy, { kind: 'notice' as const, text: notice }],
    };
    const [text] = startTexts(record);
    expect(text).toBe(copyMessage(config, 1, notice));
    expect(text).toContain(`${notice}\n`);
    expect(text).toContain('1. 新しい AR ができていることと、元の AR から変わった所を短く伝え');
    expect(text).not.toContain('同じ内容');
    // この文は会話に残り、後から編集の知らせが続くことがある。替わった所を、直した後も正しいこととして伝えさせない
    for (const publishedVersion of [1, 2]) {
      expect(startTexts({ ...record, publishedVersion })[0]).toContain(
        '写した後にユーザーが直した所は、この文より前に直していても後に直しても、直した後の設定が正しいので伝えない',
      );
    }
    // 画像を送った知らせは、替わった所として伝えない
    const uploaded = [...fromCopy, { kind: 'notice' as const, text: '画像を送りました' }];
    expect(startTexts({ ...record, timeline: uploaded })).toEqual([copyMessage(config, 1)]);
    expect(copyMessage(config, 1)).not.toContain('前の作り');
  });

  it('システムプロンプトにも、進め方の 1・2 を飛ばすと書いてある', () => {
    expect(SYSTEM_PROMPT).toContain(
      '前に作った AR を元に始めたと伝えられたときは、下の 1・2 をせず',
    );
  });
});

describe('heardStart', () => {
  const bubble = { kind: 'user', text: exampleBubble('夜空の星さがし') } as const;
  const error = { kind: 'error', text: 'b' } as const;

  it('例から始めて、Claude の返答も質問もまだ無いあいだだけ false', () => {
    expect(heardStart({ publishedVersion: 1, timeline: [bubble] })).toBe(false);
    expect(
      heardStart({
        publishedVersion: 1,

        timeline: [bubble, error, { kind: 'user', text: 'a' }],
      }),
    ).toBe(false);
    expect(
      heardStart({
        publishedVersion: 1,

        timeline: [bubble, { kind: 'assistant', text: 'd' }],
      }),
    ).toBe(true);
    const question = { kind: 'question', question: {} as never, answer: null } as const;
    expect(heardStart({ publishedVersion: 1, timeline: [bubble, question] })).toBe(true);
  });

  it('返答の文が無くても、Claude が書き出していれば true。手の編集で進んだ版は数えない', () => {
    const lp = { kind: 'user', text: editBubble('lp') } as const;
    const scene = { kind: 'user', text: editBubble('scene') } as const;
    expect(heardStart({ publishedVersion: 2, timeline: [bubble, error] })).toBe(true);
    expect(heardStart({ publishedVersion: 3, timeline: [bubble, lp, error, scene] })).toBe(false);
    expect(heardStart({ publishedVersion: 4, timeline: [bubble, lp, error, scene] })).toBe(true);
    const restored = { kind: 'user', text: restoreBubble(1) } as const;
    expect(heardStart({ publishedVersion: 3, timeline: [bubble, lp, restored] })).toBe(false);
  });

  it('前に作った AR を元に始めたときも同じ。元の名前に改行があっても見分ける', () => {
    for (const title of ['夜の森', '夜の\n森']) {
      const copy = { kind: 'user', text: copyBubble(title) } as const;
      expect(heardStart({ publishedVersion: 1, timeline: [copy, error] })).toBe(false);
      expect(heardStart({ publishedVersion: 2, timeline: [copy] })).toBe(true);
      expect(
        heardStart({
          publishedVersion: 1,

          timeline: [copy, { kind: 'assistant', text: 'd' }],
        }),
      ).toBe(true);
    }
  });

  it('例から始めていなければ true', () => {
    expect(heardStart({ publishedVersion: 1, timeline: [] })).toBe(true);
    expect(heardStart({ publishedVersion: 1, timeline: [error] })).toBe(true);
    expect(
      heardStart({
        publishedVersion: 1,

        timeline: [{ kind: 'user', text: '夜の森' }],
      }),
    ).toBe(true);
  });
});

describe('startMessage', () => {
  it('例からは例の文、前の AR からは写しの文、設定が無ければいままでの開始の文', () => {
    const published = { config, publishedVersion: 1, uploads: [] };
    expect(startTexts({ ...published, timeline: fromExample })).toEqual([
      exampleMessage(config, 1),
    ]);
    expect(startTexts({ ...published, timeline: fromCopy })).toEqual([copyMessage(config, 1)]);
    expect(startTexts({ config: null, publishedVersion: 0, uploads: [], timeline: [] })).toEqual([
      START_MESSAGE,
    ]);
  });
});

describe('isStartMessage', () => {
  it('こちらが作った開始の文だけを見分ける', () => {
    for (const text of [
      START_MESSAGE,
      ...LEGACY_START_MESSAGES,
      exampleMessage(config, 1),
      copyMessage(config, 1),
      copyMessage(config, 2),
    ]) {
      expect(isStartMessage(text)).toBe(true);
    }
    expect(isStartMessage('AR のページを作りたいです')).toBe(false);
    expect(isStartMessage('前に作った AR を元にしたい')).toBe(false);
    expect(isStartMessage('用途別の例「夜空の星さがし」がいい')).toBe(false);
  });
});

describe('awaitingStart', () => {
  it('会話も再送する文も無いときだけ true', () => {
    expect(awaitingStart(projectRecord())).toBe(true);
    const history = [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'a' }] }];
    expect(awaitingStart(projectRecord({ history }))).toBe(false);
    expect(awaitingStart(projectRecord({ sessionId: 's1' }))).toBe(false);
    expect(awaitingStart(projectRecord({ retryPrompt: START_MESSAGE }))).toBe(false);
  });
});

describe('作りたいものを書いて始めたときの文', () => {
  const idea = '夏祭りで金魚を集めるゲーム\n子ども向け';
  const timeline = [{ kind: 'user' as const, text: ideaBubble(idea) }];
  const record = { config: null, publishedVersion: 0, uploads: [], timeline };

  it('吹き出しに、書いた文を出す', () => {
    expect(ideaBubble('夏祭り')).toBe('作りたいもの: 夏祭り');
  });

  it('Claude に、進め方の文と、書いた文をそのまま分けて伝える', () => {
    expect(startTexts(record)).toEqual([IDEA_START, idea]);
    expect(IDEA_START).toContain('質問や型の提案をせず');
    expect(IDEA_START).toContain('1 回で書き出す');
    for (const label of ['用途', '雰囲気', 'オブジェクト', '機能']) {
      expect(IDEA_START).toContain(label);
    }
    expect(IDEA_START).toContain('purpose: "target" で 1 回だけ呼んで');
    // 事実は作らず、何があれば足せるかを伝える（R9）
    expect(IDEA_START).toContain('などの事実は作らず');
    expect(IDEA_START).toContain('何があれば足せるか');
    expect(IDEA_START).toContain('読み取れないとき');
  });

  it('システムプロンプトにも、伝えられた文の進め方に従うと書いてある', () => {
    expect(SYSTEM_PROMPT).toContain(
      '作りたいものを書いて始めたと伝えられたときは、下の 1・2 をせず、伝えられた文の進め方に従って、質問せずに 1 回で作りきる',
    );
  });

  it('開始の依頼より先に別の送信が来たら、書いた文を前に付ける', () => {
    expect(missedStart(record, { kind: 'text', text: 'a' }, false)).toEqual([IDEA_START, idea]);
    expect(missedStart(record, { kind: 'text', text: 'a' }, true)).toBeNull();
    expect(missedStart(record, { kind: 'retry' }, false)).toBeNull();
  });

  it('Claude の返答・質問・書き出しがあれば、伝わったとみなす', () => {
    expect(heardStart(record)).toBe(false);
    const error = { kind: 'error', text: 'b' } as const;
    expect(heardStart({ ...record, timeline: [...timeline, error] })).toBe(false);
    const said = { kind: 'assistant', text: 'はい' } as const;
    expect(heardStart({ ...record, timeline: [...timeline, said] })).toBe(true);
    const refused = { kind: 'error', text: MESSAGES.refusal } as const;
    expect(heardStart({ ...record, timeline: [...timeline, refused] })).toBe(true);
    // 作ったときには書き出していないので、版が 1 なら Claude が書き出している
    expect(heardStart({ publishedVersion: 1, timeline })).toBe(true);
  });

  it('進め方の文はこちらが作った文、書いた文はユーザーの文として扱う', () => {
    expect(isStartMessage(IDEA_START)).toBe(true);
    // 前の版で始めた会話に残っている文
    const legacy =
      'ユーザーは作りたいものを自分の言葉で書いて、AR を作り始めました。書いた文は、この次に続きます。\n書いた文から分かることは聞き直さず、次のように進めてください。';
    expect(isStartMessage(legacy)).toBe(true);
    expect(isStartMessage(idea)).toBe(false);
  });

  it('書いた文がまだ伝わっていない開始と文の送信だけ、質問せずに作りきる（R3・R5）', () => {
    const start = { kind: 'start' } as const;
    const typed = { kind: 'text', text: '色は青で' } as const;
    const image = { file: 'image-1.jpg', width: 100, height: 100, bytes: 1 };
    const attached = { kind: 'upload', image, questionId: null } as const;
    const fresh = projectRecord({ timeline });
    expect(makesFromIdea(fresh, start)).toBe(true);
    expect(makesFromIdea(fresh, typed)).toBe(true);
    // 添付した画像は、用途を聞いてから使う
    expect(makesFromIdea(fresh, attached)).toBe(false);
    // 届かずに失敗した添付が残っていれば、続きの文でも用途を聞けるようにする
    const notice = { kind: 'notice', text: '画像（100×100）をアップロードしました' } as const;
    expect(makesFromIdea(projectRecord({ timeline: [...timeline, notice] }), typed)).toBe(false);
    expect(IDEA_START).toContain('用途');
    expect(IDEA_START).toContain('添付した画像の用途は聞いてよい');
    const heard = [...timeline, { kind: 'assistant', text: 'はい' } as const];
    expect(makesFromIdea(projectRecord({ timeline: heard }), typed)).toBe(false);
    expect(makesFromIdea(projectRecord(), start)).toBe(false);
  });

  it('作りきる途中で、まだ書き出していなければ、続きも質問せずに作りきる（R5・R10）', () => {
    const typed = { kind: 'text', text: '画像は無いです' } as const;
    const image = { file: 'image-1.jpg', width: 100, height: 100, bytes: 1 };
    const sent = { kind: 'upload', image, questionId: 'q1' } as const;
    const card = {
      id: 'q1',
      text: 'かざす画像を送ってください',
      options: [],
      multiple: false,
      allowText: false,
      image: true,
    };
    const heard = [...timeline, { kind: 'assistant', text: 'はい' } as const];
    const pendingQuestion = { ...card, purpose: 'target' as const };
    const waiting = projectRecord({ timeline: heard, finishing: true, pendingQuestion });
    expect(makesFromIdea(waiting, sent)).toBe(true);
    expect(makesFromIdea(waiting, typed)).toBe(true);
    // 失敗した・断られた・文だけで終わった後
    expect(makesFromIdea({ ...waiting, pendingQuestion: null }, typed)).toBe(true);
    // 「質問に答えながら作る」で始めた会話の、かざす画像のカード
    expect(makesFromIdea({ ...waiting, finishing: undefined }, sent)).toBe(false);
    // 最初の 4 問に答えた後は、いつもどおり質問する
    expect(makesFromIdea({ ...waiting, pendingQuestion: card }, typed)).toBe(false);
    // 書き出した後の「残りはお任せ」の失敗の続きは、質問してよい（chat-leave-rest.md の R5）
    const made = { ...waiting, config: exampleConfig('aquarium'), pendingQuestion: null };
    expect(makesFromIdea(made, typed)).toBe(false);
  });
});
