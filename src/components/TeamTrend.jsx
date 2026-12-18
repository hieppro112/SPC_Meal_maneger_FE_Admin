import { useState } from 'react';
import { ODD_KINDS, pct1, pctText } from '../utils/mealStats';
import { LIMIT, ofKind } from '../utils/teamStats';
import { ddmm, fromKey } from '../utils/date';
import { niceTicks, useSize } from './Bars';

/**
 * XU HƯỚNG 8 TUẦN (màn Thống kê nhóm): mỗi loại 1 khung nhỏ, cùng thang % (khung cạnh nhau so được bằng mắt).
 * Đường = tỉ lệ từng tuần, vạch đứt = mức tối đa của mục tiêu. Nhắc nhở có hiệu quả thì đường đi xuống.
 *  weeks = weeksOf(...) · kinds = loại cần vẽ ('skip' | 'miss' | 'walk') · names = { kind: tên khung }
 */
const H = 150, L = 34, R = 44, T = 14, B = 30;

function Panel({ weeks, kind, name, top, ticks }) {
  const [ref, w] = useSize();
  const [at, setAt] = useState(-1);   // tuần đang rê chuột
  const pts = weeks.map((x) => { const of = ofKind(kind, x.a); return of ? { n: x.a[kind], of, r: pct1(x.a[kind], of) } : null; });
  const band = w > 0 ? (w - L - R) / weeks.length : 0;
  const X = (i) => L + (i + 0.5) * band, Y = (v) => T + (H - T - B) * (1 - v / top);
  /* đường: tuần không có số liệu → ngắt đoạn */
  const d = pts.map((p, i) => (p ? `${i && pts[i - 1] ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.r).toFixed(1)}` : '')).join('');
  const lastI = pts.map((p, i) => (p ? i : -1)).filter((i) => i >= 0).pop();
  const lim = LIMIT[kind], every = band < 40 ? 2 : 1, tip = at >= 0 && weeks[at];
  const [, , unit] = ODD_KINDS[kind];
  const label = weeks.map((x, i) => pts[i] && `${ddmm(fromKey(x.from))}: ${pctText(pts[i].r)}`).filter(Boolean).join(', ');
  return <figure className={'tm-tr-p tm-tr-' + kind}>
    <figcaption>{name}<small>tối đa {lim}%</small></figcaption>
    <div ref={ref} className="rchart tm-tr-c"onMouseLeave={() => setAt(-1)}>
      {w > 0 && <svg width={w} height={H} role="img" aria-label={`${name} theo tuần: ${label}. Mức tối đa ${lim}%`}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={w - R} y1={Y(t)} y2={Y(t)} className="rgl" /><text x={L - 8} y={Y(t) + 4} className="rtick" textAnchor="end">{t}%</text></g>)}
        <line x1={L} x2={w - R} y1={Y(lim)} y2={Y(lim)} className="tm-tr-lim" />
        <text x={w - R + 4} y={Y(lim) + 4} className="tm-tr-limt">{lim}%</text>
        {at >= 0 && <line x1={X(at)} x2={X(at)} y1={T - 6} y2={H - B} className="tm-tr-x" />}
        <path d={d} className="tm-tr-line" />
        {pts.map((p, i) => p && <circle key={i} cx={X(i)} cy={Y(p.r)} r={i === at || i === lastI ? 5 : 4} className={'tm-tr-dot' + (p.r > lim ? ' hi' : '')} />)}
        {lastI >= 0 && at !== lastI && <text x={X(lastI) + 9} y={Y(pts[lastI].r) - 6} className="tm-tr-end">{pctText(pts[lastI].r)}</text>}
        {weeks.map((x, i) => i % every === (weeks.length - 1) % every && <text key={x.k} x={X(i)} y={H - B + 17} textAnchor="middle" className={'rxs' + (i === at ? ' b' : '')}>{ddmm(fromKey(x.from))}</text>)}
        <line x1={L} x2={w - R} y1={Y(0)} y2={Y(0)} className="raxis" />
        {weeks.map((x, i) => <rect key={x.k} x={L + i * band} y={0} width={band} height={H} fill="transparent" onMouseEnter={() => setAt(i)} />)}
      </svg>}
      {tip && <div className={'rtip' + (X(at) > w / 2 ? ' flip' : '')} style={{ left: X(at), top: T }}>
        <b>Tuần {ddmm(fromKey(tip.from))} – {ddmm(fromKey(tip.to))}</b>
        {pts[at] ? <><span className="tot">{name}<em>{pctText(pts[at].r)}</em></span>
          <span className="mut">{pts[at].n} trong {pts[at].of} {unit} · {pts[at].r > lim ? 'vượt mục tiêu' : 'trong mục tiêu'}</span></>
          : <span className="mut">Không có số liệu</span>}
      </div>}
    </div>
  </figure>;
}

export default function TeamTrend({ weeks, kinds, names }) {
  /* cùng 1 thang cho mọi khung, luôn thấy được vạch mục tiêu */
  const max = Math.max(...kinds.map((k) => LIMIT[k]), ...weeks.flatMap((x) => kinds.map((k) => (ofKind(k, x.a) ? pct1(x.a[k], ofKind(k, x.a)) : 0))));
  const ticks = niceTicks(max * 1.1, 3), top = ticks[ticks.length - 1];
  return <div className="tm-tr">{kinds.map((k) => <Panel key={k} weeks={weeks} kind={k} name={names[k]} top={top} ticks={ticks} />)}</div>;
}
