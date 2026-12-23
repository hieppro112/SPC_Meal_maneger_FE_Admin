/**
 * Cùng ca + cùng giờ ăn (vd. Ca HC OT 1h và 2h đều ăn 18:00) → chỉ tính là 1 đợt ăn.
 * Dùng chung cho các màn thống kê và màn bếp.
 */
const slotId = (s) => `${s.shiftName}|${s.time}|${s.end}`;

/** Gộp các đợt cùng ca cùng giờ. sum = tên các cột số cần cộng dồn. Mỗi đợt có thêm ots = các mức OT của đợt đó */
export function groupSlots(slots, sum = []) {
  const map = new Map();
  slots.forEach((s) => {
    const x = map.get(slotId(s));
    if (!x) { map.set(slotId(s), { ...s, ots: [s.ot] }); return; }
    x.ots.push(s.ot);
    sum.forEach((k) => { x[k] += s[k]; });
  });
  return [...map.values()];
}

/** Báo cáo (api.getReport): gộp slots[] và trỏ meals[].slot về đợt đã gộp */
export function mergeReport(rep) {
  const slots = groupSlots(rep.slots), keyOfId = new Map(slots.map((s) => [slotId(s), s.key]));
  const keyTo = Object.fromEntries(rep.slots.map((s) => [s.key, keyOfId.get(slotId(s))]));
  return { ...rep, slots, people: rep.people.map((p) => ({ ...p, meals: p.meals.map((m) => ({ ...m, slot: keyTo[m.slot] ?? m.slot })) })) };
}

/** [1, 2] → "OT 1 / 2h" */
export const otsText = (ots) => `OT ${ots.map((h) => String(h).replace('.', ',')).join(' / ')}h`;
