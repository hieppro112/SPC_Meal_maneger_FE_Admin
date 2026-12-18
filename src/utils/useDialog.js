import { useEffect } from 'react';

/** Hộp thoại phủ màn hình: Esc chỉ đóng hộp này (không đóng luôn hộp phía sau) · mở: khóa cuộn trang · đóng: trả con trỏ bàn phím về chỗ cũ */
export function useDialog(box, onClose) {
  useEffect(() => {
    const from = document.activeElement, old = document.body.style.overflow;
    const esc = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', esc, true);
    box.current?.focus({ preventScroll: true });
    return () => { window.removeEventListener('keydown', esc, true); document.body.style.overflow = old; if (from?.isConnected) from.focus({ preventScroll: true }); };
  }, [box, onClose]);
}
