import { useEffect, useMemo, useState } from 'react';
import { Icon, I } from './Icon';

const COLORS = ['#1d3a8f', '#4b6fd6', '#f5b700', '#e8620c', '#14935a', '#d92d20', '#8e44ad', '#ff7aa2'];
const AUTO_HOME = 15;   // giây: tablet dùng chung → tự về trang chủ (đăng xuất) nếu không ai bấm

/** Pháo giấy bằng CSS (chỉ transform + opacity → nhẹ trên tablet) */
function Confetti({ n = 90 }) {
  const bits = useMemo(() => Array.from({ length: n }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 0.6 + (i % 3) * 0.15,
    dur: 2.2 + Math.random() * 1.6,
    drift: (Math.random() - 0.5) * 220,
    spin: (Math.random() - 0.5) * 1440,
    w: 6 + Math.random() * 7,
    h: 8 + Math.random() * 10,
    round: Math.random() < 0.25,
    color: COLORS[i % COLORS.length],
  })), [n]);
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} style={{ left: `${b.left}%`, width: b.w, height: b.round ? b.w : b.h, background: b.color, borderRadius: b.round ? '50%' : 2,
          animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, '--dx': `${b.drift}px`, '--rot': `${b.spin}deg` }} />
      ))}
    </div>
  );
}

/**
 * Bấm Xong → báo đăng ký thành công + pháo giấy.
 * sum: { people, main, banh, miss }  ·  onHome: về màn quét thẻ (đăng xuất)  ·  onStay: đóng, ở lại chỉnh tiếp
 */
export default function Celebrate({ sum, onHome, onStay }) {
  const [left, setLeft] = useState(AUTO_HOME);
  useEffect(() => {
    const t = setInterval(() => setLeft((s) => s - 1), 1000);
    const h = (e) => { if (e.key === 'Escape') onStay(); };
    window.addEventListener('keydown', h);
    return () => { clearInterval(t); window.removeEventListener('keydown', h); };
  }, [onStay]);
  useEffect(() => { if (left <= 0) onHome(); }, [left, onHome]);

  return (
    <div className="celebrate" role="dialog" aria-modal="true" aria-labelledby="cel-title">
      <Confetti />
      <div className="cel-card">
        <div className="cel-ok"><Icon d={I.check} size={44} w={3.2} /></div>
        <h2 id="cel-title">Đăng ký thành công!</h2>
        <p>Đã lưu suất ăn tăng ca cho <b>{sum.people} người</b> · 13 ngày tới</p>
        <div className="cel-cnt">
          <span className="dm"><b>{sum.main}</b>Món chính</span>
          <span className="db"><b>{sum.banh}</b>Bánh ngọt</span>
        </div>
        {sum.miss > 0 && <p className="cel-warn"><Icon d={I.alert} size={15} w={2.6} />Còn {sum.miss} suất ngày làm chưa chọn món</p>}
        <div className="cel-act">
          <button className="btn cel-home" onClick={onHome} autoFocus><Icon d={I.home} size={20} w={2.6} />Về trang chủ</button>
          <button className="btn cel-stay" onClick={onStay}><Icon d={I.left} size={18} w={2.8} />Ở lại chỉnh tiếp</button>
        </div>
        <small className="cel-auto">Tự về trang chủ sau {Math.max(left, 0)} giây</small>
      </div>
    </div>
  );
}
