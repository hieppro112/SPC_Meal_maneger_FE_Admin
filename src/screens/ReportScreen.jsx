import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import ScopeSwitch from '../components/ScopeSwitch';
import OddTable from '../components/OddTable';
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
import { ST_NAME, ODD, byName, pct, pct1, pctText, blank, addMeal, sumOf, ateRate, leftover, findOdd, facts } from '../utils/mealStats';
import { WD, ddmm, dayLabel, fromKey } from '../utils/date';
import { CUTOFF } from '../data/mockData';
import Loading from '../components/Loading';

/**
 * THỐNG KÊ TOÀN CÔNG TY (quản lý bếp / admin / IT quản lý · chỉ xem).
 * Nhìn vào là biết: bao nhiêu suất đăng ký, bao nhiêu người ăn, ai đăng ký mà không ăn, ai không đăng ký mà ăn.
 *  1. Chọn thời gian + lọc xưởng, bộ phận, ca, giờ ăn → mọi số bên dưới đổi theo
 *  2. CẦN CHÚ Ý (Attention): tối đa 3 nơi / người, nặng nhất đứng đầu, bấm → trang chi tiết (OddDetail)
 *     Số chính: bếp cần nấu, đã ăn, không ăn, ăn thêm, nấu dư / thiếu (bấm "không ăn" / "không đăng ký" → danh sách tên)
 *  3. Biểu đồ theo NGÀY và theo GIỜ ĂN (tạm để trong nút "Xem biểu đồ" → hộp ChartBox), bấm 1 cột = lọc (bấm 1 ngày → biểu đồ giờ là của ngày đó)
 *  4. Bảng tổng hợp theo xưởng | bộ phận | ca | giờ ăn | ngày + 2 biểu đồ tròn (suất bỏ là của ai, chính / bánh) · bảng ĐIỂM BẤT THƯỜNG (OddTable) · danh sách nhân viên (PeopleList, chia trang; bấm 1 dòng → PersonDetail)
 * Bố cục: 1–3 và bảng tổng hợp nằm gọn trong MỘT màn hình (.ov-one, biểu đồ tự cao thấp theo màn hình, bảng KHÔNG cuộn trong khung: quá TOP_ROWS dòng thì hiện trước chừng đó + nút "Xem tất cả");
 * danh sách nhân viên ở dưới, cuộn xuống mới thấy.
 * Theo dõi từng người trong nhóm của mình: màn TeamStatsScreen ("Nhóm của tôi").
 */

/** Khoảng thời gian: [khóa, nhãn, từ, đến] — số ngày so với hôm nay. "Qua" = các ngày ĐÃ XONG, không gồm hôm nay (hôm nay còn suất chưa nhận → xem riêng) */
const PERIODS = [
  ['p30', '30 ngày qua', -30, -1], ['p7', '7 ngày qua', -7, -1], ['today', 'Hôm nay', 0, 0],
  ['tmr', 'Ngày mai', 1, 1], ['n7', '7 ngày tới', 1, 7], ['n13', '13 ngày tới', 1, 13],
];
/** Kỳ ngay trước đó, cùng độ dài, để so sánh tăng / giảm */
const PREV = { p30: [-60, -31], p7: [-14, -8] };
/** Cách gom / bộ lọc: khóa → [nhãn, lấy giá trị từ (người, suất)] */
const DIMS = {
  plant: ['Xưởng', (p) => p.plant],
  dept: ['Tổ / bộ phận', (p) => p.dept],
  shift: ['Ca', (p) => p.shift],
  slot: ['Giờ ăn', (p, m) => m.slot],
  date: ['Ngày', (p, m) => m.date],
};
const DIM_KEYS = Object.keys(DIMS);
const TOP_ROWS = 7;   // bảng tổng hợp theo tổ / ngày: số dòng hiện trước
const NO_FILTER = { plant: '', dept: '', shift: '', slot: '', date: '' };
/** Suất có khớp bộ lọc f không (skip = bỏ qua 1 bộ lọc) */
const match = (f, p, m, skip) => DIM_KEYS.every((k) => k === skip || !f[k] || DIMS[k][1](p, m) === f[k]);

/** ▲▼ so với kỳ trước; up = 'bad' | 'good': tăng là xấu hay tốt */
const Delta = ({ n, unit = '', up, than }) => (n === 0 ? <span className="dl">Bằng {than}</span>
  : <span className={'dl ' + ((n > 0) === (up === 'good') ? 'good' : 'bad')}>{n > 0 ? '▲' : '▼'} {Math.abs(n)}{unit} so với {than}</span>);
/** Tỉ lệ thì ghi thẳng số kỳ trước cho dễ hiểu: "▲ tuần trước 93%" */
const DeltaRate = ({ now, old, than }) => <span className={'dl' + (now === old ? '' : now > old ? ' good' : ' bad')}>{now === old ? 'Bằng' : now > old ? '▲' : '▼'} {than}{now !== old && ` ${old}%`}</span>;

const Meter = ({ v, title, tone = '' }) => <span className="rpm" title={title}><span className={'rmeter ' + tone}><i style={{ width: v + '%' }} /></span><em>{v}%</em></span>;
/** 1 ô số chính, mọi ô cùng khuôn: tên → số (+ đơn vị) → 1 dòng chi tiết → chân (so kỳ trước · xem tên) */
const Kpi = ({ as: Tag = 'div', cls = '', t, n, unit, c, foot, ...rest }) => <Tag className={'rkpi ck ' + cls} {...rest}>
  <small className="ck-t">{t}</small><b className="ck-n">{n}{unit && <i>{unit}</i>}</b><span className="ck-c">{c}</span><span className="ck-f">{foot}</span>
</Tag>;

export default function ReportScreen({ user, slot, onBack, onScope, toast }) {
  const [period, setPeriod] = useState('p7');
  const [rep, setRep] = useState(null);              // kèm rep.period: số liệu đang hiện thuộc khoảng nào
  const [f, setF] = useState(NO_FILTER);
  const [by, setBy] = useState('plant');
  const [dishTab, setDishTab] = useState('');       // đang mở thống kê từng món: 'main' | 'banh'
  const [whenAt, setWhenAt] = useState(null);       // đang xem ngày / giờ / ca bỏ suất của nơi nào: { k, name } (k = '' = cả phạm vi đang lọc)
  const closeWhen = useCallback(() => setWhenAt(null), []);
  const closeDish = useCallback(() => setDishTab(''), []);
  const [allOn, setAllOn] = useState(false);         // bảng tổng hợp dài: đang mở hộp xem tất cả dòng
  const [allQ, setAllQ] = useState('');              // hộp xem tất cả: ô tìm tên
  const [allByName, setAllByName] = useState(false); // hộp xem tất cả: xếp theo tên (mặc định: nhiều vấn đề nhất trước)
  const closeAll = useCallback(() => { setAllOn(false); setAllQ(''); }, []);
  const [dish, setDish] = useState(false);           // biểu đồ: false = tình trạng ăn, true = số món chính / bánh
  const [trail, setTrail] = useState([]);            // trang chi tiết đang mở: [{ dim, v, kind }, …], cuối = đang xem, trước đó = để quay lại
  const [hist, setHist] = useState(null);            // 28 ngày đã qua, tải khi mở trang chi tiết lần đầu
  const [who, setWho] = useState('');                // MSNV đang mở popup chi tiết nhân viên ('' = đóng)
  const [next13, setNext13] = useState(null);        // 13 ngày tới, tải khi mở popup chi tiết nhân viên lần đầu
  const [cmd, setCmd] = useState(null);              // lệnh cho danh sách nhân viên: { tab, q }
  const [busy, setBusy] = useState(false);
  const [chartOn, setChartOn] = useState(false);     // đang mở hộp biểu đồ
  const closeChart = useCallback(() => setChartOn(false), []);

  const last = useRef(0);                            // chỉ nhận kết quả của lần tải mới nhất
  const load = useCallback(() => {
    const [, , from, to] = PERIODS.find((x) => x[0] === period), n = ++last.current;
    setBusy(true);
    const prev = PREV[period];
    return Promise.all([api.getReport(user.code, from, to), prev ? api.getReport(user.code, ...prev) : null, period === 'tmr' ? null : api.getReport(user.code, 1, 1)])
      .then(([r, before, tmr]) => { if (n === last.current) { setRep({ ...r, period, before: before?.people, tmr: tmr?.people }); setHist(null); } })
      .catch((e) => toast(e.message, 'bad')).finally(() => { if (n === last.current) setBusy(false); });
  }, [user.code, period, toast]);
  useEffect(() => { load(); }, [load]);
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
    // ateBy: suất đã ăn (có đăng ký) chia theo món · left: nấu dư / thiếu so với số đăng ký
    const ateBy = meals.reduce((a, m) => { if (m.st === 'ate' && m.choice) a[m.choice]++; return a; }, { main: 0, banh: 0 });
    return { persons, tot, odd, ateBy, left: leftover(meals) };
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

  const pickPeriod = (k) => { setPeriod(k); setF((x) => ({ ...x, date: '' })); if (k === 'today' || k === 'tmr') setBy((b) => (b === 'date' ? 'plant' : b)); };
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
  const per = PERIODS.find((x) => x[0] === rep.period);
  const future = !rep.days[0].isPast && !rep.days[0].isToday, past = rep.days[rep.days.length - 1].isPast, multi = rep.days.length > 1;
  const oneDay = !multi || !!f.date;
  const day = oneDay ? rep.days.find((d) => d.date === f.date) || rep.days[0] : null;
  const slotOf = Object.fromEntries(rep.slots.map((s) => [s.key, s]));
  const dayOf = Object.fromEntries(rep.days.map((d) => [d.date, d]));
  const shiftName = Object.fromEntries(rep.people.map((p) => [p.shift, p.shiftName]));
  const dayShort = (k) => { const d = fromKey(k); return `${WD[d.getDay()]} ${ddmm(d)}`; };
  const label = (dim, v) => (dim === 'shift' ? shiftName[v] : dim === 'slot' ? slotOf[v].time : dim === 'date' ? dayShort(v) : v);

  /* ---- lọc + cộng: skip = bỏ qua bộ lọc của chính cách gom đó (để bảng vẫn hiện đủ dòng, dòng đang lọc sáng lên) ---- */
  const { persons, tot, odd, ateBy, left } = calc;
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
  const opts = (dim) => [...new Set(rep.people.map(DIMS[dim][1]))].sort(byName);

  const dimNow = by === 'date' && !multi ? 'plant' : by;
  const rows = groupBy(dimNow);
  const sum = sumOf(rows);
  const heads = dimNow !== 'slot' && dimNow !== 'date';            // gom theo giờ ăn / ngày: số người không cộng được nên không hiện
  const nHead = heads ? new Set(rows.flatMap((r) => [...r.codes])).size : 0;
  /* biểu đồ: nhiều ngày → theo ngày + theo giờ · 1 ngày → theo giờ + theo xưởng */
  const series = (dim) => groupBy(dim).map((r) => {
    const d = dim === 'date' && fromKey(r.k), s = dim === 'slot' && slotOf[r.k];
    return { ...r, l1: d ? WD[d.getDay()] : s ? s.time : r.k, l2: d ? ddmm(d) : s ? s.shiftName.replace('Ca ', '') : `${r.codes.size} người`,
      title: d ? `${dayLabel(d)} · ${dayOf[r.k].dish}` : s ? `${s.time} · ${s.shiftName} · OT ${s.ot}h` : r.k };
  });
  const charts = (multi ? ['date', 'slot'] : ['slot', 'plant']).map((k) => [k, series(k)]);
  const byDish = future || dish;                                    // ngày tới chưa có ai ăn → luôn xem theo món
  /* CỘT CHỒNG 1 cột / mốc, số ghi trong từng phần (giống màn nhóm):
   *  theo món / ngày tới: Chính · Bánh → số trên cột = suất bếp cần nấu (giữ nguyên, bếp cần số này)
   *  tình trạng ăn: đã ăn · không ăn · chưa nhận (= đăng ký) + không ĐK mà ăn ở trên cùng → số trên cột = đã đăng ký + không ĐK mà ăn */
  const stack = byDish ? ['main', 'banh'] : ['ateOn', 'lateAte', 'skip', 'wait', 'walk'], side = '';
  const filters = Object.keys(DIMS).filter((k) => f[k]);
  const when = day ? dayLabel(fromKey(day.date)) : `${dayShort(rep.days[0].date)} → ${dayShort(rep.days[rep.days.length - 1].date)}`;
  const where = filters.filter((k) => k !== 'date').map((k) => label(k, f[k])).join(' · ') || 'toàn bộ nhân viên';

  const openList = (tab, q = '') => { setCmd({ tab, q }); setTimeout(() => document.getElementById('ov-list')?.scrollIntoView?.({ behavior: 'smooth' }), 60); };   // chờ bảng phóng to đóng xong mới cuộn
  const openOdd = (x) => setTrail([{ dim: x.dim, v: x.v, kind: x.items[0].kind }]);
  const filterBy = ({ dim, v, kind }) => { setF((o) => ({ ...o, [dim]: v })); setTrail([]); setCmd({ tab: kind }); };
  const namesOf = ({ dim, v, kind }) => { setTrail([]); if (dim !== 'person') setF((o) => ({ ...o, [dim]: v })); openList(kind, dim === 'person' ? v : ''); };
  const backOdd = (dim) => setF((o) => ({ ...o, dept: '', ...(dim === 'all' && { plant: '', date: '' }) }));

  const cook = past ? 'Đã đăng ký' : 'Bếp cần nấu';                // ngày đã qua thì không còn "cần nấu"
  const { tmr, old } = extra, than = rep.days.length === 7 ? 'tuần trước' : `${rep.days.length} ngày trước`;
  /* biểu đồ tròn: suất bỏ (ngày tới: lượt chưa đăng ký) chia theo mục đang chọn ở bảng; "Ngày" thì chia theo xưởng vì so ngày đã có biểu đồ cột */
  const pieDim = dimNow === 'date' ? 'plant' : dimNow, pieKind = future ? 'miss' : 'skip';
  /* bảng dài (tổ, nhiều ngày): tổ xếp theo số suất bỏ, ngày giữ thứ tự thời gian; hiện trước TOP_ROWS dòng, dòng đang lọc luôn hiện */
  const long = rows.length > TOP_ROWS && (dimNow === 'dept' || dimNow === 'date'), what = dimNow === 'dept' ? 'tổ' : 'ngày';
  const list = long && dimNow === 'dept' ? [...rows].sort((a, b) => b[pieKind] - a[pieKind]) : rows;
  const inTop = (r, i) => !long || f[dimNow] === r.k || (dimNow === 'date' && !future ? i >= rows.length - TOP_ROWS : i < TOP_ROWS);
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
  const Cells = ({ a }) => <>
    <td className="gs">{a.working}</td><td className={a.miss ? 'w' : 'z'}>{a.miss}</td>{sum.offReg > 0 && <td className={a.offReg ? '' : 'z'}>{a.offReg}</td>}
    <td className="gs gl">{a.main}</td><td className="gl">{a.banh}</td><td className="b gl">{a.reg}</td>
    {!future && <td className={'gl ' + (a.late ? 'dkbt-n' : 'z')}>{a.late}</td>}
    {future ? <td className="l gs"><Meter v={pct(a.reg, sum.reg)} title={`${a.reg}/${sum.reg} suất`} /></td>
      : <><td className="gs">{a.ate}</td><td className={a.skip ? 'c-skip' : 'z'}>{a.skip}</td>{sum.wait > 0 && <td className={a.wait ? '' : 'z'}>{a.wait}</td>}
        <td className={'gs ' + (a.walk ? 'c-walk' : 'z')}>{a.walk}</td><td className="l gs">{a.ate + a.skip ? <Meter v={ateRate(a)} tone="ate" title={`Đã ăn ${a.ate}/${a.ate + a.skip} suất đã qua giờ`} /> : '–'}</td></>}
  </>;
  /* bảng tổng hợp: pop = trong hộp "Xem tất cả" (hiện đủ dòng, bấm 1 dòng = lọc rồi đóng hộp) */
  const sumTable = (items, pop) => <div className={'rtw' + (pop ? ' ckt-tw' : '')}><table className="rtbl grid ov-tbl">
        <thead>
          <tr><th rowSpan="2" className="l">{DIMS[dimNow][0]}</th>{heads && <th rowSpan="2" className="gs">Nhân viên</th>}
            <th colSpan={sum.offReg > 0 ? 3 : 2} className="grp gs">{oneDay ? 'Người đi làm' : 'Lượt đi làm'}</th><th colSpan={future ? 3 : 4} className="grp gs gl">{past ? 'Suất đăng ký' : 'Cần nấu (suất đăng ký)'}</th>
            {future ? <th rowSpan="2" className="l gs">Tỉ trọng</th> : <><th colSpan={sum.wait > 0 ? 3 : 2} className="grp gs">Trong số đăng ký</th><th rowSpan="2" className="gs c-walk">Không ĐK<br />mà ăn</th><th rowSpan="2" className="l gs">Tỉ lệ ăn{sum.wait > 0 && <small className="ov-sub">không tính suất chưa nhận</small>}</th></>}</tr>
          <tr><th className="gs">Theo ca</th><th>Chưa ĐK</th>{sum.offReg > 0 && <th title="Ngày nghỉ theo ca nhưng có lịch đi làm nên đăng ký suất ăn">Làm ngày nghỉ</th>}<th className="gs gl">Chính</th><th className="gl">Bánh</th><th className="gl">Tổng</th>
            {!future && <th className="gl dkbt-h" title={`Đăng ký sau giờ chốt sổ ${CUTOFF}: vẫn được ăn nhưng chỉ Bánh ngọt · đã nằm trong cột Bánh và Tổng`}>ĐK bất<br />thường</th>}
            {!future && <><th className="gs">Đã ăn</th><th className="c-skip">Không ăn</th>{sum.wait > 0 && <th>Hôm nay<br />chưa nhận</th>}</>}</tr>
        </thead>
        <tbody>
          {items.map((r, i) => { const s = slotOf[r.k]; return <tr key={r.k} className={(f[dimNow] ? (f[dimNow] === r.k ? 'on' : 'dim') : '') + (pop || inTop(r, i) ? '' : ' ov-rest')} onClick={() => { toggle(dimNow, r.k); if (pop) closeAll(); }} title="Bấm để lọc theo dòng này">
            <td className="l"><button className="ov-pick" aria-pressed={f[dimNow] === r.k}><b>{label(dimNow, r.k)}</b></button>
              {dimNow === 'slot' && <small>{s.shiftName} · OT {s.ot}h</small>}{dimNow === 'date' && <small>{dayOf[r.k].dish}</small>}</td>
            {heads && <td className="gs">{r.codes.size}</td>}
            <Cells a={r} />
          </tr>; })}
          {!rows.length && <tr><td colSpan="13" className="l"><div className="empty">Không có nhân viên nào khớp bộ lọc.</div></td></tr>}
        </tbody>
        {rows.length > 1 && <tfoot><tr><td className="l">{f[dimNow] ? 'Tổng tất cả' : 'Tổng'}{f[dimNow] ? <small>không theo dòng đang lọc</small> : long && <small>cả {rows.length} {what}</small>}</td>{heads && <td className="gs">{nHead}</td>}<Cells a={sum} /></tr></tfoot>}
  </table></div>;
  /* hộp "Xem tất cả": tìm theo tên, xếp theo nhiều vấn đề nhất (mặc định) hoặc tên */
  const allQn = allQ.trim().toLowerCase();
  const popRows = (allByName && dimNow === 'dept' ? [...rows].sort((x, y) => byName(x.k, y.k)) : list).filter((r) => !allQn || String(label(dimNow, r.k)).toLowerCase().includes(allQn));

  return <>
    {slot && createPortal(header, slot)}
    <div className="rpt">
      {/* chỉ hiện khi in */}
      <div className="rprint">
        <h1>Thống kê suất ăn toàn công ty</h1>
        <p>{per[1]} · {when} · {where} · cập nhật {rep.generatedAt} · người xem {user.name}</p>
      </div>

      <div className="ov-one">
      {/* 1. thời gian + bộ lọc: 1 hàng */}
      <div className="rcard ov-bar">
        <div className="seg" role="group" aria-label="Thời gian">
          {PERIODS.map(([k, n]) => <button key={k} aria-pressed={period === k} onClick={() => pickPeriod(k)}>{n}</button>)}
        </div>
        {['plant', 'dept', 'shift', 'slot'].map((k) => <select key={k} className={'ov-sel' + (f[k] ? ' on' : '')} aria-label={`Lọc theo ${DIMS[k][0].toLowerCase()}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>
          <option value="">{DIMS[k][0]}: tất cả</option>
          {k === 'slot' ? rep.slots.map((s) => <option key={s.key} value={s.key}>{s.time} · {s.shiftName}</option>) : opts(k).map((v) => <option key={v} value={v}>{label(k, v)}</option>)}
        </select>)}
        {filters.length > 0 && <button className="btn sm" onClick={() => setF(NO_FILTER)}><Icon d={I.x} size={14} w={3} />Bỏ lọc</button>}
        <button className="btn sm ckc-btn" onClick={() => setChartOn(true)} title={`Biểu đồ theo ${charts.map(([k]) => DIMS[k][0].toLowerCase()).join(' và theo ')} · bấm cột để lọc`}><Icon d={I.chart} size={16} />Xem biểu đồ</button>
        <p className="ov-note r"><b>{when}</b>{day && <> · {day.dish}</>} · cập nhật {rep.generatedAt.split(' · ')[0]}
          {!future && <em title="Bản demo: các ngày đã qua và số không đăng ký mà ăn là dữ liệu mẫu">dữ liệu mẫu</em>}{future && ' · còn thay đổi'}</p>
      </div>

      {/* 2. cần chú ý + số chính */}
      <Attention odd={odd} day={dayShort} period={f.date ? dayShort(f.date) : per[1]} early={!past && !future && tot.ate + tot.skip + tot.walk === 0} onOpen={openOdd} />
      {/* mọi ô cùng 1 khuôn (Kpi): tên → số → 1 dòng chi tiết → chân; số đã ăn / không ăn / nấu dư cùng 1 mạch: đăng ký = ăn + không ăn, dư từ phần không ăn */}
      <div className={'rkpis ck-row n' + (future ? (tmr ? 4 : 3) : 6)}>
        <Kpi cls="ck-reg" t={`${cook}${oneDay ? '' : ` · ${rep.days.length} ngày`}`} n={tot.reg} unit="suất"
          title={`${past ? 'Số suất nhân viên đã đăng ký' : 'Số suất bếp cần nấu = số suất đã đăng ký'}${!future ? ` · Đăng ký bất thường = đăng ký sau giờ chốt sổ ${CUTOFF}, vẫn được ăn nhưng chỉ Bánh ngọt, đã nằm trong số Bánh` : ''}`}
          c={<><i className="k main" />Chính {tot.main}<i className="k banh" />Bánh {tot.banh}</>}
          foot={future ? 'Số đăng ký còn thay đổi' : <span className={'ck-late' + (tot.late ? '' : ' z')}><i className="k late" />ĐK bất thường {tot.late}{rep.days.some((d) => d.isToday) && ` · chốt sổ ${CUTOFF}`}</span>} />
        {future ? <>
          <Kpi t={oneDay ? 'Người đi làm' : 'Suất trung bình / ngày'} n={oneDay ? tot.working : Math.round(tot.reg / rep.days.length)} unit={oneDay ? 'người' : 'suất'}
            c={oneDay ? `trong ${tot.codes.size} nhân viên` : `cộng ${rep.days.length} ngày`} />
          <Kpi as="button" cls={tot.miss ? 'warn' : ''} onClick={() => openList('miss')} title="Bấm để xem tên" t="Đi làm · chưa đăng ký" n={tot.miss} unit={oneDay ? 'người' : 'lượt'}
            c={`trong ${tot.working} ${oneDay ? 'người' : 'lượt'} đi làm`} foot={tot.miss > 0 && <span className="ck-go">Xem tên ›</span>} />
        </> : <>
          <Kpi cls="s-ate" t="Đã ăn" n={tot.ate} unit="suất" title="Tỉ lệ ăn = đã ăn / suất đã đăng ký đã qua giờ ăn (chưa tính suất hôm nay chưa nhận)"
            c={tot.ate ? <><i className="k main" />Chính {ateBy.main}<i className="k banh" />Bánh {ateBy.banh}</> : tot.wait ? 'Chưa có ai nhận suất' : 'Không có suất nào'}
            foot={<><span>{[tot.ate + tot.skip > 0 && `Tỉ lệ ăn ${ateRate(tot)}%`, tot.wait > 0 && `${tot.wait} suất chưa nhận`].filter(Boolean).join(' · ')}</span>
              {old && <DeltaRate now={ateRate(tot)} old={ateRate(old)} than={than} />}</>} />
          <Kpi as="button" cls="s-skip" onClick={() => openList('skip')} title="Đăng ký rồi không ăn: bếp đã nấu nhưng bỏ phí · bấm để xem tên" t={ST_NAME.skip} n={tot.skip} unit="suất"
            c={tot.skip ? `${pctText(pct1(tot.skip, tot.ate + tot.skip))} suất đã qua giờ · bỏ phí` : 'Không có suất nào bị bỏ'}
            foot={<>{old && <Delta n={tot.skip - old.skip} up="bad" than={than} />}{tot.skip > 0 && <span className="ck-go">Xem tên ›</span>}</>} />
          <Kpi cls={left.over || left.short ? 'warn' : ''} t={left.over || !left.short ? 'Nấu dư' : 'Thiếu bánh'} n={left.over || !left.short ? left.over : left.short} unit="suất"
            title={`Nếu bếp nấu đúng số đăng ký. Người không đăng ký mà ăn chỉ nhận Bánh ngọt, nên: món chính dư = món chính đăng ký mà không ăn; bánh dư = bánh đăng ký − bánh đã ăn − không ĐK mà ăn (bánh để được sang hôm sau nên cộng chung cả khoảng)${tot.wait > 0 ? `. Chưa tính ${tot.wait} suất hôm nay chưa nhận` : ''}`}
            c={left.over > 0 ? <><i className="k main" />Chính {left.main}<i className="k banh" />Bánh {left.banh}</> : left.short ? 'Người không ĐK mà ăn nhiều hơn bánh dư' : tot.wait ? `Chưa tính ${tot.wait} suất chưa nhận` : 'Nấu vừa đủ'}
            foot={<>{left.over > 0 && left.short > 0 ? <span className="dl bad">Thiếu {left.short} bánh</span> : !oneDay && (left.over || left.short) > 0 && <span>khoảng {Math.round((left.over || left.short) / rep.days.length)} suất / ngày</span>}
              {!oneDay && old && left.over > 0 && <Delta n={left.over - old.left.over} up="bad" than={than} />}</>} />
          {/* không ĐK mà ăn (chỉ được phát Bánh ngọt, bếp không nấu phần này → dễ thiếu bánh): số đỏ khi có */}
          <Kpi as="button" cls={'s-walk' + (tot.walk ? ' tm-danger' : '')} onClick={() => openList('walk')} t={ST_NAME.walk} n={tot.walk} unit="suất"
            title="Ăn mà không đăng ký: chỉ được phát Bánh ngọt, bếp không chuẩn bị phần này nên dễ thiếu bánh · bấm để xem tên"
            c={tot.walk ? 'Chỉ nhận Bánh ngọt · bếp không nấu phần này' : 'Không có ai'}
            foot={<>{old && <Delta n={tot.walk - old.walk} up="bad" than={than} />}{tot.walk > 0 && <span className="ck-go">Xem tên ›</span>}</>} />
        </>}
        {tmr && <Kpi as="button" cls="tmr" onClick={() => pickPeriod('tmr')} title="Bấm để xem chi tiết ngày mai" t="Ngày mai cần nấu" n={tmr.reg} unit="suất"
          c={<><i className="k main" />Chính {tmr.main}<i className="k banh" />Bánh {tmr.banh}</>}
          foot={<>{tmr.miss > 0 && <span>{tmr.miss} người đi làm chưa ĐK</span>}<span className="ck-go">Xem ›</span></>} />}
      </div>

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
              <span title="Nền cam = tỉ lệ không ăn / không ĐK mà ăn (ngày tới: chưa ĐK) cao hơn hẳn mức chung của biểu đồ, không phải do ngẫu nhiên. Rê chuột vào cột để xem lý do"><i className="k flag" />{future ? 'Nhiều người chưa ĐK' : 'Ngày bất thường'}</span></div>}
          </div>
          {data.length ? <Bars nums="all" flag={future ? ['miss'] : ['skip', 'walk']} total={cook} rows={data} stack={stack} side={side} sel={f[k]} onPick={(v) => toggle(k, v)} name={`Số suất theo ${DIMS[k][0].toLowerCase()}`} /> : <div className="empty">Không có số liệu</div>}
        </div>)}
      </div>
      </ChartBox>}

      {/* 3. bảng tổng hợp + điểm bất thường, cạnh nhau */}
      <div className="ov-two">
      <div className="rcard ov-sum">
        <div className="ov-head">
          <h3>Tổng hợp theo</h3>
          <div className="seg" role="group" aria-label="Gom số liệu theo">
            {Object.entries(DIMS).filter(([k]) => k !== 'date' || multi).map(([k, [n]]) => <button key={k} aria-pressed={dimNow === k} onClick={() => setBy(k)}>{n}</button>)}
          </div>
          <small className="ov-when">{oneDay ? when : <>Cộng {rep.days.length} ngày · {when}</>}</small>
          <details className="ov-help r"><summary>Cách tính</summary>
            <div><p>Làm theo ca − chưa ĐK{sum.offReg > 0 && ' + làm ngày nghỉ'} = <b>số suất đăng ký{!past && ' = bếp cần nấu'}</b>{!future && <> = đã ăn + không ăn{sum.wait > 0 && ' + hôm nay chưa nhận'}</>}.</p>
              {sum.offReg > 0 && <p><b>Làm ngày nghỉ</b>: hôm đó là ngày nghỉ theo ca của nhân viên nhưng họ có lịch đi làm nên đăng ký suất ăn.</p>}
              {!future && <p><b>ĐK bất thường</b>: đăng ký sau giờ chốt sổ {CUTOFF}, chỉ được Bánh ngọt. Đã nằm trong cột Bánh và Tổng, không cộng thêm.</p>}
              {!future && <p><b>Không ĐK mà ăn</b> là suất phát thêm (chỉ Bánh ngọt), không nằm trong tổng đăng ký.</p>}
              {sum.wait > 0 && <p><b>Hôm nay chưa nhận</b> chưa tính là không ăn: quá giờ ăn {rep.noShowAfter} phút vẫn chưa nhận thì mới chuyển sang "không ăn".</p>}
              <p>Bấm 1 dòng để lọc theo dòng đó, bấm lại để bỏ.</p></div></details>
        </div>
        {sumTable(list, false)}
        {/* bảng dài: nút to, bấm → hộp xem tất cả dòng */}
        {long && <div className="ov-more ck-more">{dimNow === 'dept' ? `Đang xem ${TOP_ROWS} tổ ${future ? 'còn nhiều người chưa đăng ký' : 'bỏ suất nhiều'} nhất trong ${rows.length}` : `Đang xem ${TOP_ROWS} ngày ${future ? 'đầu' : 'gần nhất'} trong ${rows.length}`}
          <button className="btn sm" onClick={() => setAllOn(true)}><Icon d={I.zoom} size={14} w={3} />Xem tất cả {rows.length} {what}</button></div>}
        {allOn && long && <ChartBox icon={I.team} title={`Tổng hợp theo ${DIMS[dimNow][0].toLowerCase()} · tất cả ${rows.length} ${what}`} sub={<><b>{oneDay ? when : `Cộng ${rep.days.length} ngày · ${when}`}</b> · {where} · bấm 1 dòng để lọc theo dòng đó</>} onClose={closeAll}
          tools={<div className="ckt-tools">
            <label className={'tsearch' + (allQ ? ' on' : '')}><Icon d={I.search} size={15} w={2.6} />
              <input type="search" placeholder={`Tìm ${what}…`} aria-label={`Tìm ${what}`} autoComplete="off" value={allQ} onChange={(e) => setAllQ(e.target.value)} /></label>
            {dimNow === 'dept' && <div className="seg" role="group" aria-label="Xếp theo">
              <button aria-pressed={!allByName} onClick={() => setAllByName(false)}>{future ? 'Chưa ĐK nhiều' : 'Bỏ suất nhiều'}</button><button aria-pressed={allByName} onClick={() => setAllByName(true)}>Tên A–Z</button></div>}
          </div>}>
          {popRows.length ? sumTable(popRows, true) : <div className="empty">Không có {what} nào khớp "{allQ}"</div>}
        </ChartBox>}
        <div className={'ov-pies' + (future ? ' solo' : '')} style={{ '--h': `${Math.max(future ? 0 : 168, 66 + (pieParts.length + 1) * 21)}px` }}>
          <Donut title={`${future ? 'Đi làm mà chưa đăng ký' : 'Suất đăng ký mà không ăn'}, chia theo ${DIMS[pieDim][0].toLowerCase()}`} unit={future ? 'chưa đăng ký' : 'suất bỏ'} parts={pieParts}
            avg={pieAvg} sel={f[pieDim]} onPick={(k, name) => setWhenAt({ k, name })} onAll={() => setWhenAt({ k: '', name: filters.length ? where : 'Toàn công ty' })} none={future ? 'Mọi người đi làm đều đã đăng ký' : 'Chưa có suất nào bị bỏ'} />
          {!future && <DishSkip rows={dishes} avg={allAvg} onOpen={setDishTab} />}
        </div>
      </div>

      <OddTable odd={odd} f={f} future={future} oneDay={oneDay} day={dayShort} onOpen={openOdd} onBack={backOdd} closeOn={cmd} />
      </div>
      </div>{/* hết phần 1 màn hình */}

      {/* 4. danh sách: cuộn xuống */}
      <PeopleList persons={persons} tot={tot} future={future} oneDay={oneDay} slotOf={slotOf} day={dayShort} where={where} when={when} cmd={cmd} onPick={(p) => setWho(p.code)} />
      {dishTab && !future && <DishStats tab={dishTab} days={rep.days} meals={persons.flatMap((p) => p.a.list)} avg={allAvg} day={dayShort} scope={`${when} · ${where}`}
        onTab={setDishTab} onMore={rep.period !== 'p30' && !f.date ? () => pickPeriod('p30') : null} onClose={closeDish} />}
      {whenAt && <SkipWhen name={whenAt.name} kind={pieKind} avg={allAvg} slots={rep.slots} day={dayShort} scope={when} onClose={closeWhen} meals={whenMeals}
        onFilter={whenAt.k && f[pieDim] !== whenAt.k ? () => { setF((o) => ({ ...o, [pieDim]: whenAt.k })); setWhenAt(null); } : null} />}
      {whoRow && <PersonDetail p={whoRow} when={f.date ? dayShort(f.date) : when} future={future} judge={(k, a) => facts(k, a, coAll)} refShort="TB công ty" over={ODD.times}
        hist={hist} keep={keep} next={next13 ? next13.people.find((x) => x.code === who)?.meals || null : null} slotOf={slotOf} day={dayShort} onClose={closeWho} />}
      {at && <OddDetail at={at} people={rep.people} hist={hist} keep={keep} future={future} day={dayShort} when={when}
        onGo={(x, same) => setTrail((t) => [...(same ? t.slice(0, -1) : t), x])} onBack={trail.length > 1 ? () => setTrail((t) => t.slice(0, -1)) : null}
        onClose={closeDetail} onNames={namesOf} onFilter={filterBy} />}
    </div>
  </>;
}
