import { useCallback, useEffect, useMemo, useState } from 'react';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import FoodArt from '../components/FoodArt';
import PhotoZoom from '../components/PhotoZoom';
import { WD, WDL, ddmm, fromKey, hhmm } from '../utils/date';
import { GROUPS, fmtQty, shoppingList } from '../data/recipes';

const TIMING = { after: 'Ăn sau ca', before: 'Ăn trước ca' };
const short = (k) => { const d = fromKey(k); return `${WD[d.getDay()]} ${ddmm(d)}`; };
const long = (k) => { const d = fromKey(k); return `${WDL[d.getDay()]} ${ddmm(d)}`; };
const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const SERVE = 60;   // phút sau giờ ăn vẫn còn người tới nhận (giống NO_SHOW_AFTER)
const gap = (m) => (m >= 60 ? `${Math.floor(m / 60)} giờ ${String(m % 60).padStart(2, '0')}` : `${m} phút`);
/** Khoảng ngày để gợi ý mua: [nhãn, từ ngày thứ, đến ngày thứ] (0 = hôm nay) */
const RANGES = [['today', 'Hôm nay', 0, 0], ['tmr', 'Ngày mai', 1, 1], ['d3', '3 ngày tới', 1, 3], ['d7', '7 ngày tới', 1, 7]];
const EXTRAS = [[0, 'Không'], [0.05, '+5%'], [0.1, '+10%']];

/**
 * Màn CHÍNH của bếp: chuẩn bị suất ăn.
 *  - Trái: HÔM NAY (đã chốt) · mỗi đợt nấu bao nhiêu · đợt nào sắp tới · nguyên liệu
 *  - Phải: ngày đang chọn (mặc định NGÀY MAI) · cùng cách xem + số người chưa đăng ký (có thể tăng)
 *  - Dải "Các ngày tới" để chọn ngày cho ô bên phải
 *  - Gợi ý mua thực phẩm (cuộn xuống) · Nút "Phát suất hôm nay" mở màn quét thẻ
 */
export default function KitchenPlan({ toast, onScan }) {
  const [plan, setPlan] = useState(null);
  const [sel, setSel] = useState(1);   // ngày ở ô bên phải (mặc định ngày mai)
  const [range, setRange] = useState(() => localStorage.getItem('kplan-range') || 'tmr');
  const [extra, setExtra] = useState(() => Number(localStorage.getItem('kplan-extra') ?? 0.05));
  const [now, setNow] = useState(hhmm());
  const [zoom, setZoom] = useState(null);   // { item, note } ảnh đang phóng to
  const closeZoom = useCallback(() => setZoom(null), []);
  useEffect(() => { api.getKitchenPlan().then(setPlan).catch((e) => toast(e.message, 'bad')); }, [toast]);
  useEffect(() => { const t = setInterval(() => setNow(hhmm()), 20000); return () => clearInterval(t); }, []);
  const pickRange = (k) => { setRange(k); localStorage.setItem('kplan-range', k); };
  const pickExtra = (v) => { setExtra(v); localStorage.setItem('kplan-extra', v); };

  const days = plan?.days || [];
  const r = RANGES.find((x) => x[0] === range) || RANGES[1];
  const buy = useMemo(() => shoppingList(days.slice(r[2], r[3] + 1), extra, (d) => short(d.date)), [days, r, extra]);

  if (!plan) return <div className="empty">Đang tải kế hoạch bếp…</div>;
  const t0 = days[0], d = days[sel];
  const week = days.slice(1, 8).reduce((a, x) => a + x.total, 0);
  const buyDays = days.slice(r[2], r[3] + 1);
  const buyTotal = buyDays.reduce((a, x) => a + x.total, 0);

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
      {d && <DayCard d={d} tag={sel === 1 ? 'Ngày mai' : `${sel} ngày nữa`} prev={short(days[sel - 1].date)} onZoom={setZoom} />}
    </div>

    {/* dải các ngày tới */}
    <section className="kp-card kp-next">
      <div className="kp-sh"><h2>Các ngày tới</h2>
        <span>Bấm 1 ngày để xem ở ô bên phải · 7 ngày tới <b>{week}</b> suất (trung bình {Math.round(week / 7)}/ngày) · <em className="kp-plus">+N</em> = người đi làm chưa đăng ký</span></div>
      <div className="kp-days" role="list">
        {days.slice(1).map((x, j) => { const i = j + 1; return (
          <button key={x.date} role="listitem" className={'kp-day' + (i === sel ? ' on' : '')} onClick={() => setSel(i)} aria-pressed={i === sel}
            title={`${long(x.date)} · ${x.menu?.main?.name || ''}: ${x.main} món chính · ${x.banh} bánh${x.miss ? ` · ${x.miss} người đi làm chưa đăng ký` : ''}`}>
            <span className="kp-d">{i === 1 ? 'Mai' : WD[fromKey(x.date).getDay()]} <small>{ddmm(fromKey(x.date))}</small></span>
            <b className="kp-tot">{x.total}</b>
            <span className="kp-dish">{x.menu?.main?.name || '—'}</span>
            {x.miss ? <em className="kp-plus">+{x.miss}</em> : <em className="kp-plus ok">đủ</em>}
          </button>); })}
      </div>
    </section>

    {/* gợi ý mua */}
    <section className="kp-card kp-buy">
      <div className="kp-sh"><h2>Gợi ý mua thực phẩm</h2>
        <span>{buyDays.length > 1 ? `${short(buyDays[0].date)} → ${short(buyDays.at(-1).date)}` : short(buyDays[0].date)} · {buyTotal} suất{extra ? ` · dự phòng ${Math.round(extra * 100)}%` : ''}</span></div>
      <div className="kp-tools">
        <div className="seg" role="group" aria-label="Mua cho">
          {RANGES.map(([k, l]) => <button key={k} aria-pressed={range === k} onClick={() => pickRange(k)}>{l}</button>)}</div>
        <div className="seg" role="group" aria-label="Dự phòng">
          <span className="seg-l">Dự phòng</span>
          {EXTRAS.map(([v, l]) => <button key={v} aria-pressed={extra === v} onClick={() => pickExtra(v)}>{l}</button>)}</div>
        <button className="btn sm" onClick={() => window.print()}><Icon d={I.print} size={16} />In danh sách</button>
      </div>
      {buyTotal ? <div className="kp-groups">
        {GROUPS.map(([g, name]) => {
          const rows = buy.rows.filter((x) => x.group === g);
          if (!rows.length) return null;
          return <div key={g} className={'kp-grp ' + g}>
            <h3>{name}<span>{rows.length}</span></h3>
            {rows.map((x) => <div key={x.key} className="kp-row">
              <span className="nm">{x.name}</span>
              <b className="q">{fmtQty(x.qty, x.unit)}</b>
              {buyDays.length > 1 && <span className="use">{x.uses.length > 3 ? `${x.uses.length} ngày` : x.uses.map((u) => u.split(' · ').slice(0, 2).join(' ')).join(' · ')}</span>}
            </div>)}
          </div>;
        })}
      </div> : <div className="empty">Chưa có suất nào đăng ký trong khoảng này</div>}
      {!!buy.missing.length && <p className="kp-warn"><Icon d={I.alert} size={16} />Món chưa có định lượng (không tính vào danh sách): {buy.missing.join(', ')}</p>}
      <p className="kp-note">Định lượng là số mẫu cho 1 suất (vd. gạo 120 g, sườn 150 g). Số lượng đã làm tròn lên. Các ngày tới còn thay đổi khi nhân viên / quản lý sửa đăng ký.</p>
    </section>
    {zoom && <PhotoZoom item={zoom.item} note={zoom.note} onClose={closeZoom} />}
  </div>;
}

/**
 * 1 ngày: tổng suất · 2 món · bảng đợt ăn · nguyên liệu.
 * Hôm nay (có now): tô đợt sắp tới, làm mờ đợt đã qua. Ngày tới (có prev): báo số người chưa đăng ký.
 */
function DayCard({ d, tag, now, picked, prev, onZoom }) {
  const list = useMemo(() => shoppingList([d]), [d]);
  const isToday = !!now, t = isToday ? mins(now) : 0;
  const next = isToday ? d.slots.find((s) => s.main + s.banh && mins(s.time) >= t) : null;
  const stage = (s) => (!isToday ? '' : mins(s.time) + SERVE <= t ? 'past' : mins(s.time) <= t ? 'serve' : s === next ? 'next' : '');
  const main = d.menu?.main, banh = d.menu?.banh;
  const pic = (item, what, n) => (item
    ? <button className="kp-mimg" onClick={() => onZoom({ item, note: `${what} · ${long(d.date)} · ${n} suất` })} title="Bấm để phóng to ảnh" aria-label={`Phóng to ảnh ${item.name}`}>
        <FoodArt item={item} /></button>
    : <span className="kp-mimg" />);

  return <section className={'kp-card kp-dc' + (isToday ? ' today' : '')}>
    <div className="kp-dh">
      <div><small>{tag}</small><h2>{long(d.date)}</h2></div>
      <b className="kp-big">{d.total}<span>suất</span></b>
    </div>

    <div className="kp-dm">
      <div className="kp-mi">{pic(main, 'Món chính', d.main)}<span><small>Món chính</small><b>{main?.name || '—'}</b></span><em>{d.main}</em></div>
      <div className="kp-mi b">{pic(banh, 'Bánh', d.banh)}<span><small>Bánh</small><b>{banh?.name || '—'}</b></span><em>{d.banh}</em></div>
    </div>

    {isToday
      ? <p className={'kp-flag' + (next ? ' go' : '')}>
          <Icon d={I.clock} size={16} />
          {next ? <span>Đợt tới <b>{next.time}</b> · {next.main + next.banh} suất · còn {gap(mins(next.time) - t)}</span> : <span>{d.slots.some((s) => s.main + s.banh && stage(s) === 'serve') ? 'Đang phát đợt cuối · không còn đợt nào sau' : 'Đã qua hết các đợt hôm nay'}</span>}
          <small>Đã phát {picked}/{d.total}</small>
        </p>
      : <p className={'kp-flag' + (d.miss ? ' warn' : ' ok')}>
          <Icon d={d.miss ? I.alert : I.check} size={16} />
          {d.miss ? <span><b>{d.miss}</b> người đi làm chưa đăng ký · có thể lên tới <b>{d.total + d.miss}</b> suất</span> : <span>Mọi người đi làm đã đăng ký</span>}
          <small>Còn đổi tới hết {prev}</small>
        </p>}

    <div className="kp-db">
      <table className="kp-tbl">
        <thead><tr><th>Đợt</th><th>Ca · OT</th><th>Chính</th><th>Bánh</th><th>Tổng</th></tr></thead>
        <tbody>{d.slots.map((s) => {
          const n = s.main + s.banh, st = n ? stage(s) : '';
          return <tr key={s.time} className={(n ? '' : 'zero ') + st}>
            <td><b>{s.time}</b>{st && <small className="tag">{{ past: 'đã qua', serve: 'đang phát', next: 'sắp tới' }[st]}</small>}</td>
            <td>{s.shiftName} · OT {s.ot}h<small>{TIMING[s.timing]}</small></td>
            <td>{s.main}</td><td>{s.banh}</td><td><b>{n}</b></td></tr>;
        })}</tbody>
        <tfoot><tr><td colSpan={2}>Cả ngày</td><td>{d.main}</td><td>{d.banh}</td><td><b>{d.total}</b></td></tr></tfoot>
      </table>
      <div className="kp-ingw">
        <h3>Nguyên liệu <small>định lượng mẫu × {d.total} suất</small></h3>
        <ul className="kp-ing">
          {list.rows.filter((x) => x.group !== 'pack').map((x) => <li key={x.key}><span>{x.name}</span><b>{fmtQty(x.qty, x.unit)}</b></li>)}
        </ul>
        {!!list.missing.length && <p className="kp-warn"><Icon d={I.alert} size={16} />Chưa có định lượng: {list.missing.join(', ')}</p>}
      </div>
    </div>
  </section>;
}
