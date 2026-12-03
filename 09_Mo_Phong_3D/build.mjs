// Ghép src/*.js vào index.template.html -> index.html (một file, mở trực tiếp bằng trình duyệt)
// và chép sang Node-RED (được phục vụ tại http://127.0.0.1:1880/sim3d).
// Chạy: node build.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const read = f => fs.readFileSync(path.join(dir, 'src', f), 'utf8');

// bỏ import nội bộ và từ khóa export để ghép thành một module
const strip = code => code
  .replace(/^import .* from '\.\/.*';\s*$/gm, '')
  .replace(/^export (class|function|const|async function)/gm, '$1');

const scene = strip(read('scene.js'));            // giữ import 'three' (nạp từ CDN qua importmap)
const appCode = ['mqtt_ws_client.js', 'bin_sim.js', 'network.js', 'app.js']
  .map(f => `// ===== ${f} =====\n` + strip(read(f))).join('\n');

const html = fs.readFileSync(path.join(dir, 'index.template.html'), 'utf8')
  .replace('/*SCENE*/', () => scene)
  .replace('/*APP*/', () => appCode);
fs.writeFileSync(path.join(dir, 'index.html'), html);
console.log('index.html:', (html.length / 1024).toFixed(1), 'KB');
