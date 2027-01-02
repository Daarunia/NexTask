<template>
  <ListDetail :title="t('nav.checklists')"><Checklists /></ListDetail>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Checklists from '../../renderer/pages/Checklists.vue'
import ListDetail from '../components/ListDetail.vue'

/** Modèles de checklist : liste, puis modèle ouvert. */
const { t } = useI18n()
</script>
