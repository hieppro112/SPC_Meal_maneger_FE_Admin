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
 *  - choice: 'main' (món chính) | 'banh' (bánh ngọt) | null (không đăng ký)
 *  - Hôm nay chốt sổ lúc CUTOFF (10:00). Sau giờ đó vẫn đăng ký được nhưng chỉ Bánh ngọt = "đăng ký bất thường":
 *    db.late[ngày][MSNV] = giờ đăng ký 'HH:MM'
 */
import { EMPLOYEES, EXTRA_CODES, GA_CODES, ROLE_BY_GROUP, ADMIN_CODES, SHIFTS, DAYS, MENU_DAYS, MENU_MAX, MEAL_SLOTS, SHIFT_GROUPS, otHours, mealTime, slotOf, seed, dishOf, DISHES, BANH, BULK_CODES, isBulk, habit, rnd, CUTOFF } from '../data/mockData';
import { addDays, keyOf, fromKey, today, hhmm, ddmm } from '../utils/date';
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
function fillOne(regs, filled, code) {   // ghi thẳng vào regs, filled (bản sao do nơi gọi tạo)
  const e = EMPLOYEES[code];
  if (!e) return;
  const s = SHIFTS[e.shift], from = filled[code] || '', mine = { ...(regs[code] || {}) };
  let last = from;
  for (let n = 1; n < DAYS; n++) {
    const d = addDays(today(), n), k = keyOf(d);
    if (k <= from) continue;
    if (s.works(d) && !mine[k]) mine[k] = 'main';
    last = k;
  }
  regs[code] = mine;
  filled[code] = last;
}
function withDefaults(regs, filled, code) {
  const r = { ...regs }, f = { ...filled };
  fillOne(r, f, code);
  return { regs: r, filled: f };
}
function allCodes(members) { return [...new Set(Object.keys(members).concat(...Object.values(members).map((l) => l.map((m) => m.code)), BULK_CODES))]; }
function fillAll(state) {
  const regs = { ...state.regs }, filled = { ...state.filled };
  allCodes(state.members || {}).forEach((c) => fillOne(regs, filled, c));
  return { ...state, regs, filled };
}
function fresh() {
  const now = `${hhmm()} · ${ddmm(new Date())}`;
  // nhóm mẫu: quản lý 2111 có 30 người, quản lý IT 2205 có 6 người, admin 7241 có 15 người (GA)
  const members = {
    [ADMIN_CODES[0]]: GA_CODES.map((code) => ({ code, addedAt: now })),
    '2111': ['23004', '23111', ...EXTRA_CODES.slice(0, 28)].map((code) => ({ code, addedAt: now })),
    '2205': ['23098', ...EXTRA_CODES.slice(0, 5)].map((code) => ({ code, addedAt: now })),
  };
  return withDishes(fillAll({ day: keyOf(today()), lastSaved: {}, late: {}, ...seed(), members, adminTeam: true, bulk: true }));
}
/** Dữ liệu đã lưu trên máy từ trước khi có nhóm mẫu của admin: thêm nhóm 1 LẦN nếu danh sách đang rỗng
    (cờ adminTeam → sau này admin tự xóa hết người thì không bị thêm lại) */
function withAdminTeam(state) {
  if (state.adminTeam) return state;
  const admin = ADMIN_CODES[0];
  if (state.members?.[admin]?.length) return { ...state, adminTeam: true };
  const s = seed(), tk = keyOf(today()), now = `${hhmm()} · ${ddmm(new Date())}`;
  const only = (o = {}) => Object.fromEntries(GA_CODES.filter((c) => o[c]).map((c) => [c, o[c]]));
  return fillAll({ ...state, adminTeam: true,
    members: { ...state.members, [admin]: GA_CODES.map((code) => ({ code, addedAt: now })) },
    regs: { ...only(s.regs), ...state.regs },
    picked: { ...state.picked, [tk]: { ...only(s.picked[tk]), ...state.picked?.[tk] } } });
}

/** Dữ liệu đã lưu trên máy từ trước khi có nhân sự quy mô lớn: thêm đăng ký mẫu của họ 1 LẦN, giữ nguyên phần đã có */
function withBulk(state) {
  if (state.bulk) return state;
  const s = seed(), only = (o) => Object.fromEntries(BULK_CODES.map((c) => [c, o[c]]));
  return { ...state, bulk: true, regs: { ...only(s.regs), ...state.regs }, filled: { ...s.filled, ...state.filled } };
}

/* KHO MÓN: IT khai báo món (tên + ảnh) 1 lần ở db.dishes, mỗi ngày chỉ chọn món từ kho.
   db.menu[ngày].main/banh vẫn giữ bản sao món (kèm dishId) để các màn khác đọc như cũ.
   Sửa món trong kho → cập nhật luôn mọi ngày đang dùng món đó. */
const OLD_BANH = ['Bánh mì thịt + sữa đậu nành'];
const DISH_KEYS = ['name', 'kind', 'c1', 'c2', 'bg', 'img'];
const dishCopy = (d) => ({ ...Object.fromEntries(DISH_KEYS.map((k) => [k, d[k] ?? null])), dishId: d.id });
function defaultDishes() {
  return [...DISHES.map((d, i) => ({ id: 'm' + (i + 1), type: 'main', ...d, img: null })), { id: 'b1', type: 'banh', ...BANH, img: null }];
}
/** Bảo đảm có kho món và mọi ngày trong thực đơn đều trỏ tới 1 món trong kho (dữ liệu cũ: khớp theo tên, không có thì thêm vào kho) */
function withDishes(state) {
  // tên cũ của phần bánh → tên mới (dữ liệu đã lưu trên máy)
  const rename = (x) => (x && OLD_BANH.includes(x.name) ? { ...x, name: BANH.name } : x);
  const dishes = state.dishes ? state.dishes.map((d) => (d.type === 'banh' ? rename(d) : d)) : defaultDishes();
  const menu = {};
  Object.entries(state.menu || {}).forEach(([date, day]) => {
    const fix = (opt) => {
      const it = opt === 'banh' ? rename(day[opt]) : day[opt];
      if (!it) return it;
      let d = (it.dishId && dishes.find((x) => x.id === it.dishId)) || dishes.find((x) => x.type === opt && x.name === it.name);
      if (!d) { d = { id: 'u' + dishes.length + Date.now().toString(36), type: opt, ...it }; delete d.dishId; dishes.push(d); }
      else if (it.img && !d.img && !it.dishId) d = Object.assign(d, { img: it.img });   // ảnh đã đổi riêng trước đây → đưa vào kho
      return dishCopy(d);
    };
    menu[date] = { main: fix('main'), banh: fix('banh') };
  });
  return { ...state, dishes, menu };
}
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved) {
      // qua ngày mới: suất hôm nay làm mới; GIỮ danh sách nhóm, đăng ký, kho món và món đã chọn cho các ngày còn trong 15 ngày
      if (saved.day !== keyOf(today())) {
        const s = seed();
        // giữ mọi ngày từ hôm nay trở đi (kể cả ngày xa đã lên trước); ngày nào thiếu món chính / bánh thì lấy món mẫu
        const tk = keyOf(today()), menu = { ...s.menu };
        Object.entries(saved.menu || {}).forEach(([k, day]) => {
          if (k >= tk) menu[k] = { ...s.menu[k], ...Object.fromEntries(Object.entries(day || {}).filter(([, v]) => v)) };
        });
        return withDishes(withAdminTeam(fillAll({ ...saved, bulk: true, filled: { ...s.filled, ...saved.filled }, day: tk, menu, picked: s.picked, late: {}, regs: { ...s.regs, ...saved.regs } })));
      }
      return withDishes(withAdminTeam(withBulk(saved)));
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

/* ---------------- Chốt sổ hôm nay ---------------- */
export { CUTOFF };
/** Đã qua giờ chốt sổ hôm nay chưa */
export const isClosed = (now = hhmm()) => now >= CUTOFF;
const lateOf = (code, date) => db.late?.[date]?.[code] || null;
/**
 * Đổi suất HÔM NAY của 1 người, ghi vào regs / late (bản sao do nơi gọi tạo). Trả về câu lỗi hoặc null.
 *  - trước CUTOFF: đổi / hủy bình thường
 *  - sau CUTOFF: chỉ thêm suất cho người CHƯA đăng ký → luôn Bánh ngọt + ghi giờ đăng ký (= đăng ký bất thường);
 *    suất đã có thì không đổi / hủy được nữa
 * BE: kiểm tra giờ chốt sổ bằng giờ của server
 */
function changeToday(regs, late, code, choice) {
  const tk = keyOf(today()), now = hhmm(), m = { ...(regs[code] || {}) }, l = { ...(late[tk] || {}) };
  if (!isClosed(now)) { if (choice) m[tk] = choice; else delete m[tk]; delete l[code]; }
  else if (m[tk]) return `Hôm nay đã chốt sổ lúc ${CUTOFF}: không đổi / hủy được suất đã đăng ký`;
  else if (!choice) return null;
  else { m[tk] = 'banh'; l[code] = now; }
  regs[code] = m;
  late[tk] = l;
  return null;
}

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
    return { date, isToday: n === 0, isOff: !shift.works(d), choice: mine[date] || null, late: n === 0 ? lateOf(code, date) : null,
      otHours: ot, mealTime: mealTime(shift.code, ot), menu: db.menu[date] };
  });
  return delay({ days, lastSavedAt: db.lastSaved[code] || null });
}

/**
 * Lưu lựa chọn cho 1 hoặc nhiều ngày (choice=null để hủy).
 * Từ chối ngày đã qua. Hôm nay: theo giờ chốt sổ (changeToday).   BE: PUT /api/employees/{code}/registrations
 * Trả về { savedAt, late } · late = giờ đăng ký bất thường hôm nay ('HH:MM' | null)
 */
export function saveChoices(code, dates, choice) {
  const tk = keyOf(today());
  if (dates.some((k) => k < tk)) return fail('LOCKED', 'Không thể đổi suất của ngày đã qua');
  const regs = { ...db.regs }, late = { ...(db.late || {}) };
  if (dates.includes(tk)) { const err = changeToday(regs, late, code, choice); if (err) return fail('LOCKED', err); }
  const m = { ...(regs[code] || {}) };
  dates.filter((k) => k > tk).forEach((k) => { if (choice) m[k] = choice; else delete m[k]; });
  regs[code] = m;
  const now = new Date(), savedAt = `${hhmm(now)} · ${ddmm(now)}`;
  db = { ...db, regs, late, lastSaved: { ...db.lastSaved, [code]: savedAt } };
  persist();
  return delay({ savedAt, late: late[tk]?.[code] || null });
}

/* ---------------- Quản lý: đăng ký cho nhân viên của mình ---------------- */

/** 14 ngày của 1 nhân viên: ngày nghỉ theo ca của chính nhân viên + lựa chọn hiện tại + số giờ OT và giờ ăn ngày đó (như getSchedule) */
function daysOf(code) {
  const s = SHIFTS[EMPLOYEES[code].shift], mine = db.regs[code] || {};
  return Array.from({ length: DAYS }, (_, n) => {
    const d = addDays(today(), n), date = keyOf(d), ot = otHours(code, d, s.code);
    return { date, isOff: !s.works(d), choice: mine[date] || null, late: n === 0 ? lateOf(code, date) : null, otHours: ot, mealTime: mealTime(s.code, ot) };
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
 * changes: [{ code, date, choice }] · từ chối ngày đã qua; hôm nay theo giờ chốt sổ (changeToday) — 1 ô lỗi thì không lưu gì (LOCKED).
 * BE: PUT /api/managers/{code}/registrations  body: changes
 */
export function saveRegistrations(manager, changes) {
  if (!changes.length) return delay({ savedAt: null, count: 0 });
  const tk = keyOf(today());
  if (changes.some((x) => x.date < tk)) return fail('LOCKED', 'Không thể đổi suất của ngày đã qua');
  const regs = { ...db.regs }, late = { ...(db.late || {}) };
  for (const { code, date, choice } of changes) {
    if (date === tk) { const err = changeToday(regs, late, code, choice); if (err) return fail('LOCKED', err); continue; }
    const m = { ...(regs[code] || {}) };
    if (choice) m[date] = choice; else delete m[date];
    regs[code] = m;
  }
  db = { ...db, regs, late };
  persist();
  return delay({ savedAt: `${hhmm()} · ${ddmm(new Date())}`, count: changes.length });
}

/* ---------------- Bếp ---------------- */

/** Giờ nhận suất HÔM NAY ('HH:MM' | null): lượt quét thật ở màn bếp; nhân sự mẫu quy mô lớn thì tự "đến nhận" dần theo giờ ăn */
function gotAt(code, date) {
  const real = db.picked[date]?.[code];
  if (real || !isBulk(code) || date !== keyOf(today()) || !db.regs[code]?.[date]) return real || null;
  if (rnd(code + date + 'p') >= 0.93 + habit(code, 'got')) return null;
  const sh = EMPLOYEES[code].shift, at = addMinStr(mealTime(sh, otHours(code, today(), sh)), 1 + Math.floor(rnd(code + date + 't') * 25));
  return at <= hhmm() ? at : null;
}

/** Ca + OT + đợt ăn hôm nay của 1 nhân viên */
function mealInfo(code, d) {
  const p = EMPLOYEES[code], shift = SHIFTS[p?.shift] ? p.shift : 'HC', ot = otHours(code, d, shift);
  const slot = slotOf(shift, ot);
  // shift: ca thật (A1/B1/A2/B2/HC) · group: nhóm giờ ăn (DAY = A1, B1 · NIGHT = A2, B2 · HC) — màn bếp gom đợt theo group
  return { shift, group: SHIFTS[shift].group, shiftName: SHIFTS[shift].name, otHours: ot, mealTime: slot?.time || mealTime(shift, ot), timing: slot?.timing || 'after' };
}

/** Danh sách suất hôm nay + trạng thái đã lấy.  BE: GET /api/kitchen/today */
export function getKitchenToday() {
  const d = today(), date = keyOf(d);
  const items = Object.keys(db.regs).filter((c) => db.regs[c][date] && EMPLOYEES[c]).map((c) => ({
    code: c, name: EMPLOYEES[c].name, choice: db.regs[c][date], late: lateOf(c, date),
    ...mealInfo(c, d), pickedAt: gotAt(c, date),
  }));
  const slots = MEAL_SLOTS.map((s) => ({ ...s, shiftName: SHIFT_GROUPS[s.group].name }));
  return delay({ date, menu: db.menu[date], slots, items });
}

/** Quét thẻ khi phát suất.  BE: POST /api/kitchen/pickups { code } · result: 'ok' | 'already' | 'not_registered' */
export function pickup(code) {
  const d = today(), date = keyOf(d), choice = db.regs[code]?.[date] || null, name = EMPLOYEES[code]?.name || '';
  if (!choice) return delay({ result: 'not_registered', code, name });
  const info = mealInfo(code, d);
  const prev = gotAt(code, date);
  if (prev) return delay({ result: 'already', code, name, choice, ...info, pickedAt: prev });
  const pickedAt = hhmm();
  db = { ...db, picked: { ...db.picked, [date]: { ...(db.picked[date] || {}), [code]: pickedAt } } };
  persist();
  return delay({ result: 'ok', code, name, choice, ...info, pickedAt });
}

/**
 * KẾ HOẠCH BẾP 14 ngày (hôm nay + 13 ngày tới): số suất từng ngày, chia theo đợt ăn, món của ngày.
 * Ngày tới còn thay đổi (nhân viên / quản lý sửa được tới hết ngày hôm trước); hôm nay đã chốt.
 * BE: GET /api/kitchen/plan?days=14
 */
export function getKitchenPlan() {
  const t = today(), codes = Object.keys(EMPLOYEES).filter((c) => EMPLOYEES[c].group !== 'Cook');
  const days = Array.from({ length: DAYS }, (_, n) => {
    const d = addDays(t, n), date = keyOf(d);
    const slots = MEAL_SLOTS.map((s) => ({ ...s, shiftName: SHIFT_GROUPS[s.group].name, main: 0, banh: 0 }));
    let main = 0, banh = 0, working = 0, miss = 0;
    codes.forEach((c) => {
      const ch = db.regs[c]?.[date], sh = SHIFTS[EMPLOYEES[c].shift] ? EMPLOYEES[c].shift : 'HC', w = SHIFTS[sh].works(d);
      if (w) working++;
      if (!ch) { if (w) miss++; return; }
      if (ch === 'banh') banh++; else main++;
      const info = mealInfo(c, d), s = slots.find((x) => x.group === info.group && x.ot === info.otHours);
      if (s) s[ch === 'banh' ? 'banh' : 'main']++;
    });
    return { date, isToday: n === 0, menu: db.menu[date] || null, main, banh, total: main + banh, working, miss, slots };
  });
  const tk = keyOf(t), picked = codes.filter((c) => gotAt(c, tk)).length;
  return delay({ generatedAt: hhmm(), days, picked });
}

/* ---------------- IT: thực đơn ---------------- */

/**
 * Thực đơn từ hôm nay, tối đa MENU_MAX ngày: [{ date, main, banh }]. Ngày chưa lên món: main / banh = null.
 * BE: GET /api/menu?from=yyyy-mm-dd&days=62
 */
export function getMenu(days = MENU_MAX) {
  return delay(Array.from({ length: Math.min(days, MENU_MAX) }, (_, i) => {
    const date = keyOf(addDays(today(), i));
    return { date, main: db.menu[date]?.main || null, banh: db.menu[date]?.banh || null };
  }));
}

/** Sửa tên/ảnh 1 món.  BE: PATCH /api/menu/{date}/{main|banh}  (ảnh: upload multipart) */
export function updateMenuItem(date, opt, patch) {
  if (!db.menu[date]) return fail('NOT_FOUND', 'Không có thực đơn ngày này');
  db = { ...db, menu: { ...db.menu, [date]: { ...db.menu[date], [opt]: { ...db.menu[date][opt], ...patch } } } };
  persist();
  return delay(db.menu[date][opt]);
}

/** Kho món: [{ id, type: 'main'|'banh', name, img, kind, c1, c2, bg }].  BE: GET /api/dishes */
export function getDishes() {
  return delay(db.dishes);
}

/**
 * Thêm món (không có id) hoặc sửa món (có id) trong kho. Sửa → mọi ngày đang dùng món này cập nhật theo.
 * BE: POST /api/dishes · PUT /api/dishes/{id}  (ảnh: upload multipart)
 */
export function saveDish(dish) {
  const name = (dish.name || '').trim();
  if (!name) return fail('INVALID', 'Chưa nhập tên món');
  const dup = db.dishes.find((d) => d.type === (dish.type || 'main') && d.name.toLowerCase() === name.toLowerCase() && d.id !== dish.id);
  if (dup) return fail('DUPLICATE', `Đã có món "${name}" trong kho`);
  let saved;
  if (dish.id) {
    const old = db.dishes.find((d) => d.id === dish.id);
    if (!old) return fail('NOT_FOUND', 'Không tìm thấy món');
    saved = { ...old, ...dish, name };
    const menu = Object.fromEntries(Object.entries(db.menu).map(([k, day]) => [k, {
      main: day.main?.dishId === saved.id ? dishCopy(saved) : day.main,
      banh: day.banh?.dishId === saved.id ? dishCopy(saved) : day.banh,
    }]));
    db = { ...db, dishes: db.dishes.map((d) => (d.id === saved.id ? saved : d)), menu };
  } else {
    const look = DISHES[db.dishes.length % DISHES.length];   // màu cho ảnh minh họa khi chưa có ảnh thật
    saved = { kind: dish.type === 'banh' ? 'bread' : look.kind, c1: look.c1, c2: look.c2, bg: look.bg, img: null,
      ...dish, name, type: dish.type || 'main', id: 'u' + Date.now().toString(36) };
    db = { ...db, dishes: [...db.dishes, saved] };
  }
  persist();
  return delay(saved);
}

/** Số ngày (từ hôm nay) đang dùng từng món: { [dishId]: n } */
function dishUse() {
  const tk = keyOf(today()), use = {};
  Object.entries(db.menu).forEach(([k, day]) => {
    if (k < tk) return;
    ['main', 'banh'].forEach((o) => { const id = day[o]?.dishId; if (id) use[id] = (use[id] || 0) + 1; });
  });
  return use;
}

/** Xóa món khỏi kho — không cho xóa khi còn ngày đang dùng.  BE: DELETE /api/dishes/{id} */
export function deleteDish(id) {
  const n = dishUse()[id] || 0;
  if (n) return fail('IN_USE', `Món đang được chọn cho ${n} ngày — đổi món các ngày đó trước khi xóa`);
  db = { ...db, dishes: db.dishes.filter((d) => d.id !== id) };
  persist();
  return delay(true);
}

/**
 * Chọn món trong kho cho 1 hoặc nhiều ngày (từ hôm nay tới MENU_MAX ngày; ngày chưa có thực đơn thì tạo mới).
 * dishId là mảng nhiều món → xếp xoay vòng: ngày thứ i (theo thứ tự ngày) lấy món i % số món. Trả về số ngày đã đổi.
 * BE: PUT /api/menu/{opt}  { dates, dishIds }
 */
export function setMenuDish(dates, opt, dishId) {
  const ids = [].concat(dishId), list = ids.map((id) => db.dishes.find((x) => x.id === id));
  if (!ids.length || list.some((d) => !d)) return fail('NOT_FOUND', 'Không tìm thấy món trong kho');
  if (list.some((d) => d.type !== opt)) return fail('INVALID', 'Món không đúng loại');
  const tk = keyOf(today()), last = keyOf(addDays(today(), MENU_MAX - 1));
  const ok = [].concat(dates).filter((k) => k >= tk && k <= last).sort();
  if (!ok.length) return fail('INVALID', `Chỉ lên thực đơn được từ hôm nay tới ${MENU_MAX} ngày`);
  const menu = { ...db.menu };
  ok.forEach((k, i) => { menu[k] = { ...menu[k], [opt]: dishCopy(list[i % list.length]) }; });   // nhiều món → xếp lần lượt theo ngày
  db = { ...db, menu };
  persist();
  return delay(ok.length);
}

/* ---------------- Thống kê toàn công ty (quản lý bếp / admin / IT quản lý) ---------------- */

/** Quá giờ ăn bao nhiêu phút mà chưa nhận thì tính là "đăng ký mà không ăn" */
const NO_SHOW_AFTER = 60;
/** MẪU: người đi làm không đăng ký nhưng vẫn ăn → giờ nhận, không ăn → null. BE: lượt phát của người không có đăng ký */
const walkIn = (code, date, time) => (rnd(code + date + 'w') < 0.4 + habit(code, 'walk') ? addMinStr(time, 5 + Math.floor(rnd(code + date + 'v') * 25)) : null);

/**
 * Suất ăn của TOÀN BỘ nhân viên (trừ tổ bếp — cùng phạm vi với getKitchenPlan) trong khoảng ngày from → to.
 * from / to: số ngày so với hôm nay (âm = đã qua, 0 = hôm nay, tối đa DAYS-1). Vd. (-7, -1) · (0, 0) · (1, 13).
 * Trả về:
 *  - noShowAfter = số phút sau giờ ăn mà chưa nhận thì chuyển từ 'wait' sang 'skip'
 *  - days[]   = { date, isToday, isPast, dish (tên món chính), banh (tên bánh) }
 *  - slots[]  = { key, time, shiftName, ot, timing }   các đợt ăn (MEAL_SLOTS)
 *  - people[] = { code, name, dept, plant, shift, shiftName, meals[] }
 *      meals[i] ứng với days[i] = { date, works, choice, slot, st, at, late }   slot = key của đợt ăn · at = giờ nhận 'HH:MM' | null
 *        late = giờ ĐĂNG KÝ BẤT THƯỜNG 'HH:MM' (đăng ký sau giờ chốt sổ CUTOFF, chỉ Bánh ngọt) | null — st vẫn là ate / skip / wait như suất thường
 *      st: 'ate'  đăng ký + đã ăn            | 'skip' đăng ký mà KHÔNG ăn (quá giờ ăn NO_SHOW_AFTER phút chưa nhận)
 *          'wait' hôm nay, đăng ký, chưa nhận | 'walk' KHÔNG đăng ký mà ăn
 *          'reg'  ngày tới, đã đăng ký        | 'none' đi làm, không đăng ký | 'off' nghỉ
 *  'walk' hiện là DỮ LIỆU MẪU (walkIn): màn bếp chưa có thao tác ghi nhận phát cho người không đăng ký.
 * Màn hình tự cộng theo xưởng / bộ phận / ca / giờ ăn / ngày. Ngày đã qua: lịch sử mẫu (pastDay).
 * BE: GET /api/reports/meals?from=yyyy-mm-dd&to=yyyy-mm-dd  (kiểm tra quyền xem theo người gọi; nhiều nhân viên thì nên cộng sẵn ở SQL)
 */
export function getReport(manager, from = 0, to = 0) {
  const now = hhmm();
  void manager;   // BE: dùng để kiểm tra quyền xem
  const t = today(), tk = keyOf(t);
  const dates = Array.from({ length: to - from + 1 }, (_, i) => addDays(t, from + i));
  const days = dates.map((d) => { const date = keyOf(d); return { date, isToday: date === tk, isPast: date < tk, dish: db.menu[date]?.main?.name || dishOf(d).name, banh: db.menu[date]?.banh?.name || BANH.name }; });
  const people = Object.keys(EMPLOYEES).filter((c) => EMPLOYEES[c].group !== 'Cook').map((code) => {
    const e = EMPLOYEES[code], s = SHIFTS[e.shift];
    return { code, name: e.name, dept: e.dept, plant: e.plant || 'Chưa rõ', shift: s.code, shiftName: s.name,
      meals: dates.map((d, i) => {
        const { date, isPast } = days[i], works = s.works(d);
        const m = isPast ? pastDay(code, date, works) : { choice: db.regs[code]?.[date] || null, pickedAt: gotAt(code, date), late: lateOf(code, date) };
        const ot = otHours(code, d, s.code), base = { date, works, choice: m.choice, slot: s.group + ot, at: null, late: (m.choice && m.late) || null }, time = mealTime(s.code, ot);
        if (date > tk) return { ...base, st: m.choice ? 'reg' : works ? 'none' : 'off' };
        if (m.choice) return m.pickedAt ? { ...base, st: 'ate', at: m.pickedAt } : { ...base, st: isPast || addMinStr(time, NO_SHOW_AFTER) <= now ? 'skip' : 'wait' };
        const at = works ? walkIn(code, date, time) : null;
        return at && (isPast || at <= now) ? { ...base, st: 'walk', at } : { ...base, st: works ? 'none' : 'off' };
      }) };
  });
  const slots = MEAL_SLOTS.map((x) => ({ key: x.group + x.ot, time: x.time, shiftName: SHIFT_GROUPS[x.group].name, ot: x.ot, timing: x.timing }));
  return delay({ generatedAt: `${hhmm()} · ${ddmm(new Date())}`, noShowAfter: NO_SHOW_AFTER, days, slots, people });
}

/* ---------------- Quản lý: tình hình nhóm ---------------- */

/**
 * LỊCH SỬ MẪU 1 ngày đã qua của 1 người (bản demo chưa lưu lịch sử thật).
 * Mỗi người có "thói quen" riêng: tỉ lệ đăng ký và tỉ lệ đến lấy khác nhau → có người hay bỏ suất / hay quên đăng ký.
 * BE: lấy từ bảng đăng ký + bảng lượt quét nhận suất.
 */
function pastDay(code, date, works) {
  const sh = EMPLOYEES[code].shift;   // giờ nhận bám theo đợt ăn của ca + OT ngày đó
  // đa số đều đặn; nhóm mẫu nhỏ: khoảng 1/5 hay quên đăng ký, 1/5 hay bỏ suất; quy mô lớn: 3% mỗi loại + tổ lệch (HABIT)
  const few = isBulk(code) ? 0.03 : 0.2;
  const regP = habit(code, 'reg') + (rnd(code + 'qr') < few ? 0.65 + rnd(code + 'r') * 0.15 : 0.9 + rnd(code + 'r') * 0.1);
  const gotP = habit(code, 'got') + (fromKey(date).getDay() === 0 ? habit(code, 'sun') : 0) + (rnd(code + 'qg') < few ? 0.65 + rnd(code + 'g') * 0.15 : 0.92 + rnd(code + 'g') * 0.08);
  const reg = rnd(code + date + 'a') < (works ? regP : 0.03);
  const gotAtMeal = () => addMinStr(mealTime(sh, otHours(code, fromKey(date), sh)), 1 + Math.floor(rnd(code + date + 't') * 25));
  if (!reg) {
    // khoảng 1/3 lượt quên đăng ký: sau giờ chốt sổ mới đăng ký bổ sung (đăng ký bất thường) → chỉ Bánh ngọt, đa số có đến ăn
    if (!works || rnd(code + date + 'l') >= 0.35) return { choice: null, pickedAt: null, late: null };
    return { choice: 'banh', late: addMinStr(CUTOFF, 1 + Math.floor(rnd(code + date + 'm') * 300)), pickedAt: rnd(code + date + 'n') < 0.9 ? gotAtMeal() : null };
  }
  const choice = rnd(code + date + 'c') < 0.2 + rnd(code + 'b') * 0.3 ? 'banh' : 'main';
  const got = rnd(code + date + 'p') < gotP;
  return { choice, pickedAt: got ? gotAtMeal() : null, late: null };
}
const addMinStr = (t, n) => { const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + n; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

/**
 * Tình hình suất ăn của nhân viên trong nhóm (không gồm chính quản lý):
 *  - past: `span` ngày đã qua (không gồm hôm nay) — ngày làm, đăng ký, đã nhận, bỏ suất (ĐK mà không lấy), không ĐK
 *  - today: đăng ký / đã nhận hôm nay (đang phát)
 *  - next: 13 ngày tới — ngày làm chưa đăng ký
 * Trả về { span, days[], people[], generatedAt }
 *  days[i]   = { date, working, reg, got, noShow, noReg }                      (span ngày đã qua, cũ → mới)
 *  people[i] = { code, name, shift, working, reg, got, noShow, noReg, main, banh, cal[], today, next }
 *    cal[i]  = { date, st: 'got' | 'noshow' | 'noreg' | 'off' | 'extra' (ĐK ngày nghỉ, đã lấy), choice, pickedAt }
 * BE: GET /api/managers/{code}/team-stats?days=30
 */
export function getTeamStats(manager, span = 30) {
  const t = today(), tk = keyOf(t);
  const codes = (db.members[manager] || []).map((m) => m.code).filter((c) => c !== manager && EMPLOYEES[c]);
  const past = Array.from({ length: span }, (_, i) => addDays(t, i - span));
  const days = past.map((d) => ({ date: keyOf(d), working: 0, reg: 0, got: 0, noShow: 0, noReg: 0 }));
  const people = codes.map((c) => {
    const e = EMPLOYEES[c], s = SHIFTS[e.shift];
    const p = { code: c, name: e.name, shift: { code: s.code, name: s.name }, working: 0, reg: 0, got: 0, noShow: 0, noReg: 0, main: 0, banh: 0, cal: [] };
    past.forEach((d, i) => {
      const date = keyOf(d), works = s.works(d), h = pastDay(c, date, works), day = days[i];
      let st = 'off';
      if (works) { p.working++; day.working++; }
      if (h.choice) {
        p.reg++; day.reg++; p[h.choice]++;
        if (h.pickedAt) { p.got++; day.got++; st = works ? 'got' : 'extra'; } else { p.noShow++; day.noShow++; st = 'noshow'; }
      } else if (works) { p.noReg++; day.noReg++; st = 'noreg'; }
      p.cal.push({ date, st, choice: h.choice, pickedAt: h.pickedAt });
    });
    p.today = { isOff: !s.works(t), choice: db.regs[c]?.[tk] || null, pickedAt: gotAt(c, tk) };
    const next = { working: 0, reg: 0, miss: [] };
    for (let n = 1; n < DAYS; n++) {
      const d = addDays(t, n), k = keyOf(d), w = s.works(d), ch = db.regs[c]?.[k];
      if (w) next.working++;
      if (ch) next.reg++; else if (w) next.miss.push(k);
    }
    p.next = next;
    return p;
  });
  /* kỳ trước (cùng độ dài, ngay trước kỳ này) để so sánh tăng / giảm */
  const prev = { working: 0, reg: 0, got: 0, noShow: 0, noReg: 0 };
  codes.forEach((c) => {
    const s = SHIFTS[EMPLOYEES[c].shift];
    for (let i = 0; i < span; i++) {
      const d = addDays(t, i - 2 * span), works = s.works(d), h = pastDay(c, keyOf(d), works);
      if (works) prev.working++;
      if (h.choice) { prev.reg++; if (h.pickedAt) prev.got++; else prev.noShow++; } else if (works) prev.noReg++;
    }
  });
  return delay({ span, days, people, prev, generatedAt: `${hhmm()} · ${ddmm(new Date())}` });
}

/* ---------------- tiện ích demo ---------------- */

/** Đưa dữ liệu demo về ban đầu — chỉ có ở bản mock */
export function resetDemo() {
  db = fresh();
  persist();
  return delay(true);
}
