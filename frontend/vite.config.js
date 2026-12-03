import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    server: {
      // En développement, le manifeste d'installation (nom et logo de l'établissement)
      // est produit par l'API, comme en production (Vercel, nginx).
      proxy: { '/manifest.webmanifest': env.VITE_API_URL || 'http://localhost:5000' },
    },
    // Tests du frontend : npm test (Vitest, navigateur simulé jsdom)
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.js',
      include: ['src/**/*.test.{js,jsx}'],
    },
  }
})
