import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, I } from './Icon';
import { ODD, ODD_KINDS, byName, pct1, pctText, tail, timesText, unitOf } from '../utils/mealStats';
import { fromKey } from '../utils/date';
import { useDialog } from '../utils/useDialog';

const WHO = 24;   // số tên hiện trước
const weekday = (date) => { const d = fromKey(date).getDay(); return d ? `Thứ ${d + 1}` : 'Chủ nhật'; };
const cell = () => ({ n: 0, of: 0 });
const put = (map, k, hit) => { if (!map.has(k)) map.set(k, cell()); const c = map.get(k); c.of++; if (hit) c.n++; };

/**
 * BỎ SUẤT KHI NÀO của 1 nơi: thẻ ngày / giờ / ca bỏ nhiều nhất, bảng ngày (hoặc thứ) × giờ ăn, bảng theo ca.
 * Ô chỉ ghi số suất (tỉ lệ ở dòng / cột tổng), ô cam = tỉ lệ cao hơn mức chung của chính nơi đó. Bấm ô / thẻ → những ai.
 *  name = tên nơi đang xem · kind = 'skip' | 'miss' (ngày tới) · meals = [{ p, m }] suất của nơi đó · avg = { n, of } của cả công ty
 *  slots = api.getReport().slots · day(k) = ngày dạng ngắn · scope = khoảng thời gian · onFilter (null = không có) = lọc cả trang theo nơi này
 */
export default function SkipWhen({ name, kind, meals, avg, slots, day, scope, onFilter, onClose }) {
  const box = useRef(null);
  useDialog(box, onClose);
  const dates = useMemo(() => [...new Set(meals.map((x) => x.m.date))].sort(), [meals]);
  const many = dates.length > 7;
  const [each, setEach] = useState(false);          // nhiều ngày: gộp theo thứ trong tuần hay xem từng ngày
  const [sel, setSel] = useState(null);             // ô đang bấm { row?, slot?, shift? }
  const week = many && !each, rowOf = (m) => (week ? weekday(m.date) : m.date);
  const hit = ODD_KINDS[kind][3], inBase = (m) => (kind === 'skip' ? m.st === 'ate' || m.st === 'skip' : m.works), unit = unitOf(kind), verb = kind === 'skip' ? 'bỏ' : 'chưa đăng ký';

  const c = useMemo(() => {
    const all = cell(), grid = new Map(), row = new Map(), slot = new Map(), shift = new Map(), shiftName = {}, nDay = {};
    meals.forEach(({ p, m }) => {
      if (!inBase(m)) return;
      const h = hit(m), r = rowOf(m);
      all.of++; if (h) all.n++;
      put(grid, r + '|' + m.slot, h); put(row, r, h); put(slot, m.slot, h); put(shift, p.shift, h);
      shiftName[p.shift] = p.shiftName; (nDay[r] = nDay[r] || new Set()).add(m.date);
    });
    const rows = [...row.keys()].sort((a, b) => (week ? (a === 'Chủ nhật') - (b === 'Chủ nhật') || byName(a, b) : a.localeCompare(b)));
    return { all, grid, row, slot, shift, shiftName, nDay, rows, cols: slots.filter((s) => slot.has(s.key)), shifts: [...shift.keys()].sort((a, b) => byName(shiftName[a], shiftName[b])) };
  }, [meals, week, kind, slots]);   // eslint-disable-line react-hooks/exhaustive-deps

  const base = c.all.n / (c.all.of || 1);
  const tone = (x) => (!x || x.n < ODD.min || x.n / x.of < base * ODD.times ? '' : x.n / x.of >= base * ODD.timesHigh ? ' sw-hi' : ' sw-mid');
  const rowName = (r) => (week ? r : day(r)), slotOf = (k) => slots.find((x) => x.key === k);
  const ofText = (x) => `${x.n} trong ${x.of} ${ODD_KINDS[kind][2]} = ${pctText(pct1(x.n, x.of))}`;
  /* thẻ "nhiều nhất" (chỉ khi có từ 2 lựa chọn) · sure = cao hơn hẳn và khó có thể do ngẫu nhiên */
  const rate = ([, x]) => x.n / x.of, most = (map) => [...map].sort((x, y) => (week && map === c.row ? 0 : y[1].n - x[1].n) || rate(y) - rate(x))[0];   // thứ: có thứ 5 ngày, có thứ 4 ngày → so tỉ lệ
  const sure = (map) => [...map.values()].some((x) => tone(x) && tail(x.n, x.of, base) * map.size <= 0.05);
  const cards = [['row', c.row, week ? 'Thứ' : 'Ngày', rowName], ['slot', c.slot, 'Giờ ăn', (k) => slotOf(k).time, (k) => slotOf(k).shiftName], ['shift', c.shift, 'Ca', (k) => c.shiftName[k]]]
    .filter(([, map]) => map.size > 1).map(([dim, map, label, text, more]) => { const [k, x] = most(map); return { dim, k, x, label, text: text(k), more: more?.(k) }; });
  const even = cards.length > 0 && ![c.row, c.slot, c.shift].some(sure);

  const same = (a) => sel && sel.row === a.row && sel.slot === a.slot && sel.shift === a.shift;
  const pick = (a) => setSel(same(a) ? null : a);
  /* 1 ô: rate = ghi thêm tỉ lệ (dòng / cột tổng, bảng ca) */
  const num = (x, at, rate) => <td key={`${at.slot}|${at.shift}|${at.row}`} className={(rate ? 'sw-t' : 'sw-c') + tone(x) + (same(at) ? ' sel' : '')}>{!x ? <i>–</i>
    : <button disabled={!x.n} onClick={() => pick(at)} aria-pressed={!!same(at)} title={ofText(x) + (x.n ? '. Bấm để xem những ai' : '')}><b>{x.n}</b>{rate && <small>{pctText(pct1(x.n, x.of))}</small>}</button>}</td>;

  const who = useMemo(() => {
    if (!sel) return [];
    const map = new Map();
    meals.forEach(({ p, m }) => { if (hit(m) && (!sel.row || rowOf(m) === sel.row) && (!sel.slot || m.slot === sel.slot) && (!sel.shift || p.shift === sel.shift)) map.set(p.code, { p, n: (map.get(p.code)?.n || 0) + 1 }); });
    return [...map.values()].sort((a, b) => b.n - a.n || byName(a.p.name, b.p.name));
  }, [meals, sel]);                 // eslint-disable-line react-hooks/exhaustive-deps
  const selName = sel && [sel.row && rowName(sel.row), sel.slot && `giờ ${slotOf(sel.slot).time} (${slotOf(sel.slot).shiftName})`, sel.shift && c.shiftName[sel.shift]].filter(Boolean).join(', ');
  const selCell = sel && (sel.shift ? c.shift.get(sel.shift) : sel.row && sel.slot ? c.grid.get(sel.row + '|' + sel.slot) : sel.row ? c.row.get(sel.row) : c.slot.get(sel.slot));

  return createPortal(<div className="ov-zoombg od-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} className="od sw" role="dialog" aria-modal="true" aria-label={`${name}: ${verb} khi nào`} tabIndex={-1}>
      <header>
        <div><h2>{name}</h2><span>{ODD_KINDS[kind][0]} · {scope}</span></div>
        <button className="ov-zoom" onClick={onClose} title="Đóng (Esc)"><Icon d={I.x} size={14} w={3} />Đóng</button>
      </header>
      {!c.all.n ? <div className="empty">{kind === 'skip' ? 'Chưa có suất nào bị bỏ' : 'Mọi người đi làm đều đã đăng ký'}</div> : <>
        <div className="sw-cards">
          <div className="sw-hero"><small>{kind === 'skip' ? 'Tổng suất bỏ' : 'Tổng chưa đăng ký'}</small><b>{c.all.n}</b><span>{pctText(pct1(c.all.n, c.all.of))} của {c.all.of} {ODD_KINDS[kind][2]}</span><span>trung bình công ty {pctText(pct1(avg.n, avg.of))}</span></div>
          {cards.map((x) => <button key={x.dim} className={same({ [x.dim]: x.k }) ? 'sel' : ''} onClick={() => pick({ [x.dim]: x.k })} title="Bấm để xem những ai">
            <small>{x.label} {verb} nhiều nhất</small><b>{x.text}</b><span>{x.x.n} {unit} · {pctText(pct1(x.x.n, x.x.of))}</span>{x.more && <span>{x.more}</span>}</button>)}
        </div>
        {even && <p className="sw-note">Nhìn chung khá đều, không có ngày, giờ hay ca nào cao hơn hẳn.{[...c.grid.values()].some(tone) && ' Ô cam chỉ có ít suất nên chưa chắc chắn.'}</p>}
        <div className="sw-grid">
          <section>
            <h3>{week ? 'Thứ' : 'Ngày'} và giờ ăn{many && <span className="seg" role="group" aria-label="Gom theo"><button aria-pressed={!each} onClick={() => { setEach(false); setSel(null); }}>Theo thứ</button><button aria-pressed={each} onClick={() => { setEach(true); setSel(null); }}>Từng ngày</button></span>}</h3>
            <div className="rtw"><table className="sw-tbl">
              <thead><tr><th />{c.cols.map((s) => <th key={s.key}>{s.time}<small>{s.shiftName}</small></th>)}<th>Tổng</th></tr></thead>
              <tbody>{c.rows.map((r) => <tr key={r}><th>{rowName(r)}{week && <small>{c.nDay[r].size} ngày</small>}</th>
                {c.cols.map((s) => num(c.grid.get(r + '|' + s.key), { row: r, slot: s.key }))}{num(c.row.get(r), { row: r }, true)}</tr>)}</tbody>
              {c.rows.length > 1 && <tfoot><tr><th>Tổng</th>{c.cols.map((s) => num(c.slot.get(s.key), { slot: s.key }, true))}<td className="sw-t all"><b>{c.all.n}</b><small>{pctText(pct1(c.all.n, c.all.of))}</small></td></tr></tfoot>}
            </table></div>
            <p className="sw-key"><span><i />quanh mức chung {pctText(pct1(c.all.n, c.all.of))}</span><span><i className="sw-mid" />cao gấp {timesText(ODD.times)} lần</span><span><i className="sw-hi" />gấp {ODD.timesHigh} lần trở lên</span></p>
          </section>
          <section>
            <h3>Ca</h3>
            <table className="sw-tbl sw-ca"><tbody>{c.shifts.map((k) => <tr key={k}><th>{c.shiftName[k]}</th>{num(c.shift.get(k), { shift: k }, true)}</tr>)}</tbody></table>
          </section>
        </div>
        <section className="sw-who" aria-live="polite">
          {!sel ? <p>Bấm 1 ô hoặc 1 thẻ ở trên để xem những ai.</p> : <>
            <h3>{who.length} người · {selName}<small>{ofText(selCell)}</small></h3>
            <ul>{who.slice(0, WHO).map(({ p, n }) => <li key={p.code} title={`${p.code} · ${p.plant}`}><b>{p.name}</b><small>{p.dept}</small>{n > 1 && <em>{n} lần</em>}</li>)}</ul>
            {who.length > WHO && <p>và {who.length - WHO} người nữa</p>}</>}
        </section>
      </>}
      {onFilter && <footer><button className="btn sm" onClick={onFilter}>Lọc cả trang theo {name}</button></footer>}
    </div>
  </div>, document.body);
}
