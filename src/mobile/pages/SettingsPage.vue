<template>
  <section class="page" data-testid="settings-page">
    <PageHeader :title="section ? section.label : t('settings.title')" :back="!!section" />

    <!-- Familles de réglages -->
    <div v-if="!section" class="page-scroll">
      <div v-for="(group, index) in groups" :key="index" class="settings-group">
        <button
          v-for="entry in group"
          :key="entry.id"
          type="button"
          class="settings-entry"
          :data-testid="`settings-${entry.id}`"
          @click="open(entry)"
        >
          <i :class="['pi', entry.icon]" aria-hidden="true"></i>
          <span class="min-w-0 flex-1">
            <span class="block">{{ entry.label }}</span>
            <span v-if="entry.hint" class="muted block truncate">{{ entry.hint }}</span>
          </span>
          <i class="pi pi-chevron-right muted" aria-hidden="true"></i>
        </button>
      </div>
    </div>

    <div v-else class="page-scroll">
      <SettingsSection title="" class="settings-detail">
        <ServerSetting v-if="section.id === 'server'" />

        <template v-else-if="section.id === 'appearance'">
          <SettingsRow
            :label="t('settings.appearance.language')"
            :description="t('settings.appearance.languageDescription')"
            stacked
          >
            <Select
              v-model="language"
              data-testid="setting-language"
              :options="languages"
              optionLabel="label"
              optionValue="value"
              fluid
              :aria-label="t('settings.appearance.language')"
            />
          </SettingsRow>
          <SettingsRow :label="t('settings.appearance.mode')" stacked>
            <SelectButton
              v-model="theme"
              data-testid="settings-mode"
              :options="modes"
              optionLabel="label"
              optionValue="value"
              :allowEmpty="false"
              fluid
            />
          </SettingsRow>
          <SettingsRow :label="t('settings.appearance.accent')" stacked><PrimaryColorPicker /></SettingsRow>
        </template>

        <SettingsRow
          v-else-if="section.id === 'notifications'"
          :label="t('settings.notifications.reminders')"
          :description="t('mobile.remindersDescription')"
        >
          <ToggleSwitch
            v-model="notificationsEnabled"
            data-testid="settings-notifications-toggle"
            :ariaLabel="t('settings.notifications.reminders')"
          />
        </SettingsRow>

        <template v-else-if="section.id === 'tasks'">
          <SettingsRow
            :label="t('settings.tasks.versions')"
            :description="t('settings.tasks.versionsDescription')"
            stacked
          >
            <TaskVersionsSetting />
          </SettingsRow>
          <SettingsRow
            :label="t('settings.tasks.newTaskPosition')"
            :description="t('settings.tasks.newTaskPositionDescription')"
            stacked
          >
            <SelectButton
              v-model="newTaskPosition"
              :options="positions"
              optionLabel="label"
              optionValue="value"
              :allowEmpty="false"
              fluid
            />
          </SettingsRow>
          <SettingsRow
            :label="t('settings.tasks.rememberFilter')"
            :description="t('settings.tasks.rememberFilterDescription')"
          >
            <ToggleSwitch v-model="rememberTagFilter" :ariaLabel="t('settings.tasks.rememberFilter')" />
          </SettingsRow>
        </template>

        <TagsSetting v-else-if="section.id === 'tags'" />
        <RecurrencesSetting v-else-if="section.id === 'recurrences'" />

        <template v-else-if="section.id === 'data'">
          <SettingsRow :label="t('settings.data.purge')" :description="t('settings.data.purgeDescription')">
            <ToggleSwitch v-model="archivePurgeEnabled" :ariaLabel="t('settings.data.purge')" />
          </SettingsRow>
          <SettingsRow :label="t('settings.data.purgeDays')" stacked>
            <SelectButton
              v-model="archivePurgeDays"
              :options="purgeDays"
              optionLabel="label"
              optionValue="value"
              :allowEmpty="false"
              :disabled="!settings.archivePurgeEnabled"
              fluid
            />
          </SettingsRow>
          <DocumentsSetting />
          <SettingsRow :label="t('settings.data.autoBackup')" :description="t('server.autoBackupDescription')">
            <ToggleSwitch v-model="autoBackupEnabled" :ariaLabel="t('settings.data.autoBackup')" />
          </SettingsRow>
        </template>

        <SettingsRow
          v-else-if="section.id === 'about'"
          :label="newVersion ? t('mobile.updateAvailable', { version: newVersion }) : `NexTask ${APP_VERSION}`"
          :description="newVersion ? t('mobile.updateDescription') : t('settings.about.releaseNotesDescription')"
          stacked
        >
          <Button
            :label="newVersion ? t('mobile.download') : t('settings.about.releaseNotes')"
            :icon="newVersion ? 'pi pi-download' : 'pi pi-external-link'"
            :severity="newVersion ? undefined : 'secondary'"
            data-testid="btn-release"
            @click="openRelease"
          />
        </SettingsRow>
      </SettingsSection>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, type WritableComputedRef } from 'vue'
import Button from 'primevue/button'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import ToggleSwitch from 'primevue/toggleswitch'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { type AppSettings, SUPPORTED_LOCALES } from '@core/shared/settings.constants'
import PrimaryColorPicker from '../../renderer/components/PrimaryColorPicker.vue'
import DocumentsSetting from '../../renderer/components/settings/DocumentsSetting.vue'
import RecurrencesSetting from '../../renderer/components/settings/RecurrencesSetting.vue'
import ServerSetting from '../../renderer/components/settings/ServerSetting.vue'
import SettingsRow from '../../renderer/components/settings/SettingsRow.vue'
import SettingsSection from '../../renderer/components/settings/SettingsSection.vue'
import TagsSetting from '../../renderer/components/settings/TagsSetting.vue'
import TaskVersionsSetting from '../../renderer/components/settings/TaskVersionsSetting.vue'
import { currentSystemLocale, LANGUAGE_NAMES } from '../../renderer/i18n'
import { useSettingsStore } from '../../renderer/stores/Settings'
import { useErrorToast } from '../../renderer/utils/toast.helper'
import PageHeader from '../components/PageHeader.vue'
import { APP_VERSION, checkRelease, newVersion, openReleasePage } from '../utils/release'

/**
 * Paramètres de l'app Android : une famille par écran. Ceux du bureau (fenêtre,
 * démarrage, raccourcis…) n'y sont pas, ceux des données sont ceux du serveur.
 */
interface Entry {
  id: string
  icon: string
  label: string
  hint?: string
}

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const settings = useSettingsStore()
const showError = useErrorToast()

const groups = computed<Entry[][]>(() => [
  [{ id: 'server', icon: 'pi-server', label: t('server.settingsAddress'), hint: globalThis.server.url }],
  [
    { id: 'appearance', icon: 'pi-palette', label: t('settings.appearance.title') },
    { id: 'notifications', icon: 'pi-bell', label: t('settings.notifications.title') },
  ],
  [
    { id: 'tasks', icon: 'pi-check-square', label: t('settings.tasks.title') },
    { id: 'tags', icon: 'pi-tags', label: t('settings.tags.title') },
    { id: 'recurrences', icon: 'pi-replay', label: t('settings.recurrences.title') },
  ],
  [
    { id: 'archives', icon: 'pi-box', label: t('settings.data.archives') },
    { id: 'data', icon: 'pi-database', label: t('settings.data.title') },
  ],
  [
    {
      id: 'about',
      icon: 'pi-info-circle',
      label: t('settings.about.title'),
      hint: newVersion.value ? t('mobile.updateAvailable', { version: newVersion.value }) : APP_VERSION,
    },
  ],
])

const section = computed(() => groups.value.flat().find(({ id }) => id === route.params.id))

/** Ouvre une famille de réglages, ou l'écran des archives. */
function open(entry: Entry) {
  void router.replace(entry.id === 'archives' ? { name: 'Archives' } : { name: 'Settings', params: { id: entry.id } })
}

/** Modèle d'un réglage, rétabli par le store et signalé si l'enregistrement échoue. */
function settingModel<K extends keyof AppSettings>(key: K): WritableComputedRef<AppSettings[K]> {
  return computed({
    get: () => settings[key],
    set: (value) => {
      settings.set(key, value).catch(() => showError(t('settings.notSaved')))
    },
  })
}

const language = settingModel('language')
const theme = settingModel('theme')
const notificationsEnabled = settingModel('notificationsEnabled')
const newTaskPosition = settingModel('newTaskPosition')
const archivePurgeEnabled = settingModel('archivePurgeEnabled')
const archivePurgeDays = settingModel('archivePurgeDays')
const autoBackupEnabled = settingModel('autoBackupEnabled')
const rememberTagFilter = computed({
  get: () => settings.rememberTagFilter,
  set: (value: boolean) => {
    settings.setRememberTagFilter(value).catch(() => showError(t('settings.notSaved')))
  },
})

const languages = computed(() => [
  { label: t('settings.appearance.languageSystem', { name: LANGUAGE_NAMES[currentSystemLocale()] }), value: 'system' },
  ...SUPPORTED_LOCALES.map((locale) => ({ label: LANGUAGE_NAMES[locale], value: locale })),
])
const modes = computed(() => [
  { label: t('settings.appearance.modeLight'), value: 'light' },
  { label: t('settings.appearance.modeDark'), value: 'dark' },
  { label: t('settings.appearance.modeSystem'), value: 'system' },
])
const positions = computed(() => [
  { label: t('settings.tasks.positionTop'), value: 'top' },
  { label: t('settings.tasks.positionBottom'), value: 'bottom' },
])
const purgeDays = computed(() => [
  { label: t('settings.data.purge30'), value: 30 },
  { label: t('settings.data.purge90'), value: 90 },
  { label: t('settings.data.purge365'), value: 365 },
])

function openRelease() {
  openReleasePage().catch(() => showError(t('settings.about.releaseNotes')))
}

onMounted(checkRelease)
</script>
