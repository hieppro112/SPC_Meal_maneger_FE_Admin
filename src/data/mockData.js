/**
 * DỮ LIỆU MẪU (hard-code) — chỉ dùng cho bản demo frontend.
 * Khi có backend, toàn bộ file này sẽ được thay bằng dữ liệu từ SQL Server
 * thông qua các hàm trong src/api/index.js.
 */
import { addDays, keyOf, mod, today } from '../utils/date';

/** Mốc chu kỳ ca 4 làm – 2 nghỉ */
const ANCHOR = new Date(2026, 11, 1);
export const dayIdx = (d) => Math.round((d - ANCHOR) / 864e5);

export const SHIFTS = {
  HC: { code: 'HC', name: 'Ca HC', desc: 'Làm T2–T7', works: (d) => d.getDay() !== 0 },
  A: { code: 'A', name: 'Ca A', desc: 'Làm 4 nghỉ 2', works: (d) => mod(dayIdx(d), 6) < 4 },
  B: { code: 'B', name: 'Ca B', desc: 'Làm 4 nghỉ 2', works: (d) => mod(dayIdx(d) + 3, 6) < 4 },
};

export const EMPLOYEES = {
  '23098': { name: 'Nguyễn Văn An', title: 'IT staff', band: 'Band7', dept: 'KCommon/PE IT', date: '06-Apr-26', shift: 'HC' },
  '23004': { name: 'Trần Thị Bình', title: 'Operator', band: 'Band3', dept: 'Production/Assembly', date: '15-Jan-27', shift: 'A' },
  '22847': { name: 'Tổ bếp', title: 'Kitchen staff', band: 'Band2', dept: 'GA/Canteen', date: '01-Mar-27', shift: 'HC' },
  '23111': { name: 'Lê Minh Châu', title: 'Warehouse staff', band: 'Band3', dept: 'SCM/Warehouse', date: '20-Aug-26', shift: 'B' },
};
export const EXTRA_CODES = [
  'Phạm Quốc Dũng', 'Võ Thị Hà', 'Đặng Minh Khoa', 'Bùi Thu Lan', 'Hoàng Gia Long', 'Ngô Thanh Mai', 'Đỗ Hữu Nam',
  'Lý Bảo Ngọc', 'Trịnh Văn Phúc', 'Mai Anh Quân', 'Dương Thị Sen', 'Cao Đức Tài', 'Hồ Ngọc Uyên', 'Lâm Tuấn Vũ',
  'Tạ Quang Huy', 'Phan Thị Yến', 'Kiều Minh Trí', 'Vương Thu Trang', 'Châu Văn Lực', 'Tôn Nữ Hạnh', 'Đinh Công Sơn',
  'La Thị Kim', 'Quách Bảo Duy', 'Lưu Hoài Thương', 'Huỳnh Tấn Phát', 'Mạc Thị Nhung', 'Thái Đình Khang', 'Từ Ngọc Diệp',
].map((name, i) => {
  const code = String(23010 + i * 7);
  EMPLOYEES[code] = { name, title: 'Operator', band: 'Band2', dept: 'Production', date: '01-Jan-27', shift: ['A', 'B', 'HC'][i % 3] };
  return code;
});

/** Quản lý mẫu (Band 4) — người duy nhất vào được bản quản lý */
EMPLOYEES['2111'] = { name: 'Phạm Thanh Tùng', title: 'Supervisor', band: 'Band4', dept: 'Production/Assembly', date: '10-Feb-26', shift: 'HC' };

/**
 * Mã được vào bản quản lý. Hiện hard-code 2111.
 * Sau này BE kiểm tra theo Band >= 4 trong dữ liệu nhân sự.
 */
export const MANAGER_CODES = ['2111'];

/** Admin mẫu (Band 4 + quyền admin): vào màn đăng ký như quản lý, có thêm nút Báo cáo. Sau này BE kiểm tra theo quyền admin. */
EMPLOYEES['7241'] = { name: 'Trần Thị Trúc Linh', title: 'GA Admin', band: 'Band4', dept: 'GA/Canteen', date: '01-Jan-27', shift: 'HC' };
export const ADMIN_CODES = ['7241'];

/** Thư mục ảnh trên server: mỗi món 1 thư mục "NN_Tên món" theo đúng thứ tự này (01 → 14); bánh mì là "00_" + tên BANH */
export const DISHES = [
  { name: 'Cơm gà xối mỡ', kind: 'rice', c1: '#f0a53a', c2: '#b9531a', bg: '#fdf1dc' },
  { name: 'Bún bò Huế', kind: 'bowl', c1: '#d9542b', c2: '#7a2e1c', bg: '#fde6dc' },
  { name: 'Cơm sườn nướng', kind: 'rice', c1: '#c9692b', c2: '#6e3315', bg: '#fbeadb' },
  { name: 'Phở bò tái', kind: 'bowl', c1: '#e9c58a', c2: '#9c4a3a', bg: '#f7efe0' },
  { name: 'Cơm cá kho tộ', kind: 'rice', c1: '#9a5a2c', c2: '#4a2a14', bg: '#f4e8dc' },
  { name: 'Hủ tiếu Nam Vang', kind: 'bowl', c1: '#f3d9a0', c2: '#d0573b', bg: '#fbf3e1' },
  { name: 'Cơm thịt kho trứng', kind: 'rice', c1: '#b8672e', c2: '#f4c542', bg: '#fcefd8' },
  { name: 'Mì xào hải sản', kind: 'bowl', c1: '#e2b35a', c2: '#e0603c', bg: '#fdf0dd' },
  { name: 'Cơm chiên Dương Châu', kind: 'rice', c1: '#f2c14e', c2: '#d9622b', bg: '#fdf4dc' },
  { name: 'Bún thịt nướng', kind: 'bowl', c1: '#f5e1b8', c2: '#a8552a', bg: '#fbf0e0' },
  { name: 'Cơm bò lúc lắc', kind: 'rice', c1: '#8e4a2a', c2: '#3f1f10', bg: '#f6e7dc' },
  { name: 'Bánh canh cua', kind: 'bowl', c1: '#f0a35e', c2: '#c4462b', bg: '#fdeadb' },
  { name: 'Cơm tấm bì chả', kind: 'rice', c1: '#d98a3a', c2: '#f3d27a', bg: '#fcf0dc' },
  { name: 'Miến gà', kind: 'bowl', c1: '#f4e6c4', c2: '#c98a3c', bg: '#faf3e3' },
];
export const BANH = { name: 'Bánh mì thịt + sữa đậu nành', kind: 'bread', c1: '#e7ad58', c2: '#a96523', bg: '#eef4e6' };

/** Số ngày hiển thị cho nhân viên: hôm nay (đã chốt) + 13 ngày tới */
export const DAYS = 14;
/** Số ngày IT quản lý thực đơn */
export const MENU_DAYS = 15;

/** Số giờ OT mẫu theo nhân viên + ngày (sau này lấy từ DB) */
export const otHours = (code, d) => 1 + (mod(Number(code) + dayIdx(d) * 3, 5) % 2);
/** Giờ ăn theo số giờ OT: OT 1h ăn 18:00, OT 2h ăn 19:00 */
export const mealTime = (ot) => (ot >= 2 ? '19:00' : '18:00');

export function buildMenu() {
  const m = {};
  for (let i = 0; i < MENU_DAYS; i++) {
    const d = addDays(today(), i);
    m[keyOf(d)] = { main: { ...DISHES[mod(dayIdx(d), DISHES.length)], img: null }, banh: { ...BANH, img: null } };
  }
  return m;
}

/** Trạng thái đăng ký + nhận suất ban đầu cho demo */
export function seed() {
  const regs = {}, picked = {};
  const t = today(), tk = keyOf(t);
  const fut = Array.from({ length: DAYS - 1 }, (_, i) => addDays(t, i + 1));
  regs['23098'] = { [tk]: 'main' };
  fut.forEach((d, i) => { if (SHIFTS.HC.works(d) && i !== 4 && i !== 9) regs['23098'][keyOf(d)] = i % 4 === 2 ? 'banh' : 'main'; });
  regs['23004'] = { [tk]: 'banh', [keyOf(fut[0])]: 'main', [keyOf(fut[1])]: 'banh' };
  picked[tk] = {};
  EXTRA_CODES.forEach((c, i) => { regs[c] = { [tk]: i % 4 === 3 ? 'banh' : 'main' }; });
  ['17:58', '18:01', '18:02', '18:04', '18:05'].forEach((tm, i) => { picked[tk][EXTRA_CODES[i]] = tm; });
  return { regs, picked, menu: buildMenu() };
}
