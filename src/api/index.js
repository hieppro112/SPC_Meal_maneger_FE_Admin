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
 */
import { EMPLOYEES, EXTRA_CODES, ROLE_BY_GROUP, ADMIN_CODES, SHIFTS, DAYS, MENU_DAYS, MEAL_SLOTS, SHIFT_GROUPS, otOptions, otHours, mealTime, slotOf, seed, DISHES, BANH } from '../data/mockData';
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
  return withDishes(fillAll({ day: keyOf(today()), lastSaved: {}, ...seed(), members, filled: {} }));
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
        const keep = Object.fromEntries(Object.keys(s.menu).filter((k) => saved.menu?.[k]).map((k) => [k, saved.menu[k]]));
        return withDishes(fillAll({ ...saved, day: keyOf(today()), menu: { ...s.menu, ...keep }, picked: s.picked, regs: { ...s.regs, ...saved.regs } }));
      }
      return withDishes(saved);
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
  // shift: ca thật (A1/B1/A2/B2/HC) · group: nhóm giờ ăn (DAY = A1, B1 · NIGHT = A2, B2 · HC) — màn bếp gom đợt theo group
  return { shift, group: SHIFTS[shift].group, shiftName: SHIFTS[shift].name, otHours: ot, mealTime: slot?.time || mealTime(shift, ot), timing: slot?.timing || 'after' };
}

/** Danh sách suất hôm nay + trạng thái đã lấy.  BE: GET /api/kitchen/today */
export function getKitchenToday() {
  const d = today(), date = keyOf(d), picked = db.picked[date] || {};
  const items = Object.keys(db.regs).filter((c) => db.regs[c][date] && EMPLOYEES[c]).map((c) => ({
    code: c, name: EMPLOYEES[c].name, choice: db.regs[c][date],
    ...mealInfo(c, d), pickedAt: picked[c] || null,
  }));
  const slots = MEAL_SLOTS.map((s) => ({ ...s, shiftName: SHIFT_GROUPS[s.group].name }));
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
  const picked = Object.keys(db.picked[keyOf(t)] || {}).length;
  return delay({ generatedAt: hhmm(), days, picked });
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

/** Chọn món trong kho cho 1 hoặc nhiều ngày.  BE: PUT /api/menu/{opt}  { dates, dishId } */
export function setMenuDish(dates, opt, dishId) {
  const d = db.dishes.find((x) => x.id === dishId);
  if (!d) return fail('NOT_FOUND', 'Không tìm thấy món trong kho');
  if (d.type !== opt) return fail('INVALID', 'Món không đúng loại');
  const menu = { ...db.menu };
  [].concat(dates).forEach((k) => { if (menu[k]) menu[k] = { ...menu[k], [opt]: dishCopy(d) }; });
  db = { ...db, menu };
  persist();
  return delay(dishCopy(d));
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
    const slot = otOptions(e.shift).indexOf(ot) > 0 ? '19:00' : '18:00';
    people.push({ code: c, name: e.name, shift: e.shift, slot, choice, pickedAt: db.picked[tk]?.[c] || null });
  });
  return delay({
    generatedAt: `${hhmm()} · ${ddmm(new Date())}`, scope: codes.length,
    shifts: Object.values(SHIFTS).map(({ code, name, desc }) => ({ code, name, desc })), days, people,
  });
}

/* ---------------- Quản lý: tình hình nhóm ---------------- */

/** Số giả ngẫu nhiên 0..1 cố định theo chuỗi (cùng người + cùng ngày → luôn ra cùng kết quả) */
function rnd(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}
/**
 * LỊCH SỬ MẪU 1 ngày đã qua của 1 người (bản demo chưa lưu lịch sử thật).
 * Mỗi người có "thói quen" riêng: tỉ lệ đăng ký và tỉ lệ đến lấy khác nhau → có người hay bỏ suất / hay quên đăng ký.
 * BE: lấy từ bảng đăng ký + bảng lượt quét nhận suất.
 */
function pastDay(code, date, works) {
  // đa số đều đặn; khoảng 1/5 hay quên đăng ký, 1/5 hay bỏ suất
  const regP = rnd(code + 'qr') < 0.2 ? 0.65 + rnd(code + 'r') * 0.15 : 0.9 + rnd(code + 'r') * 0.1;
  const gotP = rnd(code + 'qg') < 0.2 ? 0.65 + rnd(code + 'g') * 0.15 : 0.92 + rnd(code + 'g') * 0.08;
  const reg = rnd(code + date + 'a') < (works ? regP : 0.03);
  if (!reg) return { choice: null, pickedAt: null };
  const choice = rnd(code + date + 'c') < 0.2 + rnd(code + 'b') * 0.3 ? 'banh' : 'main';
  const got = rnd(code + date + 'p') < gotP;
  return { choice, pickedAt: got ? addMinStr('18:00', Math.floor(rnd(code + date + 't') * 70)) : null };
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
    p.today = { isOff: !s.works(t), choice: db.regs[c]?.[tk] || null, pickedAt: db.picked[tk]?.[c] || null };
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
