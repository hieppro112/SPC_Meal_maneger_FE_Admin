/**
 * Cộng dồn suất ăn + tìm ĐIỂM BẤT THƯỜNG (màn Thống kê toàn công ty).
 * Dữ liệu vào: people[] của api.getReport — mỗi người có meals[] = { date, works, choice, slot, st, at }.
 */
/** Tên trạng thái suất ăn (dùng chung cho biểu đồ, ô số, danh sách) */
export const ST_NAME = { ate: 'Đã ăn', skip: 'Đăng ký mà không ăn', wait: 'Hôm nay chưa nhận', walk: 'Không đăng ký mà ăn', main: 'Món chính', banh: 'Bánh ngọt', miss: 'Có OT mà chưa đăng ký ăn',
  late: 'Đăng ký bất thường', ateOn: 'Đã ăn', lateAte: 'Đăng ký bất thường' };
/** So tên theo tiếng Việt, "Tổ 2" trước "Tổ 10" */
export const byName = new Intl.Collator('vi', { numeric: true }).compare;
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
/** Phần trăm có 1 số lẻ (để so với trung bình công ty) · cách viết: 6.3 → "6,3%", 10 → "10,0%" (luôn 1 số lẻ cho thẳng cột) */
export const pct1 = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
export const pctText = (v) => `${v.toFixed(1).replace('.', ',')}%`;
/** Ô số trong bảng báo cáo: 0 → "–" cho dễ nhìn chỗ nào có số */
export const nz = (n) => n || '–';

const NUM = ['duty', 'working', 'miss', 'offReg', 'main', 'banh', 'reg', 'ate', 'skip', 'wait', 'walk', 'late', 'lateAte', 'ateOn', 'ateM', 'ateB', 'skipM', 'skipB'];
export const blank = () => ({ codes: new Set(), ...Object.fromEntries(NUM.map((k) => [k, 0])) });
/** reg = số suất đăng ký = ate + skip + wait (ngày tới: chỉ có main / banh) · miss = CÓ OT mà không đăng ký ăn (gồm cả walk)
    duty = lượt ĐI LÀM theo ca (V_Emp_Shift, có OT hay không đều tính) · working = lượt CÓ OT (V_Emp_OT, OT > 0): chỉ người có OT mới có suất ăn
    offReg = không có OT mà vẫn đăng ký ăn → luôn đúng: working - miss + offReg = reg
    late = đăng ký bất thường (sau giờ chốt sổ, nằm trong reg / banh) · cột chồng tách "đã ăn" = ateOn (đăng ký đúng hạn) + lateAte (đăng ký bất thường)
    ateM / ateB, skipM / skipB = đã ăn / không ăn tách theo loại suất Món chính / Bánh (flow bước 15: báo cáo theo loại suất) */
export const addMeal = (a, p, m) => {
  a.codes.add(p.code);
  if (m.onShift) a.duty++;
  if (m.works) a.working++;
  if (m.choice) { a[m.choice]++; a.reg++; if (!m.works) a.offReg++; if (m.late) a.late++; } else if (m.works) a.miss++;
  if (m.st in a) a[m.st] += m.st === 'reg' ? 0 : 1;
  if (m.st === 'ate') a[m.choice && m.late ? 'lateAte' : 'ateOn']++;
  if (m.st === 'ate' || m.st === 'skip') a[m.st + (m.choice === 'banh' ? 'B' : 'M')]++;
  return a;
};
export const sumOf = (rows) => rows.reduce((t, r) => { NUM.forEach((k) => { t[k] += r[k]; }); return t; }, blank());
/** Tỉ lệ ăn: chỉ tính suất đã qua giờ (không tính suất hôm nay còn chờ nhận) */
export const ateRate = (a) => pct(a.ate, a.ate + a.skip);

/**
 * Nấu dư / thiếu nếu bếp nấu ĐÚNG SỐ ĐĂNG KÝ. Người KHÔNG đăng ký mà ăn chỉ được phát BÁNH NGỌT (không lấy món chính), nên:
 *  - Món chính dư = suất món chính đăng ký mà không ăn (nấu xong phải ăn trong ngày, không để sang hôm sau)
 *  - Bánh = suất bánh đăng ký mà không ăn − không đăng ký mà ăn, CỘNG CHUNG cả khoảng:
 *    bánh đóng gói để được sang hôm sau, nên bánh dư ngày này bù được cho ngày thiếu. Âm = thiếu bánh.
 * Suất còn chờ nhận chưa tính. Trả về { over (tổng dư), main (món chính dư), banh (bánh dư), short (bánh thiếu) }.
 * (Chưa có số bếp THỰC NẤU — khi BE có thì thay số đăng ký bằng số đó.)
 */
export function leftover(meals) {
  let main = 0, banh = 0;
  meals.forEach((m) => {
    if (m.st === 'skip') { if (m.choice === 'banh') banh++; else main++; } else if (m.st === 'walk') banh--;
  });
  return { main, banh: Math.max(0, banh), short: Math.max(0, -banh), over: main + Math.max(0, banh) };
}

/* ---------- điểm bất thường ---------- */
/**
 * Ngưỡng — chỉnh ở đây, phần giải thích trên màn hình đọc theo các số này.
 * KHÔNG dùng mốc cố định kiểu "từ 2 lần": càng nhiều người / nhiều ngày thì càng nhiều người dính dù ăn uống bình thường.
 * Thay vào đó: so với mức chung toàn công ty và chỉ báo khi khó có thể do ngẫu nhiên (chance).
 */
export const ODD = {
  minPeople: 3,      // xưởng / tổ dưới số người này thì không xét theo nhóm (xem ở mức nhân viên)
  min: 3,            // ít nhất bấy nhiêu lần
  times: 1.3,        // tỉ lệ cao hơn mức chung ít nhất bấy nhiêu lần
  timesHigh: 2,      // từ bấy nhiêu lần (và chắc chắn hơn 100 lần) → mức "Cao"
  chance: 0.5,       // số dòng báo nhầm chấp nhận được mỗi lượt xét, nếu mọi người đều như nhau → ngưỡng tự chặt hơn khi đông người
  top: 8,            // bảng hiện trước bấy nhiêu dòng
};
/** Không có OT mà đăng ký (offReg) là chuyện bình thường nên KHÔNG nằm trong các loại bất thường.
    Loại → [tên, mẫu số, đơn vị của mẫu số, suất này có thuộc loại không] */
export const ODD_KINDS = {
  skip: ['Đăng ký mà không ăn', (a) => a.ate + a.skip, 'suất', (m) => m.st === 'skip'],
  walk: ['Không đăng ký mà ăn', (a) => a.working, 'lượt OT', (m) => m.st === 'walk'],
  miss: ['Có OT mà không đăng ký ăn', (a) => a.working, 'lượt OT', (m) => m.works && !m.choice],
};
const KINDS = Object.keys(ODD_KINDS);

/** ln(n!) — tính dần rồi nhớ lại */
const LF = [0];
const lnFact = (n) => { while (LF.length <= n) LF.push(LF[LF.length - 1] + Math.log(LF.length)); return LF[n]; };
/** Xác suất có TỪ n lần trở lên trong N lượt nếu mỗi lượt xảy ra với tỉ lệ p (phân phối nhị thức) */
export function tail(n, N, p) {
  if (n <= 0 || p >= 1) return 1;
  if (p <= 0 || n > N) return 0;
  let t = Math.exp(lnFact(N) - lnFact(n) - lnFact(N - n) + n * Math.log(p) + (N - n) * Math.log(1 - p)), sum = 0;
  for (let k = n; k <= N && t > sum * 1e-9; k++) { sum += t; t *= ((N - k) / (k + 1)) * (p / (1 - p)); }
  return Math.min(1, sum);
}
const rateOf = (kind, a) => a[kind] / (ODD_KINDS[kind][1](a) || 1);
/**
 * So 1 nhóm / 1 người (a) với toàn công ty (all), r0 = tỉ lệ chung:
 * { kind, n, of, unit, rate %, avg % (trung bình công ty), usual (số lần nếu bằng trung bình công ty), ratio (gấp mấy lần) }
 */
export function facts(kind, a, all, r0 = rateOf(kind, all)) {
  const [, of, unit] = ODD_KINDS[kind], n = a[kind], N = of(a), usual = N * r0;
  return { kind, n, of: N, unit, rate: pct1(n, N), avg: pct1(r0, 1), usual: Math.round(usual), ratio: usual ? n / usual : 0 };
}
/** Số lần cho dễ đọc: 1.42 → "1,4" · 7.3 → "7" */
export const timesText = (r) => (r >= 3 ? String(Math.round(r)) : r.toFixed(1).replace('.0', '').replace('.', ','));
/**
 * Hơn / kém trung bình công ty BAO NHIÊU: [chữ, lớp màu]. usual = số lần nếu nơi đó bằng trung bình công ty.
 * Luôn ghi ra số; chỉ tô màu khi chênh từ ODD.times lần (cùng mốc với bảng bất thường)
 */
export function versus(n, usual, unit) {
  const d = n - Math.round(usual);
  if (!d) return ['bằng', 'mut'];
  return [`${d > 0 ? 'nhiều hơn' : 'ít hơn'} ${Math.abs(d)} ${unit}`, n >= ODD.min && n >= usual * ODD.times ? 'up' : usual >= ODD.min && n * ODD.times <= usual ? 'down' : 'mut'];
}
/**
 * Viết 1 kết quả facts / findOdd thành lời: [CÓ BAO NHIÊU, TỈ LỆ Ở ĐÂY VÀ TRUNG BÌNH CÔNG TY, HƠN KÉM BAO NHIÊU].
 * day(k) = ngày dạng ngắn · ref = tên mốc so sánh (x.avg): mặc định trung bình công ty, màn nhóm dùng "mục tiêu tối đa"
 */
export const SAY = { skip: 'suất đăng ký rồi không ăn', walk: 'suất ăn mà không đăng ký', miss: 'lượt có OT không đăng ký ăn' };
export const unitOf = (kind) => SAY[kind].split(' ')[0];   // 'suất' | 'lượt'
/** ref = null: không ghi mốc so sánh ở dòng 2 (màn nhóm) */
export function sayOdd(x, day, ref = 'trung bình công ty') {
  return [`${x.n} ${SAY[x.kind]}${x.date ? ` ngày ${day(x.date)}` : ''}`,
    `${x.n}/${x.of} ${x.unit} = ${pctText(x.rate)}${ref ? `, ${ref} ${pctText(x.avg)}` : ''}`,
    x.n < ODD.min ? 'Số lần còn ít, chưa đủ để kết luận' : `So với ${ref}: ${versus(x.n, x.usual, unitOf(x.kind))[0]}`];
}
/** Có bất thường không; tests = số phép so trong cả bảng. Không → null */
function judge(kind, a, all, r0, tests) {
  const x = facts(kind, a, all, r0);
  if (x.n < ODD.min || x.ratio < ODD.times) return null;
  const c = tail(x.n, x.of, r0) * tests;
  return c > ODD.chance ? null : { ...x, extra: Math.max(1, x.n - x.usual), high: x.ratio >= ODD.timesHigh && c <= ODD.chance / 100 };
}

/** Số lần bỏ suất LIỀN NHAU dài nhất (bỏ qua ngày không đăng ký, suất còn chờ) */
const streakOf = (meals) => {
  let best = 0, cur = 0;
  meals.forEach((m) => { if (m.st === 'skip') best = Math.max(best, ++cur); else if (m.st === 'ate') cur = 0; });
  return best;
};

/**
 * Tìm điểm bất thường trong phạm vi đang lọc. Mỗi xưởng / tổ / người tối đa 1 phần tử, các lỗi gộp trong items.
 *  ok(p, m)   suất có thuộc phạm vi đang xem không
 *  base(p, m) suất có thuộc MỨC CHUNG để so sánh không (toàn công ty, cùng ngày / giờ ăn đang lọc)
 * Trả về { plant: [], dept: [], person: [] }, mỗi phần tử { id, dim, v, who, sub, items: [] }, items[i] =
 *  { ...facts, extra (nhiều hơn mức chung bao nhiêu lần), high,
 *    hit, people (nhóm: hit / people người có lỗi này), date?, more? (chỉ bị vài ngày: ngày nặng nhất, số ngày khác),
 *    days? [[ngày, n, of]] (bị cả kỳ: các ngày nặng), dates? (nhân viên), streak? }
 * Số phép so tính theo CẢ CÔNG TY nên lọc vào 1 xưởng không làm người đang bình thường thành bất thường.
 * Dùng oddRows() để lọc theo loại + xếp hạng trước khi hiện.
 */
export function findOdd(people, ok, base) {
  const all = blank(), dayAll = new Map(), out = { plant: [], dept: [], person: [] };
  const groups = { plant: new Map(), dept: new Map() }, names = { plant: new Set(), dept: new Set() }, persons = [];
  const into = (map, k, p, m) => { if (!map.has(k)) map.set(k, blank()); addMeal(map.get(k), p, m); };
  people.forEach((p) => {
    names.plant.add(p.plant); names.dept.add(p.dept);
    const mine = p.meals.filter((m) => { if (base(p, m)) { addMeal(all, p, m); into(dayAll, m.date, p, m); } return ok(p, m); });
    if (!mine.length) return;
    const a = mine.reduce((t, m) => addMeal(t, p, m), blank());
    persons.push([p, a, mine]);
    ['plant', 'dept'].forEach((dim) => {
      if (!groups[dim].has(p[dim])) groups[dim].set(p[dim], { a: blank(), list: [], days: new Map(), plants: new Set() });
      const g = groups[dim].get(p[dim]);
      g.list.push(a); g.plants.add(p.plant);
      mine.forEach((m) => { addMeal(g.a, p, m); into(g.days, m.date, p, m); });
    });
  });
  const r0 = Object.fromEntries(KINDS.map((k) => [k, rateOf(k, all)]));
  const check = (kind, a, units) => judge(kind, a, all, r0[kind], units * KINDS.length);

  /* --- nhân viên --- */
  persons.forEach(([p, a, mine]) => {
    const items = KINDS.map((k) => check(k, a, people.length)).filter(Boolean);
    if (!items.length) return;
    items.forEach((x) => { x.dates = mine.filter(ODD_KINDS[x.kind][3]).map((m) => m.date); if (x.kind === 'skip') x.streak = streakOf(mine); });
    out.person.push({ id: p.code, dim: 'person', v: p.code, who: p.name, team: p.dept, sub: `${p.code} · ${p.dept}`, items });
  });
  /* --- xưởng / tổ: cả kỳ, và riêng "không ăn" thì xét thêm từng ngày --- */
  ['plant', 'dept'].forEach((dim) => groups[dim].forEach((g, v) => {
    const size = g.a.codes.size, units = names[dim].size;
    if (size < ODD.minPeople) return;
    const items = KINDS.map((k) => { const x = check(k, g.a, units); return x && { ...x, hit: g.list.filter((a) => a[k]).length, people: size }; }).filter(Boolean);
    if (g.days.size > 1) {
      const bad = [...g.days].map(([date, a]) => {
        const x = judge('skip', a, all, Math.max(r0.skip, rateOf('skip', dayAll.get(date))), units * g.days.size);
        return x && { ...x, date, hit: a.skip, people: size };
      }).filter(Boolean).sort((a, b) => b.extra - a.extra);
      const whole = items.find((x) => x.kind === 'skip');
      if (whole) whole.days = bad.map((x) => [x.date, x.n, x.of]);
      else if (bad.length) items.push({ ...bad[0], more: bad.length - 1 });
    }
    if (items.length) out[dim].push({ id: v, dim, v, who: v, sub: `${dim === 'dept' ? [...g.plants].sort(byName).join(', ') + ' · ' : ''}${size} người`, items });
  }));
  return out;
}

/** Lọc theo loại ('' = mọi loại) + xếp: mức Cao trước, rồi NHIỀU HƠN MỨC CHUNG nhất trước. Lỗi nặng nhất đứng đầu items. */
export function oddRows(list, kind = '') {
  const worse = (a, b) => b.high - a.high || b.extra - a.extra;
  return list.map((x) => ({ ...x, items: x.items.filter((i) => !kind || i.kind === kind).sort(worse) })).filter((x) => x.items.length)
    .sort((a, b) => worse(a.items[0], b.items[0]) || byName(a.who, b.who));
}
