// =====================================================================
// telegram_check.mjs - Gửi 1 tin thử để kiểm tra TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID trong .env.
// Chạy: npm run check:telegram   (không in token)
// =====================================================================
import { telegramFromEnv } from './telegram.mjs';

let notify;
try { notify = telegramFromEnv(process.env); } catch (error) { console.error(`[LỖI]  ${error.message}`); process.exit(1); }
if (!notify) {
  console.error('[LỖI]  Chưa đặt TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID trong .env');
  process.exit(1);
}
// Dùng sự kiện "offline" giả của thùng TEST để thử đúng đường gửi mà server dùng.
const ok = await notify({ binId: 'TEST (tin thử)', kind: 'offline', at: Date.now(), station: null });
console.log(ok ? '[ĐẠT]  Đã gửi tin thử. Mở Telegram để kiểm tra.' : '[LỖI]  Gửi thất bại (xem lý do ở trên).');
process.exit(ok ? 0 : 1);
