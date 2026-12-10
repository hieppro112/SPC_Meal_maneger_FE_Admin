import path from 'node:path';
import { createMealImgHandler, snapshotMealImg, DEFAULT_IMG_DIR } from './public/serve.mjs';

/**
 * Ảnh món ăn khi chạy npm run dev / npm run preview: dùng chung code với public/serve.mjs
 * (serve.mjs được copy vào dist để chạy bản build trên server: node serve.mjs).
 * Thư mục ảnh mặc định \\192.168.122.2\Soft F2\Application\HIEPTEST\meal_img, đổi bằng biến môi trường MEAL_IMG_DIR.
 */
export default function mealImg() {
  const handler = createMealImgHandler();
  let outDir = 'dist';
  return {
    name: 'meal-img',
    configureServer(server) { server.middlewares.use(handler); },
    configurePreviewServer(server) { server.middlewares.use(handler); },
    configResolved(c) { outDir = path.resolve(c.root, c.build.outDir); },
    /* npm run build: chép ảnh hiện có vào dist/meal-img → dist chạy được trên máy chủ tĩnh bất kỳ (demo) */
    async closeBundle() {
      if (process.env.MEAL_IMG_SNAPSHOT === '0') return;
      const r = await snapshotMealImg(process.env.MEAL_IMG_DIR || DEFAULT_IMG_DIR, path.join(outDir, 'meal-img'));
      if (r.error) this.warn(`Không đọc được thư mục ảnh ${r.dir} (${r.error.code || r.error.message}) → bản build dùng ảnh minh họa`);
      else console.log(`\n  Ảnh món: đã chép ${r.count} ảnh vào dist/meal-img`);
    },
  };
}
