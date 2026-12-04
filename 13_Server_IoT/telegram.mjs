// =====================================================================
// telegram.mjs - Gửi thông báo sự kiện thùng rác qua Telegram Bot API (TUỲ CHỌN).
//
// Server gửi (không phải ESP32) để bot token chỉ nằm trong .env trên máy chạy server,
// không lộ trên sketch wokwi.com công khai. Thiếu TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID -> tắt.
//
// Chỉ gửi khi trạng thái ĐỔI (server đã lọc): full, cleared, offline, sensor_error.
// Chống spam: mỗi cặp (thùng, loại sự kiện) gửi tối đa 1 lần trong TELEGRAM_COOLDOWN_S
// (mặc định 60 s, đủ chống spam mà demo vẫn thấy tin). Gửi chạy nền, lỗi mạng không làm chậm xử lý MQTT.
// Log lỗi KHÔNG in token (token nằm trong URL của Bot API).
// =====================================================================
export const TELEGRAM_KINDS = ['full', 'cleared', 'offline', 'sensor_error'];

const TOKEN = /^\d{5,15}:[A-Za-z0-9_-]{30,}$/;
const CHAT = /^(-?\d{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/;

function formatTime(ms) {
  return new Date(ms).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });
}

export function formatMessage({ binId, kind, at, station, fill_level: fill }) {
  const place = station ? `${station.code} · ${station.location} (${station.landmark})` : 'chưa gán vị trí';
  const fillText = Number.isInteger(fill) ? ` - đầy ${fill}%` : '';
  const title = {
    full: `🗑️ Thùng ${binId} ĐẦY${fillText}. Cần thu gom.`,
    cleared: `✅ Thùng ${binId} đã hết đầy${fillText}.`,
    offline: `⚠️ Thùng ${binId} MẤT KẾT NỐI (offline).`,
    sensor_error: `🛠️ Thùng ${binId} LỖI CẢM BIẾN đo mức rác.`,
  }[kind];
  return `${title}\nVị trí: ${place}\nLúc: ${formatTime(at)}`;
}

// Trả về hàm notify(event) hoặc null nếu chưa cấu hình. Ném lỗi nếu cấu hình sai định dạng.
export function createTelegramNotifier({ token, chatId, cooldownMs = 60_000, fetchFn = globalThis.fetch,
  timeoutMs = 10_000, log = console.error, info = console.log } = {}) {
  if (!token && !chatId) return null;
  if (!TOKEN.test(token ?? '')) throw new Error('TELEGRAM_BOT_TOKEN không đúng định dạng <số>:<chuỗi> của BotFather.');
  if (!CHAT.test(chatId ?? '')) throw new Error('TELEGRAM_CHAT_ID phải là số (vd. 123456789 hoặc -100...) hoặc @ten_kenh.');
  if (!Number.isFinite(cooldownMs) || cooldownMs < 0) throw new Error('TELEGRAM_COOLDOWN_S không hợp lệ.');
  const lastSent = new Map();
  const url = `https://api.telegram.org/bot${token}/sendMessage`;

  return async function notify(event) {
    if (!TELEGRAM_KINDS.includes(event.kind)) return false;
    const key = `${event.binId}:${event.kind}`;
    const previous = lastSent.get(key);
    if (previous !== undefined && event.at - previous < cooldownMs) {
      info(`[Telegram] bỏ qua ${event.kind} - ${event.binId}: đã gửi cách đây ${Math.round((event.at - previous) / 1000)} s (chống spam)`);
      return false;
    }
    lastSent.set(key, event.at);
    try {
      const res = await fetchFn(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: formatMessage(event), disable_web_page_preview: true }),
        signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        log(`[Telegram] gửi thất bại: HTTP ${res.status}${body?.description ? ` - ${String(body.description).slice(0, 120)}` : ''}`);
        return false;
      }
      info(`[Telegram] đã gửi: ${event.kind} - ${event.binId}`); // để thấy trên cửa sổ server khi demo
      return true;
    } catch (error) {
      log(`[Telegram] không gửi được: ${error.name === 'TimeoutError' ? 'quá thời gian chờ' : error.name}`);
      return false;
    }
  };
}

export function telegramFromEnv(env = process.env) {
  return createTelegramNotifier({ token: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID,
    cooldownMs: env.TELEGRAM_COOLDOWN_S ? Number(env.TELEGRAM_COOLDOWN_S) * 1000 : undefined });
}
