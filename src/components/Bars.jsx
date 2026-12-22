import { useLayoutEffect, useRef, useState } from 'react';
import { ST_NAME, ODD, ODD_KINDS, pct1, pctText, timesText, tail } from '../utils/mealStats';

/* Biểu đồ cột dùng chung: Thống kê toàn công ty + Thống kê nhóm */

/** Bước chia trục tròn (1/2/5 × 10ⁿ, tối thiểu 1) → ~4 vạch */
export function niceTicks(max, n = 4) {
  const raw = Math.max(max, 1) / n, p = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw));
  const top = Math.max(step, Math.ceil(max / step) * step);
  return Array.from({ length: top / step + 1 }, (_, i) => i * step);
}
/** Cột: bo 4px ở đầu dữ liệu, vuông ở đường gốc */
const colPath = (x, top, bot, w, r) => {
  const h = bot - top;
  if (h <= 0) return '';
  r = Math.min(r, h, w / 2);
  return `M${x},${bot}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${bot}Z`;
};
/** Kích thước khung chứa [ref, rộng, cao] — biểu đồ vẽ vừa khít khung */
export function useSize() {
  const ref = useRef(null);
  const [z, setZ] = useState([0, 0]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setZ((o) => (o[0] === el.clientWidth && o[1] === el.clientHeight ? o : [el.clientWidth, el.clientHeight]));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, ...z];
}

/**
 * nums = 'all': ghi số trong từng phần của cột chồng nếu phần đó đủ chỗ (cao hơn 1 dòng chữ có đệm, rộng vừa số).
 * Chỉ khi cột đủ rộng và mọi cột đều có nhãn (xem ít mốc, vd. 7 ngày, theo giờ ăn); xem nhiều ngày thì cột hẹp,
 * ghi số trong cột cạnh số trên đầu cột sẽ thành 2 hàng số dày đặc → chỉ để số tổng, chi tiết xem trong tooltip.
 */
function segNums(r, parts, y, x, cw) {
  const fs = 11.5, wd = (v) => String(v).length * fs * 0.62;
  let from = 0;
  return parts.map((s) => {
    const a = y(from + r[s]), b = y(from), v = r[s];
    from += v;
    return b - a >= fs + 5 && wd(v) <= cw - 4 && <text key={s} x={x + cw / 2} y={(a + b) / 2 + fs * 0.36} textAnchor="middle" className={'rin ' + s}>{v}</text>;
  });
}

/**
 * MỐC CÓ VẤN ĐỀ: tỉ lệ của 1 loại (ODD_KINDS: không ăn / không ĐK mà ăn / chưa ĐK) cao hơn hẳn mức chung của CHÍNH biểu đồ này
 * — từ ODD.min lần trở lên, gấp ODD.times lần mức chung, VÀ khó là ngẫu nhiên (xác suất nhị thức ≤ 5%; nhóm ít người 3/24 suất thì chưa tính).
 * Phần "không ăn" trong cột chồng chỉ là 1 lát mỏng (vài %), nhìn cột khó thấy ngày nào tệ → tô nền cam cả cột cho dễ thấy.
 */
export function flagsOf(rows, kinds) {
  const base = Object.fromEntries(kinds.map((k) => {
    const of = rows.reduce((a, r) => a + ODD_KINDS[k][1](r), 0);
    return [k, of ? rows.reduce((a, r) => a + r[k], 0) / of : 0];
  }));
  return new Map(rows.map((r) => [r.k, kinds.map((kind) => {
    const n = r[kind], of = ODD_KINDS[kind][1](r);
    return of && base[kind] && n >= ODD.min && n / of >= base[kind] * ODD.times && tail(n, of, base[kind]) <= 0.05 ? { kind, n, of, rate: pct1(n, of), base: pct1(base[kind] * 1000, 1000), times: n / of / base[kind] } : null;
  }).filter(Boolean)]));
}

/**
 * Cột theo ngày / giờ / xưởng. Mỗi mốc: cột chính chồng theo stack (số ghi trên đầu cột = cộng các phần của stack;
 * màn công ty: stack cộng lại = SỐ ĐĂNG KÝ) và cột hẹp bên cạnh = không đăng ký mà ăn (side, '' = không có).
 * Không có side thì số của từng phần ghi ngay trong cột (khi đủ chỗ).
 * rows[i] = { k, l1, l2, title, ...số liệu } · bấm 1 cột = lọc · nums = 'all' → ghi số mọi phần (segNums), mặc định chỉ phần đủ cao
 * flag = các loại cần soi (vd. ['skip', 'walk'], ngày tới ['miss']) → mốc cao hơn hẳn mức chung: nền cam + chấm cam dưới trục + lý do trong tooltip
 * rows[i].stack = thành phần riêng của cột đó (khung trộn ngày đã qua + ngày tới: ngày tới chồng theo số đăng ký) · không có = stack
 * rows[i].today = cột của HÔM NAY → nền xanh + nhãn "Hôm nay" + vạch ngăn với ngày tới (nhìn vào là biết ngay)
 */
export default function Bars({ rows, stack, side, sel, onPick, name, total, nums, flag }) {
  const [ref, w, h] = useSize();
  const [tip, setTip] = useState(null);   // { x, y, flip, up, k }
  const H = Math.max(120, h || 230), L = 34, R = 6, T = 22, B = 38;
  const stk = (r) => r.stack || stack;
  const sum = (r) => stk(r).reduce((a, s) => a + r[s], 0);   // chiều cao cột chính
  const ticks = niceTicks(Math.max(...rows.map((r) => Math.max(sum(r), side ? r[side] : 0))));
  const top = ticks[ticks.length - 1];
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const band = w > 0 ? (w - L - R) / rows.length : 0;
  const all = !side && nums === 'all';
  const cw = Math.min(side ? 24 : 38, band * (side ? 0.5 : 0.65)), sw = side ? Math.min(12, band * 0.25) : 0, full = cw + (side ? sw + 2 : 0);
  const every = band < 36 ? Math.ceil(36 / Math.max(band, 1)) : 1;   // màn hẹp: bớt nhãn cho khỏi đè nhau
  const move = (e, k) => {
    const r = ref.current.getBoundingClientRect(), x = e.clientX - r.left;
    setTip({ x, y: e.clientY - r.top, flip: x > r.width / 2, up: e.clientY - r.top > H * 0.4, k });
  };
  const td = tip && rows.find((r) => r.k === tip.k);
  const flags = flag ? flagsOf(rows, flag) : new Map(), tf = td && flags.get(td.k);
  return (
    <div ref={ref} className="rchart fit" onMouseLeave={() => setTip(null)}>
      {w > 0 && <svg width={w} height={H} role="img" aria-label={name}>
        {ticks.map((t) => <g key={t}>
          <line x1={L} x2={w - R} y1={y(t)} y2={y(t)} className="rgl" />
          <text x={L - 8} y={y(t) + 4} className="rtick" textAnchor="end">{t}</text>
        </g>)}
        {rows.map((r, i) => {
          const x0 = L + i * band, cx = x0 + band / 2, x = cx - full / 2, label = i % every === 0 || r.today;
          const parts = stk(r).filter((s) => r[s] > 0), bad = flags.get(r.k)?.length > 0;
          let base = 0;
          return <g key={r.k} className={(sel && sel !== r.k ? 'dim' : '') + (r.today ? ' is-today' : '')}>
            {r.today && <rect x={x0 + 1} y={1} width={Math.max(0, band - 2)} height={H - B + 34} rx="9" className="rtoday" />}
            {r.today && i < rows.length - 1 && <line x1={x0 + band} x2={x0 + band} y1={6} y2={H - B} className="rtoday-sep" />}
            {(sel === r.k || td?.k === r.k) ? <rect x={x0 + 1} y={4} width={Math.max(0, band - 2)} height={H - B - 4} rx="8" className="rband" />
              : bad && <rect x={x0 + 1} y={4} width={Math.max(0, band - 2)} height={H - B - 4} rx="8" className="rflag" />}
            {bad && <circle cx={cx} cy={H - B + 5} r={3} className="rflag-dot" />}
            {parts.map((s, n) => {
              const bot = y(base) - (n ? 2 : 0);
              base += r[s];
              return <path key={s} d={colPath(x, Math.min(y(base), bot - 1), bot, cw, n === parts.length - 1 ? 4 : 0)} className={'m-' + s} />;
            })}
            {all && every === 1 && cw >= 24 && segNums(r, parts, y, x, cw)}
            {!side && !all && cw >= 24 && parts.map((s, n) => {   // số trong cột: chỉ ghi khi đủ chỗ
              const from = parts.slice(0, n).reduce((a, k) => a + r[k], 0), a = y(from + r[s]), b = y(from);
              return b - a >= 15 && <text key={s} x={x + cw / 2} y={(a + b) / 2 + 4} textAnchor="middle" className={'rin ' + s}>{r[s]}</text>;
            })}
            {sum(r) > 0 && label && <text x={x + cw / 2} y={y(sum(r)) - 6} textAnchor="middle" className="rcap">{sum(r)}</text>}
            {side && r[side] > 0 && <path d={colPath(x + cw + 2, y(r[side]), y(0), sw, 4)} className={'m-' + side} />}
            {side && r[side] > 0 && band >= 44 && <text x={x + cw + 2 + sw / 2} y={y(r[side]) - 5} textAnchor="middle" className="rcap">{r[side]}</text>}
            {label && <text x={cx} y={H - B + 18} textAnchor="middle" className={'rxl' + (r.today ? ' today' : sel === r.k ? ' b' : bad ? ' w' : '')}>{r.today ? 'Hôm nay' : r.l1}</text>}
            {label && <text x={cx} y={H - B + 32} textAnchor="middle" className={'rxs' + (r.today ? ' today' : '')}>{r.l2}</text>}
            <rect x={x0} y={0} width={band} height={H} fill="transparent" className="rhit" onMouseMove={(e) => move(e, r.k)} onClick={() => onPick(r.k)} />
          </g>;
        })}
        <line x1={L} x2={w - R} y1={y(0)} y2={y(0)} className="raxis" />
      </svg>}
      {td && <div className={'rtip' + (tip.flip ? ' flip' : '') + (tip.up ? ' up' : '')} style={{ left: tip.x, top: tip.y }}>
        <b>{td.today && <i className="rtip-today">Hôm nay</i>}{td.title}</b>
        <span className="tot">{total}<em>{td.reg}</em></span>
        {!stk(td).includes('main') && <span className="mut">Món chính {td.main} · Bánh ngọt {td.banh}</span>}
        {stk(td).map((s) => (s !== 'wait' || td.wait > 0) && <span key={s}><i className={'k ' + s} />{ST_NAME[s]}<em>{td[s]}</em></span>)}
        {side && <span className="tot"><i className={'k ' + side} />{ST_NAME[side]}<em>{td[side]}</em></span>}
        {stk(td).includes('lateAte') && td.late > td.lateAte && <span className="mut">+ {td.late - td.lateAte} suất đăng ký bất thường chưa / không ăn (đã tính ở trên)</span>}
        <span className="mut">Làm theo ca {td.working} · chưa đăng ký {td.miss}{td.offReg > 0 && ` · đi làm ngày nghỉ ${td.offReg}`}</span>
        {tf?.map((x) => <span key={x.kind} className="rwarn">{ODD_KINDS[x.kind][0]} {pctText(x.rate)} · gấp {timesText(x.times)} lần mức chung {pctText(x.base)}</span>)}
      </div>}
    </div>
  );
}
