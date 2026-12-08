import { describe, expect, it } from 'vitest';
import { FORBIDDEN_MESSAGE, isLocalRequest } from './localOnly';

const headers = (entries: Record<string, string>) => new Headers(entries);

describe('isLocalRequest', () => {
  it.each(['localhost:3000', '127.0.0.1:3000'])('Host が %s なら受け付ける', (host) => {
    expect(isLocalRequest(headers({ host }))).toBe(true);
  });

  it.each([
    'http://localhost:3000',
    'https://localhost:3000',
    'http://127.0.0.1:3000',
    'https://127.0.0.1:3000',
  ])('Origin が %s なら受け付ける', (origin) => {
    expect(isLocalRequest(headers({ host: 'localhost:3000', origin }))).toBe(true);
  });

  it.each([
    ['Host が無い', {}],
    ['別の Host', { host: 'evil.example:3000' }],
    ['別のポート', { host: 'localhost:3001' }],
    ['ポートなし', { host: 'localhost' }],
    ['LAN の IP', { host: '192.168.1.20:3000' }],
    ['前後に余計な文字', { host: 'xlocalhost:3000' }],
    ['別の Origin', { host: 'localhost:3000', origin: 'http://evil.example' }],
    ['Origin が null', { host: 'localhost:3000', origin: 'null' }],
    ['Origin のポートが違う', { host: 'localhost:3000', origin: 'http://localhost:3001' }],
    [
      'Origin の後ろに余計な文字',
      { host: 'localhost:3000', origin: 'http://localhost:3000.evil.example' },
    ],
    ['Origin のスキームが違う', { host: 'localhost:3000', origin: 'ftp://localhost:3000' }],
    ['Origin の前に余計な文字', { host: 'localhost:3000', origin: 'xhttp://localhost:3000' }],
  ])('%s は断る', (_label, entries) => {
    expect(isLocalRequest(headers(entries))).toBe(false);
  });

  it('断るときの文言', () => {
    expect(FORBIDDEN_MESSAGE).toBe('このサイトからは使えません');
  });
});
