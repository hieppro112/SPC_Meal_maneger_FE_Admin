import fs from 'node:fs';
import path from 'node:path';

/**
 * Phục vụ ảnh món ăn từ thư mục dùng chung (mặc định \\192.168.122.15\Source\meal_img).
 *
 * Cấu trúc thư mục: mỗi món 1 thư mục con tên "NN_Tên món" (vd "01_Cơm gà xối mỡ").
 * Bỏ 1 ảnh (.jpg/.jpeg/.png/.webp) vào thư mục là xong; có nhiều ảnh thì lấy ảnh mới sửa gần nhất.
 *
 *   GET /meal-img/index.json        → { "Cơm gà xối mỡ": "01_Cơm gà xối mỡ/a.jpg?v=…", ... }  (tương đối so với /meal-img/)
 *   GET /meal-img/<thư mục>/<ảnh>   → nội dung ảnh
 *
 * Không đọc được thư mục (mất mạng, sai quyền) → index rỗng, app tự dùng ảnh minh họa có sẵn.
 * Đổi thư mục: đặt biến môi trường MEAL_IMG_DIR trước khi chạy npm run dev / preview.
 * Chạy bằng IIS (copy dist): không cần plugin này — tạo thư mục ảo meal-img + bật Directory Browsing (xem README).
 */
const DEFAULT_DIR = '\\\\192.168.122.15\\Source\\meal_img';
const EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const TTL = 15_000;   // quét lại thư mục tối đa 15 giây/lần

export default function mealImg() {
  const dir = process.env.MEAL_IMG_DIR || DEFAULT_DIR;
  let cache = { at: 0, data: {} };

  const scan = async () => {
    if (Date.now() - cache.at < TTL) return cache.data;
    const data = {};
    try {
      const subs = await fs.promises.readdir(dir, { withFileTypes: true });
      await Promise.all(subs.filter((d) => d.isDirectory()).map(async (d) => {
        const m = /^\d+\s*[_.\-]\s*(.+)$/.exec(d.name);
        const dish = (m ? m[1] : d.name).trim().normalize('NFC');
        const files = await fs.promises.readdir(path.join(dir, d.name)).catch(() => []);
        let best = null;
        for (const f of files) {
          if (!EXT[path.extname(f).toLowerCase()]) continue;
          const st = await fs.promises.stat(path.join(dir, d.name, f)).catch(() => null);
          if (st?.isFile() && (!best || st.mtimeMs > best.t)) best = { f, t: st.mtimeMs };
        }
        if (best) data[dish] = `${encodeURIComponent(d.name)}/${encodeURIComponent(best.f)}?v=${Math.round(best.t)}`;   // đường dẫn tương đối so với <gốc app>/meal-img/
      }));
    } catch { /* không vào được thư mục → index rỗng */ }
    cache = { at: Date.now(), data };
    return data;
  };

  const handler = async (req, res, next) => {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/meal-img/')) return next();
    const rel = decodeURIComponent(url.pathname.slice('/meal-img/'.length));
    if (rel === 'index.json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.end(JSON.stringify(await scan()));
    }
    const file = path.resolve(dir, rel);
    const type = EXT[path.extname(file).toLowerCase()];
    if (!type || !file.startsWith(path.resolve(dir) + path.sep)) { res.statusCode = 404; return res.end(); }   // chỉ ảnh, không ra ngoài thư mục
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.statusCode = 404; return res.end(); }
      res.setHeader('Content-Type', type);
      res.setHeader('Cache-Control', 'public, max-age=86400');   // URL có ?v=… nên đổi ảnh là tải lại
      fs.createReadStream(file).on('error', () => res.end()).pipe(res);
    });
  };

  return {
    name: 'meal-img',
    configureServer(server) { server.middlewares.use(handler); },
    configurePreviewServer(server) { server.middlewares.use(handler); },
  };
}
