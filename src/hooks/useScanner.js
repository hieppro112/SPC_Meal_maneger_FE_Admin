import { useEffect, useRef } from 'react';

/** Khoảng cách tối đa giữa 2 phím của máy quét (ms). Gõ tay chậm hơn mức này → bị bỏ. */
export const SCAN_MAX_GAP = 50;
/** MSNV tối thiểu bao nhiêu ký tự */
const MIN_LEN = 4;
/** Không có Enter sau bao lâu thì coi như lần quét hỏng (ms) */
const IDLE_RESET = 300;

/** Chỉ bỏ qua các ô cho phép gõ thật (ô tên món của IT...). Ô MSNV là readOnly nên vẫn được bắt. */
const isEditable = (t) => !!t && (t.isContentEditable ||
  !!t.matches?.('input:not([readonly]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button]):not([type=submit]),textarea,select'));

/**
 * Nhận mã từ đầu đọc mã vạch (giả lập bàn phím): chuỗi phím rất nhanh (≤ SCAN_MAX_GAP ms/phím) + Enter.
 * Gõ tay bằng bàn phím sẽ bị bỏ qua → chỉ máy quét mới nhập được MSNV.
 *  - onScan(code): quét xong (đã nhận Enter)
 *  - onProgress(partial): đang nhận mã ('' = hủy/kết thúc) — để hiện số đang đọc lên màn hình
 */
export default function useScanner(onScan, onProgress) {
  const cb = useRef(onScan);
  const pr = useRef(onProgress);
  cb.current = onScan;
  pr.current = onProgress;
  useEffect(() => {
    let buf = '', last = 0, idle = 0;
    const report = (v) => pr.current && pr.current(v);
    const reset = () => { if (buf.length > 1) report(''); buf = ''; };
    const h = (e) => {
      if (isEditable(e.target) || e.ctrlKey || e.altKey || e.metaKey) return;
      const now = Date.now();
      if (now - last > SCAN_MAX_GAP) reset();
      last = now;
      clearTimeout(idle);
      if (e.key === 'Enter') {
        const code = buf;
        buf = '';
        if (code.length >= MIN_LEN) { e.preventDefault(); cb.current(code); }   // chặn Enter bấm nhầm nút đang focus
        else if (code.length > 1) report('');
        return;
      }
      if (/^[0-9A-Za-z]$/.test(e.key)) {
        buf += e.key;
        if (buf.length > 1) report(buf);          // từ phím thứ 2 (đã đủ nhanh) mới hiện
        idle = setTimeout(reset, IDLE_RESET);
      }
    };
    window.addEventListener('keydown', h, true);
    return () => { window.removeEventListener('keydown', h, true); clearTimeout(idle); };
  }, []);
}
