import { defineStore } from 'pinia'
import { CACHE_TTL } from '../constants/time.constants'
import { Stage } from '../types/stage.types'
import { BaseEntityState } from '../types/base-store.types'
import { api } from '../utils/api.helper'
import { isCacheValid } from '../utils/cache.helper'
import { useTaskStore } from './Task'
import { getLogger } from '../utils/logger'
import type { TagColor } from '@core/shared/tag.constants'

/**
 * Cache des colonnes, chargé en même temps que celui des tâches.
 * Même règle que le store des tâches : le timestamp est celui du dernier
 * chargement serveur, les mutations ne le rafraîchissent pas.
 */
export const useStageStore = defineStore('stage', {
  state: (): BaseEntityState<Stage> => ({
    allEntities: null,
    ttl: CACHE_TTL,
  }),
  getters: {
    /**
     * Getter pour récupérer toutes les colonnes (sans contrôle du TTL, cf. getAllTasks)
     */
    getAllStages(state): Stage[] {
      return state.allEntities?.data ?? []
    },

    /**
     * Getter pour récupérer les colonnes d'un tableau, triées par position puis
     * par id comme côté serveur (sans contrôle du TTL, cf. getAllTasks)
     */
    getStagesOfBoard(state): (boardId: number) => Stage[] {
      return (boardId: number) =>
        (state.allEntities?.data ?? [])
          .filter((stage) => stage.boardId === boardId)
          .sort((a, b) => a.position - b.position || a.id - b.id)
    },
  },
  actions: {
    setAllStagesCache(data: Stage[]) {
      this.allEntities = { data, timestamp: Date.now() }
    },

    /**
     * Chargement des colonnes et de leurs tâches.
     * Les deux caches sont remplis par le même appel : on ne le saute que s'ils
     * sont tous deux valides, sinon l'un pourrait être servi sans l'autre.
     * @param force Relire même avec des caches valides (écritures d'un assistant IA)
     */
    async loadAllStages(force = false): Promise<void> {
      const taskStore = useTaskStore()
      const cached = isCacheValid(this.allEntities, this.ttl) && isCacheValid(taskStore.allEntities, taskStore.ttl)
      if (!force && cached) return

      const stagesFromApi = await api.get<Stage[]>(`/stages`)

      this.setAllStagesCache(stagesFromApi)
      taskStore.setAllTasksCache(stagesFromApi.flatMap((stage) => stage.tasks))
    },

    async updateStageBatch(stages: { id: number; position: number }[]): Promise<void> {
      try {
        await api.patch(`/stages/batch`, stages)
      } catch (error) {
        getLogger().error('Erreur lors de la mise à jour batch des colonnes :', error)
        throw error
      }

      // Mise à jour du cache local
      if (this.allEntities) {
        const updatedStages = [...this.allEntities.data]

        stages.forEach((updated) => {
          const index = updatedStages.findIndex((s) => s.id === updated.id)
          if (index !== -1) {
            updatedStages[index] = {
              ...updatedStages[index],
              position: updated.position,
            }
          }
        })

        // re-trier
        updatedStages.sort((a, b) => a.position - b.position)

        this.allEntities.data = updatedStages
      }
    },

    /**
     * Création d'une colonne
     * @param name Nom de la colonne
     * @param position Position de la colonne
     * @param boardId Tableau de la colonne. Sans lui, le serveur la met dans le premier tableau.
     */
    async saveStage(name: string, position: number, boardId?: number): Promise<Stage> {
      try {
        const payload = {
          name,
          position,
          boardId,
        }

        const newStage = await api.post<Stage>(`/stages`, payload)

        // Sans cache chargé, on laisse le prochain chargement ramener la colonne (cf. saveTask)
        this.allEntities?.data.push(newStage)

        return newStage
      } catch (error) {
        getLogger().error('Erreur lors de la sauvegarde de la colonne : ', error)
        throw error
      }
    },

    /**
     * Suppression d'une colonne, historisation des tâches enfants
     *
     * @param id stage id
     */
    async deleteStage(id: number): Promise<void> {
      const logger = getLogger()
      const taskStore = useTaskStore()

      try {
        // Le serveur historise les tâches et supprime la colonne dans une même transaction
        await api.delete(`/stages/${id}`)
        taskStore.markStageTasksArchived(id)

        if (this.allEntities) {
          this.allEntities.data = this.allEntities.data.filter((s) => s.id !== id)
        }

        logger.debug(`Stage ${id} supprimée + tâches archivées`)
      } catch (error) {
        logger.error(`Erreur lors de la suppression de la stage ${id}:`, error)
        throw error
      }
    },
    /**
     * Retire du cache les colonnes d'un tableau supprimé (parties en cascade
     * côté serveur avec DELETE /boards/:id). Leurs tâches sont archivées dans
     * le cache par `markBoardTasksArchived` du store Task.
     * @param boardId Id du tableau supprimé
     */
    removeBoardStages(boardId: number) {
      if (!this.allEntities) return
      this.allEntities.data = this.allEntities.data.filter((stage) => stage.boardId !== boardId)
    },

    /**
     * Change la couleur d'une colonne
     * @param id Id de la colonne
     * @param color Couleur de la palette, `null` pour la retirer
     * @returns La colonne mise à jour
     */
    async updateStageColor(id: number, color: TagColor | null): Promise<Stage> {
      try {
        const updatedStage = await api.patch<Stage>(`/stages/${id}`, { color })
        const cached = this.allEntities?.data.find((s) => s.id === id)
        if (cached) cached.color = updatedStage.color

        return updatedStage
      } catch (error) {
        getLogger().error('Erreur lors du changement de couleur de la colonne :', error)
        throw error
      }
    },

    /**
     * Mise à jour du nom d'une colonne
     * @param id Id de la colonne
     * @param name Nouveau nom de la colonne
     * @returns La colonne mise à jour
     */
    async updateStage(id: number, name: string): Promise<Stage> {
      try {
        // Envoi de la requête PATCH pour mettre à jour le nom
        const updatedStage = await api.patch<Stage>(`/stages/${id}`, { name })

        // Met à jour le cache local
        const stageToUpdate = this.allEntities?.data.find((s) => s.id === id)
        if (stageToUpdate) {
          Object.assign(stageToUpdate, updatedStage)
        } else {
          getLogger().warn("Colonne non trouvée dans le cache pour l'ID", id)
        }

        return updatedStage
      } catch (error) {
        getLogger().error('Erreur lors de la mise à jour du nom de la colonne :', error)
        throw new Error(`Erreur de mise à jour pour la colonne ${id}: ${error}`, { cause: error })
      }
    },
  },
})
