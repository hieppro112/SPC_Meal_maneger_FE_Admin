import { Icon, I } from './Icon';
import { MEAL_SLOTS, SHIFT_GROUPS, groupOf } from '../data/mockData';

export const ORDER = Object.keys(SHIFT_GROUPS);   // thứ tự ca: B1, A1, HC, B2
export const TIMING = { after: 'ăn sau ca', before: 'ăn trước ca' };
/** Số giờ OT kiểu Việt Nam: 1.25 → "1,25" */
export const otText = (h) => String(h).replace('.', ',');

/** Các khung giờ ăn của 1 nhóm ca, theo giờ; cùng khung giờ (vd HC OT 1h / 2h đều 18:00–18:30) → gộp 1 khung, ots = các mức OT */
export const slotsOf = (g) => {
  const out = [];
  MEAL_SLOTS.filter((s) => s.group === g).sort((a, b) => a.time.localeCompare(b.time) || a.ot - b.ot)
    .forEach((s) => { const w = out.find((x) => x.time === s.time && x.end === s.end); if (w) w.ots.push(s.ot); else out.push({ ...s, ots: [s.ot] }); });
  return out;
};

/**
 * Dòng ghi chú GIỜ ĂN theo ca + số giờ OT. Lấy thẳng từ MEAL_SLOTS / SHIFT_GROUPS: bếp đổi giờ thì chỉ sửa ở mockData (BE: danh mục đợt ăn).
 *  shift = mã ca (A1, HC…) → chỉ nhóm ca của người đó (màn nhân viên) · bỏ trống → mọi nhóm ca (màn đăng ký cho nhóm)
 *  name  = tên hiện trước giờ (mặc định tên nhóm ca, vd. "Ca A1, B1")
 */
export default function MealTimes({ shift, name }) {
  const groups = shift ? [groupOf(shift)] : ORDER;
  return <span className="mt-line"><Icon d={I.fork} size={14} />Giờ ăn{shift ? '' : ':'}
    {groups.map((g, i) => {
      const slots = slotsOf(g);
      return <span key={g} className="mt-grp">{i > 0 && <i>·</i>}<b>{shift ? name || SHIFT_GROUPS[g].name : SHIFT_GROUPS[g].name}{shift && ':'}</b>
        {slots.map((s, n) => <span key={s.time}>{n > 0 && ' / '}<em>{s.time}–{s.end}</em> (OT {s.ots.map(otText).join(' / ')}h)</span>)}
        <small>{TIMING[slots[0]?.timing] || ''}</small></span>;
    })}
  </span>;
}
