import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// mode "pages": demo tanpa server untuk GitHub Pages, data tersimpan di browser
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  server: { proxy: { '/api': 'http://localhost:8080' } },
  build: { outDir: mode === 'pages' ? 'dist-pages' : 'dist', chunkSizeWarningLimit: 800 },
}))
