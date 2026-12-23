import { useRef } from 'react';
import { createPortal } from 'react-dom';
import FoodArt from './FoodArt';
import { Icon, I } from './Icon';
import { useDialog } from '../utils/useDialog';

/** Xem ảnh món phóng to: bấm nền tối, nút Đóng hoặc Esc để đóng. onClose nên cố định (useCallback). */
export default function PhotoZoom({ item, note, onClose }) {
  const box = useRef(null);
  useDialog(box, onClose);
  return createPortal(<div className="ov-zoombg pz-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <figure ref={box} className="pz" tabIndex={-1} role="dialog" aria-modal="true" aria-label={item.name}>
      <button className="pz-x" onClick={onClose} title="Đóng (Esc)" aria-label="Đóng"><Icon d={I.x} size={20} w={3} /></button>
      <div className="pz-img"><FoodArt item={item} fit big /></div>
      <figcaption><b>{item.name}</b>{note && <span>{note}</span>}</figcaption>
    </figure>
  </div>, document.body);
}
