import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { FileOpener } from '@capawesome-team/capacitor-file-opener'
import { documentNameFromDisposition, isExecutableDocument, sanitizeDocumentName } from '@core/shared/document.helper'
import type { DocumentFileResult } from '@core/shared/document.constants'
import { getLogger } from '../../renderer/utils/logger'

/**
 * Documents joints, lus sur le serveur : copiés dans le cache de l'app, puis
 * ouverts par l'application qui les lit, ou partagés (enregistrer, envoyer).
 * Les copies sont retirées au lancement suivant.
 */

const CACHE_FOLDER = 'documents'

/** Contenu d'un document et son nom nettoyé, null s'il n'existe plus. */
async function download(id: number): Promise<{ name: string; blob: Blob } | null> {
  const response = await fetch(`${globalThis.server.url}/documents/${id}/content`, {
    headers: globalThis.server.headers(),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`Contenu du document ${id} illisible (HTTP ${response.status})`)
  const header = response.headers.get('content-disposition') ?? ''
  const name = sanitizeDocumentName(documentNameFromDisposition(header) ?? '') ?? `document-${id}`
  return { name, blob: await response.blob() }
}

/** Contenu en base64, sans l'en-tête `data:` : seul format accepté par le système de fichiers. */
function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('Lecture du document impossible'))
    reader.onload = () => resolve((reader.result as string).split(',', 2)[1] ?? '')
    reader.readAsDataURL(blob)
  })
}

/** Copie un document dans le cache et rend son adresse. */
async function copyToCache(id: number, name: string, blob: Blob): Promise<string> {
  const { uri } = await Filesystem.writeFile({
    path: `${CACHE_FOLDER}/${id}/${name}`,
    directory: Directory.Cache,
    data: await toBase64(blob),
    recursive: true,
  })
  return uri
}

/** Ouvre un document dans l'application qui le lit. Un exécutable (APK compris) n'est jamais ouvert. */
async function open(id: number): Promise<DocumentFileResult> {
  const file = await download(id)
  if (!file) return { status: 'missing' }
  if (isExecutableDocument(file.name) || file.name.toLowerCase().endsWith('.apk')) return { status: 'blocked' }
  await FileOpener.openFile({ path: await copyToCache(id, file.name, file.blob) })
  return { status: 'opened' }
}

/** Propose un document au partage d'Android, d'où il s'enregistre ou s'envoie. */
async function share(id: number): Promise<DocumentFileResult> {
  const file = await download(id)
  if (!file) return { status: 'missing' }
  const uri = await copyToCache(id, file.name, file.blob)
  try {
    await Share.share({ files: [uri] })
  } catch {
    // Feuille de partage refermée sans choix : Android le signale comme une erreur
  }
  return { status: 'canceled' }
}

/** Installe le pont `documents`, copies du lancement précédent retirées. */
export function installDocuments(): void {
  globalThis.documents = { open, saveAs: share }
  Filesystem.rmdir({ path: CACHE_FOLDER, directory: Directory.Cache, recursive: true }).catch(() =>
    getLogger().debug('[documents] Aucune copie à retirer'),
  )
}
