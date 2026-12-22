/**
 * Arguments de lancement de l'app, sans dépendance à Electron.
 */

/** Argument ajouté au lancement à l'ouverture de session quand l'app doit démarrer réduite. */
export const HIDDEN_ARG = '--hidden'

/**
 * Arguments repris au redémarrage : ceux du lancement en cours, sans le
 * démarrage réduit. L'utilisateur vient d'agir dans l'app, sa fenêtre doit revenir.
 *
 * @param argv Arguments du processus, exécutable en tête
 */
export function relaunchArgs(argv: readonly string[]): string[] {
  return argv.slice(1).filter((arg) => arg !== HIDDEN_ARG)
}
