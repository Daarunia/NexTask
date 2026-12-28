import type { FastifyInstance } from 'fastify'
import taskCrudRoutes from './task/crud.routes.js'
import taskChecklistRoutes from './task/checklist.routes.js'
import taskArchiveRoutes from './task/archive.routes.js'
import taskCreationRoutes from './task/creation.routes.js'
import taskPlacementRoutes from './task/placement.routes.js'

/**
 * Plugin de routes Fastify pour la gestion des tâches (Task), réparti par
 * sous-domaine dans `routes/task/`, la logique métier étant dans les helpers
 * (`taskCreate`, `taskUpdate`, `taskPlacement`) :
 * - crud.routes.ts      : GET /tasks, GET /tasks/:id, POST /tasks, PATCH /tasks/:id, DELETE /tasks/:id
 * - checklist.routes.ts : PATCH /tasks/:id/checklist/items/:itemId (coche depuis la carte)
 * - archive.routes.ts   : PUT /tasks/:id (archivage), POST /tasks/:id/restore
 * - creation.routes.ts  : POST /tasks/quick-add, POST /tasks/:id/duplicate
 * - placement.routes.ts : POST /tasks/:id/move, PATCH /tasks/batch
 *
 * Les sous-plugins sont appelés directement, sans `register` : leurs routes
 * restent dans le contexte de celui-ci, comme quand elles tenaient en un fichier.
 *
 * @param fastify Instance de Fastify
 */
export default async function taskRoutes(fastify: FastifyInstance) {
  await taskCrudRoutes(fastify)
  await taskChecklistRoutes(fastify)
  await taskArchiveRoutes(fastify)
  await taskCreationRoutes(fastify)
  await taskPlacementRoutes(fastify)
}
