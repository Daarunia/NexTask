<template>
  <div class="flex items-center justify-between mb-3">
    <template v-if="editing">
      <input
        :id="`stage-input-${stage.id}`"
        ref="nameInput"
        data-testid="stage-edit-input"
        v-model="editedName"
        @keyup.enter="save"
        @keyup.esc="cancel"
        @blur="save"
        class="border rounded px-2 py-1 text-lg w-full"
      />
    </template>
    <div v-else class="flex items-center gap-2 min-w-0">
      <h2 data-testid="stage-title" class="stage-handle cursor-grab text-lg" @dblclick="$emit('start-rename')">
        {{ stage.name }}
      </h2>
      <!-- Nombre de cartes affichées, sur le total de la colonne quand un filtre est actif -->
      <span data-testid="stage-count" class="stage-count">
        {{ count }}
      </span>
    </div>

    <!-- Menu -->
    <Button icon="pi pi-ellipsis-v" data-testid="btn-stage-menu" @click="(event) => $emit('menu', event)" text />
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import Button from 'primevue/button'
import type { Stage } from '../../types/stage.types'

/**
 * En-tête d'une colonne dépliée : nom (double-clic pour le renommer sur
 * place), compteur de cartes et bouton de son menu.
 */
const props = defineProps<{
  stage: Stage
  count: string // compteur affiché, cf. stageCountLabel
  editing: boolean // nom en cours de modification
}>()

const emit = defineEmits<{
  'start-rename': []
  rename: [name: string] // nom nettoyé, non vide
  'cancel-rename': []
  menu: [event: Event]
}>()

const nameInput = ref<HTMLInputElement | null>(null)
const editedName = ref('') // nom temporaire pour l'édition
// Édition encore ouverte de ce côté : fermée dès Entrée ou Échap, sans attendre
// que le tableau fasse redescendre `editing`
let open = false

// Édition commencée (double-clic ou menu) : saisie préremplie, sélectionnée
watch(
  () => props.editing,
  (editing) => {
    open = editing
    if (!editing) return
    editedName.value = props.stage.name
    nextTick(() => {
      nameInput.value?.focus()
      nameInput.value?.select()
    })
  },
)

/**
 * Valide le nouveau nom (Entrée ou perte du focus). Un nom vide est ignoré,
 * l'édition reste alors ouverte.
 */
function save() {
  // Le retrait de l'input (après Échap ou Entrée) peut déclencher un blur :
  // on ignore cet appel si l'édition est déjà terminée ou annulée.
  if (!props.editing || !open) return

  const name = editedName.value.trim()
  if (!name) return
  open = false
  emit('rename', name)
}

/**
 * Abandonne l'édition (Échap), le nom reste inchangé.
 */
function cancel() {
  open = false
  emit('cancel-rename')
}
</script>
