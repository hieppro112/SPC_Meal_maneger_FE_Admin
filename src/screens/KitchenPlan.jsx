import { useCallback, useEffect, useState } from 'react';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import FoodArt from '../components/FoodArt';
import PhotoZoom from '../components/PhotoZoom';
import { WD, WDL, ddmm, fromKey, hhmm } from '../utils/date';
import Loading from '../components/Loading';
import { nz } from '../utils/mealStats';
import { groupSlots, otsText } from '../utils/mealSlots';
import { CUTOFF } from '../data/mockData';

const TIMING = { after: 'Ăn sau ca', before: 'Ăn trước ca' };
const short = (k) => { const d = fromKey(k); return `${WD[d.getDay()]} ${ddmm(d)}`; };
const long = (k) => { const d = fromKey(k); return `${WDL[d.getDay()]} ${ddmm(d)}`; };
const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
/** Tên món dài thì chữ nhỏ lại 1 nấc (vẫn xuống dòng được, không cắt chữ) */
const nameCls = (it) => ((it?.name || '').length > 22 ? 'xl' : (it?.name || '').length > 11 ? 'l' : undefined);
const gap = (m) => (m >= 60 ? `${Math.floor(m / 60)} giờ ${String(m % 60).padStart(2, '0')}` : `${m} phút`);

/**
 * Màn CHÍNH của bếp: chuẩn bị suất ăn.
 *  - Trái: HÔM NAY (đã chốt) · mỗi đợt nấu bao nhiêu · đợt nào sắp tới
 *  - Phải: ngày đang chọn (mặc định NGÀY MAI) · cùng cách xem + số người chưa đăng ký (có thể tăng)
 *  - Dải "Các ngày tới" để chọn ngày cho ô bên phải
 *  - Nút "Phát suất hôm nay" mở màn quét thẻ
 */
export default function KitchenPlan({ toast, onScan }) {
  const [plan, setPlan] = useState(null);
  const [sel, setSel] = useState(1);   // ngày ở ô bên phải (mặc định ngày mai)
  const [now, setNow] = useState(hhmm());
  const [zoom, setZoom] = useState(null);   // { item, note } ảnh đang phóng to
  const closeZoom = useCallback(() => setZoom(null), []);
  useEffect(() => { api.getKitchenPlan().then((p) => setPlan({ ...p, days: p.days.map((d) => ({ ...d, slots: groupSlots(d.slots, ['main', 'banh']) })) })).catch((e) => toast(e.message, 'bad')); }, [toast]);
  useEffect(() => { const t = setInterval(() => setNow(hhmm()), 20000); return () => clearInterval(t); }, []);

  const days = plan?.days || [];

  if (!plan) return <Loading kind="stats" text="Đang tải kế hoạch bếp…" />;
  const t0 = days[0], d = days[sel];
  const week = days.slice(1, 8).reduce((a, x) => a + x.total, 0);

  return <div className="kplan">
    <div className="kp-head">
      <div className="kp-title"><b>Chuẩn bị suất ăn</b><span>Số liệu lúc {plan.generatedAt}</span></div>
      <div className="kp-head-r">
        <button className="btn kp-go" onClick={onScan}><Icon d={I.scan} size={17} />Phát suất hôm nay<em>{plan.picked}/{t0.total}</em></button>
        <div className="kclock"><Icon d={I.clock} size={15} />{now}</div>
      </div>
    </div>

    {/* hôm nay + ngày đang chọn */}
    <div className="kp-pair">
      <DayCard d={t0} tag={<><Icon d={I.lock} size={12} w={3} />Hôm nay · đã chốt</>} now={now} picked={plan.picked} onZoom={setZoom} />
      {d && <DayCard d={d} tag={sel === 1 ? 'Ngày mai' : `${sel} ngày nữa`} prev={short(days[sel - 1].date)} closed={sel === 1 && api.isClosed(now)} onZoom={setZoom} />}
    </div>

    {/* dải các ngày tới */}
    <section className="kp-card kp-next">
      <div className="kp-sh"><h2>Các ngày tới</h2>
        <span>Bấm 1 ngày để xem ở ô bên phải · 7 ngày tới <b>{week}</b> suất (trung bình {Math.round(week / 7)}/ngày) · <em className="kp-plus">+N</em> = người có OT chưa đăng ký ăn</span></div>
      <div className="kp-days" role="list">
        {days.slice(1).map((x, j) => { const i = j + 1; return (
          <button key={x.date} role="listitem" className={'kp-day' + (i === sel ? ' on' : '')} onClick={() => setSel(i)} aria-pressed={i === sel}
            title={`${long(x.date)} · ${x.menu?.main?.name || ''}: ${x.main} món chính · ${x.banh} bánh${x.miss ? ` · ${x.miss} người có OT chưa đăng ký ăn` : ''}`}>
            <span className="kp-d">{i === 1 ? 'Mai' : WD[fromKey(x.date).getDay()]} <small>{ddmm(fromKey(x.date))}</small></span>
            <b className="kp-tot">{x.total}</b>
            <span className="kp-dish">{x.menu?.main?.name || '—'}</span>
            {x.miss ? <em className="kp-plus">+{x.miss}</em> : <em className="kp-plus ok">đủ</em>}
          </button>); })}
      </div>
    </section>

    {zoom && <PhotoZoom item={zoom.item} note={zoom.note} onClose={closeZoom} />}
  </div>;
}

/**
 * 1 ngày: 2 món (số suất từng món) · bảng đợt ăn.
 * Hôm nay (có now): tô đợt sắp tới, làm mờ đợt đã qua. Ngày tới (có prev): báo số người chưa đăng ký.
 */
function DayCard({ d, tag, now, picked, prev, closed, onZoom }) {
  const isToday = !!now, t = isToday ? mins(now) : 0;
  const next = isToday ? d.slots.find((s) => s.main + s.banh && mins(s.time) >= t) : null;
  // hết khung giờ ăn (s.end) là bếp không phát nữa → "đã qua"
  const stage = (s) => (!isToday ? '' : mins(s.end) < t ? 'past' : mins(s.time) <= t ? 'serve' : s === next ? 'next' : '');
  const main = d.menu?.main, banh = d.menu?.banh;
  const pic = (item, what, n) => (item
    ? <button className="kp-mimg" onClick={() => onZoom({ item, note: `${what} · ${long(d.date)} · ${n} suất` })} title="Bấm để phóng to ảnh" aria-label={`Phóng to ảnh ${item.name}`}>
        <FoodArt item={item} /></button>
    : <span className="kp-mimg" />);

  return <section className={'kp-card kp-dc' + (isToday ? ' today' : '')}>
    <div className="kp-dh">
      <h2>{long(d.date)}</h2><small>{tag}</small>
    </div>

    <div className="kp-dm">
      <div className="kp-mi">{pic(main, 'Món chính', d.main)}<span><small>Món chính</small><b className={nameCls(main)}>{main?.name || '—'}</b><em>{d.main}<small>suất</small></em></span></div>
      <div className="kp-mi b">{pic(banh, 'Bánh', d.banh)}<span><small>Bánh</small><b className={nameCls(banh)}>{banh?.name || '—'}</b><em>{d.banh}<small>suất</small></em></span></div>
    </div>

    {isToday
      ? <p className={'kp-flag' + (next ? ' go' : '')}>
          <Icon d={I.clock} size={16} />
          {next ? <span>Đợt tới <b>{next.time}</b> · {next.main + next.banh} suất · còn {gap(mins(next.time) - t)}</span> : <span>{d.slots.some((s) => s.main + s.banh && stage(s) === 'serve') ? 'Đang phát đợt cuối · không còn đợt nào sau' : 'Đã qua hết các đợt hôm nay'}</span>}
          <small>Đã phát {picked}/{d.total}</small>
        </p>
      : <p className={'kp-flag' + (d.miss ? ' warn' : ' ok')}>
          <Icon d={d.miss ? I.alert : I.check} size={16} />
          {d.miss ? <span><b>{d.miss}</b> người có OT chưa đăng ký ăn · có thể lên tới <b>{d.total + d.miss}</b> suất</span> : <span>Mọi người có OT đã đăng ký ăn</span>}
          <small>{closed ? `Đã chốt lúc ${CUTOFF} · chỉ thêm được bánh` : `Còn đổi tới ${CUTOFF} ${prev}`}</small>
        </p>}

    <div className="kp-db">
      <table className="kp-tbl">
        <thead><tr><th>Đợt</th><th>Ca · OT</th><th>Chính</th><th>Bánh</th><th>Tổng</th></tr></thead>
        <tbody>{d.slots.map((s) => {
          const n = s.main + s.banh, st = n ? stage(s) : '';
          return <tr key={s.group + s.time} className={(n ? '' : 'zero ') + st}>
            <td><b>{s.time}</b>{st && <small className="tag">{{ past: 'đã qua', serve: 'đang phát', next: 'sắp tới' }[st]}</small>}</td>
            <td>{s.shiftName} · {otsText(s.ots)}<small>{TIMING[s.timing]}</small></td>
            <td>{nz(s.main)}</td><td>{nz(s.banh)}</td><td><b>{nz(n)}</b></td></tr>;
        })}</tbody>
        <tfoot><tr><td colSpan={2}>Cả ngày</td><td>{nz(d.main)}</td><td>{nz(d.banh)}</td><td><b>{nz(d.total)}</b></td></tr></tfoot>
      </table>
    </div>
  </section>;
}
