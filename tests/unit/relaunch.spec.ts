import { describe, expect, it } from 'vitest'
import { HIDDEN_ARG, relaunchArgs } from '../../src/main/system/relaunch.helper'

describe('relaunchArgs', () => {
  it("retire l'exécutable et garde les autres arguments dans l'ordre", () => {
    expect(relaunchArgs(['electron.exe', '.', '5173'])).toEqual(['.', '5173'])
  })

  it('retire le démarrage réduit, la fenêtre devant revenir', () => {
    expect(relaunchArgs(['NexTask.exe', HIDDEN_ARG, '--autre'])).toEqual(['--autre'])
  })

  it("accepte un lancement sans argument et ne modifie pas la liste d'origine", () => {
    const argv = ['NexTask.exe', HIDDEN_ARG]
    expect(relaunchArgs(argv)).toEqual([])
    expect(argv).toEqual(['NexTask.exe', HIDDEN_ARG])
  })
})
