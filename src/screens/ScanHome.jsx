import { useEffect, useRef, useState } from 'react';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import useScanner from '../hooks/useScanner';
import LOGO from '../assets/misumi-logo.png';
import { routeFor, SCREEN_NAME } from '../utils/route';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Tài khoản mẫu: đủ 5 trường hợp vào màn (xem utils/route.js) + admin + 1 mã sai */
const DEMO = [
  ['23004', 'Nhân viên · Band 7'],
  ['2111', 'Quản lý · Band 4'],
  ['7241', 'Admin'],
  ['23098', 'IT · Band 7'],
  ['2205', 'IT quản lý · Band 4'],
  ['22847', 'Bếp'],
  ['99999', 'Mã sai'],
];

/**
 * Màn quét thẻ (chung cho mọi người): đọc MSNV → tìm (loading) → hiện tên + vị trí lên thẻ → hiệu ứng vào màn tương ứng.
 * Tổng thời gian từ lúc quét đến lúc vào màn chính ≈ 1,5 giây.
 * phase: idle | typing | loading | found | leaving | error
 */
export default function ScanHome({ onLogin }) {
  const [st, setSt] = useState({ phase: 'idle', code: '', emp: null, msg: '' });
  const stRef = useRef(st);
  const set = (v) => { stRef.current = v; setSt(v); };
  const alive = useRef(true);
  const timers = useRef([]);
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; timers.current.forEach(clearTimeout); timers.current = []; };
  }, []);

  const start = async (code) => {
    const ph = stRef.current.phase;
    if (ph !== 'idle' && ph !== 'error' && ph !== 'typing') return;
    set({ phase: 'loading', code, emp: null });
    let emp = null, msg = '';
    try { [emp] = await Promise.all([api.login(code), wait(350)]); } catch (e) { await wait(200); msg = e.message; }
    if (!alive.current) return;
    if (!emp) {
      set({ phase: 'error', code, emp: null, msg });
      later(() => { if (stRef.current.phase === 'error') set({ phase: 'idle', code: '', emp: null }); }, 3000);
      return;
    }
    set({ phase: 'found', code, emp });
    later(() => set({ phase: 'leaving', code, emp }), 900);
    later(() => onLogin(emp), 1150);
  };
  const type = (code) => {
    const ph = stRef.current.phase;
    if (ph === 'idle' || ph === 'typing' || ph === 'error') set(code ? { phase: 'typing', code, emp: null } : { phase: 'idle', code: '', emp: null });
  };
  const demo = (code) => {   // giả lập đầu quét gõ từng ký tự
    [...code].forEach((_, i) => later(() => set({ phase: 'typing', code: code.slice(0, i + 1), emp: null }), i * 70));
    later(() => start(code), code.length * 70 + 200);
  };
  useScanner(start, type);   // máy quét khi ô MSNV không được focus; khi focus thì phím đi thẳng vào ô
  const inp = useRef(null);
  const submit = (e) => {    // nhập tay: gõ MSNV rồi Enter / bấm "Vào"
    e.preventDefault();
    const c = stRef.current.code.trim();
    if (c.length < 4) { inp.current?.focus(); return; }
    start(c);
  };
  /* không tự focus khi mở trang (tablet sẽ bật bàn phím ảo); máy quét vẫn nhận qua phím nền.
     Chỉ khi người dùng đang gõ tay mà nhập sai thì đưa con trỏ lại ô và bôi đen mã sai để gõ lại luôn */
  const manual = useRef(false);
  useEffect(() => {
    if (st.phase === 'error' && manual.current) { inp.current?.focus(); inp.current?.select(); }
    if (st.phase === 'found') manual.current = false;
  }, [st.phase]);

  const { phase, code, emp } = st;
  const known = (phase === 'found' || phase === 'leaving') && emp;
  const busy = phase === 'loading' || phase === 'found' || phase === 'leaving';
  const ln = (ph, v, cls = '') => <span className={'ln ' + cls + (known ? ' on' : '')} data-ph={ph}>{known ? v : ''}</span>;

  return (
    <section className="home">
      <div>
        <div className="ready"><b />Máy quét sẵn sàng · có thể nhập tay</div>
        <h1>Quét thẻ nhân viên để bắt đầu</h1>
        <p>Đăng ký suất ăn tăng ca cho 2 tuần tới. Quản lý (Band 1–5) đăng ký được cho cả nhóm · Admin xem được thống kê toàn công ty.</p>
        <div className="note" style={{ marginBottom: 10 }}>Giả lập quét (chỉ để xem thử):</div>
        <div className="demo">
          {DEMO.map(([c, l]) => <button key={c} className="btn" disabled={busy} onClick={() => demo(c)}><Icon d={I.scan} />{c} · {l}</button>)}
        </div>
      </div>
      <div className="scanbox">
        <form className={'idcard ' + phase} onSubmit={submit}>
          <div className="idhead">
            <img className="logo" src={LOGO} alt="MISUMI" />
            <div className="co"><b>SAIGON PRECISION CO., LTD</b><small>a MISUMI Group</small></div>
          </div>
          <div className="photo"><span className="head" /><span className="body" /></div>
          <div className="info">
            {ln('Họ và tên', emp?.name, 'nm')}
            {ln('Chức danh - Band - Code', emp && `${emp.title} - ${emp.band} - Code: ${emp.code}`)}
            {ln('Bộ phận', emp?.dept)}
            {ln('Ngày', emp?.date)}
            <div className="barcode">{Array.from({ length: 34 }, (_, i) => <i key={i} />)}</div>
            <label className="msnv"><Icon d={I.scan} size={22} />
              {/* bản quản lý: cho phép gõ tay MSNV (chỉ số), Enter hoặc nút "Vào" để đăng nhập */}
              <input id="msnv" ref={inp} inputMode="numeric" autoComplete="off" maxLength={10} disabled={busy}
                placeholder="Quét hoặc nhập MSNV" aria-label="Mã số nhân viên (quét thẻ hoặc gõ tay)"
                value={code} onFocus={() => { manual.current = true; }}
                onChange={(e) => { manual.current = true; type(e.target.value.replace(/\D/g, '')); }} />
              <button type="submit" className="msnv-go" disabled={busy || code.length < 4} aria-label="Đăng nhập">Vào<Icon d={I.right} size={16} w={3} /></button>
            </label>
          </div>
          <img className="wmark" src={LOGO} alt="" />
          <div className="sheen" />
          {(phase === 'idle' || phase === 'typing') && <div className="scanline" />}
          {phase === 'loading' && <div className="spin"><i /></div>}
          {known && <div className="okbadge"><Icon d={I.check} size={22} w={3} /></div>}
        </form>
        <div className={'hstatus ' + phase} role="status">
          {phase === 'idle' && 'Quét mã vạch trên thẻ, hoặc gõ MSNV rồi bấm Vào'}
          {phase === 'typing' && 'Đang đọc mã…'}
          {phase === 'loading' && 'Đang tìm thông tin nhân viên…'}
          {known && <>Xin chào {emp.name}! Đang vào màn hình {SCREEN_NAME[routeFor(emp)]}…<div className="prog"><i /></div></>}
          {phase === 'error' && (st.msg || `Không tìm thấy MSNV ${code}`)}
        </div>
      </div>
    </section>
  );
}
