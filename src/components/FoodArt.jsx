import { memo, useId, useLayoutEffect, useRef, useState } from 'react';
import { useMealImg } from '../api/mealImg';

/** Ảnh đã vẽ sẵn theo tên món → data URL. Vẽ SVG 1 lần rồi dùng <img>: giảm ~3.000 nút DOM, bấm/kéo mượt hơn trên tablet. */
const CACHE = new Map();
const BIG_ZOOM = 1.5;

function hashRand(str) {
  let s = 0;
  for (const ch of str) s = (s * 31 + ch.charCodeAt(0)) % 2147483647;
  s = s || 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/**
 * Ảnh món ăn: ưu tiên ảnh thật (item.img, hoặc ảnh trong thư mục meal_img trên server);
 * chưa có ảnh / ảnh lỗi → vẽ minh họa SVG theo loại món như cũ.
 * fit=true: hiện toàn bộ ảnh (không cắt), dùng trong thẻ ngày.
 * big=true: khung lớn (màn bếp, xem phóng to) → hiện trọn ảnh, chỉ phóng tối đa BIG_ZOOM lần kích thước thật cho khỏi mờ,
 *   phần khung còn dư lấp bằng chính ảnh đó làm nhòe. Khung chứa phải có position:relative và tự có chiều cao.
 * Lần đầu vẽ SVG, chụp lại thành data URL (CACHE), các lần sau chỉ là 1 thẻ <img>.
 */
function FoodArt({ item, fit, big }) {
  const uid = useId().replace(/:/g, '');
  const key = item.name + (fit ? '|fit' : '');
  const [url, setUrl] = useState(() => CACHE.get(key));
  const ref = useRef(null);
  const shared = useMealImg(item.name);
  const [bad, setBad] = useState(null);             // URL ảnh thật bị lỗi → dùng minh họa
  const real = item.img || shared;
  const useReal = real && bad !== real;
  const [nat, setNat] = useState(null);             // { src, w, h } kích thước thật (chỉ dùng khi big)
  useLayoutEffect(() => {
    if (useReal) return;
    const hit = CACHE.get(key);
    if (hit) { if (hit !== url) setUrl(hit); return; }
    if (!ref.current) return;
    const u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(ref.current));
    CACHE.set(key, u);
    setUrl(u);
  }, [key, useReal, url]);
  if (useReal && big) return <span className="fa-big">
    <img className="fa-bk" src={real} alt="" aria-hidden="true" draggable={false} />
    <img className="fa-fg" src={real} alt={item.name} draggable={false} onError={() => setBad(real)}
      onLoad={(e) => setNat({ src: real, w: e.target.naturalWidth, h: e.target.naturalHeight })}
      style={nat?.src === real ? { maxWidth: nat.w * BIG_ZOOM, maxHeight: nat.h * BIG_ZOOM } : null} />
  </span>;
  if (useReal) return <img className="foodimg real" src={real} alt={item.name} draggable={false} decoding="async" onError={() => setBad(real)}
    style={fit ? { objectFit: 'contain', background: item.bg } : { objectFit: 'cover' }} />;
  if (url && url === CACHE.get(key)) return <img className="foodimg" src={url} alt={item.name} draggable={false} decoding="async" style={fit ? { background: item.bg } : null} />;
  const r = hashRand(item.name);
  const herbs = Array.from({ length: 7 }, () => ({ x: 60 + r() * 90, y: 58 + r() * 30, a: r() * 180 }));
  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" className="foodimg" viewBox="0 0 200 140" preserveAspectRatio={fit ? 'xMidYMid meet' : 'xMidYMid slice'}
      style={fit ? { background: item.bg } : null} role="img" aria-label={item.name}>
      <defs>
        <linearGradient id={'g' + uid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={item.c1} /><stop offset="1" stopColor={item.c2} /></linearGradient>
      </defs>
      <rect width="200" height="140" fill={item.bg} />
      <ellipse cx="104" cy="118" rx="80" ry="12" fill="#000" opacity=".08" />
      {item.kind === 'rice' && <g>
        <ellipse cx="100" cy="84" rx="80" ry="40" fill="#fff" /><ellipse cx="100" cy="82" rx="64" ry="30" fill="#f1f1ef" />
        <ellipse cx="80" cy="76" rx="38" ry="22" fill="#fbf8f0" />
        {Array.from({ length: 18 }, (_, i) => <ellipse key={i} cx={52 + r() * 54} cy={62 + r() * 28} rx="3" ry="1.6" fill="#e8e2d2" transform={`rotate(${r() * 180} ${52 + i} 70)`} />)}
        <path d="M108 66c18-12 46-6 50 10s-12 26-34 24-30-22-16-34z" fill={`url(#g${uid})`} />
        <path d="M118 70c10-5 26-3 30 4" stroke="#fff" strokeOpacity=".45" strokeWidth="3" fill="none" strokeLinecap="round" />
        <ellipse cx="132" cy="102" rx="14" ry="5" fill="#7cb342" /><circle cx="62" cy="96" r="5" fill="#e53935" /><circle cx="72" cy="99" r="4" fill="#c62828" />
      </g>}
      {item.kind === 'bowl' && <g>
        <path d="M22 66h156c0 34-36 56-78 56S22 100 22 66z" fill="#fff" /><path d="M40 98c18 16 102 16 120 0" stroke="#3b6ea5" strokeWidth="3" fill="none" opacity=".5" />
        <ellipse cx="100" cy="66" rx="78" ry="18" fill={item.c1} />
        {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M${44 + i * 6} ${64 + (i % 2) * 4}q14 -8 28 0t28 0t28 0`} stroke="#fbf1d6" strokeWidth="3" fill="none" strokeLinecap="round" />)}
        {[0, 1, 2].map((i) => <ellipse key={i} cx={78 + i * 22} cy={62 + (i % 2) * 4} rx="11" ry="6" fill={item.c2} />)}
        {herbs.map((h, i) => <ellipse key={i} cx={h.x} cy={h.y - 6} rx="5" ry="2.4" fill="#4caf50" transform={`rotate(${h.a} ${h.x} ${h.y - 6})`} />)}
        <path d="M150 20l-30 46M162 24l-34 44" stroke="#8d6e63" strokeWidth="3.5" strokeLinecap="round" />
      </g>}
      {item.kind === 'bread' && <g>
        <g transform="rotate(-10 90 86)">
          <rect x="26" y="70" width="128" height="40" rx="20" fill="#7cb342" /><rect x="30" y="78" width="122" height="22" rx="11" fill="#e53935" opacity=".85" />
          <rect x="22" y="56" width="136" height="38" rx="19" fill={`url(#g${uid})`} />
          {[0, 1, 2, 3].map((i) => <path key={i} d={`M${48 + i * 28} 64q8 6 16 0`} stroke="#fff3d6" strokeWidth="3" fill="none" strokeLinecap="round" />)}
        </g>
        <rect x="150" y="62" width="30" height="52" rx="6" fill="#fffdf6" stroke="#d7cfbf" strokeWidth="2" /><rect x="150" y="76" width="30" height="38" rx="5" fill="#efe4c8" />
        <path d="M158 62l4-16h4" stroke="#43a047" strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>}
    </svg>
  );
}

export default memo(FoodArt);
