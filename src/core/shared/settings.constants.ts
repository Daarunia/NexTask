/**
 * Paramètres de l'application, partagés entre le main et le renderer.
 *
 * Fichier sans aucun import (ni Node, ni Electron) : le renderer l'importe
 * directement. Il vit sous src/core/shared, compilé avec le main
 * (cf. src/main/tsconfig.json).
 */

/** Modes d'affichage proposés (`system` suit le réglage de l'OS). */
export const THEME_MODES = ['light', 'dark', 'system'] as const

/** Mode d'affichage. */
export type ThemeMode = (typeof THEME_MODES)[number]

/** Langues de l'interface prises en charge (la première sert de repli). */
export const SUPPORTED_LOCALES = ['fr', 'en', 'es', 'pt', 'zh'] as const

/** Langue de l'interface. */
export type Locale = (typeof SUPPORTED_LOCALES)[number]

/** Locale `Intl` de chaque langue, pour les dates et les nombres. */
export const INTL_LOCALES: Record<Locale, string> = { fr: 'fr-FR', en: 'en-US', es: 'es-ES', pt: 'pt-BR', zh: 'zh-CN' }

/** Choix de langue proposés (`system` suit la langue de l'OS). */
export const LANGUAGES = ['system', ...SUPPORTED_LOCALES] as const

/** Choix de langue. */
export type Language = (typeof LANGUAGES)[number]

/**
 * Styles de notification (Windows uniquement) : `reminder` reste à l'écran
 * jusqu'à sa fermeture, `default` disparaît seul après quelques secondes.
 */
export const NOTIFICATION_STYLES = ['reminder', 'default'] as const

/** Style de notification. */
export type NotificationStyle = (typeof NOTIFICATION_STYLES)[number]

/** Tailles de l'interface proposées, en pourcentage de la taille normale. */
export const INTERFACE_SCALES = [90, 100, 110, 125] as const

/** Taille de l'interface, en pourcentage. */
export type InterfaceScale = (typeof INTERFACE_SCALES)[number]

/** Places possibles d'une nouvelle tâche dans sa colonne. */
export const NEW_TASK_POSITIONS = ['top', 'bottom'] as const

/** Place d'une nouvelle tâche dans sa colonne. */
export type NewTaskPosition = (typeof NEW_TASK_POSITIONS)[number]

/** Vues de la page du tableau. */
export const BOARD_VIEWS = ['kanban', 'planning'] as const

/** Vue de la page du tableau. */
export type BoardView = (typeof BOARD_VIEWS)[number]

/** Échelles de la vue Planning. */
export const PLANNING_SCALES = ['month', 'week'] as const

/** Échelle de la vue Planning. */
export type PlanningScale = (typeof PLANNING_SCALES)[number]

/** Pas proposés pour les minutes du champ de date d'une tâche. */
export const DATE_MINUTE_STEPS = [1, 5, 10, 15, 30] as const

/** Pas des minutes du champ de date d'une tâche. */
export type DateMinuteStep = (typeof DATE_MINUTE_STEPS)[number]

/** Fenêtre au démarrage : maximisée, ou à sa dernière taille et position. */
export const WINDOW_MODES = ['maximized', 'last'] as const

/** Mode d'ouverture de la fenêtre. */
export type WindowMode = (typeof WINDOW_MODES)[number]

/** Dernière taille et position de la fenêtre (hors maximisation), enregistrées par le main. */
export interface WindowState {
  x: number
  y: number
  width: number
  height: number
  maximized: boolean // fenêtre maximisée à sa fermeture, sur l'écran de ces coordonnées
}

/** Durées proposées pour la purge automatique des tâches archivées, en jours. */
export const ARCHIVE_PURGE_DAYS = [30, 90, 365] as const

/** Ancienneté d'archivage au-delà de laquelle une tâche est purgée, en jours. */
export type ArchivePurgeDays = (typeof ARCHIVE_PURGE_DAYS)[number]

/** Longueur maximale d'un numéro de version de tâche. */
export const TASK_VERSION_MAX_LENGTH = 20

/** Largeur par défaut du dialogue de tâche, en px : celle de la barre d'outils de l'éditeur Markdown. */
export const TASK_DIALOG_DEFAULT_WIDTH = 672

/** Largeur maximale du dialogue de tâche élargi à la main, en px (bornée aussi par la fenêtre). */
export const TASK_DIALOG_MAX_WIDTH = 2000

/** Taille maximale d'un document par défaut, en Mo. */
export const DOCUMENT_DEFAULT_MAX_SIZE_MB = 100

/** Plus grande taille réglable d'un document, en Mo : garde sa taille dans un `Int` Prisma, limité à 2 Go. */
export const DOCUMENT_SIZE_CEILING_MB = 1024

/** Nombre maximal de documents par tâche par défaut. */
export const DOCUMENT_DEFAULT_MAX_PER_TASK = 10

/** Port par défaut du serveur MCP de l'app installée (cf. mcp.constants.ts). */
export const MCP_DEFAULT_PORT = 47800

/** Bornes du port MCP réglable (ports non privilégiés). */
export const MCP_PORT_MIN = 1024
export const MCP_PORT_MAX = 65535

/** Plus grand nombre réglable de documents par tâche. */
export const DOCUMENT_PER_TASK_CEILING = 100

/** Paramètres persistés par electron-store. */
export interface AppSettings {
  language: Language // langue de l'interface, résolue par le main (cf. i18n.ts)
  theme: ThemeMode
  primaryColor: string // nom du thème de couleur (cf. APP_THEMES côté renderer)
  interfaceScale: InterfaceScale // zoom de toute l'interface, appliqué par le main
  taskVersions: string[] // versions proposées dans le formulaire de tâche, au moins une
  defaultTaskVersion: string // version présélectionnée à la création, prise dans taskVersions
  newTaskPosition: NewTaskPosition // nouvelle tâche en haut ou en bas de sa colonne
  dateMinuteStep: DateMinuteStep // écart entre deux minutes du champ de date d'une tâche
  confirmArchive: boolean // confirmation demandée avant d'archiver une tâche depuis sa carte
  archivePurgeEnabled: boolean // suppression automatique des tâches archivées depuis longtemps
  archivePurgeDays: ArchivePurgeDays // ancienneté d'archivage au-delà de laquelle la purge supprime
  autoBackupEnabled: boolean // copie quotidienne de la base dans le dossier des sauvegardes
  documentMaxSizeMb: number // taille maximale d'un document joint à une tâche, en Mo
  documentMaxPerTask: number // nombre maximal de documents joints à une tâche
  rememberTagFilter: boolean // le filtre de tags du tableau est retrouvé au lancement suivant
  tagFilterIds: number[] // ids des tags du filtre mémorisé, vide si rememberTagFilter est désactivé
  collapsedStageIds: number[] // colonnes repliées sur le tableau, état d'affichage gardé d'un lancement à l'autre
  lastBoardId: number | null // dernier tableau affiché, rouvert au lancement et présélectionné par l'ajout rapide, null au départ
  boardView: BoardView // vue de la page du tableau, état d'affichage gardé d'un lancement à l'autre
  planningScale: PlanningScale // échelle de la vue Planning, état d'affichage gardé de même
  taskDialogWidth: number | null // largeur du dialogue de tâche élargi à la main, en px, null pour la largeur par défaut
  notificationsEnabled: boolean // rappels OS des tâches dont la date de début est passée
  notificationStyle: NotificationStyle // toast Windows qui reste affiché ou qui disparaît seul
  closeToTray: boolean // la fermeture de la fenêtre garde l'app dans la zone de notification
  launchAtStartup: boolean // lancement à l'ouverture de session
  startMinimized: boolean // au lancement à l'ouverture de session, fenêtre réduite
  quickAddEnabled: boolean // raccourci global qui ouvre la fenêtre d'ajout rapide
  mcpEnabled: boolean // accès MCP des assistants IA, sur 127.0.0.1 avec un jeton (cf. mcp.constants.ts)
  mcpPort: number // port du serveur MCP de l'app installée (imposé en dev et en test)
  autoUpdateEnabled: boolean // recherche et téléchargement des nouvelles versions en arrière-plan
  showDevToolsButton: boolean // bouton de la console du navigateur dans l'en-tête, toujours affiché en dev
  hardwareAcceleration: boolean // rendu par la carte graphique, lu au lancement seulement (cf. main/system/hardwareAcceleration)
  windowMode: WindowMode // fenêtre maximisée ou à sa dernière taille au démarrage
  windowState: WindowState | null // dernière taille et position, tenue à jour par le main
}

/** Valeurs par défaut, reprises par le schéma electron-store et le store Pinia. */
export const DEFAULT_SETTINGS: AppSettings = {
  language: 'system',
  theme: 'dark',
  primaryColor: 'violet',
  interfaceScale: 100,
  taskVersions: ['1.4.4', '1.4.5', '1.5.0'],
  defaultTaskVersion: '1.5.0',
  newTaskPosition: 'bottom',
  dateMinuteStep: 1,
  confirmArchive: false,
  archivePurgeEnabled: false,
  archivePurgeDays: 90,
  autoBackupEnabled: false,
  documentMaxSizeMb: DOCUMENT_DEFAULT_MAX_SIZE_MB,
  documentMaxPerTask: DOCUMENT_DEFAULT_MAX_PER_TASK,
  rememberTagFilter: false,
  tagFilterIds: [],
  collapsedStageIds: [],
  lastBoardId: null,
  boardView: 'kanban',
  planningScale: 'month',
  taskDialogWidth: null,
  notificationsEnabled: true,
  notificationStyle: 'reminder',
  closeToTray: false,
  launchAtStartup: false,
  startMinimized: false,
  quickAddEnabled: true,
  mcpEnabled: false,
  mcpPort: MCP_DEFAULT_PORT,
  autoUpdateEnabled: true,
  showDevToolsButton: false,
  hardwareAcceleration: false,
  windowMode: 'maximized',
  windowState: null,
}
