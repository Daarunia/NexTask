import type { APIRequestContext } from '@playwright/test'
import type { RecurrenceSummary } from '@core/shared/recurrence.constants'
import { QuickAddWindow } from '../../components/QuickAddWindow'
import { test, expect } from '../../fixtures/test'
import { API } from '../../helpers/api.helper'
import { createTaskViaApi, getTags, tagNames, type Tag } from '../../helpers/tag.helper'

/**
 * Tests E2E de la saisie intelligente de l'ajout rapide : date, heure, tags et
 * répétition reconnus dans le texte, affichés en chips, puis enregistrés avec
 * la tâche. Les tournures de chaque langue sont couvertes par le test unitaire
 * quick-add-parser.spec.ts, l'interface est ici en français.
 */

/** Tâche telle que renvoyée par l'API. */
type ApiTask = {
  title: string
  startDate: string | null
  tags: Tag[]
  recurrence: RecurrenceSummary | null
}

/** Tâches du tableau. */
async function activeTasks(request: APIRequestContext): Promise<ApiTask[]> {
  return (await (await request.get(`${API}/tasks?isHistorized=false`)).json()) as ApiTask[]
}

/**
 * Demain à une heure locale, au format de l'API.
 * @param hours Heure
 */
function tomorrowAt(hours: number): string {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  date.setHours(hours, 0, 0, 0)
  return date.toISOString()
}

test.describe('POST /tasks/quick-add avec date, tags et répétition', () => {
  test.use({ ui: false })

  test('enregistre la date, les tags et la série', async ({ page }) => {
    const startDate = tomorrowAt(14)
    const res = await page.request.post(`${API}/tasks/quick-add`, {
      data: {
        title: 'Arroser',
        startDate,
        tags: ['perso', 'Maison'],
        recurrence: { frequency: 'daily', interval: 2, endType: 'never' },
      },
    })
    expect(res.ok(), await res.text()).toBeTruthy()

    const task = (await res.json()) as ApiTask
    expect(task).toMatchObject({ title: 'Arroser', startDate, recurrence: { frequency: 'daily', interval: 2 } })
    expect(tagNames(task.tags).sort()).toEqual(['Maison', 'perso'])
  })

  test('400 pour une répétition sans date, sans rien créer', async ({ page }) => {
    const res = await page.request.post(`${API}/tasks/quick-add`, {
      data: { title: 'Arroser', recurrence: { frequency: 'daily', interval: 1, endType: 'never' } },
    })
    expect(res.status()).toBe(400)
    expect(await activeTasks(page.request)).toEqual([])
  })
})

test.describe("Saisie intelligente de l'ajout rapide", () => {
  test('date, heure et tag reconnus pendant la saisie, puis enregistrés', async ({ electronApp, page, taskBoard }) => {
    const quickAdd = await QuickAddWindow.open(electronApp, page)
    await expect(quickAdd.smartHint).toBeVisible()
    await expect(quickAdd.chips).toHaveCount(0)

    await quickAdd.title.fill('Appeler le garage demain 14h #perso')
    await expect(quickAdd.chips).toHaveCount(3)
    await expect(quickAdd.chip('date')).toContainText('Demain')
    await expect(quickAdd.chip('time')).toContainText('14:00')
    await expect(quickAdd.chip('tag')).toContainText('perso')
    await expect(quickAdd.smartHint).toHaveCount(0)

    await quickAdd.submit()

    // Carte insérée sans recharger, avec son nouveau tag
    await expect(taskBoard.taskCard('Appeler le garage')).toBeVisible()
    await expect(taskBoard.taskCardTag('Appeler le garage', 'perso')).toBeVisible()

    const [task] = await activeTasks(page.request)
    expect(task).toMatchObject({ title: 'Appeler le garage', startDate: tomorrowAt(14), recurrence: null })
    expect(tagNames(task.tags)).toEqual(['perso'])
  })

  test('un tag existant est repris sans tenir compte des accents ni de la casse', async ({ electronApp, page }) => {
    await createTaskViaApi(page.request, 'Existante', ['École primaire'])

    const quickAdd = await QuickAddWindow.open(electronApp, page)
    await quickAdd.title.fill('Signer le carnet #ecole primaire')
    await expect(quickAdd.chip('tag')).toContainText('École primaire')
    await quickAdd.submit()

    await expect
      .poll(async () => (await activeTasks(page.request)).map((task) => task.title))
      .toContain('Signer le carnet')
    expect(tagNames(await getTags(page.request))).toEqual(['École primaire'])
  })

  test('une répétition crée une série', async ({ electronApp, page }) => {
    const quickAdd = await QuickAddWindow.open(electronApp, page)
    await quickAdd.title.fill('Sortir les poubelles tous les lundis à 20h')
    await expect(quickAdd.chip('recurrence')).toContainText('Toutes les semaines le lundi à 20:00')
    await quickAdd.submit()

    const [task] = await activeTasks(page.request)
    expect(task.title).toBe('Sortir les poubelles')
    expect(task.recurrence).toMatchObject({ frequency: 'weekly', interval: 1, weekdays: '1', time: '20:00' })
    expect(new Date(task.startDate as string).getDay()).toBe(1)
  })

  test('écarter un élément au clavier laisse son texte dans le titre', async ({ electronApp, page }) => {
    const quickAdd = await QuickAddWindow.open(electronApp, page)
    await quickAdd.title.fill('Regarder Demain #films')

    const dateChip = quickAdd.page.getByRole('button', { name: 'Garder « Demain » dans le titre' })
    await dateChip.focus()
    await dateChip.press('Enter')

    await expect(quickAdd.chip('date')).toHaveCount(0)
    await expect(quickAdd.chip('tag')).toHaveCount(1)
    await expect(quickAdd.title).toHaveValue('Regarder Demain #films')
    // Le focus revient au champ, Entrée ajoute la tâche
    await expect(quickAdd.title).toBeFocused()
    await quickAdd.submit()

    const [task] = await activeTasks(page.request)
    expect(task).toMatchObject({ title: 'Regarder Demain', startDate: null })
  })

  test('sans titre une fois la date et le tag retirés, rien n’est créé', async ({ electronApp, page }) => {
    const quickAdd = await QuickAddWindow.open(electronApp, page)
    await quickAdd.title.fill('demain 14h #perso')
    await quickAdd.title.press('Enter')

    await expect(quickAdd.error).toHaveText('Il manque un titre à la tâche.')
    expect(await activeTasks(page.request)).toEqual([])

    // Compléter la saisie retire le message
    await quickAdd.title.fill('Garage demain 14h #perso')
    await expect(quickAdd.error).toHaveCount(0)
  })
})
