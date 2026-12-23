import { describe, expect, it } from 'vitest';
import { projectRecord } from '../../../test/projectRecord';
import { exampleConfig } from '../ar360/examples';
import { editBubble, restoreBubble } from './edit';
import { LEGACY_START_MESSAGES, START_MESSAGE, SYSTEM_PROMPT } from './prompt';
import {
  awaitingStart,
  exampleBubble,
  exampleMessage,
  heardStart,
  isStartMessage,
  missedStart,
  startMessage,
} from './start';

const config = exampleConfig('starHunt');

describe('例から始めたときの文', () => {
  it('吹き出しに例の名前を出す', () => {
    expect(exampleBubble('ふしぎな森の星さがし')).toBe('例「ふしぎな森の星さがし」から始めます');
  });

  it('Claude に、例の名前・設定・書き出し済みであることと、まとめた 4 問をしないことを伝える', () => {
    const text = exampleMessage(config, 1);
    expect(text).toContain('ユーザーは用途別の例「ふしぎな森の星さがし」を選んで');
    expect(text).toContain('書き出しは済んでいて（バージョン 1）');
    expect(text).toContain(`いまの設定:\n${JSON.stringify(config)}\n`);
    expect(text).toContain('最初のまとめた 4 問とプリセットの提案はせず');
    for (const label of ['使う場面', '載せる言葉', '変えたい所']) {
      expect(text).toContain(`見出し「${label}」`);
    }
  });

  it('システムプロンプトにも、例から始めたときは進め方の 1・2 を飛ばすと書いてある', () => {
    expect(SYSTEM_PROMPT).toContain('用途別の例を選んで始めたと伝えられたときは、下の 1・2 をせず');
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
    const record = { config: edited, publishedVersion: 2 };
    expect(missedStart(record, edit, false)).toBe(exampleMessage(config, 1));
    expect(missedStart(record, { kind: 'text', text: 'a' }, false)).toBe(exampleMessage(edited, 2));
    expect(missedStart(record, edit, true)).toBeNull();
    const restore = { kind: 'restore', from: 1, before: edited, config, version: 3 } as const;
    expect(missedStart({ config, publishedVersion: 3 }, restore, false)).toBe(
      exampleMessage(edited, 2),
    );
  });

  it('例から始めていないとき・開始と再送のときは付けない', () => {
    const none = { config: null, publishedVersion: 0 };
    expect(missedStart(none, { kind: 'text', text: 'a' }, false)).toBeNull();
    const example = { config, publishedVersion: 1 };
    expect(missedStart(example, { kind: 'start' }, false)).toBeNull();
    expect(missedStart(example, { kind: 'retry' }, false)).toBeNull();
  });
});

describe('heardStart', () => {
  const bubble = { kind: 'user', text: exampleBubble('ふしぎな森の星さがし') } as const;
  const error = { kind: 'error', text: 'b' } as const;

  it('例から始めて、Claude の返答も質問もまだ無いあいだだけ false', () => {
    expect(heardStart({ publishedVersion: 1, timeline: [bubble] })).toBe(false);
    expect(
      heardStart({ publishedVersion: 1, timeline: [bubble, error, { kind: 'user', text: 'a' }] }),
    ).toBe(false);
    expect(
      heardStart({ publishedVersion: 1, timeline: [bubble, { kind: 'assistant', text: 'd' }] }),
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

  it('例から始めていなければ true', () => {
    expect(heardStart({ publishedVersion: 1, timeline: [] })).toBe(true);
    expect(heardStart({ publishedVersion: 1, timeline: [error] })).toBe(true);
    expect(heardStart({ publishedVersion: 1, timeline: [{ kind: 'user', text: '夜の森' }] })).toBe(
      true,
    );
  });
});

describe('startMessage', () => {
  it('設定があれば例の文、無ければいままでの開始の文', () => {
    expect(startMessage({ config, publishedVersion: 1 })).toBe(exampleMessage(config, 1));
    expect(startMessage({ config: null, publishedVersion: 0 })).toBe(START_MESSAGE);
  });
});

describe('isStartMessage', () => {
  it('こちらが作った開始の文だけを見分ける', () => {
    for (const text of [START_MESSAGE, ...LEGACY_START_MESSAGES, exampleMessage(config, 1)]) {
      expect(isStartMessage(text)).toBe(true);
    }
    expect(isStartMessage('AR のページを作りたいです')).toBe(false);
    expect(isStartMessage('用途別の例「ふしぎな森の星さがし」がいい')).toBe(false);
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
