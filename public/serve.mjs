/**
 * Máy chủ chạy bản build (dist) của FE Admin + ảnh món từ thư mục dùng chung.
 * Chỉ cần Node (không cần npm install). File này được copy sẵn vào dist khi npm run build.
 *
 *   cd <thư mục dist>
 *   node serve.mjs                         # cổng 4173
 *   node serve.mjs --port 8080             # đổi cổng
 *   node serve.mjs --img \\máy\share\meal_img
 *
 * Ảnh: mỗi món 1 thư mục "NN_Tên món" trong thư mục ảnh (mặc định \\192.168.122.2\Soft F2\Application\HIEPTEST\meal_img),
 * lấy ảnh .jpg/.jpeg/.png/.webp mới sửa gần nhất.
 *   GET /meal-img/index.json        → { "Cơm gà xối mỡ": "01_Cơm gà xối mỡ/a.jpg?v=…", ... }
 *   GET /meal-img/<thư mục>/<ảnh>   → nội dung ảnh
 * Plugin Vite (npm run dev / preview) cũng dùng chung createMealImgHandler ở đây.
 *
 * Lưu ý: tài khoản chạy lệnh phải vào được thư mục ảnh. Chạy bằng dịch vụ Windows (LocalSystem)
 * thường KHÔNG vào được ổ mạng → khi khởi động sẽ báo "KHÔNG đọc được thư mục ảnh".
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_IMG_DIR = '\\\\192.168.122.2\\Soft F2\\Application\\HIEPTEST\\meal_img';
const IMG_EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const TTL = 15_000;   // quét lại thư mục ảnh tối đa 15 giây/lần

/** mỗi thư mục "NN_Tên món" → ảnh mới sửa gần nhất: { list: [{ dish, folder, file, t }], error } */
export async function pickImages(dir) {
  const list = [];
  try {
    const subs = await fs.promises.readdir(dir, { withFileTypes: true });
    await Promise.all(subs.filter((d) => d.isDirectory()).map(async (d) => {
      const m = /^\d+\s*[_.\-]\s*(.+)$/.exec(d.name);
      const dish = (m ? m[1] : d.name).trim().normalize('NFC');
      const files = await fs.promises.readdir(path.join(dir, d.name)).catch(() => []);
      let best = null;
      for (const f of files) {
        if (!IMG_EXT[path.extname(f).toLowerCase()]) continue;
        const st = await fs.promises.stat(path.join(dir, d.name, f)).catch(() => null);
        if (st?.isFile() && (!best || st.mtimeMs > best.t)) best = { f, t: st.mtimeMs };
      }
      if (best) list.push({ dish, folder: d.name, file: best.f, t: Math.round(best.t) });
    }));
  } catch (error) { return { list, error }; }   // không vào được thư mục → rỗng, app dùng ảnh minh họa
  list.sort((a, b) => a.folder.localeCompare(b.folder));
  return { list, error: null };
}

/**
 * Chụp ảnh vào bản build: chép ảnh mỗi món vào <outDir> (tên file ASCII: 00.jpg, 01.webp…) + index.json.
 * Nhờ vậy dist chạy được trên BẤT KỲ máy chủ tĩnh nào (serve, http-server, IIS…) mà không cần vào ổ mạng.
 */
export async function snapshotMealImg(dir, outDir) {
  const { list, error } = await pickImages(dir);
  if (error) return { dir, count: 0, error };
  await fs.promises.mkdir(outDir, { recursive: true });
  const index = {};
  for (const x of list) {
    const num = /^(\d+)/.exec(x.folder)?.[1] || String(list.indexOf(x)).padStart(2, '0');
    const name = num + path.extname(x.file).toLowerCase();
    await fs.promises.copyFile(path.join(dir, x.folder, x.file), path.join(outDir, name));
    index[x.dish] = `${name}?v=${x.t}`;
  }
  await fs.promises.writeFile(path.join(outDir, 'index.json'), JSON.stringify(index, null, 1));
  return { dir, count: list.length, dishes: list.map((x) => x.dish), error: null };
}

/** handler (req, res, next) cho /meal-img/… — dùng được trong http thuần lẫn Vite/Connect */
export function createMealImgHandler(dir = process.env.MEAL_IMG_DIR || DEFAULT_IMG_DIR) {
  let cache = { at: 0, data: {} };

  const scan = async (force) => {
    if (!force && Date.now() - cache.at < TTL) return cache.data;
    const { list, error } = await pickImages(dir);
    // đường dẫn tương đối so với <gốc app>/meal-img/
    const data = Object.fromEntries(list.map((x) => [x.dish, `${encodeURIComponent(x.folder)}/${encodeURIComponent(x.file)}?v=${x.t}`]));
    cache = { at: Date.now(), data, error };
    return data;
  };

  const handler = async (req, res, next) => {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/meal-img/')) return next();
    let rel;
    try { rel = decodeURIComponent(url.pathname.slice('/meal-img/'.length)); } catch { res.statusCode = 400; return res.end(); }
    if (rel === 'index.json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.end(JSON.stringify(await scan()));
    }
    const file = path.resolve(dir, rel);
    const type = IMG_EXT[path.extname(file).toLowerCase()];
    if (!type || !file.startsWith(path.resolve(dir) + path.sep)) { res.statusCode = 404; return res.end(); }   // chỉ ảnh, không ra ngoài thư mục
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.statusCode = 404; return res.end(); }
      res.setHeader('Content-Type', type);
      res.setHeader('Content-Length', st.size);
      res.setHeader('Cache-Control', 'public, max-age=86400');   // URL có ?v=… nên đổi ảnh là tải lại
      fs.createReadStream(file).on('error', () => res.end()).pipe(res);
    });
  };
  handler.dir = dir;
  handler.check = async () => { const d = await scan(true); return { dir, count: Object.keys(d).length, dishes: Object.keys(d), error: cache.error }; };
  return handler;
}

/* ===== chạy trực tiếp: node serve.mjs ===== */
const SELF = fileURLToPath(import.meta.url);
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const arg = (k, def) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def; };
  const port = Number(arg('--port', process.env.PORT || 4173));
  const host = arg('--host', '0.0.0.0');
  const root = path.dirname(SELF);
  const img = createMealImgHandler(arg('--img', process.env.MEAL_IMG_DIR || DEFAULT_IMG_DIR));
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8' };

  const sendFile = (res, file, status = 200) => {
    res.statusCode = status;
    res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
    // file trong assets/ có mã băm trong tên → cho lưu lâu; index.html luôn lấy mới để thấy bản build mới
    res.setHeader('Cache-Control', file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache');
    fs.createReadStream(file).on('error', () => res.end()).pipe(res);
  };

  http.createServer((req, res) => {
    res.on('finish', () => { if (res.statusCode >= 400) console.log(`${new Date().toLocaleTimeString()} ${res.statusCode} ${req.url}`); });
    img(req, res, () => {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; return res.end(); }
      let p;
      try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.statusCode = 400; return res.end(); }
      const file = path.resolve(root, '.' + p);
      if (!file.startsWith(root) || file === SELF || /web\.config$/i.test(file)) { res.statusCode = 404; return res.end(); }
      fs.stat(file, (err, st) => {
        if (!err && st.isFile()) return sendFile(res, file);
        if (!err && st.isDirectory() && fs.existsSync(path.join(file, 'index.html'))) return sendFile(res, path.join(file, 'index.html'));
        if (!path.extname(p)) return sendFile(res, path.join(root, 'index.html'));   // đường dẫn của app → trang chính
        res.statusCode = 404; res.end();
      });
    });
  }).listen(port, host, async () => {
    console.log(`Suất ăn tăng ca · Quản lý — http://${host === '0.0.0.0' ? '<IP-máy>' : host}:${port}`);
    console.log(`Thư mục app : ${root}`);
    const c = await img.check();
    if (c.error) console.log(`Thư mục ảnh : ${c.dir}\n  !! KHÔNG đọc được thư mục ảnh (${c.error.code || c.error.message}) → app dùng ảnh minh họa.\n     Kiểm tra: tài khoản đang chạy lệnh có mở được thư mục này trong File Explorer không.`);
    else console.log(`Thư mục ảnh : ${c.dir}\n  Có ảnh cho ${c.count} món${c.count ? ': ' + c.dishes.join(', ') : ' (các thư mục đang trống)'}`);
  });
}
