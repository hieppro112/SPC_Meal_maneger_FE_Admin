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
 *  - Hôm nay chốt sổ lúc CUTOFF (10:00, BE kiểm tra bằng giờ server). Sau giờ đó vẫn đăng ký được nhưng chỉ
 *    Bánh ngọt = "đăng ký bất thường": late = giờ đăng ký 'HH:MM'
 */
import { CUTOFF, MENU_MAX } from '../data/mockData';
import { hhmm } from '../utils/date';

export const BASE_URL = (import.meta.env.VITE_API_URL || 'http://192.168.122.15:5045').replace(/\/+$/, '');

/** Bản chạy thật: ẩn các nút "Đặt lại dữ liệu demo" */
export const IS_DEMO = false;

export class ApiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const enc = encodeURIComponent;

async function call(method, path, body) {
  let res;
  try {
    res = await fetch(BASE_URL + path, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('NETWORK', 'Không kết nối được máy chủ, thử lại sau');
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
const get = (path) => call('GET', path);
const put = (path, body) => call('PUT', path, body);
const post = (path, body) => call('POST', path, body);
const del = (path) => call('DELETE', path);

/* ---------------- Chốt sổ hôm nay ---------------- */
export { CUTOFF };
/** Đã qua giờ chốt sổ hôm nay chưa (giờ máy — chỉ để hiển thị; BE kiểm tra lại bằng giờ server) */
export const isClosed = (now = hhmm()) => now >= CUTOFF;

/* ---------------- Đăng nhập ---------------- */

/**
 * Quét MSNV → thông tin nhân viên: { code, name, title, band, dept, group, date, shift, role }.
 * role: 'kitchen' (Group Cook) | 'it' (Group EM, PE IT) | 'admin' | 'employee'.
 * Màn nào được vào: xem utils/route.js (theo role + Band).
 */
export const login = (code) => get(`/api/Employees/${enc(code)}`);

/* ---------------- Nhân viên ---------------- */

/** Lịch 14 ngày (hôm nay + 13 ngày tới) kèm món, giờ ăn, lựa chọn, late (hôm nay) → { days, lastSavedAt } */
export const getSchedule = (code) => get(`/api/Employees/${enc(code)}/Schedule`);

/**
 * Lưu lựa chọn cho 1 hoặc nhiều ngày (choice=null để hủy). Ngày đã qua → LOCKED; hôm nay theo giờ chốt sổ.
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

/* ---------------- Bếp ---------------- */

/** Danh sách suất hôm nay + trạng thái đã lấy → { date, menu, slots, items } */
export const getKitchenToday = () => get('/api/Kitchen/Today');

/** Quét thẻ khi phát suất → result: 'ok' | 'already' | 'not_registered' */
export const pickup = (code) => post('/api/Kitchen/Pickups', { code });

/** Kế hoạch bếp 14 ngày → { generatedAt, days, picked } */
export const getKitchenPlan = () => get('/api/Kitchen/Plan?days=14');

/* ---------------- IT: thực đơn + kho món ---------------- */

/** Thực đơn từ hôm nay, tối đa MENU_MAX ngày: [{ date, main, banh }]. Ngày chưa lên món: main / banh = null */
export const getMenu = async (days = MENU_MAX) =>
  (await get(`/api/Menu?days=${Math.min(days, MENU_MAX)}`)).map((d) => ({ date: d.date, main: d.menu?.main || null, banh: d.menu?.banh || null }));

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
 * Chọn món trong kho cho 1 hoặc nhiều ngày. dishId là mảng nhiều món → xếp xoay vòng theo ngày.
 * Trả về số ngày đã đổi.
 */
export const setMenuDish = async (dates, opt, dishId) =>
  (await put(`/api/Menu/${opt}`, { dates: [].concat(dates), dishIds: [].concat(dishId) })).count;

/* ---------------- Thống kê toàn công ty (quản lý / bếp / admin / IT) ---------------- */

/**
 * Suất ăn của toàn bộ nhân viên (trừ tổ bếp) từ ngày from → to (số ngày so với hôm nay; âm = đã qua, tối đa 13).
 * → { generatedAt, noShowAfter, days[], slots[], people[{ code, name, dept, plant, shift, shiftName, meals[] }] }
 * meals[i].st: ate | skip | wait | walk | reg | none | off
 */
export const getReport = (manager, from = 0, to = 0) =>
  get(`/api/Reports/Company?viewer=${enc(manager)}&from=${from}&to=${to}`);

/* ---------------- Quản lý: tình hình nhóm ---------------- */

/** Tình hình suất ăn của nhóm trong `span` ngày đã qua → { span, days, people, prev, generatedAt } */
export const getTeamStats = (manager, span = 30) => get(`/api/Managers/${enc(manager)}/TeamStats?days=${span}`);

/* ---------------- tiện ích demo ---------------- */

/** Bản chạy thật không có đặt lại dữ liệu */
export const resetDemo = () => Promise.reject(new ApiError('UNSUPPORTED', 'Bản chạy thật không có đặt lại dữ liệu'));
