import { useEffect, useMemo, useState } from 'react';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import FoodArt from '../components/FoodArt';
import { WD, WDL, ddmm, fromKey, hhmm } from '../utils/date';
import { GROUPS, fmtQty, shoppingList } from '../data/recipes';

const TIMING = { after: 'Ăn sau ca', before: 'Ăn trước ca' };
const short = (k) => { const d = fromKey(k); return `${WD[d.getDay()]} ${ddmm(d)}`; };
const long = (k) => { const d = fromKey(k); return `${WDL[d.getDay()]} ${ddmm(d)}`; };
/** Khoảng ngày để gợi ý mua: [nhãn, từ ngày thứ, đến ngày thứ] (0 = hôm nay) */
const RANGES = [['today', 'Hôm nay', 0, 0], ['tmr', 'Ngày mai', 1, 1], ['d3', '3 ngày tới', 1, 3], ['d7', '7 ngày tới', 1, 7]];
const EXTRAS = [[0, 'Không'], [0.05, '+5%'], [0.1, '+10%']];

/**
 * Màn CHÍNH của bếp: chuẩn bị suất ăn các ngày tới.
 *  - Số suất từng ngày (14 ngày) · bấm 1 ngày để xem chia theo đợt + nguyên liệu của ngày đó
 *  - Gợi ý mua thực phẩm theo định lượng mẫu × số suất (chọn khoảng ngày + dự phòng)
 *  - Nút "Phát suất hôm nay" mở màn quét thẻ (màn phụ)
 */
export default function KitchenPlan({ toast, onScan }) {
  const [plan, setPlan] = useState(null);
  const [sel, setSel] = useState(1);   // ngày đang xem (mặc định ngày mai)
  const [range, setRange] = useState(() => localStorage.getItem('kplan-range') || 'tmr');
  const [extra, setExtra] = useState(() => Number(localStorage.getItem('kplan-extra') ?? 0.05));
  const [now, setNow] = useState(hhmm());
  useEffect(() => { api.getKitchenPlan().then(setPlan).catch((e) => toast(e.message, 'bad')); }, [toast]);
  useEffect(() => { const t = setInterval(() => setNow(hhmm()), 20000); return () => clearInterval(t); }, []);
  const pickRange = (k) => { setRange(k); localStorage.setItem('kplan-range', k); };
  const pickExtra = (v) => { setExtra(v); localStorage.setItem('kplan-extra', v); };

  const days = plan?.days || [];
  const r = RANGES.find((x) => x[0] === range) || RANGES[1];
  const buy = useMemo(() => shoppingList(days.slice(r[2], r[3] + 1), extra, (d) => short(d.date)), [days, r, extra]);
  const dayList = useMemo(() => shoppingList(days[sel] ? [days[sel]] : []), [days, sel]);

  if (!plan) return <div className="empty">Đang tải kế hoạch bếp…</div>;
  const t0 = days[0], t1 = days[1], d = days[sel];
  const week = days.slice(1, 8).reduce((a, x) => ({ main: a.main + x.main, banh: a.banh + x.banh }), { main: 0, banh: 0 });
  const max = Math.max(1, ...days.map((x) => x.total));
  const buyDays = days.slice(r[2], r[3] + 1);
  const buyTotal = buyDays.reduce((a, x) => a + x.total, 0);

  return <div className="kplan">
    <div className="kp-head">
      <div className="kp-title"><b>Chuẩn bị suất ăn</b><span>Kế hoạch 14 ngày · số liệu lúc {plan.generatedAt}</span></div>
      <div className="kp-head-r">
        <button className="btn kp-go" onClick={onScan}><Icon d={I.scan} size={20} />Phát suất hôm nay<em>{plan.picked}/{t0.total}</em></button>
        <div className="kclock"><Icon d={I.clock} size={18} />{now}</div>
      </div>
    </div>

    {/* 3 ô tóm tắt */}
    <div className="kp-kpis">
      <div className="kp-kpi today">
        <small><Icon d={I.lock} size={13} w={3} />Hôm nay · đã chốt</small>
        <b>{t0.total}<span>suất</span></b>
        <p>{t0.menu?.main?.name} <em>{t0.main}</em> · Bánh ngọt <em>{t0.banh}</em></p>
        <div className="kbar sm"><i style={{ width: (t0.total ? (plan.picked / t0.total) * 100 : 0) + '%' }} /></div>
        <p className="sub">Đã phát {plan.picked} · còn {t0.total - plan.picked}</p>
      </div>
      <div className="kp-kpi tmr">
        <small>Ngày mai · {short(t1.date)}</small>
        <b>{t1.total}<span>suất</span></b>
        <p>{t1.menu?.main?.name} <em>{t1.main}</em> · Bánh ngọt <em>{t1.banh}</em></p>
        <p className="sub">{t1.miss ? `${t1.miss} người đi làm chưa đăng ký — số có thể tăng` : 'Mọi người đi làm đã đăng ký'}</p>
      </div>
      <div className="kp-kpi week">
        <small>7 ngày tới</small>
        <b>{week.main + week.banh}<span>suất</span></b>
        <p>Món chính <em>{week.main}</em> · Bánh ngọt <em>{week.banh}</em></p>
        <p className="sub">Trung bình {Math.round((week.main + week.banh) / 7)} suất / ngày</p>
      </div>
    </div>

    {/* 14 ngày */}
    <section className="kp-card">
      <div className="kp-sh"><h2><i>1</i>Số suất từng ngày</h2><span>Bấm 1 ngày để xem chia theo đợt và nguyên liệu · các ngày tới còn thay đổi tới hết ngày hôm trước</span></div>
      <div className="kp-days" role="list">
        {days.map((x, i) => (
          <button key={x.date} role="listitem" className={'kp-day' + (i === sel ? ' on' : '') + (x.isToday ? ' today' : '')} onClick={() => setSel(i)} aria-pressed={i === sel}>
            <span className="kp-d">{short(x.date)}</span>
            <span className="kp-img">{x.menu?.main && <FoodArt item={x.menu.main} />}</span>
            <span className="kp-dish">{x.menu?.main?.name || '—'}</span>
            <span className="kp-bar"><i className="m" style={{ height: (x.main / max) * 100 + '%' }} /><i className="b" style={{ height: (x.banh / max) * 100 + '%' }} /></span>
            <b className="kp-tot">{x.total}</b>
            <span className="kp-mb"><em className="m">{x.main}</em><em className="b">{x.banh}</em></span>
            <span className={'kp-st' + (x.isToday ? ' lock' : '')}>{x.isToday ? 'Đã chốt' : x.miss ? `+${x.miss} chưa ĐK` : 'Đủ'}</span>
          </button>))}
      </div>
      <div className="kp-key"><span><i className="m" />Món chính</span><span><i className="b" />Bánh ngọt</span><span>"+N chưa ĐK" = số người đi làm chưa đăng ký, có thể đăng ký thêm</span></div>
    </section>

    {/* chi tiết 1 ngày */}
    {d && <div className="kp-two">
      <section className="kp-card">
        <div className="kp-sh"><h2><i>2</i>{long(d.date)}{d.isToday && <span className="kp-lock"><Icon d={I.lock} size={12} w={3} />đã chốt</span>}</h2></div>
        <div className="kp-menu">
          <div className="kp-mi"><span className="kp-mimg"><FoodArt item={d.menu.main} /></span><div><small>Món chính</small><b>{d.menu.main.name}</b><em>{d.main} suất</em></div></div>
          <div className="kp-mi b"><span className="kp-mimg"><FoodArt item={d.menu.banh} /></span><div><small>Bánh</small><b>{d.menu.banh.name}</b><em>{d.banh} suất</em></div></div>
        </div>
        <table className="kp-tbl">
          <thead><tr><th>Đợt</th><th>Ca · OT</th><th>Món chính</th><th>Bánh</th><th>Tổng</th></tr></thead>
          <tbody>{d.slots.map((s) => <tr key={s.time} className={s.main + s.banh ? '' : 'zero'}>
            <td><b>{s.time}</b></td>
            <td>{s.shiftName} · OT {s.ot}h<small>{TIMING[s.timing]}</small></td>
            <td>{s.main}</td><td>{s.banh}</td><td><b>{s.main + s.banh}</b></td></tr>)}</tbody>
          <tfoot><tr><td colSpan={2}>Cả ngày</td><td>{d.main}</td><td>{d.banh}</td><td><b>{d.total}</b></td></tr></tfoot>
        </table>
        <p className="kp-note">Đi làm {d.working} người · {d.miss ? <b>{d.miss} chưa đăng ký</b> : 'đã đăng ký đủ'}{!d.isToday && ' · số suất có thể còn đổi tới hết ngày hôm trước'}</p>
      </section>

      <section className="kp-card">
        <div className="kp-sh"><h2><i>3</i>Nguyên liệu cho ngày này</h2><span>Theo định lượng mẫu × {d.total} suất</span></div>
        <ul className="kp-ing">
          {dayList.rows.filter((x) => x.group !== 'pack').map((x) => <li key={x.key}><span>{x.name}</span><b>{fmtQty(x.qty, x.unit)}</b></li>)}
        </ul>
        {!!dayList.missing.length && <p className="kp-warn"><Icon d={I.alert} size={16} />Chưa có định lượng: {dayList.missing.join(', ')}</p>}
      </section>
    </div>}

    {/* gợi ý mua */}
    <section className="kp-card kp-buy">
      <div className="kp-sh"><h2><i>4</i>Gợi ý mua thực phẩm</h2>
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
  </div>;
}
