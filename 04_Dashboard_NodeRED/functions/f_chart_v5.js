// [Function] v5 - Biểu đồ mức đầy theo thời gian (node ui_chart, mỗi thùng một đường)
// Vào: telemetry smartbin/<bin_id>/telemetry (JSON). Ra: { topic: <bin_id>, payload: <% đầy> }
// kèm đường ngưỡng cảnh báo 90% để thấy lúc nào thùng cần thu gom.
// Bỏ qua tin retained (dữ liệu cũ) và mức đầy chưa đo được (null).
if (msg.retain) return null;
const id = String(msg.topic || '').split('/')[1];
const p = msg.payload;
if (!id || !p || typeof p !== 'object' || typeof p.fill_level !== 'number') return null;
const fill = Math.max(0, Math.min(100, p.fill_level));
return [[{ topic: id, payload: fill }, { topic: 'Ngưỡng cảnh báo 90%', payload: 90 }]];
