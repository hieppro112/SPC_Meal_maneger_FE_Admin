import { useEffect } from 'react';
import { Icon } from './Icon';
import { keep2 } from '../utils/text';

/** Hộp xác nhận. modal: { tone:'warn'|'danger', icon, title, body, ok, no?, onOk } */
export default function Modal({ modal, onClose }) {
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'modal ' + modal.tone} role="dialog" aria-modal="true">
        <div className="ic"><Icon d={modal.icon} size={26} /></div>
        <h2>{keep2(modal.title)}</h2><p>{keep2(modal.body)}</p>
        <div className="acts">
          <button className="btn" onClick={onClose}>{modal.no || 'Không'}</button>
          <button className="btn primary" autoFocus onClick={() => { modal.onOk(); onClose(); }}>{modal.ok}</button>
        </div>
      </div>
    </div>
  );
}
