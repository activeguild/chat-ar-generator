// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { embedCode } from './embedCode';

describe('embedCode', () => {
  it('カメラとセンサーの許可を付けた iframe を 1 つ作る', () => {
    expect(embedCode({ url: 'https://example.com/ar/', title: '宝探し', height: 520 })).toBe(
      '<iframe src="https://example.com/ar/" title="宝探し" width="100%" height="520" style="border:0" loading="lazy" allow="camera; gyroscope; accelerometer; magnetometer; xr-spatial-tracking; autoplay; web-share; clipboard-write; screen-wake-lock"></iframe>',
    );
  });

  it('URL とタイトルの記号で、属性の外に出ない', () => {
    const code = embedCode({
      url: 'https://example.com/?a=1&b=2',
      title: '"><b>A&B',
      height: 400,
    });
    expect(code).toContain(' src="https://example.com/?a=1&amp;b=2" ');
    expect(code).toContain(' title="&quot;&gt;&lt;b&gt;A&amp;B" ');
    expect(code).toContain(' height="400" ');
  });
});
