import { createMealImgHandler } from './public/serve.mjs';

/**
 * Ảnh món ăn khi chạy npm run dev / npm run preview: dùng chung code với public/serve.mjs
 * (serve.mjs được copy vào dist để chạy bản build trên server: node serve.mjs).
 * Thư mục ảnh mặc định \\192.168.122.2\Soft F2\Application\HIEPTEST\meal_img, đổi bằng biến môi trường MEAL_IMG_DIR.
 */
export default function mealImg() {
  const handler = createMealImgHandler();
  return {
    name: 'meal-img',
    configureServer(server) { server.middlewares.use(handler); },
    configurePreviewServer(server) { server.middlewares.use(handler); },
  };
}
