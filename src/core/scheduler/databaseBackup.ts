import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import Logger from '../logger.js'
import { appSettings, coreRuntime } from '../runtime.js'
import { documentsDirFor } from '../database/databaseFile.js'
import { copyDocumentFiles, referencedDocumentHashes } from '../database/documentStore.js'

/**
 * Sauvegarde automatique de la base.
 *
 * Paramètre activé, une copie de la base SQLite est écrite chaque jour dans le
 * dossier des sauvegardes, nommée d'après la date du jour
 * (`nextask-AAAA-MM-JJ.db`). Seules les dernières sont gardées : les plus
 * anciennes sauvegardes de ce nom sont supprimées, tout autre fichier du
 * dossier est laissé tel quel.
 *
 * La copie passe par l'API de sauvegarde de SQLite plutôt que par une copie
 * du fichier : la base est en WAL, et une copie brute pourrait manquer les
 * dernières écritures.
 *
 * Chaque sauvegarde a son dossier des documents (`nextask-AAAA-MM-JJ-documents`,
 * cf. documentsDirFor) avec les contenus qu'elle référence : rouverte comme
 * base, elle retrouve ses documents, même supprimés depuis. Ce sont des liens
 * en dur quand le volume le permet (un contenu n'est jamais modifié), donc sans
 * place en plus ; sinon des copies. Le dossier part avec sa sauvegarde.
 */

/** Nombre de sauvegardes conservées. */
export const BACKUPS_KEPT = 7

// Nom d'une sauvegarde automatique (la date seule permet un tri chronologique)
const BACKUP_NAME = /^nextask-\d{4}-\d{2}-\d{2}\.db$/

/** Résultat d'un passage de la sauvegarde. */
export interface DatabaseBackupResult {
  enabled: boolean // sauvegarde activée dans les paramètres
  created: string | null // sauvegarde écrite par ce passage, null si aucune
  backups: string[] // sauvegardes présentes après le passage, de la plus récente à la plus ancienne
  directory: string // dossier des sauvegardes
}

/**
 * Date locale au format AAAA-MM-JJ.
 *
 * @param date Date à formater
 */
function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Dossier des sauvegardes automatiques. */
function backupsPath(): string {
  return coreRuntime().paths.backups
}

/**
 * Sauvegardes automatiques présentes, de la plus récente à la plus ancienne.
 */
function listBackups(): string[] {
  const directory = backupsPath()
  if (!fs.existsSync(directory)) return []

  return fs
    .readdirSync(directory)
    .filter((name) => BACKUP_NAME.test(name))
    .sort((a, b) => b.localeCompare(a))
}

/**
 * Copie une base dans un fichier, via un fichier temporaire renommé à la fin :
 * une copie interrompue ne laisse pas de copie tronquée. Passe par l'API de
 * sauvegarde de SQLite, sûre même pendant que l'app utilise la base.
 *
 * @param target Chemin de la copie
 * @param source Base copiée, celle de l'app par défaut
 */
export async function copyDatabase(target: string, source = coreRuntime().paths.database): Promise<void> {
  const temporary = `${target}.tmp`
  const db = new Database(source, { fileMustExist: true })

  try {
    await db.backup(temporary)
  } finally {
    db.close()
  }

  fs.renameSync(temporary, target)
}

/**
 * Joint à une sauvegarde les contenus des documents qu'elle référence. Un échec
 * est seulement journalisé : la base sauvegardée garde toute sa valeur.
 *
 * @param backup Chemin de la sauvegarde
 */
async function backupDocuments(backup: string): Promise<void> {
  try {
    const hashes = referencedDocumentHashes(backup)
    const { copied, missing } = await copyDocumentFiles(
      documentsDirFor(coreRuntime().paths.database),
      documentsDirFor(backup),
      hashes,
      {
        link: true,
      },
    )
    Logger.info(`[sauvegarde] ${copied} document(s) joint(s) à la sauvegarde, ${missing} absent(s) du dossier`)
  } catch (error) {
    Logger.warn(`[sauvegarde] Documents de la sauvegarde ${backup} incomplets :`, error)
  }
}

/**
 * Coeur métier : écrit la sauvegarde du jour si la sauvegarde automatique est
 * activée et qu'elle n'existe pas encore, puis ne garde que les plus récentes.
 * Extrait pour être testable (cf. /test/run-backup).
 *
 * @param now Horodatage de référence (injectable pour les tests), qui donne la date de la sauvegarde
 * @returns Sauvegarde activée ou non, sauvegarde écrite et sauvegardes présentes
 */
export async function runDatabaseBackup(now: Date = new Date()): Promise<DatabaseBackupResult> {
  const directory = backupsPath()
  if (!appSettings.get('autoBackupEnabled')) {
    return { enabled: false, created: null, backups: listBackups(), directory }
  }

  fs.mkdirSync(directory, { recursive: true })

  // Une seule sauvegarde par jour : le passage au démarrage et le passage
  // quotidien ne se doublent pas
  const name = `nextask-${localDay(now)}.db`
  let created: string | null = null
  if (!fs.existsSync(path.join(directory, name))) {
    await copyDatabase(path.join(directory, name))
    await backupDocuments(path.join(directory, name))
    created = name
    Logger.info(`[sauvegarde] Base sauvegardée dans ${path.join(directory, name)}`)
  }

  for (const old of listBackups().slice(BACKUPS_KEPT)) {
    fs.rmSync(path.join(directory, old), { force: true })
    fs.rmSync(documentsDirFor(path.join(directory, old)), { recursive: true, force: true })
    Logger.info(`[sauvegarde] Ancienne sauvegarde supprimée : ${old}`)
  }

  return { enabled: true, created, backups: listBackups(), directory }
}
