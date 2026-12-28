import { defineStore } from 'pinia'
import { CACHE_TTL } from '../constants/time.constants'
import type { Note, NoteBacklinks, NoteChanges } from '../types/note.types'
import { BaseEntityState } from '../types/base-store.types'
import { api } from '../utils/api.helper'
import { isCacheValid } from '../utils/cache.helper'
import { getLogger } from '../utils/logger'

/**
 * Ordre d'affichage des notes, celui du serveur : épinglées d'abord, puis de
 * la plus récemment modifiée à la plus ancienne.
 * @param a Première note
 * @param b Seconde note
 */
export function compareNotes(a: Note, b: Note): number {
  return Number(b.isPinned) - Number(a.isPinned) || b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id
}

interface NoteState extends BaseEntityState<Note> {
  // Note ouverte dans le volet d'aperçu (cf. NotePeek), null s'il est fermé
  peekNoteId: number | null
  // Le volet peut mener à la page Notes (faux depuis un dialogue, qui serait fermé sans enregistrer)
  peekCanNavigate: boolean
}

/**
 * Cache des notes, gérées dans la page Notes, mentionnées dans les
 * descriptions de tâche et ouvertes en aperçu par-dessus n'importe quelle page.
 *
 * Même règle que les autres stores, le timestamp est celui du dernier
 * chargement serveur, les mutations ne le rafraîchissent pas.
 */
export const useNoteStore = defineStore('note', {
  state: (): NoteState => ({
    allEntities: null,
    ttl: CACHE_TTL,
    peekNoteId: null,
    peekCanNavigate: true,
  }),
  getters: {
    /**
     * Getter pour récupérer toutes les notes dans leur ordre (sans contrôle du TTL, cf. getAllTasks)
     */
    getAllNotes(state): Note[] {
      return [...(state.allEntities?.data ?? [])].sort(compareNotes)
    },

    /**
     * Getter pour récupérer une note par son id (`undefined` si elle n'existe pas)
     */
    getNoteById(state): (id: number) => Note | undefined {
      return (id: number) => state.allEntities?.data.find((note) => note.id === id)
    },

    /** Vrai une fois les notes chargées, les mentions peuvent alors être dites supprimées. */
    isLoaded(state): boolean {
      return state.allEntities !== null
    },

    /**
     * Change à chaque chargement, création, modification ou suppression de
     * note : les aperçus Markdown s'en servent de clé pour recalculer leurs mentions.
     */
    notesRevision(state): string {
      const notes = state.allEntities?.data
      if (!notes) return 'unloaded'
      return notes.map((note) => `${note.id}:${note.updatedAt}`).join('|')
    },
  },
  actions: {
    /**
     * Remplace une note du cache par celle renvoyée par le serveur, ou l'ajoute
     * @param note Note à jour
     */
    putCachedNote(note: Note) {
      if (!this.allEntities) {
        // Timestamp 0 sans chargement, le cache reste à recharger (cf. createTag)
        this.allEntities = { data: [note], timestamp: 0 }
        return
      }
      const index = this.allEntities.data.findIndex((n) => n.id === note.id)
      if (index === -1) this.allEntities.data.push(note)
      else this.allEntities.data[index] = note
    },

    /**
     * Chargement des notes
     * @param force Recharge même si le cache est encore valide
     */
    async loadAllNotes(force = false): Promise<void> {
      if (!force && isCacheValid(this.allEntities, this.ttl)) return

      try {
        const data = await api.get<Note[]>(`/notes`)
        this.allEntities = { data, timestamp: Date.now() }
      } catch (error) {
        getLogger().error('Erreur lors du chargement des notes :', error)
        throw error
      }
    },

    /**
     * Chargement des notes sans lever d'erreur, pour les mentions : sans
     * notes, une mention reste affichée sous le texte de son lien.
     */
    async ensureNotesLoaded(): Promise<void> {
      try {
        await this.loadAllNotes()
      } catch {
        // Déjà journalisé par loadAllNotes
      }
    },

    /**
     * Création d'une note
     * @param title Titre (nettoyé par le serveur)
     * @param content Contenu Markdown, vide par défaut
     * @returns La note créée
     */
    async createNote(title: string, content = ''): Promise<Note> {
      try {
        const note = await api.post<Note>(`/notes`, { title, content })
        this.putCachedNote(note)
        getLogger().debug('Note créée', note.id)
        return note
      } catch (error) {
        getLogger().error(`Erreur lors de la création de la note « ${title} » :`, error)
        throw error
      }
    },

    /**
     * Modifie le titre, le contenu ou l'épinglage d'une note. Le cache ne
     * change qu'une fois la modification acceptée.
     * @param id Id de la note
     * @param changes Champs modifiés
     * @returns La note mise à jour
     */
    async updateNote(id: number, changes: NoteChanges): Promise<Note> {
      try {
        const note = await api.patch<Note>(`/notes/${id}`, changes)
        this.putCachedNote(note)
        return note
      } catch (error) {
        getLogger().error(`Erreur lors de la mise à jour de la note ${id} :`, error)
        throw error
      }
    },

    /**
     * Envoie une modification en attente pendant la fermeture de la fenêtre,
     * sans attendre la réponse (cf. api.patchOnUnload).
     * @param id Id de la note
     * @param changes Champs modifiés
     */
    updateNoteOnUnload(id: number, changes: NoteChanges) {
      api.patchOnUnload(`/notes/${id}`, changes)
      getLogger().debug(`Note ${id} envoyée à la fermeture de la page`)
    },

    /**
     * Suppression d'une note, ses mentions restent dans les textes
     * @param id Id de la note
     */
    async deleteNote(id: number): Promise<void> {
      try {
        await api.delete(`/notes/${id}`)
        if (this.allEntities) {
          this.allEntities.data = this.allEntities.data.filter((n) => n.id !== id)
        }
        if (this.peekNoteId === id) this.peekNoteId = null
        getLogger().debug(`Note ${id} supprimée`)
      } catch (error) {
        getLogger().error(`Erreur lors de la suppression de la note ${id} :`, error)
        throw error
      }
    },

    /**
     * Tâches et notes qui mentionnent une note
     * @param id Id de la note
     */
    async loadBacklinks(id: number): Promise<NoteBacklinks> {
      try {
        return await api.get<NoteBacklinks>(`/notes/${id}/backlinks`)
      } catch (error) {
        getLogger().error(`Erreur lors du chargement des mentions de la note ${id} :`, error)
        throw error
      }
    },

    /**
     * Ouvre une note dans le volet d'aperçu, par-dessus la page affichée
     * @param id Id de la note
     * @param canNavigate Le volet propose d'ouvrir la note dans la page Notes
     */
    openPeek(id: number, canNavigate = true) {
      this.peekNoteId = id
      this.peekCanNavigate = canNavigate
    },

    /** Ferme le volet d'aperçu. */
    closePeek() {
      this.peekNoteId = null
    },
  },
})
