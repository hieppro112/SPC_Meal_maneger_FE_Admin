/**
 * LỚP API GIẢ (mock) — bản QUẢN LÝ đăng ký suất ăn cho nhân viên của mình.
 *
 * Hiện tại: đọc/ghi dữ liệu mẫu trong bộ nhớ (+ localStorage để tải lại trang không mất).
 * Khi có backend: giữ nguyên tên hàm + dạng dữ liệu trả về, chỉ thay phần thân bằng fetch()
 * tới endpoint ghi ở comment mỗi hàm. Các màn hình không cần sửa.
 *
 * Quy ước dữ liệu:
 *  - Ngày luôn là chuỗi 'yyyy-mm-dd'
 *  - choice: 'main' (món chính) | 'banh' (bánh mì + sữa) | null (không đăng ký)
 */
import { EMPLOYEES, EXTRA_CODES, MANAGER_CODES, SHIFTS, DAYS, seed } from '../data/mockData';
import { addDays, keyOf, today, hhmm, ddmm } from '../utils/date';

export class ApiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/* ---------------- kho dữ liệu giả ---------------- */
const STORE_KEY = 'otmeal-admin-demo-v6';
const LATENCY = 150; // giả lập độ trễ mạng (ms)

let db = load();

/* MẶC ĐỊNH: ngày làm (từ mai) chưa chọn → Món chính.
   Mỗi người nhớ ngày xa nhất đã tự gắn (filled[code]) → ngày đã tự gắn mà quản lý bỏ chọn sẽ KHÔNG bị gắn lại,
   chỉ ngày mới xuất hiện (qua ngày mới) hoặc người mới thêm mới được gắn.
   BE: làm phía server khi tạo lịch / thêm nhân viên vào nhóm. */
function withDefaults(regs, filled, code) {
  const e = EMPLOYEES[code];
  if (!e) return { regs, filled };
  const s = SHIFTS[e.shift], from = filled[code] || '', mine = { ...(regs[code] || {}) };
  let last = from;
  for (let n = 1; n < DAYS; n++) {
    const d = addDays(today(), n), k = keyOf(d);
    if (k <= from) continue;
    if (s.works(d) && !mine[k]) mine[k] = 'main';
    last = k;
  }
  return { regs: { ...regs, [code]: mine }, filled: { ...filled, [code]: last } };
}
function allCodes(members) { return [...new Set(Object.keys(members).concat(...Object.values(members).map((l) => l.map((m) => m.code))))]; }
function fillAll(state) {
  let { regs, filled = {} } = state;
  allCodes(state.members || {}).forEach((c) => ({ regs, filled } = withDefaults(regs, filled, c)));
  return { ...state, regs, filled };
}
/* demo: ngày hôm nay (đã chốt) gắn sẵn món ngẫu nhiên cho người đi làm → thấy ảnh + ổ khóa.
   ~60% Món chính, ~30% Bánh, ~10% để trống. Chỉ gắn cho người chưa có lựa chọn hôm nay. */
function seedToday(regs, members) {
  const tk = keyOf(today());
  const out = { ...regs };
  const codes = Object.keys(members).concat(...Object.values(members).map((l) => l.map((m) => m.code)));
  [...new Set(codes)].forEach((code) => {
    const e = EMPLOYEES[code];
    if (!e || out[code]?.[tk] || !SHIFTS[e.shift].works(today())) return;
    const r = Math.random();
    if (r < 0.1) return;
    out[code] = { ...(out[code] || {}), [tk]: r < 0.7 ? 'main' : 'banh' };
  });
  return out;
}
function fresh() {
  const s = seed();
  const now = `${hhmm()} · ${ddmm(new Date())}`;
  // nhóm mẫu của quản lý 2111: 30 người để demo gần thực tế
  const team = ['23004', '23111', ...EXTRA_CODES.slice(0, 28)].map((code) => ({ code, addedAt: now }));
  const members = { '2111': team };
  return fillAll({ day: keyOf(today()), menu: s.menu, regs: seedToday({}, members), members, filled: {} });
}
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved) {
      // qua ngày mới: làm mới thực đơn mẫu nhưng GIỮ danh sách nhân viên + đăng ký
      if (saved.day !== keyOf(today())) return fillAll({ ...saved, day: keyOf(today()), menu: seed().menu, regs: seedToday(saved.regs || {}, saved.members || {}) });
      return saved;
    }
  } catch { /* bỏ qua */ }
  return fresh();
}
function persist() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); } catch { /* đầy bộ nhớ → chỉ giữ trong RAM */ }
}
const delay = (v) => new Promise((res) => setTimeout(() => res(structuredClone(v)), LATENCY));
const fail = (code, msg) => new Promise((_, rej) => setTimeout(() => rej(new ApiError(code, msg)), LATENCY));

function employeeDto(code) {
  const e = EMPLOYEES[code];
  if (!e) return null;
  const s = SHIFTS[e.shift];
  return { code, name: e.name, title: e.title, band: e.band, dept: e.dept, date: e.date,
    shift: { code: s.code, name: s.name, desc: s.desc } };
}
/** 14 ngày của 1 nhân viên: ngày nghỉ theo ca của chính nhân viên + lựa chọn hiện tại */
function daysOf(code) {
  const s = SHIFTS[EMPLOYEES[code].shift], mine = db.regs[code] || {};
  return Array.from({ length: DAYS }, (_, n) => {
    const date = keyOf(addDays(today(), n));
    return { date, isOff: !s.works(addDays(today(), n)), choice: mine[date] || null };
  });
}
const memberDto = (m) => (EMPLOYEES[m.code] ? { ...employeeDto(m.code), addedAt: m.addedAt, days: daysOf(m.code) } : null);

/* ---------------- Đăng nhập ---------------- */

/**
 * Quét MSNV quản lý.  BE: POST /api/manager/login { code }
 * Lỗi: NOT_FOUND (không có MSNV) | FORBIDDEN (không phải quản lý Band 4+)
 */
export function login(code) {
  const dto = employeeDto(code);
  if (!dto) return fail('NOT_FOUND', `Không tìm thấy MSNV ${code}`);
  if (!MANAGER_CODES.includes(code)) return fail('FORBIDDEN', `${dto.name} không có quyền · chỉ quản lý Band 4 trở lên`);
  return delay({ ...dto, role: 'manager' });
}

/* ---------------- Thực đơn ---------------- */

/** Thực đơn 14 ngày (hôm nay + 13 ngày tới).  BE: GET /api/menu?days=14 */
export function getMenuDays() {
  return delay(Array.from({ length: DAYS }, (_, n) => {
    const date = keyOf(addDays(today(), n));
    return { date, isToday: n === 0, menu: db.menu[date] };
  }));
}

/* ---------------- Nhân viên của quản lý ---------------- */

/**
 * Danh sách nhân viên của quản lý + lịch 14 ngày của từng người (ngày làm/nghỉ theo ca, món đã chọn).
 * Phần tử ĐẦU TIÊN là chính quản lý (isSelf: true) để tự đăng ký cho mình; không lưu trong members.
 * BE: GET /api/managers/{code}/team?days=14
 */
export function getTeam(manager) {
  const self = EMPLOYEES[manager] ? [{ ...memberDto({ code: manager, addedAt: '' }), isSelf: true }] : [];
  return delay([...self, ...(db.members[manager] || []).filter((m) => m.code !== manager).map(memberDto).filter(Boolean)]);
}

/** Tra 1 MSNV để thêm vào nhóm (trả kèm lịch 14 ngày).  BE: GET /api/employees/{code}/schedule */
export function findEmployee(code) {
  if (!EMPLOYEES[code]) return fail('NOT_FOUND', `Không tìm thấy MSNV ${code}`);
  const keep = db;
  db = { ...db, ...withDefaults(db.regs, db.filled || {}, code) };   // xem trước Món chính mặc định
  const dto = memberDto({ code, addedAt: 'vừa thêm' });
  db = keep;
  return delay(dto);
}

/** Lưu danh sách nhân viên của quản lý (giữ lại cho lần sau).  BE: PUT /api/managers/{code}/members  body: [codes] */
export function saveMembers(manager, codes) {
  const old = Object.fromEntries((db.members[manager] || []).map((m) => [m.code, m.addedAt]));
  const now = `${hhmm()} · ${ddmm(new Date())}`;
  db = { ...db, members: { ...db.members, [manager]: codes.map((c) => ({ code: c, addedAt: old[c] || now })) } };
  codes.filter((c) => !old[c]).forEach((c) => { db = { ...db, ...withDefaults(db.regs, db.filled || {}, c) }; });
  persist();
  return delay(true);
}

/**
 * Lưu nhiều lựa chọn một lần (nhiều nhân viên × nhiều ngày). choice=null để bỏ. Ghi đè lựa chọn cũ.
 * changes: [{ code, date, choice }]
 * Server từ chối ngày hôm nay / đã qua (LOCKED).
 * BE: PUT /api/managers/{code}/registrations  body: changes
 */
export function saveRegistrations(manager, changes) {
  if (!changes.length) return delay({ savedAt: null, count: 0 });
  if (changes.some((x) => x.date <= keyOf(today()))) return fail('LOCKED', 'Hôm nay đã chốt, không thể thay đổi');
  const regs = { ...db.regs };
  changes.forEach(({ code, date, choice }) => {
    const m = { ...(regs[code] || {}) };
    if (choice) m[date] = choice; else delete m[date];
    regs[code] = m;
  });
  db = { ...db, regs };
  persist();
  return delay({ savedAt: `${hhmm()} · ${ddmm(new Date())}`, count: changes.length });
}

/* ---------------- tiện ích demo ---------------- */

/** Đưa dữ liệu demo về ban đầu — chỉ có ở bản mock */
export function resetDemo() {
  db = fresh();
  persist();
  return delay(true);
}
