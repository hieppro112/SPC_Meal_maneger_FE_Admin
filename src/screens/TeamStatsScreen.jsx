import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import { WD, ddmm, dayLabel, fromKey } from '../utils/date';

const SPANS = [7, 14, 30];
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
const short = (k) => { const d = fromKey(k); return `${WD[d.getDay()]} ${ddmm(d)}`; };
const ST_NAME = { got: 'Đã nhận', noshow: 'Đã đăng ký nhưng không nhận', noreg: 'Ngày làm việc chưa đăng ký', off: 'Ngày nghỉ', extra: 'Ngày nghỉ · có nhận suất' };
const CH_NAME = { main: 'Món chính', banh: 'Bánh mì' };

/** Nhân viên cần theo dõi: tỉ lệ không nhận suất cao, tỉ lệ đăng ký thấp, hoặc còn ngày làm việc sắp tới chưa đăng ký */
const flags = (p) => {
  const f = [];
  if (p.noShow >= Math.max(2, Math.ceil(p.reg * 0.15))) f.push('Tỉ lệ không nhận cao');
  if (p.working >= 3 && pct(p.reg, p.working) < 80) f.push('Tỉ lệ đăng ký thấp');
  if (p.next.miss.length) f.push(`Còn ${p.next.miss.length} ngày chưa đăng ký`);
  return f;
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

/**
 * THỐNG KÊ SUẤT ĂN NHÓM (quản lý): nhân viên trong danh sách của mình ăn suất tăng ca thế nào.
 *  1. Tổng quan N ngày qua: tỉ lệ đăng ký, tỉ lệ nhận suất, bỏ suất (đăng ký mà không lấy), quên đăng ký + biểu đồ từng ngày
 *  2. Từng nhân viên: số liệu + lịch từng ngày (nhận / bỏ / không ĐK / nghỉ), bấm 1 dòng để xem ngày cụ thể
 * Chỉ xem, không sửa. Đăng ký vẫn làm ở màn "Đăng ký cho nhân viên".
 */
export default function TeamStatsScreen({ user, slot, onBack, toast }) {
  const [span, setSpan] = useState(30);
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [only, setOnly] = useState(false);          // chỉ hiện người cần chú ý
  const [sort, setSort] = useState({ k: 'noShow', desc: true });
  const [open, setOpen] = useState(null);           // MSNV đang mở chi tiết
  const [hov, setHov] = useState(null);             // ngày đang trỏ trên biểu đồ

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

  /* ---- tổng ---- */
  const P = data.people;
  const sum = P.reduce((a, p) => ({ working: a.working + p.working, reg: a.reg + p.reg, got: a.got + p.got, noShow: a.noShow + p.noShow, noReg: a.noReg + p.noReg }),
    { working: 0, reg: 0, got: 0, noShow: 0, noReg: 0 });
  const nNoShow = P.filter((p) => p.noShow).length, nNoReg = P.filter((p) => p.noReg).length;
  const nextMiss = P.reduce((a, p) => a + p.next.miss.length, 0), nNext = P.filter((p) => p.next.miss.length).length;
  const tReg = P.filter((p) => p.today.choice).length, tGot = P.filter((p) => p.today.pickedAt).length;
  const watch = P.filter((p) => flags(p).length);
  const from = fromKey(data.days[0].date), to = fromKey(data.days[data.days.length - 1].date);
  const maxW = Math.max(1, ...data.days.map((d) => d.got + d.noShow + d.noReg + Math.max(0, d.reg - d.got - d.noShow)));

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

  return <>
    {slot && createPortal(header, slot)}
    <div className="rpt tstat">
      {/* 1. tổng quan */}
      <section className="rsec">
        <h2><i>1</i>Tổng quan {span} ngày qua · {ddmm(from)} – {ddmm(to)}<em>{P.length} nhân viên</em></h2>
        <div className="rkpis">
          <div className="rkpi"><b>{pct(sum.reg, sum.working)}%</b><div><small>Tỉ lệ đăng ký</small>
            <span>{sum.reg}/{sum.working} ngày làm việc đã đăng ký</span><span className="rmeter"><i style={{ width: pct(sum.reg, sum.working) + '%' }} /></span></div></div>
          <div className="rkpi"><b>{pct(sum.got, sum.reg)}%</b><div><small>Tỉ lệ nhận suất</small>
            <span>Đã nhận {sum.got}/{sum.reg} suất đăng ký</span><span className="rmeter"><i style={{ width: pct(sum.got, sum.reg) + '%' }} /></span></div></div>
          <div className={'rkpi' + (sum.noShow ? ' warn' : '')}><b>{sum.noShow}</b><div><small>Suất đăng ký nhưng không nhận</small>
            <span>{sum.noShow ? <><Icon d={I.alert} size={12} w={2.6} />{nNoShow} nhân viên · {pct(sum.noShow, sum.reg)}% số suất đăng ký</> : 'Không có suất bị bỏ lại'}</span></div></div>
          <div className="rkpi"><b>{sum.noReg}</b><div><small>Ngày làm việc chưa đăng ký</small>
            <span>{nNoReg} nhân viên · {pct(sum.noReg, sum.working)}% số ngày làm việc</span></div></div>
        </div>

        <div className="rgrid ts-grid">
          <div className="rcard ts-cc">
            <h3>Diễn biến theo ngày<small>Di chuột vào cột để xem chi tiết</small></h3>
            <div className="ts-chart" onMouseLeave={() => setHov(null)}>
              {data.days.map((d) => {
                const dd = fromKey(d.date), h = (n) => (n / maxW) * 100 + '%';
                return <div key={d.date} className={'ts-col' + (hov === d.date ? ' on' : '') + (dd.getDay() === 0 ? ' sun' : '')} onMouseEnter={() => setHov(d.date)}
                  title={`${dayLabel(dd)} · làm việc ${d.working} · đăng ký ${d.reg} · đã nhận ${d.got} · không nhận ${d.noShow} · chưa đăng ký ${d.noReg}`}>
                  <div className="ts-bar">
                    <i className="noreg" style={{ height: h(d.noReg) }} />
                    <i className="noshow" style={{ height: h(d.noShow) }} />
                    <i className="got" style={{ height: h(d.got) }} />
                  </div>
                  <small>{span <= 14 || dd.getDate() % 3 === 1 || hov === d.date ? `${dd.getDate()}/${dd.getMonth() + 1}` : ''}</small>
                </div>;
              })}
            </div>
            <div className="ts-legend">
              <span><i className="got" />Đã nhận</span><span><i className="noshow" />Không nhận</span><span><i className="noreg" />Chưa đăng ký</span>
              {hov && (() => { const d = data.days.find((x) => x.date === hov); return <b>{short(hov)}: đã nhận {d.got} · không nhận {d.noShow} · chưa đăng ký {d.noReg}</b>; })()}
            </div>
          </div>
          <div className="rcard">
            <h3>Hôm nay và 13 ngày tới</h3>
            <div className="ts-now">
              <div><small>Đã nhận suất hôm nay</small><b>{tGot}<span>/{tReg}</span></b><span className="rmeter"><i style={{ width: pct(tGot, tReg) + '%' }} /></span></div>
              <div className={nextMiss ? 'warn' : 'ok'}><small>13 ngày tới · ngày làm việc chưa đăng ký</small><b>{nextMiss}</b>
                <span>{nextMiss ? `${nNext} nhân viên cần bổ sung đăng ký` : 'Đã đăng ký đầy đủ'}</span></div>
            </div>
            <h3 className="sub">Cần theo dõi<small>{watch.length} nhân viên</small></h3>
            {watch.length ? <ul className="ts-watch">{[...watch].sort((a, b) => b.noShow - a.noShow || a.reg / (a.working || 1) - b.reg / (b.working || 1)).slice(0, 4).map((p) =>
              <li key={p.code}><button onClick={() => openOne(p.code)}><b>{p.name}</b><small>{p.code} · {p.shift.name}</small>
                <span>{flags(p).map((f) => <em key={f}>{f}</em>)}</span></button></li>)}
              {watch.length > 4 && <li><button className="ts-more" onClick={() => { setOnly(true); setOpen(null); document.getElementById('ts-list')?.scrollIntoView({ behavior: 'smooth' }); }}>Xem tất cả {watch.length} nhân viên cần theo dõi →</button></li>}</ul>
              : <div className="empty sm">Không có nhân viên cần theo dõi</div>}
          </div>
        </div>
      </section>

      {/* 2. từng nhân viên */}
      <section className="rsec" id="ts-list">
        <h2><i>2</i>Chi tiết theo nhân viên<em>Chọn một nhân viên để xem chi tiết theo ngày</em></h2>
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
                <th>Chính / Bánh</th><th className="l">Hôm nay</th><Th k="next" /><th className="l">Lịch sử {span} ngày</th>
              </tr></thead>
              <tbody>
                {rows.map((p) => {
                  const isOpen = open === p.code, f = flags(p);
                  return [
                    <tr key={p.code} id={'ts-r-' + p.code} className={(isOpen ? 'on' : '') + (f.length ? ' watch' : '')} onClick={() => setOpen(isOpen ? null : p.code)} title="Xem chi tiết theo ngày">
                      <td className="l"><b>{p.name}</b><small>{p.code} · {p.shift.name}</small></td>
                      <td>{p.working}</td>
                      <td className="l"><span className="rpm"><span className="rmeter"><i style={{ width: pct(p.reg, p.working) + '%' }} /></span><em>{pct(p.reg, p.working)}%</em></span></td>
                      <td className="l"><span className="rpm"><span className="rmeter"><i style={{ width: pct(p.got, p.reg) + '%' }} /></span><em>{pct(p.got, p.reg)}%</em></span></td>
                      <td className={p.noShow ? 'w' : 'z'}>{p.noShow}</td>
                      <td className={p.noReg ? 'b' : 'z'}>{p.noReg}</td>
                      <td className="s">{p.main} / {p.banh}</td>
                      <td className="l">{todayCell(p.today)}</td>
                      <td className={p.next.miss.length ? 'w' : 'z'}>{p.next.miss.length ? `Thiếu ${p.next.miss.length} ngày` : 'Đủ'}</td>
                      <td className="l"><div className={'ts-strip' + (span > 14 ? ' sm' : '')}>{p.cal.map((c) =>
                        <i key={c.date} className={c.st} title={`${short(c.date)}: ${ST_NAME[c.st]}${c.choice ? ' · ' + CH_NAME[c.choice] : ''}${c.pickedAt ? ' · nhận lúc ' + c.pickedAt : ''}`} />)}</div></td>
                    </tr>,
                    isOpen && <tr key={p.code + '-d'} className="ts-detail"><td colSpan="10">
                      <div className="ts-det">
                        {f.length > 0 && <div className="ts-flags">{f.map((x) => <em key={x}>{x}</em>)}</div>}
                        <dl>
                          <dt className="noshow">Không nhận suất ({p.noShow})</dt>
                          <dd>{p.noShow ? p.cal.filter((c) => c.st === 'noshow').map((c) => <span key={c.date}>{short(c.date)} · {CH_NAME[c.choice]}</span>) : <i>Không có</i>}</dd>
                          <dt className="noreg">Ngày làm việc chưa đăng ký ({p.noReg})</dt>
                          <dd>{p.noReg ? p.cal.filter((c) => c.st === 'noreg').map((c) => <span key={c.date}>{short(c.date)}</span>) : <i>Không có</i>}</dd>
                          <dt className="next">13 ngày tới · chưa đăng ký ({p.next.miss.length})</dt>
                          <dd>{p.next.miss.length ? p.next.miss.map((k) => <span key={k}>{short(k)}</span>) : <i>Đã đăng ký đủ {p.next.working} ngày làm việc</i>}</dd>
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
