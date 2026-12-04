import { networkInterfaces } from 'node:os';
import QRCode from 'qrcode';
import type { ShareInfo } from '../projects/requests';

/** スマホから届く LAN の IPv4 アドレス。無ければ null */
export function lanAddress(): string | null {
  for (const list of Object.values(networkInterfaces())) {
    for (const address of list ?? []) {
      if (address.family === 'IPv4' && !address.internal) return address.address;
    }
  }
  return null;
}

/**
 * 生成ページを LAN から開く URL と QR コード。LAN に公開するサーバー（scripts/dev.ts が起動し、
 * AR_LAN_PORT / AR_LAN_PROTOCOL を渡す）が無ければ null
 */
export async function shareInfo(id: string): Promise<ShareInfo | null> {
  const port = process.env.AR_LAN_PORT;
  const protocol = process.env.AR_LAN_PROTOCOL === 'https' ? 'https' : 'http';
  if (port === undefined || port === '') return null;
  const url = `${protocol}://${lanAddress() ?? 'localhost'}:${port}/ar/${id}/`;
  return {
    url,
    qr: await QRCode.toDataURL(url, { margin: 1, width: 240 }),
    secure: protocol === 'https',
  };
}
