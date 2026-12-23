<template>
  <form data-testid="saved-filter-form" class="saved-filter-form" @submit.prevent="submit" @keydown.esc="onEscape">
    <label :for="nameId" class="field-label">{{ t('board.savedFilters.nameLabel') }}</label>
    <InputText
      :id="nameId"
      ref="nameInput"
      v-model="name"
      data-testid="saved-filter-name"
      size="small"
      spellcheck="false"
      autocomplete="off"
      :placeholder="t('board.savedFilters.namePlaceholder')"
      :maxlength="SAVED_FILTER_NAME_MAX_LENGTH"
      :invalid="!!nameError"
      :aria-describedby="nameError ? errorId : undefined"
      @input="nameError = ''"
    />
    <span v-if="nameError" :id="errorId" data-testid="saved-filter-name-error" class="field-error">
      {{ nameError }}
    </span>

    <div class="flex justify-end gap-2 pt-1">
      <Button
        type="button"
        :label="t('common.cancel')"
        data-testid="btn-saved-filter-cancel"
        severity="secondary"
        size="small"
        text
        @click="emit('close', false)"
      />
      <Button
        type="submit"
        :label="t('common.save')"
        data-testid="btn-saved-filter-confirm"
        size="small"
        :loading="saving"
      />
    </div>
  </form>
</template>

<script setup lang="ts">
import { onMounted, ref, useId } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import { useI18n } from 'vue-i18n'
import { SAVED_FILTER_NAME_MAX_LENGTH } from '@core/shared/savedFilter.constants'
import { savedFilterKey } from '@core/shared/savedFilter.helper'
import { useBoardFilterStore } from '../stores/BoardFilter'
import { useSavedFilterStore } from '../stores/SavedFilter'
import type { SavedFilter } from '../types/savedFilter.types'
import { httpStatus } from '../utils/api.helper'
import { useErrorToast } from '../utils/toast.helper'

/**
 * Nom d'un filtre enregistré, dans le panneau de la barre de recherche. Sans
 * `filter`, enregistre le filtre courant sous ce nom, sinon renomme `filter`.
 */

const props = defineProps<{
  filter: SavedFilter | null // filtre renommé, null pour enregistrer le filtre courant
}>()

const emit = defineEmits<{
  close: [saved: boolean] // terminé, vrai si le nom a été enregistré
}>()

const { t } = useI18n()
const boardFilter = useBoardFilterStore()
const savedFilterStore = useSavedFilterStore()
const showError = useErrorToast()
const nameId = useId()
const errorId = useId()

const nameInput = ref<{ $el: HTMLInputElement } | null>(null)
const name = ref(props.filter?.name ?? '')
const nameError = ref('')
const saving = ref(false)

// Champ focalisé à l'ouverture, nom actuel sélectionné pour être remplacé d'une frappe
onMounted(() => {
  nameInput.value?.$el.focus()
  nameInput.value?.$el.select()
})

/**
 * Motif de refus du nom, vide s'il est valable. Le serveur reste juge (409).
 * @param clean Nom nettoyé
 */
function nameProblem(clean: string): string {
  if (!clean) return t('board.savedFilters.nameRequired')
  const key = savedFilterKey(clean)
  const taken = savedFilterStore.getAllSavedFilters.some(
    (filter) => filter.id !== props.filter?.id && savedFilterKey(filter.name) === key,
  )
  return taken ? t('board.savedFilters.nameTaken') : ''
}

/**
 * Enregistre le nom. Un nom refusé garde le formulaire ouvert, l'erreur sous le champ.
 */
async function submit() {
  if (saving.value) return
  const clean = name.value.trim()
  nameError.value = nameProblem(clean)
  if (nameError.value) return

  saving.value = true
  try {
    if (props.filter) await savedFilterStore.updateSavedFilter(props.filter.id, { name: clean })
    else await savedFilterStore.createSavedFilter(clean, boardFilter.criteria)
  } catch (error) {
    if (httpStatus(error) === 409) nameError.value = t('board.savedFilters.nameTaken')
    else showError(t('board.savedFilters.saveFailed'))
    return
  } finally {
    saving.value = false
  }
  emit('close', true)
}

/**
 * Échap abandonne la saisie, sans atteindre les autres raccourcis.
 * @param event Touche pressée
 */
function onEscape(event: KeyboardEvent) {
  event.preventDefault()
  event.stopPropagation()
  emit('close', false)
}
</script>

<style scoped>
.saved-filter-form {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.5rem;
}

.field-label {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
}

.field-error {
  font-size: 0.75rem;
  color: var(--p-red-600);
}

.app-dark .field-error {
  color: var(--p-red-400);
}
</style>
