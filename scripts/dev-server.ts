process.env.NODE_ENV = 'development'

import dotenv from 'dotenv'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import path from 'node:path'
import pc from 'picocolors'
import chokidar from 'chokidar'
import electron from 'electron'
import fs from 'node:fs'
import { EOL } from 'node:os'
import { startRenderer, compileMain, electronArgs } from './server-utils.ts'
import { ROOT } from './private/paths.ts'

// jcp --ignore-checks le fichier doit être ignoré par le pre-commit
let electronProcess: ChildProcessWithoutNullStreams | null = null
let electronProcessLocker = false
let rendererPort = 0

async function startElectron() {
  if (electronProcess) {
    return // single instance lock
  }

  try {
    await compileMain()
  } catch {
    console.log(pc.red('Could not start Electron because of the above TypeScript error(s).'))
    electronProcessLocker = false
    return
  }

  // Hors d'Electron, le module electron exporte le chemin de son exécutable
  electronProcess = spawn(electron as unknown as string, electronArgs(rendererPort))
  electronProcessLocker = false

  electronProcess.stdout.on('data', (data: Buffer) => {
    if (data.toString() === EOL) return
    process.stdout.write(pc.blue('[electron] ') + pc.white(data.toString()))
  })

  electronProcess.stderr.on('data', (data: Buffer) =>
    process.stderr.write(pc.red('[electron] ') + pc.white(data.toString())),
  )

  electronProcess.on('exit', () => stop())
}

/**
 * Redémarrage d'Electron
 */
function restartElectron() {
  if (electronProcess) {
    electronProcess.removeAllListeners('exit')
    electronProcess.kill()
    electronProcess = null
  }

  if (!electronProcessLocker) {
    electronProcessLocker = true
    void startElectron()
  }
}

function copyStaticFiles() {
  copy('static')
}

/**
 * The working dir of Electron is build/main instead of src/main because of TS.
 * tsc does not copy static files, so copy them over manually for dev server.
 */
function copy(relativePath: string) {
  fs.cpSync(path.join(ROOT, 'src', 'main', relativePath), path.join(ROOT, 'build', 'main', relativePath), {
    recursive: true,
  })
}

function stop() {
  void devServer.close()
  process.exit()
}

console.log(pc.green('======================================='))
console.log(pc.green('  Starting Electron + Vite Dev Server  '))
console.log(pc.green('======================================='))

// Variable d'environnement
dotenv.config({ path: path.join(ROOT, '.env') })

const devServer = await startRenderer()
rendererPort = devServer.config.server.port

copyStaticFiles()
await startElectron()

const mainPath = path.join(ROOT, 'src', 'main')
chokidar.watch(mainPath, { cwd: mainPath }).on('change', (changedPath) => {
  console.log(pc.blue('[electron] ') + `Change in ${changedPath}. reloading... 🚀`)

  if (changedPath.startsWith(path.join('static', '/'))) {
    copy(changedPath)
  }

  restartElectron()
})

// src/core est compilé avec le main (cf. src/main/tsconfig.json)
const corePath = path.join(ROOT, 'src', 'core')
chokidar.watch(corePath, { cwd: corePath }).on('change', (changedPath) => {
  console.log(pc.blue('[electron] ') + `Change in core/${changedPath}. reloading... 🚀`)
  restartElectron()
})
