/**
 * Quy tắc vào màn hình sau khi quét thẻ (1 trang web chung cho nhân viên, quản lý, bếp, IT).
 *
 * Band: số càng NHỎ cấp càng CAO → "từ Band 5 trở lên" = Band 1 … Band 5.
 *
 *  | Ai                                    | Vào màn                                          |
 *  |---------------------------------------|--------------------------------------------------|
 *  | Group Cook (role kitchen)             | Bếp                                              |
 *  | Group EM / PE IT (role it), Band 1–5  | Đăng ký cho nhân viên (có nút chuyển sang Meal Manager) |
 *  | Admin (mã 7241): giống hệt IT theo Band ở 2 dòng trên/dưới                                |
 *  | Group EM / PE IT (role it), Band 6+   | Trang quản lý Meal Manager                       |
 *  | Còn lại, Band 1–5                     | Đăng ký cho nhân viên của mình                   |
 *  | Còn lại, Band 6+ (hoặc không có Band) | Màn nhân viên (tự đăng ký)                       |
 */

/** Band 1 → 5 là quản lý (cùng quy tắc với BE: EmployeeRules.ManagerMaxBand) */
export const MANAGER_MAX_BAND = 5;

/** "Band5" → 5 · rỗng / không có số → 0 */
export const bandNo = (band) => Number(String(band ?? '').replace(/\D/g, '')) || 0;

/** Quản lý = Band 1–5. Ưu tiên cờ isManager nếu BE trả về. */
export const isManager = (emp) => {
  if (typeof emp?.isManager === 'boolean') return emp.isManager;
  const b = bandNo(emp?.band);
  return b >= 1 && b <= MANAGER_MAX_BAND;
};

/** Vào được trang Meal Manager (Nhân viên / Bếp / Thực đơn): IT (EM, PE IT) + admin (quyền ngang IT) */
export const isMealManager = (emp) => emp?.role === 'it' || emp?.role === 'admin';

/** IT / admin từ Band 5 trở lên: có cả màn đăng ký cho nhóm lẫn trang Meal Manager, chuyển qua lại bằng nút */
export const canSwitch = (emp) => isMealManager(emp) && isManager(emp);

/** Màn đầu tiên sau khi đăng nhập: 'kitchen' | 'admin' | 'team' | 'emp' */
export function routeFor(emp) {
  if (emp?.role === 'kitchen') return 'kitchen';
  if (isMealManager(emp)) return isManager(emp) ? 'team' : 'admin';
  return isManager(emp) ? 'team' : 'emp';
}

/* ---------------- đường dẫn trên thanh địa chỉ (dạng #/…, chạy được trên máy chủ tĩnh) ---------------- */

/** 2 màn của trang Meal Manager (đã bỏ tab Nhân viên) */
export const IT_SCREENS = ['kitchen', 'admin'];

/** Màn → đường dẫn. Màn emp/kitchen của IT nằm dưới /meal-manager, của nhân viên/bếp thì không. */
const PATH = { home: '/', team: '/nhom', teamStats: '/nhom/thong-ke', report: '/bao-cao', emp: '/nhan-vien', kitchen: '/bep', admin: '/thuc-don' };
export function pathFor(screen, emp) {
  if (isMealManager(emp) && IT_SCREENS.includes(screen)) return '/meal-manager' + PATH[screen];
  return PATH[screen] || '/';
}
/** Đường dẫn → màn ('' nếu không nhận ra) */
export function screenOf(path) {
  const p = String(path || '/').replace(/^#/, '').replace(/^\/meal-manager/, '').replace(/\/+$/, '') || '/';
  return Object.keys(PATH).find((k) => PATH[k] === p) || '';
}
/** Người này có được mở màn đó không (chưa đăng nhập: chỉ trang chủ) */
export function canOpen(emp, screen) {
  if (!emp) return screen === 'home';
  if (screen === routeFor(emp)) return true;
  if (screen === 'teamStats') return canOpen(emp, 'team');   // "Thống kê nhóm": ai có màn đăng ký cho nhóm thì xem được
  if (isMealManager(emp)) return IT_SCREENS.includes(screen) || (canSwitch(emp) && (screen === 'team' || screen === 'report'));
  return false;
}

/** Tên màn để hiện "Đang vào màn hình …" */
export const SCREEN_NAME = {
  emp: 'Nhân viên',
  kitchen: 'Bếp',
  admin: 'Quản lý Meal Manager',
  team: 'Đăng ký cho nhân viên',
  teamStats: 'Thống kê suất ăn nhóm',
};
