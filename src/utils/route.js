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

/** Tên màn để hiện "Đang vào màn hình …" */
export const SCREEN_NAME = {
  emp: 'Nhân viên',
  kitchen: 'Bếp',
  admin: 'Quản lý Meal Manager',
  team: 'Đăng ký cho nhân viên',
};
