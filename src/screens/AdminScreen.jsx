import { useEffect, useState } from 'react';
import * as api from '../api';
import FoodArt from '../components/FoodArt';
import { Icon, I } from '../components/Icon';
import { WD, ddmm, fromKey } from '../utils/date';

/** Màn IT: sửa tên + ảnh món cho 15 ngày */
export default function AdminScreen({ toast, ask }) {
  const [menu, setMenu] = useState(null);
  const load = () => api.getMenu().then(setMenu).catch((e) => toast(e.message, 'bad'));
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const upd = async (date, opt, patch, msg) => {
    try {
      const item = await api.updateMenuItem(date, opt, patch);
      setMenu((m) => m.map((r) => (r.date === date ? { ...r, [opt]: item } : r)));
      toast(msg);
    } catch (e) { toast(e.message, 'bad'); }
  };
  const file = (date, opt, e) => {
    const f = e.target.files[0];
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => upd(date, opt, { img: fr.result }, 'Đã cập nhật ảnh');
    fr.readAsDataURL(f);
  };
  const reset = () => ask({ tone: 'danger', icon: I.reset, title: 'Đặt lại dữ liệu demo?',
    body: 'Thực đơn, đăng ký và trạng thái nhận suất sẽ về như ban đầu.', ok: 'Đặt lại', no: 'Thôi',
    onOk: () => api.resetDemo().then(() => { load(); toast('Đã đặt lại dữ liệu demo'); }) });

  if (!menu) return <div className="empty">Đang tải thực đơn…</div>;

  const ed = (r, opt) => {
    const it = r[opt];
    return (
      <div className="ed"><FoodArt item={it} />
        <div>
          <input type="text" key={it.name} defaultValue={it.name} aria-label="Tên món"
            onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== it.name) upd(r.date, opt, { name: v }, 'Đã lưu tên món'); }} />
          <label>Đổi ảnh<input type="file" accept="image/*" onChange={(e) => file(r.date, opt, e)} /></label>
        </div>
      </div>
    );
  };

  return <>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <h1 style={{ marginRight: 'auto' }}>Thực đơn {menu.length} ngày</h1>
      <button className="btn sm danger" onClick={reset}><Icon d={I.reset} size={16} />Đặt lại dữ liệu demo</button>
    </div>
    <div className="note" style={{ marginBottom: 16 }}>Sửa tên món và ảnh. Thay đổi áp dụng ngay cho màn nhân viên và bếp.</div>
    <div className="arow ahead"><span>Ngày</span><span>Món của ngày</span><span>Lựa chọn bánh</span></div>
    {menu.map((r, i) => {
      const d = fromKey(r.date);
      return (
        <div key={r.date} className={'arow' + (i === 0 ? ' today' : '')}>
          <div className="date"><b>{WD[d.getDay()]} {ddmm(d)}</b><span>{i === 0 ? 'Hôm nay (đã khóa ĐK)' : ''}</span></div>
          {ed(r, 'main')}{ed(r, 'banh')}
        </div>
      );
    })}
  </>;
}
