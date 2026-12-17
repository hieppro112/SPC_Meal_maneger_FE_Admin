import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import { WD, ddmm, fromKey } from '../utils/date';

const SPANS = [7, 14, 30];
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
const short = (k) => { const d = fromKey(k); return `${WD[d.getDay()]} ${ddmm(d)}`; };
const ST_NAME = { got: 'Đã nhận', noshow: 'Đã đăng ký nhưng không nhận', noreg: 'Ngày làm việc chưa đăng ký', off: 'Ngày nghỉ', extra: 'Ngày nghỉ · có nhận suất' };
const CH_NAME = { main: 'Món chính', banh: 'Bánh ngọt' };

/* ---- mục tiêu & mức đánh giá ----
 * hi = true: càng cao càng tốt · hi = false: càng thấp càng tốt · lệch mục tiêu không quá 5 điểm % = "Gần đạt" */
const TARGET = { reg: 90, got: 95, noShow: 5, noReg: 5 };
const lv = (v, t, hi) => (v == null ? 'na' : (hi ? v >= t : v <= t) ? 'good' : (hi ? v >= t - 5 : v <= t + 5) ? 'warn' : 'bad');
const LV_NAME = { good: 'Đạt', warn: 'Gần đạt', bad: 'Chưa đạt' };

/** Nhân viên cần theo dõi: tỉ lệ không nhận suất cao, tỉ lệ đăng ký thấp, hoặc còn ngày làm việc sắp tới chưa đăng ký */
const flags = (p) => {
  const f = [];
  if (p.noShow >= Math.max(2, Math.ceil(p.reg * 0.15))) f.push('Tỉ lệ không nhận cao');
  if (p.working >= 3 && pct(p.reg, p.working) < 80) f.push('Tỉ lệ đăng ký thấp');
  if (p.next.miss.length) f.push(`Còn ${p.next.miss.length} ngày chưa đăng ký`);
  return f;
};

/** Chỉ số cho biểu đồ theo ngày: mỗi lần một chỉ số, không chồng cột */
const METRICS = {
  got: { name: 'Tỉ lệ nhận suất', pct: true, hi: true, target: TARGET.got, val: (d) => (d.reg ? pct(d.got, d.reg) : null) },
  reg: { name: 'Tỉ lệ đăng ký', pct: true, hi: true, target: TARGET.reg, val: (d) => (d.working ? pct(d.reg, d.working) : null) },
  noShow: { name: 'Suất không nhận', pct: false, val: (d) => (d.working || d.reg ? d.noShow : null) },
};

/** Cột sắp xếp: [khóa, tiêu đề, cách lấy giá trị, mặc định giảm dần?] */
const COLS = [
  ['name', 'Nhân viên', (p) => p.name, false],
  ['working', 'Ngày làm việc', (p) => p.working, true],
  ['rate', 'Tỉ lệ đăng ký', (p) => pct(p.reg, p.working), false],
  ['got', 'Tỉ lệ nhận', (p) => pct(p.got, p.reg), false],
  ['noShow', 'Không nhận', (p) => p.noShow, true],
  ['noReg', 'Chưa đăng ký', (p) => p.noReg, true],
  ['next', '13 ngày tới', (p) => p.next.miss.length, true],
];

/** So với kỳ trước: ▲/▼, xanh = tốt lên, đỏ = xấu đi */
function Delta({ now, before, hi, unit }) {
  if (before == null) return null;
  const d = now - before;
  if (!d) return <span className="ts-d eq">Không đổi so với kỳ trước</span>;
  const good = hi ? d > 0 : d < 0;
  return <span className={'ts-d ' + (good ? 'up' : 'down')}>{d > 0 ? '▲' : '▼'} {Math.abs(d)} {unit} so với kỳ trước</span>;
}

/**
 * THỐNG KÊ SUẤT ĂN NHÓM (quản lý): nhân viên trong danh sách của mình ăn suất tăng ca thế nào.
 *  - Đánh giá chung: Đạt / Gần đạt / Chưa đạt so với mục tiêu · hôm nay · 13 ngày tới
 *  - 4 chỉ số có mục tiêu, so với kỳ trước · biểu đồ theo ngày (chọn 1 chỉ số) · danh sách cần theo dõi
 *  - Chi tiết theo nhân viên: bảng sắp xếp được, lịch sử từng ngày, bấm để xem ngày cụ thể
 * Chỉ xem, không sửa. Đăng ký vẫn làm ở màn "Đăng ký cho nhân viên".
 */
export default function TeamStatsScreen({ user, slot, onBack, toast }) {
  const [span, setSpan] = useState(30);
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [only, setOnly] = useState(false);          // chỉ hiện người cần theo dõi
  const [sort, setSort] = useState({ k: 'noShow', desc: true });
  const [open, setOpen] = useState(null);           // MSNV đang mở chi tiết
  const [hov, setHov] = useState(null);             // ngày đang trỏ trên biểu đồ
  const [metric, setMetric] = useState('got');      // chỉ số của biểu đồ

  const load = useCallback(() => api.getTeamStats(user.code, span).then(setData).catch((e) => toast(e.message, 'bad')), [user.code, span, toast]);
  useEffect(() => { load(); }, [load]);

  const header = (
    <div className="ehead">
      <div className="eh-mid rp-mid">
        <div className="eh-who"><span className="eh-av" aria-hidden="true">{user.name.split(' ').slice(-1)[0][0]}<i><Icon d={I.check} size={9} w={4} /></i></span><div><b>{user.name}</b><span>MSNV {user.code} · {user.band} · {user.role === 'admin' ? 'Admin' : 'Quản lý'}</span></div></div>
        <div className="rp-title"><b><Icon d={I.chart} size={16} w={2.6} />Thống kê suất ăn nhóm</b>
          <span>{data ? <>{data.people.length} nhân viên · cập nhật {data.generatedAt} · <em title="Bản demo: các ngày đã qua là dữ liệu mẫu sinh tự động; hôm nay và 13 ngày tới là dữ liệu thật">dữ liệu quá khứ: mẫu</em></> : 'Đang tải…'}</span></div>
        <div className="seg rp-filter" role="group" aria-label="Khoảng thời gian">
          {SPANS.map((n) => <button key={n} aria-pressed={span === n} onClick={() => setSpan(n)}>{n} ngày qua</button>)}
        </div>
      </div>
      <button className="btn xong" onClick={onBack}><Icon d={I.left} size={18} w={3} />Về đăng ký</button>
    </div>
  );
  if (!data) return <>{slot && createPortal(header, slot)}<div className="empty">Đang tải thống kê…</div></>;
  if (!data.people.length) return <>{slot && createPortal(header, slot)}<div className="empty">Chưa có nhân viên nào trong danh sách. Thêm nhân viên ở màn đăng ký trước.</div></>;

  /* ---- tổng & đánh giá ---- */
  const P = data.people, pv = data.prev;
  const sum = P.reduce((a, p) => ({ working: a.working + p.working, reg: a.reg + p.reg, got: a.got + p.got, noShow: a.noShow + p.noShow, noReg: a.noReg + p.noReg }),
    { working: 0, reg: 0, got: 0, noShow: 0, noReg: 0 });
  const nNoShow = P.filter((p) => p.noShow).length, nNoReg = P.filter((p) => p.noReg).length;
  const nextMiss = P.reduce((a, p) => a + p.next.miss.length, 0), nNext = P.filter((p) => p.next.miss.length).length;
  const tReg = P.filter((p) => p.today.choice).length, tGot = P.filter((p) => p.today.pickedAt).length;
  const watch = P.filter((p) => flags(p).length);
  const from = fromKey(data.days[0].date), to = fromKey(data.days[data.days.length - 1].date);
  const goList = () => { setOnly(true); setOpen(null); document.getElementById('ts-list')?.scrollIntoView({ behavior: 'smooth' }); };

  const K = { reg: pct(sum.reg, sum.working), got: pct(sum.got, sum.reg), noShow: pct(sum.noShow, sum.reg), noReg: pct(sum.noReg, sum.working) };
  const KP = pv && { reg: pct(pv.reg, pv.working), got: pct(pv.got, pv.reg), noShow: pv.noShow, noReg: pv.noReg };
  const kpis = [
    { k: 'reg', name: 'Tỉ lệ đăng ký', big: K.reg, unit: '%', hi: true, max: 100,
      sub: `${sum.reg}/${sum.working} ngày làm việc đã đăng ký`, tg: `Mục tiêu ≥ ${TARGET.reg}%`, d: KP && <Delta now={K.reg} before={KP.reg} hi unit="điểm %" /> },
    { k: 'got', name: 'Tỉ lệ nhận suất', big: K.got, unit: '%', hi: true, max: 100,
      sub: `Đã nhận ${sum.got}/${sum.reg} suất đã đăng ký`, tg: `Mục tiêu ≥ ${TARGET.got}%`, d: KP && <Delta now={K.got} before={KP.got} hi unit="điểm %" /> },
    { k: 'noShow', name: 'Suất không nhận', big: sum.noShow, unit: 'suất', hi: false, max: 20,
      sub: `${K.noShow}% số suất đăng ký · ${nNoShow} nhân viên`, tg: `Mục tiêu ≤ ${TARGET.noShow}%`, d: KP && <Delta now={sum.noShow} before={KP.noShow} unit="suất" /> },
    { k: 'noReg', name: 'Ngày làm việc chưa đăng ký', big: sum.noReg, unit: 'ngày', hi: false, max: 20,
      sub: `${K.noReg}% số ngày làm việc · ${nNoReg} nhân viên`, tg: `Mục tiêu ≤ ${TARGET.noReg}%`, d: KP && <Delta now={sum.noReg} before={KP.noReg} unit="ngày" /> },
  ].map((x) => ({ ...x, rate: K[x.k], lv: lv(K[x.k], TARGET[x.k], x.hi) }));

  const nBad = kpis.filter((x) => x.lv === 'bad').length, nWarn = kpis.filter((x) => x.lv === 'warn').length;
  const overall = nBad ? 'bad' : nWarn ? 'warn' : 'good';
  const verdict = { good: 'Nhóm đang đạt mục tiêu', warn: 'Nhóm đạt mức khá, còn điểm cần cải thiện', bad: 'Nhóm cần cải thiện' }[overall];
  const issues = kpis.filter((x) => x.lv !== 'good');

  /* ---- biểu đồ theo ngày ---- */
  const M = METRICS[metric];
  const vals = data.days.map((d) => M.val(d)), vv = vals.filter((v) => v != null);
  const lo = M.pct ? Math.min(50, Math.floor(Math.min(...vv, M.target) / 10) * 10) : 0;
  const top = M.pct ? 100 : Math.max(4, ...vv);
  const yp = (v) => ((v - lo) / (top - lo)) * 100;
  const ticks = M.pct ? [100, Math.round((lo + 100) / 2), lo] : [top, Math.round(top / 2), 0];
  const barLv = (v) => (v == null ? 'na' : M.pct ? lv(v, M.target, M.hi) : v === 0 ? 'good' : v >= 3 ? 'bad' : 'warn');
  const valid = data.days.map((d, i) => ({ d, v: vals[i] })).filter((x) => x.v != null);
  const worst = valid.length ? valid.reduce((a, b) => ((M.pct ? b.v < a.v : b.v > a.v) ? b : a)) : null;
  const avg = valid.length ? Math.round((valid.reduce((a, b) => a + b.v, 0) / valid.length) * (M.pct ? 1 : 10)) / (M.pct ? 1 : 10) : 0;
  const nMiss = valid.filter((x) => barLv(x.v) !== 'good').length;
  const hd = hov && data.days.find((x) => x.date === hov);
  const fmt = (v) => (M.pct ? v + '%' : v);

  /* ---- danh sách ---- */
  const qf = fold(q);
  const col = COLS.find((c) => c[0] === sort.k);
  const rows = P.filter((p) => (!only || flags(p).length) && (!qf || fold(p.name).includes(qf) || p.code.includes(qf)))
    .sort((a, b) => {
      const va = col[2](a), vb = col[2](b);
      const r = typeof va === 'string' ? va.localeCompare(vb, 'vi') : va - vb;
      return (sort.desc ? -r : r) || a.name.localeCompare(b.name, 'vi');
    });
  /* bấm tên ở "Cần theo dõi" → lọc + mở dòng người đó + cuộn tới */
  const openOne = (c) => { setOnly(true); setQ(''); setOpen(c); setTimeout(() => document.getElementById('ts-r-' + c)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60); };
  const sortBy = (k) => setSort((s) => (s.k === k ? { k, desc: !s.desc } : { k, desc: COLS.find((c) => c[0] === k)[3] }));
  const Th = ({ k, className = '' }) => {
    const c = COLS.find((x) => x[0] === k), on = sort.k === k;
    return <th className={className + (on ? ' on' : '')} aria-sort={on ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button className="ts-sort" onClick={() => sortBy(k)}>{c[1]}<span>{on ? (sort.desc ? '▼' : '▲') : '↕'}</span></button></th>;
  };
  const todayCell = (t) => (t.pickedAt ? <span className="ts-t got">Đã nhận {t.pickedAt}</span>
    : t.choice ? <span className="ts-t wait">Chưa nhận · {CH_NAME[t.choice]}</span>
      : t.isOff ? <span className="ts-t off">Ngày nghỉ</span> : <span className="ts-t noreg">Chưa đăng ký</span>);
  const meter = (v, t) => {
    const l = lv(v, t, true);
    return <span className={'rpm lv-' + l} title={`${LV_NAME[l]} · mục tiêu ≥ ${t}%`}><span className="rmeter"><i style={{ width: v + '%' }} /></span><em>{v}%</em></span>;
  };

  return <>
    {slot && createPortal(header, slot)}
    <div className="rpt tstat">
      {/* đánh giá chung */}
      <section className={'ts-verdict lv-' + overall} aria-label="Đánh giá chung">
        <span className="ts-vic" aria-hidden="true"><Icon d={overall === 'good' ? I.check : I.alert} size={26} w={2.8} /></span>
        <div className="ts-vtx">
          <small>Đánh giá chung · {span} ngày qua ({ddmm(from)} – {ddmm(to)}) · {P.length} nhân viên</small>
          <b>{verdict}</b>
          <p>{issues.length
            ? <>Chưa đạt mục tiêu: {issues.map((x, i) => <span key={x.k}>{i > 0 && ' · '}<strong>{x.name.toLowerCase()} {x.rate}%</strong> ({x.tg.toLowerCase()})</span>)}</>
            : 'Tất cả chỉ số đều đạt mục tiêu.'}
            {watch.length > 0 && <> · <button className="ts-link" onClick={goList}>{watch.length} nhân viên cần theo dõi →</button></>}</p>
        </div>
        <div className="ts-today">
          <div><small>Hôm nay đã nhận</small><b>{tGot}<span>/{tReg} suất</span></b><em>{tReg - tGot} suất chưa nhận</em></div>
          <div className={nextMiss ? 'bad' : 'good'}><small>13 ngày tới</small><b>{nextMiss || 'Đủ'}{nextMiss > 0 && <span> ngày chưa đăng ký</span>}</b>
            <em>{nextMiss ? `${nNext} nhân viên cần bổ sung` : 'Đã đăng ký đầy đủ'}</em></div>
        </div>
      </section>

      {/* 4 chỉ số */}
      <div className="ts-kpis">
        {kpis.map((x) => <div key={x.k} className={'ts-kpi lv-' + x.lv}>
          <div className="ts-kpi-top"><small>{x.name}</small><em className="ts-lv">{LV_NAME[x.lv]}</em></div>
          <b>{x.big}<span>{x.unit}</span></b>
          <div className="ts-gauge" title={x.tg}><i style={{ width: Math.min(100, (x.rate / x.max) * 100) + '%' }} /><u style={{ left: (TARGET[x.k] / x.max) * 100 + '%' }} /></div>
          <p>{x.sub}</p>
          <p className="tg"><span>{x.tg}</span>{x.d}</p>
        </div>)}
      </div>

      <div className="ts-mid">
        <div className="rcard ts-cc">
          <div className="ts-chead">
            <h3>Theo ngày</h3>
            <div className="seg" role="group" aria-label="Chỉ số">
              {Object.entries(METRICS).map(([k, m]) => <button key={k} aria-pressed={metric === k} onClick={() => setMetric(k)}>{m.name}</button>)}
            </div>
          </div>
          <div className="ts-info">
            {hd ? (M.val(hd) == null ? <><b>{short(hov)}</b><span>Ngày nghỉ · không có ca làm việc</span></>
              : <><b>{short(hov)} · {M.name.toLowerCase()} {fmt(M.val(hd))}</b>
                <span>Làm việc {hd.working}</span><span>Đăng ký {hd.reg}</span><span>Đã nhận {hd.got}</span><span>Không nhận {hd.noShow}</span><span>Chưa đăng ký {hd.noReg}</span></>)
              : <><span>Trung bình <b>{fmt(avg)}{M.pct ? '' : ' suất/ngày'}</b></span>
                {worst && <span>{M.pct ? 'Thấp nhất' : 'Nhiều nhất'} <b>{short(worst.d.date)} · {fmt(worst.v)}</b></span>}
                <span>{M.pct ? `${nMiss}/${valid.length} ngày chưa đạt mục tiêu` : `${nMiss}/${valid.length} ngày có suất không nhận`}</span>
                <span className="ts-hint">Di chuột vào cột để xem chi tiết</span></>}
          </div>
          <div className="ts-plot" onMouseLeave={() => setHov(null)}>
            {ticks.map((t) => <div key={'t' + t} className="ts-gl" style={{ bottom: yp(t) + '%' }}><span>{fmt(t)}</span></div>)}
            {M.pct && <div className="ts-gl tg" style={{ bottom: yp(M.target) + '%' }}><span title={`Mục tiêu ${M.target}%`}>{M.target}%</span></div>}
            <div className="ts-bars">
              {data.days.map((d, i) => {
                const v = vals[i], l = barLv(v);
                return <div key={d.date} className={'ts-b lv-' + l + (hov === d.date ? ' on' : '')} onMouseEnter={() => setHov(d.date)}>
                  {v != null && (span <= 14 || hov === d.date || l === 'bad') && <b>{fmt(v)}</b>}
                  <i style={{ height: v == null ? '100%' : Math.max(1.5, yp(v)) + '%' }} />
                </div>;
              })}
            </div>
          </div>
          <div className="ts-xs">
            {data.days.map((d) => { const dd = fromKey(d.date); return <span key={d.date} className={(dd.getDay() === 0 ? 'sun' : '') + (hov === d.date ? ' on' : '')}>
              {span <= 14 || dd.getDate() % 3 === 1 || hov === d.date ? `${dd.getDate()}/${dd.getMonth() + 1}` : ''}</span>; })}
          </div>
          <div className="ts-key">
            {M.pct ? <><span className="lv-good"><i />Đạt mục tiêu</span><span className="lv-warn"><i />Gần đạt (thiếu ≤ 5%)</span><span className="lv-bad"><i />Chưa đạt</span><span><i className="tgk" />Mục tiêu</span></>
              : <><span className="lv-good"><i />Không có</span><span className="lv-warn"><i />1–2 suất</span><span className="lv-bad"><i />Từ 3 suất</span></>}
            <span><i className="na" />Ngày nghỉ</span>
          </div>
        </div>

        <div className="rcard ts-wc">
          <h3>Cần theo dõi<small>{watch.length} nhân viên · xếp theo số suất không nhận</small></h3>
          {watch.length ? <ul className="ts-watch">{[...watch].sort((a, b) => b.noShow - a.noShow || a.reg / (a.working || 1) - b.reg / (b.working || 1)).slice(0, 5).map((p) =>
            <li key={p.code}><button onClick={() => openOne(p.code)}>
              <b>{p.name}</b><small>{p.code} · {p.shift.name}</small>
              <span className="ts-nums"><em>Không nhận <strong>{p.noShow}</strong></em><em>Đăng ký <strong>{pct(p.reg, p.working)}%</strong></em><em>Nhận <strong>{pct(p.got, p.reg)}%</strong></em></span>
              <span className="ts-fl">{flags(p).map((f) => <em key={f}>{f}</em>)}</span></button></li>)}
            {watch.length > 5 && <li><button className="ts-more" onClick={goList}>Xem tất cả {watch.length} nhân viên cần theo dõi →</button></li>}</ul>
            : <div className="empty sm">Không có nhân viên cần theo dõi</div>}
        </div>
      </div>

      {/* chi tiết từng nhân viên */}
      <section className="rsec" id="ts-list">
        <h2>Chi tiết theo nhân viên<em>Chọn một nhân viên để xem chi tiết theo ngày</em></h2>
        <div className="rcard">
          <div className="ts-tool">
            <label className={'tsearch' + (q ? ' on' : '')}><Icon d={I.search} size={15} w={2.6} />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên / MSNV" aria-label="Tìm nhân viên" autoComplete="off" /></label>
            <div className="seg" role="group" aria-label="Lọc">
              <button aria-pressed={!only} onClick={() => setOnly(false)}>Tất cả <i className="n">{P.length}</i></button>
              <button aria-pressed={only} onClick={() => setOnly(true)}><Icon d={I.alert} size={14} w={2.6} />Cần theo dõi <i className="n">{watch.length}</i></button>
            </div>
            <div className="ts-legend">
              <span><i className="got" />Đã nhận</span><span><i className="noshow" />Không nhận</span><span><i className="noreg" />Chưa đăng ký</span><span><i className="off" />Ngày nghỉ</span>
            </div>
          </div>
          <div className="ts-scroll">
            <table className="rtbl grid ts-tbl">
              <thead><tr>
                <Th k="name" className="l" /><Th k="working" /><Th k="rate" className="l" /><Th k="got" className="l" /><Th k="noShow" /><Th k="noReg" />
                <th className="l">Hôm nay</th><Th k="next" /><th className="l">Đánh giá</th><th className="l">Lịch sử {span} ngày</th>
              </tr></thead>
              <tbody>
                {rows.map((p) => {
                  const isOpen = open === p.code, f = flags(p);
                  return [
                    <tr key={p.code} id={'ts-r-' + p.code} className={(isOpen ? 'on' : '') + (f.length ? ' watch' : '')} onClick={() => setOpen(isOpen ? null : p.code)} title="Xem chi tiết theo ngày">
                      <td className="l"><b>{p.name}</b><small>{p.code} · {p.shift.name}</small></td>
                      <td>{p.working}</td>
                      <td className="l">{meter(pct(p.reg, p.working), TARGET.reg)}</td>
                      <td className="l">{meter(pct(p.got, p.reg), TARGET.got)}</td>
                      <td className={p.noShow ? 'w' : 'z'}>{p.noShow}</td>
                      <td className={p.noReg ? 'b' : 'z'}>{p.noReg}</td>
                      <td className="l">{todayCell(p.today)}</td>
                      <td className={p.next.miss.length ? 'w' : 'z'}>{p.next.miss.length ? `Thiếu ${p.next.miss.length} ngày` : 'Đủ'}</td>
                      <td className="l">{f.length ? <span className="ts-fl">{f.map((x) => <em key={x}>{x}</em>)}</span> : <span className="ts-ok">Tốt</span>}</td>
                      <td className="l"><div className={'ts-strip' + (span > 14 ? ' sm' : '')}>{p.cal.map((c) =>
                        <i key={c.date} className={c.st} title={`${short(c.date)}: ${ST_NAME[c.st]}${c.choice ? ' · ' + CH_NAME[c.choice] : ''}${c.pickedAt ? ' · nhận lúc ' + c.pickedAt : ''}`} />)}</div></td>
                    </tr>,
                    isOpen && <tr key={p.code + '-d'} className="ts-detail"><td colSpan="10">
                      <div className="ts-det">
                        <dl>
                          <dt className="noshow">Không nhận suất ({p.noShow})</dt>
                          <dd>{p.noShow ? p.cal.filter((c) => c.st === 'noshow').map((c) => <span key={c.date}>{short(c.date)} · {CH_NAME[c.choice]}</span>) : <i>Không có</i>}</dd>
                          <dt className="noreg">Ngày làm việc chưa đăng ký ({p.noReg})</dt>
                          <dd>{p.noReg ? p.cal.filter((c) => c.st === 'noreg').map((c) => <span key={c.date}>{short(c.date)}</span>) : <i>Không có</i>}</dd>
                          <dt className="next">13 ngày tới · chưa đăng ký ({p.next.miss.length})</dt>
                          <dd>{p.next.miss.length ? p.next.miss.map((k) => <span key={k}>{short(k)}</span>) : <i>Đã đăng ký đủ {p.next.working} ngày làm việc</i>}</dd>
                          <dt className="mix">Món đã chọn</dt>
                          <dd><span>Món chính {p.main}</span><span>Bánh ngọt {p.banh}</span></dd>
                        </dl>
                      </div>
                    </td></tr>,
                  ];
                })}
                {!rows.length && <tr><td colSpan="10" className="l"><div className="empty sm">Không tìm thấy nhân viên phù hợp.</div></td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  </>;
}
