import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon, I } from './Icon';
import { useDialog } from '../utils/useDialog';
import { ODD, ODD_KINDS, blank, addMeal, facts, sayOdd, pctText, byName } from '../utils/mealStats';

const LEVEL = { plant: 'Xưởng', dept: 'Tổ / bộ phận', person: 'Nhân viên' };
const KIND_KEY = { skip: 'skip', walk: 'walk', miss: 'wait' };
/** Việc nên làm theo từng loại */
const ADVICE = {
  skip: 'Nhắc hủy đăng ký từ hôm trước nếu không ăn. Suất của hôm nay đã chốt nên bếp vẫn nấu.',
  walk: 'Nhắc đăng ký trước. Bếp nấu theo số đăng ký nên không tính suất của những người này.',
  miss: 'Hỏi xem họ quên đăng ký hay không ăn ở công ty. Nếu quên thì đăng ký giúp các ngày tới.',
};
const TOP = 8, WEEKS = 4;

/** Cộng các suất thỏa keep(p, m) của những người thỏa inside(p) */
const add = (people, inside, keep) => {
  const a = blank();
  people.forEach((p) => { if (inside(p)) p.meals.forEach((m) => { if (keep(p, m)) addMeal(a, p, m); }); });
  return a;
};

/**
 * TRANG CHI TIẾT của 1 xưởng / tổ / nhân viên: chuyện gì, kéo dài bao lâu, ngày nào, những ai, nên làm gì.
 *  at     = { dim: 'plant' | 'dept' | 'person', v, kind }
 *  people = nhân viên + suất của khoảng đang xem (api.getReport) · when = tên khoảng đó
 *  hist   = api.getReport 28 ngày đã qua (null = đang tải)
 *  keep(p, m, hist, all) = suất có thuộc ca / giờ ăn (và ngày, nếu là khoảng đang xem) đang lọc không; all = tính trung bình công ty nên bỏ qua ca
 *  onGo(at) = mở xưởng / tổ / người khác · onBack (null = không có trang trước) · onNames(at) = danh sách tên · onFilter(at) = lọc cả trang
 */
export default function OddDetail({ at, people, hist, keep, future, day, when, onGo, onBack, onClose, onNames, onFilter }) {
  const { dim, v, kind } = at, person = dim === 'person', box = useRef(null);
  useDialog(box, onClose);
  useEffect(() => { box.current?.scrollTo?.(0, 0); }, [at]);

  const c = useMemo(() => {
    const inside = (p) => (person ? p.code === v : p[dim] === v), [, of] = ODD_KINDS[kind];
    const mine = people.filter(inside), now = (p, m) => keep(p, m, false);
    const all = add(people, () => true, (p, m) => keep(p, m, false, true)), me = add(people, inside, now);
    const counts = Object.fromEntries(Object.keys(ODD_KINDS).map((k) => [k, me[k]]));
    /* ngày nào */
    const days = [...new Set(mine.flatMap((p) => p.meals.map((m) => m.date)))].map((date) => { const a = add(mine, () => true, (p, m) => now(p, m) && m.date === date); return { date, n: a[kind], of: of(a) }; })
      .filter((d) => d.n > 0).sort((a, b) => (person ? a.date.localeCompare(b.date) : b.n - a.n || b.date.localeCompare(a.date)));
    /* những ai: xưởng → các tổ, tổ → nhân viên; vượt mức chung nhiều nhất đứng trên */
    const r0 = all[kind] / (of(all) || 1), sub = dim === 'plant' ? 'dept' : 'person', map = new Map();
    if (!person) mine.forEach((p) => {
      const k = sub === 'dept' ? p.dept : p.code;
      if (!map.has(k)) map.set(k, { v: k, name: sub === 'dept' ? p.dept : p.name, a: blank() });
      p.meals.forEach((m) => { if (now(p, m)) addMeal(map.get(k).a, p, m); });
    });
    const subs = [...map.values()].map((x) => ({ ...x, n: x.a[kind], of: of(x.a), size: x.a.codes.size })).filter((x) => x.n > 0)
      .sort((x, y) => (y.n - y.of * r0) - (x.n - x.of * r0) || byName(x.name, y.name));
    return { who: person ? mine[0]?.name || v : v, info: person ? `${v} · ${mine[0]?.plant} · ${mine[0]?.dept} · ${mine[0]?.shiftName}` : `${mine.length} người`,
      fact: facts(kind, me, all), counts, days, subs, sub };
  }, [people, keep, dim, v, kind, person]);

  /* 4 tuần gần nhất (28 ngày đã xong) so với mức chung từng tuần */
  const weeks = useMemo(() => {
    if (!hist) return null;
    const inside = (p) => (person ? p.code === v : p[dim] === v);
    return Array.from({ length: WEEKS }, (_, i) => {
      const part = hist.days.slice(i * 7, i * 7 + 7).map((d) => d.date), from = part[0], to = part[part.length - 1];
      const inWeek = (all) => (p, m) => m.date >= from && m.date <= to && keep(p, m, true, all);
      return { from, to, ...facts(kind, add(hist.people, inside, inWeek(false)), add(hist.people, () => true, inWeek(true))) };
    });
  }, [hist, keep, dim, v, kind, person]);
  const top = weeks ? Math.max(10, ...weeks.map((w) => Math.max(w.rate, w.avg))) * 1.1 : 1;
  const bad = weeks ? weeks.map((w) => w.n >= ODD.min && w.ratio >= ODD.times) : [], nBad = bad.filter(Boolean).length;
  /* 1 người thì mỗi tuần chỉ vài suất → chỉ đếm, không kết luận cao / thấp */
  const trend = person ? (weeks ? `Có ở ${weeks.filter((w) => w.n > 0).length}/4 tuần, tổng ${weeks.reduce((a, w) => a + w.n, 0)} lần` : '') : nBad === 0 ? 'Cả 4 tuần không cao hơn hẳn trung bình công ty' : nBad === 1 && bad[WEEKS - 1] ? 'Mới xuất hiện tuần gần nhất'
    : `Cao hơn trung bình công ty ${nBad}/4 tuần${nBad >= 3 ? ', đã kéo dài' : ''}`;
  const kinds = Object.keys(ODD_KINDS).filter((k) => !future || k === 'miss');
  const [kindName, , unit] = ODD_KINDS[kind];

  return createPortal(<div className="ov-zoombg od-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} className="od" role="dialog" aria-modal="true" aria-label={`Chi tiết ${c.who}`} tabIndex={-1}>
      <header>
        {onBack && <button className="ov-zoom" onClick={onBack}><Icon d={I.left} size={14} w={3} />Quay lại</button>}
        <div><small>{LEVEL[dim]}</small><h2>{c.who}</h2><span>{c.info}</span></div>
        <button className="ov-zoom" onClick={onClose} title="Đóng (Esc)"><Icon d={I.x} size={14} w={3} />Đóng</button>
      </header>
      <div className="seg" role="group" aria-label="Loại bất thường">
        {kinds.map((k) => <button key={k} aria-pressed={k === kind} onClick={() => onGo({ ...at, kind: k }, true)}><i className={'k ' + KIND_KEY[k]} />{ODD_KINDS[k][0]}<i className="n">{c.counts[k]}</i></button>)}
      </div>
      <p className="od-say">{c.fact.n ? <><b>{sayOdd(c.fact, day)[0]}</b>. {sayOdd(c.fact, day)[2]}.</> : <>Không có lượt nào trong khoảng này.</>}
        <small>{when} · {sayOdd(c.fact, day)[1]}</small></p>
      <p className="od-do"><b>Nên làm:</b> {ADVICE[kind]}</p>

      <div className="od-grid">
        <section>
          <h3>4 tuần gần nhất{weeks && <small>{trend}</small>}</h3>
          {!weeks ? <div className="empty">Đang tải…</div> : <>
            <ul className="od-bars">{weeks.map((w) => <li key={w.from}>
              <span>{day(w.from).slice(-5)} – {day(w.to).slice(-5)}</span>
              <i className="od-track"><i className={'m ' + KIND_KEY[kind]} style={{ width: (w.rate / top) * 100 + '%' }} /><u style={{ left: (w.avg / top) * 100 + '%' }} /></i>
              <b>{pctText(w.rate)}</b><small>{w.n}/{w.of}</small><small>công ty {pctText(w.avg)}</small></li>)}</ul>
            <p className="od-note"><u />Vạch đậm = trung bình công ty trong tuần đó</p></>}
        </section>
        <section>
          <h3>Ngày nào{!person && c.days.length > 0 && <small>nhiều nhất đứng trên</small>}</h3>
          {!c.days.length ? <div className="empty">Không có</div> : person ? <div className="od-chips">{c.days.map((d) => <span key={d.date}>{day(d.date)}</span>)}</div>
            : <ul className="od-list">{c.days.slice(0, 5).map((d) => <li key={d.date}><span>{day(d.date)}</span><b>{d.n}</b><small>/{d.of} {unit}</small></li>)}</ul>}
        </section>
        {!person && <section className="wide">
          <h3>{c.sub === 'dept' ? 'Những tổ nào' : 'Những ai'}<small>{c.subs.length > TOP ? `${TOP} trong ${c.subs.length}, ` : ''}bấm để xem tiếp</small></h3>
          {!c.subs.length ? <div className="empty">Không có</div> : <div className="od-subs">{c.subs.slice(0, TOP).map((x) => <button key={x.v} onClick={() => onGo({ dim: c.sub, v: x.v, kind })}>
            <span><b>{x.name}</b><small>{c.sub === 'dept' ? `${x.size} người` : x.v}</small></span><em>{x.n}<small>/{x.of} {unit}</small></em></button>)}</div>}
        </section>}
      </div>
      <footer>
        {!person && <button className="btn sm" onClick={() => onFilter(at)}>Lọc cả trang theo {c.who}</button>}
        <button className="btn sm primary" onClick={() => onNames(at)}>{person ? 'Xem trong danh sách' : `Danh sách tên: ${kindName.toLowerCase()}`}</button>
      </footer>
    </div>
  </div>, document.body);
}
