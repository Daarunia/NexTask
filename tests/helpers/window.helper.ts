import type { ElectronApplication } from 'playwright'

/**
 * Pose à la fenêtre principale la question du main avant de la libérer, quand
 * elle est masquée dans la zone de notification (non créée en test).
 * @param app App Electron du worker
 * @returns Vrai si la fenêtre peut être fermée sans rien perdre
 */
export function isWindowIdle(app: ElectronApplication): Promise<boolean> {
  return app.evaluate(
    ({ BrowserWindow, ipcMain }) =>
      new Promise<boolean>((resolve) => {
        ipcMain.once('window:idle', (_event, _requestId: number, idle: boolean) => resolve(idle))
        BrowserWindow.getAllWindows()[0].webContents.send('window:isIdle', 0)
      }),
  )
}
