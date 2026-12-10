import { describe, expect, it } from 'vitest'
import { clampDialogWidth } from '../../src/renderer/utils/dialogWidth.helper'
import { TASK_DIALOG_DEFAULT_WIDTH, TASK_DIALOG_MAX_WIDTH } from '../../src/core/shared/settings.constants'

/**
 * Tests unitaires des bornes de la largeur du dialogue de tâche.
 */
describe('clampDialogWidth', () => {
  it('garde une largeur comprise entre les bornes, arrondie au pixel', () => {
    expect(clampDialogWidth(900.4, 1920)).toBe(900)
  })

  it('ne descend pas sous la largeur par défaut', () => {
    expect(clampDialogWidth(400, 1920)).toBe(TASK_DIALOG_DEFAULT_WIDTH)
  })

  it('reste dans la fenêtre, marges comprises', () => {
    expect(clampDialogWidth(1500, 1280)).toBe(1248)
  })

  it('ne dépasse pas le maximum sur un très grand écran', () => {
    expect(clampDialogWidth(5000, 6000)).toBe(TASK_DIALOG_MAX_WIDTH)
  })

  it('garde la largeur par défaut dans une fenêtre plus étroite', () => {
    expect(clampDialogWidth(900, 600)).toBe(TASK_DIALOG_DEFAULT_WIDTH)
  })
})
