// =====================================================================
// mqtt_options.mjs - Cấu hình kết nối MQTT dùng chung, KHÔNG phụ thuộc nhà cung cấp broker.
// Đọc từ .env: MQTT_URL, MQTT_USERNAME, MQTT_PASSWORD, MQTT_CA_FILE (tuỳ chọn).
//   - Broker local:  MQTT_URL=mqtt://127.0.0.1:1883 (mini broker, không TLS)
//   - Broker cloud:  MQTT_URL=mqtts://<host>:8883 (EMQX Cloud Serverless, HiveMQ...)
// Với mqtts:// / wss:// luôn kiểm tra chứng chỉ (rejectUnauthorized) và gửi SNI = tên máy broker
// (EMQX Serverless dùng SNI để chọn deployment; thiếu SNI sẽ bị từ chối xác thực).
// MQTT_CA_FILE: đường dẫn CA của nhà cung cấp (vd. emqxsl-ca.crt). Bỏ trống = kho CA của Node.js.
// =====================================================================
import { readFileSync } from 'node:fs';

export const LOCAL_HOSTS = ['127.0.0.1', 'localhost', '[::1]'];
// Broker công cộng (ai cũng đọc/ghi được) - dự án không dùng.
export const PUBLIC_BROKERS = ['broker.hivemq.com', 'broker.emqx.io', 'test.mosquitto.org',
  'mqtt.eclipseprojects.io', 'broker.mqttdashboard.com', 'public.mqtthq.com'];

export function brokerConnection(env = process.env) {
  const url = env.MQTT_URL || 'mqtt://127.0.0.1:1883';
  const parsed = new URL(url);
  if (PUBLIC_BROKERS.includes(parsed.hostname)) throw new Error(`Không dùng broker công cộng: ${parsed.hostname}`);
  // Mật khẩu còn là chỗ trống trong file mẫu -> báo rõ thay vì để broker từ chối xác thực.
  for (const name of ['MQTT_USERNAME', 'MQTT_PASSWORD']) {
    if (/^(DIEN_|YOUR_|<)/.test(env[name] ?? '')) throw new Error(`Chưa điền ${name} trong .env (vẫn là chỗ trống của file mẫu).`);
  }
  const options = {};
  if (env.MQTT_USERNAME) options.username = env.MQTT_USERNAME;
  if (env.MQTT_PASSWORD) options.password = env.MQTT_PASSWORD;
  const secure = ['mqtts:', 'wss:'].includes(parsed.protocol);
  if (secure) {
    options.rejectUnauthorized = true;          // không bao giờ tắt kiểm tra chứng chỉ
    options.servername = parsed.hostname;       // SNI
    if (env.MQTT_CA_FILE) options.ca = readFileSync(env.MQTT_CA_FILE);
  }
  return { url, options, secure, host: parsed.hostname, local: LOCAL_HOSTS.includes(parsed.hostname) };
}
