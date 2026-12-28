import type { APIRequestContext } from '@playwright/test'
import { test, expect } from '../../fixtures/test'
import { API } from '../../helpers/api.helper'
import { getTask, localDate, plusMinutes, stageIds, type RecurringTask } from '../../helpers/recurrence.helper'

/**
 * Tests E2E du report d'un rappel depuis sa notification.
 *
 * Un bouton de notification OS ne se clique pas en test : POST
 * /test/snooze-notification passe par le même traitement, arguments
 * d'activation compris. Les passages du planificateur sont déclenchés à la main.
 *
 * Isolation : la base et les paramètres sont remis à zéro avant chaque test
 * (fixture `cleanState`).
 */

/** Crée une tâche échue depuis hier dans la première colonne. */
async function createOverdue(request: APIRequestContext, title: string): Promise<{ id: number }> {
  const res = await request.post(`${API}/tasks`, {
    data: {
      stageId: (await stageIds(request))['A faire'],
      position: 0,
      title,
      version: '1.0.0',
      description: '',
      startDate: localDate(-1).toISOString(),
    },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  return res.json()
}

/** Déclenche un passage du planificateur. */
async function runNotifications(request: APIRequestContext, now = new Date()) {
  const res = await request.post(`${API}/test/run-notifications`, { data: { now: now.toISOString() } })
  expect(res.ok(), await res.text()).toBeTruthy()
  return (await res.json()) as { count: number; shown: boolean }
}

/** Clique un bouton de report de la notification envoyée à `notifiedAt`. */
async function snooze(
  request: APIRequestContext,
  notifiedAt: string | null,
  delay: string,
  now = new Date(),
): Promise<number> {
  const res = await request.post(`${API}/test/snooze-notification`, {
    data: { notifiedAt, delay, now: now.toISOString() },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  return ((await res.json()) as { count: number }).count
}

/** Crée une tâche échue, annoncée puis reportée d'une heure. */
async function createSnoozed(request: APIRequestContext, title: string): Promise<RecurringTask> {
  const { id } = await createOverdue(request, title)
  expect((await runNotifications(request)).count).toBe(1)
  expect(await snooze(request, (await getTask(request, id)).notifiedAt, 'oneHour')).toBe(1)
  const task = await getTask(request, id)
  expect(task.remindAt).toBeTruthy()
  return task
}

/** Modifie une tâche. */
async function patchTask(request: APIRequestContext, id: number, data: Record<string, unknown>) {
  const res = await request.patch(`${API}/tasks/${id}`, { data })
  expect(res.ok(), await res.text()).toBeTruthy()
}

test('un rappel reporté est annoncé de nouveau à sa date, une seule fois, sans changer la date de début', async ({
  page,
}) => {
  const { request } = page
  const { id } = await createOverdue(request, 'Reportée')
  await runNotifications(request)
  const before = await getTask(request, id)

  const clickedAt = new Date()
  expect(await snooze(request, before.notifiedAt, 'tenMinutes', clickedAt)).toBe(1)
  const snoozed = await getTask(request, id)
  expect(snoozed.remindAt).toBe(plusMinutes(clickedAt, 10).toISOString())
  expect(snoozed.startDate).toBe(before.startDate)

  expect((await runNotifications(request, plusMinutes(clickedAt, 9))).count).toBe(0)
  const due = plusMinutes(clickedAt, 10)
  expect(await runNotifications(request, due)).toMatchObject({ count: 1, shown: true })
  expect(await getTask(request, id)).toMatchObject({
    remindAt: null,
    notifiedAt: due.toISOString(),
    startDate: before.startDate,
  })
  expect((await runNotifications(request, plusMinutes(clickedAt, 11))).count).toBe(0)

  // La nouvelle notification se reporte à son tour
  expect(await snooze(request, due.toISOString(), 'oneHour')).toBe(1)
})

test('demain : 9 h, heure locale', async ({ page }) => {
  const { request } = page
  const { id } = await createOverdue(request, 'Demain')
  await runNotifications(request)

  expect(await snooze(request, (await getTask(request, id)).notifiedAt, 'tomorrow', localDate(0, 18))).toBe(1)
  expect((await getTask(request, id)).remindAt).toBe(localDate(1, 9).toISOString())
})

test('le report d’une notification groupée vaut pour toutes ses tâches, et pour elles seules', async ({ page }) => {
  const { request } = page
  const earlier = await createOverdue(request, 'Annoncée avant')
  await runNotifications(request, plusMinutes(new Date(), 1))

  const first = await createOverdue(request, 'Groupée 1')
  const second = await createOverdue(request, 'Groupée 2')
  const archived = await createOverdue(request, 'Groupée archivée')
  expect((await runNotifications(request, plusMinutes(new Date(), 2))).count).toBe(3)
  expect((await request.put(`${API}/tasks/${archived.id}`)).ok()).toBeTruthy()

  expect(await snooze(request, (await getTask(request, first.id)).notifiedAt, 'oneHour')).toBe(2)
  expect((await getTask(request, first.id)).remindAt).toBeTruthy()
  expect((await getTask(request, second.id)).remindAt).toBeTruthy()
  expect((await getTask(request, earlier.id)).remindAt).toBeNull()
  expect((await getTask(request, archived.id)).remindAt).toBeNull()
})

test('changer ou retirer la date de début annule le report, pas une autre modification', async ({ page }) => {
  const { request } = page
  const task = await createSnoozed(request, 'Modifiée')

  // Le dialogue renvoie toujours la date de début, même inchangée
  await patchTask(request, task.id, { title: 'Renommée', startDate: task.startDate })
  expect((await getTask(request, task.id)).remindAt).toBe(task.remindAt)

  await patchTask(request, task.id, { startDate: localDate(-2).toISOString() })
  expect((await getTask(request, task.id)).remindAt).toBeNull()

  expect(await snooze(request, task.notifiedAt, 'oneHour')).toBe(1)
  await patchTask(request, task.id, { startDate: null })
  expect((await getTask(request, task.id)).remindAt).toBeNull()

  // Notification restée affichée : plus rien à reporter
  expect(await snooze(request, task.notifiedAt, 'oneHour')).toBe(0)
})

test('changer la date de début par le batch annule le report, un déplacement le garde', async ({ page }) => {
  const { request } = page
  const task = await createSnoozed(request, 'Batch')

  let res = await request.patch(`${API}/tasks/batch`, { data: [{ id: task.id, position: 3 }] })
  expect(res.ok(), await res.text()).toBeTruthy()
  expect((await getTask(request, task.id)).remindAt).toBe(task.remindAt)

  res = await request.patch(`${API}/tasks/batch`, {
    data: [{ id: task.id, startDate: localDate(-2).toISOString() }],
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  expect((await getTask(request, task.id)).remindAt).toBeNull()
})

test('archiver annule le report, par toutes les voies', async ({ page }) => {
  const { request } = page
  const archivings: Record<string, (task: RecurringTask) => Promise<{ ok(): boolean }>> = {
    route: (task) => request.put(`${API}/tasks/${task.id}`),
    patch: (task) => request.patch(`${API}/tasks/${task.id}`, { data: { isHistorized: true, stageId: null } }),
    batch: (task) =>
      request.patch(`${API}/tasks/batch`, { data: [{ id: task.id, isHistorized: true, stageId: null }] }),
    // En dernier : supprime la colonne des tâches
    colonne: (task) => request.delete(`${API}/stages/${task.stageId}`),
  }

  for (const [name, archive] of Object.entries(archivings)) {
    const task = await createSnoozed(request, `Archivée (${name})`)
    expect((await archive(task)).ok(), name).toBeTruthy()
    expect(await getTask(request, task.id), name).toMatchObject({ isHistorized: true, remindAt: null })
  }
})

test('supprimer le tableau annule le report de ses tâches', async ({ page }) => {
  const { request } = page
  const task = await createSnoozed(request, 'Tableau supprimé')
  const created = await request.post(`${API}/boards`, { data: { name: 'Second', columns: { mode: 'default' } } })
  expect(created.status()).toBe(201)

  expect((await request.delete(`${API}/boards/${task.boardId}`)).ok()).toBeTruthy()
  expect(await getTask(request, task.id)).toMatchObject({ isHistorized: true, remindAt: null })
})

test('rappels désactivés : un report atteint est consommé sans notification', async ({ page }) => {
  const { request } = page
  const task = await createSnoozed(request, 'Muette')
  await page.evaluate(() => (globalThis as any).settings.set('notificationsEnabled', false))

  const due = plusMinutes(new Date(), 61)
  expect(await runNotifications(request, due)).toMatchObject({ count: 1, shown: false })
  expect((await getTask(request, task.id)).remindAt).toBeNull()

  await page.evaluate(() => (globalThis as any).settings.set('notificationsEnabled', true))
  expect((await runNotifications(request, due)).count).toBe(0)
})

test('une copie ne reprend pas le report, et n’est pas reportée avec l’originale', async ({ page }) => {
  const { request } = page
  const task = await createSnoozed(request, 'Originale')
  const res = await request.post(`${API}/tasks/${task.id}/duplicate`, { data: { title: 'Copie' } })
  expect(res.ok(), await res.text()).toBeTruthy()
  const copy = (await res.json()) as RecurringTask
  expect(copy).toMatchObject({ notifiedAt: task.notifiedAt, remindAt: null })

  expect(await snooze(request, task.notifiedAt, 'oneHour')).toBe(1)
  expect((await getTask(request, copy.id)).remindAt).toBeNull()
})

test('l’export garde le report, et un export antérieur sans ce champ s’importe', async ({ page }) => {
  const { request } = page
  const task = await createSnoozed(request, 'Exportée')
  const data = (await (await request.get(`${API}/data/export`)).json()) as { tasks: Record<string, unknown>[] }
  expect(data.tasks[0].remindAt).toBe(task.remindAt)

  const imported = await request.post(`${API}/data/import`, { data })
  expect(imported.ok(), await imported.text()).toBeTruthy()
  expect((await getTask(request, task.id)).remindAt).toBe(task.remindAt)

  const older = { ...data, tasks: data.tasks.map(({ remindAt: _remindAt, ...rest }) => rest) }
  const reimported = await request.post(`${API}/data/import`, { data: older })
  expect(reimported.ok(), await reimported.text()).toBeTruthy()
  expect((await getTask(request, task.id)).remindAt).toBeNull()
})
