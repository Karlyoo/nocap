// filepath: /home/karl/Documents/GitHub/capstone-course-project/live-mvp/frontend/vite.config.js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    // 使用 'all' 來允許所有來源的連線，這是最簡單且有效的設定
    allowedHosts: 'all',
    proxy: {
      '/rooms': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:8080',
        ws: true,
      },
    },
  },
})