import { exec } from 'node:child_process'
import path from 'node:path'
import pc from 'picocolors'
import { ROOT } from './paths.ts'

const TSC_BIN = path.join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc')

/**
 * Compile TypeScript in the given directory using tsc.
 * @param directory - Path to the directory containing tsconfig.json
 */
export default function compile(directory: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const tscProcess = exec(TSC_BIN, { cwd: directory })
    tscProcess.stdout?.on('data', (data: string) => {
      process.stdout.write(pc.yellow('[tsc] ') + pc.white(data.toString()))
    })

    tscProcess.stderr?.on('data', (data: string) => {
      process.stderr.write(pc.red('[tsc error] ') + pc.white(data.toString()))
    })

    tscProcess.on('exit', (exitCode) => {
      if (exitCode !== 0) {
        reject(new Error(`tsc failed with exit code ${exitCode}`))
      } else {
        resolve()
      }
    })
  })
}
