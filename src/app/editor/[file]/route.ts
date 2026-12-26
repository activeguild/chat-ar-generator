import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const dynamic = 'force-dynamic';

/**
 * 編集画面（チャット画面の中）が読むファイル。決まった名前だけを、決まった場所から返す。
 * 編集中のプレビューのランタイムもここから読む（プロジェクトの写しは書き出した時点のもので、編集の機能が無いことがある）
 */
const FILES: Record<string, string[]> = {
  'scene-editor.js': ['runtime', 'scene-editor.js'],
  'ar360.js': ['runtime', 'ar360.js'],
  'ar360.css': ['runtime', 'ar360.css'],
  'ambient.js': ['runtime', 'ambient.js'],
  'shapes.js': ['runtime', 'shapes.js'],
  'spark-points.js': ['runtime', 'spark-points.js'],
  'come-back.js': ['runtime', 'come-back.js'],
  'context-lost.js': ['runtime', 'context-lost.js'],
  'find-hint.js': ['runtime', 'find-hint.js'],
  'firework-shapes.js': ['runtime', 'firework-shapes.js'],
  'found-list.js': ['runtime', 'found-list.js'],
  'start-trouble.js': ['runtime', 'start-trouble.js'],
  'start-wait.js': ['runtime', 'start-wait.js'],
  'aim-guide.js': ['runtime', 'aim-guide.js'],
  'wake-lock.js': ['runtime', 'wake-lock.js'],
  'tap-burst.js': ['runtime', 'tap-burst.js'],
  'press-sound.js': ['runtime', 'press-sound.js'],
  'scene-sound.js': ['runtime', 'scene-sound.js'],
  'found-light.js': ['runtime', 'found-light.js'],
  'part-shadow.js': ['runtime', 'part-shadow.js'],
  'hand-fingers.js': ['runtime', 'hand-fingers.js'],
  'tap-sound.js': ['runtime', 'tap-sound.js'],
  'clear-sound.js': ['runtime', 'clear-sound.js'],
  'photo-frame.js': ['runtime', 'photo-frame.js'],
  'photo-paper.js': ['runtime', 'photo-paper.js'],
  'photo-qr-load.js': ['runtime', 'photo-qr-load.js'],
  'photo-qr.js': ['runtime', 'photo-qr.js'],
  'photo-timer.js': ['runtime', 'photo-timer.js'],
  'pick-up.js': ['runtime', 'pick-up.js'],
  'scenery-tour.js': ['runtime', 'scenery-tour.js'],
  'scratch-surface.js': ['runtime', 'scratch-surface.js'],
  'scratch.js': ['runtime', 'scratch.js'],
  'ambient-sound.js': ['runtime', 'ambient-sound.js'],
  'auto-look.js': ['runtime', 'auto-look.js'],
  'frame-pace.js': ['runtime', 'frame-pace.js'],
  'link-line.js': ['runtime', 'link-line.js'],
  'look-hint.js': ['runtime', 'look-hint.js'],
  'lp-editor.js': ['runtime', 'lp-editor.js'],
  'lp-compare.js': ['runtime', 'lp-compare.js'],
  'lp-countdown.js': ['runtime', 'lp-countdown.js'],
  'lp-scenery.js': ['runtime', 'lp-scenery.js'],
  'lp-scroll-in.js': ['runtime', 'lp-scroll-in.js'],
  'lp-share.js': ['runtime', 'lp-share.js'],
  'share-url.js': ['runtime', 'share-url.js'],
  'lp-start-button.js': ['runtime', 'lp-start-button.js'],
  'open-on-phone.js': ['runtime', 'open-on-phone.js'],
  'part-appear.js': ['runtime', 'part-appear.js'],
  'part-info.js': ['runtime', 'part-info.js'],
  'part-scratch.js': ['runtime', 'part-scratch.js'],
  'image-tracking.js': ['runtime', 'image-tracking.js'],
  'image-tracking-editor.js': ['runtime', 'image-tracking-editor.js'],
  'image-tracking.css': ['runtime', 'image-tracking.css'],
  'three.module.js': ['node_modules', 'three', 'build', 'three.module.js'],
  'three.core.js': ['node_modules', 'three', 'build', 'three.core.js'],
  'OrbitControls.js': ['node_modules', 'three', 'examples', 'jsm', 'controls', 'OrbitControls.js'],
  'TransformControls.js': [
    'node_modules',
    'three',
    'examples',
    'jsm',
    'controls',
    'TransformControls.js',
  ],
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
): Promise<Response> {
  const { file } = await params;
  const path = Object.hasOwn(FILES, file) ? FILES[file] : undefined;
  if (path === undefined) {
    return new Response('Not Found', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  const body = await readFile(join(process.cwd(), ...path));
  return new Response(new Uint8Array(body), {
    headers: {
      'content-type': file.endsWith('.css')
        ? 'text/css; charset=utf-8'
        : 'text/javascript; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}
