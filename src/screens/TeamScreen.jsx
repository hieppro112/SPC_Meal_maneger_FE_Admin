import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import FoodArt from '../components/FoodArt';
import { Icon, I } from '../components/Icon';
import { BANH, CUTOFF } from '../data/mockData';
import { WD, ddmm, dayLabel, fromKey, hhmm } from '../utils/date';
import Celebrate from '../components/Celebrate';
import { otText } from '../components/MealTimes';
import TeamHelp from '../components/TeamHelp';
import LateReg from '../components/LateReg';
import Deadline from '../components/Deadline';
import { keep2 } from '../utils/text';
import Loading from '../components/Loading';

const OPT_NAME = { main: 'Món chính', banh: 'Bánh ngọt' };
const HABIT_MIN = 2;   // chọn kín cả dòng từ mấy ngày có OT trở lên thì ghi thành thói quen (1 ngày chưa đủ gọi là thói quen)
const NEXT = { null: 'main', main: 'banh', banh: null };
const BRUSH_NAME = { main: 'Món chính', banh: 'Bánh ngọt', clear: 'Xóa' };
/* sắp xếp: theo Ca A–Z (Ca A, Ca B, Ca HC), cùng ca thì theo tên (chữ cuối, kiểu danh sách Việt Nam), rồi họ tên đầy đủ, rồi MSNV */
const given = (n) => n.trim().split(/\s+/).pop();
const byName = (a, b) => (b.isSelf ? 1 : 0) - (a.isSelf ? 1 : 0) || a.shift.name.localeCompare(b.shift.name, 'vi', { numeric: true }) || given(a.name).localeCompare(given(b.name), 'vi') || a.name.localeCompare(b.name, 'vi') || a.code.localeCompare(b.code);
const sortTeam = (list) => [...list].sort(byName);
/* tìm kiếm không dấu, không phân biệt hoa thường: "binh", "Bình", "23004" đều khớp */
const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
const LOCK_MSG = `Đã chốt sổ (${CUTOFF} ngày hôm trước): không đổi / hủy được suất đã đăng ký`;
/** Giờ chốt sổ của ngày thứ i (suất ngày D chốt lúc CUTOFF ngày D-1): hôm nay → "14:00 hôm qua", ngày mai → "14:00 hôm nay" */
const cutOf = (i) => `${CUTOFF} ${i === 0 ? 'hôm qua' : i === 1 ? 'hôm nay' : 'ngày hôm trước'}`;
const dayWord = (i) => (i === 0 ? 'hôm nay' : i === 1 ? 'ngày mai' : '');

/**
 * Màn chính của quản lý (đăng ký nhanh):
 *  - Phạm vi: không chọn ngày (mặc định) = MỌI NGÀY LÀM; bấm 1 ngày = chỉ ngày đó; bấm lại ngày đó = bỏ chọn
 *  - Nút Chính/Bánh trên tiêu đề = cả nhóm, trên mỗi dòng = 1 người, đều theo phạm vi; tiêu đề sáng nhấp nháy khi còn suất trống
 *  - Chọn nhiều (cọ tô, tùy chọn): chọn Chính / Bánh / Xóa rồi bấm hoặc kéo qua các ô; bấm lại cọ đang chọn = về chuột thường
 *  - Tiêu đề từng ngày: ảnh + tên món chính, số suất Chính/Bánh, số suất trống; bấm để xem ảnh món phóng to
 *  - Ô ghi CHỮ (Chính / Bánh) thay cho ảnh món để bảng nhiều người nhiều ngày không rối; ảnh món chỉ ở tiêu đề ngày
 *  - Bấm ô chỉ đổi trên màn hình (viền đứt + chấm cam); bấm Xong mới lưu tất cả lên server · danh sách nhân viên giữ lại cho lần sau
 *  - Chốt sổ: suất ngày D chốt lúc CUTOFF (14:00) ngày D-1 → hôm nay luôn đã chốt, ngày mai chốt từ 14:00 hôm nay.
 *    Ngày đã chốt: suất đã có bị khóa, ô trống bấm = đăng ký bất thường (chỉ Bánh ngọt);
 *    nút "Đăng ký bất thường" trên thanh công cụ: chọn nhiều người chưa có suất của ngày đã chốt rồi đăng ký 1 lần
 *  - Mở màn: ngày có OT chưa có suất (suggest) được tô sẵn theo thói quen từng người (mealDefault, chưa có = món chính), CHƯA lưu: quản lý bấm Xong mới đăng ký
 *  - Thói quen ghi lại khi bấm Xong: người vừa được chọn kín cả dòng 1 món (từ HABIT_MIN ngày) → lần sau tô món đó.
 *  - Nút Tự động: tô lại mọi ngày có OT theo thói quen
 *  - Bấm "N suất còn trống" trên thanh trên cùng: chỉ hiện người còn ngày làm chưa chọn (13 ngày tới), ô trống nhấp nháy; bấm lại = hiện tất cả
 */
export default function TeamScreen({ user, slot, onExit, ask, toast, company, onSwitch, onStats }) {
  const [menuDays, setMenuDays] = useState(null);
  const [team, setTeam] = useState(null);
  const [, setTick] = useState(0);
  const recheck = useCallback(() => setTick((n) => n + 1), []);   // vừa qua giờ chốt sổ khi đang mở màn → vẽ lại để khóa ô ngày mai
  const [sel, setSel] = useState(null);             // ngày đang chọn (0..13) · null = mọi ngày làm
  const [last, setLast] = useState(null);
  const teamRef = useRef(team);
  teamRef.current = team;
  const orderRef = useRef(null);   // thứ tự dòng đã chốt: chỉ xếp lại khi danh sách người đổi hoặc bấm Xong (tránh dòng nhảy khi đang bấm)
  const [brush, setBrush] = useState(null);          // cọ tô: null (chuột thường) | 'main' | 'banh' | 'clear'
  const [drag, setDrag] = useState(null);            // vùng đang kéo {r0,i0,r1,i1} (chỉ số dòng × ngày)
  const [hit, setHit] = useState(null);              // ô vừa bấm (mã NV + ngày) → chỉ sáng đúng ô đó
  const dragRef = useRef(null);
  const finishRef = useRef(null);                    // gán lại mỗi lần render để luôn dùng dữ liệu mới nhất
  const [done, setDone] = useState(false);           // bấm Xong → báo đăng ký thành công
  /* ô vừa đổi mà CHƯA bấm Xong: 'mã|ngày' → { choice, auto } ban đầu. Đổi về đúng như cũ thì tự bỏ khỏi danh sách.
     Ô trong danh sách vẽ viền đứt + chấm cam; nút Xong hiện số ô; bấm Thoát khi còn ô thì hỏi lại. */
  const [pend, setPend] = useState(() => new Map());
  const pendRef = useRef(pend);
  pendRef.current = pend;
  const edits = pend.size;
  /* người được máy tô sẵn khi mở màn mà chưa bấm Xong: mã → ngày xa nhất đã tô (gửi kèm để màn của nhân viên không tự đăng ký ngày quản lý đã bỏ) */
  const [seen, setSeen] = useState(() => new Map());
  /* paint = tô sẵn ngày chưa có suất (lúc mở màn). Vừa bấm Xong thì không tô: ô còn trống là quản lý cố ý bỏ */
  const load = useCallback((t, paint = true) => {
    const np = new Map(), sn = new Map(), closedNow = api.isClosed();
    setTeam(sortTeam(t.map((m) => ({ ...m, days: m.days.map((x, i) => {
      if (!paint || !x.suggest || x.choice || api.isLockedDay(i, closedNow)) return x;
      np.set(m.code + '|' + i, { choice: null, auto: false });
      sn.set(m.code, x.date);
      return { ...x, choice: m.mealDefault === 'banh' ? 'banh' : 'main', auto: true };
    }) }))));
    setPend(np); setSeen(sn);
  }, []);
  const [saving, setSaving] = useState(false);       // đang gửi các ô đã đổi lên server (bấm Xong)
  /* còn ô chưa bấm Xong mà đóng / tải lại trang → trình duyệt hỏi lại */
  useEffect(() => {
    if (!edits) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [edits]);
  const [zoom, setZoom] = useState(null);            // ngày đang xem ảnh phóng to (0..13) · null = đóng
  const [q, setQ] = useState('');                   // ô tìm nhân viên (tên hoặc MSNV)
  const [shake, setShake] = useState(null);          // ô/tiêu đề bị khóa vừa bấm → rung
  const shakeT = useRef(null);
  const [lateOpen, setLateOpen] = useState(null);   // hộp đăng ký bất thường đang mở cho ngày thứ mấy (ngày đã chốt sổ) · null = đóng
  const [help, setHelp] = useState(false);              // đang mở hộp hướng dẫn (nút ?)
  const closeHelp = useCallback(() => setHelp(false), []);
  const [onlyMiss, setOnlyMiss] = useState(false);   // bấm "suất còn trống" → chỉ hiện người còn ngày làm chưa chọn, tô ô trống
  const [hist, setHist] = useState([]);              // lịch sử thao tác để hoàn tác: [{ inv:[{code,i,choice}], label }]
  const undoRef = useRef(null);
  /* Ctrl+Z (⌘Z) = hoàn tác, trừ khi đang gõ trong ô nhập */
  useEffect(() => {
    const h = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      if (e.target.closest?.('input,textarea,[contenteditable=true]')) return;
      e.preventDefault();
      undoRef.current?.();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  useEffect(() => {
    api.getMenuDays().then(setMenuDays);
    api.getTeam(user.code).then((t) => load(t)).catch((e) => toast(e.message, 'bad'));
  }, [user.code, toast, load]);
  /* số suất đã đăng ký nhưng không nhận trong 7 ngày qua → hiện trên nút "Thống kê nhóm" để quản lý biết sớm.
     company (admin / IT quản lý): nút mở thống kê toàn công ty nên không gắn số của riêng nhóm */
  const [noShow7, setNoShow7] = useState(0);
  const teamSize = team?.length || 0;
  const hasStats = !!onStats && !company;
  useEffect(() => {
    if (!hasStats) return;
    api.getTeamStats(user.code, 7).then((s) => setNoShow7(s.people.reduce((a, p) => a + p.noShow, 0))).catch(() => {});
  }, [user.code, teamSize, hasStats]);
  useEffect(() => {
    if (zoom === null) return undefined;
    const h = (e) => {
      if (e.key === 'Escape') setZoom(null);
      else if (e.key === 'ArrowRight') setZoom((z) => Math.min(z + 1, (menuDays?.length || 1) - 1));
      else if (e.key === 'ArrowLeft') setZoom((z) => Math.max(z - 1, 0));
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [zoom, menuDays]);

  /* kéo: gắn listener ngay lúc nhấn (kể cả chạm rất nhanh), theo dõi ô dưới ngón tay, thả ra thì tô cả vùng */
  const beginDrag = (d0) => {
    dragRef.current = d0;
    setDrag(d0);
    const move = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-cell]');
      const d = dragRef.current;
      if (!el || !d) return;
      const [r, i] = el.dataset.cell.split('-').map(Number);
      if (d.r1 !== r || d.i1 !== i) { dragRef.current = { ...d, r1: r, i1: i }; setDrag(dragRef.current); }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const d = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (d) finishRef.current?.(d);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  if (!menuDays || !team) return <Loading kind="table" text="Đang tải danh sách nhân viên…" />;

  const all = sel === null;
  const closed = api.isClosed();   // đã qua giờ chốt sổ hôm nay (14:00) → suất ngày mai đã chốt
  const lk = (i) => api.isLockedDay(i, closed);   // ngày thứ i đã chốt sổ: hôm nay luôn chốt · ngày mai từ 14:00 hôm nay
  const qf = fold(q);
  /* ngày còn đăng ký bình thường được (chưa chốt sổ) → tính vào số suất / suất trống / nút chọn cả nhóm */
  const live = (i) => !lk(i);
  const hasMiss = (m) => m.days.some((x, i) => live(i) && !x.isOff && !x.choice);
  const missOn = onlyMiss && team.some(hasMiss);   // đã đủ suất thì tự hiện lại tất cả
  /* thứ tự: bạn → người còn ô "Chưa ĐK" (nhiều trống lên trước) → người đã đủ suất → người không có lịch tăng ca nào */
  const missOf = (m) => m.days.filter((x, i) => live(i) && !x.isOff && !x.choice).length;
  const orderKey = team.map((m) => m.code).join(',');
  if (!orderRef.current || orderRef.current.key !== orderKey) {
    const rank = (m) => (m.isSelf ? 0 : !m.days.some((x, i) => live(i) && !x.isOff) ? 3 : missOf(m) ? 1 : 2);
    const list = team.map((m, k) => ({ code: m.code, r: rank(m), n: missOf(m), k }))
      .sort((a, b) => a.r - b.r || (a.r === 1 ? b.n - a.n : 0) || a.k - b.k);
    orderRef.current = { key: orderKey, pos: new Map(list.map((x, k) => [x.code, k])) };
  }
  const pos = orderRef.current.pos;
  const rows = [...team].sort((a, b) => pos.get(a.code) - pos.get(b.code)).filter((m) => (!qf || fold(m.name).includes(qf) || m.code.includes(qf)) && (!missOn || hasMiss(m)));   // danh sách đang hiện (đã lọc)
  /* bấm vào chỗ đã khóa (ngày đã chốt sổ): rung ổ khóa + thông báo */
  const locked = (key) => {
    setShake(null);
    requestAnimationFrame(() => setShake(key));
    clearTimeout(shakeT.current);
    shakeT.current = setTimeout(() => setShake(null), 500);
    toast(LOCK_MSG, 'bad');
  };
  const selD = all ? null : fromKey(menuDays[sel].date);
  const selShort = all ? 'Mọi ngày có OT' : `${WD[selD.getDay()]} ${ddmm(selD)}`;
  const selLabel = all ? 'mọi ngày có OT' : dayLabel(selD);
  const pickDay = (i) => setZoom(i);   // bấm tiêu đề ngày = xem ảnh món ngày đó phóng to
  const toggleBrush = (b) => setBrush((x) => (x === b ? null : b));
  /* các ngày bị tác động khi bấm nút Chính/Bánh của 1 người: không chọn ngày = mọi ngày làm, có chọn = chỉ ngày đó */
  const targets = (m) => (all ? m.days.map((x, i) => i).filter((i) => live(i) && !m.days[i].isOff) : lk(sel) ? [] : [sel]);
  const rowState = (m) => {
    const ts = targets(m);
    if (!ts.length) return 'none';
    const v = new Set(ts.map((i) => m.days[i].choice));
    return v.size === 1 ? [...v][0] || 'empty' : 'mixed';
  };

  /* đổi ô trên màn hình (chưa lưu, chờ bấm Xong).
     Mỗi lần đổi ghi lại giá trị cũ vào lịch sử để nút Hoàn tác / Ctrl+Z trả về được (tối đa 30 bước). */
  const commit = (changes, okMsg, isUndo = false) => {
    if (!changes.length) return;
    const prev = teamRef.current;
    const was = (c) => { const m = prev.find((x) => x.code === c.code); return { choice: m?.days[c.i]?.choice ?? null, auto: !!m?.days[c.i]?.auto }; };
    const inv = changes.map((c) => ({ code: c.code, i: c.i, ...was(c) }));
    /* thao tác 1 ô: tự ghi rõ ai · ngày nào · món gì */
    const one = changes.length === 1 && prev.find((m) => m.code === changes[0].code);
    const autoMsg = () => (one ? (() => { const d = fromKey(menuDays[changes[0].i].date); return `${one.name} · ${WD[d.getDay()]} ${ddmm(d)}: ${changes[0].choice ? OPT_NAME[changes[0].choice] : 'bỏ chọn'}`; })() : `Đã đổi ${changes.length} ô`);
    const label = okMsg || autoMsg();
    const entry = { inv, label };
    if (!isUndo) setHist((h) => [...h.slice(-29), entry]);
    const pendPrev = pendRef.current;
    const np = new Map(pendPrev);
    const map = new Map();   // giá trị mới của từng ô: { choice, auto } · auto = máy tô theo thói quen, bấm tay thì hết auto
    changes.forEach((c) => {
      const k = c.code + '|' + c.i;
      const orig = np.has(k) ? np.get(k) : was(c);
      let auto = !!c.auto;
      if (orig.choice === (c.choice ?? null)) { np.delete(k); auto = orig.auto; } else np.set(k, orig);   // về đúng như cũ → bỏ khỏi danh sách
      map.set(k, { choice: c.choice ?? null, auto });
    });
    setPend(np);
    /* ngày đã chốt sổ: đăng ký thêm → ghi giờ đăng ký bất thường (server cũng ghi như vậy) */
    const put = (x, i, { choice, auto }) => ({ ...x, choice, auto, late: lk(i) ? (choice ? x.late || hhmm() : null) : x.late });
    setTeam((t) => t.map((m) => ({ ...m, days: m.days.map((x, i) => (map.has(m.code + '|' + i) ? put(x, i, map.get(m.code + '|' + i)) : x)) })));
    /* CHƯA gửi lên server: chỉ đổi trên màn hình, bấm Xong mới lưu tất cả 1 lần */
    toast(label, isUndo ? 'undo' : changes.some((c) => c.choice) ? 'ok' : 'clr');
  };
  /* bấm Xong: gửi mọi ô đã đổi (món hiện tại của ô) lên server 1 lần; lỗi thì giữ nguyên để bấm lại */
  const finish = () => {
    if (saving) return;
    setZoom(null); setBrush(null);
    const list = [], defs = [], touched = new Set();
    let gone = 0;   // suất máy tô mà ngày đó vừa chốt sổ trong lúc mở màn → không lưu (tránh thành đăng ký bất thường)
    [...pendRef.current.keys()].forEach((k) => {
      const [code, s] = k.split('|'), i = +s, m = teamRef.current.find((x) => x.code === code);
      const x = m?.days[i], auto = !!x?.auto;
      if (!auto) touched.add(code);
      else if (lk(i)) { gone++; return; }
      list.push({ code, date: menuDays[i].date, choice: x?.choice ?? null, auto, onlyIfEmpty: auto && pendRef.current.get(k).choice === null });
    });
    /* ghi thói quen: người vừa được sửa tay mà cả dòng (mọi ngày có OT còn mở) cùng 1 món */
    const learned = teamRef.current.filter((m) => {
      if (!touched.has(m.code)) return false;
      const ot = m.days.filter((x, i) => live(i) && !x.isOff), c = ot[0]?.choice;
      if (ot.length < HABIT_MIN || !c || ot.some((x) => x.choice !== c) || c === (m.mealDefault || 'main')) return false;
      return defs.push({ code: m.code, choice: c });
    });
    if (!list.length && !defs.length && !seen.size) return;
    setSaving(true);
    api.confirmTeam(user.code, { changes: list, defaults: defs, filled: [...seen].map(([code, until]) => ({ code, until })) })
      .then((r) => {
        if (r.savedAt) setLast(r.savedAt);
        setPend(new Map()); setSeen(new Map()); setHist([]); orderRef.current = null; setDone(true);
        if (gone) toast(`${gone} suất máy tô chưa kịp lưu vì đã qua ${CUTOFF}: ngày mai chỉ còn đăng ký bất thường (Bánh ngọt)`, 'bad');
        else if (learned.length) toast(`Đã nhớ thói quen của ${learned.length === 1 ? learned[0].name : learned.length + ' người'}: lần sau máy tô sẵn món này`);
        api.getTeam(user.code).then((t) => { if (!pendRef.current.size) load(t, false); }).catch(() => {});   // lấy lại dữ liệu server ghi; đang sửa tiếp thì thôi
      })
      .catch((e) => toast(`Chưa lưu được: ${e.message}`, 'bad'))
      .finally(() => setSaving(false));
  };
  /* rời màn hình khi còn thay đổi chưa bấm Xong → hỏi lại (các thay đổi đó sẽ mất) */
  const leave = (go, what) => {
    if (!edits) return go();
    const only = sugN === edits;   // chỉ có suất máy tô sẵn, quản lý chưa sửa gì
    ask({ tone: 'warn', icon: I.alert, title: only ? `Chưa xác nhận ${sugN} suất` : `Còn ${edits} thay đổi chưa lưu`,
      body: only ? `${sugN} suất máy tô sẵn CHƯA được đăng ký vì bạn chưa bấm Xong. ${what} thì các suất này không được lưu.` : `Bạn chưa bấm Xong nên ${edits} ô vừa đổi CHƯA được lưu. ${what} thì các thay đổi này sẽ mất.`,
      ok: only ? what : `Bỏ thay đổi, ${what.toLowerCase()}`, no: 'Ở lại', onOk: go });
  };
  /* bấm Thoát → luôn hỏi lại; còn thay đổi chưa bấm Xong thì cảnh báo sẽ mất */
  const exit = () => {
    if (!edits) return ask({ tone: 'warn', icon: I.out, title: 'Đăng xuất?', body: 'Bạn sẽ trở về màn hình đăng nhập.', ok: 'Đăng xuất', no: 'Ở lại', onOk: onExit });
    leave(onExit, 'Đăng xuất');
  };
  /* hoàn tác thao tác gần nhất */
  const undo = () => {
    const entry = hist[hist.length - 1];
    if (!entry) return toast('Không còn thao tác nào để hoàn tác');
    setHist((h) => h.slice(0, -1));
    commit(entry.inv, `Đã hoàn tác: ${entry.label}`, true);
  };
  undoRef.current = undo;
  /* đổi món / hủy suất ĐÃ đăng ký → hỏi lại Có/Không; ô trống đăng ký mới thì đổi ngay (cả 2 chỉ trên màn hình, bấm Xong mới lưu) */
  const save = (changes, okMsg) => {
    /* ô vốn trống, mới tô mà chưa lưu (máy tô sẵn hoặc vừa bấm) → chưa phải suất đã đăng ký, đổi thoải mái không hỏi */
    const cur = (c) => (pendRef.current.get(c.code + '|' + c.i)?.choice === null ? null : teamRef.current.find((m) => m.code === c.code)?.days[c.i]?.choice ?? null);
    const chg = changes.filter((c) => cur(c) && cur(c) !== c.choice);
    if (!chg.length) return commit(changes, okMsg);
    const swap = chg.filter((c) => c.choice).length, drop = chg.length - swap;
    let title, body, ok;
    if (changes.length === 1) {
      const c = changes[0], m = teamRef.current.find((x) => x.code === c.code), d = dayLabel(fromKey(menuDays[c.i].date));
      title = c.choice ? 'Đổi món?' : 'Hủy suất đã đăng ký?';
      body = c.choice ? `${m.name} · ${d} đã đăng ký ${OPT_NAME[cur(c)]}. Đổi sang ${OPT_NAME[c.choice]}?` : `${m.name} · ${d} đã đăng ký ${OPT_NAME[cur(c)]}. Hủy suất này?`;
      ok = c.choice ? 'Có, đổi món' : 'Có, hủy suất';
    } else {
      title = 'Đổi suất đã đăng ký?';
      body = `Thao tác này sẽ ${[swap && `đổi món ${swap} suất`, drop && `hủy ${drop} suất`].filter(Boolean).join(' và ')} đã đăng ký${changes.length > chg.length ? ` (kèm đăng ký mới ${changes.length - chg.length} ô)` : ''}. Tiếp tục?`;
      ok = 'Có, tiếp tục';
    }
    ask({ tone: swap ? 'warn' : 'danger', icon: I.alert, title, body, ok, no: 'Không', onOk: () => commit(changes, okMsg) });
  };
  const confirmOff = (m, i, run) => ask({ tone: 'warn', icon: I.moon, title: 'Ngày này chưa có lịch tăng ca',
    body: `${m.name} (${m.shift.name}) chưa có lịch tăng ca ${dayLabel(fromKey(menuDays[i].date))}. Vẫn đăng ký suất ăn?`, ok: 'Vẫn đăng ký', onOk: run });

  /* ngày đã chốt sổ (hôm nay; ngày mai sau 14:00): suất đã có thì khóa; chưa có thì hỏi rồi đăng ký bất thường (chỉ Bánh ngọt) */
  const lateOne = (m, i) => {
    const x = m.days[i];
    if (x.choice) return locked(m.code + '|' + i);
    setHit(m.code + '|' + i);
    ask({ tone: 'warn', icon: I.clock, title: 'Đăng ký bất thường?',
      body: `Suất ${dayWord(i) || dayLabel(fromKey(x.date))} đã chốt sổ lúc ${cutOf(i)}. ${m.name}${x.isOff ? ' (chưa có lịch tăng ca)' : ''} vẫn đăng ký được nhưng chỉ có Bánh ngọt, và suất này được tính là đăng ký bất thường.`,
      ok: 'Đăng ký Bánh ngọt', no: 'Thôi', onOk: () => commit([{ code: m.code, i, choice: 'banh' }], `${m.name} · ${dayWord(i)}: Bánh ngọt (đăng ký bất thường)`) });
  };
  /* tô 1 ô bằng cọ: bấm lại ô đã cùng món = bỏ chọn */
  const paintOne = (r, i) => {
    const m = rows[r], x = m.days[i];
    if (lk(i)) return lateOne(m, i);
    setHit(m.code + '|' + i);
    const choice = brush === 'clear' || x.choice === brush ? null : brush;
    if (choice === x.choice) return;
    const run = () => save([{ code: m.code, i, choice }]);
    if (x.isOff && choice && !x.choice) confirmOff(m, i, run); else run();
  };
  /* tô cả vùng kéo: bỏ qua ngày đã chốt sổ; cọ món bỏ qua ngày nghỉ (tránh đăng ký nhầm) */
  const inRect = (d, r, i) => d && r >= Math.min(d.r0, d.r1) && r <= Math.max(d.r0, d.r1) && i >= Math.min(d.i0, d.i1) && i <= Math.max(d.i0, d.i1);
  finishRef.current = (d) => {
    if (d.r0 === d.r1 && d.i0 === d.i1) return paintOne(d.r0, d.i0);
    const choice = brush === 'clear' ? null : brush;
    const changes = [];
    let off = 0;
    rows.forEach((m, r) => m.days.forEach((x, i) => {
      if (lk(i) || !inRect(d, r, i)) return;
      if (choice && x.isOff && !x.choice) { off++; return; }
      if (x.choice !== choice) changes.push({ code: m.code, i, choice });
    }));
    const skip = off ? ` · bỏ qua ${off} ô không có OT` : '';
    if (!changes.length) return toast(`Không có ô nào cần đổi${skip}`);
    save(changes, `${choice ? 'Tô ' + OPT_NAME[choice] : 'Đã xóa'} ${changes.length} ô${skip}`);
  };
  /* nhấn ô: có cọ thì bắt đầu tô/kéo, không có cọ thì chọn/bỏ chọn ngày đó */
  const startDrag = (e, r, i) => {
    if (e.button > 0) return;
    if (!brush) return;
    e.preventDefault();
    beginDrag({ r0: r, i0: i, r1: r, i1: i });
  };
  /* bấm ô khi không cầm cọ: nhảy món lần lượt trống → Chính → Bánh → trống, chỉ sáng ô đó (không đổi ngày đang chọn) */
  const cycle = (r, i) => {
    const m = rows[r], x = m.days[i];
    if (lk(i)) return lateOne(m, i);
    setHit(m.code + '|' + i);
    const next = NEXT[x.choice];
    const run = () => save([{ code: m.code, i, choice: next }]);
    if (x.isOff && !x.choice) confirmOff(m, i, run); else run();
  };
  const cellKey = (r, i) => (brush ? paintOne(r, i) : cycle(r, i));
  /* đăng ký bất thường nhiều người 1 lần (từ hộp LateReg): các ngày đã chốt sổ (hôm nay; ngày mai sau 14:00) */
  const lateDays = menuDays.map((x, i) => i).filter(lk);
  const lateFreeOf = (i) => team.filter((m) => !m.days[i].choice);
  const lateWork = lateDays.reduce((s, i) => s + lateFreeOf(i).filter((m) => !m.days[i].isOff).length, 0);
  const lateMany = (codes, i) => {
    setLateOpen(null);
    const names = codes.map((c) => team.find((m) => m.code === c)?.name).filter(Boolean);
    commit(codes.map((code) => ({ code, i, choice: 'banh' })), `Đăng ký bất thường ${dayWord(i)}: Bánh ngọt cho ${codes.length === 1 ? names[0] : codes.length + ' người'}`);
  };
  /* nút Chính/Bánh trên 1 dòng: theo phạm vi; bấm lại khi đã chọn = bỏ */
  const pickRow = (m, opt) => {
    if (!all && lk(sel)) return locked('h' + sel);
    const ts0 = targets(m), offAll = all && !ts0.length;
    const ts = offAll ? m.days.map((x, i) => i).filter(live) : ts0;   // cả 13 ngày chưa có lịch tăng ca → vẫn cho đăng ký cả 13 ngày (hỏi trước)
    if (!ts.length) return;
    const choice = (offAll ? ts.every((i) => m.days[i].choice === opt) : rowState(m) === opt) ? null : opt;
    const run = () => save(ts.map((i) => ({ code: m.code, i, choice })),
      all ? (choice ? `${m.name}: ${OPT_NAME[opt]} cho ${ts.length} ngày` : `${m.name}: đã bỏ ${ts.length} ngày`) : null);
    if (offAll && choice) ask({ tone: 'warn', icon: I.moon, title: 'Chưa có lịch tăng ca',
      body: `${m.name} (${m.shift.name}) chưa có lịch tăng ca trong 13 ngày tới. Vẫn đăng ký ${OPT_NAME[opt]} cho cả 13 ngày?`, ok: 'Vẫn đăng ký', onOk: run });
    else if (!all && m.days[sel].isOff && !m.days[sel].choice && choice) confirmOff(m, sel, run); else run();
  };
  /* nút Tự động: tô mọi ngày có OT còn mở theo thói quen của từng người đang hiện (đè lên suất đã có thì hỏi lại) */
  const pickAuto = () => {
    const changes = [];
    rows.forEach((m) => { const c = m.mealDefault === 'banh' ? 'banh' : 'main';
      targets(m).forEach((i) => { if (!m.days[i].isOff && m.days[i].choice !== c) changes.push({ code: m.code, i, choice: c, auto: true }); }); });
    const where = selLabel + (qf ? ` · ${rows.length} người đang lọc` : '');
    if (!changes.length) return toast(`Đã đúng theo thói quen cho ${where}`);
    save(changes, `Tự động theo thói quen · ${where} (${changes.length} suất)`);
  };
  /* nút ✕ tiêu đề: hủy TẤT CẢ suất đã đăng ký của những người đang hiện (kể cả ngày chưa có lịch tăng ca);
     ngày đã chốt sổ thì giữ nguyên. Có chọn 1 ngày → chỉ hủy ngày đó. Luôn hỏi lại; Hoàn tác lấy lại được. */
  const clearList = () => {
    const out = [];
    rows.forEach((m) => m.days.forEach((x, i) => {
      if (x.choice && !lk(i) && (all || i === sel)) out.push({ code: m.code, i, choice: null });
    }));
    return out;
  };
  const clearAll = () => {
    const changes = clearList();
    const where = (all ? '13 ngày tới' : selLabel) + (qf ? ` · ${rows.length} người đang lọc` : '');
    if (!changes.length) return toast('Chưa có suất nào để hủy');
    const ppl = new Set(changes.map((c) => c.code)).size;
    ask({ tone: 'danger', icon: I.alert, title: 'Hủy tất cả suất đã đăng ký?',
      body: `Hủy ${changes.length} suất đã đăng ký của ${ppl} người (${where}). Bấm Hoàn tác nếu muốn lấy lại.`,
      ok: 'Có, hủy tất cả', no: 'Không', onOk: () => commit(changes, `Đã hủy ${changes.length} suất · ${where}`) });
  };
  /* nút cả nhóm trên tiêu đề: mọi nhân viên đi làm, theo phạm vi (mọi ngày làm / ngày đang chọn) */
  const pickAll = (opt) => {
    if (lk(sel)) return locked('h' + sel);
    const changes = [];
    rows.forEach((m) => {
      const ts = all ? targets(m) : m.days[sel].isOff ? [] : [sel];
      ts.forEach((i) => { if (m.days[i].choice !== opt) changes.push({ code: m.code, i, choice: opt }); });
    });
    const where = selLabel + (qf ? ` · ${rows.length} người đang lọc` : '');
    if (!changes.length) return toast(opt ? `Cả nhóm đã chọn ${OPT_NAME[opt]} cho ${where}` : 'Không có gì để bỏ chọn');
    const run = () => commit(changes, `Đã bỏ chọn ${changes.length} suất · ${where}`);
    if (opt) save(changes, `${OPT_NAME[opt]} cho cả nhóm · ${where} (${changes.length} suất)`);
    else ask({ tone: 'danger', icon: I.alert, title: 'Bỏ chọn cả nhóm?', body: `Hủy ${changes.length} suất đã đăng ký (${where}).`, ok: 'Bỏ chọn', no: 'Giữ lại', onOk: run });
  };

  /* thống kê từng ngày cho cột thực đơn */
  const stat = (i) => {
    let main = 0, banh = 0, work = 0;
    team.forEach((m) => { const x = m.days[i]; if (!x.isOff) work++; if (x.choice === 'main') main++; if (x.choice === 'banh') banh++; });
    return { main, banh, work, miss: team.filter((m) => !m.days[i].isOff && !m.days[i].choice).length };
  };
  const totalMiss = menuDays.reduce((s, _, i) => (live(i) ? s + stat(i).miss : s), 0);
  const miss = all ? totalMiss : live(sel) ? stat(sel).miss : 0;   // suất trống trong phạm vi → nút tiêu đề nhấp nháy
  /* đếm số suất Chính / Bánh trong phạm vi (mọi ngày làm — gồm hôm nay khi chưa chốt sổ —, hoặc ngày đang chọn) */
  const countOf = (m) => {
    const n = { main: 0, banh: 0 };
    m.days.forEach((x, i) => { if ((all ? live(i) : i === sel) && x.choice) n[x.choice]++; });
    return n;
  };
  const cnt = rows.reduce((s, m) => { const n = countOf(m); return { main: s.main + n.main, banh: s.banh + n.banh }; }, { main: 0, banh: 0 });
  const idle = (all || live(sel)) && rows.length > 0 && cnt.main + cnt.banh === 0;   // chưa chọn gì → nút tiêu đề nhạt + nhún để gợi ý bấm trước

  /* suất máy tô sẵn đang chờ xác nhận (trước đó trống) */
  const sugList = [...pend].filter(([k, o]) => { const [code, i] = k.split('|'); return o.choice === null && team.find((m) => m.code === code)?.days[+i]?.auto; });
  const sugN = sugList.length, sugP = new Set(sugList.map(([k]) => k.split('|')[0])).size;

  const header = (
    <div className="ehead">
      <div className="eh-mid">
        <div className="eh-who"><span className="eh-av" aria-hidden="true">{user.name.split(' ').slice(-1)[0][0]}<i><Icon d={I.check} size={9} w={4} /></i></span><div><b>{user.name}</b><span>MSNV {user.code} · {user.band} · {user.role === 'admin' ? 'Admin' : 'Quản lý'}</span></div></div>
        <div className="sumchip hl team"><span className="si"><Icon d={I.user} size={18} w={2.6} /></span><div><b><em>{team.filter((m) => !m.isSelf).length}</em> nhân viên</b><span>+ bạn ở đầu danh sách</span></div></div>
        {totalMiss ? <button className={'sumchip hl warn tl-go' + (missOn ? ' on' : '')} onClick={() => { setOnlyMiss(!missOn); setQ(''); document.querySelector('.tbl .tbody')?.scrollTo?.({ top: 0, behavior: 'smooth' }); }}
          aria-pressed={missOn} title={missOn ? 'Bấm để hiện lại tất cả nhân viên' : 'Bấm để xem ai còn trống, ngày nào'}>
          <span className="si"><Icon d={I.alert} size={18} w={2.8} /></span><div><b><em>{totalMiss}</em> suất còn trống</b><span>{missOn ? 'đang xem chỗ trống · bấm để bỏ' : 'ngày có OT · 13 ngày tới · bấm xem'}</span></div></button>
          : sugN > 0 ? <div className="sumchip hl team" role="status"><span className="si"><Icon d={I.auto} size={18} w={2.6} /></span><div><b><em>{sugN}</em> suất chờ xác nhận</b><span>bấm Xong để đăng ký</span></div></div>
          : <div className="sumchip hl ok" role="status"><span className="si"><Icon d={I.check} size={18} w={2.8} /></span><div><b>Đã đủ suất</b><span>ngày có OT · 13 ngày tới</span></div></div>}
        {last && <div key={last} className="savedchip"><Icon d={I.check} size={14} w={3} />Đã lưu {last.split(' · ')[0]}</div>}
      </div>
      {onStats && <button className={'btn ts-go' + (noShow7 ? ' alert' : '')} onClick={() => leave(onStats, 'Sang thống kê')}
        title={company ? 'Suất ăn toàn công ty theo xưởng, bộ phận, ca, giờ ăn · và nhóm của bạn' : noShow7 ? `${noShow7} suất đã đăng ký nhưng không nhận trong 7 ngày qua · xem chi tiết` : 'Tỉ lệ đăng ký, tỉ lệ nhận suất và ngày chưa đăng ký của từng nhân viên'}>
        <Icon d={I.chart} size={18} w={2.6} />{company ? 'Thống kê' : 'Thống kê nhóm'}
        {noShow7 > 0 && <span className="ts-badge" aria-label={`${noShow7} suất không nhận trong 7 ngày qua`}><b>{noShow7}</b>suất không nhận</span>}</button>}
      {/* IT / admin từ Band 5 trở lên: chuyển sang trang Meal Manager (Nhân viên / Bếp / Thực đơn) */}
      {onSwitch && <button className="btn ws-go" onClick={() => leave(onSwitch, 'Sang Bếp & Thực đơn')} title="Sang trang quản lý bếp và thực đơn"><Icon d={I.pot} size={18} w={2.6} />Bếp & Thực đơn<Icon d={I.right} size={16} w={3} /></button>}
      <button className="btn sm tb-help" onClick={() => setHelp(true)} title="Hướng dẫn: ý nghĩa các ô, cách bấm, giờ ăn theo ca" aria-label="Hướng dẫn">?</button>
      {/* thoát về màn đăng nhập: bấm ô chưa lưu, phải bấm Xong mới lưu; đang đăng ký dở (chưa bấm Xong) thì hỏi lại */}
      <button className="btn sm tb-exit" onClick={exit} title="Về màn đăng nhập (đăng xuất) · nhớ bấm Xong để lưu trước khi thoát" aria-label="Thoát"><Icon d={I.out} size={16} /><span>Thoát</span></button>
      {/* chỉ hiện nút Xong khi có ô vừa đổi chưa lưu */}
      {(edits > 0 || seen.size > 0) && <button className={'btn xong has'} onClick={finish} disabled={saving}
        title={sugN ? `${sugN} suất máy tô sẵn chờ xác nhận · bấm Xong để đăng ký` : `${edits} ô vừa đổi chưa lưu · bấm Xong để lưu`}>
        <Icon d={I.check} size={20} w={3} />{saving ? 'Đang lưu…' : 'Xong'}{edits > 0 && <i className="xg-n" aria-label={`${edits} ô chưa lưu`}>{edits}</i>}</button>}
    </div>
  );

  return <>
    {slot && createPortal(header, slot)}
    <div className="tlay solo">
      <section className="tmain">
        {/* thanh công cụ */}
        <div className="ttool">
          {menuDays[1] && <Deadline tomorrow={menuDays[1].date} next={menuDays[2]?.date} closed={closed} onFlip={recheck} />}
          {sugN > 0 && <div className="dline sug" role="status"><Icon d={I.auto} size={20} w={2.4} />
            <span>Máy đã tô sẵn <b>{sugN} suất</b> cho {sugP} người theo thói quen, <b>chưa đăng ký</b>. Kiểm tra lại rồi bấm <b>Xong</b> để xác nhận.</span></div>}
          <button className="undo" disabled={!hist.length} onClick={undo}
            title={hist.length ? `Hoàn tác: ${hist[hist.length - 1].label} (Ctrl+Z)` : 'Chưa có thao tác để hoàn tác'}>
            <Icon d={I.undo} size={16} w={2.6} />Hoàn tác{hist.length > 0 && <i className="n">{hist.length}</i>}
          </button>
          {lateDays.length > 0 && <button className={'btn sm dkbt-btn' + (lateWork ? ' has' : '')} onClick={() => setLateOpen(lk(sel) ? sel : lateDays[lateDays.length - 1])}
            title={`Đã chốt sổ (${CUTOFF} ngày hôm trước): đăng ký thêm cho người chưa có suất ${lateDays.map(dayWord).join(' / ')} (chỉ Bánh ngọt, tính là đăng ký bất thường)`}>
            <Icon d={I.clock} size={16} w={2.6} />Đăng ký bất thường{lateWork > 0 && <i className="n" aria-label={`${lateWork} người có OT chưa có suất`}>{lateWork}</i>}</button>}
          <div className="brush" role="group" aria-label="Chọn nhiều">
            <span>Chọn nhiều</span>
            <button className="b-main" aria-pressed={brush === 'main'} onClick={() => toggleBrush('main')}><i className="circ"><FoodArt item={menuDays[sel || 1].menu.main} /></i>Chính</button>
            <button className="b-banh" aria-pressed={brush === 'banh'} onClick={() => toggleBrush('banh')}><i className="circ"><FoodArt item={BANH} /></i>Bánh</button>
            <button className="b-clear" aria-pressed={brush === 'clear'} onClick={() => toggleBrush('clear')}><Icon d={I.x} size={14} w={3} />Xóa</button>
          </div>
          <div className="thint">
            {missOn && !brush
              ? <>Còn trống: <b>{rows.length} người · {totalMiss} suất</b><button className="lnk" onClick={() => setOnlyMiss(false)}>Hiện tất cả</button></>
              : brush
              ? <>Chọn nhiều: <b>{BRUSH_NAME[brush]}</b> · kéo qua các ô · bấm lại để thôi</>
              : all ? <>Áp cho <b>mọi ngày có OT</b></>
                : <>Chỉ đổi <b>{selShort}</b><button className="lnk" onClick={() => setSel(null)}>Về mọi ngày</button></>}
          </div>
        </div>

        {/* bảng */}
        <div className={'tbl tl-text' + (brush ? ' br-' + brush : '') + (drag ? ' painting' : '')}>
          <div className="tbody">
            <div className="thead">
              <div className="hcol">
                <label className={'tsearch' + (q ? ' on' : '')}>
                  <Icon d={I.search} size={15} w={2.6} />
                  <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên / MSNV"
                    aria-label="Tìm nhân viên theo tên hoặc MSNV" autoComplete="off" enterKeyHint="search"
                    onKeyDown={(e) => { if (e.key === 'Escape') setQ(''); }} />
                  {q && <button type="button" className="tsx" onClick={() => setQ('')} aria-label="Xóa tìm kiếm"><Icon d={I.x} size={12} w={3} /></button>}
                </label>
                {qf && <small className="tsn">{rows.length}/{team.length} người</small>}
              </div>
              <div className="tcal th-days">{menuDays.map((x, i) => {
                const d = fromKey(x.date);
                const s = stat(i);
                return <button key={x.date} className={'dh2 rich' + (i === zoom ? ' cur' : '') + (lk(i) ? ' t0' : '')} onClick={() => pickDay(i)}
                  title={`${dayLabel(d)} · ${x.menu.main.name} · Chính ${s.main} · Bánh ${s.banh}${live(i) && s.miss ? ` · ${s.miss} trống` : ''}${lk(i) ? ` · đã chốt sổ ${cutOf(i)}` : i === 1 ? ` · chốt sổ ${cutOf(i)}` : ''}`}>
                  <b>{WD[d.getDay()]} {d.getDate()}</b>
                  <span className="dimg"><FoodArt item={x.menu.main} />{lk(i) && <i className="lk"><Icon d={I.lock} size={22} w={2.6} /></i>}{live(i) && s.miss > 0 && <i className="miss">{s.miss}</i>}</span>
                  <span className="dname">{keep2(x.menu.main.name)}</span>
                  <span className="dcnt"><i className={'dm' + (s.main ? '' : ' z')} title={`${s.main} món chính`}>{s.main}</i><i className={'db' + (s.banh ? '' : ' z')} title={`${s.banh} bánh`}>{s.banh}</i></span>
                </button>;
              })}</div>
              <div className="allbar">
                <small>{all ? 'Chọn tất cả' : keep2(`Chọn tất cả · ${selShort}`)}</small>
                <div className={'seg mini' + (idle ? ' idle' : miss > 0 ? ' glow' : '')} title={miss > 0 ? `Còn ${miss} suất chưa chọn` : ''}>
                  <button className="c-auto" onClick={pickAuto} title="Tô mọi ngày có OT theo thói quen của từng người"><Icon d={I.auto} size={13} w={2.6} />Tự động</button>
                  <button className={'c-main' + (cnt.main ? ' lit' : '')} onClick={() => pickAll('main')}
                    aria-label={`Chính cho cả nhóm · đang có ${cnt.main} suất`}>Chính<i className="n">{cnt.main}</i></button>
                  <button className={'c-banh' + (cnt.banh ? ' lit' : '')} onClick={() => pickAll('banh')}
                    aria-label={`Bánh cho cả nhóm · đang có ${cnt.banh} suất`}>Bánh<i className="n">{cnt.banh}</i></button>
                </div>
              </div>
              {(() => { const nc = clearList().length; return (
                <button className="rm clr-all" onClick={clearAll} disabled={!nc}
                  aria-label={`Hủy tất cả ${nc} suất đã đăng ký`} title={nc ? `Hủy tất cả ${nc} suất đã đăng ký${all ? '' : ' · ' + selShort}` : 'Chưa có suất nào để hủy'}><Icon d={I.x} size={14} /></button>); })()}
            </div>
              {!team.length ? <div className="empty">Chưa có nhân viên nào.</div>
              : !rows.length ? <div className="empty">Không tìm thấy nhân viên khớp “{q}”. <button className="lnk" onClick={() => setQ('')}>Xóa tìm kiếm</button></div>
              : rows.map((m, r) => {
                const st = rowState(m), x = all ? null : m.days[sel], n = countOf(m);
                return (
                  <div key={m.code} className={'trow' + (m.isSelf ? ' self' : '')}>
                    <div className="tw">
                      <span className="av">{m.name.split(' ').slice(-1)[0][0]}</span>
                      <div><b>{keep2(m.name)}</b><small>{m.isSelf && <em className="me">Bạn</em>}{m.code} · {m.shift.name}</small></div>
                    </div>
                    <div className="tcal">{m.days.map((d, i) => (
                      <button key={d.date} data-cell={`${r}-${i}`}
                        onPointerDown={(e) => startDrag(e, r, i)}
                        onClick={(e) => { if (!brush || e.detail === 0) cellKey(r, i); }}   /* không cọ: nhảy món · có cọ: chỉ bàn phím, chuột/chạm đi qua kéo */
                        className={'sq' + (pend.has(m.code + '|' + i) ? ' tl-pend' : '') + (d.isOff ? ' off' : '') + (d.choice ? ' ' + d.choice : '') + (i === sel ? ' cur' : '') + (hit === m.code + '|' + i ? ' hit' : '') + (lk(i) ? ' t0' + (!d.choice ? ' dkbt-open' : d.late ? '' : ' tl-lock') : '') + (d.late ? ' dkbt' : '') + (missOn && live(i) && !d.isOff && !d.choice ? ' tl-miss' : '') + (shake === m.code + '|' + i ? ' shake' : '') + (live(i) && inRect(drag, r, i) ? ' hov' : '')}
                        title={`${dayLabel(fromKey(d.date))}: ${d.choice ? OPT_NAME[d.choice] : d.isOff ? 'Chưa có lịch tăng ca (bấm vẫn đăng ký được)' : 'Chưa chọn'}${d.mealTime && (!d.isOff || d.choice) ? ` · ăn ${d.mealTime} (OT ${otText(d.otHours)}h)` : ''}${d.late ? ` · đăng ký bất thường lúc ${d.late}` : lk(i) ? (d.choice ? ` · đã chốt sổ ${cutOf(i)}` : ` · đã chốt sổ ${cutOf(i)}: bấm để đăng ký bất thường (chỉ Bánh ngọt)`) : i === 1 ? ` · chốt sổ lúc ${cutOf(i)}` : ''}`}
                        aria-label={`${m.name} ${dayLabel(fromKey(d.date))}`}>
                        {d.choice && <span className="tl-2l"><span className="tl-lb">{lk(i) && !d.late ? <Icon d={I.lock} size={12} w={3} /> : !pend.has(m.code + '|' + i) && <Icon d={I.check} size={13} w={3.2} />}{d.choice === 'main' ? 'Chính' : 'Bánh'}</span>{d.late && <em className="tl-bt">Bất thường</em>}</span>}
                        {!d.choice && !d.isOff && !lk(i) && <span className="tl-lb tl-empty">{pend.has(m.code + '|' + i) ? 'Đã hủy' : 'Chưa ĐK'}</span>}
                        {pend.has(m.code + '|' + i) && <i className="tl-pdot" aria-hidden="true" />}
                        {lk(i) && !d.choice && <span className="tl-add2"><small>{d.isOff ? 'Không tăng ca' : 'Chưa ĐK'}</small>+ ĐK bất thường</span>}
                        {d.isOff && !d.choice && !lk(i) && <span className="tl-noot-c">Không<br />tăng ca</span>}
                      </button>))}
                    </div>
                    <div className={'seg row' + (st === 'mixed' ? ' mixed' : '')} title={all ? 'Áp cho mọi ngày có OT của người này' : selLabel}>
                      <button className="c-main" aria-pressed={n.main > 0} onClick={() => pickRow(m, 'main')} title={all ? `Chính ${n.main} ngày` : ''}>Chính{all && <i className="n">{n.main}</i>}</button>
                      <button className="c-banh" aria-pressed={n.banh > 0} onClick={() => pickRow(m, 'banh')} title={all ? `Bánh ${n.banh} ngày` : ''}>Bánh{all && <i className="n">{n.banh}</i>}</button>
                      {x?.isOff && <em title="Ngày này chưa có lịch tăng ca">không TC</em>}
                    </div>
                    <span />{/* đã bỏ nút xóa nhân viên khỏi danh sách; giữ ô trống cho thẳng cột với nút "bỏ chọn cả nhóm" ở tiêu đề */}
                  </div>);
              })}
          </div>
          {/* chú thích ô, cách bấm, giờ ăn: nằm trong nút ? trên đầu trang (TeamHelp) */}
        </div>
      </section>

    </div>

    {help && <TeamHelp onClose={closeHelp} />}
    {lateOpen != null && <LateReg key={lateOpen} di={lateOpen} days={lateDays.map((i) => ({ i, name: dayWord(i), date: menuDays[i].date }))}
      people={sortTeam(lateFreeOf(lateOpen))} cut={cutOf(lateOpen)} onDay={setLateOpen} onOk={(codes) => lateMany(codes, lateOpen)} onClose={() => setLateOpen(null)} />}

    {done && (() => {
      let main = 0, banh = 0;
      team.forEach((m) => m.days.forEach((x, i) => { if (live(i) && x.choice) (x.choice === 'main' ? main++ : banh++); }));
      const people = team.filter((m) => m.days.some((x, i) => live(i) && x.choice)).length;
      return <Celebrate sum={{ people, main, banh, miss: totalMiss }} onStay={() => setDone(false)}
        onMiss={() => { setDone(false); setOnlyMiss(true); setQ(''); }} />;
    })()}

    {zoom !== null && (() => {
      const x = menuDays[zoom], d = fromKey(x.date), s = stat(zoom);
      return (
        <div className="zoom" role="dialog" aria-modal="true" aria-label={`Ảnh món ${dayLabel(d)}`} onClick={() => setZoom(null)}>
          <div className="zcard" onClick={(e) => e.stopPropagation()}>
            <div className="zimg"><FoodArt item={x.menu.main} big />{lk(zoom) && <span className="zlock"><Icon d={I.lock} size={18} w={2.8} />Đã chốt sổ {cutOf(zoom)}</span>}</div>
            <div className="zinfo">
              <div><small>{dayLabel(d)}</small><b>{x.menu.main.name}</b></div>
              <span className="zcnt"><i className="dm">Chính {s.main}</i><i className="db">Bánh {s.banh}</i>{live(zoom) && s.miss > 0 && <i className="dx">{s.miss} trống</i>}</span>
            </div>
            <button className="zx" onClick={() => setZoom(null)} aria-label="Đóng"><Icon d={I.x} size={18} w={3} /></button>
            {zoom > 0 && <button className="znav l" onClick={() => setZoom(zoom - 1)} aria-label="Ngày trước"><Icon d={I.left} size={22} w={3} /></button>}
            {zoom < menuDays.length - 1 && <button className="znav r" onClick={() => setZoom(zoom + 1)} aria-label="Ngày sau"><Icon d={I.right} size={22} w={3} /></button>}
          </div>
        </div>);
    })()}
  </>;
}
