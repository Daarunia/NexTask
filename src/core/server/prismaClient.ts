import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'
import { PrismaClient } from '../prisma/generated/prisma/client.js'
import { coreRuntime } from '../runtime.js'

let client: PrismaClient | null = null

/**
 * Client Prisma, créé au premier usage sur la base de l'environnement de core
 * (cf. configureCore) : même fichier que celui migré par setupDatabase (test.db,
 * dev.db, app.db ou celui de l'emplacement choisi par l'utilisateur).
 */
function connectedClient(): PrismaClient {
  if (!client) {
    const { paths, isDev } = coreRuntime()
    const adapter = new PrismaBetterSqlite3({ url: `file:${paths.database}` })
    // En dev on veut voir les requêtes ; en prod on ne garde que les erreurs.
    client = new PrismaClient({ adapter, log: isDev ? ['query'] : ['error'] })
  }
  return client
}

/**
 * Client Prisma partagé par core et le main. Importé avant que l'hôte ait
 * configuré core, il ne crée le vrai client qu'au premier accès : chaque
 * propriété y est lue, ses méthodes `$…` (`$transaction`, `$queryRawUnsafe`…)
 * liées à lui.
 */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const target = connectedClient()
    const value = Reflect.get(target, property, target)
    return typeof value === 'function' && typeof property === 'string' && property.startsWith('$')
      ? value.bind(target)
      : value
  },
})

/**
 * Applique les pragmas SQLite orientés performance sur la connexion Prisma.
 *
 * Hors de l'emplacement par défaut, la base reste en journal classique plutôt
 * qu'en WAL : le WAL repose sur une mémoire partagée que SQLite ne garantit pas
 * sur un lecteur réseau, et ses fichiers `-wal` et `-shm` se synchronisent mal
 * avec un dossier cloud. La base tient alors en un seul fichier.
 */
export async function applyDatabasePragmas(): Promise<void> {
  const { customDatabase } = coreRuntime().paths
  await prisma.$queryRawUnsafe(`PRAGMA journal_mode = ${customDatabase ? 'DELETE' : 'WAL'}`)
  await prisma.$queryRawUnsafe('PRAGMA synchronous = NORMAL')
  await prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000')
}
