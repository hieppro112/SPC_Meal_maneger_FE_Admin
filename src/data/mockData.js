/**
 * DỮ LIỆU MẪU (hard-code) — chỉ dùng cho bản demo frontend.
 * Khi có backend, toàn bộ file này sẽ được thay bằng dữ liệu từ SQL Server
 * thông qua các hàm trong src/api/index.js.
 */
import { addDays, keyOf, mod, today, hhmm } from '../utils/date';

/** 'HH:MM' + n phút */
const addMin = (t, n) => {
  const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + n;
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Mốc chu kỳ ca 4 làm – 2 nghỉ */
const ANCHOR = new Date(2026, 11, 1);
export const dayIdx = (d) => Math.round((d - ANCHOR) / 864e5);

/**
 * Ca làm việc: HC (hành chính) · A1, B1 = làm NGÀY · A2, B2 = làm ĐÊM.
 * group: nhóm giờ ăn — DAY (A1, B1) | NIGHT (A2, B2) | HC. Ca cùng nhóm ăn cùng đợt.
 * works: lịch làm mẫu (4 làm – 2 nghỉ, mỗi ca lệch nhau) — sau này lấy từ lịch ca thật.
 */
export const SHIFTS = {
  HC: { code: 'HC', name: 'Ca HC', group: 'HC', desc: 'Hành chính · làm T2–T7', works: (d) => d.getDay() !== 0 },
  A1: { code: 'A1', name: 'Ca A1', group: 'DAY', desc: 'Làm ngày · 4 làm 2 nghỉ', works: (d) => mod(dayIdx(d), 6) < 4 },
  B1: { code: 'B1', name: 'Ca B1', group: 'DAY', desc: 'Làm ngày · 4 làm 2 nghỉ', works: (d) => mod(dayIdx(d) + 2, 6) < 4 },
  A2: { code: 'A2', name: 'Ca A2', group: 'NIGHT', desc: 'Làm đêm · 4 làm 2 nghỉ', works: (d) => mod(dayIdx(d) + 3, 6) < 4 },
  B2: { code: 'B2', name: 'Ca B2', group: 'NIGHT', desc: 'Làm đêm · 4 làm 2 nghỉ', works: (d) => mod(dayIdx(d) + 5, 6) < 4 },
};
/** Nhóm giờ ăn: tên hiện ở màn bếp */
export const SHIFT_GROUPS = {
  DAY: { name: 'Ca A1, B1', desc: 'Làm ngày' },
  NIGHT: { name: 'Ca A2, B2', desc: 'Làm đêm' },
  HC: { name: 'Ca HC', desc: 'Hành chính' },
};
/** Ca (A1/B1/A2/B2/HC) hoặc nhóm (DAY/NIGHT/HC) → nhóm giờ ăn */
export const groupOf = (shift) => SHIFTS[shift]?.group || (SHIFT_GROUPS[shift] ? shift : 'HC');

/**
 * Giờ ăn theo nhóm ca + số giờ OT (theo quy định bếp):
 *  - Ca A1, B1 (làm ngày), HC: ăn SAU ca     - Ca A2, B2 (làm đêm): ăn TRƯỚC ca
 * Mỗi dòng là một "đợt phát" ở màn bếp.
 */
export const MEAL_SLOTS = [
  { group: 'DAY', ot: 1.25, time: '16:50', timing: 'after' },
  { group: 'DAY', ot: 2.25, time: '17:50', timing: 'after' },
  { group: 'HC', ot: 1, time: '18:00', timing: 'after' },
  { group: 'NIGHT', ot: 2.25, time: '18:10', timing: 'before' },
  { group: 'HC', ot: 2, time: '19:00', timing: 'after' },
  { group: 'NIGHT', ot: 1.25, time: '19:10', timing: 'before' },
];
export const slotOf = (shift, ot) => MEAL_SLOTS.find((s) => s.group === groupOf(shift) && s.ot === ot) || null;

/**
 * Nhân viên mẫu (giống cột của bảng DATASPC): group = cột Group, band = cột Bnd.
 * Band số càng NHỎ cấp càng CAO; Band 1–5 là quản lý (xem utils/route.js).
 */
export const EMPLOYEES = {
  '23098': { name: 'Nguyễn Văn An', title: 'IT staff', band: 'Band7', group: 'PE IT', dept: 'KCommon/PE IT', date: '06-Apr-26', shift: 'HC' },
  '2205': { name: 'Lê Hoàng Quân', title: 'IT Manager', band: 'Band4', group: 'EM', dept: 'KCommon/EM', date: '12-May-24', shift: 'HC' },
  '2111': { name: 'Phạm Thanh Tùng', title: 'Supervisor', band: 'Band4', group: 'KM Assy', dept: 'Production/Assembly', date: '10-Feb-26', shift: 'HC' },
  '23004': { name: 'Trần Thị Bình', title: 'Operator', band: 'Band7', group: 'KM Assy', dept: 'Production/Assembly', date: '15-Jan-27', shift: 'A1' },
  '22847': { name: 'Tổ bếp', title: 'Kitchen staff', band: 'Band7', group: 'Cook', dept: 'GA/Canteen', date: '01-Mar-27', shift: 'HC' },
  '23111': { name: 'Lê Minh Châu', title: 'Warehouse staff', band: 'Band7', group: 'SCM WH', dept: 'SCM/Warehouse', date: '20-Aug-26', shift: 'A2' },
};
export const EXTRA_CODES = [
  'Phạm Quốc Dũng', 'Võ Thị Hà', 'Đặng Minh Khoa', 'Bùi Thu Lan', 'Hoàng Gia Long', 'Ngô Thanh Mai', 'Đỗ Hữu Nam',
  'Lý Bảo Ngọc', 'Trịnh Văn Phúc', 'Mai Anh Quân', 'Dương Thị Sen', 'Cao Đức Tài', 'Hồ Ngọc Uyên', 'Lâm Tuấn Vũ',
  'Tạ Quang Huy', 'Phan Thị Yến', 'Kiều Minh Trí', 'Vương Thu Trang', 'Châu Văn Lực', 'Tôn Nữ Hạnh', 'Đinh Công Sơn',
  'La Thị Kim', 'Quách Bảo Duy', 'Lưu Hoài Thương', 'Huỳnh Tấn Phát', 'Mạc Thị Nhung', 'Thái Đình Khang', 'Từ Ngọc Diệp',
].map((name, i) => {
  const code = String(23010 + i * 7);
  EMPLOYEES[code] = { name, title: 'Operator', band: 'Band8', group: 'KM Assy', dept: 'Production', date: '01-Jan-27', shift: ['A1', 'A2', 'HC', 'B1', 'B2'][i % 5] };
  return code;
});

/** Group → quyền (giống BE: EmployeeRules.RoleByGroup). Group khác = nhân viên thường */
export const ROLE_BY_GROUP = { Cook: 'kitchen', 'PE IT': 'it', EM: 'it' };

/** Admin mẫu (Band 4 + quyền admin): vào màn đăng ký như quản lý, có thêm nút Báo cáo. Sau này BE kiểm tra theo quyền admin. */
EMPLOYEES['7241'] = { name: 'Trần Thị Trúc Linh', title: 'GA Admin', band: 'Band4', group: 'GA', dept: 'GA/Canteen', date: '01-Jan-27', shift: 'HC' };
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

/** Mức OT theo nhóm ca: HC 1h/2h; A1, B1, A2, B2 1.25h/2.25h */
export const OT_OPTIONS = { HC: [1, 2], DAY: [1.25, 2.25], NIGHT: [1.25, 2.25] };
/** Các mức OT của 1 ca (A1/B1/A2/B2/HC) */
export const otOptions = (shift) => OT_OPTIONS[groupOf(shift)] || OT_OPTIONS.HC;
/** Số giờ OT mẫu theo nhân viên + ngày + ca (sau này lấy từ DB) */
export const otHours = (code, d, shift = 'HC') => otOptions(shift)[mod(Number(code) + dayIdx(d) * 3, 5) % 2];
/** Giờ ăn theo ca + số giờ OT (xem MEAL_SLOTS) */
export const mealTime = (shift, ot) => slotOf(shift, ot)?.time || '18:00';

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
  const now = hhmm();
  EXTRA_CODES.forEach((c, i) => {
    regs[c] = { [tk]: i % 4 === 3 ? 'banh' : 'main' };
    // đợt đã tới giờ: phần lớn đã lấy (vài người chưa tới lấy)
    const sh = EMPLOYEES[c].shift, slot = mealTime(sh, otHours(c, t, sh));
    if (slot <= now && i % 5 !== 4) picked[tk][c] = addMin(slot, 1 + (i % 6));
  });
  return { regs, picked, menu: buildMenu() };
}
