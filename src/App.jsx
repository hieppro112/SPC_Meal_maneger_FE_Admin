import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from './api';
import ScanHome from './screens/ScanHome';
import TeamScreen from './screens/TeamScreen';
import ReportScreen from './screens/ReportScreen';
import Modal from './components/Modal';
import { Icon, I } from './components/Icon';
import APPLOGO from './assets/app-logo.png';
import { keep2 } from './utils/text';

/**
 * BẢN QUẢN LÝ: đăng ký suất ăn tăng ca cho nhân viên của mình.
 *  home → quét thẻ quản lý (mã 2111 · Band 4) hoặc admin (mã 7241 · Band 4 + quyền admin)
 *  team → vào thẳng danh sách nhân viên: chọn ngày, chọn Món chính / Bánh mì cho từng người hoặc cả nhóm
 *  report → báo cáo (CHỈ ADMIN, mở từ nút Báo cáo ở màn team): đăng ký / đã nhận / còn lại theo ca, số suất 13 ngày tới, biểu đồ
 */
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
  const [screen, setScreen] = useState('home');
  const [user, setUser] = useState(null);
  const [modal, setModal] = useState(null);
  const [tsts, setTsts] = useState([]);              // toast góc trên phải: tối đa 3, tự mất
  const [slot, setSlot] = useState(null);

  const seq = useRef(0);
  const toast = useCallback((msg, tone) => setTsts((l) => [...l, { msg, tone, id: ++seq.current }].slice(-3)), []);
  const dropToast = useCallback((id) => setTsts((l) => l.filter((x) => x.id !== id)), []);

  const closeModal = useCallback(() => setModal(null), []);
  const login = useCallback((emp) => { setUser(emp); setScreen('team'); }, []);
  const exit = useCallback(() => { setScreen('home'); setUser(null); setModal(null); }, []);
  const reset = () => setModal({ tone: 'danger', icon: I.reset, title: 'Đặt lại dữ liệu demo?',
    body: 'Danh sách nhân viên và các đăng ký demo về như ban đầu.', ok: 'Đặt lại', no: 'Thôi',
    onOk: () => api.resetDemo().then(() => toast('Đã đặt lại dữ liệu demo')) });

  const inApp = screen !== 'home';
  return <>
    <header className={'topbar' + (inApp ? ' emp' : '')}><div className="wrap">
      <div className="brand"><img src={APPLOGO} alt="" /><div>Suất ăn tăng ca · Quản lý<small>Đăng ký cho nhân viên của bạn</small></div></div>
      {inApp && <div className="tb-slot" ref={setSlot} />}
      {!inApp && <button className="btn sm" onClick={reset}><Icon d={I.reset} size={16} />Đặt lại demo</button>}
    </div></header>

    <main className="wrap"><div key={screen} className="enter">
      {screen === 'home' && <ScanHome onLogin={login} />}
      {/* nút Báo cáo chỉ có khi là admin; quản lý thường không thấy */}
      {screen === 'team' && user && <TeamScreen user={user} slot={slot} onExit={exit} ask={setModal} toast={toast}
        onReport={user.role === 'admin' ? () => setScreen('report') : null} />}
      {screen === 'report' && user?.role === 'admin' && <ReportScreen user={user} slot={slot} toast={toast} onBack={() => setScreen('team')} />}
      {screen === 'home' && <p className="note" style={{ marginTop: 14 }}>Bản demo quản lý · dữ liệu mẫu hard-code (lưu tạm trên trình duyệt)</p>}
    </div></main>

    {modal && <Modal modal={modal} onClose={closeModal} />}
    <div className="toasts" role="status" aria-live="polite">
      {tsts.map((t) => <Toast key={t.id} t={t} onDone={dropToast} />)}
    </div>
  </>;
}
