import { execFileSync } from 'node:child_process'
import path from 'node:path'
import type { ServerOptions, ViteDevServer } from 'vite'
import compile from './private/tsc.ts'
import { ROOT } from './private/paths.ts'
import { requestedEdition, writeEdition } from './private/edition.ts'

/**
 * Compilation du main, dans l'édition demandée par NEXTASK_EDITION (locale par défaut)
 */
export async function compileMain() {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build.ts')], {
    stdio: 'inherit',
  })
  await compile(path.join(ROOT, 'src', 'main'))
  writeEdition(requestedEdition([]))
}

/**
 * Arguments d'exécution d'Electron
 */
export function electronArgs(rendererPort: number, extraArgs: string[] = []): string[] {
  return [path.join(ROOT, 'build', 'main', 'main.js'), String(rendererPort), ...extraArgs]
}

/**
 * Démarrage du front
 *
 * @param server Options du serveur, par-dessus celles de vite.config.ts
 */
export async function startRenderer(server: ServerOptions = {}): Promise<ViteDevServer> {
  // Import à la demande : les fixtures des tests importent ce module sans démarrer
  // Vite, chaque worker chargerait sinon Vite et rolldown pour rien
  const { createServer } = await import('vite')
  const viteServer = await createServer({
    configFile: path.join(ROOT, 'vite.config.ts'),
    mode: 'development',
    server,
  })
  return viteServer.listen()
}
