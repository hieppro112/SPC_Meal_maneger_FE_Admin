import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, I } from './Icon';
import { ODD, ST_NAME, byName, nz, pct1, pctText, tail, versus } from '../utils/mealStats';
import { useDialog } from '../utils/useDialog';

const SORT = { rate: ['Bị bỏ nhiều nhất', (a, b) => b.n / b.of - a.n / a.of], reg: ['Đăng ký nhiều nhất', (a, b) => b.of - a.of] };

/**
 * THỐNG KÊ TỪNG MÓN: món nào bị bỏ nhiều, món nào được đăng ký nhiều. Bánh mà chỉ có 1 loại thì chia theo ngày.
 *  tab = 'main' | 'banh' · days = api.getReport().days (có tên món từng ngày) · meals = suất trong phạm vi đang lọc
 *  avg = { n, of } suất bỏ / suất đã qua giờ ăn của cả công ty · day(k) = ngày dạng ngắn · scope = chữ ghi phạm vi
 *  onMore = chuyển sang xem 30 ngày (null = đang xem 30 ngày hoặc đang lọc 1 ngày)
 */
export default function DishStats({ tab, days, meals, avg, day, scope, onTab, onMore, onClose }) {
  const box = useRef(null), [sort, setSort] = useState('rate');
  useDialog(box, onClose);
  const { rows, perDay } = useMemo(() => {
    const nameOf = Object.fromEntries(days.map((d) => [d.date, tab === 'main' ? d.dish : d.banh])), mainOf = Object.fromEntries(days.map((d) => [d.date, d.dish]));
    const perDay = tab === 'banh' && new Set(Object.values(nameOf)).size === 1, map = new Map();
    meals.forEach((m) => {
      if (m.choice !== tab || (m.st !== 'ate' && m.st !== 'skip')) return;
      const k = perDay ? m.date : nameOf[m.date];
      if (!map.has(k)) map.set(k, { k, name: perDay ? day(k) : k, sub: perDay ? mainOf[k] : '', n: 0, of: 0, dates: new Set() });
      const r = map.get(k);
      r.of++; r.dates.add(m.date); if (m.st === 'skip') r.n++;
    });
    return { perDay, rows: [...map.values()].map((r) => ({ ...r, sub: r.sub || [...r.dates].sort().map(day).join(', ') })) };
  }, [tab, days, meals, day]);
  const list = [...rows].sort((a, b) => SORT[sort][1](a, b) || byName(a.name, b.name));
  const mean = avg.n / (avg.of || 1), worst = [...rows].sort(SORT.rate[1])[0], it = perDay ? 'ngày' : 'món';
  const clear = worst && worst.n >= ODD.min && worst.n / worst.of >= mean * ODD.times, sure = clear && tail(worst.n, worst.of, mean) * rows.length <= 0.05;
  const once = !perDay && rows.every((r) => r.dates.size === 1);

  return createPortal(<div className="ov-zoombg od-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} className="od" role="dialog" aria-modal="true" aria-label="Thống kê từng món" tabIndex={-1}>
      <header>
        <div><small>Thống kê từng món</small><h2>{ST_NAME[tab]}</h2><span>{scope}</span></div>
        <button className="ov-zoom" onClick={onClose} title="Đóng (Esc)"><Icon d={I.x} size={14} w={3} />Đóng</button>
      </header>
      <div className="ds-bar">
        <div className="seg" role="group" aria-label="Loại món">{['main', 'banh'].map((k) => <button key={k} aria-pressed={k === tab} onClick={() => onTab(k)}><i className={'k ' + k} />{ST_NAME[k]}</button>)}</div>
        <div className="seg" role="group" aria-label="Xếp theo">{Object.entries(SORT).map(([k, [n]]) => <button key={k} aria-pressed={k === sort} onClick={() => setSort(k)}>{n}</button>)}</div>
      </div>
      {!list.length ? <div className="empty">Chưa có suất nào qua giờ ăn</div> : <>
        <p className="od-say">{!worst.n ? <>Không có suất nào bị bỏ.</> : sure ? <><b>{worst.name}{perDay && ` (${worst.sub})`}</b> bị bỏ nhiều nhất: {worst.n} trong {worst.of} suất = <b>{pctText(pct1(worst.n, worst.of))}</b>.</>
          : clear ? <>Có {it} bị bỏ cao hơn, nhưng số còn ít nên chưa đủ để kết luận.</> : <>Các {it} bị bỏ gần như nhau, không {it} nào cao hơn hẳn.</>}</p>
        <div className="rtw"><table className="rtbl grid ds-tbl">
          <thead><tr><th className="l">{perDay ? 'Ngày' : 'Món'}</th><th className="l">{perDay ? 'Món chính hôm đó' : 'Ngày có món'}</th><th>Đăng ký</th><th>Suất bỏ</th><th>Tỉ lệ bỏ</th><th className="l">So với trung bình công ty</th></tr></thead>
          <tbody>{list.map((r) => { const [text, tone] = versus(r.n, r.of * mean, 'suất'); return <tr key={r.k}>
            <td className="l"><b>{r.name}</b></td><td className="l sub">{r.sub}</td><td>{nz(r.of)}</td><td className="b">{nz(r.n)}</td><td className="b">{pctText(pct1(r.n, r.of))}</td><td className={'l ' + tone}>{text}</td></tr>; })}</tbody>
          <tfoot><tr><td className="l" colSpan="2">Trung bình công ty <small>cả món chính và bánh</small></td><td>{nz(avg.of)}</td><td>{nz(avg.n)}</td><td>{pctText(pct1(avg.n, avg.of))}</td><td /></tr></tfoot>
        </table></div>
        {once && onMore && <p className="od-note ds-note">Mỗi món mới có 1 ngày, nên có thể do ngày đó vắng chứ chưa chắc do món.<button className="btn sm" onClick={onMore}>Xem 30 ngày qua</button></p>}
      </>}
    </div>
  </div>, document.body);
}
