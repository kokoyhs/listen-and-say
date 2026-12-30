import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { captions } from './captions-plugin.ts'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/listen-and-say/' : '/', // GitHub Pages 주소에 맞춘다
  plugins: [react(), captions()],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@huggingface/transformers'] }, // 워커에서 쓰는 wasm 경로가 바뀌지 않게 둔다
}))
