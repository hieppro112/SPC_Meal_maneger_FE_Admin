import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '../api';
import { Icon, I } from '../components/Icon';
import FoodArt from '../components/FoodArt';
import useScanner from '../hooks/useScanner';
import KitchenPlan from './KitchenPlan';
import { WDL, ddmm, hhmm, today } from '../utils/date';
import { voiceSupported, loadVoices, speak, chime, loadVoiceCfg, saveVoiceCfg, voiceDiag } from '../utils/voice';
import Loading from '../components/Loading';
import { groupSlots, otsText } from '../utils/mealSlots';

/** Hình món phóng to: hiện bao lâu (ms), và chờ bao lâu sau khi hiện mới phát tiếng */
const POP_MS = 1000;   // tổng thời gian: ~0.17s phóng lên + ~0.7s đứng yên để nhìn + ~0.13s mờ đi
const POP_LEAD = 450;
const SAY_MODES =[['name-dish', 'Họ tên + loại suất'], ['dish', 'Chỉ loại suất'], ['chime', 'Chỉ âm báo']];
/** Chọn xong ô select/thanh trượt thì bỏ focus, để máy quét (giả lập bàn phím) nhận mã tiếp */
const blur = (e) => e.currentTarget.blur();

const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fmtDur = (n) => (n >= 60 ? `${Math.floor(n / 60)} giờ${n % 60 ? ` ${n % 60} phút` : ''}` : `${n} phút`);
const TIMING = { after: 'Ăn sau ca', before: 'Ăn trước ca' };
/** Mở đợt phát trước giờ ăn bao nhiêu phút */
const OPEN_BEFORE = 15;
/** Quét sớm hơn giờ ăn quá số phút này thì cảnh báo "đến sớm" */
const EARLY_WARN = 20;

const Timing = ({ t }) => <span className={'ktiming ' + t}>{TIMING[t]}</span>;

/**
 * Màn bếp — 3 màn, chuyển bằng nút:
 *  0. Chuẩn bị suất ăn (MẶC ĐỊNH, KitchenPlan): số suất các ngày tới, chia theo đợt, gợi ý mua thực phẩm
 *  1. Phát suất (màn phụ, nút "Phát suất hôm nay"): chờ quét thẻ → hình món phóng to + âm báo / giọng đọc
 *  2. Thống kê hôm nay (từ màn phát suất): số suất, đợt đang phát / sắp phát, danh sách từng đợt
 *     - Ca B1, A1, HC ăn sau ca; ca B2 (làm đêm) ăn trước ca
 *     - Mỗi ca + mức OT có KHUNG giờ ăn [time, end]: BE chỉ phát trong khung (quét sớm / trễ → early / over, không phát)
 *  Quét thẻ khi đang ở màn Chuẩn bị → tự chuyển sang màn Phát suất và phát luôn (không mất lượt quét).
 */
const VIEW_KEY = 'kitchen-view';
export default function KitchenScreen({ toast }) {
  const [view, setView] = useState(() => sessionStorage.getItem(VIEW_KEY) || 'plan');   // 'plan' | 'scan' | 'stats' (giữ khi F5)
  const goView = (v) => { setView(v); sessionStorage.setItem(VIEW_KEY, v); window.scrollTo(0, 0); };
  const [data, setData] = useState(null);
  const [flash, setFlash] = useState(null);
  const [now, setNow] = useState(hhmm());
  const [open, setOpen] = useState(null);   // đợt đang mở danh sách
  const [hit, setHit] = useState(null);     // đợt của người vừa quét (nháy sáng + cuộn tới)
  const [recent, setRecent] = useState([]); // thứ tự đợt vừa quét gần nhất (cho chế độ Linh động)
  /** Sắp xếp đợt: 'time' = theo khung giờ; 'flex' = linh động, đợt vừa quét nhảy lên đầu */
  const [mode, setMode] = useState(() => localStorage.getItem('kitchen-sort') || 'time');
  const changeMode = (v) => { setMode(v); localStorage.setItem('kitchen-sort', v); };
  useEffect(() => {
    if (!hit) return;
    const t = setTimeout(() => document.getElementById('slot-' + hit.key)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
    return () => clearTimeout(t);
  }, [hit]);

  const reload = useCallback(() => api.getKitchenToday().then(setData).catch((e) => toast(e.message, 'bad')), [toast]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { const t = setInterval(() => setNow(hhmm()), 20000); return () => clearInterval(t); }, []);

  /* ---- giọng đọc ---- */
  const [vc, setVc] = useState(loadVoiceCfg);
  const [voices, setVoices] = useState([]);
  const [vOpen, setVOpen] = useState(false);
  const [, setDiagTick] = useState(0);
  useEffect(() => {
    loadVoices().then(setVoices);
    // Android/Edge nạp giọng muộn (có khi vài giây) → cập nhật lại danh sách mỗi khi trình duyệt báo
    const re = () => loadVoices().then(setVoices);
    window.speechSynthesis?.addEventListener('voiceschanged', re);
    return () => window.speechSynthesis?.removeEventListener('voiceschanged', re);
  }, []);
  useEffect(() => {   // cập nhật dòng chẩn đoán khi đang mở cài đặt
    if (!vOpen) return;
    const t = setInterval(() => setDiagTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [vOpen]);
  const setV = (patch) => setVc((c) => { const n = { ...c, ...patch }; saveVoiceCfg(n); return n; });
  const viVoices = voices.filter((v) => v.vi);
  /** Âm báo rồi đọc câu (kind: ok → "ting ting" | warn/bad → "tẹt tẹt"); lead = chờ bao lâu mới phát tiếng */
  const announce = (kind, text, cfg = vc, lead = 0) => {
    if (!cfg.on) return;
    setTimeout(() => {
      const wait = cfg.chime ? chime(kind, cfg.volume) : 0;
      if (cfg.say !== 'chime' && text) setTimeout(() => speak(text, cfg), wait);
    }, lead);
  };

  /* ---- hình món phóng to khi nhận suất: NHÌN trước (hình), NGHE sau (ting ting + đọc) ---- */
  const [pop, setPop] = useState(null);     // { n, choice, name, code }
  const popTimer = useRef(0);
  const showPop = (p) => {
    clearTimeout(popTimer.current);
    setPop((old) => ({ ...p, n: (old?.n || 0) + 1 }));
    popTimer.current = setTimeout(() => setPop(null), POP_MS);
  };
  useEffect(() => () => clearTimeout(popTimer.current), []);
  const sayFor = (r) => {
    const dish = r.choice === 'banh' ? 'bánh' : 'món chính';   // chỉ đọc loại suất, không đọc tên món
    const nm = (r.name || '').trim();                          // đọc đủ họ và tên
    if (r.result === 'not_registered') return ['bad', r.canWalk ? 'Chưa đăng ký. Lấy bánh hay không nhận?' : 'Không có đăng ký'];
    if (r.result === 'early') return ['bad', 'Chưa tới giờ ăn'];
    if (r.result === 'over') return ['bad', 'Quá giờ ăn'];
    if (r.result === 'already') return ['warn', vc.say === 'name-dish' && nm ? `${nm}, đã nhận rồi` : 'Đã nhận rồi'];
    return ['ok', vc.say === 'name-dish' && nm ? `${nm}, ${dish}` : dish];
  };

  const [walkBusy, setWalkBusy] = useState(false);
  /* walk = true: người chưa đăng ký, bếp đã bấm "Lấy bánh" → phát Bánh ngọt (tính là không đăng ký mà lấy) */
  const scan = async (code, walk = false) => {
    try {
      const r = await api.pickup(code, walk);
      const [kind, text] = sayFor(r);
      if (r.result === 'ok') {
        showPop({ choice: r.choice, name: r.name, code });
        announce(kind, text, vc, POP_LEAD);   // hình phóng to xong mới ting ting + đọc
      } else announce(kind, text);
      const who = `${code}${r.name ? ' · ' + r.name : ''}`;
      const dish = r.choice === 'banh' ? 'Bánh ngọt' : data?.menu.main.name || 'Món chính';
      const where = r.mealTime && `${r.shiftName} · ${otsText([r.otHours])} · giờ ăn ${r.mealTime}–${r.mealEnd}`;
      const early = r.mealTime ? toMin(r.mealTime) - toMin(hhmm()) : 0;
      if (r.group) {   // mở đợt của người vừa quét: hiện 2 cột Chưa nhận / Đã nhận
        const key = r.group + r.mealTime;
        setOpen(key); setHit((h) => ({ key, n: (h?.n || 0) + 1 }));
        setRecent((rs) => [key, ...rs.filter((k) => k !== key)]);
      }
      const n = (flash?.n || 0) + 1;   // đổi key → khung kết quả chạy lại hiệu ứng mỗi lần quét
      const choice = r.choice === 'banh' ? 'banh' : 'main';
      const walkNote = r.walk ? ' · không đăng ký mà lấy' : '';
      if (r.result === 'not_registered') setFlash({ n, tone: 'bad', code, who, ask: !!r.canWalk,
        big: r.canWalk ? 'CHƯA ĐĂNG KÝ' : undefined,
        text: r.canWalk ? 'Không đăng ký suất hôm nay · chọn Lấy bánh (chỉ Bánh ngọt) hoặc Không nhận' : 'Không đăng ký suất hôm nay' });
      else if (r.result === 'early') setFlash({ n, tone: 'bad', code, who, big: 'CHƯA TỚI GIỜ ĂN', text: `Chưa tới giờ ăn — ${where}. Quay lại lúc ${r.mealTime}` });
      else if (r.result === 'over') setFlash({ n, tone: 'bad', code, who, big: 'QUÁ GIỜ ĂN', text: `Quá giờ ăn — ${where} (hết ${r.mealEnd}). Sai quy định, không phát` });
      else if (r.result === 'already') setFlash({ n, tone: 'warn', code, who, choice, dish, text: `Đã lấy lúc ${r.pickedAt}${where ? ' · ' + where : ''}${walkNote}` });
      // được nhận phần (kể cả đến sớm) → luôn màu xanh, chỉ ghi chú thêm
      else if (early > EARLY_WARN) setFlash({ n, tone: 'ok', code, who, choice, dish, text: `${where} — đến sớm ${fmtDur(early)}${walkNote}`, picked: true });
      else setFlash({ n, tone: 'ok', code, who, choice, dish, text: where + walkNote, picked: true });
      reload();
    } catch (e) { toast(e.message, 'bad'); }
  };
  /* 2 nút cho người chưa đăng ký */
  const walkTake = async () => {
    if (walkBusy || !flash?.ask) return;
    setWalkBusy(true);
    await scan(flash.code, true);
    setWalkBusy(false);
    scanRef.current?.focus({ preventScroll: true });
  };
  const walkSkip = () => {
    setFlash((f) => ({ ...f, n: f.n + 1, ask: false, big: 'KHÔNG NHẬN', text: 'Không đăng ký · không phát suất' }));
    scanRef.current?.focus({ preventScroll: true });
  };
  // khi ô quét không có con trỏ (vd. đang ở màn thống kê / chuẩn bị) vẫn nhận mã từ máy quét
  useScanner((c) => { if (view === 'plan') goView('scan'); scan(c); });

  /* ---- ô quét mã trên màn quét: luôn giữ con trỏ ---- */
  const scanRef = useRef(null);
  const [scanVal, setScanVal] = useState('');
  const [scanFocus, setScanFocus] = useState(false);
  const submitScan = (e) => {
    e.preventDefault();
    const c = scanVal.trim();
    setScanVal('');
    if (c.length >= 4) scan(c);
  };
  /** Rời ô quét → đưa con trỏ về lại, trừ khi đang chỉnh ô khác (cài đặt giọng đọc) */
  const isField = (el) => !!el?.matches?.('input,select,textarea') && el !== scanRef.current;
  const keepFocus = () => {
    setScanFocus(false);
    setTimeout(() => { if (!isField(document.activeElement)) scanRef.current?.focus({ preventScroll: true }); }, 0);
  };
  useEffect(() => {
    if (view !== 'scan' || !data) return;
    scanRef.current?.focus({ preventScroll: true });
    const t = setInterval(() => {   // phòng trường hợp mất focus (chuyển tab, chạm ra ngoài…)
      if (document.hasFocus() && !isField(document.activeElement) && document.activeElement !== scanRef.current) scanRef.current?.focus({ preventScroll: true });
    }, 800);
    return () => clearInterval(t);
  }, [view, data]);

  /** Chỉ cho bản demo: xóa dữ liệu đã lưu trên trình duyệt, tạo lại dữ liệu mẫu */
  const resetData = async () => {
    await api.resetDemo();
    setFlash(null); setOpen(null); setHit(null); setRecent([]);
    await reload();
    toast('Đã đặt lại dữ liệu test');
  };

  if (view === 'plan') return <KitchenPlan toast={toast} onScan={() => goView('scan')} />;
  if (!data) return <Loading kind="kitchen" text="Đang tải dữ liệu bếp…" />;

  const { items, menu: m } = data;
  const nowM = toMin(now);
  const slots = groupSlots(data.slots).map((s) => {
    // xếp theo ca + giờ ăn BE đã tính (không so số giờ OT): OT lạ như HC 3h vẫn nằm trong đợt 18:00, tổng các đợt = tổng suất
    const list = items.filter((x) => x.group === s.group && x.mealTime === s.time);
    const done = list.filter((x) => x.pickedAt).length;
    const t = toMin(s.time), e = toMin(s.end || s.time);
    // over = hết khung giờ ăn (bếp không phát nữa), còn người chưa nhận
    const status = !list.length ? 'empty' : done === list.length ? 'done' : nowM > e ? 'over' : t - OPEN_BEFORE <= nowM ? 'open' : 'soon';
    return { ...s, key: s.group + s.time, e, list, total: list.length, done, remain: list.length - done,
      nMain: list.filter((x) => x.choice === 'main').length, nBanh: list.filter((x) => x.choice === 'banh').length, t, status };
  });
  const openSlots = slots.filter((s) => s.status === 'open');
  const soonSlots = slots.filter((s) => s.status === 'soon');
  const cur = openSlots[openSlots.length - 1] || null;        // đợt mới nhất đã tới giờ
  const hero = cur || soonSlots[0] || null;
  const next = soonSlots.find((s) => s !== hero) || null;

  const doneAll = items.filter((x) => x.pickedAt).length;
  const nMain = items.filter((x) => x.choice === 'main').length;
  const d = today();

  const slotLabel = (s) => {
    if (s.status === 'empty') return s.t < nowM ? 'Không có suất' : 'Chưa có đăng ký';
    if (s.status === 'done') return 'Đã phát xong';
    if (s.status === 'over') return `Hết giờ · ${s.remain} chưa nhận`;
    if (s === cur) return 'Đang phát';
    if (s.status === 'open') return s.t > nowM ? `Mở lúc ${s.time}` : `Đang phát · còn ${s.remain}`;   // các khung giờ có thể chồng nhau
    return `${fmtDur(s.t - nowM)} nữa`;
  };
  const tone = (s) => (s === cur || s.status === 'open' ? 'now' : s.status === 'over' ? 'late' : s.status);

  const waitingAll = items.filter((x) => !x.pickedAt);
  const pickNow = () => {
    const pool = (cur || hero)?.list.filter((x) => !x.pickedAt);
    const src = pool?.length ? pool : waitingAll;
    scan(src[Math.floor(Math.random() * src.length)].code);
  };
  const earlyPool = waitingAll.filter((x) => toMin(x.mealTime) - nowM > EARLY_WARN);
  const stats = view === 'stats';

  /* ---- phần dùng chung 2 màn ---- */
  const head = <div className="khead">
    <div className="ktitle"><b>{WDL[d.getDay()]} {ddmm(d)}</b><span>{stats ? 'Thống kê suất ăn hôm nay' : 'Suất ăn tăng ca hôm nay'}</span></div>
    <div className="khead-r">
      <button className="btn kgo-plan" onClick={() => goView('plan')}><Icon d={I.menu} size={18} />Chuẩn bị suất ăn</button>
      {stats
        ? <button className="btn xong" onClick={() => goView('scan')}><Icon d={I.left} size={18} w={3} />Về màn quét</button>
        : <button className="btn kgo-stats" onClick={() => goView('stats')}><Icon d={I.chart} size={18} />Thống kê<em>{doneAll}/{items.length}</em></button>}
      <div className="kclock"><Icon d={I.clock} size={18} />{now}</div>
    </div>
  </div>;
  const demo = <div className="demo" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
    <button className="btn" disabled={!waitingAll.length} onClick={pickNow}><Icon d={I.scan} />Giả lập: quét người đợt này</button>
    <button className="btn" disabled={!earlyPool.length} onClick={() => scan(earlyPool[Math.floor(Math.random() * earlyPool.length)].code)}>Giả lập: quét người đến sớm</button>
    <button className="btn" disabled={!doneAll} onClick={() => scan(items.find((x) => x.pickedAt).code)}>Giả lập: quét lại người đã lấy</button>
    <button className="btn" onClick={() => scan('99990')}>Giả lập: quét người không đăng ký</button>
    {api.IS_DEMO && <button className="btn" style={{ marginLeft: 'auto' }} onClick={resetData}><Icon d={I.reset} />Đặt lại dữ liệu test</button>}
  </div>;
  /* tải sẵn ảnh 2 món để khi quét ảnh hiện ngay + hình món phóng to (hiện ở cả 2 màn) */
  const popLayer = <>
    <div className="kpop-pre" aria-hidden="true"><FoodArt item={m.main} /><FoodArt item={m.banh} /></div>
    {pop && <div key={pop.n} className={'kpop ' + (pop.choice === 'banh' ? 'banh' : 'main')} style={{ '--pop': POP_MS + 'ms' }} onClick={() => setPop(null)} role="status" aria-live="assertive">
      <div className="kpop-card">
        <div className="kpop-img"><FoodArt item={pop.choice === 'banh' ? m.banh : m.main} big /></div>
        <div className="kpop-kind">{pop.choice === 'banh' ? 'BÁNH NGỌT' : 'MÓN CHÍNH'}</div>
        <div className="kpop-dish">{pop.choice === 'banh' ? m.banh.name : m.main.name}</div>
        <div className="kpop-who">{pop.code}{pop.name ? ' · ' + pop.name : ''}</div>
      </div>
    </div>}
  </>;

  /* ================= 1. MÀN QUÉT ================= */
  if (!stats) return <>
    {head}
    {/* ô quét mã: luôn giữ con trỏ ở đây (inputMode none → tablet không bật bàn phím ảo) */}
    <form className={'kscan' + (scanFocus ? ' on' : '')} onSubmit={submitScan} onClick={() => scanRef.current?.focus()}>
      <span className="kscan-ic"><Icon d={I.scan} size={30} /></span>
      <label className="kscan-f">
        <small>{scanFocus ? 'Sẵn sàng · quét thẻ nhân viên' : 'Bấm vào đây để quét thẻ'}</small>
        <input ref={scanRef} value={scanVal} onChange={(e) => setScanVal(e.target.value.replace(/\s/g, ''))}
          onFocus={() => setScanFocus(true)} onBlur={keepFocus} inputMode="none" autoComplete="off" spellCheck="false"
          placeholder="Quét thẻ hoặc gõ MSNV rồi Enter" aria-label="Quét mã thẻ nhân viên" />
      </label>
      <span className={'kscan-dot' + (scanFocus ? ' on' : '')}>{scanFocus ? 'Đang chờ quét' : 'Chưa sẵn sàng'}</span>
    </form>

    {/* kết quả: MÓN ĂN là chính (to, ở trên) · người nhận ghi nhỏ bên dưới */}
    {flash
      ? <section key={flash.n} className={'kres ' + flash.tone + (flash.choice ? ' ' + flash.choice : '')}>
          {flash.choice
            ? <div className="kres-img"><FoodArt item={flash.choice === 'banh' ? m.banh : m.main} big /></div>
            : <div className="kres-img none"><Icon d={I.alert} size={72} w={2.2} /></div>}
          <div className="kres-body">
            <span className="kres-tag"><Icon d={flash.tone === 'ok' ? I.check : I.alert} size={18} w={3} />
              {flash.tone === 'ok' ? 'Phát suất' : flash.tone === 'warn' ? 'Đã nhận rồi · không phát thêm' : 'Không phát suất'}</span>
            <b className="kres-kind">{flash.choice ? (flash.choice === 'banh' ? 'BÁNH NGỌT' : 'MÓN CHÍNH') : flash.big || 'KHÔNG CÓ SUẤT'}</b>
            {flash.choice && <span className="kres-dish">{flash.choice === 'banh' ? m.banh.name : m.main.name}</span>}
            <div className="kres-who"><Icon d={I.user} size={18} /><b>{flash.who}</b><span>{flash.text}</span></div>
            {/* chưa đăng ký: bếp xác nhận Lấy bánh (tính là không đăng ký mà lấy) hoặc Không nhận */}
            {flash.ask && <div className="kres-ask">
              <button className="btn kask-take" onClick={walkTake} disabled={walkBusy}>
                <span className="kask-img"><FoodArt item={m.banh} /></span>{walkBusy ? 'Đang ghi…' : 'Lấy bánh'}</button>
              <button className="btn kask-no" onClick={walkSkip} disabled={walkBusy}><Icon d={I.x} size={20} w={3} />Không nhận</button>
            </div>}
          </div>
        </section>
      : <section className="kres idle">
          <div className="kres-two">
            <div className="kres-opt main"><div className="kres-img"><FoodArt item={m.main} big /></div><b>MÓN CHÍNH</b><span>{m.main.name}</span></div>
            <div className="kres-opt banh"><div className="kres-img"><FoodArt item={m.banh} big /></div><b>BÁNH NGỌT</b><span>{m.banh.name}</span></div>
          </div>
          <p className="kres-hint">Quét thẻ → món người đó đăng ký hiện to ở đây</p>
        </section>}
    {hero && <div className="kwait-call"><Icon d={I.clock} size={16} />{hero === cur ? 'Đang phát' : 'Sắp phát'} đợt <b>{hero.time}–{hero.end}</b> · {hero.shiftName} · {otsText(hero.ots)}</div>}

    {voiceSupported && <div className={'kvoice' + (vOpen ? ' open' : '')}>
      <div className="kvoice-bar">
        <button className={'btn sm kv-toggle' + (vc.on ? ' on' : '')} aria-pressed={vc.on} onClick={() => setV({ on: !vc.on })}>
          <Icon d={vc.on ? I.sound : I.mute} size={18} />{vc.on ? 'Giọng đọc: bật' : 'Giọng đọc: tắt'}</button>
        <span className="kv-sum">{SAY_MODES.find(([k]) => k === vc.say)?.[1]}
          {vc.say !== 'chime' && ` · ${voices.find((v) => v.id === vc.voiceId)?.name || viVoices[0]?.name || 'giọng mặc định'}`}</span>
        <button className="btn sm" onClick={() => announce('ok', vc.say === 'name-dish' ? 'Trần Thị Bình, món chính' : 'món chính', { ...vc, on: true })}>
          <Icon d={I.sound} size={16} />Nghe thử</button>
        <button className="btn sm" aria-expanded={vOpen} onClick={() => setVOpen(!vOpen)}>Cài đặt<Icon d={vOpen ? I.up : I.down} size={16} /></button>
      </div>
      {vOpen && <div className="kvoice-set">
        <label>Đọc gì
          <select value={vc.say} onChange={(e) => { setV({ say: e.target.value }); blur(e); }}>
            {SAY_MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>Giọng
          <select value={vc.voiceId} onChange={(e) => { setV({ voiceId: e.target.value }); blur(e); }}>
            <option value="">Tự chọn giọng tiếng Việt</option>
            {voices.map((v) => <option key={v.id} value={v.id}>{v.vi ? '★ ' : ''}{v.name} ({v.lang}{v.local ? '' : ' · online'})</option>)}
          </select></label>
        <label>Tốc độ {vc.rate.toFixed(1)}×
          <input type="range" min="0.6" max="1.6" step="0.1" value={vc.rate} onChange={(e) => setV({ rate: Number(e.target.value) })} onPointerUp={blur} /></label>
        <label>Âm lượng {Math.round(vc.volume * 100)}%
          <input type="range" min="0.1" max="1" step="0.1" value={vc.volume} onChange={(e) => setV({ volume: Number(e.target.value) })} onPointerUp={blur} /></label>
        <label className="kv-check"><input type="checkbox" checked={vc.chime} onChange={(e) => { setV({ chime: e.target.checked }); blur(e); }} />Âm báo trước khi đọc</label>
        <p className="kv-diag">
          Thiết bị này: <b>{voices.length}</b> giọng, <b>{viVoices.length}</b> tiếng Việt
          {' · '}Đã đọc: <b>{voiceDiag.spoke}</b> lần
          {voiceDiag.lastVoice && <> · Giọng vừa dùng: <b>{voiceDiag.lastVoice}</b></>}
          {voiceDiag.lastError && <> · <span className="bad">Lỗi: {voiceDiag.lastError === 'not-allowed'
            ? 'trình duyệt chặn (chạm vào màn hình 1 lần rồi thử lại)'
            : voiceDiag.lastError === 'synthesis-failed' || voiceDiag.lastError === 'language-unavailable' || voiceDiag.lastError === 'voice-unavailable'
              ? `${voiceDiag.lastError} — máy chưa có giọng đọc phù hợp`
              : voiceDiag.lastError}</span></>}
        </p>
        {!voices.length && <p className="kv-warn"><Icon d={I.alert} size={16} />Trình duyệt trên thiết bị này không có giọng đọc nào. Trên điện thoại Android: cài "Dịch vụ nhận dạng & tổng hợp lời nói của Google" và tải dữ liệu giọng Tiếng Việt trong Cài đặt → Chuyển văn bản thành giọng nói. Trên iPhone: Cài đặt → Trợ năng → Nội dung được đọc → Giọng nói → Tiếng Việt.</p>}
        {!!voices.length && !viVoices.length && <p className="kv-warn"><Icon d={I.alert} size={16} />Máy này chưa có giọng tiếng Việt — sẽ đọc bằng giọng khác (sai dấu). Cài gói ngôn ngữ Tiếng Việt (có Speech) trong Windows, hoặc dùng Edge để có giọng "Online".</p>}
      </div>}
    </div>}

    {demo}
    {popLayer}
  </>;

  /* ================= 2. MÀN THỐNG KÊ ================= */
  return <>
    {head}

    <div className="kstats2">
      <div className="kst total">
        <span className="kst-ic"><Icon d={I.pot} size={30} /></span>
        <div><b>{items.length}</b><small>Tổng suất hôm nay</small></div>
      </div>
      <div className="kst main">
        <span className="kst-img"><FoodArt item={m.main} /></span>
        <div><b>{nMain}</b><small>Món chính</small><em>{m.main.name}</em></div>
      </div>
      <div className="kst banh">
        <span className="kst-img"><FoodArt item={m.banh} /></span>
        <div><b>{items.length - nMain}</b><small>Bánh ngọt</small><em>{m.banh.name}</em></div>
      </div>
      <div className="kst done">
        <span className="kst-ic"><Icon d={I.check} size={30} w={3} /></span>
        <div><b>{doneAll}<span>/{items.length}</span></b><small>Đã phát · còn {items.length - doneAll}</small>
          <div className="kbar sm"><i style={{ width: (items.length ? (doneAll / items.length) * 100 : 0) + '%' }} /></div></div>
      </div>
    </div>

    {hero && <section className={'khero' + (hero === cur ? '' : ' soon')}>
      <div className="khero-top">
        <span className="kbadge">{hero === cur ? 'Đang phát' : `Sắp phát · ${fmtDur(hero.t - nowM)} nữa`}</span>
        <h2>Đợt {hero.time}–{hero.end} · {hero.shiftName} · {otsText(hero.ots)}</h2>
        <Timing t={hero.timing} />
      </div>
      <div className="khero-mini">
        <span>{m.main.name} <b>{hero.nMain}</b></span>
        <span>Bánh ngọt <b>{hero.nBanh}</b></span>
        <span>Đã phát <b>{hero.done}/{hero.total}</b></span>
        <span className="r">Còn <b>{hero.remain}</b></span>
        <div className="kbar sm"><i style={{ width: (hero.total ? (hero.done / hero.total) * 100 : 0) + '%' }} /></div>
      </div>
      {next
        ? <div className="khero-next"><Icon d={I.pot} size={18} />Chuẩn bị đợt kế: <b>{next.time}–{next.end} · {next.shiftName} {otsText(next.ots)}</b> — {next.nMain} {m.main.name} · {next.nBanh} bánh ngọt ({fmtDur(next.t - nowM)} nữa)</div>
        : <div className="khero-next"><Icon d={I.check} size={18} />Đây là đợt cuối có đăng ký hôm nay</div>}
    </section>}
    {!hero && <div className="flash idle2"><Icon d={I.check} size={24} />Đã phát hết các đợt hôm nay</div>}

    {demo}

    <div className="ksubbar">
      <h3 className="ksub">Các đợt phát hôm nay</h3>
      <div className="seg" role="group" aria-label="Sắp xếp các đợt">
        <button aria-pressed={mode === 'time'} onClick={() => changeMode('time')}><Icon d={I.clock} size={14} />Theo khung giờ</button>
        <button aria-pressed={mode === 'flex'} onClick={() => changeMode('flex')}><Icon d={I.scan} size={14} />Linh động</button>
      </div>
    </div>
    <div className="kslots">
      {(mode === 'flex'
        ? [...slots].sort((a, b) => {   // đợt vừa quét lên đầu, còn lại theo giờ
            const ia = recent.indexOf(a.key), ib = recent.indexOf(b.key);
            return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.t - b.t;
          })
        : slots).map((s) => {
        const isOpen = open === s.key && s.total > 0;
        const wait = s.list.filter((x) => !x.pickedAt).sort((a, b) => a.code.localeCompare(b.code));
        const got = s.list.filter((x) => x.pickedAt).sort((a, b) => b.pickedAt.localeCompare(a.pickedAt));
        const Row = ({ x }) => (
          <div className={'krow' + (flash?.picked && flash.code === x.code ? ' new' : '')}>
            <span className="code">{x.code}</span><span className="nm">{x.name}</span>
            <span className="tags">
              {x.group !== 'HC' && <span className="tag sh">{x.shift}</span>}
              <span className={'tag' + (x.choice === 'banh' ? ' banh' : '')}>{x.choice === 'banh' ? 'Bánh ngọt' : m.main.name}</span>
              {x.pickedAt && <span className="tag ok">{x.pickedAt}</span>}
            </span>
          </div>);
        const isHit = hit?.key === s.key;
        return <div key={s.key + (isHit ? '#' + hit.n : '')} id={'slot-' + s.key} className={'kslot ' + tone(s) + (isHit ? ' hit' : '')}>
          <button className="kslot-row" onClick={() => setOpen(isOpen ? null : s.key)} aria-expanded={isOpen} disabled={!s.total}>
            <div className="kslot-time"><b>{s.time}<i>–{s.end}</i></b><small>{slotLabel(s)}</small></div>
            <div className="kslot-who"><div><b>{s.shiftName} · {otsText(s.ots)}</b><Timing t={s.timing} /></div>
              <small>{s.total ? `${m.main.name} ${s.nMain} · Bánh ngọt ${s.nBanh}` : '—'}</small></div>
            <div className="kslot-prog"><div className="kbar sm"><i style={{ width: (s.total ? (s.done / s.total) * 100 : 0) + '%' }} /></div>
              <small>{s.done}/{s.total} đã phát</small></div>
            {s.total > 0 && <span className={'kchev' + (isOpen ? ' on' : '')}><Icon d={I.down} size={18} /></span>}
          </button>
          {isOpen && <div className="kcols kslot-cols">
            <section className="kcol w"><h3>Chưa nhận<span>{wait.length}</span></h3>
              <div className="klist">{wait.length ? wait.map((x) => <Row key={x.code} x={x} />) : <div className="empty">Đã phát hết đợt này</div>}</div></section>
            <section className="kcol d"><h3>Đã nhận<span>{got.length}</span></h3>
              <div className="klist">{got.length ? got.map((x) => <Row key={x.code} x={x} />) : <div className="empty">Chưa có ai nhận</div>}</div></section>
          </div>}
        </div>;
      })}
    </div>
    <div className="klegend"><Timing t="after" /> Ca B1, A1, HC <Timing t="before" /> Ca B2 (làm đêm) · Chỉ phát trong khung giờ ăn · Bấm vào đợt để xem danh sách{mode === 'flex' && ' · Đợt vừa quét được đưa lên đầu'}</div>

    {popLayer}
  </>;
}
