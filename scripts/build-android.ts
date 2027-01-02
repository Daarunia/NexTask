import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Compile l'APK de l'app Android (après `npm run sync:android`) et le copie dans
 * dist/android. Demande le SDK Android et un JDK 21.
 *
 *   node scripts/build-android.ts            APK de publication, signé par les variables ANDROID_KEY*
 *   node scripts/build-android.ts --debug    APK de débogage, à installer à côté de l'app publiée
 */

const ROOT = path.resolve(import.meta.dirname, '..')
const ANDROID = path.join(ROOT, 'mobile', 'android')
const OUTPUT = path.join(ROOT, 'dist', 'android')

const debug = process.argv.includes('--debug')
if (!debug && !process.env.ANDROID_KEYSTORE_PATH) {
  throw new Error('APK de publication sans clé : définir ANDROID_KEYSTORE_PATH, ou compiler avec --debug')
}

const windows = process.platform === 'win32'
const gradle = path.join(ANDROID, windows ? 'gradlew.bat' : 'gradlew')
execFileSync(windows ? `"${gradle}"` : gradle, [debug ? 'assembleDebug' : 'assembleRelease'], {
  cwd: ANDROID,
  stdio: 'inherit',
  shell: windows, // un .bat ne se lance pas sans shell
})

const { version } = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version: string }
const variant = debug ? 'debug' : 'release'
const target = path.join(OUTPUT, `NexTask-Android-${version}${debug ? '-debug' : ''}.apk`)
mkdirSync(OUTPUT, { recursive: true })
cpSync(path.join(ANDROID, 'app', 'build', 'outputs', 'apk', variant, `app-${variant}.apk`), target)
process.stdout.write(`${path.relative(ROOT, target)}\n`)
