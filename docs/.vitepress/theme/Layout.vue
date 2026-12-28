<template>
  <DefaultTheme.Layout>
    <template #home-hero-actions-after>
      <p v-if="frontmatter.downloadNote" class="download-note">
        <template v-if="release">Version {{ release.version }} · </template>{{ frontmatter.downloadNote }}
      </p>
    </template>
    <template #home-features-before>
      <div v-if="frontmatter.screenshot" class="home-screenshot">
        <Screenshot v-bind="frontmatter.screenshot" />
      </div>
    </template>
  </DefaultTheme.Layout>
</template>

<script setup lang="ts">
import { useData } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import Screenshot from './Screenshot.vue'

const LATEST_RELEASE_API = 'https://api.github.com/repos/Daarunia/NexTask/releases/latest'

const { frontmatter } = useData()
const release = ref<{ version: string; installer?: string }>()

/** Lit la dernière version publiée. Sans réponse, les liens mènent à la page de la release. */
async function loadRelease() {
  try {
    const response = await fetch(LATEST_RELEASE_API)
    if (!response.ok) return
    const { tag_name, assets } = await response.json()
    release.value = {
      version: tag_name.replace(/^v/, ''),
      // Celui de NexTask, pas celui de NexTask Client (NexTask-Client-Setup-…)
      installer: assets.find((asset: { name: string }) => /^NexTask-Setup-.*\.exe$/i.test(asset.name))
        ?.browser_download_url,
    }
  } catch {
    // Hors ligne ou quota de l'API atteint : rien à afficher
  }
}

/** Au clic sur un lien de téléchargement, vise directement l'installeur. */
function targetInstaller(event: MouseEvent) {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href$="/releases/latest"]')
  if (link && release.value?.installer) link.href = release.value.installer
}

onMounted(() => {
  document.addEventListener('click', targetInstaller, true)
  void loadRelease()
})
onBeforeUnmount(() => document.removeEventListener('click', targetInstaller, true))
</script>
