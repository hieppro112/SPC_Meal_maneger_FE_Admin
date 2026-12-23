/**
 * Chuẩn bị ảnh món trước khi lưu (dùng chung cho nhập Excel và nút "Đổi ảnh").
 *  - Giữ NGUYÊN kích thước gốc; chỉ thu lại khi cạnh dài quá PHOTO_MAX. Không bao giờ phóng to.
 *  - WebP chất lượng rất cao (trình duyệt không ghi được WebP → JPEG): gần như không khác ảnh gốc mà nhẹ hơn PNG nhiều lần.
 *  - Ảnh nằm thẳng trong dữ liệu thực đơn gửi về mỗi màn → quá MAX_CHARS thì hạ dần chất lượng.
 */
export const PHOTO_MAX = 1280;
const QUALITIES = [0.95, 0.9, 0.85, 0.78];
const MAX_CHARS = 400_000;   // ~300 KB ảnh

/** Blob / File ảnh → data URL. Trình duyệt không đọc được (vd ảnh EMF) → ném lỗi */
export async function toPhoto(blob) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, PHOTO_MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // ảnh PNG nền trong → nền trắng
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  let out = '';
  for (const q of QUALITIES) {
    out = c.toDataURL('image/webp', q);
    if (!out.startsWith('data:image/webp')) out = c.toDataURL('image/jpeg', q);
    if (out.length <= MAX_CHARS) break;
  }
  return out;
}

/** Kích thước thật của ảnh → số điểm ảnh (0 nếu không đọc được) */
export const pixelsOf = (src) => new Promise((res) => {
  if (!src) return res(0);
  const im = new Image();
  im.onload = () => res(im.naturalWidth * im.naturalHeight);
  im.onerror = () => res(0);
  im.src = src;
});
