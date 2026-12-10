/**
 * LỚP API GIẢ (mock) — bản DEMO 1 trang chung: nhân viên, quản lý, bếp, IT.
 * KHÔNG gọi BE: toàn bộ là dữ liệu mẫu hard-code (data/mockData.js) + localStorage để tải lại trang không mất.
 *
 * Một kho dữ liệu chung: quản lý đăng ký cho nhân viên nào thì màn nhân viên + màn bếp đều thấy.
 * Khi có backend: giữ nguyên tên hàm + dạng dữ liệu trả về, chỉ thay phần thân bằng fetch()
 * tới endpoint ghi ở comment mỗi hàm. Các màn hình không cần sửa.
 *
 * Quy ước dữ liệu:
 *  - Ngày luôn là chuỗi 'yyyy-mm-dd'
 *  - choice: 'main' (món chính) | 'banh' (bánh mì + sữa) | null (không đăng ký)
 */
import { EMPLOYEES, EXTRA_CODES, ROLE_BY_GROUP, ADMIN_CODES, SHIFTS, DAYS, MENU_DAYS, MEAL_SLOTS, OT_OPTIONS, otHours, mealTime, slotOf, seed } from '../data/mockData';
import { addDays, keyOf, today, hhmm, ddmm } from '../utils/date';
import { isManager } from '../utils/route';

export class ApiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/* ---------------- kho dữ liệu giả ---------------- */
const STORE_KEY = 'otmeal-all-demo-v1';
const LATENCY = 150; // giả lập độ trễ mạng (ms)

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
function fresh() {
  const now = `${hhmm()} · ${ddmm(new Date())}`;
  // nhóm mẫu: quản lý 2111 có 30 người, quản lý IT 2205 có 6 người
  const members = {
    '2111': ['23004', '23111', ...EXTRA_CODES.slice(0, 28)].map((code) => ({ code, addedAt: now })),
    '2205': ['23098', ...EXTRA_CODES.slice(0, 5)].map((code) => ({ code, addedAt: now })),
  };
  return fillAll({ day: keyOf(today()), lastSaved: {}, ...seed(), members, filled: {} });
}
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved) {
      // qua ngày mới: làm mới thực đơn + suất hôm nay nhưng GIỮ danh sách nhóm + đăng ký các ngày tới
      if (saved.day !== keyOf(today())) {
        const s = seed();
        return fillAll({ ...saved, day: keyOf(today()), menu: s.menu, picked: s.picked, regs: { ...s.regs, ...saved.regs } });
      }
      return saved;
    }
  } catch { /* bỏ qua */ }
  return fresh();
}
let db = load();
function persist() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); } catch { /* đầy bộ nhớ (ảnh lớn) → chỉ giữ trong RAM */ }
}
const delay = (v) => new Promise((res) => setTimeout(() => res(structuredClone(v)), LATENCY));
const fail = (code, msg) => new Promise((_, rej) => setTimeout(() => rej(new ApiError(code, msg)), LATENCY));

function employeeDto(code) {
  const e = EMPLOYEES[code];
  if (!e) return null;
  const s = SHIFTS[e.shift];
  return { code, name: e.name, title: e.title, band: e.band, dept: e.dept, group: e.group, date: e.date,
    shift: { code: s.code, name: s.name, desc: s.desc },
    role: ADMIN_CODES.includes(code) ? 'admin' : ROLE_BY_GROUP[e.group] || 'employee' };
}

/* ---------------- Đăng nhập ---------------- */

/**
 * Quét MSNV → thông tin nhân viên: { code, name, title, band, dept, group, date, shift, role }.
 * role: 'kitchen' (Group Cook) | 'it' (Group EM, PE IT) | 'employee'.  BE: GET /api/Employees/{code}
 * Màn nào được vào: xem utils/route.js (theo role + Band).
 */
export function login(code) {
  const dto = employeeDto(code);
  if (!dto) return fail('NOT_FOUND', `Không tìm thấy MSNV ${code}`);
  /* quản lý / admin lần đầu vào: tạo danh sách nhân viên rỗng + gắn Món chính mặc định cho ngày làm của chính người này */
  if ((isManager(dto) || dto.role === 'admin') && !db.members[code]) {
    db = { ...db, members: { ...db.members, [code]: [] } };
    db = { ...db, ...withDefaults(db.regs, db.filled || {}, code) };
    persist();
  }
  return delay(dto);
}

/* ---------------- Nhân viên ---------------- */

/** Lịch 14 ngày (hôm nay + 13 ngày tới) kèm món, giờ ăn, lựa chọn.  BE: GET /api/employees/{code}/schedule */
export function getSchedule(code) {
  const e = EMPLOYEES[code];
  if (!e) return fail('NOT_FOUND', `Không tìm thấy MSNV ${code}`);
  const shift = SHIFTS[e.shift], mine = db.regs[code] || {};
  const days = Array.from({ length: DAYS }, (_, n) => {
    const d = addDays(today(), n), date = keyOf(d), ot = otHours(code, d, shift.code);
    return { date, isToday: n === 0, isOff: !shift.works(d), choice: mine[date] || null,
      otHours: ot, mealTime: mealTime(shift.code, ot), menu: db.menu[date] };
  });
  return delay({ days, lastSavedAt: db.lastSaved[code] || null });
}

/**
 * Lưu lựa chọn cho 1 hoặc nhiều ngày (choice=null để hủy).
 * Server từ chối ngày hôm nay hoặc ngày đã qua (đã chốt).   BE: PUT /api/employees/{code}/registrations
 */
export function saveChoices(code, dates, choice) {
  const tk = keyOf(today());
  if (dates.some((k) => k <= tk)) return fail('LOCKED', 'Không thể đổi suất của hôm nay hoặc ngày đã qua');
  const m = { ...(db.regs[code] || {}) };
  dates.forEach((k) => { if (choice) m[k] = choice; else delete m[k]; });
  const now = new Date(), savedAt = `${hhmm(now)} · ${ddmm(now)}`;
  db = { ...db, regs: { ...db.regs, [code]: m }, lastSaved: { ...db.lastSaved, [code]: savedAt } };
  persist();
  return delay({ savedAt });
}

/* ---------------- Quản lý: đăng ký cho nhân viên của mình ---------------- */

/** 14 ngày của 1 nhân viên: ngày nghỉ theo ca của chính nhân viên + lựa chọn hiện tại */
function daysOf(code) {
  const s = SHIFTS[EMPLOYEES[code].shift], mine = db.regs[code] || {};
  return Array.from({ length: DAYS }, (_, n) => {
    const date = keyOf(addDays(today(), n));
    return { date, isOff: !s.works(addDays(today(), n)), choice: mine[date] || null };
  });
}
const memberDto = (m) => (EMPLOYEES[m.code] ? { ...employeeDto(m.code), addedAt: m.addedAt, days: daysOf(m.code) } : null);

/** Thực đơn 14 ngày (hôm nay + 13 ngày tới).  BE: GET /api/menu?days=14 */
export function getMenuDays() {
  return delay(Array.from({ length: DAYS }, (_, n) => {
    const date = keyOf(addDays(today(), n));
    return { date, isToday: n === 0, menu: db.menu[date] };
  }));
}

/**
 * Danh sách nhân viên của quản lý + lịch 14 ngày của từng người.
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
 * changes: [{ code, date, choice }] · từ chối ngày hôm nay / đã qua (LOCKED).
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

/* ---------------- Bếp ---------------- */

/** Ca + OT + đợt ăn hôm nay của 1 nhân viên */
function mealInfo(code, d) {
  const p = EMPLOYEES[code], shift = SHIFTS[p?.shift] ? p.shift : 'HC', ot = otHours(code, d, shift);
  const slot = slotOf(shift, ot);
  return { shift, shiftName: SHIFTS[shift].name, otHours: ot, mealTime: slot?.time || mealTime(shift, ot), timing: slot?.timing || 'after' };
}

/** Danh sách suất hôm nay + trạng thái đã lấy.  BE: GET /api/kitchen/today */
export function getKitchenToday() {
  const d = today(), date = keyOf(d), picked = db.picked[date] || {};
  const items = Object.keys(db.regs).filter((c) => db.regs[c][date] && EMPLOYEES[c]).map((c) => ({
    code: c, name: EMPLOYEES[c].name, choice: db.regs[c][date],
    ...mealInfo(c, d), pickedAt: picked[c] || null,
  }));
  const slots = MEAL_SLOTS.map((s) => ({ ...s, shiftName: SHIFTS[s.shift].name }));
  return delay({ date, menu: db.menu[date], slots, items });
}

/** Quét thẻ khi phát suất.  BE: POST /api/kitchen/pickups { code } · result: 'ok' | 'already' | 'not_registered' */
export function pickup(code) {
  const d = today(), date = keyOf(d), choice = db.regs[code]?.[date] || null, name = EMPLOYEES[code]?.name || '';
  if (!choice) return delay({ result: 'not_registered', code, name });
  const info = mealInfo(code, d);
  const prev = db.picked[date]?.[code];
  if (prev) return delay({ result: 'already', code, name, choice, ...info, pickedAt: prev });
  const pickedAt = hhmm();
  db = { ...db, picked: { ...db.picked, [date]: { ...(db.picked[date] || {}), [code]: pickedAt } } };
  persist();
  return delay({ result: 'ok', code, name, choice, ...info, pickedAt });
}

/* ---------------- IT: thực đơn ---------------- */

/** Thực đơn 15 ngày.  BE: GET /api/menu?from=&days=15 */
export function getMenu() {
  return delay(Array.from({ length: MENU_DAYS }, (_, i) => {
    const date = keyOf(addDays(today(), i));
    return { date, ...db.menu[date] };
  }));
}

/** Sửa tên/ảnh 1 món.  BE: PATCH /api/menu/{date}/{main|banh}  (ảnh: upload multipart) */
export function updateMenuItem(date, opt, patch) {
  if (!db.menu[date]) return fail('NOT_FOUND', 'Không có thực đơn ngày này');
  db = { ...db, menu: { ...db.menu, [date]: { ...db.menu[date], [opt]: { ...db.menu[date][opt], ...patch } } } };
  persist();
  return delay(db.menu[date][opt]);
}

/* ---------------- Báo cáo ---------------- */

/**
 * Báo cáo suất ăn: hôm nay (đăng ký vs thực nhận) + kế hoạch 13 ngày tới.
 * Phạm vi: mọi nhân viên đang có trong danh sách của các quản lý / admin + chính các quản lý / admin.
 * Trả về:
 *  - days[14]: { date, isToday, dish, working, main, banh, miss, byShift: { A|B|HC: { working, main, banh, miss } } }
 *  - people[]: người có suất hôm nay { code, name, shift, slot ('18:00'|'19:00'), choice, pickedAt ('HH:MM'|null) }
 * Giờ nhận suất (pickedAt) lấy từ lượt quét ở màn Bếp (pickup) trong cùng kho dữ liệu.
 * slot: OT mức thấp ('18:00') / OT mức cao ('19:00') của ca đó — gom theo 2 mức OT để báo cáo.
 * BE: GET /api/reports/meals?days=14
 */
export function getReport(manager) {
  const t = today(), tk = keyOf(t);
  void manager;   // BE: dùng để kiểm tra quyền xem báo cáo
  const codes = [...new Set([...ADMIN_CODES, ...allCodes(db.members)])].filter((c) => EMPLOYEES[c]);
  const days = Array.from({ length: DAYS }, (_, n) => {
    const d = addDays(t, n), date = keyOf(d);
    const byShift = Object.fromEntries(Object.keys(SHIFTS).map((s) => [s, { working: 0, main: 0, banh: 0, miss: 0 }]));
    codes.forEach((c) => {
      const s = EMPLOYEES[c].shift, b = byShift[s], ch = db.regs[c]?.[date], w = SHIFTS[s].works(d);
      if (w) b.working++;
      if (ch) b[ch]++; else if (w) b.miss++;
    });
    const sum = Object.values(byShift).reduce((a, b) => ({ working: a.working + b.working, main: a.main + b.main, banh: a.banh + b.banh, miss: a.miss + b.miss }),
      { working: 0, main: 0, banh: 0, miss: 0 });
    return { date, isToday: n === 0, dish: db.menu[date]?.main?.name || '—', ...sum, byShift };
  });
  const people = [];
  codes.forEach((c) => {
    const choice = db.regs[c]?.[tk];
    if (!choice) return;
    const e = EMPLOYEES[c], ot = otHours(c, t, e.shift);
    const slot = (OT_OPTIONS[e.shift] || OT_OPTIONS.HC).indexOf(ot) > 0 ? '19:00' : '18:00';
    people.push({ code: c, name: e.name, shift: e.shift, slot, choice, pickedAt: db.picked[tk]?.[c] || null });
  });
  return delay({
    generatedAt: `${hhmm()} · ${ddmm(new Date())}`, scope: codes.length,
    shifts: Object.values(SHIFTS).map(({ code, name, desc }) => ({ code, name, desc })), days, people,
  });
}

/* ---------------- tiện ích demo ---------------- */

/** Đưa dữ liệu demo về ban đầu — chỉ có ở bản mock */
export function resetDemo() {
  db = fresh();
  persist();
  return delay(true);
}
