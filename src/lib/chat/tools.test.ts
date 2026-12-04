import { describe, expect, it } from 'vitest';
import { OBJECT_SHAPES } from '../ar360/config';
import { START_MESSAGE, SYSTEM_PROMPT } from './prompt';
import { ASK_USER, parseQuestion, SET_AR_CONFIG, TOOLS } from './tools';

describe('TOOLS', () => {
  it('質問と設定の 2 つのツールを出す', () => {
    expect(TOOLS.map((t) => t.name)).toEqual([ASK_USER, SET_AR_CONFIG]);
    expect(ASK_USER).toBe('ask_user');
    expect(SET_AR_CONFIG).toBe('set_ar_config');
  });

  it('ask_user は質問文・選択肢・複数選択・自由記述をすべて必須にする', () => {
    const ask = TOOLS[0];
    expect(ask?.input_schema.required).toEqual(['text', 'options', 'multiple', 'allowText']);
    expect(ask?.input_schema.additionalProperties).toBe(false);
  });

  it('set_ar_config の形は検証の範囲（形の種類・必須項目）と合っている', () => {
    const schema = TOOLS[1]?.input_schema as {
      required: string[];
      properties: { objects: { items: { properties: { shape: { enum: string[] } } } } };
    };
    expect(schema.required).toEqual([
      'title',
      'description',
      'background',
      'objects',
      'radius',
      'features',
    ]);
    expect(schema.properties.objects.items.properties.shape.enum).toEqual([...OBJECT_SHAPES]);
  });
});

describe('prompt', () => {
  it('アセットの方向性をプレビューで確認してから進めるよう指示する', () => {
    expect(SYSTEM_PROMPT).toContain(
      '方向性を言葉で提案し、set_ar_config で書き出してプレビューを見てもらい',
    );
    expect(SYSTEM_PROMPT).toContain('360 度画像を添付');
    expect(START_MESSAGE).toBe('360 度 AR のページを作りたいです。ヒアリングを始めてください。');
  });
});

describe('parseQuestion', () => {
  const input = {
    text: '時間帯は？',
    options: [{ label: '夜', value: 'night' }],
    multiple: false,
    allowText: true,
  };

  it('ツールの入力を質問にする', () => {
    expect(parseQuestion('toolu_1', input)).toEqual({ id: 'toolu_1', ...input });
  });

  it('選択肢が無くても自由記述があればよい', () => {
    expect(parseQuestion('t', { ...input, options: [] })?.options).toEqual([]);
    expect(parseQuestion('t', { ...input, allowText: false })?.allowText).toBe(false);
  });

  it('答えようのない質問・範囲外の値は null', () => {
    expect(parseQuestion('t', { ...input, options: [], allowText: false })).toBeNull();
    expect(parseQuestion('t', { ...input, text: '' })).toBeNull();
    expect(parseQuestion('t', { ...input, text: 'あ'.repeat(201) })).toBeNull();
    expect(parseQuestion('t', { ...input, text: 'あ'.repeat(200) })).not.toBeNull();
    const nine = Array.from({ length: 9 }, (_, i) => ({ label: `${i}`, value: `${i}` }));
    expect(parseQuestion('t', { ...input, options: nine })).toBeNull();
    expect(parseQuestion('t', { ...input, options: nine.slice(1) })).not.toBeNull();
    expect(parseQuestion('t', { ...input, options: [{ label: '', value: 'a' }] })).toBeNull();
    expect(parseQuestion('t', { ...input, options: [{ label: 'a', value: '' }] })).toBeNull();
    expect(
      parseQuestion('t', { ...input, options: [{ label: 'a'.repeat(41), value: 'a' }] }),
    ).toBeNull();
    expect(
      parseQuestion('t', { ...input, options: [{ label: 'a', value: 'a'.repeat(41) }] }),
    ).toBeNull();
    expect(
      parseQuestion('t', { ...input, options: [{ label: 'a'.repeat(40), value: 'a'.repeat(40) }] }),
    ).not.toBeNull();
    expect(parseQuestion('t', { ...input, multiple: 'no' })).toBeNull();
    expect(parseQuestion('t', null)).toBeNull();
  });
});
