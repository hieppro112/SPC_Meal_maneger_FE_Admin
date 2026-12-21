import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import ScopeSwitch from '../components/ScopeSwitch';
import Attention from '../components/Attention';
import Bars from '../components/Bars';
import SkipWhen from '../components/SkipWhen';
import WhenPeak from '../components/WhenPeak';
import TeamTrend from '../components/TeamTrend';
import PersonDetail from '../components/PersonDetail';
import PeopleList from '../components/PeopleList';
import { ST_NAME, ODD_KINDS, byName, blank, addMeal, sumOf, pct1, pctText } from '../utils/mealStats';
import { NO_FILTER, TARGET, LIMIT, REF, match, teamOf, sumPeople, ofKind, rateOfKind, over, vsLimit, remindOf, weeksOf, changesOf, CHANGE_MIN, MIN_DAY, MAX_DAY, fixRange } from '../utils/teamStats';
import { WD, ddmm, dayLabel, fromKey, today, keyOf, addDays } from '../utils/date';
import { CUTOFF } from '../data/mockData';
import Loading from '../components/Loading';

/**
 * THỐNG KÊ NHÓM (quản lý nhân viên · chỉ xem): nhân viên trong danh sách của mình, cùng kiểu màn Thống kê toàn công ty.
 * Mở ra là trả lời được:
 *  1. Nhóm đăng ký và ăn có đủ không, so với MỤC TIÊU và KỲ TRƯỚC (hàng số chính) — không so với công ty
 *  2. Ai cần nhắc, nhắc chuyện gì: từ 3 lần trở lên và vượt mức tối đa của mục tiêu (Cần chú ý / bảng nhân viên / danh sách → popup chi tiết PersonDetail)
 *  3. Hay bỏ vào ngày nào, giờ nào, ca nào (biểu đồ ngày · khung WhenPeak → SkipWhen). Món nào bị bỏ là chuyện của bếp → chỉ ở màn công ty
 *  4. 13 ngày tới còn ai chưa đăng ký (ô số + cột cuối bảng nhân viên · cột cam cạnh cột ngày tới)
 *  4b. Tổng hợp theo ca (bảng): ca nào đăng ký / ăn chưa đạt mục tiêu, bấm 1 dòng = lọc ca
 *  5. Nhắc nhở có hiệu quả không: xu hướng 8 tuần (TeamTrend) + ai tốt lên / xấu đi so với kỳ trước
 * Bố cục: phần 1–4 nằm trong MỘT màn hình (.ov-one), bảng không cuộn trong khung (quá TOP dòng → "Xem tất cả");
 * danh sách đầy đủ có lịch từng ngày ở dưới (PeopleList). Đăng ký vẫn làm ở màn "Đăng ký cho nhân viên".
 */

/** Khoảng thời gian: [khóa, nhãn, từ, đến] — số ngày so với hôm nay. "Qua" = các ngày ĐÃ XONG, không gồm hôm nay */
const PERIODS = [
  ['p30', '30 ngày qua', -30, -1], ['p7', '7 ngày qua', -7, -1], ['today', 'Hôm nay', 0, 0],
  ['tmr', 'Ngày mai', 1, 1], ['n13', '13 ngày tới', 1, 13],
];
/** Kỳ ngay trước đó, cùng độ dài, để so sánh tăng / giảm */
const PREV = { p30: [-60, -31], p7: [-14, -8] };
const offsetOf = (k) => Math.round((fromKey(k) - today()) / 864e5);
const keyAt = (n) => keyOf(addDays(today(), n));
/** [khóa, nhãn, từ, đến] của khoảng đang xem: có sẵn (PERIODS) hoặc tự chọn (range = { from, to } dạng yyyy-mm-dd) */
const spanOf = (period, range) => (period !== 'custom' ? PERIODS.find((x) => x[0] === period)
  : ['custom', range.from === range.to ? dayLabel(fromKey(range.from)) : `${ddmm(fromKey(range.from))} → ${ddmm(fromKey(range.to))}`, offsetOf(range.from), offsetOf(range.to)]);
/** Kỳ trước cùng độ dài: có sẵn, hoặc ngay trước khoảng tự chọn (chỉ khi toàn ngày đã qua) */
const prevOf = (period, from, to) => PREV[period] || (period === 'custom' && to < 0 ? [from - (to - from + 1), from - 1] : null);
const TOP = 8;   // bảng nhân viên: số dòng hiện trước
const CH_TOP = 5; // ai tốt lên / xấu đi: số người hiện mỗi bên
/** Xu hướng: 8 tuần (thứ 2 → chủ nhật) đã qua, tính cả tuần này nếu đã có ngày xong → số ngày so với hôm nay */
const trendFrom = () => { const back = (today().getDay() + 6) % 7; return back ? -back - 49 : -56; };
const SHORT = { skip: 'bỏ suất', miss: 'chưa ĐK', walk: 'không ĐK mà ăn' };

/** Tỉ lệ đăng ký = lượt làm theo ca CÓ đăng ký / lượt làm theo ca · tỉ lệ ăn = đã ăn / (đã ăn + không ăn), không tính suất chưa nhận */
const regRate = (a) => pct1(a.working - a.miss, a.working);
const ateRate1 = (a) => pct1(a.ate, a.ate + a.skip);

/**
 * So với kỳ trước, gọn 1 dòng: "▲ tuần trước 93,8%" · rê chuột: "cao hơn tuần trước (93,8%)".
 * good = 'up' | 'down': chiều nào là tốt lên (xanh), ngược lại cam. text kết thúc bằng % → cao / thấp, còn lại → nhiều / ít.
 */
function Prev({ now, old, text, good, than }) {
  const d = Math.round((now - old) * 10) / 10, better = (d > 0) === (good === 'up'), rate = text.endsWith('%');
  const word = !d ? 'bằng' : d > 0 ? (rate ? 'cao hơn' : 'nhiều hơn') : (rate ? 'thấp hơn' : 'ít hơn');
  return <span className={'tm-kd' + (d ? (better ? ' good' : ' bad') : '')} title={`${word} ${than} (${text})`}>{!d ? '=' : d > 0 ? '▲' : '▼'} {than} {text}</span>;
}
/** Nhãn trạng thái: xanh ✓ / cam ! · tip = câu đầy đủ khi rê chuột */
const Pill = ({ ok, tip, children }) => <em className={'tm-pill ' + (ok ? 'ok' : 'hi')} title={tip}>{ok ? '✓' : '!'} {children}</em>;

export default function TeamStatsScreen({ user, slot, onBack, onScope, toast }) {
  const [period, setPeriod] = useState('p7');
  const [range, setRange] = useState(null);          // khoảng tự chọn { from, to } (yyyy-mm-dd) khi period = 'custom'
  const [draft, setDraft] = useState(null);          // 2 ô ngày đang gõ / chọn, chưa áp dụng { from, to }
  const timer = useRef(0);
  const [rep, setRep] = useState(null);              // kèm rep.period, rep.codes (người trong nhóm), rep.before (kỳ trước), rep.next (13 ngày tới)
  const [f, setF] = useState(NO_FILTER);
  const [q, setQ] = useState('');                    // tìm tên / MSNV: lọc cả trang
  const [allRows, setAllRows] = useState(false);     // bảng nhân viên: đang xem tất cả dòng
  const [who, setWho] = useState('');                // MSNV đang mở popup chi tiết nhân viên ('' = đóng)
  const [hist, setHist] = useState(null);            // 28 ngày đã qua, tải khi mở popup chi tiết lần đầu
  const [cmd, setCmd] = useState(null);              // lệnh cho danh sách nhân viên: { tab, q }
  const [busy, setBusy] = useState(false);
  const [trendRep, setTrendRep] = useState(null);   // số liệu 8 tuần qua (không đổi theo khoảng thời gian đang xem)
  const [whenAt, setWhenAt] = useState(null);        // hộp ngày / giờ / ca của cả nhóm đang mở: { init } (init = thẻ chọn sẵn, null = chưa chọn)
  const closeWhen = useCallback(() => setWhenAt(null), []);
  const closeDetail = useCallback(() => setWho(''), []);

  const last = useRef(0);                            // chỉ nhận kết quả của lần tải mới nhất
  const load = useCallback(() => {
    const [, label, from, to] = spanOf(period, range), n = ++last.current, prev = prevOf(period, from, to);
    setBusy(true);
    return Promise.all([api.getTeam(user.code), api.getReport(user.code, from, to), prev ? api.getReport(user.code, ...prev) : null, period === 'n13' ? null : api.getReport(user.code, 1, 13)])
      .then(([team, r, before, next]) => {
        if (n !== last.current) return;
        setRep({ ...r, period, label, codes: team.filter((m) => !m.isSelf).map((m) => m.code), before: before?.people, next: (next || r).people });
        setHist(null);
      })
      .catch((e) => toast(e.message, 'bad')).finally(() => { if (n === last.current) setBusy(false); });
  }, [user.code, period, range, toast]);
  useEffect(() => { load(); }, [load]);
  /* 2 ô ngày luôn hiện đúng khoảng đang xem (kể cả khi bấm nút có sẵn) */
  useEffect(() => { if (rep) setDraft({ from: rep.days[0].date, to: rep.days[rep.days.length - 1].date }); }, [rep]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const loadTrend = useCallback(() => api.getReport(user.code, trendFrom(), -1).then(setTrendRep).catch((e) => toast(e.message, 'bad')), [user.code, toast]);
  useEffect(() => { loadTrend(); }, [loadTrend]);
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

  /* phần nặng: chỉ tính lại khi đổi số liệu, bộ lọc hoặc ô tìm */
  const calc = useMemo(() => {
    if (!rep) return null;
    const all = teamOf(rep.people, rep.codes), team = q ? teamOf(rep.people, rep.codes, q) : all;
    const { rows, tot } = sumPeople(team, f);
    const persons = rows.filter((p) => p.a.working || p.a.reg);
    return { team, rows, tot, odd: remindOf(rows), persons, meals: persons.flatMap((p) => p.a.list.map((m) => ({ p, m }))),
      shifts: [...new Map(all.map((p) => [p.shift, p.shiftName]))].sort((a, b) => byName(a[1], b[1])),
      slots: rep.slots.filter((s) => all.some((p) => p.meals.some((m) => m.slot === s.key))) };
  }, [rep, f, q]);
  /* 13 ngày tới và kỳ trước: cùng bộ lọc (trừ ngày) */
  const extra = useMemo(() => {
    if (!rep) return null;
    const g = { ...f, date: '' }, nx = sumPeople(teamOf(rep.next, rep.codes, q), g);
    const ob = !f.date && rep.before ? sumPeople(teamOf(rep.before, rep.codes, q), g) : null;
    return { next: nx.tot, nextOf: Object.fromEntries(nx.rows.map((p) => [p.code, p.a])), old: ob?.tot || null, oldOf: ob && Object.fromEntries(ob.rows.map((p) => [p.code, p.a])) };
  }, [rep, f, q]);
  /* xu hướng 8 tuần: cùng bộ lọc ca / giờ ăn / ô tìm */
  const weeks = useMemo(() => (trendRep && rep ? weeksOf(trendRep.people, rep.codes, q, { ...f, date: '' }) : null), [trendRep, rep, f, q]);

  /* popup chi tiết 1 người */
  const needHist = !!who && !hist;
  useEffect(() => {
    if (!needHist) return undefined;
    let on = true;
    api.getReport(user.code, -28, -1).then((r) => { if (on) setHist(r); }).catch((e) => toast(e.message, 'bad'));
    return () => { on = false; };
  }, [needHist, user.code, toast]);
  const keep = useCallback((p, m, past, all) => match({ shift: all ? '' : f.shift, slot: f.slot, date: past ? '' : f.date }, p, m), [f.shift, f.slot, f.date]);

  const pickPeriod = (k) => { setPeriod(k); setF((x) => ({ ...x, date: '' })); setAllRows(false); };
  /* gõ / chọn ngày: chờ 0,5 giây sau lần đổi cuối rồi mới áp dụng (gõ dở năm "0202" thì chưa tải) */
  const editDay = (moved, v) => {
    const d = { ...draft, [moved]: v }, lo = keyAt(MIN_DAY), hi = keyAt(MAX_DAY), ok = (k) => k && k >= lo && k <= hi;
    setDraft(d);
    clearTimeout(timer.current);
    if (!ok(d.from) || !ok(d.to)) return;
    timer.current = setTimeout(() => { const [a, b] = fixRange(offsetOf(d.from), offsetOf(d.to), moved); setRange({ from: keyAt(a), to: keyAt(b) }); setPeriod('custom'); setF((x) => ({ ...x, date: '' })); setAllRows(false); }, 500);
  };
  const toggle = (dim, v) => setF((x) => ({ ...x, [dim]: x[dim] === v ? '' : v }));

  const header = (
    <div className="ehead">
      <div className="eh-mid rp-mid">
        <div className="eh-who"><span className="eh-av" aria-hidden="true">{user.name.split(' ').slice(-1)[0][0]}<i><Icon d={I.check} size={9} w={4} /></i></span><div><b>{user.name}</b><span>MSNV {user.code} · {user.band} · {user.role === 'admin' ? 'Admin' : 'Quản lý'}</span></div></div>
        {onScope ? <ScopeSwitch value="teamStats" onChange={onScope} /> : <div className="rp-title"><b><Icon d={I.chart} size={16} w={2.6} />Thống kê suất ăn nhóm</b>
          <span>{rep ? `${rep.codes.length} nhân viên trong danh sách` : 'Đang tải…'}</span></div>}
      </div>
      <button className="btn sm" onClick={() => Promise.all([load(), loadTrend()]).then(() => toast('Đã làm mới số liệu'))} disabled={busy}><Icon d={I.reset} size={16} />Làm mới</button>
      <button className="btn sm" onClick={() => window.print()}><Icon d={I.print} size={16} />In</button>
      <button className="btn xong" onClick={onBack}><Icon d={I.left} size={18} w={3} />Về đăng ký</button>
    </div>
  );
  if (!rep) return <>{slot && createPortal(header, slot)}<Loading kind="stats" text="Đang tải số liệu…" /></>;
  if (!rep.codes.length) return <>{slot && createPortal(header, slot)}<div className="empty">Chưa có nhân viên nào trong danh sách. Thêm nhân viên ở màn đăng ký trước.</div></>;

  /* ---- khoảng đang xem ---- */
  const per = [rep.period, rep.label];
  const future = !rep.days[0].isPast && !rep.days[0].isToday, past = rep.days[rep.days.length - 1].isPast, multi = rep.days.length > 1;
  const oneDay = !multi || !!f.date;
  const day = oneDay ? rep.days.find((d) => d.date === f.date) || rep.days[0] : null;
  const slotOf = Object.fromEntries(rep.slots.map((s) => [s.key, s]));
  const dayOf = Object.fromEntries(rep.days.map((d) => [d.date, d]));
  const dayShort = (k) => { const d = fromKey(k); return `${WD[d.getDay()]} ${ddmm(d)}`; };
  const when = day ? dayLabel(fromKey(day.date)) : `${dayShort(rep.days[0].date)} → ${dayShort(rep.days[rep.days.length - 1].date)}`;

  const { team, rows, tot, odd, persons, meals, shifts, slots } = calc;
  const { next, nextOf, old, oldOf } = extra;
  const than = rep.period === 'p7' ? 'tuần trước' : `${rep.days.length} ngày trước`;
  const shiftName = Object.fromEntries(shifts);
  const where = ['Nhóm của tôi', f.shift && shiftName[f.shift], f.slot && `giờ ăn ${slotOf[f.slot].time}`, q && `tìm "${q}"`].filter(Boolean).join(' · ');
  const filtered = !!(f.shift || f.slot || f.date || q);

  /* ---- biểu đồ: nhiều ngày → theo ngày · 1 ngày → theo giờ ăn; bấm 1 cột = lọc ---- */
  const chartDim = multi ? 'date' : 'slot';
  const series = (() => {
    const g = new Map();
    team.forEach((p) => p.meals.forEach((m) => {
      if (!match(f, p, m, chartDim)) return;
      const k = chartDim === 'date' ? m.date : m.slot;
      if (!g.has(k)) g.set(k, blank());
      addMeal(g.get(k), p, m);
    }));
    return (chartDim === 'date' ? rep.days.map((d) => d.date) : rep.slots.map((s) => s.key)).filter((k) => g.has(k)).map((k) => {
      const d = chartDim === 'date' && fromKey(k), s = slotOf[k];
      return { k, ...g.get(k), l1: d ? WD[d.getDay()] : s.time, l2: d ? ddmm(d) : s.shiftName.replace('Ca ', ''),
        title: d ? `${dayLabel(d)} · ${dayOf[k].dish}` : `${s.time} · ${s.shiftName} · OT ${s.ot}h` };
    });
  })();
  /* CỘT CHỒNG 1 cột / ngày (không có cột hẹp bên cạnh):
   *  đã qua / hôm nay: đã ăn (ĐK đúng hạn) · đăng ký bất thường đã ăn · không ăn · chưa nhận (= đăng ký) + không ĐK mà ăn ở trên cùng → số trên cột = số suất có tên trong ngày
   *  ngày tới: Chính · Bánh (= đăng ký) + đi làm mà chưa ĐK ở trên cùng → số trên cột = lượt đi làm (+ ĐK ngày nghỉ) */
  const stack = future ? ['main', 'banh', 'miss'] : ['ateOn', 'lateAte', 'skip', 'wait', 'walk'], side = '';

  /* ---- TỔNG HỢP THEO CA: mọi ca của nhóm (không áp lọc ca để so các ca với nhau; các lọc khác vẫn giữ), bấm 1 dòng = lọc ca ---- */
  const byShift = (() => {
    const g = new Map();
    team.forEach((p) => p.meals.forEach((m) => {
      if (!match(f, p, m, 'shift')) return;
      if (!g.has(p.shift)) g.set(p.shift, { k: p.shift, name: p.shiftName, a: blank(), slots: new Set() });
      const x = g.get(p.shift);
      addMeal(x.a, p, m);
      if (m.works || m.choice) x.slots.add(m.slot);
    }));
    return [...g.values()].sort((x, y) => byName(x.name, y.name));
  })();
  const shiftTot = { ...sumOf(byShift.map((x) => x.a)), people: byShift.reduce((n, x) => n + x.a.codes.size, 0) };
  /* ô "đăng ký mà không ăn": số tô cam; vượt mức tối đa → đỏ. rate = hiện thêm % dưới số */
  const SkipCell = ({ a, rate }) => {
    const r = rateOfKind('skip', a), hi = over('skip', a);
    return <td className={'tm-skc' + (a.skip ? '' : ' z')} title={a.skip ? `${a.skip} suất đăng ký mà không ăn · ${pctText(r)} số suất · tối đa ${LIMIT.skip}%${hi ? ' · vượt mục tiêu' : ''}` : undefined}>
      {a.skip ? <><span className={'tm-skp' + (hi ? ' hi' : '')}>{a.skip}</span>{rate && <small>{pctText(r)}</small>}</> : 0}</td>;
  };
  /* ô "không ĐK mà ăn": nguy hiểm nhất (chỉ được phát Bánh ngọt, bếp không nấu phần này → dễ thiếu bánh cho người đã đăng ký) → số đỏ; vượt mức tối đa → to hơn */
  const WalkCell = ({ a, rate, cls = '' }) => {
    const r = rateOfKind('walk', a), hi = over('walk', a);
    return <td className={'tm-wkc ' + cls + (a.walk ? '' : ' z')} title={a.walk ? `${a.walk} suất ăn mà không đăng ký · nhận Bánh ngọt, bếp không chuẩn bị nên dễ thiếu bánh · ${pctText(r)} lượt làm · tối đa ${LIMIT.walk}%${hi ? ' · vượt mục tiêu' : ''}` : undefined}>
      {a.walk ? <><span className={'tm-wkp' + (hi ? ' hi' : '')}>{a.walk}</span>{rate && <small>{pctText(r)}</small>}</> : 0}</td>;
  };
  /* ô tỉ lệ: chưa đạt mục tiêu → cam */
  const RateCell = ({ v, of, target }) => <td className={'gs' + (!of ? ' z' : v < target ? ' tm-up' : ' tm-ok')}>{of ? <b>{pctText(v)}</b> : '–'}</td>;
  const ShiftCells = ({ a, people }) => <>
    <td className="gs">{people}</td><td className="gs">{a.working}</td><td className={a.miss ? 'w' : 'z'}>{a.miss}</td>
    <td className="gs gl">{a.main}</td><td className="gl">{a.banh}</td><td className="b gl">{a.reg}</td>{!future && <td className={'gl' + (a.late ? ' dkbt-n' : ' z')}>{a.late}</td>}
    {!future && <><td className="gs">{a.ate}</td><SkipCell a={a} rate />{shiftTot.wait > 0 && <td className={a.wait ? '' : 'z'}>{a.wait}</td>}<WalkCell a={a} rate cls="gs" /></>}
    <RateCell v={regRate(a)} of={a.working} target={TARGET.reg} />
    {!future && <RateCell v={ateRate1(a)} of={a.ate + a.skip} target={TARGET.ate} />}
  </>;

  /* ---- suất bỏ (ngày tới: lượt chưa đăng ký) hay rơi vào ngày / giờ / ca nào · so với mức tối đa của mục tiêu ---- */
  const pieKind = future ? 'miss' : 'skip';
  const limitAvg = { n: LIMIT[pieKind], of: 100 };

  /* ---- bảng nhân viên: người cần nhắc lên trên (nặng nhất trước), rồi nhiều suất bỏ / chưa đăng ký ---- */
  const rank = new Map(odd.map((x) => [x.v, x])), oddAt = new Map(odd.map((x, i) => [x.v, i]));
  const nextMiss = (p) => nextOf[p.code]?.miss || 0;
  const list = [...rows].sort((a, b) => (oddAt.get(a.code) ?? 1e9) - (oddAt.get(b.code) ?? 1e9)
    || (future ? b.a.miss - a.a.miss : b.a.walk - a.a.walk || b.a.skip - a.a.skip) || nextMiss(b) - nextMiss(a) || byName(a.name, b.name));
  const nNext = rows.filter((p) => nextMiss(p) > 0).length;
  const showNext = rep.period !== 'n13';             // xem 13 ngày tới thì cột "Chưa ĐK" đã là số đó
  const rateKind = future ? 'miss' : 'skip';
  const openPerson = (p) => setWho(p.code);
  const whoRow = who && rows.find((p) => p.code === who);   // theo bộ lọc đang xem; lọc mất người đó thì popup đóng

  const openList = (tab, qq = '') => { setCmd({ tab, q: qq }); setTimeout(() => document.getElementById('ov-list')?.scrollIntoView?.({ behavior: 'smooth' }), 60); };
  /* ai tốt lên / xấu đi: chỉ khi có kỳ trước cùng độ dài và không lọc 1 ngày */
  const ch = oldOf ? changesOf(rows, oldOf) : null;
  const openOdd = (x) => setWho(x.v);

  /* cả nhóm so với mức cho phép (loại xấu: bỏ suất, chưa ĐK, không ĐK mà ăn) */
  const limitPill = (kind) => (ofKind(kind, tot) ? <Pill ok={!over(kind, tot)} tip={`Mức cho phép tối đa ${LIMIT[kind]}% · nhóm đang ${pctText(rateOfKind(kind, tot))}`}>{over(kind, tot) ? 'Vượt mức' : 'Trong mức'} ≤ {LIMIT[kind]}%</Pill> : null);
  const goalPill = (v, t) => <Pill ok={v >= t} tip={`Mục tiêu từ ${t}% · nhóm đang ${pctText(v)}`}>{v >= t ? 'Đạt' : 'Chưa đạt'} ≥ {t}%</Pill>;

  /* ô "đăng ký bất thường" (đăng ký sau giờ chốt sổ, chỉ Bánh ngọt): số xanh dương, rê chuột xem ngày + giờ đăng ký */
  const LateCell = ({ a }) => {
    const at = (a.list || []).filter((m) => m.choice && m.late).map((m) => `${dayShort(m.date)} lúc ${m.late}`);
    return <td className={a.late ? 'dkbt-n' : 'z'} title={a.late ? `${a.late} suất đăng ký sau giờ chốt sổ ${CUTOFF} (chỉ Bánh ngọt)${at.length ? ': ' + at.join(', ') : ''}` : undefined}>{a.late}</td>;
  };
  /* các ô số của 1 dòng bảng nhân viên (dùng cho cả dòng Tổng) */
  const Cells = ({ a, n13, hot }) => {
    const of = ofKind(rateKind, a);
    return <>
      {future ? <><td className="gs">{a.working}</td><td>{a.reg}</td><td className={a.miss ? 'w' : 'z'}>{a.miss}</td></>
        : <><td className="gs">{a.reg}</td><LateCell a={a} /><td>{a.ate}</td><SkipCell a={a} />{tot.wait > 0 && <td className={a.wait ? '' : 'z'}>{a.wait}</td>}<WalkCell a={a} cls="gs" /></>}
      <td className={'gs' + (of ? '' : ' z') + (hot ? ' tm-up' : '')}>{of ? <b>{pctText(pct1(a[rateKind], of))}</b> : '–'}</td>
      {showNext && <td className={'gs ' + (n13 ? 'w' : 'z')}>{n13}</td>}
    </>;
  };

  return <>
    {slot && createPortal(header, slot)}
    <div className="rpt">
      {/* chỉ hiện khi in */}
      <div className="rprint">
        <h1>Thống kê suất ăn nhóm</h1>
        <p>{per[1]} · {when} · {where} · cập nhật {rep.generatedAt} · người xem {user.name}</p>
      </div>

      <div className="ov-one tm-one">
      {/* 1. thời gian + bộ lọc: 1 hàng */}
      <div className="rcard ov-bar">
        <div className="seg" role="group" aria-label="Thời gian">
          {PERIODS.map(([k, n]) => <button key={k} aria-pressed={period === k} onClick={() => pickPeriod(k)}>{n}</button>)}
        </div>
        {draft && <div className={'tm-range' + (period === 'custom' ? ' on' : '')} role="group" aria-label="Từ ngày đến ngày" title="Chọn trong 90 ngày qua đến 13 ngày tới. Ngày đã qua và ngày tới xem riêng">
          <input type="date" aria-label="Từ ngày" value={draft.from} min={keyAt(MIN_DAY)} max={keyAt(MAX_DAY)} onChange={(e) => editDay('from', e.target.value)} />
          <span aria-hidden="true">→</span>
          <input type="date" aria-label="Đến ngày" value={draft.to} min={keyAt(MIN_DAY)} max={keyAt(MAX_DAY)} onChange={(e) => editDay('to', e.target.value)} />
        </div>}
        {shifts.length > 1 && <select className={'ov-sel' + (f.shift ? ' on' : '')} aria-label="Lọc theo ca" value={f.shift} onChange={(e) => setF({ ...f, shift: e.target.value })}>
          <option value="">Ca: tất cả</option>
          {shifts.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>}
        <select className={'ov-sel' + (f.slot ? ' on' : '')} aria-label="Lọc theo giờ ăn" value={f.slot} onChange={(e) => setF({ ...f, slot: e.target.value })}>
          <option value="">Giờ ăn: tất cả</option>
          {slots.map((s) => <option key={s.key} value={s.key}>{s.time} · {s.shiftName}</option>)}
        </select>
        <label className={'tsearch' + (q ? ' on' : '')}><Icon d={I.search} size={15} w={2.6} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên / MSNV" aria-label="Tìm nhân viên trong nhóm" autoComplete="off" /></label>
        {filtered && <button className="btn sm" onClick={() => { setF(NO_FILTER); setQ(''); }}><Icon d={I.x} size={14} w={3} />Bỏ lọc</button>}
        <p className="ov-note r"><b>{when}</b>{day && <> · {day.dish}</>} · {rows.length} người · cập nhật {rep.generatedAt.split(' · ')[0]}
          {!future && <em title="Bản demo: các ngày đã qua và số không đăng ký mà ăn là dữ liệu mẫu">dữ liệu mẫu</em>}{future && ' · còn thay đổi'}</p>
      </div>

      {/* 2. ai cần nhắc: tối đa 3 người */}
      <Attention list={odd.slice(0, 3)} refName={REF} none="Không có ai cần nhắc trong phạm vi đang xem" day={dayShort} period={f.date ? dayShort(f.date) : per[1]}
        early={!past && !future && tot.ate + tot.skip + tot.walk === 0} onOpen={openOdd} />

      {/* 3. số chính · mỗi ô 4 tầng: tên → số → 1 dòng chi tiết → trạng thái + so với kỳ trước (câu giải thích dài nằm ở title) */}
      <div className={'rkpis tm-kps ' + (future ? 'n3' : 'tm-k5')}>
        <div className="rkpi tm-kp hero" title={`Số suất nhân viên trong nhóm đã đăng ký${!future ? ` · đăng ký bất thường = đăng ký sau giờ chốt sổ ${CUTOFF}, chỉ Bánh ngọt` : ''}`}>
          <small className="tm-kt">Suất đã đăng ký{oneDay ? '' : ` · ${rep.days.length} ngày`}</small>
          <b className="tm-kn">{tot.reg}</b>
          <span className="tm-kc"><i className="k main" />Chính {tot.main}<i className="k banh" />Bánh {tot.banh}{!future && tot.late > 0 && <><i className="k late" />ĐK bất thường {tot.late}</>}</span>
          <span className="tm-kf">{tot.working > 0 && goalPill(regRate(tot), TARGET.reg)}
            {old && old.working > 0 && tot.working > 0 && <Prev now={regRate(tot)} old={regRate(old)} text={pctText(regRate(old))} good="up" than={than} />}</span></div>
        {future ? <>
          <button className={'rkpi tm-kp' + (tot.miss ? ' warn' : '')} onClick={() => openList('miss')} title="Đi làm theo ca mà chưa đăng ký suất ăn · bấm để xem tên">
            <small className="tm-kt">{ST_NAME.miss}</small>
            <b className="tm-kn">{tot.miss}</b>
            <span className="tm-kc">{tot.miss ? `${rows.filter((p) => p.a.miss).length} người · ${pctText(rateOfKind('miss', tot))} lượt đi làm` : 'Mọi người đi làm đã đăng ký'}</span>
            <span className="tm-kf">{tot.miss > 0 && limitPill('miss')}{tot.miss > 0 && <span className="tm-kgo">Xem tên ›</span>}</span></button>
          {showNext ? <button className={'rkpi tm-kp' + (next.miss ? ' warn' : '')} onClick={() => pickPeriod('n13')} title="Bấm để xem 13 ngày tới">
            <small className="tm-kt">Chưa đăng ký · 13 ngày tới</small>
            <b className="tm-kn">{next.miss}</b>
            <span className="tm-kc">{next.miss ? `${nNext} người · ${next.working} lượt đi làm` : `Đủ cả ${next.working} lượt đi làm`}</span>
            <span className="tm-kf">{next.miss ? <span className="tm-kgo">Xem ›</span> : <Pill ok>Đã đủ</Pill>}</span></button>
            : <div className="rkpi tm-kp"><small className="tm-kt">Người chưa đăng ký đủ</small><b className="tm-kn">{rows.filter((p) => p.a.miss).length}</b><span className="tm-kc">trong {rows.length} người của nhóm</span></div>}
        </> : <>
          <div className="rkpi tm-kp s-ate" title="Tỉ lệ đã ăn = đã ăn / suất đã đăng ký đã qua giờ ăn (chưa tính suất hôm nay chưa nhận)">
            <small className="tm-kt">Tỉ lệ đã ăn</small>
            <b className="tm-kn">{tot.ate + tot.skip ? pctText(ateRate1(tot)) : '–'}</b>
            <span className="tm-kc">{tot.ate + tot.skip ? `${tot.ate} / ${tot.ate + tot.skip} suất đã đăng ký` : 'Chưa có suất nào qua giờ ăn'}{tot.wait > 0 && ` · ${tot.wait} chưa nhận`}</span>
            <span className="tm-kf">{tot.ate + tot.skip > 0 && goalPill(ateRate1(tot), TARGET.ate)}
              {old && old.ate + old.skip > 0 && tot.ate + tot.skip > 0 && <Prev now={ateRate1(tot)} old={ateRate1(old)} text={pctText(ateRate1(old))} good="up" than={than} />}</span></div>
          <button className="rkpi tm-kp s-skip" onClick={() => openList('skip')} title="Đăng ký rồi không ăn: bếp đã nấu nhưng bỏ phí · bấm để xem tên">
            <small className="tm-kt">{ST_NAME.skip}</small>
            <b className="tm-kn">{tot.skip}</b>
            <span className="tm-kc">{tot.skip ? `${pctText(rateOfKind('skip', tot))} suất đã đăng ký · bỏ phí` : 'Không có suất nào bị bỏ'}</span>
            <span className="tm-kf">{tot.skip > 0 && limitPill('skip')}{old && <Prev now={tot.skip} old={old.skip} text={`${old.skip}`} good="down" than={than} />}</span></button>
          <button className={'rkpi tm-kp s-walk' + (tot.walk ? ' tm-danger' : '')} onClick={() => openList('walk')} title="Ăn mà không đăng ký: chỉ được phát Bánh ngọt, bếp không chuẩn bị phần này nên dễ thiếu bánh cho người đã đăng ký · bấm để xem tên">
            <small className="tm-kt">{ST_NAME.walk}</small>
            <b className="tm-kn">{tot.walk}</b>
            <span className="tm-kc">{tot.walk ? `${pctText(rateOfKind('walk', tot))} lượt đi làm · nhận Bánh ngọt` : 'Không có ai'}</span>
            <span className="tm-kf">{tot.walk > 0 && limitPill('walk')}{old && <Prev now={tot.walk} old={old.walk} text={`${old.walk}`} good="down" than={than} />}</span></button>
          <button className={'rkpi tm-kp' + (next.miss ? ' warn' : '')} onClick={() => pickPeriod('n13')} title="Bấm để xem 13 ngày tới">
            <small className="tm-kt">Chưa đăng ký · 13 ngày tới</small>
            <b className="tm-kn">{next.miss}</b>
            <span className="tm-kc">{next.miss ? `${nNext} người · ${next.working} lượt đi làm` : `Đủ cả ${next.working} lượt đi làm`}</span>
            <span className="tm-kf">{next.miss ? <span className="tm-kgo">Xem ›</span> : <Pill ok>Đã đủ</Pill>}</span></button>
        </>}
      </div>

      {/* 4. biểu đồ + suất bỏ theo người + món | bảng nhân viên */}
      <div className="ov-two">
        <div className="rcard ov-sum tm-chart">
          <div className="ov-head">
            <h3>Theo {chartDim === 'date' ? 'ngày' : 'giờ ăn'}<small>{future ? 'số trên cột = đã đăng ký + chưa đăng ký' : 'số trên cột = đã đăng ký + không ĐK mà ăn'} · bấm cột để lọc</small></h3>
            <div className="ov-leg r">{stack.filter((x) => x !== 'wait' || tot.wait > 0).map((x) => <span key={x}><i className={'k ' + x} />{ST_NAME[x]}</span>)}
              <span title="Nền cam = tỉ lệ không ăn / không ĐK mà ăn (ngày tới: chưa ĐK) cao hơn hẳn mức chung của biểu đồ, không phải do ngẫu nhiên. Rê chuột vào cột để xem lý do"><i className="k flag" />{future ? 'Nhiều người chưa ĐK' : (chartDim === 'date' ? 'Ngày' : 'Giờ') + ' bất thường'}</span></div>
          </div>
          {series.length ? <Bars nums="all" flag={future ? ['miss'] : ['skip', 'walk']} total="Đã đăng ký" rows={series} stack={stack} side={side} sel={f[chartDim]} onPick={(v) => toggle(chartDim, v)} name={`Số suất của nhóm theo ${chartDim === 'date' ? 'ngày' : 'giờ ăn'}`} />
            : <div className="empty">Không có số liệu</div>}
          {/* ai bỏ thì xem ở bảng nhân viên bên phải; ở đây chỉ vài thẻ ngày / giờ / ca nên nhóm đông bao nhiêu cũng gọn. Món bị bỏ là chuyện của bếp → màn công ty */}
          <WhenPeak meals={meals} kind={pieKind} slots={rep.slots} day={dayShort} onOpen={(init) => setWhenAt({ init })} />
        </div>

        <div className="rcard tm-people">
          <div className="ov-head">
            <h3>Nhân viên trong nhóm<small>người cần nhắc xếp trên · bấm 1 dòng để xem chi tiết</small></h3>
            <small className="ov-when r">{oneDay ? when : <>Cộng {rep.days.length} ngày · {when}</>}</small>
          </div>
          <div className="rtw"><table className="rtbl grid ov-tbl tm-tbl">
            <thead><tr><th className="l">Nhân viên</th>
              {future ? <><th className="gs">Lượt làm</th><th>Đăng ký</th><th>Chưa ĐK</th></> : <><th className="gs">Đăng ký</th><th className="dkbt-h" title={`Đăng ký sau giờ chốt sổ ${CUTOFF}: vẫn được ăn nhưng chỉ Bánh ngọt`}>ĐK bất thường<small className="ov-sub">sau {CUTOFF}</small></th><th>Đã ăn</th><th className="tm-skc">Không ăn<small className="ov-sub">ĐK mà không ăn</small></th>{tot.wait > 0 && <th>Chưa nhận</th>}<th className="gs tm-wkh">Không ĐK mà ăn<small className="ov-sub">dễ thiếu suất</small></th></>}
              <th className="gs">{future ? 'Tỉ lệ chưa ĐK' : 'Tỉ lệ bỏ'}<small className="ov-sub">tối đa {LIMIT[rateKind]}%</small></th>
              {showNext && <th className="gs">13 ngày tới<small className="ov-sub">lượt chưa ĐK</small></th>}</tr></thead>
            <tbody>
              {list.map((p, i) => { const x = rank.get(p.code); return <tr key={p.code} className={allRows || i < TOP ? '' : 'ov-rest'} onClick={() => openPerson(p)} title="Bấm để xem chi tiết">
                <td className="l who"><button className="ov-pick"><b>{p.name}</b></button><small>{p.code} · {p.shiftName}</small>
                  {x && <span className="tm-tags">{x.items.map((it) => <em key={it.kind} className={it.high || it.danger ? 'hi' : ''}>{ODD_KINDS[it.kind][0]}</em>)}</span>}</td>
                <Cells a={p.a} n13={nextMiss(p)} hot={x?.items.some((it) => it.kind === rateKind)} />
              </tr>; })}
              {!rows.length && <tr><td colSpan="10" className="l"><div className="empty">Không có nhân viên nào khớp bộ lọc.</div></td></tr>}
            </tbody>
            {rows.length > 1 && <tfoot><tr><td className="l">Tổng<small>cả {rows.length} người</small></td><Cells a={tot} n13={next.miss} /></tr></tfoot>}
          </table></div>
          {rows.length > TOP && <div className="ov-more">{allRows ? `Tất cả ${rows.length} người` : `${TOP} người đầu trong ${rows.length}`}<button onClick={() => setAllRows(!allRows)}>{allRows ? 'Thu gọn' : 'Xem tất cả'}</button></div>}
        </div>
      </div>
      </div>{/* hết phần 1 màn hình */}

      {/* 4b. tổng hợp theo ca */}
      <div className="rcard tm-shift">
        <div className="ov-head">
          <h3>Tổng hợp theo ca<small>{byShift.length > 1 ? 'bấm 1 dòng để lọc cả trang theo ca đó' : 'nhóm chỉ có 1 ca'}</small></h3>
          <small className="ov-when r">{oneDay ? when : <>Cộng {rep.days.length} ngày · {when}</>}</small>
        </div>
        <div className="rtw"><table className="rtbl grid ov-tbl">
          <thead>
            <tr><th rowSpan="2" className="l">Ca · giờ ăn</th><th rowSpan="2" className="gs">Người</th>
              <th colSpan="2" className="grp gs">Lượt đi làm</th><th colSpan={future ? 3 : 4} className="grp gs gl">Suất đăng ký</th>
              {!future && <th colSpan={shiftTot.wait > 0 ? 4 : 3} className="grp gs">Trong số đăng ký</th>}
              <th colSpan={future ? 1 : 2} className="grp gs">Tỉ lệ</th></tr>
            <tr><th className="gs">Theo ca</th><th>Chưa ĐK</th><th className="gs gl">Chính</th><th className="gl">Bánh</th><th className="gl">Tổng</th>{!future && <th className="gl dkbt-h" title={`Đăng ký sau giờ chốt sổ ${CUTOFF}: vẫn được ăn nhưng chỉ Bánh ngọt`}>Bất thường<small className="ov-sub">ĐK sau {CUTOFF}</small></th>}
              {!future && <><th className="gs">Đã ăn</th><th className="tm-skc">Không ăn<small className="ov-sub">tối đa {LIMIT.skip}%</small></th>{shiftTot.wait > 0 && <th>Chưa nhận</th>}<th className="gs tm-wkh">Không ĐK mà ăn<small className="ov-sub">dễ thiếu suất · tối đa {LIMIT.walk}%</small></th></>}
              <th className="gs">Đăng ký<small className="ov-sub">mục tiêu {TARGET.reg}%</small></th>{!future && <th className="gs">Đã ăn<small className="ov-sub">mục tiêu {TARGET.ate}%</small></th>}</tr>
          </thead>
          <tbody>
            {byShift.map((x) => <tr key={x.k} className={f.shift === x.k ? 'on' : f.shift ? 'tm-dim' : ''} onClick={byShift.length > 1 ? () => toggle('shift', x.k) : undefined}
              title={byShift.length > 1 ? (f.shift === x.k ? 'Bấm để bỏ lọc ca' : 'Bấm để lọc theo ca này') : undefined}>
              <td className="l"><b>{x.name}</b><small>{[...x.slots].map((k) => slotOf[k]?.time).filter(Boolean).sort().join(' · ')}</small></td>
              <ShiftCells a={x.a} people={x.a.codes.size} /></tr>)}
            {!byShift.length && <tr><td colSpan="14" className="l"><div className="empty">Không có số liệu</div></td></tr>}
          </tbody>
          {byShift.length > 1 && <tfoot><tr><td className="l">Tổng<small>{byShift.length} ca</small></td><ShiftCells a={shiftTot} people={shiftTot.people} /></tr></tfoot>}
        </table></div>
      </div>

      {/* 5. nhắc nhở có hiệu quả không: xu hướng 8 tuần | ai tốt lên, ai xấu đi so với kỳ trước */}
      <div className="tm-two">
        <div className="rcard tm-trend">
          <div className="ov-head">
            <h3>Xu hướng 8 tuần<small>tỉ lệ từng tuần · vạch đứt = mức tối đa · nhắc có hiệu quả thì đường đi xuống</small></h3>
            <small className="ov-when r">{where}</small>
          </div>
          {!weeks ? <Loading kind="stats" text="Đang tải số liệu…" /> : !weeks.length ? <div className="empty">Không có số liệu</div>
            : <TeamTrend weeks={weeks} kinds={['skip', 'miss']} names={{ skip: 'Đăng ký mà không ăn', miss: 'Đi làm mà chưa đăng ký' }} />}
        </div>
        <div className="rcard tm-change">
          <div className="ov-head">
            <h3>Ai tốt lên, ai xấu đi<small>{ch ? `${per[1]} so với ${than} · đổi từ ${CHANGE_MIN} lần trở lên · bấm tên để xem chi tiết` : 'so với kỳ trước cùng số ngày'}</small></h3>
          </div>
          {!ch ? <div className="tm-ch-none">{f.date ? <>Đang xem 1 ngày nên chưa so được.<button className="btn sm" onClick={() => setF({ ...f, date: '' })}>Bỏ lọc ngày</button></>
            : <>Chỉ so được khi xem các ngày đã qua (7 ngày, 30 ngày hoặc tự chọn).<button className="btn sm" onClick={() => pickPeriod('p7')}>Xem 7 ngày qua</button></>}</div>
            : <div className="tm-ch">{[['worse', 'Xấu đi', '▲'], ['better', 'Tốt lên', '▼']].map(([k, title, arrow]) => <section key={k} className={'tm-ch-' + k}>
              <h4>{title}<small>{ch[k].length} người</small></h4>
              {!ch[k].length ? <p className="tm-ch-empty">Không có ai</p> : <ul>{ch[k].slice(0, CH_TOP).map((x) => <li key={x.p.code}>
                <button onClick={() => setWho(x.p.code)} title={`${x.p.code} · ${x.p.shiftName} · bấm để xem chi tiết`}>
                  <b>{x.p.name}</b><span>{SHORT[x.kind]} {x.old} → {x.now}</span><em>{arrow} {Math.abs(x.d)}</em></button></li>)}</ul>}
              {ch[k].length > CH_TOP && <p className="tm-ch-empty">và {ch[k].length - CH_TOP} người nữa</p>}
            </section>)}</div>}
        </div>
      </div>

      {/* 5. danh sách đầy đủ + lịch từng ngày: cuộn xuống */}
      <PeopleList persons={persons} tot={tot} future={future} oneDay={oneDay} slotOf={slotOf} day={dayShort} where={where} when={when} cmd={cmd} cal onPick={openPerson} />
      {whenAt && <SkipWhen key={JSON.stringify(whenAt.init)} name="Cả nhóm" kind={pieKind} init={whenAt.init} avg={limitAvg} avgName={REF} rates={false}
        slots={rep.slots} day={dayShort} scope={when} meals={meals} onClose={closeWhen} onFilter={null} />}
      {whoRow && <PersonDetail p={whoRow} when={f.date ? dayShort(f.date) : when} future={future} judge={vsLimit} refShort="mức tối đa" refGood="mục tiêu" over={1}
        hist={hist} keep={keep} next={teamOf(rep.next, [who]).find((x) => x.code === who)?.meals || null} slotOf={slotOf} day={dayShort} onClose={closeDetail} />}
    </div>
  </>;
}
