<template>
  <SettingsRow
    :label="t('settings.system.hardwareAcceleration')"
    :description="description"
    testId="settings-row-hardware-acceleration"
  >
    <div class="flex items-center gap-3">
      <Button
        v-if="restartNeeded"
        data-testid="btn-hardware-acceleration-restart"
        :label="t('settings.system.restart')"
        icon="pi pi-refresh"
        :loading="restarting"
        @click="restart"
      />
      <ToggleSwitch
        v-model="hardwareAcceleration"
        data-testid="settings-hardware-acceleration-toggle"
        :ariaLabel="t('settings.system.hardwareAcceleration')"
      />
    </div>
  </SettingsRow>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import Button from 'primevue/button'
import ToggleSwitch from 'primevue/toggleswitch'
import SettingsRow from './SettingsRow.vue'
import { useSettingsStore } from '../../stores/Settings'
import { getLogger } from '../../utils/logger'
import { useErrorToast } from '../../utils/toast.helper'
import { useI18n } from 'vue-i18n'

/**
 * Accélération matérielle, appliquée par le main au lancement seulement : tant
 * que le paramètre diffère de la valeur du lancement en cours, y compris après
 * une remise à zéro des paramètres, la ligne propose de redémarrer.
 */

const settings = useSettingsStore()
const showError = useErrorToast()
const logger = getLogger()
const { t } = useI18n()

// Valeur du lancement en cours, `null` tant qu'elle n'est pas connue
const enabledAtLaunch = ref<boolean | null>(null)
const restarting = ref(false)

onMounted(async () => {
  try {
    enabledAtLaunch.value = await globalThis.appLaunch.getHardwareAcceleration()
  } catch (error) {
    logger.error("Erreur lors de la lecture de l'accélération matérielle au lancement :", error)
  }
})

const hardwareAcceleration = computed({
  get: () => settings.hardwareAcceleration,
  set: (value: boolean) => {
    settings.set('hardwareAcceleration', value).catch(() => showError(t('settings.notSaved')))
  },
})

const restartNeeded = computed(
  () => enabledAtLaunch.value !== null && settings.hardwareAcceleration !== enabledAtLaunch.value,
)

const description = computed(() => {
  const text = t('settings.system.hardwareAccelerationDescription')
  return restartNeeded.value ? `${text} ${t('settings.system.restartNeeded')}` : text
})

/** Redémarre l'app ; le bouton reste en chargement jusqu'à sa fermeture. */
async function restart() {
  if (restarting.value) return
  restarting.value = true

  try {
    await globalThis.appLaunch.relaunch()
  } catch (error) {
    logger.error("Erreur lors du redémarrage de l'app :", error)
    showError(t('settings.system.restartFailed'))
    restarting.value = false
  }
}
</script>
