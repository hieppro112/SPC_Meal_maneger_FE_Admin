import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import FoodArt from '../components/FoodArt';
import { Icon, I } from '../components/Icon';
import { WD, ddmm, fromKey } from '../utils/date';
import { MENU_MAX } from '../data/mockData';
import Loading from '../components/Loading';
import MenuImport from '../components/MenuImport';
import Celebrate from '../components/Celebrate';
import { downloadTemplate } from '../utils/menuExcel';
import { toPhoto } from '../utils/photo';

const TYPES = [['main', 'Món chính'], ['banh', 'Bánh']];
const typeName = (t) => (t === 'banh' ? 'bánh' : 'món chính');
/** Xem bao nhiêu ngày tới: [số ngày, nhãn] */
const SPANS = [[7, '1 tuần'], [14, '2 tuần'], [30, '1 tháng'], [60, '2 tháng']];
const HEAD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const clampDays = (n) => Math.max(1, Math.min(MENU_MAX, Math.round(Number(n) || 0)));

/** Đọc file ảnh → data URL (giữ độ nét, ảnh quá lớn thì thu về vừa đủ — xem utils/photo.js) */
const readImg = async (e, toast) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return null;
  try { return await toPhoto(f); } catch { toast('Không đọc được ảnh này, thử ảnh JPG hoặc PNG', 'bad'); return null; }
};

/**
 * Màn IT · Thực đơn
 *  1. Kho món: khai báo món (tên + ảnh) 1 lần · thu gọn được
 *  2. Lịch thực đơn: xem 1 tuần → 2 tháng (hoặc tự nhập số ngày, tối đa MENU_MAX) · bắt đầu từ hôm nay, không hiện ngày đã qua
 *     - bấm món của 1 ngày để đổi · đánh dấu nhiều ngày (Shift = cả dãy, nút đánh dấu nhanh) để chọn 1 lần
 *     - chọn nhiều món cho nhiều ngày → xếp xoay vòng lần lượt theo ngày
 */
export default function AdminScreen({ toast, ask, onPending }) {
  const [menu, setMenu] = useState(null);
  const [dishes, setDishes] = useState(null);
  const [tab, setTab] = useState('main');         // loại món đang xem trong kho
  const [libOpen, setLibOpen] = useState(() => localStorage.getItem('menu-lib') !== '0');
  const [span, setSpan] = useState(() => clampDays(localStorage.getItem('menu-days') || 30));
  const [pick, setPick] = useState(null);         // { dates: [...], opt } → đang mở bảng chọn món
  const [order, setOrder] = useState([]);         // món đã bấm trong bảng chọn (nhiều ngày) theo thứ tự
  const [sel, setSel] = useState([]);             // ngày đã đánh dấu để chọn món hàng loạt
  const [adding, setAdding] = useState({ name: '', img: null });
  const [importFile, setImportFile] = useState(null);   // file Excel đang nhập → mở bảng xem trước
  const last = useRef(null);                      // ô đánh dấu gần nhất (Shift + bấm = cả dãy)
  const drag = useRef(null);                      // đang kéo chọn: { id, start, on, base, at }
  const byPointer = useRef(false);                // ô vừa xử lý ở pointerdown → bỏ qua click của checkbox

  /* BẢN NHÁP: chọn / để trống món cho ngày chỉ đổi trên màn hình, bấm Xong mới gửi lên server.
     draft: 'ngày|main|banh' → dishId | null (món muốn đặt). pend = các ô nháp khác món đang lưu trên server → viền đứt + chấm cam,
     nút Xong hiện số ô; rời màn / Thoát khi còn ô thì hỏi lại (App). Đổi về đúng món cũ thì tự hết "chưa lưu". */
  const [draft, setDraft] = useState(() => new Map());
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(null);          // bấm Xong → { main, banh, days, miss } → popup xác nhận
  const savedId = (k, o) => menu?.find((r) => r.date === k)?.[o]?.dishId ?? null;
  const pend = new Map([...draft].filter(([key, id]) => { const [k, o] = key.split('|'); return savedId(k, o) !== id; }));
  const put = (pairs) => setDraft((p) => { const m = new Map(p); pairs.forEach(([k, o, id]) => m.set(k + '|' + o, id)); return m; });

  const load = () => Promise.all([api.getMenu(), api.getDishes()])
    .then(([m, d]) => { setMenu(m); setDishes(d); }).catch((e) => toast(e.message, 'bad'));
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  /* báo App số ô chưa lưu (để Thoát / chuyển màn hỏi lại) · rời màn = 0 */
  useEffect(() => { onPending?.(pend.size); }, [pend.size, onPending]);
  useEffect(() => () => onPending?.(0), [onPending]);
  /* còn ô chưa lưu mà đóng / tải lại trang → trình duyệt hỏi lại */
  useEffect(() => {
    if (!pend.size) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [pend.size]);
  useEffect(() => {
    if (!pick) return;
    const k = (e) => e.key === 'Escape' && setPick(null);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [pick]);

  const reset = () => ask({ tone: 'danger', icon: I.reset, title: 'Đặt lại dữ liệu demo?',
    body: 'Kho món, thực đơn, đăng ký và trạng thái nhận suất sẽ về như ban đầu.', ok: 'Đặt lại', no: 'Thôi',
    onOk: () => api.resetDemo().then(() => { setSel([]); setDraft(new Map()); load(); toast('Đã đặt lại dữ liệu demo'); }) });
  const openLib = (v) => { setLibOpen(v); localStorage.setItem('menu-lib', v ? '1' : '0'); };
  const pickSpan = (n) => { const v = clampDays(n); setSpan(v); localStorage.setItem('menu-days', v); };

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
  const openPick = (dates, opt) => { setOrder([]); setPick({ dates, opt }); };
  /* chọn món: chỉ ghi vào bản nháp · nhiều món = xếp xoay vòng lần lượt theo ngày */
  const choose = (ids) => {
    const dates = [...pick.dates].sort();
    put(dates.map((k, j) => [k, pick.opt, ids[j % ids.length]]));
    const names = ids.map((id) => dishes.find((x) => x.id === id)?.name);
    const n = dates.length;
    toast(`${ids.length > 1 ? `Đã xếp ${ids.length} ${typeName(pick.opt)} xoay vòng cho ${n} ngày` : n > 1 ? `Đã chọn "${names[0]}" cho ${n} ngày` : `Đã chọn "${names[0]}"`} · bấm Xong để lưu`);
    setPick(null); setSel([]);
  };
  /** Để trống món của các ngày đang mở trong bảng chọn (chỉ ngày đang có món) → chọn lại sau */
  const clear = (keys, opt) => {
    const dates = keys.filter((k) => view.find((r) => r.date === k)?.[opt]);
    if (!dates.length) return;
    const today = view[0]?.date;
    const one = dates.length === 1 ? view.find((r) => r.date === dates[0])?.[opt]?.name : null;
    setPick(null);   //đóng bảng chọn món trước: hộp xác nhận nằm dưới lớp của bảng chọn
    ask({ tone: 'danger', icon: I.x,
      title: one ? `Để trống ${typeName(opt)} ${dayLabel(dates[0])}?` : `Để trống ${typeName(opt)} ${dates.length} ngày?`,
      body: (one ? `Bỏ "${one}" khỏi ngày này` : 'Bỏ món đã chọn khỏi các ngày này')
        + ' · ngày sẽ hiện "chưa đủ món" cho tới khi bạn chọn lại.'
        + (dates.includes(today) ? ' Có cả HÔM NAY: bếp và nhân viên sẽ không thấy tên món.' : ''),
      ok: 'Để trống', no: 'Thôi',
      onOk: () => { put(dates.map((k) => [k, opt, null])); toast(`Đã để trống ${typeName(opt)} ${dates.length} ngày · bấm Xong để lưu`); setSel([]); } });
  };

  if (!menu || !dishes) return <Loading kind="table" text="Đang tải thực đơn…" />;

  /* thực đơn đang hiện = đã lưu + bản nháp */
  const itemOf = (id) => { const d = dishes.find((x) => x.id === id); return d ? { ...d, dishId: d.id } : null; };
  const view = menu.map((r) => {
    const o = { ...r };
    ['main', 'banh'].forEach((t) => { const key = r.date + '|' + t; if (draft.has(key)) o[t] = draft.get(key) == null ? null : itemOf(draft.get(key)); });
    return o;
  });

  const use = {};
  view.forEach((r) => ['main', 'banh'].forEach((o) => { const id = r[o]?.dishId; if (id) use[id] = (use[id] || 0) + 1; }));
  const list = dishes.filter((d) => d.type === tab);
  const dayLabel = (k) => { const d = fromKey(k); return `${WD[d.getDay()]} ${ddmm(d)}`; };
  const days = view.slice(0, span);
  const lack = days.filter((r) => !r.main || !r.banh);

  /** Bấm ô đánh dấu: Shift + bấm = đánh dấu / bỏ cả dãy từ ô bấm trước */
  const toggle = (i, shift) => {
    const k = days[i].date, on = !sel.includes(k);
    if (shift && last.current != null && last.current < days.length) {
      const [a, b] = [Math.min(last.current, i), Math.max(last.current, i)];
      const range = days.slice(a, b + 1).map((r) => r.date);
      setSel((s) => (on ? [...new Set([...s, ...range])] : s.filter((x) => !range.includes(x))));
    } else setSel((s) => (on ? [...s, k] : s.filter((x) => x !== k)));
    last.current = i;
  };
  const mark = (f) => setSel(days.filter(f).map((r) => r.date));
  /* bấm Xong: gửi mọi ô chưa lưu lên server (gom theo món: mỗi món 1 lần gọi, để trống 1 lần) → popup xác nhận; ở lại màn Thực đơn.
     Lỗi giữa chừng: tải lại thực đơn, ô đã lưu tự hết "chưa lưu", ô còn lại giữ nguyên để bấm Xong lại */
  const finish = async () => {
    if (saving) return;
    const keys = [...pend.keys()];
    if (!keys.length) return;
    setSel([]); setPick(null); setSaving(true);
    const groups = new Map();   // 'opt|dishId' → { o, id, dates }
    keys.forEach((key) => {
      const [k, o] = key.split('|'), id = draft.get(key) ?? null, g = o + '|' + id;
      if (!groups.has(g)) groups.set(g, { o, id, dates: [] });
      groups.get(g).dates.push(k);
    });
    try {
      for (const { o, id, dates } of groups.values()) {
        if (id != null) await api.setMenuDish(dates, o, id);
        else await api.clearMenuDish(dates, o);
      }
      setDraft(new Map());
      setDone({ main: keys.filter((k) => k.endsWith('|main')).length, banh: keys.filter((k) => k.endsWith('|banh')).length,
        days: new Set(keys.map((k) => k.split('|')[0])).size, miss: lack.length });
    } catch (e) { toast(`Chưa lưu được hết: ${e.message}`, 'bad'); }
    await load();
    setSaving(false);
  };
  const wd = (r) => fromKey(r.date).getDay();

  /**
   * Kéo chọn: nhấn giữ trên ô ngày (ngoài nút món) rồi rê qua các ngày khác → đánh dấu cả dãy theo thứ tự ngày.
   * Ô bắt đầu chưa đánh dấu → kéo để THÊM · ô bắt đầu đã đánh dấu → kéo để BỎ. Cảm ứng: kéo từ phần đầu ô (thứ, ngày).
   */
  const cellAt = (x, y) => { const c = document.elementFromPoint(x, y)?.closest?.('.mcell[data-i]'); return c ? Number(c.dataset.i) : null; };
  const paint = (i) => {
    const g = drag.current;
    if (!g || i == null || i === g.at) return;
    g.at = i;
    const [a, b] = [Math.min(g.start, i), Math.max(g.start, i)];
    const range = days.slice(a, b + 1).map((r) => r.date);
    setSel(g.on ? [...new Set([...g.base, ...range])] : g.base.filter((x) => !range.includes(x)));
  };
  const dragDown = (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;              // nút món: mở bảng chọn như cũ
    if (e.pointerType !== 'mouse' && !e.target.closest('.mc-top')) return;  // cảm ứng: chỉ kéo từ phần đầu ô, còn lại để cuộn trang
    const i = cellAt(e.clientX, e.clientY);
    if (i == null) return;
    e.preventDefault();                                                      // không bôi đen chữ khi kéo
    byPointer.current = true;
    if (e.shiftKey) { toggle(i, true); return; }
    drag.current = { id: e.pointerId, start: i, on: !sel.includes(days[i].date), base: sel, at: null };
    e.currentTarget.setPointerCapture(e.pointerId);
    paint(i);
  };
  const dragMove = (e) => {
    const g = drag.current;
    if (!g || e.pointerId !== g.id) return;
    if (e.clientY < 90) window.scrollBy(0, -14);                              // gần mép → cuộn theo
    else if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 14);
    paint(cellAt(e.clientX, e.clientY));
  };
  const dragEnd = (e) => {
    const g = drag.current;
    if (!g || e.pointerId !== g.id) return;
    last.current = g.at ?? g.start;
    drag.current = null;
    setTimeout(() => { byPointer.current = false; }, 0);
  };
  const QUICK = [
    ['Cả ' + span + ' ngày', () => true],
    ['Thứ 2 – 6', (r) => wd(r) >= 1 && wd(r) <= 5],
    ['Thứ 7, CN', (r) => wd(r) === 0 || wd(r) === 6],
    ...HEAD.map((h, j) => [h, (r) => wd(r) === (j + 1) % 7]),
  ];

  const slot = (r, opt) => {
    const it = r[opt], p = pend.has(r.date + '|' + opt);
    return <button className={'mc-' + opt + (it ? '' : ' none') + (p ? ' pend' : '')} onClick={() => openPick([r.date], opt)}
      title={`${it ? 'Đổi' : 'Chọn'} ${typeName(opt)} ${dayLabel(r.date)}${p ? ' · vừa đổi, CHƯA lưu · bấm Xong để lưu' : ''}`}>
      {p && <i className="tl-pdot" />}
      {opt === 'main' && <span className="mc-img">{it ? <FoodArt item={it} /> : <Icon d={I.plus} size={18} w={3} />}</span>}
      <span className="mc-name">{it ? it.name : `Chọn ${typeName(opt)}`}</span>
    </button>;
  };

  return <>
    <div className="mhead">
      <h1>Thực đơn</h1>
      <span className="note">Khai báo món ở kho → chọn món cho từng ngày, lên trước được tối đa {MENU_MAX} ngày</span>
      {/* Nhập nhanh từ Excel: ngày + tên món + ảnh → xem trước → lưu 1 lần */}
      <div className="mhead-acts">
        {/* giống nút Xong ở màn đăng ký của leader: chỉ hiện khi có ô chưa lưu · bấm = LƯU lên server + popup xác nhận, KHÔNG thoát */}
        {pend.size > 0 && <button className="btn xong has" onClick={finish} disabled={saving} title={`${pend.size} ô vừa đổi chưa lưu · bấm Xong để lưu`}>
          <Icon d={I.check} size={20} w={3} />{saving ? 'Đang lưu…' : 'Xong'}<i className="xg-n" aria-label={`${pend.size} ô chưa lưu`}>{pend.size}</i></button>}
        <button className="btn sm" onClick={() => downloadTemplate().catch((e) => toast(e.message, 'bad'))} title="Tải file Excel mẫu (Ngày | Món chính | Bánh ngọt | Hình ảnh)">
          <Icon d={I.menu} size={15} />File mẫu</button>
        <label className="btn sm primary mi-pick" title="Chọn file Excel thực đơn (.xlsx) có ngày, tên món và ảnh">
          <Icon d={I.image} size={15} />Nhập từ Excel
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) setImportFile(f); }} />
        </label>
      </div>
      {api.IS_DEMO && <button className="btn sm danger" onClick={reset}><Icon d={I.reset} size={15} />Đặt lại dữ liệu demo</button>}
    </div>

    {/* ===== 1. Kho món ===== */}
    <section className={'mlib' + (libOpen ? '' : ' shut')}>
      <div className="msec">
        <h2><span className="mstep">1</span>Kho món</h2>
        <span className="note">{libOpen ? 'Khai báo món và ảnh 1 lần. Sửa ở đây là mọi ngày đang dùng món đó cập nhật theo.' : `${dishes.filter((d) => d.type === 'main').length} món chính · ${dishes.filter((d) => d.type === 'banh').length} bánh`}</span>
        {libOpen && <div className="seg" role="group" aria-label="Loại món">
          {TYPES.map(([t, l]) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{l} <b>{dishes.filter((d) => d.type === t).length}</b></button>)}
        </div>}
        <button className="btn sm" onClick={() => openLib(!libOpen)} aria-expanded={libOpen}>
          <Icon d={libOpen ? I.up : I.down} size={15} w={3} />{libOpen ? 'Thu gọn' : 'Mở kho món'}</button>
      </div>
      {libOpen && <div className="dgrid">
        {list.map((d) => (
          <div key={d.id} className="dish">
            <label className="dish-img" title="Bấm để đổi ảnh"><FoodArt item={d} />
              <span className="dish-cam"><Icon d={I.image} size={14} />Đổi ảnh</span>
              <input type="file" accept="image/*" onChange={async (e) => { const img = await readImg(e, toast); if (img) save({ id: d.id, img }, 'Đã cập nhật ảnh'); }} />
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
            <input type="file" accept="image/*" onChange={async (e) => { const img = await readImg(e, toast); if (img) setAdding((a) => ({ ...a, img })); }} />
          </label>
          <input type="text" value={adding.name} placeholder={tab === 'banh' ? 'Tên bánh mới…' : 'Tên món mới…'} aria-label="Tên món mới"
            onChange={(e) => setAdding((a) => ({ ...a, name: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && adding.name.trim() && add()} />
          <button className="btn sm primary" disabled={!adding.name.trim()} onClick={add}><Icon d={I.plus} size={16} w={3} />Thêm {typeName(tab)}</button>
        </div>
      </div>}
    </section>

    {/* ===== 2. Lịch thực đơn ===== */}
    <section className="mplan">
      <div className="msec">
        <h2><span className="mstep">2</span>Thực đơn {span} ngày</h2>
        <span className="note">{dayLabel(days[0].date)} → {dayLabel(days.at(-1).date)} · {lack.length
          ? <button className="mlack" onClick={() => setSel(lack.map((r) => r.date))} title="Đánh dấu các ngày này để chọn món 1 lần"><Icon d={I.alert} size={14} />{lack.length} ngày chưa đủ món · đánh dấu</button>
          : <b className="mfull"><Icon d={I.check} size={14} w={3} />Đã đủ món cả {span} ngày</b>}</span>
        <div className="seg" role="group" aria-label="Xem bao nhiêu ngày">
          {SPANS.map(([n, l]) => <button key={n} aria-pressed={span === n} onClick={() => pickSpan(n)}>{l}</button>)}
          <label className="mspan">Khác
            <input type="number" min={1} max={MENU_MAX} key={span} defaultValue={span} aria-label={`Số ngày (1–${MENU_MAX})`}
              onBlur={(e) => pickSpan(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />ngày</label>
        </div>
      </div>

      <div className="mquick">
        <span>Đánh dấu nhanh:</span>
        {QUICK.map(([l, f]) => <button key={l} className="mq-b" onClick={() => mark(f)}>{l}</button>)}
        <span className="hint">Bấm ô ngày để đánh dấu · <b>nhấn giữ rồi kéo</b> qua nhiều ngày để đánh dấu cả dãy (kéo từ ô đã đánh dấu = bỏ) · hoặc giữ <kbd>Shift</kbd> rồi bấm ngày khác</span>
      </div>

      <div className="mcal" role="grid" aria-label={`Thực đơn ${span} ngày`}
        onPointerDown={dragDown} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd}>
        {days.map((r, i) => {
          const d = fromKey(r.date), on = sel.includes(r.date), first = i === 0 || d.getDate() === 1;
          return <div key={r.date} data-i={i} role="gridcell" aria-selected={on}
            className={'mcell' + (on ? ' on' : '') + (i === 0 ? ' today' : '') + (!r.main || !r.banh ? ' lack' : '') + (d.getDay() === 0 || d.getDay() === 6 ? ' we' : '')}>
            <label className="mc-top">
              <input type="checkbox" checked={on} onChange={() => {}} onClick={(e) => { if (byPointer.current) { e.preventDefault(); return; } toggle(i, e.shiftKey); }} aria-label={`Đánh dấu ${dayLabel(r.date)}`} />
              <span className="mc-wd">{WD[d.getDay()]}</span><b>{d.getDate()}</b>{first && <small>Tháng {d.getMonth() + 1}</small>}
              {i === 0 && <em>Hôm nay</em>}
            </label>
            {slot(r, 'main')}{slot(r, 'banh')}
          </div>;
        })}
      </div>
    </section>

    {/* thanh hành động khi đã đánh dấu ngày: nổi ở đáy màn hình */}
    {sel.length > 0 && !pick && createPortal(<div className="mbulk float" role="region" aria-label="Chọn món cho các ngày đã đánh dấu">
      <b>Đã đánh dấu {sel.length} ngày</b>
      <button className="btn sm primary" onClick={() => openPick([...sel].sort(), 'main')}>Chọn món chính</button>
      <button className="btn sm" onClick={() => openPick([...sel].sort(), 'banh')}>Chọn bánh</button>
      {/* Để trống ngay tại đây, không cần mở bảng chọn món · chỉ hiện khi trong các ngày đã đánh dấu còn ngày có món */}
      {['main', 'banh'].map((o) => {
        const n = sel.filter((k) => view.find((r) => r.date === k)?.[o]).length;
        return n > 0 && <button key={o} className="btn sm danger" onClick={() => clear([...sel].sort(), o)}
          title={`Bỏ ${typeName(o)} của ${n} ngày đã đánh dấu để chọn lại sau`}><Icon d={I.x} size={15} />Để trống {o === 'main' ? 'món chính' : 'bánh'}{sel.length > 1 ? ` (${n})` : ''}</button>;
      })}
      <button className="btn sm" onClick={() => setSel([])}>Bỏ đánh dấu</button>
    </div>, document.body)}

    {/* ===== bảng chọn món ===== */}
    {/* gắn thẳng vào body: khung màn có hiệu ứng (transform) làm lệch vị trí position:fixed */}
    {pick && createPortal(<div className="dpick" onClick={() => setPick(null)}>
      <div className="dpick-box" role="dialog" aria-modal="true" aria-label="Chọn món" onClick={(e) => e.stopPropagation()}>
        <div className="dpick-head">
          <div><b>Chọn {typeName(pick.opt)}</b>
            <small>{pick.dates.length > 1 ? `Cho ${pick.dates.length} ngày: ${pick.dates.length > 8 ? `${dayLabel(pick.dates[0])} → ${dayLabel(pick.dates.at(-1))}` : pick.dates.map(dayLabel).join(', ')}` : `Ngày ${dayLabel(pick.dates[0])}`}</small></div>
          <button className="icon-btn" onClick={() => setPick(null)} aria-label="Đóng"><Icon d={I.x} size={20} /></button>
        </div>
        {pick.dates.length > 1 && <p className="dpick-tip">Bấm <b>1 món</b> = cả {pick.dates.length} ngày cùng món. Bấm <b>nhiều món</b> = xếp lần lượt theo ngày (xoay vòng).</p>}
        <div className="dgrid pick">
          {dishes.filter((d) => d.type === pick.opt).map((d) => {
            const multi = pick.dates.length > 1, n = order.indexOf(d.id) + 1;
            const cur = !multi && view.find((r) => r.date === pick.dates[0])?.[pick.opt]?.dishId === d.id;
            return <button key={d.id} className={'dish tile' + (cur ? ' cur' : '') + (n ? ' ord' : '')} aria-pressed={multi ? !!n : undefined}
              onClick={() => (multi ? setOrder((o) => (n ? o.filter((x) => x !== d.id) : [...o, d.id])) : choose([d.id]))}>
              <span className="dish-img"><FoodArt item={d} />{cur && <i className="dish-check"><Icon d={I.check} size={16} w={3} /></i>}{!!n && <i className="dish-check num">{n}</i>}</span>
              <span className="dish-name">{d.name}</span>
            </button>;
          })}
        </div>
        {pick.dates.length > 1 && <div className="dpick-foot">
          <span>{order.length === 0 ? 'Chưa chọn món nào'
            : order.length === 1 ? `"${dishes.find((x) => x.id === order[0])?.name}" cho cả ${pick.dates.length} ngày`
              : `Xoay vòng ${order.length} món: ${order.map((id) => dishes.find((x) => x.id === id)?.name).join(' → ')} → … (mỗi món khoảng ${Math.round(pick.dates.length / order.length)} ngày)`}</span>
          {order.length > 0 && <button className="btn sm" onClick={() => setOrder([])}>Bỏ chọn</button>}
          <button className="btn sm primary" disabled={!order.length} onClick={() => choose(order)}><Icon d={I.check} size={16} w={3} />Áp dụng cho {pick.dates.length} ngày</button>
        </div>}
        {(() => {
          const filled = pick.dates.filter((k) => view.find((r) => r.date === k)?.[pick.opt]).length;
          return filled > 0 && <div className="dpick-clear">
            <span>{pick.dates.length > 1 ? `${filled}/${pick.dates.length} ngày đang có ${typeName(pick.opt)}` : `Muốn bỏ ${typeName(pick.opt)} này để chọn lại sau?`}</span>
            <button className="btn sm danger" onClick={() => clear(pick.dates, pick.opt)}><Icon d={I.x} size={15} />Để trống {pick.dates.length > 1 ? `${filled} ngày` : 'ngày này'}</button>
          </div>;
        })()}
        <p className="note" style={{ margin: '10px 2px 0' }}>Chưa có món cần chọn? Thêm món ở mục <b>1. Kho món</b> trước.</p>
      </div>
    </div>, document.body)}

    {done && createPortal(<Celebrate sum={done} onStay={() => setDone(null)}
      onMiss={() => { setSel(lack.map((r) => r.date)); setDone(null); }}
      text={{ title: 'Đã cập nhật thực đơn!', desc: <>Đã lưu thay đổi thực đơn cho <b>{done.days} ngày</b></>,
        main: 'Ngày đổi món chính', banh: 'Ngày đổi bánh', warn: `Còn ${done.miss} ngày chưa đủ món trong ${span} ngày`, miss: `Đánh dấu ${done.miss} ngày chưa đủ món` }} />, document.body)}

    {importFile && createPortal(<MenuImport file={importFile} menu={menu} dishes={dishes} toast={toast}
      onClose={() => setImportFile(null)}
      onDone={(r) => {
        setImportFile(null); setSel([]); load();
        toast(`Đã nhập ${r.days} ngày${r.created ? ` · ${r.created} món mới vào kho` : ''}${r.imgFilled ? ` · bổ sung ảnh ${r.imgFilled} món` : ''}${r.imgUp ? ` · thay ảnh nét hơn ${r.imgUp} món` : ''}${r.kept ? ` · giữ ${r.kept} món cũ` : ''}`);
      }} />, document.body)}
  </>;
}
