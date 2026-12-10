import { useSyncExternalStore } from 'react';

/**
 * Ảnh món thật từ thư mục dùng chung meal_img (mỗi món 1 thư mục "NN_Tên món").
 * Đường dẫn: <gốc app>/meal-img/ — chạy được ở cả 2 kiểu:
 *  1. npm run dev / preview: plugin Vite trả /meal-img/index.json
 *  2. IIS (copy dist): thư mục ảo meal-img trỏ tới \\192.168.122.2\Soft F2\Application\HIEPTEST\meal_img, bật Directory Browsing
 *     → không có index.json thì đọc trang liệt kê thư mục của IIS
 * Món nào chưa có ảnh (hoặc không tải được) → FoodArt dùng ảnh minh họa có sẵn.
 */
const BASE = new URL(`${import.meta.env.BASE_URL || '/'}meal-img/`, window.location.href);
const EXT = /\.(jpe?g|png|webp)$/i;

let map = {};
const subs = new Set();
const emit = () => subs.forEach((f) => f());
const dishOf = (folder) => { const m = /^\d+\s*[_.\-]\s*(.+)$/.exec(folder); return (m ? m[1] : folder).trim().normalize('NFC'); };
const abs = (u) => new URL(u, BASE).href;

/** đọc trang liệt kê thư mục (IIS / Apache / Nginx autoindex): [{ name, url, dir, t }] */
export function parseListing(html, pageUrl) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out = [];
  for (const a of doc.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (!href || href.startsWith('?') || /parent directory/i.test(a.textContent)) continue;
    const url = new URL(href, pageUrl);
    if (!url.href.startsWith(pageUrl) || url.href === pageUrl) continue;      // chỉ mục con trực tiếp
    const rest = decodeURIComponent(url.href.slice(pageUrl.length).split('?')[0]);
    const dir = rest.endsWith('/');
    const name = dir ? rest.slice(0, -1) : rest;
    if (!name || name.includes('/')) continue;
    // IIS ghi ngày giờ ngay trước link: "12/9/2026  3:25 PM   45231 <A ...>"
    const prev = a.previousSibling?.textContent || '';
    const dm = /(\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}\s+\d{1,2}:\d{2}(?:\s*[AP]M)?)/i.exec(prev);
    out.push({ name, url: url.href, dir, t: dm ? Date.parse(dm[1].replace(/\s+/g, ' ')) || 0 : 0 });
  }
  return out;
}

async function fromIndex() {
  const r = await fetch(abs('index.json'), { cache: 'no-store' });
  if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) return null;
  const d = await r.json();
  if (!d || typeof d !== 'object') return null;
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [k.normalize('NFC'), abs(v)]));
}

async function fromListing() {
  const root = BASE.href;
  const r = await fetch(root, { cache: 'no-store' });
  if (!r.ok || !(r.headers.get('content-type') || '').includes('html')) return {};
  const folders = parseListing(await r.text(), root).filter((x) => x.dir);
  const res = {};
  await Promise.all(folders.map(async (f) => {
    try {
      const rr = await fetch(f.url, { cache: 'no-store' });
      if (!rr.ok) return;
      const imgs = parseListing(await rr.text(), f.url).filter((x) => !x.dir && EXT.test(x.name));
      if (!imgs.length) return;
      imgs.sort((a, b) => b.t - a.t || b.name.localeCompare(a.name));   // ảnh mới sửa gần nhất
      res[dishOf(f.name)] = imgs[0].url + (imgs[0].t ? `?v=${imgs[0].t}` : '');
    } catch { /* bỏ qua thư mục lỗi */ }
  }));
  return res;
}

(async () => {
  try {
    map = (await fromIndex().catch(() => null)) || (await fromListing());
    emit();
  } catch { /* không có ảnh → giữ ảnh minh họa */ }
})();

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };

/** danh sách ảnh đang dùng (để kiểm tra nhanh trong Console: (await import('/src/api/mealImg.js')).mealImgMap()) */
export const mealImgMap = () => ({ ...map });

/** URL ảnh thật của món (theo tên), hoặc null */
export function useMealImg(name) {
  return useSyncExternalStore(subscribe, () => map[name?.normalize('NFC')] || null);
}
