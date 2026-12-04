import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import RootLayout, { metadata } from './layout';

describe('RootLayout', () => {
  it('日本語の html の body に子を入れる', () => {
    const html = renderToStaticMarkup(
      <RootLayout>
        <p>本文</p>
      </RootLayout>,
    );

    expect(html).toBe('<html lang="ja"><head></head><body><p>本文</p></body></html>');
  });

  it('タイトルは chat-ar-generator', () => {
    expect(metadata).toEqual({ title: 'chat-ar-generator' });
  });
});
