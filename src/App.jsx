import { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import ScanHome from './screens/ScanHome';
import TeamScreen from './screens/TeamScreen';
import Modal from './components/Modal';
import { Icon, I } from './components/Icon';
import APPLOGO from './assets/app-logo.png';

/**
 * BẢN QUẢN LÝ: đăng ký suất ăn tăng ca cho nhân viên của mình.
 *  home → quét thẻ quản lý (chỉ mã 2111 · Band 4)
 *  team → vào thẳng danh sách nhân viên: chọn ngày, chọn Món chính / Bánh mì cho từng người hoặc cả nhóm
 */
export default function App() {
  const [screen, setScreen] = useState('home');
  const [user, setUser] = useState(null);
  const [modal, setModal] = useState(null);
  const [tst, setTst] = useState(null);
  const [slot, setSlot] = useState(null);

  const toast = useCallback((msg, tone) => setTst({ msg, tone, id: Date.now() }), []);
  useEffect(() => {
    if (!tst) return;
    const t = setTimeout(() => setTst(null), 2600);
    return () => clearTimeout(t);
  }, [tst]);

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
      {screen === 'team' && user && <TeamScreen user={user} slot={slot} onExit={exit} ask={setModal} toast={toast} />}
      {screen === 'home' && <p className="note" style={{ marginTop: 14 }}>Bản demo quản lý · dữ liệu mẫu hard-code (lưu tạm trên trình duyệt)</p>}
    </div></main>

    {modal && <Modal modal={modal} onClose={closeModal} />}
    {tst && <div key={tst.id} className={'toast ' + (tst.tone || '')} role="status">{tst.msg}</div>}
  </>;
}
