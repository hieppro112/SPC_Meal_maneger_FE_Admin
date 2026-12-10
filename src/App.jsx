import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from './api';
import ScanHome from './screens/ScanHome';
import EmpScreen from './screens/EmpScreen';
import KitchenScreen from './screens/KitchenScreen';
import AdminScreen from './screens/AdminScreen';
import TeamScreen from './screens/TeamScreen';
import ChooseScreen from './screens/ChooseScreen';
import ReportScreen from './screens/ReportScreen';
import Modal from './components/Modal';
import { Icon, I } from './components/Icon';
import APPLOGO from './assets/app-logo.png';
import { keep2 } from './utils/text';
import { routeFor, isManager } from './utils/route';

/**
 * BẢN DEMO 1 TRANG CHUNG (dữ liệu hard-code, không gọi BE): quét thẻ → vào màn theo Group + Band (utils/route.js)
 *  - Bếp (Cook) → màn bếp
 *  - IT (EM, PE IT) Band 1–5 → màn chọn: đăng ký cho nhân viên / trang quản lý
 *  - IT Band 6+ → trang quản lý Meal Manager (thanh chuyển Nhân viên / Bếp / IT · Thực đơn)
 *  - Còn lại Band 1–5 → đăng ký cho nhân viên của mình
 *  - Còn lại Band 6+ → màn nhân viên
 *  - Admin (mã 7241, quyền admin) → như quản lý + nút Báo cáo ở màn đăng ký
 *    report: đăng ký / đã nhận / còn lại theo ca, số suất 13 ngày tới, biểu đồ (CHỈ ADMIN)
 */
const IT_TABS = [['emp', 'Nhân viên', I.user], ['kitchen', 'Bếp', I.pot], ['admin', 'IT · Thực đơn', I.menu]];
const TEAM_TAB = ['team', 'Nhóm của tôi', I.team];
/** Màn tự có nút Thoát / Quay lại trong phần đầu của nó */
const OWN_EXIT = ['home', 'emp', 'team', 'report'];

const TOAST_ICON = { ok: I.check, bad: I.alert, undo: I.undo, clr: I.x };
/* 1 toast: tự mất sau 3 giây (lỗi 4,5 giây), chạm để tắt ngay */
function Toast({ t, onDone }) {
  useEffect(() => {
    const h = setTimeout(() => onDone(t.id), t.tone === 'bad' ? 4500 : 3000);
    return () => clearTimeout(h);
  }, [t.id, t.tone, onDone]);
  return <button className={'toast2 ' + (t.tone || '')} onClick={() => onDone(t.id)}>
    <span className="ti"><Icon d={TOAST_ICON[t.tone] || I.check} size={14} w={3} /></span>
    <span className="tm">{keep2(t.msg)}</span>
  </button>;
}

export default function App() {
  const [screen, setScreen] = useState('home');   // home | choose | emp | team | kitchen | admin
  const [user, setUser] = useState(null);
  const [modal, setModal] = useState(null);
  const [tsts, setTsts] = useState([]);           // toast góc trên phải: tối đa 3, tự mất
  const [slot, setSlot] = useState(null);         // chỗ trên thanh đầu trang để màn nhân viên / nhóm gắn thông tin vào

  const seq = useRef(0);
  const toast = useCallback((msg, tone) => setTsts((l) => [...l, { msg, tone, id: ++seq.current }].slice(-3)), []);
  const dropToast = useCallback((id) => setTsts((l) => l.filter((x) => x.id !== id)), []);

  const closeModal = useCallback(() => setModal(null), []);
  const login = useCallback((emp) => { setUser(emp); setScreen(routeFor(emp)); }, []);
  const exit = useCallback(() => { setScreen('home'); setUser(null); setModal(null); }, []);
  const switchUser = useCallback((code) => {
    api.login(code).then(login).catch((e) => toast(e.message, 'bad'));
  }, [login, toast]);
  const reset = () => setModal({ tone: 'danger', icon: I.reset, title: 'Đặt lại dữ liệu demo?',
    body: 'Đăng ký, nhóm nhân viên, thực đơn và suất đã phát về như ban đầu.', ok: 'Đặt lại', no: 'Thôi',
    onOk: () => api.resetDemo().then(() => toast('Đã đặt lại dữ liệu demo')) });

  const isIT = user?.role === 'it';
  const tabs = isIT && screen !== 'choose' ? (isManager(user) ? [...IT_TABS, TEAM_TAB] : IT_TABS) : null;
  const withSlot = screen === 'emp' || screen === 'team' || screen === 'report';
  return <>
    <header className={'topbar' + (withSlot ? ' emp' : '')}><div className="wrap">
      <div className="brand"><img src={APPLOGO} alt="" /><div>Suất ăn tăng ca<small>Phát theo đợt 16:50 – 19:10</small></div></div>
      {withSlot && <div className="tb-slot" ref={setSlot} />}
      {tabs && <nav className="tabs" aria-label="Chuyển màn hình (chỉ tài khoản IT)">
        {tabs.map(([v, l, ic]) => <button key={v} aria-pressed={screen === v} onClick={() => setScreen(v)}><Icon d={ic} size={18} />{l}</button>)}
      </nav>}
      {screen === 'home' && <button className="btn sm" onClick={reset}><Icon d={I.reset} size={16} />Đặt lại demo</button>}
      {!OWN_EXIT.includes(screen) && <button className="btn sm" onClick={exit}><Icon d={I.out} size={16} />Thoát</button>}
    </div></header>

    <main className="wrap"><div key={screen + (user?.code || '')} className="enter">
      {screen === 'home' && <ScanHome onLogin={login} />}
      {screen === 'choose' && user && <ChooseScreen user={user} onPick={setScreen} />}
      {screen === 'emp' && user && <EmpScreen user={user} slot={slot} onExit={exit} onSwitch={switchUser} ask={setModal} toast={toast} />}
      {/* nút Báo cáo chỉ có khi là admin; quản lý thường không thấy */}
      {screen === 'team' && user && <TeamScreen user={user} slot={slot} onExit={exit} ask={setModal} toast={toast}
        onReport={user.role === 'admin' ? () => setScreen('report') : null} />}
      {screen === 'report' && user?.role === 'admin' && <ReportScreen user={user} slot={slot} toast={toast} onBack={() => setScreen('team')} />}
      {screen === 'kitchen' && <KitchenScreen toast={toast} />}
      {screen === 'admin' && <AdminScreen toast={toast} ask={setModal} />}
      {screen === 'home' && <p className="note" style={{ marginTop: 14 }}>Bản demo · toàn bộ là dữ liệu mẫu hard-code (lưu tạm trên trình duyệt)</p>}
    </div></main>

    {modal && <Modal modal={modal} onClose={closeModal} />}
    <div className="toasts" role="status" aria-live="polite">
      {tsts.map((t) => <Toast key={t.id} t={t} onDone={dropToast} />)}
    </div>
  </>;
}
