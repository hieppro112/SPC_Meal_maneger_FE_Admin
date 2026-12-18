import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon, I } from './Icon';
import { useDialog } from '../utils/useDialog';

/**
 * Hộp xem biểu đồ (màn Thống kê toàn công ty: biểu đồ cột tạm để sau nút "Xem biểu đồ" cho màn chính gọn).
 * Bấm cột trong hộp vẫn lọc số liệu bên dưới, hộp vẫn mở. Dùng luôn cho hộp "Xem tất cả" của bảng tổng hợp dài (tổ / ngày).
 * title · sub (đang xem gì) · tools (nút thêm, vd. Bỏ lọc / ô tìm) · icon (mặc định biểu đồ) · children
 */
export default function ChartBox({ title, sub, tools, icon = I.chart, onClose, children }) {
  const box = useRef(null);
  useDialog(box, onClose);
  return createPortal(<div className="ov-zoombg od-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} className="od ckc" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
      <header>
        <span className="ckc-ic"><Icon d={icon} size={20} w={2.6} /></span>
        <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
        {tools}
        <button className="ov-zoom" onClick={onClose} title="Đóng (Esc)"><Icon d={I.x} size={14} w={3} />Đóng</button>
      </header>
      {children}
    </div>
  </div>, document.body);
}
