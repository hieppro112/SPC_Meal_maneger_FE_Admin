import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import { WD, WDL, ddmm, dayLabel, fromKey } from '../utils/date';

/**
 * BÁO CÁO SUẤT ĂN (chỉ xem):
 *  1. Hôm nay — đăng ký / đã nhận (thực tế) / còn lại theo ca làm việc và theo giờ ăn + diễn biến nhận suất
 *     + danh sách chưa nhận suất (theo giờ ăn)
 *  2. Kế hoạch 13 ngày tới — số suất Chính / Bánh từng ngày (biểu đồ cột chồng + bảng chi tiết theo ca, kèm tên món)
 *  (Không có bảng "tổng hợp theo món": thực đơn xoay vòng 14 món nên 13 ngày tới mỗi món chỉ 1 ngày → trùng bảng ngày.)
 * Bộ lọc Ca ở đầu trang áp cho cả báo cáo (trừ bảng "theo ca" vốn đã chia theo ca).
 */
const OPT = { main: 'Món chính', banh: 'Bánh mì' };
const SLOTS = ['18:00', '19:00'];
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const fmtMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const given = (n) => n.trim().split(/\s+/).pop();

/** Bước chia trục tròn (1/2/5 × 10ⁿ, tối thiểu 1) → ~4 vạch */
function niceTicks(max, n = 4) {
  const raw = Math.max(max, 1) / n, p = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw));
  const top = Math.max(step, Math.ceil(max / step) * step);
  return Array.from({ length: top / step + 1 }, (_, i) => i * step);
}
/** Cột: bo 4px ở đầu dữ liệu, vuông ở đường gốc */
const colPath = (x, top, bot, w, r) => {
  const h = bot - top;
  if (h <= 0) return '';
  r = Math.min(r, h, w / 2);
  return `M${x},${bot}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${bot}Z`;
};

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}
/** Chú thích nổi theo con trỏ, nằm trong khung biểu đồ (lật sang trái khi ở nửa phải) */
function useTip(box) {
  const [tip, setTip] = useState(null);
  const show = (e, body) => {
    const r = box.current.getBoundingClientRect();
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, flip: e.clientX - r.left > r.width / 2, body });
  };
  const node = tip && <div className={'rtip' + (tip.flip ? ' flip' : '')} style={{ left: tip.x, top: tip.y }}>{tip.body}</div>;
  return [show, () => setTip(null), node];
}

/* ---------- biểu đồ cột chồng: Chính + Bánh từng ngày ---------- */
function DayChart({ days, hl, setHl }) {
  const [ref, w] = useWidth();
  const [show, hide, tip] = useTip(ref);
  const H = 210, L = 30, R = 6, T = 18, B = 46;
  const ticks = niceTicks(Math.max(...days.map((d) => d.main + d.banh)));
  const top = ticks[ticks.length - 1];
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const band = w > 0 ? (w - L - R) / days.length : 0;
  const cw = Math.min(24, band * 0.56);
  return (
    <div ref={ref} className="rchart" onMouseLeave={() => { hide(); setHl(null); }}>
      {w > 0 && <svg width={w} height={H} role="img" aria-label="Số suất Món chính và Bánh mì từng ngày">
        {ticks.map((t) => <g key={t}>
          <line x1={L} x2={w - R} y1={y(t)} y2={y(t)} className="rgl" />
          <text x={L - 8} y={y(t) + 4} className="rtick" textAnchor="end">{t}</text>
        </g>)}
        {days.map((d, i) => {
          const x0 = L + i * band, cx = x0 + band / 2, x = cx - cw / 2, tot = d.main + d.banh;
          const yM = y(d.main), yT = y(tot), gap = d.main && d.banh ? 2 : 0;
          const dd = fromKey(d.date);
          return <g key={d.date}>
            {hl === d.date && <rect x={x0 + 1} y={T - 14} width={band - 2} height={H - T - B + 14} rx="8" className="rband" />}
            {d.main > 0 && <path d={colPath(x, yM, y(0), cw, d.banh ? 0 : 4)} className="m-main" />}
            {d.banh > 0 && <path d={colPath(x, yT, yM - gap, cw, 4)} className="m-banh" />}
            {tot > 0 && <text x={cx} y={yT - 6} textAnchor="middle" className="rcap">{tot}</text>}
            <text x={cx} y={H - B + 16} textAnchor="middle" className={'rxl' + (d.isToday ? ' b' : '')}>{d.isToday ? 'Hôm nay' : WD[dd.getDay()]}</text>
            <text x={cx} y={H - B + 30} textAnchor="middle" className="rxs">{ddmm(dd)}</text>
            {d.miss > 0 && <g className="rmiss"><circle cx={cx - 7} cy={H - B + 40} r="3.5" /><text x={cx - 1} y={H - B + 44}>{d.miss}</text></g>}
            <rect x={x0} y={0} width={band} height={H} fill="transparent"
              onMouseMove={(e) => { setHl(d.date); show(e, <>
                <b>{dayLabel(dd)}{d.isToday && ' · đã chốt'}</b>
                <small>{d.dish}</small>
                <span><i className="k main" />Món chính<em>{d.main}</em></span>
                <span><i className="k banh" />Bánh mì<em>{d.banh}</em></span>
                <span className="tot">Tổng suất<em>{tot}</em></span>
                <span className="mut">Đi làm {d.working} · chưa chọn {d.miss}</span>
              </>); }} />
          </g>;
        })}
        <line x1={L} x2={w - R} y1={y(0)} y2={y(0)} className="raxis" />
      </svg>}
      {tip}
    </div>
  );
}

/* ---------- đường lũy kế số suất đã nhận hôm nay ---------- */
function PickChart({ people }) {
  const [ref, w] = useWidth();
  const [show, hide, tip] = useTip(ref);
  const [at, setAt] = useState(null);
  const H = 170, L = 30, R = 66, T = 12, B = 24, T0 = 17 * 60 + 45, T1 = 19 * 60 + 40, STEP = 5;
  const reg = people.length;
  const times = people.filter((p) => p.pickedAt).map((p) => toMin(p.pickedAt));
  const pts = [];
  for (let t = T0; t <= T1; t += STEP) pts.push({ t, cum: times.filter((m) => m <= t).length, add: times.filter((m) => m > t - STEP && m <= t).length });
  const ticks = niceTicks(Math.max(reg, 1));
  const top = ticks[ticks.length - 1];
  const x = (t) => L + ((w - L - R) * (t - T0)) / (T1 - T0);
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t)},${y(p.cum)}`).join('');
  const last = pts[pts.length - 1];
  const p = at !== null ? pts[at] : null;
  const move = (e) => {
    const r = ref.current.getBoundingClientRect();
    const t = T0 + ((e.clientX - r.left - L) / (w - L - R)) * (T1 - T0);
    const i = Math.max(0, Math.min(pts.length - 1, Math.round((t - T0) / STEP)));
    setAt(i);
    show(e, <><b>{fmtMin(pts[i].t)}</b><span>Đã nhận (lũy kế)<em>{pts[i].cum}/{reg}</em></span><span className="mut">+{pts[i].add} suất trong {STEP} phút</span></>);
  };
  return (
    <div ref={ref} className="rchart" onMouseLeave={() => { hide(); setAt(null); }}>
      {w > 0 && <svg width={w} height={H} role="img" aria-label="Số suất đã nhận lũy kế theo giờ hôm nay" onMouseMove={move}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={w - R} y1={y(t)} y2={y(t)} className="rgl" /><text x={L - 8} y={y(t) + 4} className="rtick" textAnchor="end">{t}</text></g>)}
        {[18 * 60, 19 * 60].map((t) => <g key={t}><line x1={x(t)} x2={x(t)} y1={T} y2={H - B} className="rgl" /></g>)}
        {Array.from({ length: 8 }, (_, i) => T0 + 15 + i * 15).filter((t) => t <= T1).map((t) =>
          <text key={t} x={x(t)} y={H - B + 16} textAnchor="middle" className={'rtick' + (t % 60 === 0 ? ' b' : '')}>{fmtMin(t)}</text>)}
        <line x1={L} x2={w - R} y1={y(reg)} y2={y(reg)} className="rref" />
        <text x={w - R + 6} y={y(reg) + 4} className="rlab">Đăng ký {reg}</text>
        <path d={`${line}L${x(last.t)},${y(0)}L${x(T0)},${y(0)}Z`} className="a-main" />
        <path d={line} className="l-main" />
        <circle cx={x(last.t)} cy={y(last.cum)} r="4" className="dot-main" />
        {last.cum !== reg && <text x={w - R + 6} y={y(last.cum) + 4} className="rlab b">Đã nhận {last.cum}</text>}
        {p && <><line x1={x(p.t)} x2={x(p.t)} y1={T} y2={H - B} className="rcross" /><circle cx={x(p.t)} cy={y(p.cum)} r="4.5" className="dot-main" /></>}
        <line x1={L} x2={w - R} y1={y(0)} y2={y(0)} className="raxis" />
      </svg>}
      {tip}
    </div>
  );
}

/* ---------- thanh tiến độ: đã nhận / đăng ký ---------- */
const Meter = ({ got, reg }) => (
  <span className="rmeter" title={`Đã nhận ${got}/${reg}`}><i style={{ width: `${pct(got, reg)}%` }} /></span>
);

/* 12 ô số của 1 dòng bảng "theo ca / giờ ăn": nhân sự · đăng ký · đã nhận · còn lại · tỉ lệ (gs = gạch đầu nhóm, gl = nền nhóm Còn lại) */
const Cells = ({ a, working, miss }) => <>
  <td className={'gs' + (working == null ? ' z' : '')}>{working ?? '–'}</td><td className={miss ? 'w' : 'z'}>{miss ?? '–'}</td>
  <td className="gs">{a.reg.main}</td><td>{a.reg.banh}</td><td className="b">{a.r}</td>
  <td className="gs">{a.got.main}</td><td>{a.got.banh}</td><td className="b">{a.g}</td>
  <td className="gs gl">{a.reg.main - a.got.main}</td><td className="gl">{a.reg.banh - a.got.banh}</td><td className="b gl">{a.left}</td>
  <td className="l gs"><span className="rpm"><Meter got={a.g} reg={a.r} /><em>{pct(a.g, a.r)}%</em></span></td>
</>;

export default function ReportScreen({ user, slot, onBack, toast }) {
  const [rep, setRep] = useState(null);
  const [f, setF] = useState(null);                  // lọc ca: null = tất cả | 'A' | 'B' | 'HC'
  const [busy, setBusy] = useState(false);
  const [hl, setHl] = useState(null);                // ngày đang trỏ trên biểu đồ → sáng dòng trong bảng

  const load = useCallback(() => {
    setBusy(true);
    return api.getReport(user.code).then(setRep).catch((e) => toast(e.message, 'bad')).finally(() => setBusy(false));
  }, [user.code, toast]);
  useEffect(() => { load(); }, [load]);

  const header = (
    <div className="ehead">
      <div className="eh-mid rp-mid">
        <div className="eh-who"><span className="eh-av" aria-hidden="true">{user.name.split(' ').slice(-1)[0][0]}<i><Icon d={I.check} size={9} w={4} /></i></span><div><b>{user.name}</b><span>MSNV {user.code} · {user.band} · Admin</span></div></div>
        <div className="rp-title"><b><Icon d={I.chart} size={16} w={2.8} />Báo cáo suất ăn</b>
          <span>{rep ? <>Cập nhật {rep.generatedAt} · {rep.scope} NV · <em title="Bản demo: giờ nhận suất (số đã nhận) là dữ liệu mẫu sinh tự động; số đăng ký là dữ liệu thật">số đã nhận: mẫu</em></> : 'Đang tải…'}</span></div>
        {rep && <div className="seg rp-filter" role="group" aria-label="Lọc theo ca">
          <button aria-pressed={!f} onClick={() => setF(null)}>Tất cả ca</button>
          {rep.shifts.map((s) => <button key={s.code} aria-pressed={f === s.code} onClick={() => setF(s.code)} title={s.desc}>{s.name}</button>)}
        </div>}
      </div>
      <button className="btn sm" onClick={() => load().then(() => toast('Đã làm mới báo cáo'))} disabled={busy}><Icon d={I.reset} size={16} />Làm mới</button>
      <button className="btn sm" onClick={() => window.print()}><Icon d={I.print} size={16} />In</button>
      <button className="btn xong" onClick={onBack}><Icon d={I.left} size={18} w={3} />Về đăng ký</button>
    </div>
  );
  if (!rep) return <>{slot && createPortal(header, slot)}<div className="empty">Đang tải báo cáo…</div></>;

  /* ---- số liệu ---- */
  const view = (d) => (f ? { ...d, ...d.byShift[f] } : d);
  const shiftName = Object.fromEntries(rep.shifts.map((s) => [s.code, s.name]));
  const day0 = rep.days[0], t0 = view(day0), d0 = fromKey(day0.date);
  const fut = rep.days.slice(1).map(view);
  const all14 = rep.days.map(view);
  const ppl = f ? rep.people.filter((p) => p.shift === f) : rep.people;
  const agg = (list) => {
    const a = { reg: { main: 0, banh: 0 }, got: { main: 0, banh: 0 } };
    list.forEach((p) => { a.reg[p.choice]++; if (p.pickedAt) a.got[p.choice]++; });
    a.r = a.reg.main + a.reg.banh; a.g = a.got.main + a.got.banh; a.left = a.r - a.g;
    return a;
  };
  const tot = agg(ppl);
  const byShift = rep.shifts.map((s) => ({ ...s, ...agg(rep.people.filter((p) => p.shift === s.code)), working: day0.byShift[s.code].working, miss: day0.byShift[s.code].miss }));
  const allShift = agg(rep.people);
  const bySlot = SLOTS.map((t) => ({ t, ...agg(ppl.filter((p) => p.slot === t)) }));
  const sum = fut.reduce((a, d) => ({ main: a.main + d.main, banh: a.banh + d.banh, miss: a.miss + d.miss, working: a.working + d.working }), { main: 0, banh: 0, miss: 0, working: 0 });
  const waiting = ppl.filter((p) => !p.pickedAt).sort((a, b) => a.slot.localeCompare(b.slot) || a.shift.localeCompare(b.shift) || given(a.name).localeCompare(given(b.name), 'vi'));
  const scopeName = f ? shiftName[f] : 'Tất cả ca';

  return <>
    {slot && createPortal(header, slot)}
    <div className="rpt">
      {/* chỉ hiện khi in: đầu báo cáo đầy đủ */}
      <div className="rprint">
        <h1>Báo cáo suất ăn tăng ca</h1>
        <p>{WDL[d0.getDay()]} {ddmm(d0)}/{d0.getFullYear()} · cập nhật {rep.generatedAt.split(' · ')[0]} · phạm vi {rep.scope} nhân viên · {scopeName} · người xem {user.name}</p>
        <p>Bản demo: giờ nhận suất (số đã nhận) là dữ liệu mẫu sinh tự động.</p>
      </div>

      {/* 1. hôm nay */}
      <section className="rsec">
        <h2><i>1</i>Hôm nay · {WD[d0.getDay()]} {ddmm(d0)}<span className="rdish"><i className="k main" />{day0.dish}<i className="k banh" />Bánh mì + sữa</span><span className="rtag"><Icon d={I.lock} size={11} w={3} />đã chốt</span><em>{scopeName}</em></h2>
        <div className="rkpis">
          <div className="rkpi"><b>{tot.r}</b><div><small>Đăng ký</small><span><i className="k main" />Chính {tot.reg.main}<i className="k banh" />Bánh {tot.reg.banh}</span></div></div>
          <div className="rkpi"><b>{tot.g}</b><div><small>Đã nhận (thực tế) · {pct(tot.g, tot.r)}%</small><Meter got={tot.g} reg={tot.r} /></div></div>
          <div className="rkpi hero"><b>{tot.left}</b><div><small>Còn lại · chưa nhận</small><span><i className="k main" />Chính {tot.reg.main - tot.got.main}<i className="k banh" />Bánh {tot.reg.banh - tot.got.banh}</span></div></div>
          <div className={'rkpi' + (t0.miss ? ' warn' : '')}><b>{t0.miss}</b><div><small>Đi làm · không có suất</small><span>{t0.miss ? <><Icon d={I.alert} size={12} w={2.6} />trong {t0.working} người đi làm</> : <>đủ suất cho {t0.working} người</>}</span></div></div>
        </div>

        <div className="rgrid">
          <div className="rcard">
            <h3>Theo ca làm việc · theo giờ ăn<small>Bấm 1 ca để lọc · OT 1 giờ ăn 18:00, OT 2 giờ ăn 19:00</small></h3>
            <div className="rtw"><table className="rtbl grid">
              <thead>
                <tr><th rowSpan="2" className="l">Ca</th><th colSpan="2" className="grp gs">Nhân sự</th><th colSpan="3" className="grp gs">Đăng ký</th><th colSpan="3" className="grp gs">Đã nhận</th><th colSpan="3" className="grp gs gl">Còn lại</th><th rowSpan="2" className="l gs">Tỉ lệ nhận</th></tr>
                <tr><th className="gs">Đi làm</th><th>Chưa ĐK</th><th className="gs">Chính</th><th>Bánh</th><th>Tổng</th><th className="gs">Chính</th><th>Bánh</th><th>Tổng</th><th className="gs gl">Chính</th><th className="gl">Bánh</th><th className="gl">Tổng</th></tr>
              </thead>
              <tbody>
                {byShift.map((s) => <tr key={s.code} className={f && f !== s.code ? 'dim' : f === s.code ? 'on' : ''} onClick={() => setF(f === s.code ? null : s.code)} title="Bấm để lọc theo ca này">
                  <td className="l"><b>{s.name}</b><small>{s.desc}</small></td>
                  <Cells a={s} working={s.working} miss={s.miss} />
                </tr>)}
                <tr className="sum"><td className="l">Tổng</td><Cells a={allShift} working={day0.working} miss={day0.miss} /></tr>
              </tbody>
              <tbody className="slots">
                <tr className="cap"><td className="l" colSpan="13">Theo giờ ăn{f && ` · ${scopeName}`}</td></tr>
                {bySlot.map((s) => <tr key={s.t}>
                  <td className="l"><b className="rtime"><Icon d={I.clock} size={13} w={2.8} />{s.t}</b></td>
                  <Cells a={s} />
                </tr>)}
              </tbody>
            </table></div>
          </div>

          <div className="rcard">
            <h3>Diễn biến nhận suất<small>Số suất đã nhận cộng dồn theo giờ · {scopeName}</small></h3>
            {ppl.length ? <PickChart key={f || 'all'} people={ppl} /> : <div className="empty">Không có suất nào hôm nay.</div>}
            <h3 className="sub">Chưa nhận suất<small>{waiting.length} người · {scopeName}</small></h3>
            {waiting.length ? <div className="rwait">
              {SLOTS.map((t) => {
                const list = waiting.filter((p) => p.slot === t);
                return list.length > 0 && <div key={t} className="rw-g">
                  <b className="rtime"><Icon d={I.clock} size={12} w={2.8} />{t}<em>{list.length}</em></b>
                  <div className="rw-l">{list.map((p) => <span key={p.code} className="rw" title={`${p.name} · ${p.code} · ${shiftName[p.shift]} · ${OPT[p.choice]}`}>
                    <i className={'k ' + p.choice} /><b>{p.name}</b><small>{p.code} · {shiftName[p.shift]}</small>
                  </span>)}</div>
                </div>;
              })}
            </div> : <div className="empty"><Icon d={I.check} size={16} w={3} /> Mọi suất hôm nay đã được nhận.</div>}
          </div>
        </div>
      </section>

      {/* 2. 13 ngày tới */}
      <section className="rsec">
        <h2><i>2</i>13 ngày tới · số suất từng ngày
          <span className="rstats">
            <span>Tổng <b>{sum.main + sum.banh}</b></span>
            <span><i className="k main" />Chính <b>{sum.main}</b></span>
            <span><i className="k banh" />Bánh <b>{sum.banh}</b></span>
            <span className={sum.miss ? 'warn' : ''}>{sum.miss > 0 && <Icon d={I.alert} size={12} w={2.8} />}Chưa chọn <b>{sum.miss}</b></span>
          </span><em>{scopeName}</em></h2>
        <div className="rcard">
          <div className="rlegend"><span><i className="k main" />Món chính</span><span><i className="k banh" />Bánh mì + sữa</span><span><i className="k miss" />Số người đi làm chưa chọn (dưới ngày)</span><small>Trỏ vào cột để xem chi tiết</small></div>
          <DayChart days={all14} hl={hl} setHl={setHl} />
          <div className="rtw"><table className="rtbl days grid">
            <thead>
              <tr><th rowSpan="2" className="l">Ngày</th><th rowSpan="2" className="l">Món chính</th><th colSpan="2" className="grp gs">Nhân sự</th><th colSpan="3" className="grp gs gl">Số suất</th>
                {!f && rep.shifts.map((s) => <th key={s.code} colSpan="2" className="grp gs">{s.name}</th>)}</tr>
              <tr><th className="gs">Đi làm</th><th>Chưa chọn</th><th className="gs gl">Chính</th><th className="gl">Bánh</th><th className="gl">Tổng</th>
                {!f && rep.shifts.map((s) => [<th key={s.code + 'm'} className="gs">Chính</th>, <th key={s.code + 'b'}>Bánh</th>])}</tr>
            </thead>
            <tbody>
              {all14.map((d) => {
                const dd = fromKey(d.date);
                return <tr key={d.date} className={(d.isToday ? 'today ' : '') + (hl === d.date ? 'on' : '')} onMouseEnter={() => setHl(d.date)} onMouseLeave={() => setHl(null)}>
                  <td className="l"><b>{WD[dd.getDay()]} {ddmm(dd)}</b>{d.isToday && <small className="lk"><Icon d={I.lock} size={11} w={3} />hôm nay</small>}</td>
                  <td className="l dish">{d.dish}</td>
                  <td className="gs">{d.working}</td><td className={d.miss ? 'w' : 'z'}>{d.miss}</td>
                  <td className="gs gl">{d.main}</td><td className="gl">{d.banh}</td><td className="b gl">{d.main + d.banh}</td>
                  {!f && rep.shifts.map((s) => [<td key={s.code + 'm'} className="s gs">{d.byShift[s.code].main}</td>, <td key={s.code + 'b'} className="s">{d.byShift[s.code].banh}</td>])}
                </tr>;
              })}
            </tbody>
            <tfoot><tr>
              <td className="l" colSpan="2">Tổng 13 ngày tới <small>(không gồm hôm nay)</small></td>
              <td className="gs">{sum.working}</td><td className={sum.miss ? 'w' : 'z'}>{sum.miss}</td>
              <td className="gs gl">{sum.main}</td><td className="gl">{sum.banh}</td><td className="gl">{sum.main + sum.banh}</td>
              {!f && rep.shifts.map((s) => [<td key={s.code + 'm'} className="gs">{rep.days.slice(1).reduce((a, d) => a + d.byShift[s.code].main, 0)}</td>, <td key={s.code + 'b'}>{rep.days.slice(1).reduce((a, d) => a + d.byShift[s.code].banh, 0)}</td>])}
            </tr></tfoot>
          </table></div>
        </div>
      </section>

    </div>
  </>;
}
