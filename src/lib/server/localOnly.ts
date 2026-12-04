// チャット画面と API には認証が無い。ブラウザで開いた別のサイトから送られた依頼（Origin が違う）と、
// 別のホスト名で届いた依頼（DNS rebinding）を断り、PC の localhost から開いた画面だけに使わせる
const LOCAL_HOSTS = new Set(['localhost:3000', '127.0.0.1:3000']);
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1):3000$/;

export const FORBIDDEN_MESSAGE = 'このサイトからは使えません';

export function isLocalRequest(headers: Headers): boolean {
  if (!LOCAL_HOSTS.has(headers.get('host') ?? '')) return false;
  const origin = headers.get('origin');
  return origin === null || LOCAL_ORIGIN.test(origin);
}
