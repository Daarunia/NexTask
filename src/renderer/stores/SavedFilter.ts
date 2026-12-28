import { defineStore } from 'pinia'
import type { FilterCriteria } from '@core/shared/savedFilter.helper'
import { CACHE_TTL } from '../constants/time.constants'
import type { SavedFilter } from '../types/savedFilter.types'
import type { BaseEntityState } from '../types/base-store.types'
import { api } from '../utils/api.helper'
import { isCacheValid } from '../utils/cache.helper'
import { getLogger } from '../utils/logger'
import { useTagStore } from './Tag'

/**
 * Cache des filtres enregistrés, communs à tous les tableaux.
 *
 * Même règle que les autres stores, le timestamp est celui du dernier
 * chargement serveur, les mutations ne le rafraîchissent pas.
 */
export const useSavedFilterStore = defineStore('savedFilter', {
  state: (): BaseEntityState<SavedFilter> => ({
    allEntities: null,
    ttl: CACHE_TTL,
  }),
  getters: {
    /**
     * Filtres dans leur ordre (position, puis id), sans les tags supprimés
     * depuis leur chargement. Un filtre peut donc n'avoir plus aucun critère
     * (cf. hasCriteria). Tant que les tags ne sont pas chargés, ils sont tous gardés.
     */
    getAllSavedFilters(state): SavedFilter[] {
      const tagStore = useTagStore()
      const tagsLoaded = tagStore.allEntities !== null

      return (state.allEntities?.data ?? [])
        .map((filter) => {
          const tagIds = filter.criteria.tagIds.filter((id) => !tagsLoaded || tagStore.getTagById(id) !== undefined)
          return { ...filter, criteria: { ...filter.criteria, tagIds } }
        })
        .sort((a, b) => a.position - b.position || a.id - b.id)
    },
  },
  actions: {
    /**
     * Chargement des filtres enregistrés
     * @param force Recharge même si le cache est encore valide
     */
    async loadAllSavedFilters(force = false): Promise<void> {
      if (!force && isCacheValid(this.allEntities, this.ttl)) return

      try {
        const data = await api.get<SavedFilter[]>(`/saved-filters`)
        this.allEntities = { data, timestamp: Date.now() }
      } catch (error) {
        getLogger().error('Erreur lors du chargement des filtres enregistrés :', error)
        throw error
      }
    },

    /**
     * Enregistre un filtre
     * @param name Nom du filtre (nettoyé par le serveur)
     * @param criteria Critères, au moins un
     * @param position Position d'un filtre rétabli, en dernier sans elle
     * @returns Le filtre créé
     */
    async createSavedFilter(name: string, criteria: FilterCriteria, position?: number): Promise<SavedFilter> {
      try {
        const created = await api.post<SavedFilter>(`/saved-filters`, { name, criteria, position })

        // Timestamp 0 sans chargement préalable, le cache reste à recharger (cf. createTag)
        if (this.allEntities) this.allEntities.data.push(created)
        else this.allEntities = { data: [created], timestamp: 0 }

        getLogger().debug('Filtre enregistré', created)
        return created
      } catch (error) {
        getLogger().error(`Erreur lors de l'enregistrement du filtre « ${name} » :`, error)
        throw error
      }
    },

    /**
     * Renomme un filtre et/ou remplace ses critères
     * @param id Id du filtre
     * @param changes Nouveau nom et/ou nouveaux critères
     * @returns Le filtre mis à jour
     */
    async updateSavedFilter(
      id: number,
      changes: Partial<Pick<SavedFilter, 'name' | 'criteria'>>,
    ): Promise<SavedFilter> {
      try {
        const updated = await api.patch<SavedFilter>(`/saved-filters/${id}`, changes)

        const cached = this.allEntities?.data.find((filter) => filter.id === id)
        if (cached) Object.assign(cached, updated)
        else getLogger().warn("Filtre non trouvé dans le cache pour l'ID", id)

        return updated
      } catch (error) {
        getLogger().error(`Erreur lors de la mise à jour du filtre ${id} :`, error)
        throw error
      }
    },

    /**
     * Suppression d'un filtre
     * @param id Id du filtre
     */
    async deleteSavedFilter(id: number): Promise<void> {
      try {
        await api.delete(`/saved-filters/${id}`)
        if (this.allEntities) this.allEntities.data = this.allEntities.data.filter((filter) => filter.id !== id)
      } catch (error) {
        getLogger().error(`Erreur lors de la suppression du filtre ${id} :`, error)
        throw error
      }
    },
  },
})
