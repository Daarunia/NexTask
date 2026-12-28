# NexTask

Todo list Kanban de bureau, hors ligne : Electron + Vue 3 + Prisma/SQLite. Le main embarque un serveur
Fastify local que le renderer appelle en HTTP.

## Structure

```
src/
  core/                Serveur et données, sans dépendance à Electron ni au main (compilés avec le main)
    runtime.ts         Environnement fourni par l'hôte au démarrage (configureCore) : chemins, paramètres, textes
    server/            API Fastify locale
      routes/          Une route par domaine (task, stage, board, tag, savedFilter, recurrence, checklistTemplate, data,
                       document)
                       task/ : routes des tâches par sous-domaine (crud, checklist, archive, creation, placement)
                       test.routes.ts : remise à zéro de la base, utilisée par les tests E2E
      schemas/         Schémas JSON de validation des routes
      helpers/         Logique métier côté serveur
      mcp/             Accès MCP des assistants IA : serveur à part sur 127.0.0.1 avec jeton, outils qui
                       appellent les routes de l'API par inject() (jamais la base), prompts de revue
    prisma/            schema.prisma, migrations, seeds par langue (en, fr, es, pt, zh)
    database/          Fichier et verrou de la base SQLite, migrations et seeds au démarrage, dossier des documents
    scheduler/         Tâches de fond : récurrences, sauvegardes, purge des archives
    shared/            Constantes et helpers partagés avec le renderer (*.constants.ts, *.helper.ts)
  main/                Processus principal Electron (Node)
    main.ts            Point d'entrée : base, serveur, fenêtres, tray, raccourcis
    coreRuntime.ts     Environnement de core branché sur celui de l'app (constantes, base, electron-store, i18n)
    database/          Emplacement de la base choisi par l'utilisateur
    scheduler/         Notifications des rappels
    system/            Intégration OS : quick add, mises à jour, import/export, état des fenêtres…
                       mcp.ts : serveur MCP selon le paramètre, jeton chiffré par safeStorage
                       testHost.ts : routes de test et remise à zéro propres à l'app desktop
    preload/           Pont exposé au renderer (dont l'URL du serveur)
    locales/           Textes du main et du serveur (notifications, menus, colonnes par défaut), 5 langues
  renderer/            Interface Vue 3 (PrimeVue, Tailwind v4, Pinia, vue-i18n)
    pages/             Home (tableau), Archives, Checklists, Settings, QuickAdd
    components/        Composants, dont kanban/, settings/, checklists/
    stores/            Stores Pinia par domaine
    utils/             Helpers purs (dates, recherche, récurrence, API via axios…)
    locales/           Textes de l'interface, 5 langues
tests/
  unit/                Vitest (*.spec.ts) : logique pure, main comme renderer
  e2e/                 Playwright sur l'app Electron, par domaine (task, board, stage, tag…)
  components/          Page objects Playwright (TaskBoard, Header, SettingsPage…)
  fixtures/test.ts     Lance une app par worker, base remise à zéro avant chaque test
  helpers/             Helpers E2E (appels API directs, dialogues, overlays…)
scripts/               Dev server, build, release, couverture E2E, contrôles de pre-commit (TypeScript
                       exécuté tel quel par Node, cf. scripts/tsconfig.json)
docs/                  Site GitHub Pages en VitePress (anglais à la racine, français dans fr/), publié par
                       pages.yml à chaque push sur main
  .vitepress/          Configuration et thème
  public/              Fichiers servis tels quels (captures, icônes)
  changelog.md         Notes de version, à tenir aussi dans fr/changelog.md
```

## Commandes

- `npm run dev` : app en développement (base `dev.db`)
- `npm run typecheck` : TypeScript du main et vue-tsc du renderer
- `npm run lint` : ESLint (`eslint.config.mjs`), dont les promesses oubliées grâce aux types
- `npm run test:unit` : tests Vitest
- `npm run test:e2e` : tests Playwright (compile le main et le renderer avant)
- `npx playwright test tests/e2e/task/task-batch.spec.ts` : un seul fichier E2E
- `npm run docs:dev` : site en développement ; `npm run docs:build` le compile et refuse les liens morts
- `npm run sonar` : analyse SonarQube locale
- `npm run release <major|minor|patch>` : depuis develop, à jour de main, commite et pousse la nouvelle
  version, sans tag
- `npm run release:tag` : une fois la PR fusionnée dans main (commit de merge), pose le tag sur main ;
  release.yml relance alors toute la CI sur ce commit avant de publier

## Flux git

- Le travail va sur develop, Dependabot fusionne ses montées sur main. develop rejoint main par PR, en
  commit de merge, jamais en squash, et récupère main (`git merge origin/main`) avant chaque release.
- Les tags de version se posent uniquement sur main : release.yml refuse un tag ailleurs. La release
  hebdomadaire (`weekly-release.yml`) commite et tague directement sur main.

## Conventions

- Commentaires et JSDoc en français ; messages de commit en anglais, au format Conventional Commits
  (`feat(board): …`, `fix(search): …`, `test: …`).
- Tout texte visible s'ajoute dans les 5 langues (`src/renderer/locales` ou `src/main/locales`).
- Modifier le schéma de la base = une nouvelle migration Prisma dans `src/core/prisma/migrations`.
- core n'importe ni `electron` ni `src/main` : ce qu'il attend de l'hôte passe par `src/core/runtime.ts`
  (`coreRuntime()`, `appSettings`, `t()`), branché au démarrage par `src/main/coreRuntime.ts`.
- Le renderer et les tests importent `src/core` par l'alias `@core/…` (déclaré dans `vite.config.ts`,
  `vitest.config.ts`, `src/renderer/tsconfig.json` et `tests/tsconfig.json`). Le main et `core` restent
  en chemins relatifs : ils sont compilés par `tsc` sans bundler, qui ne réécrit pas les alias.
- Les scripts de `scripts/` sont en TypeScript, lancés par `node scripts/x.ts` sans compilation (type
  stripping de Node 24) : imports relatifs en `.ts`, `import type` pour les types, ni `enum` ni
  `namespace` (`erasableSyntaxOnly`). `npm run typecheck` les vérifie.
- Le hook de pre-commit refuse les marqueurs de travail en suspens et les logs de console
  (cf. `scripts/pre-commit-checks.ts`), passe ESLint et Prettier sur les fichiers
  indexés, puis lance le typecheck. Les logs passent
  par `electron-log` ou `src/renderer/utils/logger.ts`.

## À chaque fonctionnalité ou correctif

1. **Tester ce qui est testable.**
   - Logique pure (helpers, calculs de dates, récurrences, recherche, import) : test unitaire dans
     `tests/unit`.
   - Comportement visible dans l'app : test E2E dans le dossier du domaine sous `tests/e2e`, en passant
     par les page objects de `tests/components` (en ajouter si besoin) plutôt que par des sélecteurs
     bruts dans le test.
   - Lancer les tests concernés, puis `npm run typecheck` et `npm run lint`.
2. **Tenir les notes de version** quand le changement se voit dans l'app : l'ajouter à la section `{#next}`
   en tête de `docs/changelog.md` et `docs/fr/changelog.md` (la créer si besoin, sous la forme
   `## Next version · Titre {#next}`, avec deux ou trois phrases d'explication). `npm run release` lui
   donne son numéro et sa date, et refuse une version mineure ou majeure sans elle. Un correctif s'ajoute
   sous sa version mineure (`### X.Y.Z · Titre {#vX.Y.Z}`) ; les montées de dépendances ne se listent pas.
3. **Vérifier SonarQube après le développement.** Le serveur tourne sur `http://localhost:9000` et le
   scanner lit `SONAR_TOKEN`. Lancer `npm run sonar`, attendre la fin du traitement, puis lire :
   - le quality gate : `curl -s -u "$SONAR_TOKEN:" "http://localhost:9000/api/qualitygates/project_status?projectKey=nextask"`
   - les issues ouvertes : `curl -s -u "$SONAR_TOKEN:" "http://localhost:9000/api/issues/search?componentKeys=nextask&resolved=false"`

   Corriger les nouvelles issues. Un faux positif avéré s'ignore dans `sonar-project.properties`,
   avec un commentaire qui explique pourquoi, comme pour les règles déjà ignorées.
