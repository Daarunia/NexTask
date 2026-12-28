import { defineStore } from 'pinia'
import { CACHE_TTL } from '../constants/time.constants'
import { Task, TaskInput, TaskReminder, TaskUpdateInput } from '../types/task.types'
import { Tag } from '../types/tag.types'
import { BaseEntityState } from '../types/base-store.types'
import type {
  RecurrenceInput,
  RecurrenceListItem,
  RecurrenceStatus,
  RecurrenceSummary,
  SeriesPlacement,
} from '@core/shared/recurrence.constants'
import type { TaskPriority } from '@core/shared/task.constants'
import { api } from '../utils/api.helper'
import { getLogger } from '../utils/logger'
import { compareTagNames } from '../utils/tag.helper'
import { withSavedItem } from '../utils/checklist.helper'

/**
 * Restauration d'une tâche archivée : la tâche remise au tableau, et
 * l'occurrence retirée avec l'annulation de son archivage (série « après
 * archivage » dont l'occurrence suivante, née de cet archivage, n'avait pas
 * été modifiée), avec ses tags tels qu'en cache.
 */
export interface RestoreResult {
  task: Task
  removed: Pick<Task, 'id' | 'tags'> | null
}

/**
 * Déplacement d'une tâche : la tâche à sa nouvelle place, et la place du
 * modèle de sa série avant le déplacement quand celui-ci l'a changée (envoi
 * vers un autre tableau), null sinon. À rendre à l'annulation.
 */
export interface MoveResult {
  task: Task
  previousSeries: SeriesPlacement | null
}

/** Ce que l'ajout rapide reconnaît dans la saisie, en plus du titre. */
export interface QuickAddDetails {
  startDate?: Date
  tags?: string[]
  recurrence?: RecurrenceInput
}

/**
 * Cache des tâches.
 *
 * Rempli par `useStageStore().loadAllStages()` (GET /stages renvoie les tâches
 * avec leurs colonnes). Le timestamp est celui du dernier chargement serveur :
 * les mutations mettent les données à jour sans le rafraîchir, le TTL ne sert
 * qu'à décider d'un rechargement.
 *
 * Les séries récurrentes sont gardées à part, par id, dans leur dernier état
 * reçu : une série arrêtée depuis l'une de ses occurrences change ainsi
 * l'affichage de toutes les autres (cf. getRecurrence).
 */
export const useTaskStore = defineStore('task', {
  state: (): BaseEntityState<Task> & {
    recurrences: Record<number, RecurrenceSummary>
    taskToOpen: number | null
    externalRevision: number
  } => ({
    allEntities: null,
    ttl: CACHE_TTL,
    recurrences: {},
    // Tâche à ouvrir en édition au tableau (clic sur sa notification), cf. Kanban
    taskToOpen: null,
    // Incrémenté une fois les caches relus après les écritures d'un assistant IA
    // (cf. AppShell.vue) : le tableau, les archives et le Planning se remettent à jour
    externalRevision: 0,
  }),
  getters: {
    /**
     * Dernier état connu d'une série, ou `undefined`
     */
    getRecurrence(state) {
      return (id: number | null | undefined): RecurrenceSummary | undefined =>
        id === null || id === undefined ? undefined : state.recurrences[id]
    },

    /**
     * Getter pour récupérer toutes les tâches non historisées.
     * Pas de contrôle du TTL ici : l'app est seule à écrire dans sa base, le
     * cache reste donc juste tant que les mutations passent par ce store.
     */
    getAllTasks(state): Task[] {
      return state.allEntities?.data.filter((task) => !task.isHistorized) ?? []
    },
  },
  actions: {
    /**
     * Demande l'ouverture d'une tâche en édition, faite par le tableau dès qu'il est affiché
     * @param id Id de la tâche
     */
    requestOpenTask(id: number) {
      this.taskToOpen = id
    },

    setAllTasksCache(data: Task[]) {
      this.allEntities = { data, timestamp: Date.now() }
      this.rememberRecurrences(data)
    },

    /**
     * Garde le résumé des séries de tâches reçues du serveur (dernier reçu = le plus récent)
     * @param tasks Tâches reçues
     */
    rememberRecurrences(tasks: Task[]) {
      for (const task of tasks) {
        if (task.recurrence) this.recurrences[task.recurrence.id] = task.recurrence
      }
    },

    /**
     * Charge toutes les séries (liste des Paramètres), et garde leur résumé :
     * les cartes et la liste lisent ensuite le même état (cf. getRecurrence)
     * @returns Les séries, en cours puis terminées, avec le titre de leur modèle
     */
    async loadRecurrences(): Promise<RecurrenceListItem[]> {
      try {
        const series = await api.get<RecurrenceListItem[]>('/recurrences')
        for (const { title: _title, ...summary } of series) this.recurrences[summary.id] = summary
        return series
      } catch (error) {
        getLogger().error('Erreur lors du chargement des séries récurrentes :', error)
        throw error
      }
    },

    /**
     * Change l'état d'une série (pause, reprise ou réactivation sans rattrapage, arrêt)
     * @param id Id de la série
     * @param status Nouvel état
     * @returns Le résumé de la série, à jour
     */
    async updateRecurrenceStatus(id: number, status: RecurrenceStatus): Promise<RecurrenceSummary> {
      try {
        const summary = await api.patch<RecurrenceSummary>(`/recurrences/${id}`, { status })
        this.recurrences[id] = summary
        return summary
      } catch (error) {
        getLogger().error(`Erreur lors du changement d'état de la série ${id} :`, error)
        throw error
      }
    },

    /**
     * Applique une modification à une tâche du cache, si elle y est
     * @param id ID de la tâche
     * @param changes Champs à remplacer
     */
    patchCachedTask(id: number, changes: Partial<Task>) {
      if (!this.allEntities) return

      const index = this.allEntities.data.findIndex((task) => task.id === id)
      if (index === -1) {
        getLogger().warn("Tâche non trouvée dans le cache pour l'ID", id)
        return
      }

      this.allEntities.data[index] = { ...this.allEntities.data[index], ...changes }
    },

    /**
     * Marque une tâche comme historisée par ID
     */
    async archiveTask(id: number): Promise<void> {
      try {
        await api.put(`/tasks/${id}`, {})
        this.patchCachedTask(id, { isHistorized: true, historizationDate: new Date() })
      } catch (error) {
        getLogger().error(`Erreur lors de l’archivage de la tâche ${id}:`, error)
        throw error
      }
    },

    /**
     * Archive plusieurs tâches en une requête (toutes celles d'une colonne),
     * par le batch qui gère les séries comme l'archivage d'une seule tâche
     * @param ids Ids des tâches
     */
    async archiveTasks(ids: number[]): Promise<void> {
      await this.updateTaskBatch(ids.map((id) => ({ id, isHistorized: true, stageId: null })))
    },

    /**
     * Tâches archivées, de la plus récemment archivée à la plus ancienne.
     * Lues à chaque appel, sans cache : elles ne s'affichent que sur la page
     * des archives, et GET /stages (qui remplit le cache) ne les renvoie pas.
     */
    async loadArchivedTasks(): Promise<Task[]> {
      try {
        const tasks = await api.get<Task[]>(`/tasks`, { params: { isHistorized: true } })
        this.rememberRecurrences(tasks)
        return tasks
      } catch (error) {
        getLogger().error('Erreur lors du chargement des tâches archivées :', error)
        throw error
      }
    },

    /**
     * Restaure une tâche archivée, puis l'ajoute au cache du tableau. L'occurrence
     * née de son archivage, retirée par le serveur, quitte aussi le cache.
     * @param id ID de la tâche
     * @param place Colonne et position à reprendre (annulation d'un archivage).
     *   Sans place, ou si la colonne n'existe plus, le serveur la met en bas de
     *   la première colonne de son tableau.
     * @param fallbackBoardId Tableau où la restaurer si le sien a été supprimé
     *   (tableau affiché). Sans lui, le serveur prend le premier tableau.
     * @returns La tâche restaurée (avec sa colonne et sa position), et l'occurrence retirée
     */
    async restoreTask(
      id: number,
      place?: { stageId: number; position: number },
      fallbackBoardId?: number,
    ): Promise<RestoreResult> {
      try {
        const { removedOccurrenceId, ...restored } = await api.post<Task & { removedOccurrenceId?: number | null }>(
          `/tasks/${id}/restore`,
          undefined,
          { params: { ...place, boardId: fallbackBoardId } },
        )
        this.insertCachedTask(restored)

        let removed: RestoreResult['removed'] = null
        if (removedOccurrenceId) removed = this.removeCachedTask(removedOccurrenceId) ?? { id: removedOccurrenceId }
        return { task: restored, removed }
      } catch (error) {
        getLogger().error(`Erreur lors de la restauration de la tâche ${id} :`, error)
        throw error
      }
    },

    /**
     * Retire une tâche du cache (supprimée côté serveur)
     * @param id ID de la tâche
     * @returns La tâche retirée, ou `undefined` si elle n'était pas en cache
     */
    removeCachedTask(id: number): Task | undefined {
      if (!this.allEntities) return undefined

      const removed = this.allEntities.data.find((task) => task.id === id)
      this.allEntities.data = this.allEntities.data.filter((task) => task.id !== id)
      return removed
    },

    /**
     * Ajoute au cache une tâche placée au tableau par le serveur (restauration,
     * ajout rapide, occurrence d'une tâche récurrente, déplacement). Comme côté serveur, les
     * autres tâches actives de sa colonne, à sa position ou après, descendent
     * d'un cran. Sans cache chargé, rien à faire : le prochain chargement la ramènera.
     * @param inserted Tâche telle que renvoyée par le serveur
     */
    insertCachedTask(inserted: Task) {
      this.rememberRecurrences([inserted])
      if (!this.allEntities) return

      const data = this.allEntities.data.map((task) =>
        task.id !== inserted.id &&
        task.stageId === inserted.stageId &&
        !task.isHistorized &&
        task.position >= inserted.position
          ? { ...task, position: task.position + 1 }
          : task,
      )

      // Archivée pendant la session, elle est encore dans le cache : on la remplace
      const index = data.findIndex((task) => task.id === inserted.id)
      if (index === -1) {
        data.push(inserted)
      } else {
        data[index] = inserted
      }

      this.allEntities.data = data
    },

    /**
     * Déplace une tâche vers une colonne, de son tableau ou d'un autre, avec sa
     * série si le tableau change (POST /tasks/:id/move). Sert aussi à annuler,
     * avec l'ancienne colonne, l'ancienne position et l'ancienne place de la
     * série. Le cache suit le serveur, les tâches de la colonne visée à cette
     * position ou après descendent d'un cran.
     * @param id Id de la tâche
     * @param stageId Colonne visée
     * @param position Position dans cette colonne, en bas si absente
     * @param seriesPlace Place à rendre à la série (annulation, `previousSeries`
     *   d'un déplacement), sinon la série suit la tâche
     * @returns La tâche déplacée, avec son tableau et sa série à jour, et la
     *   place de la série avant le déplacement s'il l'a changée
     */
    async moveTaskToStage(
      id: number,
      stageId: number,
      position?: number,
      seriesPlace?: SeriesPlacement | null,
    ): Promise<MoveResult> {
      try {
        const { previousSeries, ...moved } = await api.post<Task & { previousSeries?: SeriesPlacement | null }>(
          `/tasks/${id}/move`,
          { stageId, position, seriesPlace: seriesPlace ?? undefined },
        )
        this.insertCachedTask(moved)
        return { task: moved, previousSeries: previousSeries ?? null }
      } catch (error) {
        getLogger().error(`Erreur lors du déplacement de la tâche ${id} vers la colonne ${stageId} :`, error)
        throw error
      }
    },

    /**
     * Crée une tâche depuis la fenêtre d'ajout rapide : version et place
     * (haut ou bas de la colonne) sont choisies par le serveur selon les paramètres
     * @param title Titre de la tâche
     * @param place Colonne choisie, tableau affiché (repli : sa première colonne si la
     *   colonne n'existe plus) et modèle de checklist dont les points sont copiés dans la tâche
     * @param details Date, tags et répétition reconnus dans la saisie
     * @returns La tâche créée
     */
    async quickAddTask(
      title: string,
      place: { stageId?: number; boardId?: number; checklistTemplateId?: number } = {},
      details: QuickAddDetails = {},
    ): Promise<Task> {
      try {
        const task = await api.post<Task>(`/tasks/quick-add`, { title, ...place, ...details })
        this.insertCachedTask(task)
        return task
      } catch (error) {
        getLogger().error("Erreur lors de l'ajout rapide d'une tâche :", error)
        throw error
      }
    },

    /**
     * Duplique une tâche du tableau juste sous l'originale (tags, description,
     * dates et points de checklist décochés), puis l'ajoute au cache
     * @param id Id de la tâche dupliquée
     * @param title Titre de la copie
     * @returns La copie, placée par le serveur
     */
    async duplicateTask(id: number, title: string): Promise<Task> {
      try {
        const copy = await api.post<Task>(`/tasks/${id}/duplicate`, { title })
        this.insertCachedTask(copy)
        return copy
      } catch (error) {
        getLogger().error(`Erreur lors de la duplication de la tâche ${id} :`, error)
        throw error
      }
    },

    /**
     * Historise dans le cache les tâches d'une colonne supprimée
     * (l'archivage est déjà fait côté serveur par DELETE /stages/:id)
     * @param stageId ID de la colonne supprimée
     */
    markStageTasksArchived(stageId: number) {
      if (!this.allEntities) return

      const now = new Date()

      this.allEntities.data = this.allEntities.data.map((task) => {
        if (task.stageId !== stageId || task.isHistorized) return task
        return { ...task, isHistorized: true, historizationDate: now }
      })
    },

    /**
     * Historise dans le cache les tâches actives d'un tableau supprimé, et
     * détache de lui toutes ses tâches, archivées comprises. Le serveur a déjà
     * archivé les tâches avec DELETE /boards/:id, puis mis leur `boardId` à
     * null en supprimant le tableau.
     * @param boardId ID du tableau supprimé
     */
    markBoardTasksArchived(boardId: number) {
      if (!this.allEntities) return

      const now = new Date()

      this.allEntities.data = this.allEntities.data.map((task) => {
        if (task.boardId !== boardId) return task
        if (task.isHistorized) return { ...task, boardId: null }
        return { ...task, isHistorized: true, historizationDate: now, boardId: null }
      })
    },

    /**
     * Supprime une tâche par ID
     * @param id ID de la tâche
     */
    async deleteTask(id: number): Promise<void> {
      try {
        await api.delete(`/tasks/${id}`)
        this.removeCachedTask(id)
      } catch (error) {
        getLogger().error(`Erreur lors de la suppression de la tâche ${id}:`, error)
        throw error
      }
    },

    /**
     * Joint un fichier à une tâche, envoyé tel quel en flux. Seuls ses documents
     * et sa date de modification sont repris dans le cache : une saisie en cours
     * dans le dialogue n'est pas touchée.
     * @param taskId Id de la tâche
     * @param file Fichier choisi ou déposé
     * @param onProgress Avancement de l'envoi, de 0 à 1
     * @returns La tâche à jour, avec le document ajouté (nom rendu unique par le serveur)
     * @throws ApiError dont le corps porte le motif du refus (cf. DocumentErrorCode)
     */
    async uploadDocument(taskId: number, file: File, onProgress?: (ratio: number) => void): Promise<Task> {
      try {
        const updatedTask = await api.post<Task>(`/tasks/${taskId}/documents`, file, {
          params: { name: file.name },
          headers: { 'Content-Type': 'application/octet-stream' },
          onUploadProgress: (event) => onProgress?.(event.total ? event.loaded / event.total : 0),
        })
        this.patchCachedTask(taskId, { documents: updatedTask.documents, updatedAt: updatedTask.updatedAt })
        return updatedTask
      } catch (error) {
        getLogger().error(`Erreur lors de l'ajout du document « ${file.name} » à la tâche ${taskId} :`, error)
        throw error
      }
    },

    /**
     * Supprime un document d'une tâche, son fichier partant s'il ne sert plus ailleurs.
     * @param taskId Id de la tâche
     * @param documentId Id du document
     * @returns La tâche à jour
     */
    async deleteDocument(taskId: number, documentId: number): Promise<Task> {
      try {
        const updatedTask = await api.delete<Task>(`/documents/${documentId}`)
        this.patchCachedTask(taskId, { documents: updatedTask.documents, updatedAt: updatedTask.updatedAt })
        return updatedTask
      } catch (error) {
        getLogger().error(`Erreur lors de la suppression du document ${documentId} :`, error)
        throw error
      }
    },

    /**
     * Création d'une tâche
     * @param task Tâche à créer (tags par nom, points de checklist sans id)
     * @returns La tâche créée, telle que renvoyée par le serveur (tags résolus,
     *   checklist avec les ids des points créés)
     */
    async saveTask(task: TaskInput): Promise<Task> {
      try {
        const newTask = await api.post<Task>(`/tasks`, task)
        this.rememberRecurrences([newTask])

        // Sans cache chargé, rien à compléter : le prochain chargement ramènera la tâche.
        // En créer un avec cette seule tâche le ferait passer pour la liste complète.
        this.allEntities?.data.push(newTask)

        return newTask
      } catch (error) {
        getLogger().error('Erreur lors de la sauvegarde de la tâche : ', error)
        throw error
      }
    },

    /**
     * Mise à jour complète d'une tâche
     * @param task Tâche avec un id existant (tags par nom, absents = inchangés,
     *   de même pour les points de checklist)
     * @returns La tâche mise à jour, telle que renvoyée par le serveur (seule à
     *   contenir les tags résolus et les ids des nouveaux points, repris par le
     *   cache), ou une erreur si la mise à jour échoue
     */
    async updateTask(task: TaskUpdateInput): Promise<Task> {
      const { id, ...payload } = task

      try {
        const updatedTask = await api.patch<Task>(`/tasks/${id}`, payload)
        // Documents gérés par leurs propres routes : ceux du cache, tenus à jour à
        // chaque ajout ou suppression, priment sur cette réponse, qui a pu partir
        // avant la fin d'un envoi
        const cachedDocuments = this.allEntities?.data.find((cached) => cached.id === id)?.documents
        this.patchCachedTask(id, { ...updatedTask, documents: cachedDocuments ?? updatedTask.documents })
        this.rememberRecurrences([updatedTask])

        return updatedTask
      } catch (error) {
        getLogger().error('Erreur lors de la mise à jour de la tâche:', error)
        throw new Error(`Erreur de mise à jour pour la tâche ID ${task.id}: ${error}`, { cause: error })
      }
    },

    /**
     * État du rappel d'une tâche, lu sur le serveur : le cache ignore les
     * rappels envoyés ou reportés depuis son chargement.
     * @param id Id de la tâche
     */
    async getTaskReminder(id: number): Promise<TaskReminder> {
      const task = await api.get<Task>(`/tasks/${id}`)
      return { notifiedAt: task.notifiedAt ?? null, remindAt: task.remindAt ?? null }
    },

    /**
     * Change la date de début d'une tâche depuis sa carte, sans toucher au
     * modèle de sa série. Le serveur réarme le rappel d'une date repoussée, et
     * décale du même nombre de jours une échéance que la nouvelle date dépasse.
     * @param id Id de la tâche
     * @param startDate Nouvelle date, `null` pour la retirer
     * @param reminder Rappel à rendre à la tâche (annulation d'un déplacement),
     *   le serveur restant juge de sa date d'envoi pour une date à venir. Sans
     *   lui, un rappel reporté est annulé
     * @param dueDate Échéance à rendre à la tâche avec sa date (annulation d'un
     *   déplacement qui l'a décalée)
     * @returns La tâche mise à jour
     */
    async setTaskStartDate(
      id: number,
      startDate: Date | null,
      reminder?: TaskReminder,
      dueDate?: string | null,
    ): Promise<Task> {
      try {
        const updatedTask = await api.patch<Task>(`/tasks/${id}`, {
          startDate,
          dueDate,
          shiftDueDate: true,
          applyToSeries: false,
          ...reminder,
        })
        this.patchCachedTask(id, {
          startDate: updatedTask.startDate,
          dueDate: updatedTask.dueDate,
          notifiedAt: updatedTask.notifiedAt,
          remindAt: updatedTask.remindAt,
          updatedAt: updatedTask.updatedAt,
        })

        return updatedTask
      } catch (error) {
        getLogger().error(`Erreur lors du changement de date de la tâche ${id} :`, error)
        throw error
      }
    },

    /**
     * Change l'échéance d'une tâche depuis sa carte, sans toucher au modèle de sa
     * série, comme pour sa date de début.
     * @param id Id de la tâche
     * @param dueDate Nouvelle échéance (`YYYY-MM-DD`), `null` pour la retirer
     * @returns La tâche mise à jour
     */
    async setTaskDueDate(id: number, dueDate: string | null): Promise<Task> {
      try {
        const updatedTask = await api.patch<Task>(`/tasks/${id}`, { dueDate, applyToSeries: false })
        this.patchCachedTask(id, { dueDate: updatedTask.dueDate, updatedAt: updatedTask.updatedAt })

        return updatedTask
      } catch (error) {
        getLogger().error(`Erreur lors du changement d'échéance de la tâche ${id} :`, error)
        throw error
      }
    },

    /**
     * Change la priorité d'une tâche depuis sa carte. Comme pour ses tags, le
     * modèle de sa série la reprend pour ses prochaines occurrences.
     * @param id Id de la tâche
     * @param priority Nouvelle priorité
     * @returns La tâche mise à jour
     */
    async setTaskPriority(id: number, priority: TaskPriority): Promise<Task> {
      try {
        const updatedTask = await api.patch<Task>(`/tasks/${id}`, { priority })
        this.patchCachedTask(id, { priority: updatedTask.priority, updatedAt: updatedTask.updatedAt })

        return updatedTask
      } catch (error) {
        getLogger().error(`Erreur lors du changement de priorité de la tâche ${id} :`, error)
        throw error
      }
    },

    /**
     * Remplace les tags d'une tâche (retrait direct depuis une carte)
     * @param id Id de la tâche
     * @param tagNames Noms des tags à garder
     * @returns La tâche mise à jour, avec ses tags résolus
     */
    async updateTaskTags(id: number, tagNames: string[]): Promise<Task> {
      try {
        const updatedTask = await api.patch<Task>(`/tasks/${id}`, { tags: tagNames })
        this.patchCachedTask(id, { tags: updatedTask.tags })

        return updatedTask
      } catch (error) {
        getLogger().error(`Erreur lors de la mise à jour des tags de la tâche ${id} :`, error)
        throw error
      }
    },

    /**
     * Coche ou décoche un point de checklist depuis la carte, sans renvoyer
     * toute la liste. Seul ce point est repris dans le cache, deux coches
     * envoyées coup sur coup ne s'écrasent pas quel que soit l'ordre des réponses.
     * @param taskId Id de la tâche
     * @param itemId Id du point
     * @param isChecked Nouvel état du point
     * @returns La tâche mise à jour, avec sa checklist telle qu'en base (dates de coche fixées par le serveur)
     */
    async setChecklistItemChecked(taskId: number, itemId: number, isChecked: boolean): Promise<Task> {
      try {
        const updatedTask = await api.patch<Task>(`/tasks/${taskId}/checklist/items/${itemId}`, { isChecked })
        const saved = updatedTask.checklist?.items.find((item) => item.id === itemId)
        const cached = this.allEntities?.data.find((task) => task.id === taskId)?.checklist
        if (saved && cached) {
          this.patchCachedTask(taskId, { checklist: withSavedItem(cached, saved), updatedAt: updatedTask.updatedAt })
        }
        return updatedTask
      } catch (error) {
        getLogger().error(`Erreur lors de la coche du point ${itemId} de la tâche ${taskId} :`, error)
        throw error
      }
    },

    /**
     * Répercute l'édition d'un tag (nom, couleur) sur les tâches du cache qui le portent
     * @param tag Tag mis à jour
     */
    patchTagInTasks(tag: Tag) {
      if (!this.allEntities) return

      // Le compteur de tâches n'a pas de sens dans les tags d'une tâche
      const { taskCount: _taskCount, ...taskTag } = tag

      this.allEntities.data = this.allEntities.data.map((task) => {
        if (!task.tags?.some((t) => t.id === tag.id)) return task

        const tags = task.tags.map((t) => (t.id === tag.id ? taskTag : t)).sort(compareTagNames)
        return { ...task, tags }
      })
    },

    /**
     * Retire un tag supprimé des tâches du cache (le serveur l'a déjà retiré en base)
     * @param tagId ID du tag supprimé
     */
    removeTagFromTasks(tagId: number) {
      if (!this.allEntities) return

      this.allEntities.data = this.allEntities.data.map((task) => {
        if (!task.tags?.some((t) => t.id === tagId)) return task
        return { ...task, tags: task.tags.filter((t) => t.id !== tagId) }
      })
    },

    /**
     * Mise à jour partielle d'un ensemble de tâches
     * @param tasks Tableau de tâches existantes (id requis, seuls les champs fournis sont modifiés).
     *   Les tags ne passent pas par ce batch : l'API les refuse. `stageId` null retire la
     *   tâche de sa colonne, comme un archivage. `boardId` non plus, le serveur le déduit de la colonne.
     */
    async updateTaskBatch(
      tasks: Array<
        Pick<Task, 'id'> & Partial<Omit<Task, 'tags' | 'stageId' | 'boardId'>> & { stageId?: number | null }
      >,
    ): Promise<void> {
      if (!tasks.length) return

      try {
        const data = await api.patch<Task[]>(`/tasks/batch`, tasks)

        if (!Array.isArray(data) || !data.every((item) => 'id' in item)) {
          throw new Error('API returned invalid format for updated tasks')
        }

        // Le serveur renvoie les tâches complètes : elles remplacent celles du cache
        data.forEach((task) => this.patchCachedTask(task.id, task))
      } catch (error) {
        getLogger().error('Erreur lors de la mise à jour du batch de tâches :', error)
        throw error
      }
    },
  },
})
