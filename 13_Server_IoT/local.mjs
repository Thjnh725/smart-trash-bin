import { once } from 'node:events';
import { createRequire } from 'node:module';
import { startServer } from './server.mjs';
import { parkConfiguration } from './park.mjs';
import { telegramFromEnv } from './telegram.mjs';

const env = process.env;
const telegram = telegramFromEnv(env); // tuỳ chọn, thiếu cấu hình thì tắt
const broker = createRequire(import.meta.url)('../10_Cong_Cu/mini_broker.js');
const closeBroker = () => Promise.all([broker.tcp, broker.web].map((server) => new Promise((resolve) => server.close(resolve))));
try {
  await Promise.all([broker.tcp, broker.web].map((server) => server.listening ? null : once(server, 'listening')));
  const server = await startServer({ mqttUrl: `mqtt://127.0.0.1:${broker.tcp.address().port}`,
    ...parkConfiguration(env),
    mysqlUrl: env.MYSQL_URL, sqlitePath: env.SQLITE_PATH, port: Number(env.HTTP_PORT || 3080),
    passwords: env.DEVICE_PASSWORDS ? JSON.parse(env.DEVICE_PASSWORDS) : undefined, notify: telegram ?? undefined });
  console.log(`Dashboard: http://127.0.0.1:${server.port} (${env.MYSQL_URL ? 'MySQL' : 'SQLite'}) | Telegram: ${telegram ? 'bật' : 'tắt'}`);
  async function stop() {
    await server.close();
    for (const client of broker.clients.values()) client.end('server shutdown', false);
    await closeBroker();
  }
  process.once('SIGINT', () => { void stop(); });
  process.once('SIGTERM', () => { void stop(); });
} catch (error) {
  await closeBroker();
  throw error;
}
