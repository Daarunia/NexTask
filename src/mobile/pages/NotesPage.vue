<template>
  <ListDetail :title="t('nav.notes')"><Notes /></ListDetail>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Notes from '../../renderer/pages/Notes.vue'
import ListDetail from '../components/ListDetail.vue'

/** Notes : liste, puis note ouverte. */
const { t } = useI18n()
</script>
