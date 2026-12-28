<template>
  <figure class="screenshot">
    <img
      v-for="{ src, theme } in images"
      :key="theme"
      :class="`only-${theme}`"
      :src="withBase(src)"
      :width="width"
      :height="height"
      :alt="alt"
    />
  </figure>
</template>

<script setup lang="ts">
import { withBase } from 'vitepress'
import { computed } from 'vue'

/** Capture de l'app, dans le thème (clair ou sombre) choisi sur le site. */
const props = defineProps<{
  /** Nom du fichier dans public/screenshots, sans -light.png ni -dark.png */
  name: string
  width: number
  height: number
  alt: string
}>()

const images = computed(() =>
  ['light', 'dark'].map((theme) => ({ theme, src: `/screenshots/${props.name}-${theme}.png` })),
)
</script>
