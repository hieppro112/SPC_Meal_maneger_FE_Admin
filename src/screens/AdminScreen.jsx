import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import FoodArt from '../components/FoodArt';
import { Icon, I } from '../components/Icon';
import { WD, ddmm, fromKey } from '../utils/date';

const TYPES = [['main', 'Món chính'], ['banh', 'Bánh']];
const typeName = (t) => (t === 'banh' ? 'bánh' : 'món chính');

/** Đọc file ảnh → data URL */
const readImg = (e) => new Promise((res) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return res(null);
  const fr = new FileReader();
  fr.onload = () => res(fr.result);
  fr.readAsDataURL(f);
});

/**
 * Màn IT · Thực đơn
 *  1. Kho món: khai báo món (tên + ảnh) 1 lần
 *  2. Thực đơn 15 ngày: mỗi ngày chỉ bấm chọn món từ kho (chọn được nhiều ngày cùng lúc)
 */
export default function AdminScreen({ toast, ask }) {
  const [menu, setMenu] = useState(null);
  const [dishes, setDishes] = useState(null);
  const [tab, setTab] = useState('main');         // loại món đang xem trong kho
  const [pick, setPick] = useState(null);         // { dates: [...], opt } → đang mở bảng chọn món
  const [sel, setSel] = useState([]);             // ngày đã đánh dấu để chọn món hàng loạt
  const [adding, setAdding] = useState({ name: '', img: null });

  const load = () => Promise.all([api.getMenu(), api.getDishes()])
    .then(([m, d]) => { setMenu(m); setDishes(d); }).catch((e) => toast(e.message, 'bad'));
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pick) return;
    const k = (e) => e.key === 'Escape' && setPick(null);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [pick]);

  const reset = () => ask({ tone: 'danger', icon: I.reset, title: 'Đặt lại dữ liệu demo?',
    body: 'Kho món, thực đơn, đăng ký và trạng thái nhận suất sẽ về như ban đầu.', ok: 'Đặt lại', no: 'Thôi',
    onOk: () => api.resetDemo().then(() => { setSel([]); load(); toast('Đã đặt lại dữ liệu demo'); }) });

  /* ---- kho món ---- */
  const save = async (dish, msg) => {
    try {
      await api.saveDish(dish);
      await load();
      toast(msg);
      return true;
    } catch (e) { toast(e.message, 'bad'); return false; }
  };
  const add = async () => {
    if (await save({ type: tab, name: adding.name, img: adding.img }, `Đã thêm ${typeName(tab)} "${adding.name.trim()}"`)) setAdding({ name: '', img: null });
  };
  const remove = (d) => ask({ tone: 'danger', icon: I.x, title: `Xóa "${d.name}" khỏi kho?`, body: 'Món sẽ không còn để chọn cho các ngày.', ok: 'Xóa', no: 'Thôi',
    onOk: () => api.deleteDish(d.id).then(() => { load(); toast('Đã xóa món'); }).catch((e) => toast(e.message, 'bad')) });

  /* ---- chọn món cho ngày ---- */
  const choose = async (dishId) => {
    try {
      await api.setMenuDish(pick.dates, pick.opt, dishId);
      const d = dishes.find((x) => x.id === dishId);
      toast(pick.dates.length > 1 ? `Đã chọn "${d.name}" cho ${pick.dates.length} ngày` : `Đã chọn "${d.name}"`);
      setPick(null); setSel([]);
      load();
    } catch (e) { toast(e.message, 'bad'); }
  };

  if (!menu || !dishes) return <div className="empty">Đang tải thực đơn…</div>;

  const use = {};
  menu.forEach((r) => ['main', 'banh'].forEach((o) => { const id = r[o]?.dishId; if (id) use[id] = (use[id] || 0) + 1; }));
  const list = dishes.filter((d) => d.type === tab);
  const dayLabel = (k) => { const d = fromKey(k); return `${WD[d.getDay()]} ${ddmm(d)}`; };
  const toggle = (k) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));

  const slotBtn = (r, opt) => (
    <button className={'mslot ' + opt} onClick={() => setPick({ dates: [r.date], opt })} aria-label={`Đổi ${typeName(opt)} ngày ${dayLabel(r.date)}`}>
      <span className="mslot-img"><FoodArt item={r[opt]} /></span>
      <span className="mslot-name">{r[opt].name}</span>
      <Icon d={I.down} size={16} />
    </button>
  );

  return <>
    <div className="mhead">
      <h1>Thực đơn</h1>
      <button className="btn sm danger" onClick={reset}><Icon d={I.reset} size={16} />Đặt lại dữ liệu demo</button>
    </div>

    {/* ===== 1. Kho món ===== */}
    <section className="mlib">
      <div className="msec">
        <h2><span className="mstep">1</span>Kho món</h2>
        <span className="note">Khai báo món và ảnh 1 lần. Sửa ở đây là mọi ngày đang dùng món đó cập nhật theo.</span>
        <div className="seg" role="group" aria-label="Loại món">
          {TYPES.map(([t, l]) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{l} <b>{dishes.filter((d) => d.type === t).length}</b></button>)}
        </div>
      </div>
      <div className="dgrid">
        {list.map((d) => (
          <div key={d.id} className="dish">
            <label className="dish-img" title="Bấm để đổi ảnh"><FoodArt item={d} />
              <span className="dish-cam"><Icon d={I.image} size={14} />Đổi ảnh</span>
              <input type="file" accept="image/*" onChange={async (e) => { const img = await readImg(e); if (img) save({ id: d.id, img }, 'Đã cập nhật ảnh'); }} />
            </label>
            <input type="text" key={d.name} defaultValue={d.name} aria-label="Tên món"
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== d.name) save({ id: d.id, name: v }, 'Đã lưu tên món'); else e.target.value = d.name; }}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
            <div className="dish-foot">
              <span className={use[d.id] ? 'used' : ''}>{use[d.id] ? `Dùng ${use[d.id]} ngày` : 'Chưa dùng'}</span>
              <button className="icon-btn" disabled={!!use[d.id]} title={use[d.id] ? 'Đang dùng — đổi món các ngày đó trước' : 'Xóa món'} onClick={() => remove(d)}><Icon d={I.x} size={16} /></button>
            </div>
          </div>
        ))}
        <div className="dish add">
          <label className="dish-img" title="Chọn ảnh (không bắt buộc)">
            {adding.img ? <img className="foodimg real" src={adding.img} alt="" /> : <span className="dish-ph"><Icon d={I.image} size={24} />Ảnh (tùy chọn)</span>}
            <input type="file" accept="image/*" onChange={async (e) => { const img = await readImg(e); if (img) setAdding((a) => ({ ...a, img })); }} />
          </label>
          <input type="text" value={adding.name} placeholder={tab === 'banh' ? 'Tên bánh mới…' : 'Tên món mới…'} aria-label="Tên món mới"
            onChange={(e) => setAdding((a) => ({ ...a, name: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && adding.name.trim() && add()} />
          <button className="btn sm primary" disabled={!adding.name.trim()} onClick={add}><Icon d={I.plus} size={16} w={3} />Thêm {typeName(tab)}</button>
        </div>
      </div>
    </section>

    {/* ===== 2. Chọn món cho từng ngày ===== */}
    <section>
      <div className="msec">
        <h2><span className="mstep">2</span>Thực đơn {menu.length} ngày</h2>
        <span className="note">Bấm vào món của ngày để chọn món khác từ kho. Đánh dấu nhiều ngày để chọn 1 lần.</span>
      </div>
      {sel.length > 0 && <div className="mbulk">
        <b>Đã đánh dấu {sel.length} ngày</b>
        <button className="btn sm primary" onClick={() => setPick({ dates: sel, opt: 'main' })}>Chọn món chính</button>
        <button className="btn sm" onClick={() => setPick({ dates: sel, opt: 'banh' })}>Chọn bánh</button>
        <button className="btn sm" onClick={() => setSel([])}>Bỏ đánh dấu</button>
      </div>}
      <div className="arow ahead mrow">
        <span><input type="checkbox" aria-label="Đánh dấu tất cả" checked={sel.length === menu.length} onChange={(e) => setSel(e.target.checked ? menu.map((r) => r.date) : [])} /></span>
        <span>Ngày</span><span>Món chính</span><span>Bánh</span>
      </div>
      {menu.map((r, i) => (
        <div key={r.date} className={'arow mrow' + (i === 0 ? ' today' : '') + (sel.includes(r.date) ? ' on' : '')}>
          <span><input type="checkbox" checked={sel.includes(r.date)} onChange={() => toggle(r.date)} aria-label={`Đánh dấu ${dayLabel(r.date)}`} /></span>
          <div className="date"><b>{dayLabel(r.date)}</b><span>{i === 0 ? 'Hôm nay (đã khóa ĐK)' : ''}</span></div>
          {slotBtn(r, 'main')}{slotBtn(r, 'banh')}
        </div>
      ))}
    </section>

    {/* ===== bảng chọn món ===== */}
    {/* gắn thẳng vào body: khung màn có hiệu ứng (transform) làm lệch vị trí position:fixed */}
    {pick && createPortal(<div className="dpick" onClick={() => setPick(null)}>
      <div className="dpick-box" role="dialog" aria-modal="true" aria-label="Chọn món" onClick={(e) => e.stopPropagation()}>
        <div className="dpick-head">
          <div><b>Chọn {typeName(pick.opt)}</b>
            <small>{pick.dates.length > 1 ? `Cho ${pick.dates.length} ngày: ${pick.dates.map(dayLabel).join(', ')}` : `Ngày ${dayLabel(pick.dates[0])}`}</small></div>
          <button className="icon-btn" onClick={() => setPick(null)} aria-label="Đóng"><Icon d={I.x} size={20} /></button>
        </div>
        <div className="dgrid pick">
          {dishes.filter((d) => d.type === pick.opt).map((d) => {
            const cur = pick.dates.length === 1 && menu.find((r) => r.date === pick.dates[0])?.[pick.opt]?.dishId === d.id;
            return <button key={d.id} className={'dish tile' + (cur ? ' cur' : '')} onClick={() => choose(d.id)}>
              <span className="dish-img"><FoodArt item={d} />{cur && <i className="dish-check"><Icon d={I.check} size={16} w={3} /></i>}</span>
              <span className="dish-name">{d.name}</span>
            </button>;
          })}
        </div>
        <p className="note" style={{ margin: '10px 2px 0' }}>Chưa có món cần chọn? Thêm món ở mục <b>1. Kho món</b> trước.</p>
      </div>
    </div>, document.body)}
  </>;
}
