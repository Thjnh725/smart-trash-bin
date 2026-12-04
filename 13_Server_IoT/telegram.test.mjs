import assert from 'node:assert/strict';
import test from 'node:test';
import { createTelegramNotifier, formatMessage, telegramFromEnv } from './telegram.mjs';

const TOKEN = '123456789:AAFakeTokenForUnitTestOnly_abcdefghijkl';
const station = { code: 'CV-01', location: 'Cổng chính', landmark: 'Cạnh bảng nội quy' };

test('Telegram: tắt khi thiếu cấu hình, báo lỗi khi sai định dạng', () => {
  assert.equal(telegramFromEnv({}), null);
  assert.throws(() => createTelegramNotifier({ token: 'sai', chatId: '123' }), /TELEGRAM_BOT_TOKEN/);
  assert.throws(() => createTelegramNotifier({ token: TOKEN }), /TELEGRAM_CHAT_ID/);
  assert.equal(typeof telegramFromEnv({ TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: '-1001234567890' }), 'function');
});

test('Telegram: nội dung tiếng Việt, chỉ gửi sự kiện cần thiết, chống spam, không lộ token khi lỗi', async () => {
  const calls = [];
  const logs = [];
  let fail = false;
  const fetchFn = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    if (fail) return { ok: false, status: 401, json: async () => ({ description: 'Unauthorized' }) };
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  const infos = [];
  const notify = createTelegramNotifier({ token: TOKEN, chatId: '42', cooldownMs: 60_000, fetchFn, log: (m) => logs.push(m), info: (m) => infos.push(m) });
  const at = Date.UTC(2026, 11, 4, 1, 0, 0);

  assert.equal(await notify({ binId: 'BIN_WOKWI_001', kind: 'full', at, station, fill_level: 95 }), true);
  assert.equal(calls[0].url, `https://api.telegram.org/bot${TOKEN}/sendMessage`);
  assert.equal(calls[0].body.chat_id, '42');
  assert.match(calls[0].body.text, /BIN_WOKWI_001 ĐẦY - đầy 95%/);
  assert.match(calls[0].body.text, /CV-01 · Cổng chính/);
  assert.match(calls[0].body.text, /08:00:00/); // giờ Việt Nam (UTC+7)

  assert.equal(await notify({ binId: 'BIN_WOKWI_001', kind: 'full', at: at + 10_000, station }), false); // trong thời gian chờ
  assert.equal(await notify({ binId: 'BIN_WOKWI_001', kind: 'auth_pass', at }), false); // không phải sự kiện cần báo
  assert.equal(await notify({ binId: 'BIN_WOKWI_001', kind: 'offline', at: at + 10_000, station: null }), true);
  assert.equal(await notify({ binId: 'BIN_WOKWI_001', kind: 'full', at: at + 61_000, station }), true); // hết thời gian chờ
  assert.equal(calls.length, 3);
  assert.deepEqual(infos.filter((m) => m.startsWith('[Telegram] đã gửi')), ['[Telegram] đã gửi: full - BIN_WOKWI_001', '[Telegram] đã gửi: offline - BIN_WOKWI_001', '[Telegram] đã gửi: full - BIN_WOKWI_001']);
  assert.ok(infos.some((m) => m.includes('bỏ qua full - BIN_WOKWI_001: đã gửi cách đây 10 s')));

  fail = true;
  assert.equal(await notify({ binId: 'BIN_SIM_002', kind: 'sensor_error', at }), false);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /HTTP 401/);
  assert.equal(logs[0].includes(TOKEN), false);

  const failing = createTelegramNotifier({ token: TOKEN, chatId: '42', fetchFn: async () => { throw new TypeError(`fetch failed ${TOKEN}`); }, log: (m) => logs.push(m) });
  assert.equal(await failing({ binId: 'X', kind: 'offline', at }), false);
  assert.equal(logs.at(-1).includes(TOKEN), false);
});

test('Telegram: định dạng các loại thông báo', () => {
  const at = Date.UTC(2026, 11, 4, 1, 0, 0);
  assert.match(formatMessage({ binId: 'B1', kind: 'cleared', at, station, fill_level: 10 }), /đã hết đầy - đầy 10%/);
  assert.match(formatMessage({ binId: 'B1', kind: 'offline', at, station: null }), /MẤT KẾT NỐI[\s\S]*chưa gán vị trí/);
  assert.match(formatMessage({ binId: 'B1', kind: 'sensor_error', at, station }), /LỖI CẢM BIẾN/);
});
