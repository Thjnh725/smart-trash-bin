// =====================================================================
// chay_node_red_v5.mjs - Khởi động Node-RED (bản cài trong thư mục này) với flow v5.
// Chạy:  npm install   (lần đầu)      rồi   npm run start:v5
//
// - Đọc ../13_Server_IoT/.env (cùng cấu hình với Server IoT): MQTT_URL, MQTT_USERNAME, MQTT_PASSWORD,
//   MQTT_CA_FILE, HTTP_PORT, DASHBOARD_PASSWORD. Không ghi mật khẩu vào file flow.
// - MQTT_URL là mqtts:// -> flows_smartbin_v5.json (TLS, kiểm tra chứng chỉ, SNI)
//   MQTT_URL là mqtt://127.0.0.1 -> flows_smartbin_v5_local.json (broker cục bộ của "npm run local")
// - Node-RED chỉ mở trên 127.0.0.1: editor http://127.0.0.1:1880, Dashboard http://127.0.0.1:1880/ui
//   KHÔNG chia sẻ cổng 1880 qua đường hầm (editor không có mật khẩu); chia sẻ Dashboard của Server IoT.
// =====================================================================
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { brokerConnection } from '../13_Server_IoT/mqtt_options.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const envFile = join(here, '..', '13_Server_IoT', '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
else console.log('[Node-RED v5] Không thấy 13_Server_IoT/.env -> dùng broker cục bộ mặc định');

const broker = brokerConnection(process.env); // chặn broker công cộng và mật khẩu còn để trống
const url = new URL(broker.url);
const flowFile = broker.secure ? 'flows_smartbin_v5.json' : 'flows_smartbin_v5_local.json';
const userDir = join(here, '.node-red-v5'); // nằm trong .gitignore
mkdirSync(userDir, { recursive: true });
copyFileSync(join(here, flowFile), join(userDir, 'flows.json'));
writeFileSync(join(userDir, 'settings.js'), `module.exports = {
  uiHost: '127.0.0.1',
  uiPort: 1880,
  flowFile: 'flows.json',
  flowFilePretty: true,
  // flows_cred.json được ghi lại mỗi lần khởi động từ .env (thư mục .node-red-v5/ nằm trong .gitignore).
  credentialSecret: false,
  logging: { console: { level: 'info', metrics: false, audit: false } },
  editorTheme: { projects: { enabled: false } },
};
`);

// Node-RED không thay \${...} trong credentials -> ghi tài khoản MQTT từ .env vào userDir (không vào Git).
writeFileSync(join(userDir, 'flows_cred.json'), JSON.stringify({
  sb_broker: { user: process.env.MQTT_USERNAME || '', password: process.env.MQTT_PASSWORD || '' },
}));
const env = {
  ...process.env,
  MQTT_HOST: url.hostname,
  MQTT_PORT: url.port || (broker.secure ? '8883' : '1883'),
  MQTT_CA_FILE: process.env.MQTT_CA_FILE || '',
  MQTT_USERNAME: process.env.MQTT_USERNAME || '',
  MQTT_PASSWORD: process.env.MQTT_PASSWORD || '',
  SMARTBIN_API_URL: process.env.SMARTBIN_API_URL || `http://127.0.0.1:${process.env.HTTP_PORT || 3080}`,
};
const red = createRequire(import.meta.url).resolve('node-red/red.js');
console.log(`[Node-RED v5] ${flowFile} | broker ${url.host} (${broker.secure ? 'TLS' : 'không TLS'}) | API ${env.SMARTBIN_API_URL}`);
console.log('[Node-RED v5] Dashboard: http://127.0.0.1:1880/ui   Editor: http://127.0.0.1:1880');
const child = spawn(process.execPath, [red, '--userDir', userDir, '--settings', join(userDir, 'settings.js')], { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 0));
