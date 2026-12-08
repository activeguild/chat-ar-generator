import { startDev } from './dev-server.ts';

await startDev(process.argv.slice(2), process.cwd());
