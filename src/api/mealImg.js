import { useSyncExternalStore } from 'react';

/**
 * Ảnh món thật từ thư mục dùng chung: tải danh sách /meal-img/index.json 1 lần khi mở app.
 * Món nào chưa có ảnh (hoặc không tải được) → FoodArt dùng ảnh minh họa có sẵn.
 */
let map = {};
const subs = new Set();
const emit = () => subs.forEach((f) => f());

fetch('/meal-img/index.json', { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : {}))
  .then((d) => { map = d && typeof d === 'object' ? d : {}; emit(); })
  .catch(() => { /* không có server ảnh → giữ ảnh minh họa */ });

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };

/** URL ảnh thật của món (theo tên), hoặc null */
export function useMealImg(name) {
  return useSyncExternalStore(subscribe, () => map[name?.normalize('NFC')] || null);
}
