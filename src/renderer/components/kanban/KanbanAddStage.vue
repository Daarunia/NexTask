<template>
  <div class="btn-add-container">
    <Button v-if="!isAdding" class="btn-add-stage" data-testid="btn-add-stage" text @click="showInput">
      <i class="pi pi-plus absolute left-3"></i>
      <span>{{ t('board.addStage') }}</span>
    </Button>

    <div v-else class="flex gap-2 w-full">
      <input
        ref="nameInput"
        v-model="name"
        data-testid="stage-name-input"
        class="flex-1 p-2 rounded border"
        :placeholder="t('board.stageNamePlaceholder')"
        :aria-label="t('board.stageNamePlaceholder')"
        @keyup.enter="createStage"
      />

      <Button icon="pi pi-check" data-testid="btn-confirm-stage" @click="createStage" />
      <Button icon="pi pi-times" data-testid="btn-cancel-stage" severity="secondary" @click="cancel" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Button from 'primevue/button'
import { useStageStore } from '../../stores/Stage'
import type { Stage } from '../../types/stage.types'
import { useErrorToast } from '../../utils/toast.helper'

/**
 * Ajout d'une colonne en fin de tableau : bouton, puis saisie de son nom.
 */
const props = defineProps<{
  boardId: number // tableau de la colonne créée
  position: number // position de la colonne créée, après les autres
}>()

const emit = defineEmits<{
  created: [stage: Stage]
}>()

const stageStore = useStageStore()
const { t } = useI18n()
const showError = useErrorToast()

const nameInput = ref<HTMLInputElement | null>(null)
const isAdding = ref(false)
const name = ref('')

/**
 * Création de la colonne
 */
async function createStage() {
  // Nom nettoyé comme le titre des tâches (schéma zod de KanbanTaskDialog)
  const trimmed = name.value.trim()
  if (!trimmed) return

  let newStage: Stage

  try {
    newStage = await stageStore.saveStage(trimmed, props.position, props.boardId)
  } catch {
    // La saisie est conservée pour pouvoir réessayer
    showError(t('board.stageCreateFailed'), t('board.stageCreateFailedDetail'))
    return
  }

  emit('created', newStage)
  name.value = ''
  isAdding.value = false
}

function cancel() {
  name.value = ''
  isAdding.value = false
}

function showInput() {
  isAdding.value = true

  // Focus sur l'input
  nextTick(() => {
    nameInput.value?.focus()
  })
}
</script>

<style scoped>
@reference "tailwindcss";

.btn-add-container {
  @apply flex flex-col items-center justify-center min-w-[300px] overflow-x-auto rounded-lg ml-4 h-16 p-2;
  background-color: var(--p-surface-200);
}

.app-dark .btn-add-container {
  background-color: var(--p-surface-900);
}

.btn-add-stage {
  @apply flex items-center justify-center w-full;
  background-color: var(--p-surface-200);
}

.app-dark .btn-add-stage {
  background-color: var(--p-surface-900);
}
</style>
