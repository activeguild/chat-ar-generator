import { networkInterfaces } from 'node:os';
import QRCode from 'qrcode';
import type { ShareResponse } from '../projects/requests';

/** スマホから届く LAN の IPv4 アドレス。無ければ null */
export function lanAddress(): string | null {
  for (const list of Object.values(networkInterfaces())) {
    for (const address of list ?? []) {
      if (address.family === 'IPv4' && !address.internal) return address.address;
    }
  }
  return null;
}

/** 生成ページの LAN の URL と QR コード。プロトコルとポートはこのリクエストと同じにする */
export async function shareInfo(requestUrl: string, id: string): Promise<ShareResponse> {
  const request = new URL(requestUrl);
  const host = lanAddress() ?? request.hostname;
  const port = request.port === '' ? '' : `:${request.port}`;
  const url = `${request.protocol}//${host}${port}/ar/${id}/`;
  return {
    url,
    qr: await QRCode.toDataURL(url, { margin: 1, width: 240 }),
    secure: request.protocol === 'https:',
  };
}
