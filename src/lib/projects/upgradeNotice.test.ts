import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { ArConfig } from '../ar/config';
import { exampleConfig } from '../ar360/examples';
import { upgradeNotices, withNotices } from './upgradeNotice';
import type { SavedVersion } from './versions';

const config = exampleConfig('harborFireworks');
const START = '体験の始まりが、カメラの映像から 360 度の背景に変わりました。';
const TO_CAMERA = 'カメラの映像（実際の景色）には、体験中の「カメラ」を押すと替わります。';
const SCENE =
  '色で描く背景をやめたため、背景が近い景色の「港の夜景」に替わりました。ほかの景色や、自分の 360 度画像にも変えられます。';

const saved = (mark: Partial<SavedVersion>): SavedVersion => ({
  version: 1,
  savedAt: '',
  label: '',
  config,
  ...mark,
});
const from = (mark: Partial<SavedVersion>, now: ArConfig | null = config) => ({
  config: now,
  publishedVersion: 1,
  versions: [saved(mark)],
});

describe('upgradeNotices', () => {
  it('いまの作りで書き出してあれば、何も知らせない', () => {
    expect(upgradeNotices(from({ startsOnScene: true }), config)).toEqual([]);
  });

  it('カメラの映像から始まる作りだったら、始まりが変わったことと、カメラに替える方法を知らせる', () => {
    expect(upgradeNotices(from({}), config)).toEqual([START + TO_CAMERA]);
    const none = { ...config, ui: { ...config.ui, viewToggle: 'none' } } as const;
    expect(upgradeNotices(from({}), none)).toEqual([
      `${START}カメラの映像（実際の景色）に重ねたいときは、「背景の切り替え」を出すように頼んでください。`,
    ]);
  });

  it('背景が近い景色に置き換わっていて、選び直していなければ、それも知らせる', () => {
    const painted = from({ sceneReplaced: true });
    expect(upgradeNotices(painted, { ...config, title: 'a' })).toEqual([SCENE, START + TO_CAMERA]);
    const beach = { ...config, background: { type: 'scene', scene: 'beach-day' } } as const;
    expect(upgradeNotices(painted, beach)).toEqual([START + TO_CAMERA]);
  });

  it('前の内容に戻したときは、戻した版の背景が置き換わっていれば知らせる', () => {
    const now = from({ startsOnScene: true });
    expect(upgradeNotices(now, config, saved({ sceneReplaced: true }))).toEqual([SCENE]);
    expect(upgradeNotices(now, config, saved({}))).toEqual([]);
    // 戻した版に置き換えが無ければ、いまの版が置き換わっていても背景は知らせない
    const painted = from({ sceneReplaced: true, startsOnScene: true });
    expect(upgradeNotices(painted, config, saved({}))).toEqual([]);
  });

  it('自分の 360 度画像の背景では、置き換えを知らせない', () => {
    const image = { ...config, background: { type: 'image', file: 'image-1.jpg' } } as const;
    const mark = { sceneReplaced: true, startsOnScene: true } as const;
    expect(upgradeNotices(from(mark, image), image)).toEqual([]);
  });

  it('画像トラッキングから 360 度の古い版に戻したときも、始まりが変わったことを知らせる', () => {
    const tracking = from({}, itConfig);
    expect(upgradeNotices(tracking, config, saved({}))).toEqual([START + TO_CAMERA]);
    expect(upgradeNotices(tracking, config, saved({ startsOnScene: true }))).toEqual([]);
    // Claude が 360 度で新しく作ったものには、比べる前の体験が無い
    expect(upgradeNotices(tracking, config)).toEqual([]);
  });

  it('初めての書き出し・画像トラッキングの書き出しでは知らせない', () => {
    expect(upgradeNotices(from({}, null), config)).toEqual([]);
    expect(upgradeNotices({ ...from({}), versions: [] }, config)).toEqual([]);
    expect(upgradeNotices(from({}), itConfig)).toEqual([]);
  });
});

describe('withNotices', () => {
  const user = (text: string) => ({ kind: 'user', text }) as const;
  const answer = { kind: 'assistant', text: 'はい' } as const;
  const notice = { kind: 'notice', text: 'n' } as const;

  it('最後のユーザーの発言のすぐ後に入れる', () => {
    expect(withNotices([user('a'), answer, user('b'), answer], ['n'])).toEqual([
      user('a'),
      answer,
      user('b'),
      notice,
      answer,
    ]);
    expect(withNotices([answer], ['n'])).toEqual([notice, answer]);
    expect(withNotices([user('a'), answer], [])).toEqual([user('a'), answer]);
  });
});
