import { describe, expect, it } from 'vitest';
import { projectRecord } from '../../../test/projectRecord';
import { exampleConfig } from '../ar360/examples';
import { LEGACY_START_MESSAGES, START_MESSAGE, SYSTEM_PROMPT } from './prompt';
import {
  awaitingStart,
  exampleBubble,
  exampleMessage,
  isStartMessage,
  startMessage,
} from './start';

const config = exampleConfig('starHunt');

describe('例から始めたときの文', () => {
  it('吹き出しに例の名前を出す', () => {
    expect(exampleBubble('夜空の星さがし')).toBe('例「夜空の星さがし」から始めます');
  });

  it('Claude に、例の名前・設定・書き出し済みであることと、まとめた 4 問をしないことを伝える', () => {
    const text = exampleMessage(config);
    expect(text).toContain('ユーザーは用途別の例「夜空の星さがし」を選んで');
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

describe('startMessage', () => {
  it('設定があれば例の文、無ければいままでの開始の文', () => {
    expect(startMessage({ config })).toBe(exampleMessage(config));
    expect(startMessage({ config: null })).toBe(START_MESSAGE);
  });
});

describe('isStartMessage', () => {
  it('こちらが作った開始の文だけを見分ける', () => {
    for (const text of [START_MESSAGE, ...LEGACY_START_MESSAGES, exampleMessage(config)]) {
      expect(isStartMessage(text)).toBe(true);
    }
    expect(isStartMessage('AR のページを作りたいです')).toBe(false);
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
