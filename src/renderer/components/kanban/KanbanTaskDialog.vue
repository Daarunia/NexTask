<template>
  <!-- Largeur prévue pour la barre d'outils de l'éditeur Markdown de la description,
       élargie à la main par les bords (cf. useDialogWidthResize) -->
  <!-- Échap et un clic sur le fond passent par requestClose, qui protège une saisie
       non enregistrée. Le fond ne ferme que si le clic y commence (sélection de texte
       relâchée dehors sans effet) -->
  <Dialog
    :visible="visible"
    :modal="true"
    :dismissable-mask="true"
    :pt="dialogPt"
    :show-header="false"
    :draggable="true"
    :class="dialogWidth ? undefined : 'max-w-2xl w-full'"
    :style="dialogWidth ? { width: `${dialogWidth}px`, maxWidth: 'calc(100vw - 2rem)' } : undefined"
    @update:visible="onDialogVisible"
  >
    <!-- Bords gauche et droit, glissés ou aux flèches : élargissent le dialogue -->
    <DialogResizeHandle
      v-for="side in RESIZE_SIDES"
      :key="side"
      :data-testid="`task-dialog-resize-${side}`"
      :side="side"
      :value="dialogWidth ?? TASK_DIALOG_DEFAULT_WIDTH"
      :min="TASK_DIALOG_DEFAULT_WIDTH"
      :max="TASK_DIALOG_MAX_WIDTH"
      :aria-label="t('task.dialog.resizeWidth')"
      :title="t('task.dialog.resizeWidthHint')"
      @pointerdown="widthResize.start($event, side)"
      @dblclick="widthResize.reset()"
      @keydown="widthResize.onKeydown($event, side)"
    />

    <!-- Le contenu du Dialog est démonté à la fermeture, donc le formulaire repart
         de initialValues à chaque ouverture, sans erreur résiduelle -->
    <!-- Raccourcis d'enregistrement écoutés en capture : avant l'éditeur Markdown,
         qui réserve aussi Ctrl+S et Ctrl+Entrée -->
    <!-- Clé changée par « Enregistrer et nouvelle » : formulaire recréé, vide -->
    <Form
      :key="formKey"
      ref="formRef"
      v-slot="$form"
      :initialValues="initialValues"
      :resolver="resolver"
      data-testid="task-dialog"
      class="pt-4 flex flex-col gap-4 relative"
      @submit="onSubmit"
      @keydown.capture="onSaveShortcut"
      @dragenter="onFileDragEnter"
      @dragover="onFileDragOver"
      @dragleave="onFileDragLeave"
      @drop="onFileDrop"
    >
      <!-- Fichiers glissés sur le dialogue : déposés, ils sont joints à la tâche -->
      <div v-if="fileDragDepth > 0" data-testid="task-documents-drop" class="drop-overlay" aria-hidden="true">
        <i class="pi pi-paperclip" aria-hidden="true"></i>
        {{ liveTask ? t('documents.dropHere') : t('documents.saveFirst') }}
      </div>

      <!-- En-tête : nature du dialogue, tableau (s'il y en a plusieurs) et colonne de la tâche -->
      <div class="flex items-center justify-between gap-2 -mt-2">
        <span data-testid="task-dialog-heading" class="dialog-heading">
          {{ creationMode ? t('task.dialog.newTask') : t('task.dialog.editTask') }}
          <template v-if="boardName">
            · <span data-testid="task-dialog-board">{{ boardName }}</span>
          </template>
          <template v-if="stageName"> · {{ stageName }}</template>
          <template v-if="createdLabel">
            · <span data-testid="task-dialog-created">{{ createdLabel }}</span>
          </template>
        </span>
        <Button
          type="button"
          icon="pi pi-times"
          text
          rounded
          size="small"
          data-testid="task-close-btn"
          :aria-label="t('task.dialog.close')"
          @click="requestClose($event)"
        />
      </div>

      <!-- Titre : grand champ sans cadre, comme sur la carte -->
      <div class="flex flex-col gap-1 w-full -mt-4">
        <InputText
          id="inputValue"
          name="title"
          data-testid="task-title-input"
          class="title-input"
          :aria-label="t('task.dialog.title')"
          :placeholder="t('task.dialog.titlePlaceholder')"
        />
        <Message
          v-if="$form.title?.invalid"
          severity="error"
          size="small"
          variant="simple"
          data-testid="task-title-error"
        >
          {{ $form.title.error?.message }}
        </Message>
      </div>

      <!-- Description -->
      <!-- Description en Markdown : ouverte en aperçu si la tâche en a déjà une -->
      <FormField v-slot="$field" name="description">
        <component
          :is="KanbanMarkdownEditor"
          v-if="KanbanMarkdownEditor"
          id="description"
          :label="t('task.dialog.description')"
          testId="task-description"
          :placeholder="t('task.dialog.descriptionPlaceholder')"
          :modelValue="$field.value ?? ''"
          :startInPreview="!!initialValues.description?.trim()"
          @update:modelValue="(value: string) => $field.props.onChange({ value })"
        />
      </FormField>

      <!-- Checklist, valeur du formulaire = ChecklistEditorItem[], envoyée au serveur à l'enregistrement -->
      <FormField v-slot="$field" name="checklistItems">
        <KanbanTaskChecklist
          ref="checklistRef"
          :modelValue="$field.value ?? []"
          :error="$field.invalid ? $field.error?.message : undefined"
          :hasPendingChanges="hasPendingChanges"
          :taskTitle="$form.title?.value ?? ''"
          @update:modelValue="(value: ChecklistEditorItem[]) => $field.props.onChange({ value })"
        />
      </FormField>

      <!-- Documents joints, envoyés et supprimés aussitôt, hors du formulaire -->
      <TaskDocuments ref="documentsRef" :task="liveTask" />

      <!-- Réglages secondaires, sur deux colonnes -->
      <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
        <!-- Tags : valeur du formulaire = TagSelection[] -->
        <div class="flex flex-col gap-1 min-w-0">
          <span class="field-label"><i class="pi pi-tag" aria-hidden="true"></i>{{ t('task.dialog.tags') }}</span>
          <FormField v-slot="$field" name="tags">
            <KanbanTagSelect
              ref="tagSelectRef"
              :modelValue="$field.value ?? []"
              @update:modelValue="(value: TagSelection[]) => $field.props.onChange({ value })"
            />
          </FormField>
          <Message v-if="$form.tags?.invalid" severity="error" size="small" variant="simple">
            {{ $form.tags.error?.message }}
          </Message>
        </div>

        <!-- Version -->
        <div class="flex flex-col gap-1 min-w-0">
          <label for="version" class="field-label">
            <i class="pi pi-bookmark" aria-hidden="true"></i>{{ t('task.dialog.version') }}
          </label>
          <!-- Versions des paramètres proposées, toute autre version saisie au clavier -->
          <Select
            id="version"
            name="version"
            data-testid="task-version-select"
            :options="versions"
            optionLabel="label"
            optionValue="value"
            editable
            :placeholder="t('task.dialog.versionPlaceholder')"
            :pt="{ label: { maxlength: TASK_VERSION_MAX_LENGTH, spellcheck: false, autocomplete: 'off' } }"
          />
          <Message
            v-if="$form.version?.invalid"
            data-testid="task-version-error"
            severity="error"
            size="small"
            variant="simple"
          >
            {{ $form.version.error?.message }}
          </Message>
        </div>

        <!-- Date de début -->
        <div class="flex flex-col gap-1 min-w-0">
          <label for="startDate" class="field-label">
            <i class="pi pi-calendar" aria-hidden="true"></i>{{ t('task.dialog.startDate') }}
          </label>
          <DatePicker
            id="startDate"
            name="startDate"
            data-testid="task-startdate-input"
            showTime
            hourFormat="24"
            :stepMinute="settings.dateMinuteStep"
            showButtonBar
            :placeholder="t('task.dialog.startDatePlaceholder')"
          />
          <Message
            v-if="$form.startDate?.invalid"
            severity="error"
            size="small"
            variant="simple"
            data-testid="task-startdate-error"
          >
            {{ $form.startDate.error?.message }}
          </Message>
        </div>

        <!-- Échéance : un jour, sans heure -->
        <div class="flex flex-col gap-1 min-w-0">
          <label for="dueDate" class="field-label">
            <i class="pi pi-hourglass" aria-hidden="true"></i>{{ t('task.dueDate.label') }}
          </label>
          <DatePicker
            inputId="dueDate"
            name="dueDate"
            data-testid="task-duedate-input"
            showButtonBar
            :placeholder="t('task.dialog.dueDatePlaceholder')"
          />
          <Message
            v-if="$form.dueDate?.invalid"
            severity="error"
            size="small"
            variant="simple"
            data-testid="task-duedate-error"
          >
            {{ $form.dueDate.error?.message }}
          </Message>
        </div>

        <!-- Priorité, au clavier comme les autres listes -->
        <div class="flex flex-col gap-1 min-w-0">
          <label id="priority-label" for="priority" class="field-label">
            <i class="pi pi-flag" aria-hidden="true"></i>{{ t('task.priority.label') }}
          </label>
          <Select
            inputId="priority"
            name="priority"
            data-testid="task-priority-select"
            :options="priorities"
            optionLabel="label"
            optionValue="value"
            ariaLabelledby="priority-label"
          >
            <template #value="{ value }">
              <span v-if="value" class="flex items-center gap-2">
                <i :class="[PRIORITY_ICONS[value as TaskPriority], 'text-xs']" aria-hidden="true"></i>
                {{ t(`task.priority.${value}`) }}
              </span>
            </template>
            <template #option="{ option }">
              <span class="flex items-center gap-2">
                <i :class="[PRIORITY_ICONS[option.value as TaskPriority], 'text-xs']" aria-hidden="true"></i>
                {{ option.label }}
              </span>
            </template>
          </Select>
        </div>

        <!-- Répéter : valeur du formulaire = RecurrenceFormValue. Toute la largeur
             dès qu'une règle est choisie (résumé, règle personnalisée) -->
        <FormField
          v-slot="$field"
          name="recurrence"
          :class="[
            'min-w-0',
            { 'sm:col-span-2': $form.recurrence?.value?.preset && $form.recurrence.value.preset !== 'none' },
          ]"
        >
          <KanbanRecurrenceFields
            :modelValue="$field.value ?? defaultRecurrenceValue()"
            :startDate="$form.startDate?.value ?? null"
            :series="series"
            :error="$field.invalid ? $field.error?.message : undefined"
            @update:modelValue="(value) => $field.props.onChange({ value })"
            @need-start-date="$form.setFieldValue('startDate', defaultStartDate())"
          />
        </FormField>
      </div>

      <!-- Contenu reporté sur les prochaines occurrences (modification d'une
           occurrence). Masqué plutôt que retiré : le champ reste dans le formulaire. -->
      <div v-show="seriesLive && $form.recurrence?.value?.preset !== 'none'" class="flex items-center gap-2">
        <Checkbox inputId="applyToSeries" name="applyToSeries" binary data-testid="task-apply-to-series" />
        <label for="applyToSeries">{{ t('task.dialog.applyToSeries') }}</label>
      </div>

      <!-- Boutons : archivage à gauche (édition), annulation discrète, enregistrement à l'accent -->
      <div class="flex items-center gap-2 w-full pt-1">
        <Button
          v-if="!creationMode"
          type="button"
          icon="pi pi-box"
          :label="t('common.archive')"
          data-testid="task-archive-btn"
          severity="secondary"
          text
          @click="onArchive"
        />
        <Button
          v-if="!creationMode"
          type="button"
          icon="pi pi-copy"
          :label="t('task.dialog.duplicate')"
          v-tooltip.top="infoTooltip(t('task.dialog.duplicateHint'))"
          data-testid="task-duplicate-btn"
          severity="secondary"
          text
          @click="onDuplicate"
        />
        <span class="flex-1"></span>
        <Button
          ref="cancelButton"
          type="button"
          :label="t('common.cancel')"
          data-testid="task-cancel-btn"
          severity="secondary"
          text
          @click="requestClose($event)"
        />
        <!-- Bouton simple, et non submit : Entrée dans un champ garde l'enregistrement normal -->
        <Button
          v-if="creationMode"
          type="button"
          :label="t('task.dialog.saveAndNew')"
          v-tooltip.top="infoTooltip(t('task.dialog.saveAndNewShortcut'))"
          data-testid="task-save-new-btn"
          severity="secondary"
          outlined
          @click="submit(true)"
        />
        <Button
          type="submit"
          :label="t('common.save')"
          v-tooltip.top="infoTooltip(t('task.dialog.saveShortcut'))"
          data-testid="task-save-btn"
        />
      </div>
    </Form>
  </Dialog>
</template>

<script setup lang="ts">
import { ref, shallowRef, computed, watch, nextTick, PropType, type Component } from 'vue'
import { Form, FormField, type FormSubmitEvent } from '@primevue/forms'
import { zodResolver } from '@primevue/forms/resolvers/zod'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import DatePicker from 'primevue/datepicker'
import Button from 'primevue/button'
import Message from 'primevue/message'
import Checkbox from 'primevue/checkbox'
import KanbanTagSelect from './KanbanTagSelect.vue'
import KanbanRecurrenceFields from './KanbanRecurrenceFields.vue'
import KanbanTaskChecklist from './KanbanTaskChecklist.vue'
import TaskDocuments from '../TaskDocuments.vue'
import DialogResizeHandle from '../DialogResizeHandle.vue'
import { type ChecklistEditorItem, newChecklistEditorItem } from '../ChecklistItemsEditor.vue'
import { Task, TaskInput, TaskUpdateInput } from '../../types/task.types'
import { TagSelection } from '../../types/tag.types'
import { taskFormSchema, TaskFormValues } from '../../schemas/task.schema'
import type { RecurrenceInput, RecurrenceStatus, RecurrenceSummary } from '@core/shared/recurrence.constants'
import { useTaskStore } from '../../stores/Task'
import { useTagStore } from '../../stores/Tag'
import { useStageStore } from '../../stores/Stage'
import { useBoardStore } from '../../stores/Board'
import { useSettingsStore } from '../../stores/Settings'
import { getLogger } from '../../utils/logger'
import { useErrorToast, useUndoToast } from '../../utils/toast.helper'
import { isConfirmOpen, useDangerConfirm } from '../../utils/confirm.helper'
import { useConfirm } from 'primevue/useconfirm'
import { compareTagNames } from '../../utils/tag.helper'
import { infoTooltip } from '../../utils/tooltip.helper'
import { PRIORITY_ICONS } from '../../constants/priority.constants'
import { DEFAULT_TASK_PRIORITY, TASK_PRIORITIES, type TaskPriority } from '@core/shared/task.constants'
import { toChecklistInput } from '../../utils/checklist.helper'
import { dayLabel } from '../../utils/date.helper'
import { dayKey, parseDayKey } from '@core/shared/day.helper'
import { type DialogResizeSide, useDialogWidthResize } from '../../utils/dialogWidth.helper'
import {
  TASK_DIALOG_DEFAULT_WIDTH,
  TASK_DIALOG_MAX_WIDTH,
  TASK_VERSION_MAX_LENGTH,
} from '@core/shared/settings.constants'
import {
  defaultRecurrenceValue,
  sameRecurrenceInput,
  summaryToInput,
  toRecurrenceInput,
  toRecurrenceValue,
} from '../../utils/recurrence.helper'
import { useI18n } from 'vue-i18n'

// Éditeur Markdown (md-editor-v3 et CodeMirror) dans un chunk à part, chargé à la
// première ouverture du dialogue pour ne pas occuper de mémoire avant, et attendu
// avant de l'afficher. Le formulaire s'affiche d'un bloc, sans que la description
// apparaisse après coup et décale les champs suivants (et le popover des tags
// ouvert dessus).
const KanbanMarkdownEditor = shallowRef<Component | null>(null)

/** Charge l'éditeur Markdown une seule fois. */
async function loadMarkdownEditor() {
  KanbanMarkdownEditor.value ??= (await import('./KanbanMarkdownEditor.vue')).default
}

// Props
const props = defineProps({
  modelValue: {
    type: Boolean,
    required: true,
  },
  stageId: {
    type: Number,
    required: true,
  },
  position: {
    type: Number,
    required: true,
  },
  editTask: {
    type: Object as PropType<Task | null | undefined>,
  },
  creationMode: {
    type: Boolean,
    required: true,
  },
  // Tags pré-remplis à la création
  defaultTags: {
    type: Array as PropType<TagSelection[]>,
    default: () => [],
  },
  // Date de début pré-remplie à la création (jour choisi au Planning)
  initialStartDate: {
    type: Date as PropType<Date | null>,
    default: null,
  },
  // Titre pré-rempli à la création (repris de l'ajout rapide de l'app Android)
  initialTitle: {
    type: String,
    default: '',
  },
})

// Emits
const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'task-saved', task: Task): void
  (e: 'archive-task', task: Task): void
  (e: 'duplicate-task', task: Task): void
}>()

// Paramètres : versions proposées et version par défaut
const settings = useSettingsStore()
const { t } = useI18n()

// State
const visible = ref(false) // suit modelValue, une fois l'éditeur prêt
const stageId = ref(props.stageId)
const position = ref(props.position)

// Largeur élargie à la main, null pour la largeur par défaut. Relue des paramètres
// à chaque ouverture, enregistrée à la fin de chaque geste.
const RESIZE_SIDES: DialogResizeSide[] = ['left', 'right']
const dialogWidth = ref<number | null>(settings.taskDialogWidth)
const widthResize = useDialogWidthResize(dialogWidth, (width) => {
  settings.set('taskDialogWidth', width).catch((error: unknown) => {
    logger.warn('Largeur du dialogue de tâche non enregistrée :', error)
  })
})
watch(visible, (open) => {
  if (open) dialogWidth.value = settings.taskDialogWidth
})

// Valeurs de départ du formulaire, relues par <Form> à chaque ouverture
const initialValues = ref<TaskFormValues>(defaultValues())

/**
 * Versions proposées : celles des paramètres, plus celle de la tâche éditée
 * si elle n'y figure plus (retirée depuis), pour ne pas vider le champ.
 */
const versions = computed(() => {
  const list = [...settings.taskVersions]
  const current = props.editTask?.version
  if (!props.creationMode && current && !list.includes(current)) list.push(current)
  return list.map((version) => ({ label: version, value: version }))
})

// Priorités proposées, calculées pour suivre la langue de l'interface
const priorities = computed(() => TASK_PRIORITIES.map((value) => ({ label: t(`task.priority.${value}`), value })))

const resolver = zodResolver(taskFormSchema)

// Logger & Store
const logger = getLogger()
const taskStore = useTaskStore()
const stageStore = useStageStore()
const boardStore = useBoardStore()
const tagStore = useTagStore()
const showError = useErrorToast()
const showUndo = useUndoToast()
const confirm = useConfirm()
const confirmDanger = useDangerConfirm()

// Série de la tâche modifiée, dans son dernier état connu (absente à la création)
const series = computed(() =>
  props.creationMode || !props.editTask
    ? null
    : (taskStore.getRecurrence(props.editTask.recurrenceId) ?? props.editTask.recurrence ?? null),
)

// Tâche modifiée dans son dernier état connu : ses documents changent sans
// passer par le formulaire. Null à la création.
const liveTask = computed<Task | null>(() => {
  if (props.creationMode || !props.editTask) return null
  const id = props.editTask.id
  return taskStore.getAllTasks.find((task) => task.id === id) ?? props.editTask
})

// Section des documents, qui reçoit les fichiers déposés sur le dialogue
const documentsRef = ref<InstanceType<typeof TaskDocuments> | null>(null)

// Profondeur des entrées de glisser-déposer de fichiers, l'événement se
// répétant à chaque élément survolé : le cadre de dépôt reste affiché jusqu'à
// la dernière sortie
const fileDragDepth = ref(0)

/**
 * Vrai si le glisser-déposer porte des fichiers (pas un texte sélectionné).
 * @param event Événement de glisser-déposer
 */
function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes('Files') ?? false
}

/** Fichiers qui entrent au-dessus du dialogue. */
function onFileDragEnter(event: DragEvent) {
  if (!carriesFiles(event)) return
  event.preventDefault()
  fileDragDepth.value += 1
}

/** Fichiers qui passent au-dessus du dialogue : le dépôt est accepté. */
function onFileDragOver(event: DragEvent) {
  if (!carriesFiles(event)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = liveTask.value ? 'copy' : 'none'
}

/** Fichiers qui quittent un élément du dialogue. */
function onFileDragLeave(event: DragEvent) {
  if (!carriesFiles(event)) return
  fileDragDepth.value = Math.max(0, fileDragDepth.value - 1)
}

/**
 * Fichiers déposés sur le dialogue, joints à la tâche. Un dossier ne peut pas
 * être joint : il est écarté, avec un message.
 * @param event Dépôt
 */
function onFileDrop(event: DragEvent) {
  if (!carriesFiles(event)) return
  event.preventDefault()
  fileDragDepth.value = 0
  if (!liveTask.value || !event.dataTransfer) return

  const items = [...event.dataTransfer.items].filter((item) => item.kind === 'file')
  const files = items.flatMap((item) => {
    const file = item.getAsFile()
    return file && !item.webkitGetAsEntry()?.isDirectory ? [file] : []
  })
  if (files.length < items.length) showError(t('documents.folderSkipped'), t('documents.folderSkippedDetail'))
  documentsRef.value?.addFiles(files)
}

// Série encore en cours (active ou en pause) : modifiable et arrêtable depuis la tâche
const seriesLive = computed(() => !!series.value && series.value.status !== 'ended')

// Colonne de la tâche, affichée dans l'en-tête
const stage = computed(() => stageStore.getAllStages.find((candidate) => candidate.id === stageId.value))
const stageName = computed(() => stage.value?.name ?? '')

// Tableau de la colonne, affiché devant elle dans l'en-tête quand il y a plusieurs tableaux
const boardName = computed(() => {
  const boards = boardStore.getAllBoards
  if (boards.length < 2) return ''
  return boards.find((board) => board.id === stage.value?.boardId)?.name ?? ''
})

// Jour de création de la tâche modifiée, affiché dans l'en-tête après sa colonne
const createdLabel = computed(() => {
  const createdAt = props.creationMode ? undefined : props.editTask?.createdAt
  return createdAt ? t('task.dialog.createdOn', { date: dayLabel(new Date(createdAt)) }) : ''
})

/**
 * Archive la tâche éditée (le tableau s'en charge, annulation comprise) et ferme le dialogue.
 */
function onArchive() {
  if (!props.editTask) return
  emit('archive-task', props.editTask)
  visible.value = false
}

/**
 * Duplique la tâche telle qu'enregistrée (le tableau s'en charge) et ferme le
 * dialogue, comme l'archivage. Une saisie non enregistrée n'est pas reprise.
 */
function onDuplicate() {
  if (!props.editTask) return
  emit('duplicate-task', props.editTask)
  visible.value = false
}

// Bouton Annuler, ancre de la confirmation d'abandon demandée au clavier
const cancelButton = ref<{ $el: HTMLElement } | null>(null)

// Clic commencé sur le fond, que le Dialog referme au relâchement (cf. onDialogVisible)
let backdropPressed = false

// Fond du Dialog : ses gestionnaires s'ajoutent à ceux de PrimeVue, appelés avant
const dialogPt = {
  mask: {
    onMousedown: (event: MouseEvent) => {
      backdropPressed = event.target === event.currentTarget
    },
    onMouseup: () => {
      backdropPressed = false
    },
  },
}

/**
 * Le Dialog demande sa fermeture (Échap ou clic sur le fond). Après un clic
 * sur le fond, la demande attend la fin du clic : la bulle de confirmation,
 * ouverte avant, le prendrait pour un clic extérieur et se refermerait.
 * @param open Nouvel état demandé
 */
function onDialogVisible(open: boolean) {
  if (open) return
  if (backdropPressed) setTimeout(() => requestClose())
  else requestClose()
}

/**
 * Fermeture demandée par la croix, Annuler, Échap ou un clic sur le fond. Une
 * saisie non enregistrée n'est abandonnée qu'après confirmation, dans une bulle
 * ancrée sur le bouton cliqué (Annuler pour Échap et le fond). Échap referme
 * d'abord une bulle déjà ouverte, le dialogue reste alors affiché.
 * @param event Clic sur la croix ou Annuler, absent pour Échap et le fond
 */
function requestClose(event?: MouseEvent) {
  if (!event && isConfirmOpen()) {
    confirm.close()
    return
  }

  if (!hasPendingChanges()) {
    visible.value = false
    return
  }

  confirmDanger({
    target: (event?.currentTarget as HTMLElement | undefined) ?? cancelButton.value?.$el,
    message: t('task.dialog.discardConfirm'),
    acceptLabel: t('task.dialog.discard'),
    accept: () => {
      visible.value = false
    },
  })
}

// Sélecteur de tags, pour enregistrer un renommage en cours avant la tâche
const tagSelectRef = ref<InstanceType<typeof KanbanTagSelect> | null>(null)

// Checklist, pour ajouter le point en cours de saisie avant un enregistrement au clavier
const checklistRef = ref<InstanceType<typeof KanbanTaskChecklist> | null>(null)

// Formulaire, soumis aussi par les raccourcis clavier (même validation que le bouton
// Enregistrer). Ses valeurs courantes (`states`) disent si une saisie est en cours.
const formRef = ref<{ submit: () => void; states: Record<string, { value: unknown } | undefined> } | null>(null)

// Sauvegarde en cours
const saving = ref(false)

// Création suivante demandée (« Enregistrer et nouvelle »), lue par la soumission en cours
let createAnother = false

// Clé du formulaire, changée pour le recréer vide après « Enregistrer et nouvelle »
const formKey = ref(0)

/**
 * Soumet le formulaire comme le bouton Enregistrer, validation comprise.
 * @param another Vrai pour enchaîner sur une nouvelle tâche (création seulement)
 */
function submit(another = false) {
  createAnother = another && props.creationMode
  // Le champ « Ajouter un point » garde le focus, son texte n'est pas encore dans la liste
  checklistRef.value?.commitPending()
  formRef.value?.submit()
}

/**
 * Après « Enregistrer et nouvelle » : formulaire vidé pour la tâche suivante,
 * placée juste après celle créée (ou de nouveau tout en haut), titre prêt à la
 * saisie.
 */
async function startNextTask() {
  if (settings.newTaskPosition !== 'top') position.value += 1
  initialValues.value = defaultValues()
  formKey.value += 1
  await nextTick()
  document.getElementById('inputValue')?.focus()
}

// Sync ouverture / fermeture. Le dialogue est monté à sa première ouverture,
// modelValue déjà vrai : d'où `immediate`
watch(
  () => props.modelValue,
  async (val) => {
    if (val) {
      stageId.value = props.stageId
      position.value = props.position

      if (props.creationMode) {
        initialValues.value = defaultValues()
      } else if (props.editTask) {
        // La date arrive en chaîne ISO via HTTP, on la reconvertit en Date pour le DatePicker
        const startDate = props.editTask.startDate ? new Date(props.editTask.startDate) : null
        initialValues.value = {
          title: props.editTask.title,
          description: props.editTask.description,
          version: props.editTask.version,
          priority: props.editTask.priority ?? DEFAULT_TASK_PRIORITY,
          startDate,
          dueDate: props.editTask.dueDate ? parseDayKey(props.editTask.dueDate) : null,
          tags: toTagSelection(props.editTask),
          checklistItems: toChecklistItems(props.editTask),
          recurrence: toRecurrenceValue(series.value, startDate),
          applyToSeries: true,
        }
      }

      // Éditeur prêt avant l'affichage (chargé une fois, à la première ouverture)
      try {
        await loadMarkdownEditor()
      } catch (error) {
        logger.error("Chargement de l'éditeur Markdown impossible", error)
      }
      // Fermé entre-temps : ne pas le rouvrir
      if (!props.modelValue) return
    }

    visible.value = val
  },
  { immediate: true },
)

watch(visible, (val) => {
  // Cadre de dépôt jamais laissé d'une ouverture à l'autre (glisser-déposer interrompu)
  fileDragDepth.value = 0
  emit('update:modelValue', val)
})

// Valeurs par défaut d'une nouvelle tâche
function defaultValues(): TaskFormValues {
  return {
    title: props.initialTitle,
    description: '',
    version: settings.defaultTaskVersion,
    priority: DEFAULT_TASK_PRIORITY,
    startDate: props.initialStartDate,
    dueDate: null,
    tags: props.defaultTags.map((tag) => ({ ...tag })),
    checklistItems: [],
    recurrence: defaultRecurrenceValue(),
    applyToSeries: true,
  }
}

/** Date de début proposée quand une répétition est choisie sans date : aujourd'hui à 09:00. */
function defaultStartDate(): Date {
  const date = new Date()
  date.setHours(9, 0, 0, 0)
  return date
}

/**
 * Répétition à envoyer à la modification d'une tâche : rien si la règle de
 * sa série n'a pas changé (la série garde son calendrier), `null` pour arrêter
 * une série en cours, sinon la nouvelle règle.
 * @param input Règle choisie, null pour « Ne pas répéter »
 */
function recurrenceChange(input: RecurrenceInput | null): RecurrenceInput | null | undefined {
  const current = seriesLive.value && series.value ? summaryToInput(series.value) : null
  if (!input) return current ? null : undefined
  return current && sameRecurrenceInput(input, current) ? undefined : input
}

/**
 * Rend à une série arrêtée depuis le formulaire son état d'avant (bouton
 * « Annuler » du toast) : active, elle repart sans rattrapage (de maintenant
 * selon le calendrier, en attente de l'archivage sinon) ; en pause, elle y reste
 * @param id Id de la série
 * @param status État de la série avant l'arrêt
 */
async function resumeSeries(id: number, status: RecurrenceStatus) {
  try {
    await taskStore.updateRecurrenceStatus(id, status)
  } catch {
    showError(t('task.dialog.undoFailed'), t('task.dialog.resumeFailedDetail'))
  }
}

/**
 * Tags d'une tâche existante en valeur de formulaire, triés par nom actuel.
 * Les tags supprimés depuis le chargement de la tâche sont écartés ; un tag que
 * le cache ne connaît pas encore est gardé avec le nom porté par la tâche, pour
 * ne pas le retirer en silence à l'enregistrement.
 * @param task Tâche éditée
 */
function toTagSelection(task: Task): TagSelection[] {
  return (task.tags ?? [])
    .filter((t) => !tagStore.wasDeleted(t.id))
    .map((t) => tagStore.getTagById(t.id) ?? t)
    .sort(compareTagNames)
    .map((tag) => ({ id: tag.id, name: tag.name }))
}

/**
 * Points de la checklist d'une tâche existante en valeur de formulaire, dans
 * leur ordre, avec une nouvelle clé de rendu à chaque ouverture
 * @param task Tâche éditée
 */
function toChecklistItems(task: Task): ChecklistEditorItem[] {
  return (task.checklist?.items ?? []).map((item) =>
    newChecklistEditorItem(item.text, { id: item.id, isChecked: item.isChecked }),
  )
}

/**
 * Noms des tags à envoyer au serveur. Un tag existant est converti en son nom
 * actuel (il a pu être renommé depuis le menu d'édition, renvoyer l'ancien nom
 * recréerait un tag) et un tag supprimé entre-temps est ignoré. Un tag sans id,
 * que le sélecteur ne produit plus (création immédiate), ou inconnu du cache,
 * garde le nom de la sélection.
 * @param selection Valeur du champ tags
 */
function toTagNames(selection: TagSelection[]): string[] {
  return selection.flatMap((selected) => {
    if (selected.id === undefined) return [selected.name]
    if (tagStore.wasDeleted(selected.id)) return []

    return [tagStore.getTagById(selected.id)?.name ?? selected.name]
  })
}

/**
 * Vrai si le formulaire ouvert diffère de ses valeurs de départ, donc si
 * quitter le tableau ferait perdre une saisie. Faux une fois le dialogue
 * fermé. Réactif, il peut être lu dans un rendu (toast d'un modèle créé, P6).
 */
function hasPendingChanges(): boolean {
  const states = formRef.value?.states
  if (!states) return false

  return Object.entries(initialValues.value).some(([name, initial]) => {
    const state = states[name]
    return state !== undefined && JSON.stringify(state.value ?? null) !== JSON.stringify(initial ?? null)
  })
}

/**
 * Ctrl+S ou Ctrl+Entrée (Cmd sur macOS), depuis n'importe quel champ :
 * enregistre la tâche comme le bouton Enregistrer, validation comprise.
 * Ctrl+Maj+Entrée enregistre et enchaîne sur une nouvelle tâche (création).
 * @param event Touche pressée dans le formulaire
 */
function onSaveShortcut(event: KeyboardEvent) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return
  const another = event.shiftKey && event.key === 'Enter'
  if (event.shiftKey && !another) return
  if (event.key !== 'Enter' && event.key.toLowerCase() !== 's') return

  // Ni enregistrement de la page par le navigateur, ni nouvelle ligne dans l'éditeur
  event.preventDefault()
  event.stopPropagation()
  if (event.repeat) return

  submit(another)
}

// Soumission, sachant que <Form> émet submit même si la validation échoue
function onSubmit({ valid, values }: FormSubmitEvent) {
  const another = createAnother
  createAnother = false

  if (!valid) {
    logger.debug('Formulaire de tâche invalide, sauvegarde annulée')
    return
  }

  void saveTask(values as TaskFormValues, another)
}

/**
 * Sauvegarde (valeurs déjà validées et nettoyées par le schéma)
 * @param values Valeurs du formulaire
 * @param another Vrai pour garder le dialogue ouvert sur une nouvelle tâche
 */
async function saveTask(values: TaskFormValues, another = false) {
  // Une seule à la fois : un double clic ou un raccourci répété ne crée pas la tâche deux fois
  if (saving.value) return
  saving.value = true

  logger.debug('Début sauvegarde tâche :', {
    stageId: stageId.value,
    title: values.title,
    version: values.version,
    position: position.value,
  })

  try {
    // Une création, un renommage ou une suppression de tag peut être encore en
    // vol (nom tapé puis clic direct sur Save) : le sélecteur termine tout et
    // renvoie la sélection finale, les valeurs de soumission étant figées au clic.
    // Un renommage refusé laisse le nom d'origine, avec lequel la tâche est enregistrée.
    const selection = (await tagSelectRef.value?.settle()) ?? values.tags
    const tagNames = toTagNames(selection)
    const recurrenceInput = toRecurrenceInput(values.recurrence, values.startDate)
    const dueDate = values.dueDate ? dayKey(values.dueDate) : null

    let savedTask: Task | undefined
    let stopped: Pick<RecurrenceSummary, 'id' | 'status'> | null = null

    if (props.creationMode) {
      const newTask: TaskInput = {
        stageId: stageId.value,
        title: values.title,
        version: values.version,
        priority: values.priority,
        position: position.value,
        description: values.description,
        isHistorized: false,
        historizationDate: undefined,
        startDate: values.startDate,
        dueDate,
        tags: tagNames,
        checklistItems: toChecklistInput(values.checklistItems),
        ...(recurrenceInput && { recurrence: recurrenceInput }),
      }

      savedTask = await taskStore.saveTask(newTask)
      logger.info('Tâche créée avec succès', savedTask)
    } else if (props.editTask) {
      // Sans position : le dialogue ne déplace pas la carte, et la place affichée
      // peut différer de la position enregistrée (trous laissés par un archivage)
      const updatedTask: TaskUpdateInput = {
        id: props.editTask.id,
        stageId: stageId.value,
        title: values.title,
        version: values.version,
        priority: values.priority,
        description: values.description,
        isHistorized: props.editTask.isHistorized,
        historizationDate: props.editTask.historizationDate,
        startDate: values.startDate,
        dueDate,
        tags: tagNames,
        // Toujours envoyée, seule une liste de textes modifiée part dans la série (applyToSeries)
        checklistItems: toChecklistInput(values.checklistItems),
        recurrence: recurrenceChange(recurrenceInput),
        applyToSeries: values.applyToSeries,
      }
      if (updatedTask.recurrence === null && series.value) {
        stopped = { id: series.value.id, status: series.value.status }
      }

      savedTask = await taskStore.updateTask(updatedTask)
      logger.info('Tâche mise à jour avec succès', savedTask)
    } else {
      logger.error('Aucune tâche à mettre à jour')
      return
    }

    if (savedTask) {
      emit('task-saved', savedTask)
    }

    // Série arrêtée : annulable quelques secondes, elle retrouve alors son état
    if (stopped) {
      const { id, status } = stopped
      showUndo(t('task.dialog.seriesStopped'), { detail: savedTask?.title, undo: () => resumeSeries(id, status) })
    }

    if (another) await startNextTask()
    else emit('update:modelValue', false)
  } catch (error) {
    // Le dialogue reste ouvert : la saisie n'est pas perdue et peut être renvoyée
    logger.error('Erreur lors de la sauvegarde', error)
    showError(t('task.dialog.saveFailed'), t('task.dialog.saveFailedDetail'))
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.dialog-heading {
  font-size: 0.875rem;
  color: var(--p-text-muted-color);
}

/* Cadre de dépôt de fichiers, par-dessus tout le formulaire. Sans pointeur :
   les événements de glisser-déposer restent sur les éléments du formulaire */
.drop-overlay {
  position: absolute;
  inset: 0.5rem -0.5rem -0.5rem;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  border: 2px dashed var(--p-primary-color);
  border-radius: var(--p-border-radius-md);
  background-color: color-mix(in srgb, var(--p-content-background) 85%, transparent);
  color: var(--p-primary-color);
  font-weight: 600;
  pointer-events: none;
}

/* Titre mis en avant : grand, sans cadre, souligné au focus */
.title-input {
  font-size: 1.375rem;
  font-weight: 600;
  padding: 0.125rem 0 0.375rem;
  border-width: 0 0 1px;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
</style>
