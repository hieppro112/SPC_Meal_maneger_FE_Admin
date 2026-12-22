import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from './api';
import ScanHome from './screens/ScanHome';
import EmpScreen from './screens/EmpScreen';
import KitchenScreen from './screens/KitchenScreen';
import AdminScreen from './screens/AdminScreen';
import TeamScreen from './screens/TeamScreen';
import ReportScreen from './screens/ReportScreen';
import TeamStatsScreen from './screens/TeamStatsScreen';
import Modal from './components/Modal';
import TopProgress from './components/TopProgress';
import { Icon, I } from './components/Icon';
import APPLOGO from './assets/app-logo.png';
import { keep2 } from './utils/text';
import { routeFor, canSwitch, isMealManager, IT_SCREENS, pathFor, screenOf, canOpen } from './utils/route';

/**
 * BẢN DEMO 1 TRANG CHUNG (dữ liệu hard-code, không gọi BE): quét thẻ → vào màn theo Group + Band (utils/route.js)
 *  - Bếp (Cook) → màn bếp
 *  - IT (EM, PE IT) / Admin (7241) Band 1–5 → vào thẳng màn đăng ký cho nhóm (Thống kê xem được toàn công ty); nút "Meal Manager"
 *    cạnh Thống kê để trượt sang trang Meal Manager (Nhân viên / Bếp / Thực đơn), bên đó có nút "Đăng ký cho nhóm" để trượt về
 *  - IT / Admin Band 6+ → trang Meal Manager
 *  - Còn lại Band 1–5 → đăng ký cho nhân viên của mình
 *  - Còn lại Band 6+ → màn nhân viên
 */

/** 3 màn của trang Meal Manager (thanh tab cố định, không đổi vị trí khi chuyển màn) */
const IT_TABS = [['kitchen', 'Bếp', I.pot], ['admin', 'Thực đơn', I.menu]];

/**
 * Giữ đăng nhập khi tải lại trang (F5): lưu người đang đăng nhập trong sessionStorage của tab này.
 * Đóng tab hoặc bấm Thoát là mất → máy dùng chung (tablet bếp) nhớ bấm Thoát khi xong.
 */
const USER_KEY = 'otmeal-user';
const loadUser = () => { try { return JSON.parse(sessionStorage.getItem(USER_KEY)) || null; } catch { return null; } };
const saveUser = (u) => (u ? sessionStorage.setItem(USER_KEY, JSON.stringify(u)) : sessionStorage.removeItem(USER_KEY));
/** Màn hợp lệ cho người này từ đường dẫn hiện tại; link sai quyền / không nhận ra → màn mặc định của họ */
const resolveScreen = (u, hash) => {
  const s = screenOf(hash);
  if (s && canOpen(u, s)) return s;
  return u ? routeFor(u) : 'home';
};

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
  const [user, setUser] = useState(loadUser);
  const [screen, setScreen] = useState(() => resolveScreen(loadUser(), location.hash));   // home | team | report | emp | kitchen | admin
  const [modal, setModal] = useState(null);
  const [tsts, setTsts] = useState([]);           // toast góc trên phải: tối đa 3, tự mất
  const [slot, setSlot] = useState(null);         // chỗ trên thanh đầu trang để màn nhân viên / nhóm / báo cáo gắn thông tin vào
  const [itTab, setItTab] = useState(() => (IT_SCREENS.includes(screen) ? screen : 'admin'));   // màn Meal Manager mở gần nhất → quay lại đúng màn đó
  const [slide, setSlide] = useState(null);       // hiệu ứng chuyển khu: 'l' (trượt từ phải vào) | 'r' (từ trái vào) | null

  /* ---- đồng bộ màn hình ⇄ đường dẫn #/… ---- */
  const replaceNext = useRef(true);   // lần ghi đầu (mở trang) và lúc đăng nhập / thoát: thay link, không tạo bước Back
  useEffect(() => { saveUser(user); }, [user]);
  useEffect(() => {
    const want = '#' + pathFor(screen, user);
    if (location.hash !== want) {
      if (replaceNext.current) history.replaceState(null, '', want);
      else history.pushState(null, '', want);
    }
    replaceNext.current = false;
  }, [screen, user]);
  useEffect(() => {   // Back / Forward hoặc tự sửa link
    const onNav = () => {
      const s = resolveScreen(user, location.hash);
      setSlide(null);
      if (IT_SCREENS.includes(s) && isMealManager(user)) setItTab(s);
      setScreen(s);
      if ('#' + pathFor(s, user) !== location.hash) history.replaceState(null, '', '#' + pathFor(s, user));   // link sai quyền → sửa lại link
    };
    window.addEventListener('popstate', onNav);
    window.addEventListener('hashchange', onNav);
    return () => { window.removeEventListener('popstate', onNav); window.removeEventListener('hashchange', onNav); };
  }, [user]);

  const seq = useRef(0);
  const toast = useCallback((msg, tone) => setTsts((l) => [...l, { msg, tone, id: ++seq.current }].slice(-3)), []);
  const dropToast = useCallback((id) => setTsts((l) => l.filter((x) => x.id !== id)), []);

  const closeModal = useCallback(() => setModal(null), []);
  const login = useCallback((emp) => { replaceNext.current = true; setUser(emp); setSlide(null); setItTab('admin'); setScreen(routeFor(emp)); }, []);
  const exit = useCallback(() => { replaceNext.current = true; sessionStorage.removeItem('kitchen-view'); setScreen('home'); setUser(null); setModal(null); setSlide(null); }, []);
  /* trang Meal Manager: bấm Thoát luôn hỏi lại, cùng câu chữ với màn đăng ký nhóm; màn Thực đơn còn ô chưa bấm Xong thì nói rõ số ô */
  const menuPend = useRef(0);
  const setMenuPend = useCallback((n) => { menuPend.current = n; }, []);
  /* rời màn Thực đơn khi còn ô chưa bấm Xong → hỏi lại (các ô đó CHƯA lưu, rời màn sẽ mất) */
  const leaveMenu = (go, what) => {
    const n = screen === 'admin' ? menuPend.current : 0;
    if (!n) return go();
    setModal({ tone: 'warn', icon: I.alert, title: `Còn ${n} ô thực đơn chưa lưu`,
      body: `Bạn chưa bấm Xong nên ${n} ô vừa đổi CHƯA được lưu. ${what} thì các thay đổi này sẽ mất.`,
      ok: `Bỏ thay đổi, ${what.toLowerCase()}`, no: 'Ở lại', onOk: go });
  };
  const exitIT = () => {
    if (screen === 'admin' && menuPend.current) return leaveMenu(exit, 'Đăng xuất');
    setModal({ tone: 'warn', icon: I.out, title: 'Đăng xuất?', body: 'Bạn sẽ trở về màn hình đăng nhập.', ok: 'Đăng xuất', no: 'Ở lại', onOk: exit });
  };
  const switchUser = useCallback((code) => {
    api.login(code).then(login).catch((e) => toast(e.message, 'bad'));
  }, [login, toast]);
  const reset = () => setModal({ tone: 'danger', icon: I.reset, title: 'Đặt lại dữ liệu demo?',
    body: 'Đăng ký, nhóm nhân viên, thực đơn và suất đã phát về như ban đầu.', ok: 'Đặt lại', no: 'Thôi',
    onOk: () => api.resetDemo().then(() => toast('Đã đặt lại dữ liệu demo')) });

  /* chuyển khu: Đăng ký cho nhóm ⇄ Meal Manager (trượt ngang) · chuyển tab trong Meal Manager: hiệu ứng thường */
  const toIT = () => { setSlide('l'); setScreen(itTab); };
  const toTeam = () => { setSlide('r'); setScreen('team'); };
  const openScope = (v) => { setSlide(null); setScreen(v); };   // thống kê: 'report' (toàn công ty) | 'teamStats' (nhóm của tôi)
  const openTab = (v) => { setSlide(null); setItTab(v); setScreen(v); };

  const both = canSwitch(user);                                   // IT / admin Band 1–5: có cả 2 khu
  const inIT = isMealManager(user) && IT_SCREENS.includes(screen); // đang ở trang Meal Manager
  const canReport = both;
  const withSlot = screen === 'emp' || screen === 'team' || screen === 'report' || screen === 'teamStats';
  const anim = slide ? ' ws-in ' + slide : '';

  return <>
    <TopProgress />
    {inIT ? (
      /* Trang Meal Manager: hàng 1 cố định (logo | 3 tab ở giữa | nút chuyển + Thoát), hàng 2 chỉ có ở màn Nhân viên */
      <header className="topbar it">
        <div key={'h' + slide} className={'wrap itrow' + anim}>
          <div className="brand"><img src={APPLOGO} alt="" /><div>Meal Manager<small>Suất ăn tăng ca</small></div></div>
          <nav className="tabs fixed" aria-label="Chuyển màn hình Meal Manager">
            {IT_TABS.map(([v, l, ic]) => <button key={v} aria-pressed={screen === v} onClick={() => (v === screen ? null : leaveMenu(() => openTab(v), `Sang ${l}`))}><Icon d={ic} size={18} />{l}</button>)}
          </nav>
          <div className="itrow-r">
            {both && <button className="btn ws-go back" onClick={() => leaveMenu(toTeam, 'Sang Đăng ký cho nhóm')}><Icon d={I.left} size={16} w={3} /><Icon d={I.team} size={18} w={2.6} />Đăng ký cho nhóm</button>}
            <button className="btn sm" onClick={exitIT}><Icon d={I.out} size={16} />Thoát</button>
          </div>
        </div>
        {screen === 'emp' && <div className="wrap itslot"><div className="tb-slot" ref={setSlot} /></div>}
      </header>
    ) : screen === 'home' ? null : (
      /* màn đăng nhập không cần thanh đầu trang: lưới thực đơn + thẻ đăng nhập đã đủ nhận diện */
      <header className={'topbar' + (withSlot ? ' emp' : '')}><div key={'h' + slide} className={'wrap' + anim}>
        <div className="brand"><img src={APPLOGO} alt="" /><div>Suất ăn tăng ca<small>Phát theo đợt 16:50 – 19:00</small></div></div>
        {withSlot && <div className="tb-slot" ref={setSlot} />}
        {screen === 'kitchen' && <button className="btn sm" onClick={exit}><Icon d={I.out} size={16} />Thoát</button>}
      </div></header>
    )}

    <main className="wrap"><div key={screen + (user?.code || '')} className={'enter' + anim}>
      {screen === 'home' && <ScanHome onLogin={login} />}
      {screen === 'emp' && user && <EmpScreen user={user} slot={slot} onExit={exit} onSwitch={switchUser} ask={setModal} toast={toast} />}
      {/* 1 nút Thống kê: quản lý thường → nhóm của mình · admin / IT quản lý → toàn công ty, đổi qua lại bằng ScopeSwitch trên thanh đầu trang */}
      {screen === 'team' && user && <TeamScreen user={user} slot={slot} onExit={exit} ask={setModal} toast={toast}
        onSwitch={both ? toIT : null} company={canReport} onStats={() => openScope(canReport ? 'report' : 'teamStats')} />}
      {screen === 'teamStats' && user && <TeamStatsScreen user={user} slot={slot} toast={toast} onScope={canReport ? openScope : null} onBack={() => { setSlide(null); setScreen('team'); }} />}
      {screen === 'report' && canReport && <ReportScreen user={user} slot={slot} toast={toast} onScope={openScope} onBack={() => { setSlide(null); setScreen('team'); }} />}
      {screen === 'kitchen' && <KitchenScreen toast={toast} />}
      {screen === 'admin' && <AdminScreen toast={toast} ask={setModal} onPending={setMenuPend} />}
    </div></main>

    {modal && <Modal modal={modal} onClose={closeModal} />}
    <div className="toasts" role="status" aria-live="polite">
      {tsts.map((t) => <Toast key={t.id} t={t} onDone={dropToast} />)}
    </div>
  </>;
}
