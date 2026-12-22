/** Biểu tượng sắp xếp, nằm ngay sau tên cột. dir: -1 lớn → nhỏ (▼ sáng) · 1 nhỏ → lớn (▲ sáng) · 0 chưa xếp theo cột này (mờ) */
export default function SortIcon({ dir = 0 }) {
  return <svg className="tt-ic" width="9" height="13" viewBox="0 0 9 13" aria-hidden="true">
    <path className={dir > 0 ? 'on' : undefined} d="M4.5 0.5L8.5 5.2H0.5z" /><path className={dir < 0 ? 'on' : undefined} d="M4.5 12.5L0.5 7.8H8.5z" /></svg>;
}
