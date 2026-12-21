import { useState } from 'react';
import { nz, pct, pct1, pctText, versus } from '../utils/mealStats';

const R = 46, W = 22, LEN = 2 * Math.PI * R, GAP = 2;   // bán kính, độ dày vòng, chu vi, khe giữa các miếng (đơn vị viewBox 120)
/** 1 tông cam, đậm → nhạt theo thứ tự nhiều → ít (đã kiểm tra độ tách bậc); miếng thứ 6 / "Khác" = xám */
const RAMP = ['#7a2b02', '#a33f05', '#cb5109', '#e8742f', '#ee9662'], REST = '#b3bfd6';
const MAX = 6;

/** Xếp nhiều → ít, tối đa MAX miếng: dư thì gộp từ miếng thứ 6 thành "Khác". rows = [{ k, name, n, of }] */
export function slices(rows) {
  const l = rows.filter((r) => r.n > 0).sort((a, b) => b.n - a.n), keep = l.length > MAX ? MAX - 1 : MAX, rest = l.slice(keep);
  return [...l.slice(0, keep), ...(rest.length ? [{ k: null, name: `Khác (${rest.length})`, n: rest.reduce((a, r) => a + r.n, 0), of: rest.reduce((a, r) => a + r.of, 0) }] : [])]
    .map((r, i) => ({ ...r, color: r.color || (r.k === null ? REST : RAMP[i] || REST) }));
}

/**
 * Biểu đồ tròn "trong tổng này ai chiếm phần lớn" + danh sách bên cạnh. Chỉ dùng khi có vài phần.
 * Phần trăm ghi trên miếng, số lượng ghi ở danh sách, số ở giữa LUÔN là tổng.
 *  title · unit = chữ dưới số ở giữa · parts = [{ k, name, n, of, color }] (slices() cho sẵn)
 *  avg = { n, of, heads: [tên cột số lượng, tên cột tổng, tên cột tỉ lệ], per } = số của CẢ CÔNG TY → thêm cột tỉ lệ, "so với trung bình công ty" và dòng
 *        "Trung bình công ty" ở cuối để đối chiếu (per = chữ sau số chênh: suất / lượt)
 *        mốc khác (màn nhóm: mục tiêu): thêm name = tên mốc ("Mục tiêu tối đa"), n / of = tỉ lệ (vd. 5 / 100), rateOnly = dòng cuối chỉ ghi tỉ lệ
 *  sel = k đang lọc · onPick(k, name) = bấm 1 miếng / 1 dòng ("Khác" không bấm được) · onAll = nút xem ngày, giờ, ca của tất cả · none = câu khi không có số
 */
export default function Donut({ title, unit, parts, avg, sel, onPick, onAll, none = 'Không có số liệu' }) {
  const [hot, setHot] = useState('');   // tên miếng đang rê chuột → miếng và dòng cùng sáng
  const sum = parts.reduce((a, p) => a + p.n, 0), live = (p) => onPick && p.k !== null;
  const ref = avg.name || 'Trung bình công ty';
  const cls = (p) => [hot === p.name && 'on', sel && sel !== p.k && hot !== p.name && 'dim', live(p) && 'go'].filter(Boolean).join(' ');
  const act = (p) => ({ onMouseEnter: () => setHot(p.name), onClick: live(p) ? () => onPick(p.k, p.name) : undefined, title: live(p) ? 'Bấm để xem ngày nào, giờ nào, ca nào' : undefined });
  let at = 0;
  return <figure className="pie" onMouseLeave={() => setHot('')}>
    <figcaption><span>{title}</span>{sum > 0 && onAll && <button onClick={onAll}>Xem ngày, giờ, ca ›</button>}</figcaption>
    {!sum ? <div className="empty">{none}</div> : <>
      <svg viewBox="0 0 120 120" role="img" aria-label={`${title}: ${parts.map((p) => `${p.name} ${pct(p.n, sum)}%`).join(', ')}`}>
        {parts.map((p, i) => {
          const len = (p.n / sum) * LEN, gap = parts.length > 1 ? Math.min(GAP, len / 2) : 0, from = at, mid = ((from + len / 2) / LEN) * 2 * Math.PI;
          at += len;
          return <g key={p.name} className={cls(p)} {...act(p)}>
            <circle cx="60" cy="60" r={R} fill="none" stroke={p.color} strokeWidth={hot === p.name ? W + 4 : W} strokeDasharray={`${len - gap} ${LEN - len + gap}`} strokeDashoffset={-from} transform="rotate(-90 60 60)" />
            {p.n / sum >= 0.09 && <text x={60 + R * Math.sin(mid)} y={60 - R * Math.cos(mid) + 3.4} textAnchor="middle" className={'pie-p' + (i > 2 ? ' ink' : '')}>{pct(p.n, sum)}%</text>}
          </g>;
        })}
        <text x="60" y="62" textAnchor="middle" className="pie-n">{sum}</text>
        <text x="60" y="76" textAnchor="middle" className="pie-u">{unit}</text>
      </svg>
      <table className="cmp"><thead><tr><th />{avg.heads.map((h) => <th key={h}>{h}</th>)}<th>so với {ref.toLowerCase()}</th><th /></tr></thead>
        <tbody>{parts.map((p) => { const usual = (p.of * avg.n) / (avg.of || 1), [text, tone] = versus(p.n, usual, avg.per); return <tr key={p.name} className={cls(p)} {...act(p)}>
          <td title={p.name}><i className="k" style={{ background: p.color }} />{live(p) ? <button className="pie-go">{p.name}</button> : p.name}</td><td><b>{p.n}</b></td>
          <td>{nz(p.of)}</td><td><b>{pctText(pct1(p.n, p.of))}</b></td><td title={`Nếu đúng bằng ${ref.toLowerCase()} (${pctText(pct1(avg.n, avg.of))} của ${p.of}) thì là ${Math.round(usual)} ${avg.per}`}><span className={'pie-vs ' + tone}>{text}</span></td><td className="pie-chev" aria-hidden="true">{live(p) && '›'}</td></tr>; })}</tbody>
        <tfoot><tr><td>{ref}</td><td>{!avg.rateOnly && avg.n}</td><td>{!avg.rateOnly && avg.of}</td><td>{pctText(pct1(avg.n, avg.of))}</td><td /><td /></tr></tfoot></table>
    </>}
  </figure>;
}
