import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { placeObjects } from './layout';
import { renderSceneEditorPage, sceneEditorState } from './sceneEditorPage';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('sceneEditorState', () => {
  it('オブジェクト・置く位置・選択・操作の種類・周囲の演出', () => {
    expect(sceneEditorState(editConfig, 2, 'rotate')).toEqual({
      objects: editConfig.objects,
      placements: placeObjects(editConfig.objects, editConfig.layout),
      selected: 2,
      mode: 'rotate',
      ambientSelected: false,
      ambient: { type: 'none' },
    });
    expect(sceneEditorState(editConfig, null, 'translate', true).ambientSelected).toBe(true);
  });

  it('周囲の演出は設定のものを渡す（R25）', () => {
    const ambient = { type: 'petals' as const, colors: ['#FFB7C5'], amount: 'many' as const };
    const config = { ...editConfig, features: { ...editConfig.features, ambient } };
    expect(sceneEditorState(config, null, 'translate').ambient).toEqual(ambient);
  });
});

describe('renderSceneEditorPage', () => {
  it('three.js を /editor/ から読む import map と、状態・スクリプトを入れる', () => {
    const state = sceneEditorState(editConfig, null, 'translate');
    const html = renderSceneEditorPage(state);
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    const doc = parse(html);
    expect(JSON.parse(doc.querySelector('script[type="importmap"]')?.textContent ?? '')).toEqual({
      imports: { three: '/editor/three.module.js', 'three/addons/': '/editor/' },
    });
    expect(JSON.parse(doc.getElementById('editor-state')?.textContent ?? '')).toEqual(state);
    const module = doc.querySelector('script[type="module"]');
    expect(module?.getAttribute('src')).toBe('/editor/scene-editor.js');
    expect(doc.querySelector('html')?.getAttribute('lang')).toBe('ja');
    expect(doc.title).toBe('3D の編集');
  });

  it('ラベルのタグは JSON の外に出ない', () => {
    const evil = {
      ...editConfig,
      objects: [{ shape: 'box' as const, color: '#FFFFFF', label: '</script><b>x' }],
    };
    const html = renderSceneEditorPage(sceneEditorState(evil, null, 'translate'));
    expect(html).not.toContain('</script><b>');
    const doc = parse(html);
    expect(doc.querySelector('b')).toBeNull();
    expect(JSON.parse(doc.getElementById('editor-state')?.textContent ?? '').objects[0].label).toBe(
      '</script><b>x',
    );
  });
});
