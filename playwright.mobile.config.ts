import { defineConfig, devices } from '@playwright/test'
import {
  MOBILE_APP,
  MOBILE_APP_PORT,
  MOBILE_TOKEN,
  MOBILE_WORKERS,
  mobileApi,
  mobileApiPort,
} from './tests/mobile/fixtures'

const isCI = !!process.env.CI

/**
 * Tests de l'app Android (src/mobile) dans Chromium, à la taille d'un téléphone
 * et au toucher, contre le serveur autonome lancé sous Node avec ses routes de
 * test. Les plugins Capacitor y tournent sur leur version web : ce qui est
 * propre à Android (Keystore, alarmes, bouton retour) se vérifie sur un appareil.
 */
export default defineConfig({
  testDir: './tests/mobile',
  timeout: 30000,
  reporter: isCI ? [['list'], ['github']] : 'list',
  retries: isCI ? 1 : 0,
  // Un serveur par worker, remis à zéro avant chaque test
  workers: MOBILE_WORKERS,
  fullyParallel: true,
  // L'éditeur Markdown se charge à la première ouverture d'une tâche, lentement sur une machine chargée
  expect: { timeout: 10000 },
  outputDir: 'test-results/mobile',
  use: {
    actionTimeout: 10000,
    ...devices['Pixel 7'],
    // Navigateur déjà installé, à la place du Chromium téléchargé par Playwright
    launchOptions: { executablePath: process.env.NEXTASK_CHROMIUM || undefined },
    viewport: { width: 390, height: 844 },
    baseURL: MOBILE_APP,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    colorScheme: 'dark',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    ...Array.from({ length: MOBILE_WORKERS }, (_, worker) => ({
      command: 'node build/server/main.js',
      url: `${mobileApi(worker)}/health`,
      reuseExistingServer: false,
      env: {
        NEXTASK_TOKEN: MOBILE_TOKEN,
        NEXTASK_DATA_DIR: `test-results/mobile-data-${worker}`,
        NEXTASK_CORS_ORIGINS: MOBILE_APP,
        NEXTASK_LOCALE: 'fr',
        NEXTASK_TEST: '1',
        HOST: '127.0.0.1',
        PORT: String(mobileApiPort(worker)),
      },
    })),
    {
      command: `npx vite preview --config vite.mobile.config.ts --port ${MOBILE_APP_PORT} --strictPort`,
      url: MOBILE_APP,
      reuseExistingServer: false,
    },
  ],
})
