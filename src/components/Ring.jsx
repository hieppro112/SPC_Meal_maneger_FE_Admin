/** Vòng tiến độ % ngày làm đã đăng ký */
export default function Ring({ pct }) {
  const r = 22, c = 2 * Math.PI * r;
  return (
    <svg className="ring" viewBox="0 0 54 54" aria-hidden="true">
      <circle cx="27" cy="27" r={r} fill="none" stroke="#e3e8f2" strokeWidth="6" />
      <circle cx="27" cy="27" r={r} fill="none" stroke={pct >= 100 ? '#14935a' : '#f5b100'} strokeWidth="6" strokeLinecap="round"
        strokeDasharray={`${(c * pct) / 100} ${c}`} transform="rotate(-90 27 27)" />
      <text x="27" y="31" textAnchor="middle" fontSize="12" fontWeight="800" fill="#1d3a8f">{pct}%</text>
    </svg>
  );
}
