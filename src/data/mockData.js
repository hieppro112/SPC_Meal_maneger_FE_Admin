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
 * Ca làm việc: HC (hành chính) · A1, B1 = làm NGÀY · B2 = làm ĐÊM (ca A3 đã bỏ — không có suất ăn tăng ca).
 * group: nhóm giờ ăn — mỗi ca 1 nhóm riêng (= mã ca), vì mỗi ca + mức OT có khung giờ ăn riêng.
 * works: lịch làm mẫu — bản thật lấy từ lịch OT (KVH.dbo.OTM_OTSchedule).
 */
export const SHIFTS = {
  HC: { code: 'HC', name: 'Ca HC', group: 'HC', desc: '08:00 – 17:00 · làm 6 ngày (T2–T7)', works: (d) => d.getDay() !== 0 },
  A1: { code: 'A1', name: 'Ca A1', group: 'A1', desc: '06:00 – 14:00 · làm 6 ngày (T2–T7)', works: (d) => d.getDay() !== 0 },
  B1: { code: 'B1', name: 'Ca B1', group: 'B1', desc: '06:00 – 15:35 · làm 4 nghỉ 2', works: (d) => mod(dayIdx(d), 6) < 4 },
  B2: { code: 'B2', name: 'Ca B2', group: 'B2', desc: '20:25 – 06:00 · làm 4 nghỉ 2', works: (d) => mod(dayIdx(d) + 3, 6) < 4 },
};
/** Nhóm giờ ăn: tên hiện ở màn bếp (thứ tự = thứ tự hiện ở dòng "Giờ ăn") */
export const SHIFT_GROUPS = {
  B1: { name: 'Ca B1', desc: 'Làm ngày' },
  A1: { name: 'Ca A1', desc: 'Làm ngày' },
  HC: { name: 'Ca HC', desc: 'Hành chính' },
  B2: { name: 'Ca B2', desc: 'Làm đêm' },
};
/** Ca (A1/B1/B2/HC) → nhóm giờ ăn */
export const groupOf = (shift) => SHIFTS[shift]?.group || (SHIFT_GROUPS[shift] ? shift : 'HC');
/** Giờ CHỐT SỔ: suất của ngày D chốt lúc CUTOFF của NGÀY HÔM TRƯỚC (D-1) — vd. trước 14:00 hôm nay phải đăng ký xong cho ngày mai.
    Trước giờ chốt: đổi / hủy thoải mái · sau giờ chốt: suất đã có bị khóa, người chưa có suất vẫn đăng ký được nhưng CHỈ Bánh ngọt
    và tính là "đăng ký bất thường" (bếp đã lên số nấu món chính). → hôm nay luôn đã chốt, ngày mai chốt từ 14:00 hôm nay. */
export const CUTOFF = '14:00';

/**
 * KHUNG GIỜ ĂN theo ca + số giờ OT (quy định bếp "How to arrange OT meal service time"):
 *   B1 OT 1.25h (ra 16:50) 16:50–17:20 · OT 2.25h (ra 17:50) 17:50–18:20       ăn SAU ca
 *   A1 OT 2h    (ra 17:00) 17:00–17:30 · OT 3h    (ra 18:00) 18:00–18:30       ăn SAU ca (đã trừ 1 tiếng nghỉ)
 *   HC có OT (1h / 2h)     18:00–18:30 (đi ăn sau 18:02)                       ăn SAU ca
 *   B2 OT 2.25h (vào 18:10) 17:30–18:05 · OT 1.25h (vào 19:10) 18:30–19:00     ăn TRƯỚC ca
 * Bếp chỉ phát trong khung [time, end] (BE chặn quét ngoài khung). Mỗi dòng là một "đợt phát" ở màn bếp.
 */
export const MEAL_SLOTS = [
  { group: 'B1', ot: 1.25, time: '16:50', end: '17:20', timing: 'after' },
  { group: 'A1', ot: 2, time: '17:00', end: '17:30', timing: 'after' },
  { group: 'B2', ot: 2.25, time: '17:30', end: '18:05', timing: 'before' },
  { group: 'B1', ot: 2.25, time: '17:50', end: '18:20', timing: 'after' },
  { group: 'A1', ot: 3, time: '18:00', end: '18:30', timing: 'after' },
  { group: 'HC', ot: 1, time: '18:00', end: '18:30', timing: 'after' },
  { group: 'HC', ot: 2, time: '18:00', end: '18:30', timing: 'after' },
  { group: 'B2', ot: 1.25, time: '18:30', end: '19:00', timing: 'before' },
];export const slotOf = (shift, ot) => MEAL_SLOTS.find((s) => s.group === groupOf(shift) && s.ot === ot) || null;

/**
 * Nhân viên mẫu (giống cột của bảng DATASPC): group = cột Group, band = cột Bnd.
 * dept = bộ phận · plant = xưởng / khu làm việc (TÊN XƯỞNG LÀ MẪU — thay bằng danh mục thật khi có BE).
 * Band số càng NHỎ cấp càng CAO; Band 1–5 là quản lý (xem utils/route.js).
 */
export const EMPLOYEES = {
  '23098': { name: 'Nguyễn Văn An', title: 'IT staff', band: 'Band7', group: 'PE IT', dept: 'KCommon/PE IT', plant: 'Văn phòng', date: '06-Apr-26', shift: 'HC' },
  '2205': { name: 'Lê Hoàng Quân', title: 'IT Manager', band: 'Band4', group: 'EM', dept: 'KCommon/EM', plant: 'Văn phòng', date: '12-May-24', shift: 'HC' },
  '2111': { name: 'Phạm Thanh Tùng', title: 'Supervisor', band: 'Band4', group: 'KM Assy', dept: 'Production/Assembly', plant: 'Xưởng 1', date: '10-Feb-26', shift: 'HC' },
  '23004': { name: 'Trần Thị Bình', title: 'Operator', band: 'Band7', group: 'KM Assy', dept: 'Production/Assembly', plant: 'Xưởng 1', date: '15-Jan-27', shift: 'A1' },
  '22847': { name: 'Tổ bếp', title: 'Kitchen staff', band: 'Band7', group: 'Cook', dept: 'GA/Canteen', plant: 'Nhà ăn', date: '01-Mar-27', shift: 'HC' },
  '23111': { name: 'Lê Minh Châu', title: 'Warehouse staff', band: 'Band7', group: 'SCM WH', dept: 'SCM/Warehouse', plant: 'Xưởng 3', date: '20-Aug-26', shift: 'B2' },
};
/** Bộ phận + xưởng của nhân viên mẫu (1 bộ phận có thể nằm ở nhiều xưởng) */
const AREAS = [['Production/Assembly', 'Xưởng 1'], ['Production/Machining', 'Xưởng 2'], ['Production/Packing', 'Xưởng 3'],
  ['Production/Assembly', 'Xưởng 2'], ['QA/Inspection', 'Xưởng 1'], ['Production/Machining', 'Xưởng 2'], ['QA/Inspection', 'Xưởng 3']];
export const EXTRA_CODES = [
  'Phạm Quốc Dũng', 'Võ Thị Hà', 'Đặng Minh Khoa', 'Bùi Thu Lan', 'Hoàng Gia Long', 'Ngô Thanh Mai', 'Đỗ Hữu Nam',
  'Lý Bảo Ngọc', 'Trịnh Văn Phúc', 'Mai Anh Quân', 'Dương Thị Sen', 'Cao Đức Tài', 'Hồ Ngọc Uyên', 'Lâm Tuấn Vũ',
  'Tạ Quang Huy', 'Phan Thị Yến', 'Kiều Minh Trí', 'Vương Thu Trang', 'Châu Văn Lực', 'Tôn Nữ Hạnh', 'Đinh Công Sơn',
  'La Thị Kim', 'Quách Bảo Duy', 'Lưu Hoài Thương', 'Huỳnh Tấn Phát', 'Mạc Thị Nhung', 'Thái Đình Khang', 'Từ Ngọc Diệp',
].map((name, i) => {
  const code = String(23010 + i * 7), [dept, plant] = AREAS[i % AREAS.length];
  EMPLOYEES[code] = { name, title: 'Operator', band: 'Band8', group: 'KM Assy', dept, plant, date: '01-Jan-27', shift: ['A1', 'B2', 'HC', 'B1', 'B2'][i % 5] };
  return code;
});

/** Group → quyền (giống BE: EmployeeRules.RoleByGroup). Group khác = nhân viên thường */
export const ROLE_BY_GROUP = { Cook: 'kitchen', 'PE IT': 'it', EM: 'it' };

/** Admin mẫu (Band 4 + quyền admin): vào màn đăng ký như quản lý, Thống kê xem được toàn công ty. Sau này BE kiểm tra theo quyền admin. */
EMPLOYEES['7241'] = { name: 'Trần Thị Trúc Linh', title: 'GA Admin', band: 'Band4', group: 'GA', dept: 'GA/Canteen', plant: 'Văn phòng', date: '01-Jan-27', shift: 'HC' };
export const ADMIN_CODES = ['7241'];

/** Nhân viên mẫu của admin 7241 (phòng GA): [tên, chức danh, ca] */
export const GA_CODES = [
  ['Nguyễn Thị Hồng Nhung', 'GA Staff', 'HC'], ['Trần Quốc Bảo', 'GA Staff', 'HC'], ['Lê Thị Mỹ Duyên', 'Receptionist', 'HC'],
  ['Phạm Văn Hậu', 'Driver', 'HC'], ['Võ Minh Nhật', 'Driver', 'HC'], ['Đặng Thị Kim Chi', 'Cleaner', 'A1'],
  ['Bùi Văn Thắng', 'Security guard', 'A1'], ['Hoàng Thị Thanh Tâm', 'Cleaner', 'B1'], ['Ngô Đức Trọng', 'Security guard', 'B1'],
  ['Đỗ Thị Bích Ngân', 'Nurse', 'HC'], ['Lý Văn Cường', 'Security guard', 'B2'], ['Mai Thị Phương Thảo', 'Cleaner', 'B2'],
  ['Dương Hoàng Phi', 'Security guard', 'B2'], ['Cao Thị Ngọc Ánh', 'Nurse', 'B2'], ['Hồ Văn Nghĩa', 'Maintenance', 'HC'],
].map(([name, title, shift], i) => {
  const code = String(7302 + i * 9);
  EMPLOYEES[code] = { name, title, band: 'Band7', group: 'GA', dept: 'GA/General Affairs', plant: 'Văn phòng', date: '01-Jan-27', shift };
  return code;
});

/** Số giả ngẫu nhiên 0..1 cố định theo chuỗi (cùng người + cùng ngày → luôn ra cùng kết quả) */
export function rnd(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 2246822507); h ^= h >>> 13;   // trộn thêm: chuỗi chỉ khác 1 chữ cuối vẫn ra số không liên quan
  return ((h >>> 0) % 10000) / 10000;
}

/**
 * NHÂN SỰ MẪU QUY MÔ LỚN: thêm 951 người, 41 tổ → cùng 49 người, 9 bộ phận ở trên là 1.000 người, 50 tổ / bộ phận (không tính tổ bếp).
 * Muốn thử quy mô khác: đổi BULK_PEOPLE hoặc số tổ ở BULK_TEAMS.
 */
const BULK_PEOPLE = 951;
const BULK_TEAMS = [['Assembly', 'Xưởng 1', 14], ['Machining', 'Xưởng 2', 14], ['Packing', 'Xưởng 3', 8], ['Warehouse', 'Xưởng 3', 5]]
  .flatMap(([name, plant, n]) => Array.from({ length: n }, (_, i) => [`${name} · Tổ ${String(i + 1).padStart(2, '0')}`, plant]));
const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'];
const DEM = ['Văn', 'Thị', 'Minh', 'Thanh', 'Quốc', 'Ngọc', 'Hữu', 'Kim', 'Đức', 'Thu'];
const TEN = ['An', 'Bình', 'Châu', 'Dũng', 'Duyên', 'Giang', 'Hà', 'Hải', 'Hạnh', 'Hùng', 'Khoa', 'Lan', 'Linh', 'Long', 'Mai', 'Nam', 'Nga', 'Phong', 'Phúc', 'Quân', 'Sơn', 'Tâm', 'Thảo', 'Trang', 'Tuấn', 'Uyên', 'Vinh', 'Yến'];
const one = (list, key) => list[Math.floor(rnd(key) * list.length)];
export const BULK_CODES = Array.from({ length: BULK_PEOPLE }, (_, i) => {
  const code = String(30001 + i * 3), [dept, plant] = BULK_TEAMS[i % BULK_TEAMS.length];
  EMPLOYEES[code] = { name: [one(HO, code + 'h'), one(DEM, code + 'd'), one(TEN, code + 't')].join(' '), title: 'Operator', band: 'Band8', group: dept.split(' ')[0], dept, plant,
    date: '01-Jan-27', shift: one(['A1', 'A1', 'B1', 'B1', 'B2', 'B2', 'B2', 'B2', 'HC'], code + 's') };
  return code;
});
const BULK = new Set(BULK_CODES);
export const isBulk = (code) => BULK.has(code);
/**
 * Vài xưởng / tổ được CỐ Ý cho lệch để bảng "Điểm bất thường" có cái mà tìm (cộng vào tỉ lệ mẫu 0..1):
 * reg = đăng ký · got = đến lấy · sun = đến lấy riêng Chủ nhật · walk = không đăng ký mà vẫn ăn
 */
export const HABIT = {
  'Xưởng 3': { got: -0.05 },
  'Machining · Tổ 06': { got: -0.12 },
  'Assembly · Tổ 09': { reg: -0.12 },
  'Packing · Tổ 03': { reg: -0.08, walk: 0.45 },
  'Assembly · Tổ 12': { sun: -0.5 },
};
export const habit = (code, k) => (isBulk(code) ? (HABIT[EMPLOYEES[code].dept]?.[k] || 0) + (HABIT[EMPLOYEES[code].plant]?.[k] || 0) : 0);

/** Thư mục ảnh trên server: mỗi món 1 thư mục "NN_Tên món" theo đúng thứ tự này (01 → 14); bánh ngọt là "00_" + tên BANH */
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
export const BANH = { name: 'Bánh ngọt', kind: 'bread', c1: '#e7ad58', c2: '#a96523', bg: '#eef4e6' };

/** Số ngày hiển thị cho nhân viên: hôm nay (đã chốt) + 13 ngày tới */
export const DAYS = 14;
/** Số ngày có sẵn thực đơn mẫu (xoay vòng) khi mới mở demo */
export const MENU_DAYS = 15;
/** IT lên thực đơn trước được tối đa bao nhiêu ngày (tính cả hôm nay) */
export const MENU_MAX = 62;

/** Mức OT theo ca: HC 1h/2h · A1 2h/3h · B1, B2 1.25h/2.25h */
export const OT_OPTIONS = { HC: [1, 2], A1: [2, 3], B1: [1.25, 2.25], B2: [1.25, 2.25] };
/** Các mức OT của 1 ca (A1/B1/B2/HC) */
export const otOptions = (shift) => OT_OPTIONS[groupOf(shift)] || OT_OPTIONS.HC;
/** Số giờ OT mẫu theo nhân viên + ngày + ca (sau này lấy từ DB) */
export const otHours = (code, d, shift = 'HC') => otOptions(shift)[mod(Number(code) + dayIdx(d) * 3, 5) % 2];
/** Giờ ăn theo ca + số giờ OT (xem MEAL_SLOTS) */
export const mealTime = (shift, ot) => slotOf(shift, ot)?.time || '18:00';

/** Món chính theo vòng xoay 14 món (dùng cả cho ngày đã qua) */
export const dishOf = (d) => DISHES[mod(dayIdx(d), DISHES.length)];

export function buildMenu() {
  const m = {};
  for (let i = 0; i < MENU_DAYS; i++) {
    const d = addDays(today(), i);
    m[keyOf(d)] = { main: { ...dishOf(d), img: null }, banh: { ...BANH, img: null } };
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
  // nhóm của admin: chỉ có suất vào ngày làm; vài ngày tới chọn Bánh, còn lại tự gắn Món chính (api: withDefaults)
  GA_CODES.forEach((c, i) => {
    const sh = EMPLOYEES[c].shift, works = SHIFTS[sh].works;
    regs[c] = {};
    fut.forEach((d, n) => { if (works(d) && (i + n) % 5 === 0) regs[c][keyOf(d)] = 'banh'; });
    if (!works(t)) return;
    regs[c][tk] = i % 4 === 3 ? 'banh' : 'main';
    const slot = mealTime(sh, otHours(c, t, sh));
    if (slot <= now && i % 5 !== 4) picked[tk][c] = addMin(slot, 1 + (i % 6));
  });
  // nhân sự quy mô lớn: đa số chọn Món chính vào ngày làm, một phần chọn Bánh, vài người chưa đăng ký.
  // Giờ nhận hôm nay không lưu ở đây mà tự hiện dần theo giờ (api: gotAt)
  const filled = {}, last = keyOf(fut[fut.length - 1]);
  const span = [t, ...fut].map((d) => [d, keyOf(d)]);
  BULK_CODES.forEach((c) => {
    const { works } = SHIFTS[EMPLOYEES[c].shift];
    regs[c] = {};
    span.forEach(([d, k]) => { if (works(d) && rnd(c + k + 'n') > 0.05) regs[c][k] = rnd(c + k + 'c') < 0.22 ? 'banh' : 'main'; });
    filled[c] = last;
  });
  return { regs, picked, filled, menu: buildMenu() };
}
