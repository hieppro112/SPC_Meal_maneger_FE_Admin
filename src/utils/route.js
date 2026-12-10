/**
 * Quy tắc vào màn hình sau khi quét thẻ (1 trang web chung cho nhân viên, quản lý, bếp, IT).
 *
 * Band: số càng NHỎ cấp càng CAO → "từ Band 5 trở lên" = Band 1 … Band 5.
 *
 *  | Ai                                    | Vào màn                                          |
 *  |---------------------------------------|--------------------------------------------------|
 *  | Group Cook (role kitchen)             | Bếp                                              |
 *  | Group EM / PE IT (role it), Band 1–5  | Màn chọn: Đăng ký cho nhân viên / Trang quản lý  |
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

/** Màn đầu tiên sau khi đăng nhập: 'kitchen' | 'choose' | 'admin' | 'team' | 'emp' */
export function routeFor(emp) {
  if (emp?.role === 'kitchen') return 'kitchen';
  if (emp?.role === 'it') return isManager(emp) ? 'choose' : 'admin';
  return isManager(emp) ? 'team' : 'emp';
}

/** Tên màn để hiện "Đang vào màn hình …" */
export const SCREEN_NAME = {
  emp: 'Nhân viên',
  kitchen: 'Bếp',
  admin: 'Quản lý Meal Manager',
  team: 'Đăng ký cho nhân viên',
  choose: 'chọn chức năng',
};
