/**
 * GIỌNG ĐỌC + ÂM BÁO cho màn bếp (chạy hoàn toàn trên trình duyệt, không gửi dữ liệu ra ngoài
 * trừ khi người dùng chọn giọng "Online" của Edge/Chrome — các giọng đó do trình duyệt gửi chữ lên máy chủ của hãng).
 *  - speak(): Web Speech API (speechSynthesis). Quét người mới thì cắt câu đang đọc dở.
 *  - chime(): âm báo tạo bằng Web Audio (không cần file âm thanh).
 */

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
export const voiceSupported = !!synth;

/** Danh sách giọng, tiếng Việt lên đầu. Trình duyệt nạp giọng bất đồng bộ nên phải chờ sự kiện voiceschanged. */
export function loadVoices() {
  if (!synth) return Promise.resolve([]);
  const pick = () => synth.getVoices()
    .map((v) => ({ id: v.voiceURI, name: v.name, lang: v.lang, local: v.localService, vi: /^vi/i.test(v.lang) }))
    .sort((a, b) => b.vi - a.vi || a.name.localeCompare(b.name));
  const now = pick();
  if (now.length) return Promise.resolve(now);
  return new Promise((res) => {
    const done = () => { synth.removeEventListener('voiceschanged', done); res(pick()); };
    synth.addEventListener('voiceschanged', done);
    setTimeout(done, 1500);   // một số trình duyệt không bắn sự kiện
  });
}

/** Trạng thái để hiện ở phần chẩn đoán */
export const voiceDiag = { lastError: '', lastVoice: '', spoke: 0, unlocked: false };
let current = null;   // giữ tham chiếu: Chrome có lỗi tự hủy câu đang đọc nếu utterance bị thu gom bộ nhớ

function pickVoice(voiceId) {
  const all = synth.getVoices();
  return all.find((x) => x.voiceURI === voiceId)          // giọng đã chọn (có thể không tồn tại trên máy khác)
    || all.find((x) => /^vi/i.test(x.lang))              // giọng tiếng Việt bất kỳ
    || all.find((x) => x.default) || all[0] || null;     // không có tiếng Việt: dùng giọng mặc định để vẫn có tiếng
}

function doSpeak(text, voiceId, rate, volume) {
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice(voiceId);
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'vi-VN';
  u.rate = rate; u.volume = volume;
  u.onstart = () => { voiceDiag.spoke++; voiceDiag.lastError = ''; };
  u.onerror = (e) => { if (e.error !== 'interrupted' && e.error !== 'canceled') voiceDiag.lastError = e.error || 'lỗi'; };
  voiceDiag.lastVoice = v ? `${v.name} (${v.lang})` : 'không có giọng nào';
  current = u;
  synth.resume();   // Chrome đôi khi kẹt ở trạng thái paused
  synth.speak(u);
}

/** Đọc 1 câu. opts: { voiceId, rate, volume } */
export function speak(text, { voiceId, rate = 1, volume = 1 } = {}) {
  if (!synth || !text) return;
  if (synth.speaking || synth.pending) {
    // quét liên tục: bỏ câu cũ. Gọi speak() ngay sau cancel() hay bị nuốt mất trên Android/Chrome → chờ một nhịp
    synth.cancel();
    setTimeout(() => doSpeak(text, voiceId, rate, volume), 80);
  } else doSpeak(text, voiceId, rate, volume);
}

/**
 * Mở khóa giọng đọc: iOS/Android chỉ cho đọc nếu lần đọc ĐẦU TIÊN được gọi trực tiếp trong một thao tác chạm/bấm.
 * Gắn 1 lần; lần chạm đầu tiên trên trang sẽ đọc một câu rỗng (không nghe thấy) để mở khóa.
 */
export function unlockOnFirstTouch() {
  if (!synth || voiceDiag.unlocked) return;
  const go = () => {
    if (voiceDiag.unlocked) return;
    voiceDiag.unlocked = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch { /* bỏ qua */ }
    ['pointerdown', 'keydown', 'touchend'].forEach((ev) => window.removeEventListener(ev, go, true));
  };
  ['pointerdown', 'keydown', 'touchend'].forEach((ev) => window.addEventListener(ev, go, true));
}

let ctx = null;
/** 1 tiếng: tần số f, kiểu sóng, lúc at (giây), dài len, âm lượng peak */
function tone(f, type, at, len, peak) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak + 0.0001, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + len + 0.05);
}

/**
 * Âm báo:
 *  - ok (được nhận)            → "TING TING": 2 tiếng chuông cao, ngân
 *  - no / warn / bad (không nhận được: đã nhận rồi, không đăng ký) → "TẸT TẸT": 2 tiếng rè trầm, cụt
 * Trả về số ms nên chờ trước khi đọc.
 */
export function chime(kind = 'ok', volume = 1) {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    if (kind === 'ok') {
      [0, 0.2].forEach((at) => {
        tone(1568, 'sine', at, 0.42, 0.3 * volume);       // nốt chính (G6)
        tone(3136, 'sine', at, 0.2, 0.08 * volume);       // bồi âm cho tiếng "ting" sáng
      });
      return 620;
    }
    [0, 0.22].forEach((at) => {
      tone(140, 'square', at, 0.15, 0.16 * volume);
      tone(147, 'sawtooth', at, 0.15, 0.1 * volume);     // lệch nhẹ → tiếng rè "tẹt"
    });
    return 480;
  } catch { return 0; }
}

unlockOnFirstTouch();   // gắn ngay khi tải app (kể cả lần bấm ở màn đăng nhập)

/** Tên gọi: chữ cuối của họ tên ("Trần Thị Bình" → "Bình") */
export const callName = (full = '') => full.trim().split(/\s+/).pop() || '';

/** Cài đặt giọng đọc, lưu trên trình duyệt */
const KEY = 'kitchen-voice';
export const DEFAULT_VOICE = { on: true, chime: true, voiceId: '', rate: 1, volume: 1, say: 'name-dish' };
export const loadVoiceCfg = () => { try { return { ...DEFAULT_VOICE, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { ...DEFAULT_VOICE }; } };
export const saveVoiceCfg = (c) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* bỏ qua */ } };
