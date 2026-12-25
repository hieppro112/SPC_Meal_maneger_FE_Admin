import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon, I } from './Icon';
import { useDialog } from '../utils/useDialog';
import { CUTOFF, SHIFT_GROUPS } from '../data/mockData';
import { ORDER, TIMING, slotsOf, otText } from './MealTimes';

/** Hộp "Hướng dẫn" của màn đăng ký nhóm (nút ? trên đầu trang): ý nghĩa từng loại ô · cách bấm · giờ ăn theo ca. Class tfoot = kiểu ô mẫu dùng chung */
const CELLS = [
  [<i className="sq main tl-k">✓ Chính</i>, 'Đã đăng ký món chính', 'Tên món ở tiêu đề ngày'],
  [<i className="sq banh tl-k">✓ Bánh</i>, 'Đã đăng ký bánh ngọt'],
  [<i className="sq main tl-k tl-pend">Chính<i className="tl-pdot" /></i>, 'Vừa đổi, chưa bấm Xong', 'CHƯA lưu · bấm Xong để lưu'],
  [<i className="sq tl-k tl-k-empty">Chưa ĐK</i>, 'Có OT, chưa đăng ký ăn'],
  [<i className="sq off tl-k" />, 'Không có lịch OT'],
  [<i className="sq tl-k tl-lock"><Icon d={I.lock} size={12} w={3} /></i>, `Đã chốt sổ (sau ${CUTOFF} ngày hôm trước)`, 'Hôm nay luôn chốt · ngày mai chốt từ ' + CUTOFF + ' hôm nay · không đổi, không hủy được'],
  [<i className="sq banh tl-k tl-k-bt">✓ Bánh<em className="tl-bt">Bất thường</em></i>, 'Đã đăng ký bất thường', `Đăng ký sau giờ chốt sổ, chỉ có Bánh`],
  [<i className="sq tl-k tl-k-add">+ ĐK bất thường</i>, 'Ngày đã chốt, chưa có suất', 'Bấm để đăng ký bất thường'],
];

export default function TeamHelp({ onClose }) {
  const box = useRef(null);
  useDialog(box, onClose);
  return createPortal(<div className="ov-zoombg od-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} className="od thelp" role="dialog" aria-modal="true" aria-label="Hướng dẫn đăng ký" tabIndex={-1}>
      <header>
        <div><h2>Hướng dẫn đăng ký</h2></div>
        <button className="ov-zoom" onClick={onClose} title="Đóng (Esc)"><Icon d={I.x} size={14} w={3} />Đóng</button>
      </header>
      <h3>Ý nghĩa các ô</h3>
      <ul className="tfoot th-cells">{CELLS.map(([ic, name, note]) => <li key={name}><span className="th-ic">{ic}</span><div><b>{name}</b>{note && <small>{note}</small>}</div></li>)}</ul>
      <h3>Cách bấm</h3>
      <ul className="th-how">
        <li><b>Đổi món 1 ô:</b> bấm vào ô, lần lượt trống → Chính → Bánh → trống. Đổi hoặc hủy suất đã đăng ký sẽ hỏi lại.</li>
        <li><b>Chọn nhiều ô:</b> bấm Chính, Bánh hoặc Xóa ở mục "Chọn nhiều", rồi kéo qua các ô.</li>
        <li><b>Máy tô sẵn:</b> mỗi lần mở màn, ngày có OT chưa đăng ký được tô sẵn theo thói quen từng người (lần đầu là món chính), ngày đã đăng ký thì giữ nguyên. Kiểm tra lại rồi bấm Xong, chưa bấm Xong là CHƯA đăng ký.</li>
        <li><b>Thói quen:</b> chọn kín cả dòng Bánh hoặc Chính rồi bấm Xong, lần sau máy tô sẵn món đó.</li>
        <li><b>Nút Tự động:</b> tô lại mọi ngày có OT theo thói quen của từng người.</li>
        <li><b>Cả hàng, cả nhóm:</b> dùng nút Chính / Bánh ở cuối hàng của từng người, hoặc ở mục "Chọn tất cả".</li>
      </ul>
      <h3>Giờ ăn theo ca</h3>
      <table className="th-time"><tbody>{ORDER.map((g) => { const list = slotsOf(g); return <tr key={g}><th>{SHIFT_GROUPS[g].name}<small>{TIMING[list[0]?.timing]}</small></th>
        <td>{list.map((s) => <span key={s.time}><b>{s.time}–{s.end}</b>OT {s.ots.map(otText).join(' / ')}h</span>)}</td></tr>; })}</tbody></table>
    </div>
  </div>, document.body);
}
