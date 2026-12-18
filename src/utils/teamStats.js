/**
 * Cộng số liệu cho màn THỐNG KÊ NHÓM (quản lý nhân viên).
 * Cùng nguồn với màn công ty (api.getReport) và cùng cách cộng (addMeal), chỉ lọc lại theo nhân viên trong nhóm
 * → số của nhóm luôn bằng số trên màn công ty khi lọc đúng những người đó.
 * Màn nhóm KHÔNG so với công ty: mốc duy nhất là MỤC TIÊU của nhóm (TARGET → LIMIT).
 */
import { ODD, ODD_KINDS, blank, addMeal, pct1, oddRows } from './mealStats';

const KINDS = Object.keys(ODD_KINDS);
/** Mục tiêu của nhóm (%): đăng ký / lượt làm theo ca · đã ăn / suất đã qua giờ ăn */
export const TARGET = { reg: 90, ate: 95 };
/** Mức TỐI ĐA cho phép (%) của từng loại, suy từ mục tiêu: bỏ suất ≤ 5% (ăn ≥ 95%), chưa đăng ký ≤ 10% (đăng ký ≥ 90%), không ĐK mà ăn ≤ 5% */
export const LIMIT = { skip: 100 - TARGET.ate, miss: 100 - TARGET.reg, walk: 5 };
export const REF = 'mục tiêu tối đa';   // tên mốc khi viết thành lời (sayOdd)
/** Bỏ dấu để tìm tên: "Nguyễn" → "nguyen" */
export const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();

/** Bộ lọc: ca · giờ ăn · ngày (bấm 1 cột của biểu đồ) */
const DIMS = { shift: (p) => p.shift, slot: (p, m) => m.slot, date: (p, m) => m.date };
export const NO_FILTER = { shift: '', slot: '', date: '' };
/** Suất có khớp bộ lọc f không (skip = bỏ qua 1 bộ lọc, để biểu đồ vẫn hiện đủ cột) */
export const match = (f, p, m, skip) => Object.keys(DIMS).every((k) => k === skip || !f[k] || DIMS[k](p, m) === f[k]);

/** Nhân viên trong nhóm (codes = db.members của quản lý) khớp ô tìm tên / MSNV */
export function teamOf(people, codes, q = '') {
  const mine = new Set(codes), s = fold(q);
  return people.filter((p) => mine.has(p.code) && (!s || fold(p.name).includes(s) || p.code.includes(s)));
}

/**
 * Cộng từng người theo bộ lọc. MỌI người trong nhóm đều có 1 dòng (kể cả không có suất nào), trừ người khác ca đang lọc.
 * Trả về { rows: [{ ...người, a: { ...số đã cộng, list: suất[], meal: suất cuối } }], tot } — tot = cộng tất cả các dòng
 */
export function sumPeople(team, f) {
  const tot = blank();
  const rows = team.filter((p) => !f.shift || p.shift === f.shift).map((p) => {
    const a = { ...blank(), list: [] };
    p.meals.forEach((m) => { if (match(f, p, m)) { addMeal(a, p, m); addMeal(tot, p, m); a.meal = m; a.list.push(m); } });
    return { ...p, a };
  });
  return { rows, tot };
}

/** Mẫu số của từng loại: suất bỏ / suất đã qua giờ ăn · không ĐK mà ăn, chưa ĐK / lượt làm theo ca */
export const ofKind = (kind, a) => ODD_KINDS[kind][1](a);
/** Tỉ lệ 1 số lẻ của 1 loại */
export const rateOfKind = (kind, a) => pct1(a[kind], ofKind(kind, a));
/** Vượt mức tối đa của mục tiêu chưa */
export const over = (kind, a) => ofKind(kind, a) > 0 && rateOfKind(kind, a) > LIMIT[kind];

/**
 * So 1 người / cả nhóm với MỤC TIÊU — cùng dạng facts() để dùng chung sayOdd / OddDetail:
 * { kind, n, of, unit, rate %, avg % (= mức tối đa), usual (số lần tối đa cho phép), ratio (gấp mấy lần mức đó) }
 */
export function vsLimit(kind, a) {
  const [, of, unit] = ODD_KINDS[kind], n = a[kind], N = of(a), g = LIMIT[kind], usual = (N * g) / 100;
  return { kind, n, of: N, unit, rate: pct1(n, N), avg: g, usual: Math.round(usual), ratio: usual ? n / usual : 0 };
}

/** Tự chọn từ ngày → đến ngày: trong 90 ngày qua đến 13 ngày tới (DAYS - 1) — số ngày so với hôm nay */
export const MIN_DAY = -90, MAX_DAY = 13;
/**
 * Sửa khoảng tự chọn cho hợp lệ (a, b = số ngày so với hôm nay · moved = 'from' | 'to', ô vừa đổi) → [a, b]:
 * trong [MIN_DAY, MAX_DAY], từ ≤ đến, và không trộn ngày đã qua / hôm nay với ngày tới
 * (2 loại số khác nhau: đã ăn hay bỏ vs mới đăng ký) → kéo ô còn lại về cho khớp
 */
export function fixRange(a, b, moved) {
  a = Math.min(MAX_DAY, Math.max(MIN_DAY, a)); b = Math.min(MAX_DAY, Math.max(MIN_DAY, b));
  if (a > b) { if (moved === 'from') b = a; else a = b; }
  if (a <= 0 && b >= 1) { if (moved === 'from') b = a < 0 ? -1 : 0; else a = 1; }
  return [a, b];
}

/** Thứ 2 của tuần chứa ngày k (yyyy-mm-dd) → 'yyyy-mm-dd' */
const mondayOf = (k) => { const [y, m, d] = k.split('-').map(Number), t = new Date(y, m - 1, d); t.setDate(d - ((t.getDay() + 6) % 7)); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };

/**
 * XU HƯỚNG THEO TUẦN (thứ 2 → chủ nhật): cộng cả nhóm theo từng tuần, cùng bộ lọc ca / giờ ăn (g, không lọc ngày).
 * Trả về [{ k (thứ 2), from, to (ngày đầu / cuối CÓ số liệu trong tuần), a (số đã cộng) }], cũ → mới
 */
export function weeksOf(people, codes, q, g) {
  const map = new Map();
  teamOf(people, codes, q).forEach((p) => {
    if (g.shift && p.shift !== g.shift) return;
    p.meals.forEach((m) => {
      if (!match(g, p, m)) return;
      const k = mondayOf(m.date);
      if (!map.has(k)) map.set(k, { k, from: m.date, to: m.date, a: blank() });
      const w = map.get(k);
      if (m.date < w.from) w.from = m.date;
      if (m.date > w.to) w.to = m.date;
      addMeal(w.a, p, m);
    });
  });
  return [...map.values()].sort((a, b) => a.k.localeCompare(b.k));
}

/** Đổi từ bao nhiêu lần trở lên mới tính là tốt lên / xấu đi (1 lần chênh là chuyện bình thường) */
export const CHANGE_MIN = 2;
/**
 * AI TỐT LÊN, AI XẤU ĐI so với kỳ trước (cùng số ngày, cùng bộ lọc): mỗi người lấy loại đổi nhiều nhất (bỏ suất / chưa ĐK / không ĐK mà ăn).
 * rows = sumPeople(kỳ này).rows · oldOf = { code: số kỳ trước } → { worse, better }: [{ p, kind, now, old, d }], đổi nhiều nhất trước
 */
export function changesOf(rows, oldOf) {
  const worse = [], better = [];
  rows.forEach((p) => {
    const o = oldOf[p.code] || blank();
    const top = KINDS.map((kind) => ({ p, kind, now: p.a[kind], old: o[kind], d: p.a[kind] - o[kind] }))
      .sort((a, b) => Math.abs(b.d) - Math.abs(a.d) || b.d - a.d)[0];
    if (top.d >= CHANGE_MIN) worse.push(top);
    else if (top.d <= -CHANGE_MIN) better.push(top);
  });
  const by = (a, b) => Math.abs(b.d) - Math.abs(a.d) || b.now - a.now;
  return { worse: worse.sort(by), better: better.sort(by) };
}

/**
 * AI CẦN NHẮC: từ ODD.min lần trở lên VÀ tỉ lệ vượt mức tối đa của mục tiêu.
 * Mức "Cao": gấp ODD.timesHigh lần mức tối đa trở lên. Trả về cùng dạng findOdd().person, nặng nhất đứng đầu.
 */
export function remindOf(rows) {
  return oddRows(rows.map((p) => {
    const items = KINDS.map((k) => vsLimit(k, p.a)).filter((x) => x.n >= ODD.min && x.rate > x.avg)
      .map((x) => ({ ...x, extra: Math.max(1, x.n - (x.of * x.avg) / 100), high: x.rate >= x.avg * ODD.timesHigh, danger: x.kind === 'walk' }));
    return items.length ? { id: p.code, dim: 'person', v: p.code, who: p.name, sub: `${p.code} · ${p.shiftName}`, items } : null;
  }).filter(Boolean))
    // không ĐK mà ăn nguy hiểm nhất (bếp không nấu phần đó → thiếu suất) → lên đầu, còn lại giữ thứ tự nặng → nhẹ
    .map((x) => ({ ...x, items: [...x.items].sort((i, j) => j.danger - i.danger) }))
    .sort((a, b) => b.items[0].danger - a.items[0].danger);
}
