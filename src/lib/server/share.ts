import { networkInterfaces } from 'node:os';
import QRCode from 'qrcode';
import type { ShareInfo } from '../projects/requests';
import { LAN_REASONS, readLanStatus } from './lanStatus.ts';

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
 * AR_LAN_PORT / AR_LAN_PROTOCOL / AR_LAN_STATUS_FILE を渡す）が無い・まだ起動中なら null。
 * スマホから開けない URL は出さず、開けない理由を返す
 */
export async function shareInfo(id: string): Promise<ShareInfo | null> {
  const port = process.env.AR_LAN_PORT;
  const statusFile = process.env.AR_LAN_STATUS_FILE;
  const protocol = process.env.AR_LAN_PROTOCOL === 'https' ? 'https' : 'http';
  if (port === undefined || port === '' || statusFile === undefined || statusFile === '') {
    return null;
  }
  const status = await readLanStatus(statusFile);
  if (status.state === 'starting') return { status: 'starting' };
  if (status.state === 'unavailable') {
    return { status: 'unavailable', reason: LAN_REASONS[status.reason] };
  }
  const address = lanAddress();
  if (address === null) return { status: 'unavailable', reason: LAN_REASONS.address };
  const url = `${protocol}://${address}:${port}/ar/${id}/`;
  return {
    status: 'ready',
    url,
    qr: await QRCode.toDataURL(url, { margin: 1, width: 240 }),
    secure: protocol === 'https',
  };
}
