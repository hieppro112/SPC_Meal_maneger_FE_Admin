import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import mealImg from './vite-plugin-meal-img.js';

export default defineConfig({
  plugins: [react(), mealImg()],   // mealImg: ảnh món từ \\192.168.122.2\Soft F2\Application\HIEPTEST\meal_img (đổi bằng MEAL_IMG_DIR)
  server: { port: 5174 },
});
