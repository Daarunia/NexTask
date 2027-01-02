import path from 'node:path'
import { mergeConfig, type UserConfig } from 'vite'
import rendererConfig from './vite.config.ts'
import packageJson from './package.json' with { type: 'json' }

/**
 * App Android (src/mobile) : réglages du renderer (plugins, alias, découpage),
 * avec son point d'entrée et sa sortie, embarquée dans l'APK par Capacitor.
 */
export default mergeConfig<UserConfig, UserConfig>(rendererConfig, {
  root: path.join(import.meta.dirname, 'src', 'mobile'),
  define: { __APP_VERSION__: JSON.stringify(packageJson.version) },
  server: { port: 8090 },
  preview: { port: 8091 },
  build: {
    outDir: path.join(import.meta.dirname, 'build', 'mobile'),
    // Attente des ponts en tête de main.ts ; WebView d'Android à jour par le Play Store
    target: 'chrome111',
  },
})
