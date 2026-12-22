import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import ScopeSwitch from '../components/ScopeSwitch';
import OddDetail from '../components/OddDetail';
import Attention from '../components/Attention';
import Donut, { slices } from '../components/Donut';
import DishSkip from '../components/DishSkip';
import DishStats from '../components/DishStats';
import SkipWhen from '../components/SkipWhen';
import PeopleList from '../components/PeopleList';
import PersonDetail from '../components/PersonDetail';
import Bars from '../components/Bars';
import ChartBox from '../components/ChartBox';
import { ST_NAME, ODD, byName, nz, pct, blank, addMeal, sumOf, ateRate, leftover, findOdd, facts, flowGaps } from '../utils/mealStats';
import FlowGaps from '../components/FlowGaps';
import { WD, ddmm, dayLabel, fromKey, today, keyOf, addDays } from '../utils/date';
import { MIN_DAY, MAX_DAY, fixRange } from '../utils/teamStats';
import { CUTOFF } from '../data/mockData';
import Loading from '../components/Loading';
import { downloadCsv } from '../utils/csv';

/**
 * THỐNG KÊ TOÀN CÔNG TY (quản lý bếp / admin / IT quản lý · chỉ xem).
 * Nhìn vào là biết: bao nhiêu suất đăng ký, bao nhiêu người ăn, ai đăng ký mà không ăn, ai không đăng ký mà ăn.
 *  1. Chọn thời gian + lọc xưởng, bộ phận, ca, giờ ăn → mọi số bên dưới đổi theo
 *  2. CẦN CHÚ Ý (Attention): tối đa 3 nơi / người, nặng nhất đứng đầu, bấm → trang chi tiết (OddDetail)
 *     Số chính: bếp cần nấu, đã ăn, không ăn, ăn thêm, nấu dư / thiếu (bấm "không ăn" / "không đăng ký" → danh sách tên)
 *  3. Biểu đồ theo NGÀY và theo GIỜ ĂN (tạm để trong nút "Xem biểu đồ" → hộp ChartBox), bấm 1 cột = lọc (bấm 1 ngày → biểu đồ giờ là của ngày đó)
 *  4. Bảng tổng hợp theo xưởng | bộ phận | ca | giờ ăn | ngày + 2 biểu đồ tròn (suất bỏ là của ai, chính / bánh) · danh sách nhân viên (PeopleList, chia trang; bấm 1 dòng → PersonDetail)
 * Bố cục: 1–3 và bảng tổng hợp nằm gọn trong MỘT màn hình (.ov-one, biểu đồ tự cao thấp theo màn hình, bảng KHÔNG cuộn trong khung: quá TOP_ROWS dòng thì hiện trước chừng đó + nút "Xem tất cả");
 * danh sách nhân viên ở dưới, cuộn xuống mới thấy.
 * Theo dõi từng người trong nhóm của mình: màn TeamStatsScreen ("Nhóm của tôi").
 */

/** Khoảng thời gian: [khóa, nhãn, từ, đến] — số ngày so với hôm nay. "Qua" = các ngày ĐÃ XONG, không gồm hôm nay (hôm nay còn suất chưa nhận → xem riêng) */
const PERIODS = [
  ['p30', '30 ngày qua', -30, -1, '30 ngày'], ['p7', '7 ngày qua', -7, -1, '7 ngày'], ['today', 'Hôm nay', 0, 0, 'Hôm nay'],
  ['tmr', 'Ngày mai', 1, 1, 'Ngày mai'], ['n7', '7 ngày tới', 1, 7, '7 ngày'], ['n13', '13 ngày tới', 1, 13, '13 ngày'],
];
/** thanh thời gian chia nhóm (giống màn nhóm): đã qua | hôm nay | sắp tới · nút dùng nhãn ngắn (cột 5) */
const PERIOD_GROUPS = [['Đã qua', ['p30', 'p7']], ['', ['today']], ['Sắp tới', ['tmr', 'n7', 'n13']]];
const offsetOf = (k) => Math.round((fromKey(k) - today()) / 864e5);
const keyAt = (n) => keyOf(addDays(today(), n));
/** [khóa, nhãn, từ, đến] của khoảng đang xem: có sẵn (PERIODS) hoặc tự chọn (range = { from, to } dạng yyyy-mm-dd) — giống màn nhóm */
const spanOf = (period, range) => (period !== 'custom' ? PERIODS.find((x) => x[0] === period)
  : ['custom', range.from === range.to ? dayLabel(fromKey(range.from)) : `${ddmm(fromKey(range.from))} → ${ddmm(fromKey(range.to))}`, offsetOf(range.from), offsetOf(range.to)]);
/** kỳ ngay trước, cùng độ dài, để so tăng / giảm: có sẵn (PREV) · tự chọn toàn ngày đã qua → lùi đúng bấy nhiêu ngày */
const prevOf = (period, from, to) => PREV[period] || (period === 'custom' && to < 0 ? [from - (to - from + 1), from - 1] : null);
/** Kỳ ngay trước đó, cùng độ dài, để so sánh tăng / giảm */
const PREV = { p30: [-60, -31], p7: [-14, -8] };
/** Cách gom / bộ lọc: khóa → [nhãn, lấy giá trị từ (người, suất)] */
const CELL_TAB = ['miss', 'offReg', 'late', 'skip', 'wait', 'walk'];   // ô số của bảng tổng hợp có tab riêng ở bảng nhân viên
const CELL_SORT = ['working', 'main', 'banh', 'ate'];                    // ô số không có tab riêng → tab Tất cả, xếp theo cột này
const DIMS = {
  plant: ['Xưởng', (p) => p.plant],
  section: ['Section', (p) => p.section || 'Chưa rõ'],
  dept: ['Tổ (Group)', (p) => p.dept],
  shift: ['Ca', (p) => p.shift],
  slot: ['Giờ ăn', (p, m) => m.slot],
  date: ['Ngày', (p, m) => m.date],
};
const DIM_KEYS = Object.keys(DIMS);
const TOP_ROWS = 7;   // bảng tổng hợp theo tổ / ngày: số dòng hiện trước
/** Các tab "Tổng hợp theo": 2 bảng cây, bấm để mở / thu — Xưởng ▸ Tổ · Ngày ▸ Ca ▸ Giờ ăn */
const BY_TABS = [['org', 'Xưởng · Section · Tổ'], ['time', 'Ngày · Ca · Giờ ăn']];
const NO_FILTER = { plant: '', section: '', dept: '', shift: '', slot: '', date: '' };
const FAC_KEY = 'otmeal-report-fac';   // xưởng chọn lần trước (nhớ trên máy này)
/** Suất có khớp bộ lọc f không (skip = bỏ qua 1 bộ lọc) */
const match = (f, p, m, skip) => DIM_KEYS.every((k) => k === skip || !f[k] || DIMS[k][1](p, m) === f[k]);

/** ▲▼ so với kỳ trước; up = 'bad' | 'good': tăng là xấu hay tốt */
const Delta = ({ n, unit = '', up, than }) => (n === 0 ? <span className="dl">Bằng {than}</span>
  : <span className={'dl ' + ((n > 0) === (up === 'good') ? 'good' : 'bad')}>{n > 0 ? '▲' : '▼'} {Math.abs(n)}{unit} so với {than}</span>);

const Meter = ({ v, title, tone = '' }) => <span className="rpm" title={title}><span className={'rmeter ' + tone}><i style={{ width: v + '%' }} /></span><em>{v}%</em></span>;
/** 1 ô số chính, mọi ô cùng khuôn: tên → số (+ đơn vị) → 1 dòng chi tiết → chân (so kỳ trước · xem tên) */
/** Số chính của ô = 2 số Món chính · Bánh (không cần số tổng: bếp nấu theo từng món) */
/*  main = null: chỉ có cột Bánh (không ĐK mà ăn chỉ được phát Bánh ngọt) · banh = null: chỉ có cột Món chính (nấu dư) · late: thêm cột ĐK bất thường (nằm trong Bánh) */
const MainBanh = ({ main, banh, late }) => <span className={'ck-mb' + (late != null ? ' three' : '')}>{main != null && <span className="m"><small><i className="k main" />Món chính</small>{main}</span>}{banh != null && <span className="b"><small><i className="k banh" />Bánh</small>{banh}</span>}
  {late != null && <span className="lt" title={`Đăng ký sau giờ chốt sổ ${CUTOFF}: chỉ được Bánh ngọt · đã tính trong số Bánh`}><small><i className="k late" />Bất thường</small>{late}</span>}</span>;

const Kpi = ({ as: Tag = 'div', cls = '', t, n, unit, c, foot, ...rest }) => <Tag className={'rkpi ck ' + cls} {...rest}>
  <small className="ck-t">{t}</small><b className="ck-n">{n}{unit && <i>{unit}</i>}</b><span className="ck-c">{c}</span><span className="ck-f">{foot}</span>
</Tag>;

export default function ReportScreen({ user, slot, onBack, onScope, toast }) {
  const [period, setPeriod] = useState('p7');
  const [range, setRange] = useState(null);          // khoảng tự chọn { from, to } (yyyy-mm-dd) khi period = 'custom'
  const [draft, setDraft] = useState(null);          // 2 ô ngày đang gõ / chọn, chưa áp dụng { from, to }
  const timer = useRef(0);
  const [raw, setRaw] = useState(null);              // số liệu BE trả về (cả công ty) · kèm period: thuộc khoảng nào
  const [fac, setFac] = useState(() => localStorage.getItem(FAC_KEY) || '');   // xưởng đang chọn ([Factory (New)]) · '' = toàn công ty
  const [f, setF] = useState(NO_FILTER);
  const [by, setBy] = useState('org');
  const [dishTab, setDishTab] = useState('');       // đang mở thống kê từng món: 'main' | 'banh'
  const [whenAt, setWhenAt] = useState(null);       // đang xem ngày / giờ / ca bỏ suất của nơi nào: { k, name } (k = '' = cả phạm vi đang lọc)
  const closeWhen = useCallback(() => setWhenAt(null), []);
  const closeDish = useCallback(() => setDishTab(''), []);
  const [open, setOpen] = useState(() => new Set(fac ? ['org|' + fac] : [])); // xưởng đã nhớ → mở sẵn · bảng cây: các dòng đang mở ('org|xưởng', 'time|ngày|ca'…)
  const [sortBy, setSortBy] = useState(null);       // bảng tổng hợp: sắp xếp theo cột { k, dir: -1 lớn → nhỏ | 1 nhỏ → lớn } · null = mặc định
  const [allDays, setAllDays] = useState(false);     // tab Ngày · Ca · Giờ ăn: đang xem hết các ngày
  const [dish, setDish] = useState(false);           // biểu đồ: false = tình trạng ăn, true = số món chính / bánh
  const [trail, setTrail] = useState([]);            // trang chi tiết đang mở: [{ dim, v, kind }, …], cuối = đang xem, trước đó = để quay lại
  const [hist, setHist] = useState(null);            // 28 ngày đã qua, tải khi mở trang chi tiết lần đầu
  const [who, setWho] = useState('');                // MSNV đang mở popup chi tiết nhân viên ('' = đóng)
  const [next13, setNext13] = useState(null);        // 13 ngày tới, tải khi mở popup chi tiết nhân viên lần đầu
  const [cmd, setCmd] = useState(null);              // lệnh cho danh sách nhân viên: { tab, q }
  const [hit, setHit] = useState(null);              // ô số vừa bấm ở bảng tổng hợp (tô nổi để biết bảng nhân viên đang lọc theo ô nào)
  const [busy, setBusy] = useState(false);
  const [chartOn, setChartOn] = useState(false);     // đang mở hộp biểu đồ
  const closeChart = useCallback(() => setChartOn(false), []);

  const last = useRef(0);                            // chỉ nhận kết quả của lần tải mới nhất
  const load = useCallback(() => {
    const [, , from, to] = spanOf(period, range), n = ++last.current;
    setBusy(true);
    const prev = prevOf(period, from, to);
    return Promise.all([api.getReport(user.code, from, to), prev ? api.getReport(user.code, ...prev) : null, period === 'tmr' ? null : api.getReport(user.code, 1, 1)])
      .then(([r, before, tmr]) => { if (n === last.current) { setRaw({ ...r, period, range, before: before?.people, tmr: tmr?.people }); setHist(null); } })
      .catch((e) => toast(e.message, 'bad')).finally(() => { if (n === last.current) setBusy(false); });
  }, [user.code, period, range, toast]);
  useEffect(() => { load(); }, [load]);
  /* chỉ tính người có lịch OT / đăng ký / lượt nhận trong khoảng (bỏ người cả khoảng đều nghỉ) + theo xưởng đang chọn */
  const keepP = useCallback((p) => (!fac || p.plant === fac) && p.meals.some((m) => m.st !== 'off'), [fac]);
  const rep = useMemo(() => raw && { ...raw, people: raw.people.filter(keepP), before: raw.before?.filter(keepP), tmr: raw.tmr?.filter(keepP) }, [raw, keepP]);
  /* danh sách xưởng để chọn: lấy từ số liệu cả công ty (giữ cả xưởng đã lưu dù kỳ này không có ai) */
  const facs = useMemo(() => {
    const s = new Set(raw ? raw.people.filter((p) => p.meals.some((m) => m.st !== 'off')).map((p) => p.plant) : []);
    if (fac) s.add(fac);
    return [...s].sort(byName);
  }, [raw, fac]);
  const pickFac = (v) => {
    setFac(v); if (v) localStorage.setItem(FAC_KEY, v); else localStorage.removeItem(FAC_KEY);
    setHit(null); setTrail([]); setF((x) => ({ ...x, plant: '', section: '', dept: '' }));
    setOpen(new Set(v ? ['org|' + v] : []));   // chọn 1 xưởng → mở sẵn các section của xưởng đó
  };
  /* 2 ô ngày luôn hiện đúng khoảng đang xem (kể cả khi bấm nút có sẵn) */
  useEffect(() => { if (rep) setDraft({ from: rep.days[0].date, to: rep.days[rep.days.length - 1].date }); }, [rep]);
  useEffect(() => () => clearTimeout(timer.current), []);
  /* chiều cao thanh đầu trang → biến --head, để phần chính cao đúng phần màn hình còn lại */
  useLayoutEffect(() => {
    const el = document.querySelector('.topbar');
    if (!el) return undefined;
    const set = () => document.documentElement.style.setProperty('--head', el.offsetHeight + 'px');
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* phần nặng (cộng từng người, tìm bất thường): chỉ tính lại khi đổi số liệu hoặc bộ lọc */
  const calc = useMemo(() => {
    if (!rep) return null;
    const persons = [], tot = blank();
    rep.people.forEach((p) => {
      const a = { ...blank(), list: [] };
      p.meals.forEach((m) => { if (match(f, p, m)) { addMeal(a, p, m); addMeal(tot, p, m); a.meal = m; a.list.push(m); } });
      if (a.working || a.reg) persons.push({ ...p, a });
    });
    /* bất thường: so với mức chung của toàn công ty trong cùng ngày / giờ ăn đang lọc */
    const odd = findOdd(rep.people, (p, m) => match(f, p, m), (p, m) => (!f.date || m.date === f.date) && (!f.slot || m.slot === f.slot));
    const meals = persons.flatMap((p) => p.a.list);
    // ateBy / skipBy: suất đã ăn / đăng ký mà không ăn chia theo món · left: nấu dư / thiếu so với số đăng ký
    const by = (st) => meals.reduce((a, m) => { if (m.st === st && m.choice) a[m.choice]++; return a; }, { main: 0, banh: 0 });
    return { persons, tot, odd, ateBy: by('ate'), skipBy: by('skip'), left: leftover(meals) };
  }, [rep, f]);

  /* ô "Ngày mai" và kỳ trước: theo cùng bộ lọc (trừ ngày) */
  const extra = useMemo(() => {
    if (!rep) return null;
    const g = { ...f, date: '' }, cut = (people) => people?.flatMap((p) => p.meals.filter((m) => match(g, p, m)).map((m) => [p, m]));
    const add = (list) => list && list.reduce((a, [p, m]) => addMeal(a, p, m), blank()), old = !f.date && cut(rep.before);
    return { tmr: add(cut(rep.tmr)), old: old ? { ...add(old), left: leftover(old.map(([, m]) => m)) } : null };
  }, [rep, f]);
  /* trang chi tiết */
  const at = trail[trail.length - 1];
  const needHist = (!!at || !!who) && !hist;
  useEffect(() => {
    if (!needHist) return undefined;
    let on = true;
    api.getReport(user.code, -28, -1).then((r) => { if (on) setHist(r); }).catch((e) => toast(e.message, 'bad'));
    return () => { on = false; };
  }, [needHist, user.code, toast]);
  const keep = useCallback((p, m, past, all) => match({ ...NO_FILTER, shift: all ? '' : f.shift, slot: f.slot, date: past ? '' : f.date }, p, m), [f.shift, f.slot, f.date]);
  const closeDetail = useCallback(() => setTrail([]), []);
  const closeWho = useCallback(() => setWho(''), []);
  const needNext = !!who && !next13;
  useEffect(() => {
    if (!needNext) return undefined;
    let on = true;
    api.getReport(user.code, 1, 13).then((r) => { if (on) setNext13(r); }).catch((e) => toast(e.message, 'bad'));
    return () => { on = false; };
  }, [needNext, user.code, toast]);

  /* bấm ô "Ngày mai cần nấu": đổi cả trang sang ngày mai, tải xong thì cuộn xuống bảng nhân viên mở đúng tab (không thì bấm xong tưởng chưa hiện gì) */
  const goList = useRef('');
  useEffect(() => {
    if (raw?.period !== 'tmr' || !goList.current) return;
    setCmd({ tab: goList.current, q: '' });
    goList.current = '';
    setTimeout(() => document.getElementById('ov-list')?.scrollIntoView?.({ behavior: 'smooth' }), 60);
  }, [raw]);
  const pickPeriod = (k) => { goList.current = ''; setHit(null); setPeriod(k); setF((x) => ({ ...x, date: '' })); setOpen(new Set(fac ? ['org|' + fac] : [])); setAllDays(false); };
  /* gõ / chọn ngày: chờ 0,5 giây sau lần đổi cuối rồi mới áp dụng (gõ dở năm thì chưa tải) · không trộn ngày đã qua với ngày tới (fixRange) */
  const editDay = (moved, v) => {
    const d = { ...draft, [moved]: v }, lo = keyAt(MIN_DAY), hi = keyAt(MAX_DAY), ok = (k) => k && k >= lo && k <= hi;
    setDraft(d);
    clearTimeout(timer.current);
    if (!ok(d.from) || !ok(d.to)) return;
    timer.current = setTimeout(() => {
      const [a, b] = fixRange(offsetOf(d.from), offsetOf(d.to), moved);
      setHit(null); setRange({ from: keyAt(a), to: keyAt(b) }); setPeriod('custom'); setF((x) => ({ ...x, date: '' })); setOpen(new Set(fac ? ['org|' + fac] : [])); setAllDays(false);
    }, 500);
  };
  const toggle = (dim, v) => setF((x) => ({ ...x, [dim]: x[dim] === v ? '' : v }));

  const header = (
    <div className="ehead">
      <div className="eh-mid rp-mid">
        <div className="eh-who"><span className="eh-av" aria-hidden="true">{user.name.split(' ').slice(-1)[0][0]}<i><Icon d={I.check} size={9} w={4} /></i></span><div><b>{user.name}</b><span>MSNV {user.code} · {user.band} · {user.role === 'admin' ? 'Admin' : 'Quản lý IT'}</span></div></div>
        <ScopeSwitch value="report" onChange={onScope} />
      </div>
      <button className="btn sm" onClick={() => load().then(() => toast('Đã làm mới số liệu'))} disabled={busy}><Icon d={I.reset} size={16} />Làm mới</button>
      <button className="btn sm" onClick={() => window.print()}><Icon d={I.print} size={16} />In</button>
      <button className="btn xong" onClick={onBack}><Icon d={I.left} size={18} w={3} />Về đăng ký</button>
    </div>
  );
  if (!rep) return <>{slot && createPortal(header, slot)}<Loading kind="stats" text="Đang tải số liệu…" /></>;

  /* ---- khoảng đang xem ---- */
  const per = spanOf(rep.period, rep.range);
  const future = !rep.days[0].isPast && !rep.days[0].isToday, past = rep.days[rep.days.length - 1].isPast, multi = rep.days.length > 1;
  const oneDay = !multi || !!f.date;
  const day = oneDay ? rep.days.find((d) => d.date === f.date) || rep.days[0] : null;
  const slotOf = Object.fromEntries(rep.slots.map((s) => [s.key, s]));
  const dayOf = Object.fromEntries(rep.days.map((d) => [d.date, d]));
  const shiftName = Object.fromEntries(rep.people.map((p) => [p.shift, p.shiftName]));
  const dayShort = (k) => { const d = fromKey(k); return `${WD[d.getDay()]} ${ddmm(d)}`; };
  const label = (dim, v) => (dim === 'shift' ? shiftName[v] : dim === 'slot' ? slotOf[v].time : dim === 'date' ? dayShort(v) : v);

  /* ---- lọc + cộng: skip = bỏ qua bộ lọc của chính cách gom đó (để bảng vẫn hiện đủ dòng, dòng đang lọc sáng lên) ---- */
  const { persons, tot, odd, ateBy, skipBy, left } = calc;
  const groupBy = (dim) => {
    const g = new Map();
    rep.people.forEach((p) => p.meals.forEach((m) => {
      if (!match(f, p, m, dim)) return;
      const k = DIMS[dim][1](p, m);
      if (!g.has(k)) g.set(k, blank());
      addMeal(g.get(k), p, m);
    }));
    const order = dim === 'slot' ? rep.slots.map((s) => s.key) : dim === 'date' ? rep.days.map((d) => d.date) : [...g.keys()].sort(byName);
    return order.filter((k) => g.has(k)).map((k) => ({ k, ...g.get(k) }));
  };

  const orgTop = fac ? 'section' : 'plant';                         // đã chọn 1 xưởng → chia theo section thay cho xưởng
  const dimNow = by === 'org' ? orgTop : 'shift';                 // cấp để chia biểu đồ tròn
  const rows = groupBy(dimNow);
  const sum = sumOf(rows);
  /* biểu đồ: nhiều ngày → theo ngày + theo giờ · 1 ngày → theo giờ + theo xưởng */
  const series = (dim) => groupBy(dim).map((r) => {
    const d = dim === 'date' && fromKey(r.k), s = dim === 'slot' && slotOf[r.k];
    return { ...r, l1: d ? WD[d.getDay()] : s ? s.time : r.k, l2: d ? ddmm(d) : s ? s.shiftName.replace('Ca ', '') : `${r.codes.size} người`,
      title: d ? `${dayLabel(d)} · ${dayOf[r.k].dish}` : s ? `${s.time} · ${s.shiftName} · OT ${s.ot}h` : r.k };
  });
  const charts = (multi ? ['date', 'slot'] : ['slot', orgTop]).map((k) => [k, series(k)]);
  const byDish = future || dish;                                    // ngày tới chưa có ai ăn → luôn xem theo món
  /* CỘT CHỒNG 1 cột / mốc, số ghi trong từng phần (giống màn nhóm):
   *  theo món / ngày tới: Chính · Bánh → số trên cột = suất bếp cần nấu (giữ nguyên, bếp cần số này)
   *  tình trạng ăn: đã ăn · không ăn · chưa nhận (= đăng ký) + không ĐK mà ăn ở trên cùng → số trên cột = đã đăng ký + không ĐK mà ăn */
  const stack = byDish ? ['main', 'banh'] : ['ateOn', 'lateAte', 'skip', 'wait', 'walk'], side = '';
  const filters = Object.keys(DIMS).filter((k) => f[k]);
  const when = day ? dayLabel(fromKey(day.date)) : `${dayShort(rep.days[0].date)} → ${dayShort(rep.days[rep.days.length - 1].date)}`;
  const where = [fac, ...filters.filter((k) => k !== 'date').map((k) => label(k, f[k]))].filter(Boolean).join(' · ') || 'toàn công ty';

  const openList = (tab, q = '') => { setCmd({ tab, q }); setTimeout(() => document.getElementById('ov-list')?.scrollIntoView?.({ behavior: 'smooth' }), 60); };   // chờ bảng phóng to đóng xong mới cuộn
  const openOdd = (x) => setTrail([{ dim: x.dim, v: x.v, kind: x.items[0].kind }]);
  const filterBy = ({ dim, v, kind }) => { setF((o) => ({ ...o, [dim]: v })); setTrail([]); setCmd({ tab: kind }); };
  const namesOf = ({ dim, v, kind }) => { setTrail([]); if (dim !== 'person') setF((o) => ({ ...o, [dim]: v })); openList(kind, dim === 'person' ? v : ''); };

  const cook = past ? 'Đã đăng ký' : 'Bếp cần nấu';                // ngày đã qua thì không còn "cần nấu"
  const { tmr, old } = extra, than = rep.days.length === 7 ? 'tuần trước' : `${rep.days.length} ngày trước`;
  /* biểu đồ tròn: suất bỏ (ngày tới: lượt chưa đăng ký) chia theo mục đang chọn ở bảng; "Ngày" thì chia theo xưởng vì so ngày đã có biểu đồ cột */
  const pieDim = dimNow === 'date' ? orgTop : dimNow, pieKind = future ? 'miss' : 'skip';
  const pie = (pieDim === dimNow ? rows : groupBy(pieDim)).map((r) => ({ k: r.k, name: label(pieDim, r.k) + (pieDim === 'slot' ? ` · ${slotOf[r.k].shiftName}` : ''), n: r[pieKind], of: future ? r.working : r.ate + r.skip }));
  const pieParts = slices(pie);
  /* trung bình để so = CẢ CÔNG TY trong cùng ngày / giờ ăn, kể cả khi đang lọc 1 xưởng / tổ / ca */
  const company = (skip) => { const a = blank(); rep.people.forEach((p) => p.meals.forEach((m) => { if (match({ ...NO_FILTER, date: f.date, slot: f.slot }, p, m, skip)) addMeal(a, p, m); })); return a; };
  const co = company(pieDim);
  const pieAvg = future ? { n: co.miss, of: co.working, heads: ['chưa đăng ký', 'lượt làm', 'tỉ lệ'], per: 'lượt' } : { n: co.skip, of: co.ate + co.skip, heads: ['suất bỏ', 'đăng ký', 'tỉ lệ bỏ'], per: 'suất' };
  /* món nào bị bỏ nhiều hơn (ngày tới chưa có ai ăn → không có) */
  const coAll = company(), allAvg = future ? { n: coAll.miss, of: coAll.working } : { n: coAll.skip, of: coAll.ate + coAll.skip };
  const dishes = ['main', 'banh'].map((k) => { const l = persons.flatMap((p) => p.a.list.filter((m) => m.choice === k)), n = l.filter((m) => m.st === 'skip').length; return { k, name: ST_NAME[k], n, of: n + l.filter((m) => m.st === 'ate').length }; });

  const whoRow = who && persons.find((p) => p.code === who);   // theo bộ lọc đang xem; lọc mất người đó thì popup đóng
  const whenMeals = whenAt && rep.people.flatMap((p) => p.meals.filter((m) => match(whenAt.k ? { ...f, [pieDim]: whenAt.k } : f, p, m)).map((m) => ({ p, m })));

  /* các ô số chung của 1 dòng bảng tổng hợp */
  /* go(k) = bấm 1 ô số → bảng nhân viên bên dưới chỉ hiện những người của ô đó (vd. "Chưa ĐK" của Tổ 06) */
  const Cells = ({ a, s = sum, go, hk }) => {
    const C = (k, cls) => { const on = go && a[k] > 0, lit = on && hit === hk + '#' + k;
      return <td className={cls + (on ? ' tt-go' : '') + (lit ? ' tt-hit' : '')} {...(on && { role: 'button', tabIndex: 0, 'aria-pressed': lit, title: lit ? 'Đang lọc bảng nhân viên theo ô này · bấm lại để bỏ' : 'Bấm để xem những nhân viên này ở bảng bên dưới',
        onClick: (e) => { e.stopPropagation(); go(k); }, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); go(k); } } })}>{nz(a[k])}</td>; };
    return <>
    {C('working', 'gs')}{C('miss', a.miss ? 'w' : 'z')}{s.offReg > 0 && C('offReg', a.offReg ? '' : 'z')}
    {C('main', 'gs gl')}{C('banh', 'gl')}{C('reg', 'b gl')}
    {!future && C('late', 'gl ' + (a.late ? 'dkbt-n' : 'z'))}
    {future ? <td className="l gs"><Meter v={pct(a.reg, s.reg)} title={`${a.reg}/${s.reg} suất`} /></td>
      : <>{C('ateM', 'gs')}{C('ateB', '')}{C('skipM', 'gs ' + (a.skipM ? 'c-skip' : 'z'))}{C('skipB', a.skipB ? 'c-skip' : 'z')}{s.wait > 0 && C('wait', a.wait ? '' : 'z')}
        {C('walk', 'gs ' + (a.walk ? 'c-walk' : 'z'))}<td className="l gs">{a.ate + a.skip ? <Meter v={ateRate(a)} tone="ate" title={`Đã ăn ${a.ate}/${a.ate + a.skip} suất đã qua giờ`} /> : '–'}</td></>}
  </>; };
  /* dòng tiêu đề bảng tổng hợp; s = tổng của bảng (quyết định có cột "làm ngày nghỉ" / "chưa nhận" không) */
  /* dòng tiêu đề bảng tổng hợp; s = tổng của bảng (quyết định có cột "làm ngày nghỉ" / "chưa nhận" không)
   * bấm tiêu đề cột số = sắp xếp: lần 1 lớn → nhỏ, lần 2 nhỏ → lớn, lần 3 về thứ tự mặc định (xếp trong từng cấp của cây) */
  const Sh = ({ k, children, className = '', title, ...rest }) => {
    const on = sortBy?.k === k;
    return <th {...rest} className={className + ' tt-sh' + (on ? ' on' : '')} aria-sort={on ? (sortBy.dir < 0 ? 'descending' : 'ascending') : undefined}>
      <button className="tt-sort" onClick={() => setSortBy(!on ? { k, dir: -1 } : sortBy.dir < 0 ? { k, dir: 1 } : null)}
        title={`${title ? title + ' · ' : ''}Bấm để xếp ${!on ? 'lớn → nhỏ' : sortBy.dir < 0 ? 'nhỏ → lớn' : 'về thứ tự mặc định'}`}>
        <span>{children}</span><i aria-hidden="true">{on ? (sortBy.dir < 0 ? '▼' : '▲') : '↕'}</i></button></th>;
  };
  const Head = ({ first, s, heads }) => (
        <thead>
          <tr><th rowSpan="2" className="l">{first}</th>{heads && <Sh k="ppl" rowSpan="2" className="gs">Nhân viên</Sh>}
            <th colSpan={s.offReg > 0 ? 3 : 2} className="grp gs">{oneDay ? 'Người đi làm' : 'Lượt đi làm'}</th><th colSpan={future ? 3 : 4} className="grp gs gl">{past ? 'Suất đăng ký' : 'Cần nấu (suất đăng ký)'}</th>
            {future ? <Sh k="reg" rowSpan="2" className="l gs">Tỉ trọng</Sh> : <><th colSpan="2" className="grp gs">Đã ăn</th><th colSpan="2" className="grp gs c-skip">Không ăn</th>{s.wait > 0 && <Sh k="wait" rowSpan="2" title="Hôm nay chưa đến nhận suất">Chưa nhận</Sh>}<Sh k="walk" rowSpan="2" className="gs c-walk">Không ĐK mà ăn</Sh><Sh k="rate" rowSpan="2" className="l gs">Tỉ lệ ăn{s.wait > 0 && <small className="ov-sub">không tính suất chưa nhận</small>}</Sh></>}</tr>
          <tr><Sh k="working" className="gs">Theo ca</Sh><Sh k="miss">Chưa ĐK</Sh>{s.offReg > 0 && <Sh k="offReg" title="Ngày nghỉ theo ca nhưng có lịch đi làm nên đăng ký suất ăn">Làm ngày nghỉ</Sh>}<Sh k="main" className="gs gl">Chính</Sh><Sh k="banh" className="gl">Bánh</Sh><Sh k="reg" className="gl">Tổng</Sh>
            {!future && <Sh k="late" className="gl dkbt-h" title={`Đăng ký sau giờ chốt sổ ${CUTOFF}: vẫn được ăn nhưng chỉ Bánh ngọt · đã nằm trong cột Bánh và Tổng`}>ĐK bất thường</Sh>}
            {!future && <><Sh k="ateM" className="gs" title="Đã ăn · Món chính">Chính</Sh><Sh k="ateB" title="Đã ăn · Bánh">Bánh</Sh><Sh k="skipM" className="gs c-skip" title="Không ăn · Món chính">Chính</Sh><Sh k="skipB" className="c-skip" title="Không ăn · Bánh">Bánh</Sh></>}</tr>
        </thead>
  );
  /* ---- bảng tổng hợp dạng cây: tab "Xưởng · Tổ" (Xưởng ▸ Tổ) và tab "Ngày · Ca · Giờ ăn" (Ngày ▸ Ca ▸ Giờ ăn; 1 ngày: Ca ▸ Giờ ăn) ----
   * cộng theo mọi bộ lọc trừ các cấp của cây (để thấy đủ dòng, dòng đang lọc sáng lên)
   * bấm cả dòng = mở / thu · bấm tên = lọc cả trang theo đúng nhánh đó (vd. xưởng + tổ), bấm lại để bỏ */
  const treeTable = (kind) => {
    const levels = kind === 'org' ? ['plant', 'section', 'dept'] : multi ? ['date', 'shift', 'slot'] : ['shift', 'slot'];
    const base = { ...f, ...Object.fromEntries(levels.map((k) => [k, ''])) }, all = blank(), root = { kids: new Map() };
    rep.people.forEach((p) => p.meals.forEach((m) => {
      if (!match(base, p, m)) return;
      addMeal(all, p, m);
      levels.reduce((n, dim) => {
        const k = DIMS[dim][1](p, m);
        if (!n.kids.has(k)) n.kids.set(k, { k, a: blank(), kids: new Map() });
        const c = n.kids.get(k); addMeal(c.a, p, m); return c;
      }, root);
    }));
    const bad = (n) => (future ? n.a.miss : n.a.skip + n.a.walk);
    /* thứ tự từng cấp: ngày (đã qua: gần nhất lên đầu) · giờ ăn theo giờ · ca, xưởng theo tên · tổ: nhiều vấn đề nhất lên đầu */
    const val = (n) => (sortBy.k === 'ppl' ? n.a.codes.size : sortBy.k === 'rate' ? (n.a.ate + n.a.skip ? ateRate(n.a) : -1) : n.a[sortBy.k]);
    const order = (dim, list) => (sortBy ? [...byDefault(dim, list)].sort((x, y) => (val(x) - val(y)) * sortBy.dir) : byDefault(dim, list));
    const byDefault = (dim, list) => {
      if (dim === 'date') { const o = rep.days.map((x) => x.date).filter((k) => list.some((n) => n.k === k)); if (!future) o.reverse(); return o.map((k) => list.find((n) => n.k === k)); }
      if (dim === 'slot') return rep.slots.map((x) => list.find((n) => n.k === x.key)).filter(Boolean);
      if (dim === 'dept') return [...list].sort((x, y) => bad(y) - bad(x) || byName(x.k, y.k));
      return [...list].sort((x, y) => byName(label(dim, x.k), label(dim, y.k)));
    };
    const sub = (dim, n) => (dim === 'date' ? dayOf[n.k].dish : dim === 'slot' ? `OT ${String(slotOf[n.k].ot).replace('.', ',')}h`
      : dim === 'shift' ? [...n.kids.keys()].map((k) => slotOf[k]?.time).filter(Boolean).sort().join(' · ')
      : dim === 'plant' ? `${n.kids.size} section` : dim === 'section' ? `${n.kids.size} tổ` : '');
    const tops = order(levels[0], [...root.kids.values()]), longTop = levels[0] === 'date' && tops.length > TOP_ROWS;
    const shown = longTop && !allDays ? tops.slice(0, TOP_ROWS) : tops;
    const flip = (k) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
    const isOn = (path) => Object.keys(path).length > 0 && levels.every((k) => (path[k] ?? '') === f[k]);
    const clear = Object.fromEntries(levels.map((k) => [k, '']));
    const pick = (path, e) => { e.stopPropagation(); setHit(null); setF((x) => ({ ...x, ...clear, ...(isOn(path) ? {} : path) })); };
    /* bấm ô số: tab "Xưởng · Tổ" → lọc riêng bảng nhân viên theo xưởng / tổ (số cả trang giữ nguyên)
     * tab "Ngày · Ca · Giờ ăn" → lọc cả trang theo nhánh đó (bảng nhân viên không có cột ngày / giờ ăn)
     * cột có tab riêng (chưa ĐK, không ăn…) → mở tab đó · cột còn lại (chính, bánh, đã ăn…) → tab Tất cả, xếp theo cột đó */
    const cell = (path) => (k) => {
      const id = keyOf(path) + '#' + k;
      if (hit === id) {   // bấm lại ô đang chọn = bỏ chọn, bảng nhân viên về như cũ
        setHit(null); setCmd({ tab: 'all' }); if (kind !== 'org') setF((x) => ({ ...x, ...clear })); return;
      }
      setHit(id);
      const kk = { ateM: 'ate', ateB: 'ate', skipM: 'skip', skipB: 'skip' }[k] || k;   // ô tách Chính / Bánh → cùng tab / cột với tổng
      const tab = CELL_TAB.includes(kk) ? kk : 'all', sort = CELL_SORT.includes(kk) ? kk : null;
      if (kind === 'org') { if (levels.some((d) => f[d])) setF((x) => ({ ...x, ...clear })); setCmd({ tab, sort, flt: { plant: path.plant || '', section: path.section || '', dept: path.dept || '' } }); }
      else { setF((x) => ({ ...x, ...clear, ...path })); setCmd({ tab, sort }); }
      setTimeout(() => document.getElementById('ov-list')?.scrollIntoView?.({ behavior: 'smooth' }), 60);
    };
    const keyOf = (path) => kind + '|' + levels.filter((k) => k in path).map((k) => path[k]).join('|');
    const out = [], allKeys = [];
    const walk = (list, lv, parent) => order(levels[lv], list).forEach((n) => {
      const dim = levels[lv], path = { ...parent, [dim]: n.k }, k = keyOf(path), leaf = lv === levels.length - 1, on = isOn(path), opened = open.has(k);
      if (!leaf) allKeys.push(k);
      const what = DIMS[dim][0].toLowerCase(), next = !leaf && DIMS[levels[lv + 1]][0].toLowerCase();
      out.push(<tr key={k} className={`tt-r tt-${lv}` + (on ? ' on' : '')} onClick={(e) => (leaf ? pick(path, e) : flip(k))} aria-expanded={leaf ? undefined : opened}
        title={leaf ? `Bấm để lọc cả trang theo ${what} này` : `Bấm để ${opened ? 'thu' : `xem từng ${next}`}`}>
        <td className="l"><span className="tt-tg" aria-hidden="true" data-on={opened || undefined}>{leaf ? '' : '›'}</span>
          <button className="ov-pick" aria-pressed={on} onClick={(e) => pick(path, e)} title={`Lọc cả trang theo ${what} này`}><b>{label(dim, n.k)}</b></button><small>{sub(dim, n)}</small></td>
        {kind === 'org' && <td className="gs">{nz(n.a.codes.size)}</td>}
        <Cells a={n.a} s={all} go={cell(path)} hk={k} /></tr>);
      if (!leaf && opened) walk([...n.kids.values()], lv + 1, path);
    });
    walk(shown, 0, {});
    const allOpen = allKeys.length > 0 && allKeys.every((k) => open.has(k));
    /* số cột số trong Cells: theo ca, chưa ĐK, (làm ngày nghỉ), chính, bánh, tổng, (ĐK bất thường) · đã qua: đã ăn, không ăn, (chưa nhận), không ĐK mà ăn */
    const nNum = 2 + (all.offReg > 0 ? 1 : 0) + 3 + (future ? 0 : 1) + (future ? 0 : 5 + (all.wait > 0 ? 1 : 0));
    const title = levels.map((k) => DIMS[k][0]).join(' › ');
    /* xuất Excel: mọi cấp của cây (kể cả nhánh đang thu), đúng thứ tự đang xem, dòng Tổng ở cuối */
    const exportCsv = () => {
      const nums = [['working', 'Lượt đi làm theo ca'], ['miss', 'Chưa ĐK'], ...(all.offReg > 0 ? [['offReg', 'Làm ngày nghỉ']] : []), ['main', 'ĐK Chính'], ['banh', 'ĐK Bánh'], ['reg', 'ĐK Tổng'],
        ...(!future ? [['late', 'ĐK bất thường'], ['ateM', 'Đã ăn Chính'], ['ateB', 'Đã ăn Bánh'], ['skipM', 'Không ăn Chính'], ['skipB', 'Không ăn Bánh'], ...(all.wait > 0 ? [['wait', 'Chưa nhận']] : []), ['walk', 'Không ĐK mà ăn']] : [])];
      const line = (names, a) => [...names, ...(kind === 'org' ? [a.codes.size] : []), ...nums.map(([k]) => a[k]), ...(!future ? [a.ate + a.skip ? ateRate(a) : ''] : [])];
      const rows = [];
      const each = (list, lv, names) => order(levels[lv], list).forEach((n) => {
        const nm = [...names, label(levels[lv], n.k)];
        rows.push(line([...nm, ...levels.slice(lv + 1).map(() => '')], n.a));
        if (lv < levels.length - 1) each([...n.kids.values()], lv + 1, nm);
      });
      each(tops, 0, []);
      downloadCsv(`Tổng hợp ${title} ${when}`, [
        [`Tổng hợp theo ${title} · ${where} · ${when}`], [],
        [...levels.map((k) => DIMS[k][0]), ...(kind === 'org' ? ['Nhân viên'] : []), ...nums.map(([, n]) => n), ...(!future ? ['Tỉ lệ ăn %'] : [])],
        ...rows, line(['Tổng', ...levels.slice(1).map(() => '')], all),
      ]);
    };
    return { csv: out.length ? exportCsv : null, view: <>
      <div className="rtw"><table className="rtbl grid ov-tbl tt-tbl">
        {/* độ rộng cột cố định: cột tên · (nhân viên) · các cột số bằng nhau · cột tỉ lệ ăn (khớp thứ tự ô trong Cells) */}
        <colgroup><col className="tt-c-name" />{kind === 'org' && <col className="tt-c-ppl" />}
          {Array.from({ length: nNum }, (_, i) => <col key={i} />)}<col className="tt-c-bar" /></colgroup>
        <Head first={<span className="tt-h">{title}
          {allKeys.length > 0 && <button className="tt-all" onClick={() => setOpen(allOpen ? new Set([...open].filter((k) => !allKeys.includes(k))) : new Set([...open, ...allKeys]))}>{allOpen ? 'Thu hết' : 'Mở hết'}</button>}</span>} s={all} heads={kind === 'org'} />
        <tbody>
          {out}
          {!out.length && <tr><td colSpan="14" className="l"><div className="empty">Không có nhân viên nào khớp bộ lọc.</div></td></tr>}
        </tbody>
        {out.length > 1 && <tfoot><tr><td className="l">Tổng<small>{kind === 'org' ? `${tops.length} xưởng` : multi ? `cả ${tops.length} ngày` : `${tops.length} ca`}</small></td>
          {kind === 'org' && <td className="gs">{nz(all.codes.size)}</td>}<Cells a={all} s={all} go={cell({})} hk={keyOf({})} /></tr></tfoot>}
      </table></div>
      {longTop && <div className="ov-more ck-more">{allDays ? `Đang xem cả ${tops.length} ngày` : `Đang xem ${TOP_ROWS} ngày ${future ? 'đầu' : 'gần nhất'} trong ${tops.length}`}
        <button className="btn sm" onClick={() => setAllDays(!allDays)}>{allDays ? 'Thu gọn' : `Xem cả ${tops.length} ngày`}</button></div>}
    </> };
  };

  const tree = treeTable(by);   // { view: bảng, csv: hàm xuất Excel | null }
  return <>
    {slot && createPortal(header, slot)}
    <div className="rpt">
      {/* chỉ hiện khi in */}
      <div className="rprint">
        <h1>Thống kê suất ăn {fac ? `xưởng ${fac}` : 'toàn công ty'}</h1>
        <p>{per[1]} · {when} · {where} · cập nhật {rep.generatedAt} · người xem {user.name}</p>
      </div>

      <div className="ov-one">
      {/* 1. thời gian + bộ lọc: 1 hàng */}
      <div className="rcard ov-bar">
        <div className="seg tm-seg" role="group" aria-label="Thời gian">
          {PERIOD_GROUPS.map(([g, ks], i) => <span key={i} className="tm-sg">{g && <small>{g}</small>}
            {ks.map((k) => { const x = PERIODS.find((y) => y[0] === k); return <button key={k} aria-pressed={period === k} title={x[1]} onClick={() => pickPeriod(k)}>{x[4]}</button>; })}</span>)}
        </div>
        {draft && <div className={'tm-range' + (period === 'custom' ? ' on' : '')} role="group" aria-label="Từ ngày đến ngày" title={`Chọn trong ${-MIN_DAY} ngày qua đến ${MAX_DAY} ngày tới. Ngày đã qua và ngày tới xem riêng`}>
          <input type="date" aria-label="Từ ngày" value={draft.from} min={keyAt(MIN_DAY)} max={keyAt(MAX_DAY)} onChange={(e) => editDay('from', e.target.value)} />
          <span aria-hidden="true">→</span>
          <input type="date" aria-label="Đến ngày" value={draft.to} min={keyAt(MIN_DAY)} max={keyAt(MAX_DAY)} onChange={(e) => editDay('to', e.target.value)} />
        </div>}
        {/* chọn xưởng (Factory (New)): cả trang chỉ tính xưởng đó · tổ / ca / giờ ăn: bấm tên dòng ở bảng tổng hợp hoặc cột biểu đồ → hiện ở đây, bấm để bỏ */}
        <label className={'ov-fac' + (fac ? ' on' : '')} title="Chọn xưởng để xem riêng · máy này sẽ nhớ lựa chọn">
          <Icon d={I.home} size={15} />
          <select aria-label="Xưởng" value={fac} onChange={(e) => pickFac(e.target.value)}>
            <option value="">Toàn công ty</option>
            {facs.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        {filters.length > 0 && <button className="btn sm ov-fchip" onClick={() => { setHit(null); setF(NO_FILTER); }} title="Bấm để bỏ lọc, xem lại toàn công ty">
          Đang lọc: <b>{filters.map((k) => label(k, f[k])).join(' · ')}</b><Icon d={I.x} size={14} w={3} /></button>}
        <button className="btn sm ckc-btn" onClick={() => setChartOn(true)} title={`Biểu đồ theo ${charts.map(([k]) => DIMS[k][0].toLowerCase()).join(' và theo ')} · bấm cột để lọc`}><Icon d={I.chart} size={16} />Biểu đồ</button>
        <p className="ov-note r"><b>{when}</b>{day && <> · {day.dish}</>} · cập nhật {rep.generatedAt.split(' · ')[0]}
          {!future && <em title="Bản demo: các ngày đã qua và số không đăng ký mà ăn là dữ liệu mẫu">dữ liệu mẫu</em>}{future && ' · còn thay đổi'}</p>
      </div>

      {/* 2. cần chú ý + số chính */}
      <Attention odd={odd} day={dayShort} period={f.date ? dayShort(f.date) : per[1]} early={!past && !future && tot.ate + tot.skip + tot.walk === 0} onOpen={openOdd} />
      {/* mọi ô cùng 1 khuôn (Kpi): tên → số → 1 dòng chi tiết → chân; số đã ăn / không ăn / nấu dư cùng 1 mạch: đăng ký = ăn + không ăn, dư từ phần không ăn */}
      <div className={'rkpis ck-row n' + (future ? (tmr ? 4 : 3) : (tmr ? 5 : 4))}>
        <Kpi cls="ck-reg" t={`${cook}${oneDay ? '' : ` · ${rep.days.length} ngày`}`} n={<MainBanh main={tot.main} banh={tot.banh} late={future ? null : tot.late} />}
          title={`${past ? 'Số suất nhân viên đã đăng ký' : 'Số suất bếp cần nấu = số suất đã đăng ký'}${!future ? ` · Đăng ký bất thường = đăng ký sau giờ chốt sổ ${CUTOFF}, vẫn được ăn nhưng chỉ Bánh ngọt, đã nằm trong số Bánh` : ''}`}
          foot={future ? 'Số đăng ký còn thay đổi' : <span className="ck-note">ĐK bất thường đã tính trong số Bánh</span>} />
        {future ? <>
          <Kpi t={oneDay ? 'Người đi làm' : 'Suất trung bình / ngày'} n={oneDay ? tot.working : Math.round(tot.reg / rep.days.length)} unit={oneDay ? 'người' : 'suất'}
            c={oneDay ? `trong ${tot.codes.size} nhân viên` : `cộng ${rep.days.length} ngày`} />
          <Kpi as="button" cls={tot.miss ? 'warn' : ''} onClick={() => openList('miss')} title="Bấm để xem tên" t="Đi làm · chưa đăng ký" n={tot.miss} unit={oneDay ? 'người' : 'lượt'}
            c={`trong ${tot.working} ${oneDay ? 'người' : 'lượt'} đi làm`} foot={tot.miss > 0 && <span className="ck-go">Xem tên ›</span>} />
        </> : <>
          <Kpi cls="s-ate" t="Đã ăn" n={<MainBanh main={ateBy.main} banh={ateBy.banh} />} title="Suất đã đăng ký và đã đến nhận, chia theo món"
            c={tot.ate ? '' : tot.wait ? 'Chưa có ai nhận suất' : 'Không có suất nào'}
            foot={tot.wait > 0 && <span>{tot.wait} suất hôm nay chưa nhận</span>} />
          <Kpi as="button" cls="s-skip" onClick={() => openList('skip')} title="Đăng ký rồi không ăn: bếp đã nấu nhưng bỏ phí · bấm để xem tên" t={ST_NAME.skip} n={<MainBanh main={skipBy.main} banh={skipBy.banh} />}
            c={tot.skip ? '' : 'Không có suất nào bị bỏ'}
            foot={<>{old && <Delta n={tot.skip - old.skip} up="bad" than={than} />}{tot.skip > 0 && <span className="ck-go">Xem tên ›</span>}</>} />
          {/* (đã bỏ ô "Nấu dư") · không ĐK mà ăn (chỉ được phát Bánh ngọt, bếp không nấu phần này → dễ thiếu bánh): số đỏ khi có
           * đông hơn số bánh đăng ký mà không ăn → báo "Thiếu N bánh" ở chân ô */}
          <Kpi as="button" cls={'s-walk' + (tot.walk ? ' tm-danger' : '')} onClick={() => openList('walk')} t={ST_NAME.walk} n={<MainBanh main={null} banh={tot.walk} />}
            title="Ăn mà không đăng ký: chỉ được phát Bánh ngọt, bếp không chuẩn bị phần này nên dễ thiếu bánh · bấm để xem tên"
            c=""
            foot={<>{left.short > 0 && <span className="dl bad" title="Người không đăng ký mà ăn nhiều hơn số bánh đăng ký mà không ăn">Thiếu {left.short} bánh</span>}
              {old && <Delta n={tot.walk - old.walk} up="bad" than={than} />}{tot.walk > 0 && <span className="ck-go">Xem tên ›</span>}</>} />
        </>}
        {tmr && <Kpi as="button" cls="tmr" onClick={() => { pickPeriod('tmr'); goList.current = tmr.miss > 0 ? 'miss' : 'all'; }} title="Bấm để xem cả trang của ngày mai và danh sách người chưa đăng ký" t="Ngày mai cần nấu" n={<MainBanh main={tmr.main} banh={tmr.banh} />}
          foot={<>{tmr.miss > 0 && <span>{tmr.miss} người đi làm chưa ĐK</span>}<span className="ck-go">{tmr.miss > 0 ? 'Xem tên ›' : 'Xem ›'}</span></>} />}
      </div>
      {/* chênh lệch theo 4 nhóm của quy trình (bước 16) + dự phòng 5% (bước 10–11) */}
      {!future && <FlowGaps g={flowGaps(persons.flatMap((p) => p.a.list))} spare scope={where} onSkip={() => openList('skip')} />}

      {/* biểu đồ: tạm để trong nút "Xem biểu đồ" (thanh lọc) cho màn chính gọn, bấm cột vẫn lọc như cũ */}
      {chartOn && <ChartBox title="Biểu đồ suất ăn" sub={<><b>{when}</b> · {where}</>} onClose={closeChart}
        tools={filters.length > 0 && <button className="btn sm" onClick={() => setF(NO_FILTER)}><Icon d={I.x} size={14} w={3} />Bỏ lọc</button>}>
      <div className={'ov-charts' + (multi ? '' : ' one')}>
        {charts.map(([k, data], i) => <div key={k} className="rcard">
          <div className="ov-head">
            <h3>Theo {DIMS[k][0].toLowerCase()}<small>{i > 0 ? 'bấm cột để lọc' : `số trên cột = ${!byDish ? 'đã đăng ký + không ĐK mà ăn' : past ? 'số suất đã đăng ký' : 'số suất bếp cần nấu'}`}</small></h3>
            {i === 0 && !future && <div className="seg" role="group" aria-label="Biểu đồ xem theo">
              <button aria-pressed={!dish} onClick={() => setDish(false)}>Tình trạng ăn</button><button aria-pressed={dish} onClick={() => setDish(true)}>Món chính / Bánh</button></div>}
            {i === 0 && <div className="ov-leg r">{stack.filter((x) => x !== 'wait' || tot.wait > 0).map((x) => <span key={x}><i className={'k ' + x} />{ST_NAME[x]}</span>)}
              {future && <span title="Nền cam = tỉ lệ chưa đăng ký cao hơn hẳn mức chung của biểu đồ, không phải do ngẫu nhiên. Rê chuột vào cột để xem lý do"><i className="k flag" />Nhiều người chưa ĐK</span>}</div>}
          </div>
          {data.length ? <Bars nums="all" flag={future ? ['miss'] : null} total={cook} rows={data} stack={stack} side={side} sel={f[k]} onPick={(v) => toggle(k, v)} name={`Số suất theo ${DIMS[k][0].toLowerCase()}`} /> : <div className="empty">Không có số liệu</div>}
        </div>)}
      </div>
      </ChartBox>}

      {/* 3. bảng tổng hợp + điểm bất thường, cạnh nhau */}
      <div className="ov-two solo">
      <div className="rcard ov-sum">
        <div className="ov-head">
          <h3>Tổng hợp theo</h3>
          <div className="seg" role="group" aria-label="Gom số liệu theo">
            {BY_TABS.map(([k, n]) => <button key={k} aria-pressed={by === k} onClick={() => { setBy(k); setHit(null); }}>{k === 'time' && !multi ? 'Ca · Giờ ăn' : n}</button>)}
          </div>
          <small className="ov-when">{oneDay ? when : <>Cộng {rep.days.length} ngày · {when}</>}</small>
          {tree.csv && <button className="btn sm pl-xls r" onClick={tree.csv} title="Tải bảng tổng hợp (mọi cấp, kể cả dòng đang thu) ra file Excel"><Icon d={I.dl} size={15} w={2.6} />Xuất Excel</button>}
          <details className="ov-help r"><summary>Cách tính</summary>
            <div><p>Làm theo ca − chưa ĐK{sum.offReg > 0 && ' + làm ngày nghỉ'} = <b>số suất đăng ký{!past && ' = bếp cần nấu'}</b>{!future && <> = đã ăn + không ăn{sum.wait > 0 && ' + hôm nay chưa nhận'}</>}.</p>
              {sum.offReg > 0 && <p><b>Làm ngày nghỉ</b>: hôm đó là ngày nghỉ theo ca của nhân viên nhưng họ có lịch đi làm nên đăng ký suất ăn.</p>}
              {!future && <p><b>ĐK bất thường</b>: đăng ký sau giờ chốt sổ {CUTOFF}, chỉ được Bánh ngọt. Đã nằm trong cột Bánh và Tổng, không cộng thêm.</p>}
              {!future && <p><b>Không ĐK mà ăn</b> là suất phát thêm (chỉ Bánh ngọt), không nằm trong tổng đăng ký.</p>}
              {sum.wait > 0 && <p><b>Hôm nay chưa nhận</b> chưa tính là không ăn: quá giờ ăn {rep.noShowAfter} phút vẫn chưa nhận thì mới chuyển sang "không ăn".</p>}
              <p>Bấm 1 dòng để mở / thu ({by === 'org' ? 'xưởng ▸ section ▸ tổ' : 'ngày ▸ ca ▸ giờ ăn'}). Bấm <b>tên</b> để lọc cả trang theo đúng dòng đó, bấm lại để bỏ.{by === 'org' && ' Tổ có nhiều suất bỏ / không ĐK mà ăn xếp trên.'}</p></div></details>
        </div>
        {tree.view}
        <div className={'ov-pies' + (future ? ' solo' : '')} style={{ '--h': `${Math.max(future ? 0 : 168, 66 + (pieParts.length + 1) * 21)}px` }}>
          <Donut title={`${future ? 'Đi làm mà chưa đăng ký' : 'Suất đăng ký mà không ăn'}, chia theo ${DIMS[pieDim][0].toLowerCase()}`} unit={future ? 'chưa đăng ký' : 'suất bỏ'} parts={pieParts}
            avg={pieAvg} sel={f[pieDim]} onPick={(k, name) => setWhenAt({ k, name })} onAll={() => setWhenAt({ k: '', name: filters.length ? where : 'Toàn công ty' })} none={future ? 'Mọi người đi làm đều đã đăng ký' : 'Chưa có suất nào bị bỏ'} />
          {!future && <DishSkip rows={dishes} avg={allAvg} onOpen={setDishTab} />}
        </div>
      </div>

      </div>
      </div>{/* hết phần 1 màn hình */}

      {/* 4. danh sách: cuộn xuống */}
      <PeopleList persons={persons} tot={tot} future={future} oneDay={oneDay} slotOf={slotOf} day={dayShort} where={where} when={when} cmd={cmd} onManual={() => setHit(null)} onPick={(p) => setWho(p.code)} />
      {dishTab && !future && <DishStats tab={dishTab} days={rep.days} meals={persons.flatMap((p) => p.a.list)} avg={allAvg} day={dayShort} scope={`${when} · ${where}`}
        onTab={setDishTab} onMore={rep.period !== 'p30' && !f.date ? () => pickPeriod('p30') : null} onClose={closeDish} />}
      {whenAt && <SkipWhen name={whenAt.name} kind={pieKind} slots={rep.slots} day={dayShort} scope={when} onClose={closeWhen} meals={whenMeals}
        onFilter={whenAt.k && f[pieDim] !== whenAt.k ? () => { setF((o) => ({ ...o, [pieDim]: whenAt.k })); setWhenAt(null); } : null} />}
      {whoRow && <PersonDetail p={whoRow} when={f.date ? dayShort(f.date) : when} future={future} judge={(k, a) => facts(k, a, coAll)} refShort="TB công ty" over={ODD.times}
        hist={hist} keep={keep} next={next13 ? next13.people.find((x) => x.code === who)?.meals || null : null} slotOf={slotOf} day={dayShort} onClose={closeWho} />}
      {at && <OddDetail at={at} people={rep.people} hist={hist} keep={keep} future={future} day={dayShort} when={when}
        onGo={(x, same) => setTrail((t) => [...(same ? t.slice(0, -1) : t), x])} onBack={trail.length > 1 ? () => setTrail((t) => t.slice(0, -1)) : null}
        onClose={closeDetail} onNames={namesOf} onFilter={filterBy} />}
    </div>
  </>;
}
