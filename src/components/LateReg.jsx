import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, I } from './Icon';
import { useDialog } from '../utils/useDialog';
import { ddmm, fromKey } from '../utils/date';

/**
 * Hộp "Đăng ký bất thường" ở màn quản lý: ngày đã chốt sổ (hôm nay; ngày mai sau 14:00 hôm nay), chọn những người CHƯA có suất
 * ngày đó để đăng ký thêm — chỉ Bánh ngọt, tính là đăng ký bất thường. Người có OT xếp trước, người không có OT xếp sau.
 *  di = ngày đang xem (chỉ số trong days của người) · days = [{ i, name, date }] các ngày đã chốt (≥ 2 ngày → hiện nút chuyển ngày)
 *  people = [{ code, name, shift: { name }, days }] (đã lọc: chưa có suất ngày di) · cut = giờ chốt sổ của ngày đó (chữ)
 *  onDay(i) · onOk(codes) · onClose
 */
export default function LateReg({ di, days, people, cut, onDay, onOk, onClose }) {
  const box = useRef(null);
  useDialog(box, onClose);
  const [pick, setPick] = useState(() => new Set());
  const name = days.find((x) => x.i === di)?.name || '';
  const work = people.filter((m) => !m.days[di].isOff), off = people.filter((m) => m.days[di].isOff);
  const flip = (c) => setPick((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n; });
  const allWork = work.length > 0 && work.every((m) => pick.has(m.code));
  const toggleWork = () => setPick((s) => { const n = new Set(s); work.forEach((m) => (allWork ? n.delete(m.code) : n.add(m.code))); return n; });

  const Row = (m) => {
    const d = m.days[di];
    return <label key={m.code} className={'dkbt-row' + (pick.has(m.code) ? ' on' : '')}>
      <input type="checkbox" checked={pick.has(m.code)} onChange={() => flip(m.code)} />
      <span className="av" aria-hidden="true">{m.name.split(' ').slice(-1)[0][0]}</span>
      <span className="who"><b>{m.name}</b><small>{m.code} · {m.shift.name}{d.mealTime && ` · ăn ${d.mealTime}`}</small></span>
      {d.isOff && <em>chưa có OT</em>}
    </label>;
  };

  return createPortal(<div className="ov-zoombg od-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} className="od dkbt-dlg" role="dialog" aria-modal="true" aria-label={`Đăng ký bất thường ${name}`} tabIndex={-1}>
      <header>
        <span className="ic"><Icon d={I.clock} size={20} w={2.6} /></span>
        <div><h2>Đăng ký bất thường · {name}</h2>
          <p>Suất {name} đã chốt sổ lúc <b>{cut}</b>. Người chưa có suất vẫn đăng ký được nhưng <b>chỉ Bánh ngọt</b>, và được tính là đăng ký bất thường.</p>
          {days.length > 1 && <div className="seg mini" role="group" aria-label="Ngày đăng ký bất thường">
            {days.map((x) => <button key={x.i} aria-pressed={x.i === di} onClick={() => onDay(x.i)}>{x.name} {ddmm(fromKey(x.date))}</button>)}</div>}</div>
        <button className="ov-zoom" onClick={onClose} title="Đóng (Esc)"><Icon d={I.x} size={14} w={3} />Đóng</button>
      </header>
      {!people.length ? <div className="empty">Mọi người trong danh sách đã có suất {name}.</div> : <>
        {work.length > 0 && <div className="dkbt-grp">
          <div className="dkbt-gh"><b>Có OT · chưa đăng ký ăn</b><span>{work.length} người</span>
            <button className="lnk" onClick={toggleWork}>{allWork ? 'Bỏ chọn' : 'Chọn tất cả'}</button></div>
          <div className="dkbt-list">{work.map(Row)}</div>
        </div>}
        {off.length > 0 && <div className="dkbt-grp">
          <div className="dkbt-gh"><b>Chưa có lịch OT · có thể tăng ca đột xuất</b><span>{off.length} người</span></div>
          <div className="dkbt-list">{off.map(Row)}</div>
        </div>}
      </>}
      <footer>
        <span>{pick.size ? <>Đã chọn <b>{pick.size}</b> người · mỗi người 1 suất Bánh ngọt</> : 'Chọn người cần đăng ký thêm'}</span>
        <button className="btn" onClick={onClose}>Thôi</button>
        <button className="btn primary" disabled={!pick.size} onClick={() => onOk([...pick])}><Icon d={I.check} size={16} w={3} />Đăng ký Bánh ngọt{pick.size > 0 && ` (${pick.size})`}</button>
      </footer>
    </div>
  </div>, document.body);
}
