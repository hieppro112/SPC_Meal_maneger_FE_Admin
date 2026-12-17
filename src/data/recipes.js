/**
 * ĐỊNH LƯỢNG MẪU cho 1 suất (hard-code cho bản demo — sau này bếp tự khai báo, BE lưu theo món trong kho).
 * Mỗi dòng: [tên nguyên liệu, số lượng / 1 suất, đơn vị, nhóm]
 * Đơn vị: g → hiện kg · ml → hiện lít · cái / quả / bộ → số nguyên (làm tròn lên).
 */
export const GROUPS = [
  ['meat', 'Thịt, cá, hải sản, trứng'],
  ['veg', 'Rau, củ, trái cây'],
  ['carb', 'Gạo, bún, phở, mì'],
  ['spice', 'Gia vị, nước chấm'],
  ['bakery', 'Bánh'],
  ['pack', 'Hộp, muỗng, khăn giấy'],
];

const RICE = ['Gạo', 120, 'g', 'carb'];
export const RECIPES = {
  'Cơm gà xối mỡ': [RICE, ['Đùi gà', 1, 'cái', 'meat'], ['Dưa leo', 30, 'g', 'veg'], ['Cà chua', 20, 'g', 'veg'], ['Dầu ăn', 20, 'ml', 'spice'], ['Nước mắm', 10, 'ml', 'spice']],
  'Bún bò Huế': [['Bún tươi', 200, 'g', 'carb'], ['Bắp bò', 80, 'g', 'meat'], ['Giò heo', 80, 'g', 'meat'], ['Chả cua', 20, 'g', 'meat'], ['Sả', 10, 'g', 'veg'], ['Rau sống, giá', 50, 'g', 'veg'], ['Mắm ruốc', 5, 'g', 'spice']],
  'Cơm sườn nướng': [RICE, ['Sườn cốt lết', 150, 'g', 'meat'], ['Đồ chua', 30, 'g', 'veg'], ['Dưa leo', 30, 'g', 'veg'], ['Nước mắm', 15, 'ml', 'spice'], ['Mỡ hành', 10, 'g', 'spice']],
  'Phở bò tái': [['Bánh phở', 200, 'g', 'carb'], ['Thịt bò tái', 80, 'g', 'meat'], ['Xương bò', 150, 'g', 'meat'], ['Hành, rau thơm', 20, 'g', 'veg'], ['Giá', 40, 'g', 'veg'], ['Gia vị phở', 2, 'g', 'spice']],
  'Cơm cá kho tộ': [RICE, ['Cá basa', 150, 'g', 'meat'], ['Rau luộc', 80, 'g', 'veg'], ['Nước mắm', 15, 'ml', 'spice'], ['Đường', 10, 'g', 'spice']],
  'Hủ tiếu Nam Vang': [['Hủ tiếu khô', 90, 'g', 'carb'], ['Thịt heo nạc', 50, 'g', 'meat'], ['Tôm', 40, 'g', 'meat'], ['Gan heo', 20, 'g', 'meat'], ['Xương heo', 120, 'g', 'meat'], ['Hẹ, giá', 40, 'g', 'veg']],
  'Cơm thịt kho trứng': [RICE, ['Thịt ba chỉ', 120, 'g', 'meat'], ['Trứng vịt', 1, 'quả', 'meat'], ['Dưa cải', 30, 'g', 'veg'], ['Nước mắm', 15, 'ml', 'spice']],
  'Mì xào hải sản': [['Mì trứng', 120, 'g', 'carb'], ['Tôm', 40, 'g', 'meat'], ['Mực', 40, 'g', 'meat'], ['Cải ngọt', 60, 'g', 'veg'], ['Cà rốt', 20, 'g', 'veg'], ['Dầu hào', 10, 'ml', 'spice']],
  'Cơm chiên Dương Châu': [['Gạo', 130, 'g', 'carb'], ['Lạp xưởng', 30, 'g', 'meat'], ['Tôm', 30, 'g', 'meat'], ['Trứng gà', 1, 'quả', 'meat'], ['Đậu Hà Lan, cà rốt', 40, 'g', 'veg'], ['Dầu ăn', 15, 'ml', 'spice']],
  'Bún thịt nướng': [['Bún tươi', 180, 'g', 'carb'], ['Thịt nạc vai', 120, 'g', 'meat'], ['Chả giò', 1, 'cái', 'meat'], ['Rau sống, giá', 50, 'g', 'veg'], ['Đồ chua', 30, 'g', 'veg'], ['Đậu phộng', 10, 'g', 'spice'], ['Nước mắm', 20, 'ml', 'spice']],
  'Cơm bò lúc lắc': [RICE, ['Thăn bò', 120, 'g', 'meat'], ['Ớt chuông', 30, 'g', 'veg'], ['Hành tây', 30, 'g', 'veg'], ['Xà lách, cà chua', 40, 'g', 'veg'], ['Bơ', 5, 'g', 'spice']],
  'Bánh canh cua': [['Bánh canh', 200, 'g', 'carb'], ['Thịt cua', 40, 'g', 'meat'], ['Tôm', 30, 'g', 'meat'], ['Chả cá', 30, 'g', 'meat'], ['Xương heo', 120, 'g', 'meat'], ['Hành, ngò', 15, 'g', 'veg']],
  'Cơm tấm bì chả': [['Gạo tấm', 130, 'g', 'carb'], ['Sườn cốt lết', 120, 'g', 'meat'], ['Bì heo', 30, 'g', 'meat'], ['Chả trứng', 50, 'g', 'meat'], ['Đồ chua', 30, 'g', 'veg'], ['Nước mắm', 15, 'ml', 'spice']],
  'Miến gà': [['Miến', 70, 'g', 'carb'], ['Thịt gà', 100, 'g', 'meat'], ['Xương gà', 100, 'g', 'meat'], ['Nấm mèo', 10, 'g', 'veg'], ['Hành, ngò', 15, 'g', 'veg']],
  'Bánh ngọt': [['Bánh ngọt', 1, 'cái', 'bakery']],
};
/** Vật dụng theo suất: món chính cần hộp + muỗng đũa, mọi suất có khăn giấy */
export const PACK_MAIN = [['Hộp đựng / tô', 1, 'cái', 'pack'], ['Muỗng, đũa', 1, 'bộ', 'pack']];
export const PACK_ALL = [['Khăn giấy', 1, 'cái', 'pack']];

/** Đổi số lượng sang đơn vị dễ đọc: 12500 g → "12,5 kg" */
export function fmtQty(q, unit) {
  const n = (v, d) => v.toLocaleString('vi-VN', { maximumFractionDigits: d });
  if (unit === 'g') return q >= 1000 ? `${n(Math.ceil(q / 100) / 10, 1)} kg` : `${n(Math.ceil(q / 10) * 10, 0)} g`;
  if (unit === 'ml') return q >= 1000 ? `${n(Math.ceil(q / 100) / 10, 1)} lít` : `${n(Math.ceil(q / 10) * 10, 0)} ml`;
  return `${n(Math.ceil(q), 0)} ${unit}`;
}

/**
 * Tổng nguyên liệu cho nhiều ngày.
 * days: [{ date, menu: { main, banh }, main: số suất chính, banh: số suất bánh }]
 * extra: dự phòng (0.05 = +5%)
 * → { rows: [{ key, name, unit, group, qty, uses: ['T6 18/12 · Phở bò tái', …] }], missing: ['tên món chưa có định lượng'] }
 */
export function shoppingList(days, extra = 0, label = (d) => d.date) {
  const map = new Map(), missing = new Set();
  const add = (items, count, use) => items.forEach(([name, q, unit, group]) => {
    const key = name + '|' + unit;
    const r = map.get(key) || { key, name, unit, group, qty: 0, uses: [] };
    r.qty += q * count;
    if (!r.uses.includes(use)) r.uses.push(use);
    map.set(key, r);
  });
  days.forEach((d) => {
    const mainName = d.menu?.main?.name, banhName = d.menu?.banh?.name;
    if (d.main) {
      if (RECIPES[mainName]) add(RECIPES[mainName], d.main, `${label(d)} · ${mainName}`); else missing.add(mainName);
      add(PACK_MAIN, d.main, label(d));
    }
    if (d.banh) {
      if (RECIPES[banhName]) add(RECIPES[banhName], d.banh, `${label(d)} · ${banhName}`); else missing.add(banhName);
    }
    if (d.main + d.banh) add(PACK_ALL, d.main + d.banh, label(d));
  });
  const order = Object.fromEntries(GROUPS.map(([k], i) => [k, i]));
  const rows = [...map.values()].map((r) => ({ ...r, qty: r.qty * (1 + extra) }))
    .sort((a, b) => order[a.group] - order[b.group] || b.qty - a.qty);
  return { rows, missing: [...missing].filter(Boolean) };
}
