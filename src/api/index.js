/**
 * LỚP API — gọi BE thật (MealManegerBE, ASP.NET Core).
 * Giữ nguyên tên hàm + dạng dữ liệu như bản mock trước đây nên các màn hình không phải sửa.
 *
 * Địa chỉ BE: biến môi trường VITE_API_URL (file .env.local của FE), mặc định http://192.168.122.15:5045
 * Lỗi nghiệp vụ BE trả { code, message } → ném ApiError(code, message) để màn hình hiện toast.
 *
 * Quy ước dữ liệu:
 *  - Ngày luôn là chuỗi 'yyyy-mm-dd'
 *  - choice: 'main' (món chính) | 'banh' (bánh ngọt) | null (không đăng ký)
 *  - Suất ngày D chốt sổ lúc CUTOFF (14:00) ngày D-1 (BE kiểm tra bằng giờ server): hôm nay luôn đã chốt, ngày mai chốt từ 14:00 hôm nay.
 *    Đã chốt: suất đã có không đổi / hủy được; chưa có vẫn đăng ký được nhưng chỉ Bánh ngọt = "đăng ký bất thường": late = giờ đăng ký 'HH:MM'
 */
import { CUTOFF, MENU_MAX } from '../data/mockData';
import { hhmm } from '../utils/date';
import { mergeReport } from '../utils/mealSlots';

export const BASE_URL = (import.meta.env.VITE_API_URL || 'http://192.168.122.15:5045').replace(/\/+$/, '');

/** Bản chạy thật: ẩn các nút "Đặt lại dữ liệu demo" */
export const IS_DEMO = false;

export class ApiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const enc = encodeURIComponent;

/* ---------------- Trạng thái đang tải (cho thanh tiến trình + nút đang gửi) ---------------- */
const TIMEOUT = 30000;   // quá 30 giây → báo lỗi, không chờ vô hạn
let pending = 0, slowest = 0;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn({ pending, since: slowest }));
/** Theo dõi số yêu cầu đang chạy: fn({ pending, since }) · since = lúc yêu cầu lâu nhất bắt đầu (ms) */
export const onActivity = (fn) => { listeners.add(fn); fn({ pending, since: slowest }); return () => listeners.delete(fn); };

/* Nút vừa bấm (trong 600 ms) trước khi gửi PUT / POST / DELETE → gắn vòng quay + khóa tới khi xong */
let lastBtn = null, lastAt = 0;
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => { lastBtn = e.target.closest?.('button'); lastAt = Date.now(); }, true);
}
const markBusy = () => {
  const b = Date.now() - lastAt < 600 && lastBtn?.isConnected ? lastBtn : null;
  b?.classList.add('is-busy'); b?.setAttribute('aria-busy', 'true');
  document.body.classList.add('api-saving');
  return () => {
    b?.classList.remove('is-busy'); b?.removeAttribute('aria-busy');
    if (!pendingWrites) document.body.classList.remove('api-saving');
  };
};
let pendingWrites = 0;

/* ---------------- Bộ nhớ tạm GET ----------------
   - Cùng 1 GET đang chạy → dùng chung (không gọi trùng)
   - Một số dữ liệu ít đổi giữ lại 1 lúc → quay lại màn hiện ngay
   - Mọi PUT / POST / DELETE → xóa hết bộ nhớ tạm (luôn thấy dữ liệu mới sau khi lưu) */
const KEEP = [
  [/^\/api\/Dishes/, 300000],          // kho món: 5 phút
  [/^\/api\/Menu\b/, 120000],          // thực đơn: 2 phút
  [/^\/api\/Reports\//, 60000],        // thống kê toàn công ty: 1 phút
  [/\/TeamStats/, 60000],              // thống kê nhóm: 1 phút
];
const cache = new Map();      // path → { at, data }
const inflight = new Map();   // path → Promise
const keepFor = (path) => KEEP.find(([re]) => re.test(path))?.[1] || 0;

async function send(method, path, body) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT);
  let res;
  try {
    res = await fetch(BASE_URL + path, {
      method,
      signal: ctl.signal,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if (e?.name === 'AbortError') throw new ApiError('TIMEOUT', 'Máy chủ không phản hồi (quá 30 giây), thử lại sau');
    throw new ApiError('NETWORK', 'Không kết nối được máy chủ, thử lại sau');
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* không phải JSON */ }
  if (!res.ok) {
    if (data?.code && data?.message) throw new ApiError(data.code, data.message);
    throw new ApiError(`HTTP_${res.status}`, data?.title || `Lỗi máy chủ (${res.status})`);
  }
  return data;
}

async function call(method, path, body) {
  const write = method !== 'GET';
  if (write) { cache.clear(); pendingWrites++; }
  const done = write ? markBusy() : null;
  if (!pending) slowest = Date.now();
  pending++; emit();
  try {
    try {
      return await send(method, path, body);
    } catch (e) {
      // GET mất kết nối chốc lát → thử lại 1 lần sau 0,6 giây
      if (!write && e.code === 'NETWORK') { await new Promise((r) => setTimeout(r, 600)); return await send(method, path, body); }
      throw e;
    }
  } finally {
    pending--;
    if (write) pendingWrites--;
    done?.();
    emit();
  }
}
/**
 * Ngày IT bấm "Để trống" món → BE trả menu.main / menu.banh = null.
 * Các màn nhân viên / nhóm / bếp đọc thẳng menu.main.name → điền món giữ chỗ (ô xám, không ảnh) để không trắng trang.
 * Màn Thực đơn (getMenu) đổi lại thành null để hiện "Chọn món chính".
 */
export const EMPTY_DISH = {
  main: { dishId: null, name: 'Chưa có món', kind: 'none', c1: '#cfd5df', c2: '#aab3c2', bg: '#eef0f4', img: null, empty: true },
  banh: { dishId: null, name: 'Chưa có bánh', kind: 'none', c1: '#cfd5df', c2: '#aab3c2', bg: '#eef0f4', img: null, empty: true },
};
function fillMenus(x) {
  if (Array.isArray(x)) x.forEach(fillMenus);
  else if (x && typeof x === 'object') {
    for (const k of Object.keys(x)) {
      const v = x[k];
      if (k === 'menu' && v && typeof v === 'object' && !Array.isArray(v)) {
        if (!v.main) v.main = { ...EMPTY_DISH.main };
        if (!v.banh) v.banh = { ...EMPTY_DISH.banh };
      } else if (v && typeof v === 'object') fillMenus(v);
    }
  }
  return x;
}

function get(path) {
  const keep = keepFor(path);
  const hit = cache.get(path);
  // trả bản sao: màn hình có sửa trực tiếp dữ liệu cũng không làm hỏng bản trong bộ nhớ tạm
  if (hit && Date.now() - hit.at < keep) return Promise.resolve(fillMenus(structuredClone(hit.data)));
  if (!inflight.has(path)) {
    const p = call('GET', path)
      .then((data) => { if (keep) cache.set(path, { at: Date.now(), data: structuredClone(data) }); return fillMenus(data); })
      .finally(() => inflight.delete(path));
    inflight.set(path, p);
    return p;
  }
  return inflight.get(path).then((d) => fillMenus(structuredClone(d)));
}
const put = (path, body) => call('PUT', path, body);
const post = (path, body) => call('POST', path, body);
const del = (path) => call('DELETE', path);

/* ---------------- Chốt sổ (14:00 ngày hôm trước) ---------------- */
export { CUTOFF };
/** Đã qua giờ chốt sổ của hôm nay chưa → suất NGÀY MAI đã chốt (giờ máy — chỉ để hiển thị; BE kiểm tra lại bằng giờ server) */
export const isClosed = (now = hhmm()) => now >= CUTOFF;
/** Ngày thứ i (0 = hôm nay, 1 = ngày mai…) đã chốt sổ chưa: hôm nay luôn chốt · ngày mai chốt khi đã qua CUTOFF hôm nay */
export const isLockedDay = (i, closed = isClosed()) => i === 0 || (i === 1 && closed);

/* ---------------- Đăng nhập ---------------- */

/**
 * Quét MSNV → thông tin nhân viên: { code, name, title, band, dept, group, date, shift, role }.
 * role: 'kitchen' (Group Cook) | 'it' (Group EM, PE IT) | 'admin' | 'employee'.
 * Màn nào được vào: xem utils/route.js (theo role + Band).
 */
export const login = (code) => get(`/api/Employees/${enc(code)}`);

/**
 * Đăng nhập bằng mật khẩu (bảng HSE_Patrol_Account, Account = MSNV) → cùng dạng dữ liệu như login(code).
 * Lỗi: NO_ACCOUNT (chưa có tài khoản) · WRONG_PASSWORD (kèm số lần còn thử) · LOCKED_OUT (sai 5 lần, khóa 5 phút)
 */
export const signIn = (code, password) => post('/api/Auth/Login', { code, password });

/* ---------------- Nhân viên ---------------- */

/** Lịch 14 ngày (hôm nay + 13 ngày tới) kèm món, giờ ăn, lựa chọn, late (hôm nay) → { days, lastSavedAt } */
export const getSchedule = (code) => get(`/api/Employees/${enc(code)}/Schedule`);

/**
 * Lưu lựa chọn cho 1 hoặc nhiều ngày (choice=null để hủy). Ngày đã qua → LOCKED; hôm nay / ngày mai theo giờ chốt sổ.
 * → { savedAt, count, late } · late = giờ đăng ký bất thường hôm nay ('HH:MM' | null)
 */
export const saveChoices = (code, dates, choice) => put(`/api/Employees/${enc(code)}/Registrations`, { dates, choice });

/* ---------------- Quản lý ---------------- */

/** Thực đơn 14 ngày (hôm nay + 13 ngày tới): [{ date, isToday, menu }] */
export const getMenuDays = () => get('/api/Menu?days=14');

/** Danh sách nhân viên của quản lý + lịch 14 ngày; phần tử đầu là chính quản lý (isSelf) */
export const getTeam = (manager) => get(`/api/Managers/${enc(manager)}/Team`);

/** Tra 1 MSNV để thêm vào nhóm (trả kèm lịch 14 ngày) */
export const findEmployee = (code, manager) => get(`/api/Managers/${enc(manager)}/Find/${enc(code)}`);

/** Lưu danh sách nhân viên của quản lý (thay toàn bộ) */
export const saveMembers = (manager, codes) => put(`/api/Managers/${enc(manager)}/Members`, codes);

/** Lưu nhiều lựa chọn một lần — changes: [{ code, date, choice }] → { savedAt, count }. 1 ô lỗi thì không lưu gì (LOCKED) */
export const saveRegistrations = (manager, changes) => put(`/api/Managers/${enc(manager)}/Registrations`, changes);

/**
 * Bấm Xong ở màn nhóm: lưu tất cả trong 1 lần, 1 ô lỗi thì không lưu gì → { savedAt, count }
 *  - changes:  [{ code, date, choice, auto, onlyIfEmpty }] · auto = suất máy tô theo thói quen
 *  - defaults: [{ code, choice: 'main' | 'banh' }] thói quen mới của từng người
 *  - filled:   [{ code, until }] quản lý đã xác nhận tới ngày nào (màn của nhân viên không tự đăng ký thêm các ngày này)
 */
export const confirmTeam = (manager, body) => put(`/api/Managers/${enc(manager)}/Confirm`, body);

/* ---------------- Bếp ---------------- */

/** Danh sách suất hôm nay + trạng thái đã lấy → { date, menu, slots, items } */
export const getKitchenToday = () => get('/api/Kitchen/Today');

/** Quét thẻ khi phát suất → result: 'ok' | 'already' | 'not_registered' | 'early' | 'over'
 *  not_registered + canWalk: bếp được chọn "Lấy bánh" → gọi lại với walk = true → phát Bánh ngọt, tính là không đăng ký mà lấy (walk) */
export const pickup = (code, walk = false) => post('/api/Kitchen/Pickups', walk ? { code, walk: true } : { code });

/** Kế hoạch bếp 14 ngày → { generatedAt, days, picked } */
export const getKitchenPlan = () => get('/api/Kitchen/Plan?days=14');

/* ---------------- IT: thực đơn + kho món ---------------- */

/** Thực đơn từ hôm nay, tối đa MENU_MAX ngày: [{ date, main, banh }]. Ngày chưa lên món: main / banh = null */
export const getMenu = async (days = MENU_MAX) =>
  (await get(`/api/Menu?days=${Math.min(days, MENU_MAX)}`)).map((d) => ({
    date: d.date,
    main: d.menu?.main && !d.menu.main.empty ? d.menu.main : null,
    banh: d.menu?.banh && !d.menu.banh.empty ? d.menu.banh : null,
  }));

/** (Không còn dùng — sửa món qua kho món: saveDish) */
export const updateMenuItem = () => Promise.reject(new ApiError('UNSUPPORTED', 'Sửa món trong kho món'));

/** Kho món: [{ id, type: 'main'|'banh', name, img, kind, c1, c2, bg }] */
export const getDishes = () => get('/api/Dishes');

/** Thêm món (không có id) hoặc sửa món (có id — chỉ gửi phần thay đổi) */
export function saveDish(dish) {
  const { id, ...rest } = dish;
  return id ? put(`/api/Dishes/${id}`, rest) : post('/api/Dishes', rest);
}

/** Xóa món khỏi kho — còn ngày đang dùng → IN_USE */
export const deleteDish = (id) => del(`/api/Dishes/${id}`);

/**
 * Nhập thực đơn từ Excel 1 lần: items [{ date, main: { name, img }, banh: { name, img } | null }], overwrite
 * → { days, set, kept, skipped, created, imgFilled }
 */
export const importMenu = (items, overwrite) => post('/api/Menu/Import', { items, overwrite });

/**
 * Chọn món trong kho cho 1 hoặc nhiều ngày. dishId là mảng nhiều món → xếp xoay vòng theo ngày.
 * Trả về số ngày đã đổi.
 */
export const setMenuDish = async (dates, opt, dishId) =>
  (await put(`/api/Menu/${opt}`, { dates: [].concat(dates), dishIds: [].concat(dishId) })).count;

/** Để trống món (opt) của 1 hoặc nhiều ngày để chọn lại sau — BE không tự gắn món lại. Trả về số ngày đã để trống. */
export const clearMenuDish = async (dates, opt) =>
  (await post(`/api/Menu/${opt}/Clear`, { dates: [].concat(dates) })).count;

/* ---------------- Thống kê toàn công ty (quản lý / bếp / admin / IT) ---------------- */

/**
 * Suất ăn của toàn bộ nhân viên (trừ tổ bếp) từ ngày from → to (số ngày so với hôm nay; âm = đã qua, tối đa 13).
 * → { generatedAt, noShowAfter, days[], slots[], people[{ code, name, dept, plant, shift, shiftName, meals[] }] }
 * meals[i].st: ate | skip | wait | walk | reg | none | off
 */
export const getReport = async (manager, from = 0, to = 0) =>
  mergeReport(await get(`/api/Reports/Company?viewer=${enc(manager)}&from=${from}&to=${to}`));

/* ---------------- Quản lý: tình hình nhóm ---------------- */

/** Tình hình suất ăn của nhóm trong `span` ngày đã qua → { span, days, people, prev, generatedAt } */
export const getTeamStats = (manager, span = 30) => get(`/api/Managers/${enc(manager)}/TeamStats?days=${span}`);

/* ---------------- tiện ích demo ---------------- */

/** Bản chạy thật không có đặt lại dữ liệu */
export const resetDemo = () => Promise.reject(new ApiError('UNSUPPORTED', 'Bản chạy thật không có đặt lại dữ liệu'));
