import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, I } from './Icon';
import { ODD, ODD_KINDS, oddRows, pctText, timesText } from '../utils/mealStats';

const LEVELS = [['all', 'Nặng nhất', 'Nơi / người'], ['plant', 'Xưởng'], ['dept', 'Tổ', 'Tổ / bộ phận'], ['person', 'Nhân viên']];   // [khóa, tên trên nút, tên cột]
const KIND_KEY = { skip: 'skip', walk: 'walk', miss: 'wait' };   // màu ô vuông trước tên loại (cùng màu biểu đồ)

/**
 * Bảng ĐIỂM BẤT THƯỜNG: mỗi xưởng / tổ / nhân viên 1 dòng, hiện trước ODD.top dòng đáng xem nhất (quy tắc: utils/mealStats.js → findOdd).
 * Mở ra ở mục "Nặng nhất" (gộp mọi mức) để không bỏ sót dòng nặng nằm ở mức khác. Bấm dòng = mở trang chi tiết (OddDetail).
 * Nút phóng to: bảng mở ra toàn màn hình, chữ lớn hơn, hiện đủ mọi dòng (Esc / bấm ra ngoài / nút Đóng).
 *  odd        = kết quả findOdd
 *  f          = bộ lọc đang chọn { plant, dept, date } → hiện đường dẫn "Toàn công ty › Xưởng 2 › …"
 *  future     = đang xem ngày tới (chỉ có loại chưa đăng ký) · oneDay = chỉ xem 1 ngày
 *  day(k)     = ngày dạng ngắn "T6 11/12"
 *  onOpen(x)  = bấm 1 dòng · onBack(dim) = bỏ lọc về 'all' | 'plant' · closeOn = đổi giá trị → đóng bảng phóng to
 */
export default function OddTable({ odd, f, future, oneDay, day, onOpen, onBack, closeOn }) {
  const [lv, setLv] = useState('all');
  const [kindPick, setKind] = useState('');
  const [full, setFull] = useState(false);
  const [big, setBig] = useState(false);  // đang phóng to
  const zoomBtn = useRef(null), was = useRef(false);
  useEffect(() => { setBig(false); }, [closeOn]);
  useEffect(() => {
    if (big !== was.current) { was.current = big; zoomBtn.current?.focus({ preventScroll: true }); }   // bảng chuyển chỗ → giữ con trỏ bàn phím ở nút này
    if (!big) return undefined;
    const esc = (e) => { if (e.key === 'Escape') setBig(false); }, old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = old; };
  }, [big]);
  const kinds = Object.keys(ODD_KINDS).filter((k) => !future || k === 'miss');
  const kind = kinds.includes(kindPick) ? kindPick : '';
  const view = Object.fromEntries(LEVELS.map(([k]) => [k, oddRows(k === 'all' ? [...odd.plant, ...odd.dept, ...odd.person] : odd[k], kind)]));
  const rows = view[lv], shown = full || big ? rows : rows.slice(0, ODD.top);
  const go = (k) => { setLv(k); setFull(false); };
  const dates = (l) => (big ? l.map(day).join(', ') : l.length > 2 ? <><b>{l.length} ngày</b><span className="mut">gần nhất {day(l[l.length - 1])}</span></> : l.map(day).join(', '));   // phóng to thì đủ chỗ ghi hết

  const card = <div className={'rcard ov-odd' + (big ? ' big' : '')} {...(big && { role: 'dialog', 'aria-modal': true, 'aria-label': 'Điểm bất thường' })}>
    <div className="ov-head">
      <h3><Icon d={I.alert} size={15} w={2.6} />Điểm bất thường</h3>
      <div className="seg" role="group" aria-label="Xem bất thường theo">
        {LEVELS.map(([k, n]) => <button key={k} aria-pressed={lv === k} onClick={() => go(k)}>{n}<i className={'n' + (view[k].length ? ' hot' : '')}>{view[k].length}</i></button>)}
      </div>
      <div className="ov-tools">
        {kinds.length > 1 && <select className={'ov-sel' + (kind ? ' on' : '')} aria-label="Lọc theo loại bất thường" value={kind} onChange={(e) => { setKind(e.target.value); setFull(false); }}>
          <option value="">Mọi loại</option>
          {kinds.map((k) => <option key={k} value={k}>{ODD_KINDS[k][0]}</option>)}
        </select>}
        <details className="ov-help"><summary className="ov-zoom" title="Quy tắc" aria-label="Quy tắc">{big ? 'Quy tắc' : '?'}</summary>
          <div>
            <p>Mỗi xưởng, tổ, nhân viên được so với <b>trung bình công ty</b> (tỉ lệ của toàn bộ nhân viên, cùng ngày và giờ ăn đang xem). Chỉ báo khi có từ {ODD.min} lần, tỉ lệ gấp {timesText(ODD.times)} lần trung bình trở lên, và mức chênh đó khó có thể do ngẫu nhiên.</p>
            <p>Càng nhiều người, càng nhiều ngày thì ngưỡng tự chặt hơn, để bảng không đầy những người bình thường.</p>
            <p><b>Cao</b>: gấp {ODD.timesHigh} lần trung bình trở lên và gần như chắc chắn. Mức Cao nằm trên, rồi tới nơi vượt nhiều nhất.</p>
            <p>Suất "hôm nay chưa nhận" không tính. Bấm 1 dòng để xem chi tiết.</p>
          </div></details>
        <button ref={zoomBtn} className="ov-zoom" onClick={() => setBig(!big)} title={big ? 'Đóng (Esc)' : 'Phóng to bảng này'} aria-label={big ? 'Đóng bảng phóng to' : 'Phóng to bảng điểm bất thường'}>
          <Icon d={big ? I.x : I.zoom} size={16} w={2.6} />{big && 'Đóng'}</button>
      </div>
    </div>
    {(f.plant || f.dept) && <nav className="ov-crumb" aria-label="Đang xem trong">
      <button onClick={() => onBack('all')}>Toàn công ty</button>
      {f.plant && <>›{f.dept ? <button onClick={() => onBack('plant')}>{f.plant}</button> : <b>{f.plant}</b>}</>}
      {f.dept && <>›<b>{f.dept}</b></>}
      {f.date && <em>{day(f.date)}</em>}
    </nav>}
    {rows.length ? <><div className="rtw"><table className="rtbl grid ov-tbl">
      <thead><tr><th className="l">Mức</th><th className="l">{LEVELS.filter(([k]) => k === lv).map(([, n, col]) => col || n)}</th><th className="l">Bất thường</th><th>Số lần</th><th title="Dòng dưới là trung bình công ty">Tỉ lệ</th><th className="l">{lv === 'person' ? 'Ngày nào' : lv === 'all' ? 'Ai / ngày nào' : 'Bao nhiêu người'}</th></tr></thead>
      <tbody>
        {shown.map((x) => { const [a, ...more] = x.items; return <tr key={x.dim + x.id} onClick={() => onOpen(x)} title="Bấm để xem chi tiết">
          <td className="l"><span className={'ov-lv ' + (a.high ? 'hi' : 'mid')}>{a.high ? 'Cao' : 'Theo dõi'}</span></td>
          <td className="l who"><button className="ov-pick"><b>{x.who}</b></button><small className="bl">{x.sub}</small></td>
          <td className="l what"><i className={'k ' + KIND_KEY[a.kind]} /> <b>{ODD_KINDS[a.kind][0]}{a.date && ` · ${day(a.date)}`}</b>
            {(a.streak > 1 || a.more > 0) && <small className="bl">{a.streak > 1 ? `${a.streak} lần liền nhau` : `và ${a.more} ngày khác`}</small>}
            {more.map((m) => <small key={m.kind} className="bl"><i className={'k ' + KIND_KEY[m.kind]} /> {ODD_KINDS[m.kind][0]}{m.date && ` · ${day(m.date)}`}: {m.n}/{m.of} {m.unit} ({pctText(m.rate)})</small>)}</td>
          <td className="b">{a.n}<small className="bl">trong {a.of} {a.unit}</small></td>
          <td className="b">{pctText(a.rate)}<small className="bl">công ty {pctText(a.avg)}</small></td>
          {x.dim === 'person' ? <td className="l days">{dates(a.dates)}</td> : <td className="l"><b>{a.hit} người</b><small className="bl">trong {a.people} người</small></td>}
        </tr>; })}
      </tbody>
    </table></div>
    {rows.length > ODD.top && !big && <div className="ov-more">{full ? `Tất cả ${rows.length} dòng` : `${ODD.top} dòng đáng xem nhất trong ${rows.length}`}<button onClick={() => setFull(!full)}>{full ? 'Thu gọn' : 'Xem tất cả'}</button></div>}</>
      : <div className="empty">{lv === 'person' && oneDay ? 'Một ngày chưa đủ để nói ai bất thường. Chọn 7 hoặc 30 ngày để xét từng người.'
        : <><Icon d={I.check} size={18} w={3} /> Không có điểm bất thường trong phạm vi này</>}</div>}
  </div>;
  return big ? <><div className="rcard ov-odd" aria-hidden="true" />{createPortal(<div className="ov-zoombg" onClick={(e) => { if (e.target === e.currentTarget) setBig(false); }}>{card}</div>, document.body)}</> : card;
}
