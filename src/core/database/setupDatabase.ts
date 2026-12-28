import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { coreRuntime } from '../runtime.js'
import Logger from '../logger.js'

/**
 * Migrations connues de cette version de l'app, dans l'ordre d'application.
 * readdirSync ne garantit pas l'ordre : les dossiers étant préfixés par leur
 * horodatage, le tri alphabétique donne l'ordre chronologique.
 */
export function knownMigrations(): string[] {
  const { migrations } = coreRuntime().paths
  return fs
    .readdirSync(migrations)
    .filter((folder) => fs.existsSync(path.join(migrations, folder, 'migration.sql')))
    .sort((a, b) => a.localeCompare(b))
}

/**
 * Éxécution des scripts de migrations
 */
export function setupDatabase() {
  const { isDev, isTest, paths } = coreRuntime()
  const { database, customDatabase } = paths

  // En dev, on ne touche pas à dev.db, migrée par `prisma migrate dev`. Une base
  // choisie par l'utilisateur est migrée comme en prod, sinon l'app l'ouvrirait
  // dans un schéma qui ne correspond pas au code
  if (isDev && !isTest && !customDatabase) {
    Logger.info('Mode dev : pas de migration automatique, utilisez `prisma migrate dev`')
    return
  }

  // Premier lancement : base créée à l'emplacement par défaut. Une base choisie
  // par l'utilisateur n'est jamais recréée vide (cf. ensureDatabaseAvailable)
  if (!fs.existsSync(database)) {
    if (customDatabase) throw new Error(`Base introuvable : ${database}`)
    fs.closeSync(fs.openSync(database, 'w'))
    Logger.info('Premier lancement, DB créée :', database)
  }

  const db = new Database(database)

  try {
    // Créer la table _prisma_migrations si elle n'existe pas
    db.exec(`
      CREATE TABLE IF NOT EXISTS _prisma_migrations (
        migration_name TEXT PRIMARY KEY,
        applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `)

    const appliedRows = db.prepare('SELECT migration_name FROM _prisma_migrations').all() as {
      migration_name: string
    }[]
    const applied = new Set(appliedRows.map((row) => row.migration_name))

    const folders = knownMigrations()

    // Clés étrangères coupées le temps des migrations, hors transaction comme le
    // demande SQLite : le PRAGMA foreign_keys=OFF des reconstructions de table
    // Prisma est ignoré une fois la transaction ouverte. L'intégrité est
    // revérifiée avant chaque commit.
    db.pragma('foreign_keys = OFF')

    const applyMigration = db.transaction((folder: string, sql: string) => {
      db.exec(sql)

      const violations = db.pragma('foreign_key_check') as unknown[]
      if (violations.length) {
        throw new Error(`${violations.length} violation(s) de clé étrangère après la migration ${folder}`)
      }

      db.prepare('INSERT INTO _prisma_migrations(migration_name) VALUES(?)').run(folder)
    })

    // Appliquer les nouvelles migrations
    for (const folder of folders) {
      if (applied.has(folder)) continue

      const sqlPath = path.join(paths.migrations, folder, 'migration.sql')

      try {
        applyMigration(folder, fs.readFileSync(sqlPath, 'utf8'))
      } catch (err) {
        Logger.error(`Migration ${folder} annulée, base laissée à la version précédente :`, err)
        throw err
      }

      Logger.info(`Migration ${folder} appliquée`)
    }
  } finally {
    db.close()
  }
}
