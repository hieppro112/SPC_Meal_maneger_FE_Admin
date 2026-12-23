import { useEffect, useMemo, useState } from 'react';
import * as api from '../api';
import { Icon, I } from './Icon';
import { MENU_MAX } from '../data/mockData';
import { readMenuExcel, nameKey } from '../utils/menuExcel';
import { pixelsOf } from '../utils/photo';
import { fromKey, keyOf, addDays, dayLabel } from '../utils/date';

/**
 * Nhập thực đơn từ Excel: đọc file → bảng xem trước từng dòng (trạng thái rõ ràng) → Xác nhận lưu 1 lần.
 * Trạng thái: Món mới (thêm vào kho) · Có trong kho (dùng lại, có thể bổ sung ảnh) · Đã có món khác (ghi đè hay giữ)
 *             · Không đổi · Bỏ qua (thiếu ngày / tên, ngày đã qua, quá MENU_MAX ngày, trùng ngày)
 * props: file, menu (thực đơn MENU_MAX ngày đang có), dishes (kho món), onClose, onDone(result), toast
 */
export default function MenuImport({ file, menu, dishes, onClose, onDone, toast }) {
  const [step, setStep] = useState('Đang mở file…');
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [overwrite, setOverwrite] = useState(true);
  const [saving, setSaving] = useState(false);
  const [better, setBetter] = useState([]);       // món trong kho đã có ảnh, ảnh trong file nét bằng / hơn: [{ id, img }]
  const [upImg, setUpImg] = useState(true);

  useEffect(() => {
    let live = true;
    readMenuExcel(file, (s) => live && setStep(s))
      .then((d) => live && setData(d))
      .catch((e) => live && setErr(e.message || 'Không đọc được file Excel'));
    return () => { live = false; };
  }, [file]);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && !saving && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose, saving]);

  /* trạng thái từng dòng */
  const rows = useMemo(() => {
    if (!data) return [];
    const t0 = new Date(); const first = keyOf(t0), last = keyOf(addDays(t0, MENU_MAX - 1));
    const kho = { main: new Map(), banh: new Map() };
    dishes.forEach((d) => kho[d.type]?.set(nameKey(d.name), d));
    const cur = new Map(menu.map((r) => [r.date, r]));
    const lastRowOf = new Map();
    data.rows.forEach((r) => r.date && lastRowOf.set(r.date, r.row));
    const fresh = { main: new Set(), banh: new Set() };   // tên mới đã gặp trong file (dòng sau không tính là "mới" nữa)

    const part = (opt, x, date) => {
      if (!x || !x.name) return null;
      const k = nameKey(x.name);
      const have = kho[opt].get(k);
      const now = cur.get(date)?.[opt];
      const same = now && nameKey(now.name) === k;
      return {
        name: x.name, img: x.img,
        kind: have ? 'have' : fresh[opt].has(k) ? 'have' : (fresh[opt].add(k), 'new'),
        addImg: !!(have && !have.img && x.img),
        clash: now && !same ? now.name : null,
        same: !!same,
        shownImg: x.img || have?.img || null,
      };
    };
    return data.rows.map((r) => {
      let skip = '';
      if (!r.date) skip = r.rawDate ? `Không đọc được ngày "${r.rawDate}"` : 'Thiếu ngày';
      else if (r.date < first) skip = 'Ngày đã qua';
      else if (r.date > last) skip = `Quá ${MENU_MAX} ngày tới`;
      else if (!r.main?.name && !r.banh?.name) skip = 'Thiếu tên món';
      else if (lastRowOf.get(r.date) !== r.row) skip = 'Trùng ngày · dùng dòng sau';
      return { ...r, skip, m: skip ? null : part('main', r.main, r.date), b: skip ? null : part('banh', r.banh, r.date),
        img: r.main?.img || r.banh?.img };
    });
  }, [data, menu, dishes]);

  const ok = rows.filter((r) => !r.skip);

  /* món đã có ảnh trong kho (vd ảnh nhập trước đây bị nén mạnh): file có ảnh khác, số điểm ảnh không ít hơn → đề nghị thay */
  useEffect(() => {
    let live = true;
    const cand = new Map();
    rows.forEach((r) => !r.skip && [['main', r.m], ['banh', r.b]].forEach(([opt, p]) => {
      if (!p?.img) return;
      const d = dishes.find((v) => v.type === opt && nameKey(v.name) === nameKey(p.name));
      if (d?.img && d.img !== p.img && !cand.has(d.id)) cand.set(d.id, { id: d.id, img: p.img, old: d.img });
    }));
    Promise.all([...cand.values()].map(async (c) => ((await pixelsOf(c.img)) >= (await pixelsOf(c.old)) ? { id: c.id, img: c.img } : null)))
      .then((l) => live && setBetter(l.filter(Boolean)));
    return () => { live = false; };
  }, [rows, dishes]);
  const nUp = upImg ? better.length : 0;
  const parts = ok.flatMap((r) => [r.m, r.b].filter(Boolean));
  const nNew = parts.filter((p) => p.kind === 'new').length;
  const nClash = parts.filter((p) => p.clash).length;
  const nSkip = rows.length - ok.length;
  const nWrite = parts.filter((p) => p.addImg || (!p.same && (!p.clash || overwrite))).length;   // có gì để lưu không

  const save = async () => {
    setSaving(true);
    try {
      const items = ok.map((r) => ({ date: r.date,
        main: r.m ? { name: r.m.name, img: r.m.img } : null,
        banh: r.b ? { name: r.b.name, img: r.b.img } : null }));
      const res = await api.importMenu(items, overwrite);
      let imgUp = 0;
      if (upImg) for (const b of better) {   // thực đơn đã lưu xong; 1 ảnh lỗi thì các ảnh khác vẫn thay tiếp
        try { await api.saveDish(b); imgUp++; } catch { /* báo gộp bên dưới */ }
      }
      if (imgUp < nUp) toast(`Còn ${nUp - imgUp} món chưa thay được ảnh, nhập lại file để thử lại`, 'bad');
      onDone({ ...res, imgUp });
    } catch (e) { toast(e.message, 'bad'); setSaving(false); }
  };

  const tag = (p) => {
    if (!p) return null;
    if (p.same) return p.addImg ? <><span className="mi-tag have">Có trong kho</span><span className="mi-tag have">+ ảnh</span></>
      : <span className="mi-tag same">Không đổi</span>;
    return <>
      {p.kind === 'new' ? <span className="mi-tag new">Món mới</span> : <span className="mi-tag have">Có trong kho</span>}
      {p.addImg && <span className="mi-tag have">+ ảnh</span>}
      {p.clash && <span className={'mi-tag ' + (overwrite ? 'clash' : 'keep')} title={`Ngày này đang là "${p.clash}"`}>
        {overwrite ? `Thay "${p.clash}"` : `Giữ "${p.clash}"`}</span>}
    </>;
  };

  return <div className="mi-back" onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}>
    <section className="mi" role="dialog" aria-modal="true" aria-label="Nhập thực đơn từ Excel">
      <header className="mi-head">
        <div><h2><Icon d={I.menu} size={20} />Nhập thực đơn từ Excel</h2>
          <small>{file.name}{data && ` · trang "${data.sheet}" · ${data.rows.length} dòng · ${data.imgCount} ảnh`}</small></div>
        <button className="btn sm" onClick={onClose} disabled={saving} aria-label="Đóng"><Icon d={I.x} size={16} /></button>
      </header>

      {!data && !err && <div className="mi-wait"><span className="dotspin" />{step}</div>}
      {err && <div className="mi-wait bad"><Icon d={I.alert} size={18} />{err}</div>}

      {data && <>
        <div className="mi-sum">
          <span><b>{ok.length}</b> ngày sẽ nhập</span>
          {nNew > 0 && <span className="new"><b>{nNew}</b> món mới vào kho</span>}
          {nClash > 0 && <span className="clash"><b>{nClash}</b> ngày đang có món khác</span>}
          {nSkip > 0 && <span className="skip"><b>{nSkip}</b> dòng bỏ qua</span>}
          {nClash > 0 && <label className="mi-ow"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
            Thay món đang có bằng món trong file</label>}
          {better.length > 0 && <label className="mi-ow"><input type="checkbox" checked={upImg} onChange={(e) => setUpImg(e.target.checked)} />
            Cập nhật ảnh {better.length} món trong kho bằng ảnh từ file</label>}
        </div>
        <div className="mi-list">
          <table>
            <thead><tr><th>Dòng</th><th>Ngày</th><th>Ảnh</th><th className="l">Món chính</th>{data.hasBanh && <th className="l">Bánh ngọt</th>}<th className="l">Trạng thái</th></tr></thead>
            <tbody>
              {rows.map((r) => <tr key={r.row} className={r.skip ? 'skip' : ''}>
                <td className="n">{r.row}</td>
                <td className="d">{r.date ? dayLabel(fromKey(r.date)) : <i>{r.rawDate || '—'}</i>}</td>
                <td>{(r.m?.shownImg || r.img) ? <img className="mi-img" src={r.m?.shownImg || r.img} alt="" /> : <span className="mi-img none"><Icon d={I.image} size={18} /></span>}</td>
                <td className="l"><b>{r.main?.name || <i>(trống)</i>}</b></td>
                {data.hasBanh && <td className="l">{r.banh?.name || <i>giữ mặc định</i>}</td>}
                <td className="l st">{r.skip ? <span className="mi-tag skip">Bỏ qua · {r.skip}</span> : <>{tag(r.m)}{r.b && <> <small>Bánh:</small> {tag(r.b)}</>}</>}</td>
              </tr>)}
            </tbody>
          </table>
          {!rows.length && <div className="empty">Không thấy dòng nào có ngày / tên món trong file</div>}
        </div>
      </>}

      <footer className="mi-foot">
        <span className="note">Ảnh giữ nguyên độ nét trong file · món trùng tên (không phân biệt hoa thường) dùng lại món trong kho</span>
        <button className="btn" onClick={onClose} disabled={saving}>Thôi</button>
        <button className="btn primary" onClick={save} disabled={!data || saving || !(nWrite || nUp)}>
          {saving ? <><span className="dotspin" />Đang lưu…</> : <><Icon d={I.check} size={16} w={3} />Nhập {ok.length} ngày</>}</button>
      </footer>
    </section>
  </div>;
}
