import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer as createHttpServer, type Server } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { join } from 'node:path';
import { createArLanHandler } from '../src/lib/server/arLanServer.ts';
import { LAN_STATUS_FILE, type LanStatus, writeLanStatus } from '../src/lib/server/lanStatus.ts';
import { lanAddress } from '../src/lib/server/share.ts';

export const NEXT_PORT = 3000;
export const LAN_PORT = 3001;
// next dev --experimental-https が作る自己署名の証明書
export const CERT_FILES = {
  key: join('certificates', 'localhost-key.pem'),
  cert: join('certificates', 'localhost.pem'),
};
export const CERT_WAIT_MS = 60_000;

/** チャット画面と API（認証が無い）は LAN に出さないよう、localhost だけで待ち受ける */
export function nextArgs(https: boolean): string[] {
  return [
    'exec',
    'next',
    'dev',
    '--hostname',
    '127.0.0.1',
    '--port',
    String(NEXT_PORT),
    ...(https ? ['--experimental-https'] : []),
  ];
}

/** files がすべてできるまで待つ。timeoutMs を過ぎたら false */
export async function waitForFiles(
  files: string[],
  timeoutMs: number,
  intervalMs = 200,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (!files.every((file) => existsSync(file))) {
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return true;
}

export type DevDeps = {
  spawn: (command: string, args: string[], options: object) => ChildProcess;
  createLanServer: (https: boolean, cwd: string) => Server;
  waitForFiles: (files: string[], timeoutMs: number) => Promise<boolean>;
  lanAddress: () => string | null;
  log: (message: string) => void;
  /** チャット画面（別のプロセス）に、LAN に公開できているかを伝える */
  writeStatus: (file: string, status: LanStatus) => void;
};

function createLanServer(https: boolean, cwd: string): Server {
  const handler = createArLanHandler(join(cwd, 'output'));
  const listener: Parameters<typeof createHttpServer>[1] = (req, res) => void handler(req, res);
  if (!https) return createHttpServer(listener);
  return createHttpsServer(
    {
      key: readFileSync(join(cwd, CERT_FILES.key)),
      cert: readFileSync(join(cwd, CERT_FILES.cert)),
    },
    listener,
  );
}

export const defaultDeps: DevDeps = {
  spawn: (command, args, options) => spawn(command, args, options),
  createLanServer,
  waitForFiles,
  lanAddress,
  log: (message) => void process.stdout.write(`${message}\n`),
  writeStatus: writeLanStatus,
};

/**
 * 開発サーバー（localhost:3000）と、生成ページだけを LAN に出すサーバー（0.0.0.0:3001）を起動する。
 * 開発サーバーが終わったら LAN のサーバーも閉じ、同じ終了コードで終わる
 */
export async function startDev(argv: string[], cwd: string, deps: DevDeps = defaultDeps) {
  const https = argv.includes('--https');
  const protocol = https ? 'https' : 'http';
  const statusFile = join(cwd, LAN_STATUS_FILE);
  // 前回の起動の状態が残っていると、開けない URL を出してしまうので最初に書き直す
  deps.writeStatus(statusFile, { state: 'starting' });
  const child = deps.spawn('pnpm', nextArgs(https), {
    cwd,
    stdio: 'inherit',
    env: {
      ...process.env,
      AR_LAN_PORT: String(LAN_PORT),
      AR_LAN_PROTOCOL: protocol,
      AR_LAN_STATUS_FILE: statusFile,
    },
  });
  const stop = () => child.kill('SIGINT');
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  let server: Server | null = null;
  child.once('exit', (code) => {
    server?.close();
    process.exitCode = code ?? 1;
  });

  if (https) {
    const certs = [CERT_FILES.key, CERT_FILES.cert].map((file) => join(cwd, file));
    if (!(await deps.waitForFiles(certs, CERT_WAIT_MS))) {
      deps.writeStatus(statusFile, { state: 'unavailable', reason: 'cert' });
      deps.log('証明書ができなかったため、生成ページを LAN に公開できません');
      return null;
    }
  }
  server = deps.createLanServer(https, cwd);
  server.once('listening', () => {
    deps.writeStatus(statusFile, { state: 'ready' });
    deps.log(
      `生成ページを LAN に公開しています: ${protocol}://${deps.lanAddress() ?? 'localhost'}:${LAN_PORT}/ar/<ID>/`,
    );
  });
  // 3001 番が使われていても、チャット画面（開発サーバー）は動かし続ける
  server.once('error', (error) => {
    deps.writeStatus(statusFile, { state: 'unavailable', reason: 'port' });
    deps.log(
      `${LAN_PORT} 番を使えなかったため、生成ページを LAN に公開できません（${error.message}）`,
    );
  });
  server.listen(LAN_PORT, '0.0.0.0');
  return server;
}
