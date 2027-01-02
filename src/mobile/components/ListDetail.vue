<template>
  <section class="page">
    <PageHeader v-if="route.params.id" back :title="title" />
    <div class="list-detail"><slot /></div>
  </section>
</template>

<script setup lang="ts">
import { useRoute } from 'vue-router'
import PageHeader from './PageHeader.vue'

/**
 * Page en deux volets du desktop, un volet à la fois (cf. mobile.css) : la liste,
 * ou l'élément dont l'id est dans l'adresse, avec un retour à la liste.
 */
defineProps<{ title: string }>()

const route = useRoute()
</script>
