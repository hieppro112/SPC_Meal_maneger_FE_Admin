import { useEffect, useRef, useState } from 'react';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import LOGO from '../assets/misumi-logo.png';
import MenuGallery from '../components/MenuGallery';
import { routeFor, SCREEN_NAME } from '../utils/route';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const IDLE = 60000;   // đã gõ mà để yên quá 60 giây → xóa trắng 2 ô (máy dùng chung)

/**
 * Màn đăng nhập (chung cho mọi người): bên trái lưới ảnh thực đơn (MenuGallery), bên phải thẻ đăng nhập: nhập TÀI KHOẢN (= MSNV) + MẬT KHẨU (bảng HSE_Patrol_Account)
 * → đúng: hiện tên + vị trí lên thẻ rồi vào màn tương ứng · sai: báo lỗi (BE báo số lần còn thử / bị khóa), giữ tài khoản, xóa mật khẩu.
 * Máy quét thẻ vẫn dùng được: quét khi con trỏ ở ô tài khoản → điền MSNV + Enter → nhảy sang ô mật khẩu.
 * phase: idle | checking | found | leaving | error
 */
export default function ScanHome({ onLogin }) {
  const [st, setSt] = useState({ phase: 'idle', emp: null, msg: '' });
  const [acc, setAcc] = useState('');
  const [pw, setPw] = useState('');
  const accInp = useRef(null);
  const pwInp = useRef(null);
  const stRef = useRef(st);
  const set = (v) => { stRef.current = v; setSt(v); };
  const alive = useRef(true);
  const timers = useRef([]);
  const idleTimer = useRef(null);
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
  useEffect(() => {
    alive.current = true;
    accInp.current?.focus();
    return () => { alive.current = false; timers.current.forEach(clearTimeout); timers.current = []; clearTimeout(idleTimer.current); };
  }, []);

  /* để yên lâu → xóa trắng (không để lại tài khoản / mật khẩu trên máy dùng chung) */
  const armIdle = () => {
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      if (stRef.current.phase !== 'idle' && stRef.current.phase !== 'error') return;
      setAcc(''); setPw(''); set({ phase: 'idle', emp: null, msg: '' });
    }, IDLE);
  };
  const edit = (fn) => (e) => { fn(e.target.value); armIdle(); if (stRef.current.msg) set({ phase: 'idle', emp: null, msg: '' }); };

  const submit = async (e) => {
    e?.preventDefault();
    const s = stRef.current, a = acc.trim();
    if (s.phase === 'checking' || s.phase === 'found' || s.phase === 'leaving') return;
    if (!a) { accInp.current?.focus(); return; }
    if (!pw) { pwInp.current?.focus(); return; }   // quét thẻ / Enter ở ô tài khoản → sang ô mật khẩu
    clearTimeout(idleTimer.current);
    set({ phase: 'checking', emp: null, msg: '' });
    let emp = null, msg = '';
    try { [emp] = await Promise.all([api.signIn(a, pw), wait(300)]); } catch (err) { msg = err.message; }
    if (!alive.current) return;
    setPw('');
    if (!emp) {   // sai tài khoản / mật khẩu / bị khóa → báo lỗi, giữ tài khoản, gõ lại mật khẩu
      set({ phase: 'error', emp: null, msg: msg || 'Sai tài khoản hoặc mật khẩu' });
      later(() => { if (stRef.current.phase === 'error') set({ ...stRef.current, phase: 'idle' }); }, 600);
      pwInp.current?.focus();
      armIdle();
      return;
    }
    set({ phase: 'found', emp, msg: '' });
    later(() => set({ phase: 'leaving', emp, msg: '' }), 900);
    later(() => onLogin(emp), 1150);
  };

  const { phase, emp, msg } = st;
  const known = (phase === 'found' || phase === 'leaving') && emp;
  const busy = phase === 'checking' || phase === 'found' || phase === 'leaving';
  const ln = (ph, v, cls = '') => <span className={'ln ' + cls + (known ? ' on' : '')} data-ph={ph}>{known ? v : ''}</span>;

  return (
    <section className="home lgo">
      <MenuGallery />
      <div className="scanbox">
        <form className={'idcard lg ' + phase} onSubmit={submit} autoComplete="off">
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
            <div className="lgf">
              <p className="lgf-hint">Đăng nhập bằng tài khoản <b>S-Patrol</b></p>
              <label className="msnv"><Icon d={I.user} size={18} />
                <input id="tk" ref={accInp} type="text" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={30} disabled={busy}
                  placeholder="Tài khoản (MSNV)" aria-label="Tài khoản (mã số nhân viên)" value={acc} onChange={edit(setAcc)} /></label>
              <label className={'msnv' + (msg ? ' bad' : '')}><Icon d={I.lock} size={18} />
                <input id="mk" ref={pwInp} type="password" autoComplete="off" maxLength={100} disabled={busy}
                  placeholder="Mật khẩu" aria-label="Mật khẩu" value={pw} onChange={edit(setPw)} />
                <button type="submit" className="msnv-go" disabled={busy || !acc.trim() || !pw} aria-label="Đăng nhập">Vào<Icon d={I.right} size={16} w={3} /></button>
              </label>
            </div>
          </div>
          <img className="wmark" src={LOGO} alt="" />
          <div className="sheen" />
          {phase === 'checking' && <div className="spin"><i /></div>}
          {known && <div className="okbadge"><Icon d={I.check} size={22} w={3} /></div>}
        </form>
        <div className={'hstatus ' + (msg ? 'error' : phase)} role="status">
          {phase === 'checking' && 'Đang kiểm tra tài khoản…'}
          {msg && !busy && msg}
          {known && <>Xin chào {emp.name}! Đang vào màn hình {SCREEN_NAME[routeFor(emp)]}…<div className="prog"><i /></div></>}
        </div>
      </div>
    </section>
  );
}
