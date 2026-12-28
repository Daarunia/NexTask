import { ipcMain, type BrowserWindow, type IpcMainEvent } from 'electron'
import Logger from 'electron-log'

/**
 * Question posée au renderer avant de libérer la fenêtre masquée
 * (cf. windowRelease.helper et renderer/utils/windowIdle.helper).
 */

// Délai de réponse du renderer, au-delà duquel la fenêtre est gardée
const ANSWER_TIMEOUT_MS = 5000

let lastRequestId = 0

/**
 * Demande au renderer si la fenêtre peut être fermée sans rien perdre. Une
 * page pas encore montée ou bloquée ne répond pas : la fenêtre est gardée.
 *
 * @param win Fenêtre principale
 */
export function isWindowIdle(win: BrowserWindow): Promise<boolean> {
  // Console ouverte : quelqu'un s'en sert
  if (win.webContents.isDevToolsOpened()) return Promise.resolve(false)

  lastRequestId++
  const requestId = lastRequestId
  const contents = win.webContents

  return new Promise((resolve) => {
    const finish = (idle: boolean) => {
      clearTimeout(timer)
      ipcMain.off('window:idle', onAnswer)
      resolve(idle)
    }
    const onAnswer = (event: IpcMainEvent, id: unknown, idle: unknown) => {
      if (event.sender === contents && id === requestId) finish(idle === true)
    }
    const timer = setTimeout(() => {
      Logger.warn('[window] Pas de réponse du renderer, fenêtre masquée gardée')
      finish(false)
    }, ANSWER_TIMEOUT_MS)

    ipcMain.on('window:idle', onAnswer)
    contents.send('window:isIdle', requestId)
  })
}
