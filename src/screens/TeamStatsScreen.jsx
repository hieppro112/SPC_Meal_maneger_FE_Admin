import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import { Kpi, MainBanh } from '../components/Kpi';
import ScopeSwitch from '../components/ScopeSwitch';
import { otsText } from '../utils/mealSlots';
import Bars from '../components/Bars';
import SkipWhen from '../components/SkipWhen';
import WhenPeak from '../components/WhenPeak';
import TeamTrend from '../components/TeamTrend';
import PersonDetail from '../components/PersonDetail';
import PeopleList from '../components/PeopleList';

const CELL_TAB = ['miss', 'offReg', 'late', 'skip', 'wait', 'walk'];   // ô số có tab riêng ở bảng nhân viên
const CELL_SORT = ['working', 'main', 'banh', 'reg', 'ate'];                 // ô số không có tab riêng → tab Tất cả, xếp theo cột này
import { ST_NAME, byName, nz, blank, addMeal, sumOf, pct1, pctText } from '../utils/mealStats';
import { NO_FILTER, TARGET, match, teamOf, sumPeople, ofKind, rateOfKind, over, vsLimit, remindOf, weeksOf, MIN_DAY, MAX_DAY, WIN, fixRange } from '../utils/teamStats';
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
 *  5. Nhắc nhở có hiệu quả không: xu hướng 8 tuần (TeamTrend)
 * Bố cục: phần 1–4 nằm vừa MỘT màn hình (.ov-one), bảng nhân viên dài thì cuộn trong khung (tiêu đề + dòng Tổng đứng yên);
 * danh sách đầy đủ có lịch từng ngày ở dưới (PeopleList). Đăng ký vẫn làm ở màn "Đăng ký cho nhân viên".
 */

/** Khoảng thời gian: [khóa, nhãn, từ, đến] — số ngày so với hôm nay.
 *  Thanh thời gian chỉ còn: khung 14 ngày (win, mặc định) + ô tự chọn từ ngày → đến ngày.
 *  Các khoảng còn lại chỉ dùng khi bấm ô số (vd. "Chưa đăng ký · 13 ngày tới") */
const PERIODS = [
  ['win', '14 ngày (6 ngày trước · hôm nay · 7 ngày sau)', WIN[0], WIN[1]],
  ['p7', '7 ngày qua', -7, -1], ['today', 'Hôm nay', 0, 0], ['n7', '7 ngày tới', 1, 7], ['n13', '13 ngày tới', 1, 13],
];
/** ngày tới (chưa ai ăn): cột chồng theo số đăng ký, giống khi xem riêng các ngày tới */
const FUT_STACK = ['main', 'banh', 'miss'], PAST_STACK = ['ateOn', 'lateAte', 'skip', 'wait', 'walk'];
const offsetOf = (k) => Math.round((fromKey(k) - today()) / 864e5);
const keyAt = (n) => keyOf(addDays(today(), n));
/** [khóa, nhãn, từ, đến] của khoảng đang xem: có sẵn (PERIODS) hoặc tự chọn (range = { from, to } dạng yyyy-mm-dd) */
const spanOf = (period, range) => (period !== 'custom' ? PERIODS.find((x) => x[0] === period)
  : ['custom', range.from === range.to ? dayLabel(fromKey(range.from)) : `${ddmm(fromKey(range.from))} → ${ddmm(fromKey(range.to))}`, offsetOf(range.from), offsetOf(range.to)]);
/** Xu hướng: 8 tuần (thứ 2 → chủ nhật) đã qua, tính cả tuần này nếu đã có ngày xong → số ngày so với hôm nay */
const trendFrom = () => { const back = (today().getDay() + 6) % 7; return back ? -back - 49 : -56; };

/** Tỉ lệ đăng ký = lượt có OT ĐÃ đăng ký ăn / lượt có OT · tỉ lệ ăn = đã ăn / (đã ăn + không ăn), không tính suất chưa nhận */
const regRate = (a) => pct1(a.working - a.miss, a.working);
const ateRate1 = (a) => pct1(a.ate, a.ate + a.skip);


export default function TeamStatsScreen({ user, slot, onBack, onScope, toast }) {
  const [period, setPeriod] = useState('win');
  const [range, setRange] = useState(null);          // khoảng tự chọn { from, to } (yyyy-mm-dd) khi period = 'custom'
  const [draft, setDraft] = useState(null);          // 2 ô ngày đang gõ / chọn, chưa áp dụng { from, to }
  const timer = useRef(0);
  const [rep, setRep] = useState(null);              // kèm rep.period, rep.codes (người trong nhóm), rep.next (13 ngày tới)
  const [f, setF] = useState(NO_FILTER);
  const [q, setQ] = useState('');                    // tìm tên / MSNV: lọc cả trang
  const [who, setWho] = useState('');                // MSNV đang mở popup chi tiết nhân viên ('' = đóng)
  const [hist, setHist] = useState(null);            // 28 ngày đã qua, tải khi mở popup chi tiết lần đầu
  const [cmd, setCmd] = useState(null);              // lệnh cho danh sách nhân viên: { tab, q }
  const [hit, setHit] = useState(null);              // ô số vừa bấm ở bảng theo ca (tô nổi để biết bảng nhân viên đang lọc theo ô nào)
  const [busy, setBusy] = useState(false);
  const [trendRep, setTrendRep] = useState(null);   // số liệu 8 tuần qua (không đổi theo khoảng thời gian đang xem)
  const [whenAt, setWhenAt] = useState(null);        // hộp ngày / giờ / ca của cả nhóm đang mở: { init } (init = thẻ chọn sẵn, null = chưa chọn)
  const closeWhen = useCallback(() => setWhenAt(null), []);
  const closeDetail = useCallback(() => setWho(''), []);

  const last = useRef(0);                            // chỉ nhận kết quả của lần tải mới nhất
  const load = useCallback(() => {
    const [, label, from, to] = spanOf(period, range), n = ++last.current;
    setBusy(true);
    return Promise.all([api.getTeam(user.code), api.getReport(user.code, from, to), period === 'n13' ? null : api.getReport(user.code, 1, 13)])
      .then(([team, r, next]) => {
        if (n !== last.current) return;
        setRep({ ...r, period, label, codes: team.map((m) => m.code) /* cả nhóm, gồm chính người đang đăng nhập */, next: (next || r).people });
        setHist(null);
      })
      .catch((e) => toast(e.message, 'bad')).finally(() => { if (n === last.current) setBusy(false); });
  }, [user.code, period, range, toast]);
  useEffect(() => { load(); }, [load]);
  /* 2 ô ngày luôn hiện đúng khoảng đang xem (kể cả khi bấm nút có sẵn) */
  useEffect(() => { if (rep) setDraft({ from: rep.days[0].date, to: rep.days[rep.days.length - 1].date }); }, [rep]);
  useEffect(() => () => clearTimeout(timer.current), []);
  /* xu hướng 8 tuần (đã bỏ dải 15 ngày → không tải thêm khoảng -7 → 7 nữa) */
  const loadTrend = useCallback(() => api.getReport(user.code, trendFrom(), -1)
    .then(setTrendRep).catch((e) => toast(e.message, 'bad')), [user.code, toast]);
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
    return { next: nx.tot, nextOf: Object.fromEntries(nx.rows.map((p) => [p.code, p.a])) };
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

  const pickPeriod = (k) => { setHit(null); setPeriod(k); setF((x) => ({ ...x, date: '' })); };
  /* gõ / chọn ngày: chờ 0,5 giây sau lần đổi cuối rồi mới áp dụng (gõ dở năm "0202" thì chưa tải) */
  const editDay = (moved, v) => {
    const d = { ...draft, [moved]: v }, lo = keyAt(MIN_DAY), hi = keyAt(MAX_DAY), ok = (k) => k && k >= lo && k <= hi;
    setDraft(d);
    clearTimeout(timer.current);
    if (!ok(d.from) || !ok(d.to)) return;
    timer.current = setTimeout(() => { const [a, b] = fixRange(offsetOf(d.from), offsetOf(d.to), moved); setRange({ from: keyAt(a), to: keyAt(b) }); setPeriod('custom'); setF((x) => ({ ...x, date: '' })); }, 500);
  };
  const toggle = (dim, v) => { setHit(null); setF((x) => ({ ...x, [dim]: x[dim] === v ? '' : v })); };
  /* bấm 1 ngày trên dải: thuộc khoảng đang xem → lọc / bỏ lọc ngày đó · ngoài khoảng → chuyển sang 7 ngày qua / hôm nay / 7 ngày tới rồi lọc ngày đó */
  const pickDay = (d) => {
    setHit(null);
    if (rep.days.length > 1 && rep.days.some((x) => x.date === d.date)) { toggle('date', d.date); return; }
    const k = d.isToday ? 'today' : d.isPast ? 'p7' : 'n7';
    setPeriod(k); setF((x) => ({ ...x, date: k === 'today' ? '' : d.date }));
  };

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
  const isFut = (d) => !d.isPast && !d.isToday;
  const mixed = !future && rep.days.some(isFut);   // khung trộn ngày đã qua / hôm nay với ngày tới (vd. 14 ngày)
  const oneDay = !multi || !!f.date;
  const day = oneDay ? rep.days.find((d) => d.date === f.date) || rep.days[0] : null;
  const slotOf = Object.fromEntries(rep.slots.map((s) => [s.key, s]));
  const dayOf = Object.fromEntries(rep.days.map((d) => [d.date, d]));
  const dayShort = (k) => { const d = fromKey(k); return `${WD[d.getDay()]} ${ddmm(d)}`; };
  const when = day ? dayLabel(fromKey(day.date)) : `${dayShort(rep.days[0].date)} → ${dayShort(rep.days[rep.days.length - 1].date)}`;

  const { team, rows, tot, odd, persons, meals, shifts, slots } = calc;
  const { next, nextOf } = extra;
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
      const d = chartDim === 'date' && fromKey(k), s = slotOf[k], dd = d && dayOf[k];
      return { k, ...g.get(k), l1: d ? WD[d.getDay()] : s.time, l2: d ? ddmm(d) : s.shiftName.replace('Ca ', ''),
        title: d ? `${dayLabel(d)} · ${dd.dish}` : `${s.time} · ${s.shiftName} · ${otsText(s.ots)}`,
        today: !!dd?.isToday, ...(mixed && dd && isFut(dd) && { stack: FUT_STACK }) };
    });
  })();
  /* CỘT CHỒNG 1 cột / ngày (không có cột hẹp bên cạnh):
   *  đã qua / hôm nay: đã ăn (ĐK đúng hạn) · đăng ký bất thường đã ăn · không ăn · chưa nhận (= đăng ký) + không ĐK mà ăn ở trên cùng → số trên cột = số suất có tên trong ngày
   *  ngày tới: Chính · Bánh (= đăng ký) + có OT mà chưa ĐK ở trên cùng → số trên cột = lượt có OT (+ không OT mà ĐK)
   *  khung trộn (14 ngày): mỗi cột theo loại ngày của nó (row.stack) */
  const stack = future ? FUT_STACK : PAST_STACK, side = '';
  const legend = mixed ? [...PAST_STACK, ...FUT_STACK] : stack;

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
  const SkipCell = ({ a, rate, t = {} }) => {
    const r = rateOfKind('skip', a), hi = over('skip', a);
    return <td {...t} className={'tm-skc' + (a.skip ? '' : ' z') + (t.className || '')} title={a.skip ? `${a.skip} suất đăng ký mà không ăn · ${pctText(r)} số suất` : undefined}>
      {a.skip ? <><span className={'tm-skp' + (hi ? ' hi' : '')}>{a.skip}</span>{rate && <small>{pctText(r)}</small>}</> : '–'}</td>;
  };
  /* ô "không ĐK mà ăn": nguy hiểm nhất (chỉ được phát Bánh ngọt, bếp không nấu phần này → dễ thiếu bánh cho người đã đăng ký) → số đỏ; vượt mức tối đa → to hơn */
  const WalkCell = ({ a, rate, cls = '', t = {} }) => {
    const r = rateOfKind('walk', a), hi = over('walk', a);
    return <td {...t} className={'tm-wkc ' + cls + (a.walk ? '' : ' z') + (t.className || '')} title={a.walk ? `${a.walk} suất ăn mà không đăng ký · nhận Bánh ngọt, bếp không chuẩn bị nên dễ thiếu bánh · ${pctText(r)} lượt có OT` : undefined}>
      {a.walk ? <><span className={'tm-wkp' + (hi ? ' hi' : '')}>{a.walk}</span>{rate && <small>{pctText(r)}</small>}</> : '–'}</td>;
  };
  /* ô tỉ lệ: chưa đạt mục tiêu → cam */
  const RateCell = ({ v, of, target }) => <td className={'gs' + (!of ? ' z' : v < target ? ' tm-up' : ' tm-ok')}>{of ? <b>{pctText(v)}</b> : '–'}</td>;
  /* bấm 1 ô số của bảng theo ca → bảng nhân viên dưới cùng chỉ hiện người của ca đó, đúng loại ô (giống báo cáo công ty)
   * cột có tab riêng (chưa ĐK, bất thường, không ăn…) → mở tab đó · cột còn lại → tab Tất cả, xếp theo cột đó · bấm lại ô đang chọn = bỏ */
  const goCell = (x, k, id) => {
    if (hit === id) { setHit(null); setCmd({ tab: 'all' }); return; }
    setHit(id);
    if (x && f.shift && f.shift !== x.k) setF((o) => ({ ...o, shift: '' }));   // đang lọc cả trang theo ca khác → bỏ để thấy người của ca này
    setCmd({ tab: CELL_TAB.includes(k) ? k : 'all', sort: CELL_SORT.includes(k) ? k : null, flt: { shift: x ? x.name : '' } });
    setTimeout(() => document.getElementById('ov-list')?.scrollIntoView?.({ behavior: 'smooth' }), 60);
  };
  /* thuộc tính cho 1 ô số bấm được: x = dòng ca (null = dòng Tổng) · k = cột */
  const tap = (x, a, k, cls = '') => {
    const n = k === 'ppl' ? a.codes?.size || a.people : a[k], on = n > 0, id = (x ? x.k : '*') + '#' + k, lit = on && hit === id;
    return { className: cls + (on ? ' tt-go' : '') + (lit ? ' tt-hit' : ''), ...(on && { role: 'button', tabIndex: 0, 'aria-pressed': lit, title: lit ? 'Đang lọc bảng nhân viên theo ô này · bấm lại để bỏ' : 'Bấm để xem những người này ở bảng nhân viên',
      onClick: (e) => { e.stopPropagation(); goCell(x, k, id); }, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); goCell(x, k, id); } } }) };
  };
  const ShiftCells = ({ a, people, x }) => <>
    <td {...tap(x, { people }, 'ppl', 'gs')}>{nz(people)}</td><td className="gs" title={f.slot ? 'Đang lọc theo giờ ăn: chỉ người có OT mới có giờ ăn nên không đếm lượt đi làm' : 'Số lượt đi làm theo lịch ca (tính cả người không có OT)'}>{f.slot ? '–' : nz(a.duty)}</td>
    <td {...tap(x, a, 'working', 'gs')}>{nz(a.working)}</td><td {...tap(x, a, 'miss', a.miss ? 'w' : 'z')}>{nz(a.miss)}</td>{shiftTot.offReg > 0 && <td {...tap(x, a, 'offReg', a.offReg ? '' : 'z')}>{nz(a.offReg)}</td>}
    <td {...tap(x, a, 'main', 'gs gl')}>{nz(a.main)}</td><td {...tap(x, a, 'banh', 'gl')}>{nz(a.banh)}</td><td {...tap(x, a, 'reg', 'b gl')}>{nz(a.reg)}</td>{!future && <td {...tap(x, a, 'late', 'gl' + (a.late ? ' dkbt-n' : ' z'))}>{nz(a.late)}</td>}
    {!future && <><td {...tap(x, a, 'ate', 'gs')}>{nz(a.ate)}</td><SkipCell a={a} rate t={tap(x, a, 'skip')} />{shiftTot.wait > 0 && <td {...tap(x, a, 'wait', a.wait ? '' : 'z')}>{nz(a.wait)}</td>}<WalkCell a={a} rate cls="gs" t={tap(x, a, 'walk')} /></>}
    <RateCell v={regRate(a)} of={a.working} target={TARGET.reg} />
    {!future && <RateCell v={ateRate1(a)} of={a.ate + a.skip} target={TARGET.ate} />}
  </>;

  /* ---- suất bỏ (ngày tới: lượt chưa đăng ký) hay rơi vào ngày / giờ / ca nào ---- */
  const pieKind = future ? 'miss' : 'skip';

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
  const openOdd = (x) => setWho(x.v);


  /* ô "đăng ký bất thường" (đăng ký sau giờ chốt sổ, chỉ Bánh ngọt): số xanh dương, rê chuột xem ngày + giờ đăng ký */
  const LateCell = ({ a }) => {
    const at = (a.list || []).filter((m) => m.choice && m.late).map((m) => `${dayShort(m.date)} lúc ${m.late}`);
    return <td className={'rg-bt ' + (a.late ? 'dkbt-n' : 'z')} title={a.late ? `${a.late} suất đăng ký sau giờ chốt sổ (${CUTOFF} ngày hôm trước) (chỉ Bánh ngọt)${at.length ? ': ' + at.join(', ') : ''}` : undefined}>{nz(a.late)}</td>;
  };
  /* các ô số của 1 dòng bảng nhân viên (dùng cho cả dòng Tổng) */
  const Cells = ({ a, n13, hot }) => {
    const of = ofKind(rateKind, a);
    return <>
      {future ? <><td className="gs">{nz(a.working)}</td><td>{nz(a.reg)}</td><td className={a.miss ? 'w' : 'z'}>{nz(a.miss)}</td></>
        /* đăng ký = hợp lệ (trước giờ chốt) + bất thường (sau giờ chốt) */
        : <><td className={'gs rg-ok' + (a.reg - a.late ? '' : ' z')}>{nz(a.reg - a.late)}</td><LateCell a={a} /><td className="b">{nz(a.reg)}</td><td className="gs">{nz(a.ate)}</td><SkipCell a={a} />{tot.wait > 0 && <td className={a.wait ? '' : 'z'}>{nz(a.wait)}</td>}<WalkCell a={a} cls="gs" /></>}
      <td className={'gs' + (of && a[rateKind] ? '' : ' z') + (hot ? ' tm-up' : '')}>{of && a[rateKind] ? <b>{pctText(pct1(a[rateKind], of))}</b> : '–'}</td>
      {showNext && <td className={'gs ' + (n13 ? 'w' : 'z')}>{nz(n13)}</td>}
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
        <div className="seg tm-seg" role="group" aria-label="Thời gian">
          <button aria-pressed={period === 'win'} title={PERIODS[0][1]} onClick={() => pickPeriod('win')}>14 ngày</button>
        </div>
        {draft && <div className={'tm-range' + (period !== 'win' ? ' on' : '')} role="group" aria-label="Từ ngày đến ngày" title={`Tự chọn mốc thời gian: trong ${-MIN_DAY} ngày qua đến ${MAX_DAY} ngày tới`}>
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
        <p className="ov-note r" title={when}>{day && <><b>{when}</b> · {day.dish} · </>}{rows.length} người · cập nhật {rep.generatedAt.split(' · ')[0]}
          {future && ' · còn thay đổi'}</p>
      </div>

      {/* 1b. dải 15 ngày: 7 ngày qua · hôm nay · 7 ngày tới, bấm 1 ngày để xem riêng */}
      {/* đã bỏ dải 15 ngày (7 ngày qua · hôm nay · 7 ngày tới) */}

      {/* 2. ai cần nhắc: tối đa 3 người */}
      {/* đã bỏ ô "Cần chú ý" */}

      {/* 3. số chính · mỗi ô 4 tầng: tên → số → 1 dòng chi tiết → trạng thái + so với kỳ trước (câu giải thích dài nằm ở title) */}
      <div className={'rkpis tm-kps ' + (future ? 'n3' : 'tm-k5')}>
        <Kpi cls="ck-reg" ic={I.menu} t={`Đã đăng ký${oneDay ? '' : ` · ${rep.days.length} ngày`}`} n={<MainBanh main={tot.main} banh={tot.banh} late={future ? null : tot.late} />}
          title={`Số suất nhân viên trong nhóm đã đăng ký${!future ? ` · đăng ký bất thường = đăng ký sau giờ chốt sổ (${CUTOFF} ngày hôm trước), chỉ Bánh ngọt` : ''}`}
          foot={future ? 'Số đăng ký còn thay đổi' : <span className="ck-note">ĐK bất thường đã tính trong số Bánh</span>} />
        {future ? <>
          <button className={'rkpi tm-kp' + (tot.miss ? ' warn' : '')} onClick={() => openList('miss')} title="Có OT mà chưa đăng ký suất ăn · bấm để xem tên">
            <small className="tm-kt"><Icon d={I.alert} size={16} />{ST_NAME.miss}</small>
            <b className="tm-kn">{tot.miss}</b>
            <span className="tm-kc">{tot.miss ? `${rows.filter((p) => p.a.miss).length} người · ${pctText(rateOfKind('miss', tot))} lượt có OT` : 'Mọi người có OT đã đăng ký ăn'}</span></button>
          {showNext ? <button className={'rkpi tm-kp' + (next.miss ? ' warn' : '')} onClick={() => pickPeriod('n13')} title="Bấm để xem 13 ngày tới">
            <small className="tm-kt"><Icon d={I.alert} size={16} />Chưa ĐK ăn · 13 ngày tới</small>
            <b className="tm-kn">{next.miss}</b>
            <span className="tm-kc">{next.miss ? `${nNext} người · ${next.working} lượt có OT` : `Đủ cả ${next.working} lượt có OT`}</span></button>
            : <div className="rkpi tm-kp"><small className="tm-kt"><Icon d={I.team} size={16} />Người chưa đăng ký đủ</small><b className="tm-kn">{rows.filter((p) => p.a.miss).length}</b><span className="tm-kc">trong {rows.length} người của nhóm</span></div>}
        </> : <>
          <div className="rkpi tm-kp s-ate" title="Tỉ lệ đã ăn = đã ăn / suất đã đăng ký đã qua giờ ăn (chưa tính suất hôm nay chưa nhận)">
            <small className="tm-kt"><Icon d={I.check} size={16} />Tỉ lệ đã ăn</small>
            <b className="tm-kn">{tot.ate + tot.skip ? pctText(ateRate1(tot)) : '–'}</b>
            <span className="tm-kc">{tot.ate + tot.skip ? `${tot.ate} / ${tot.ate + tot.skip} suất đã đăng ký` : 'Chưa có suất nào qua giờ ăn'}{tot.wait > 0 && ` · ${tot.wait} chưa nhận`}</span></div>
          <button className="rkpi tm-kp s-skip" onClick={() => openList('skip')} title="Đăng ký rồi không ăn: bếp đã nấu nhưng bỏ phí · bấm để xem tên">
            <small className="tm-kt"><Icon d={I.x} size={16} />{ST_NAME.skip}</small>
            <b className="tm-kn">{tot.skip}</b>
            <span className="tm-kc">{tot.skip ? `${pctText(rateOfKind('skip', tot))} suất đã đăng ký · bỏ phí` : 'Không có suất nào bị bỏ'}</span></button>
          <button className={'rkpi tm-kp s-walk' + (tot.walk ? ' tm-danger' : '')} onClick={() => openList('walk')} title="Ăn mà không đăng ký: chỉ được phát Bánh ngọt, bếp không chuẩn bị phần này nên dễ thiếu bánh cho người đã đăng ký · bấm để xem tên">
            <small className="tm-kt"><Icon d={I.alert} size={16} />{ST_NAME.walk}</small>
            <b className="tm-kn">{tot.walk}</b>
            <span className="tm-kc">{tot.walk ? `${pctText(rateOfKind('walk', tot))} lượt có OT · nhận Bánh ngọt` : ''}</span></button>
          <button className={'rkpi tm-kp' + (next.miss ? ' warn' : '')} onClick={() => pickPeriod('n13')} title="Bấm để xem 13 ngày tới">
            <small className="tm-kt"><Icon d={I.alert} size={16} />Chưa ĐK ăn · 13 ngày tới</small>
            <b className="tm-kn">{next.miss}</b>
            <span className="tm-kc">{next.miss ? `${nNext} người · ${next.working} lượt có OT` : `Đủ cả ${next.working} lượt có OT`}</span></button>
        </>}
      </div>

      {/* 4. biểu đồ + suất bỏ theo người + món | bảng nhân viên */}
      <div className="ov-two">
        <div className="rcard ov-sum tm-chart">
          <div className="ov-head">
            <h3>Theo {chartDim === 'date' ? 'ngày' : 'giờ ăn'}<small>{future ? 'số trên cột = đã đăng ký + chưa đăng ký' : mixed ? 'đã qua: đã đăng ký + không ĐK mà ăn · ngày tới: đã đăng ký + chưa đăng ký' : 'số trên cột = đã đăng ký + không ĐK mà ăn'} · bấm cột để lọc</small></h3>
            <div className="ov-leg r">{legend.filter((x) => x !== 'wait' || tot.wait > 0).map((x) => <span key={x}><i className={'k ' + x} />{ST_NAME[x]}</span>)}
              {future && <span title="Nền cam = tỉ lệ chưa đăng ký cao hơn hẳn mức chung của biểu đồ, không phải do ngẫu nhiên. Rê chuột vào cột để xem lý do"><i className="k flag" />Nhiều người chưa ĐK</span>}</div>
          </div>
          {series.length ? <Bars nums="all" flag={future ? ['miss'] : null} total="Đã đăng ký" rows={series} stack={stack} side={side} sel={f[chartDim]} onPick={(v) => toggle(chartDim, v)} name={`Số suất của nhóm theo ${chartDim === 'date' ? 'ngày' : 'giờ ăn'}`} />
            : <div className="empty">Không có số liệu</div>}
          {/* ai bỏ thì xem ở bảng nhân viên bên phải; ở đây chỉ vài thẻ ngày / giờ / ca nên nhóm đông bao nhiêu cũng gọn. Món bị bỏ là chuyện của bếp → màn công ty */}
          <WhenPeak meals={meals} kind={pieKind} slots={rep.slots} day={dayShort} onOpen={(init) => setWhenAt({ init })} />
        </div>

        <div className="rcard tm-people">
          <div className="ov-head">
            <h3>Nhân viên trong nhóm<small>người cần nhắc xếp trên · bấm 1 dòng để xem chi tiết</small></h3>
            <small className="ov-when">{oneDay ? when : <>Cộng {rep.days.length} ngày · {when}</>}</small>
          </div>
          <div className="rtw"><table className="rtbl grid ov-tbl tm-tbl">
            {/* đã qua / hôm nay: tiêu đề 2 tầng, nhóm "Đăng ký" tách Hợp lệ (xanh lá) | Bất thường (xanh dương) | Tổng · ngày tới: 1 tầng */}
            <thead><tr><th rowSpan={future ? 1 : 2} className="l">Nhân viên</th>
              {future ? <><th className="gs">Lượt có OT</th><th>ĐK suất ăn</th><th>Có OT chưa ĐK ăn</th></> : <>
                <th colSpan="3" className="grp gs">Đăng ký suất ăn</th><th colSpan={tot.wait > 0 ? 3 : 2} className="grp gs">Trong số đăng ký</th>
                <th rowSpan="2" className="gs tm-wkh">Không ĐK mà ăn<small className="ov-sub">dễ thiếu suất</small></th></>}
              <th rowSpan={future ? 1 : 2} className="gs">{future ? 'Tỉ lệ chưa ĐK' : 'Tỉ lệ bỏ'}</th>
              {showNext && <th rowSpan={future ? 1 : 2} className="gs">13 ngày tới<small className="ov-sub">có OT chưa ĐK ăn</small></th>}</tr>
              {!future && <tr><th className="gs rg-ok" title={`Đăng ký trước giờ chốt sổ (${CUTOFF} ngày hôm trước)`}>Hợp lệ<small className="ov-sub">trước {CUTOFF}</small></th>
                <th className="rg-bt dkbt-h" title={`Đăng ký sau giờ chốt sổ (${CUTOFF} ngày hôm trước): vẫn được ăn nhưng chỉ Bánh ngọt`}>Bất thường<small className="ov-sub">sau {CUTOFF}</small></th>
                <th title="Tổng đăng ký = Hợp lệ + Bất thường">Tổng</th>
                <th className="gs">Đã ăn</th><th className="tm-skc">Không ăn</th>{tot.wait > 0 && <th>Chưa nhận</th>}</tr>}</thead>
            <tbody>
              {list.map((p) => { const x = rank.get(p.code); return <tr key={p.code} onClick={() => openPerson(p)} title="Bấm để xem chi tiết">
                <td className="l who"><button className="ov-pick"><b>{p.name}</b></button><small>{p.code} · {p.shiftName}</small></td>
                <Cells a={p.a} n13={nextMiss(p)} hot={x?.items.some((it) => it.kind === rateKind)} />
              </tr>; })}
              {!rows.length && <tr><td colSpan="12" className="l"><div className="empty">Không có nhân viên nào khớp bộ lọc.</div></td></tr>}
            </tbody>
            {rows.length > 1 && <tfoot><tr><td className="l">Tổng<small>cả {rows.length} người</small></td><Cells a={tot} n13={next.miss} /></tr></tfoot>}
          </table></div>
        </div>
      </div>
      </div>{/* hết phần 1 màn hình */}

      {/* 4b. tổng hợp theo ca */}
      <div className="rcard tm-shift">
        <div className="ov-head">
          <h3>Tổng hợp theo ca<small>bấm 1 ô số để xem những người đó ở bảng nhân viên{byShift.length > 1 ? ' · bấm tên ca để lọc cả trang' : ''}</small></h3>
          <small className="ov-when">{oneDay ? when : <>Cộng {rep.days.length} ngày · {when}</>}</small>
        </div>
        <div className="rtw"><table className="rtbl grid ov-tbl tm-shtbl">
          <thead>
            <tr><th rowSpan="2" className="l">Ca · giờ ăn</th><th rowSpan="2" className="gs">Nhân viên</th>
              <th rowSpan="2" className="gs" title="Số lượt đi làm theo lịch ca (tính cả người không có OT)">{oneDay ? 'Đi làm' : 'Lượt đi làm'}<small className="ov-sub">theo lịch ca</small></th>
              <th colSpan={shiftTot.offReg > 0 ? 3 : 2} className="grp gs" title="Có đăng ký tăng ca (OT) trong ngày: chỉ người có OT mới có suất ăn">Tăng ca (OT)</th><th colSpan={future ? 3 : 4} className="grp gs gl">Đăng ký suất ăn</th>
              {!future && <th colSpan={shiftTot.wait > 0 ? 4 : 3} className="grp gs">Trong số đăng ký</th>}
              <th colSpan={future ? 1 : 2} className="grp gs">Tỉ lệ</th></tr>
            <tr><th className="gs" title="Có đăng ký tăng ca (OT) trong ngày: chỉ người có OT mới có suất ăn">Có OT</th><th>Có OT<small className="ov-sub">chưa ĐK ăn</small></th>{shiftTot.offReg > 0 && <th title="Hôm đó chưa có lịch tăng ca (OT) nhưng vẫn đăng ký suất ăn">Không OT<small className="ov-sub">mà vẫn ĐK ăn</small></th>}<th className="gs gl">Chính</th><th className="gl">Bánh</th><th className="gl">Tổng</th>{!future && <th className="gl dkbt-h" title={`Đăng ký sau giờ chốt sổ (${CUTOFF} ngày hôm trước): vẫn được ăn nhưng chỉ Bánh ngọt`}>Bất thường<small className="ov-sub">ĐK sau giờ chốt</small></th>}
              {!future && <><th className="gs">Đã ăn</th><th className="tm-skc">Không ăn</th>{shiftTot.wait > 0 && <th>Chưa nhận</th>}<th className="gs tm-wkh">Không ĐK mà ăn<small className="ov-sub">dễ thiếu suất</small></th></>}
              <th className="gs" title="Người có OT đã đăng ký suất ăn / người có OT">ĐK ăn<small className="ov-sub">trên số có OT</small></th>{!future && <th className="gs">Đã ăn</th>}</tr>
          </thead>
          <tbody>
            {byShift.map((x) => <tr key={x.k} className={f.shift === x.k ? 'on' : f.shift ? 'tm-dim' : ''} onClick={byShift.length > 1 ? () => toggle('shift', x.k) : undefined}
              title={byShift.length > 1 ? (f.shift === x.k ? 'Bấm để bỏ lọc ca' : 'Bấm để lọc theo ca này') : undefined}>
              <td className="l"><b>{x.name}</b><small>{[...x.slots].map((k) => slotOf[k]?.time).filter(Boolean).sort().join(' · ')}</small></td>
              <ShiftCells a={x.a} people={x.a.codes.size} x={x} /></tr>)}
            {!byShift.length && <tr><td colSpan="16" className="l"><div className="empty">Không có số liệu</div></td></tr>}
          </tbody>
          {byShift.length > 1 && <tfoot><tr><td className="l">Tổng<small>{byShift.length} ca</small></td><ShiftCells a={shiftTot} people={shiftTot.people} x={null} /></tr></tfoot>}
        </table></div>
      </div>

      {/* 5. nhắc nhở có hiệu quả không: xu hướng 8 tuần */}
      <div className="rcard tm-trend">
        <div className="ov-head">
          <h3>Xu hướng 8 tuần<small>tỉ lệ từng tuần · nhắc có hiệu quả thì đường đi xuống</small></h3>
          <small className="ov-when">{where}</small>
        </div>
        {!weeks ? <Loading kind="stats" text="Đang tải số liệu…" /> : !weeks.length ? <div className="empty">Không có số liệu</div>
          : <TeamTrend weeks={weeks} kinds={['skip', 'walk', 'miss']} names={{ skip: 'Đăng ký mà không ăn', walk: 'Không đăng ký mà ăn', miss: 'Có OT mà chưa đăng ký ăn' }} />}
      </div>

      {/* 5. danh sách đầy đủ + lịch từng ngày: cuộn xuống */}
      <PeopleList persons={persons} tot={tot} future={future} oneDay={oneDay} slotOf={slotOf} day={dayShort} where={where} when={when} cmd={cmd} cal onManual={() => setHit(null)} onPick={openPerson} />
      {whenAt && <SkipWhen key={JSON.stringify(whenAt.init)} name="Cả nhóm" kind={pieKind} init={whenAt.init}
        slots={rep.slots} day={dayShort} scope={when} meals={meals} onClose={closeWhen} onFilter={null} />}
      {whoRow && <PersonDetail p={whoRow} when={f.date ? dayShort(f.date) : when} future={future} judge={vsLimit} refShort="mức tối đa" refGood="mục tiêu" over={1}
        hist={hist} keep={keep} next={teamOf(rep.next, [who]).find((x) => x.code === who)?.meals || null} slotOf={slotOf} day={dayShort} onClose={closeDetail} />}
    </div>
  </>;
}
