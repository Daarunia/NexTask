// Outils communs aux scripts de release (bump-version.ts, tag-release.ts) : commandes git
// dans le repo et questions oui/non, auxquelles --yes répond d'office (CI).

import { execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline/promises'
import { ROOT } from './paths.ts'

// Réponse oui d'office à chaque question, sans terminal (CI)
export const ASSUME_YES = process.argv.includes('--yes')

// Exécute une commande git dans le repo et renvoie sa sortie.
export function git(args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()
}

// Comme git(), mais affiche la commande et sa sortie en direct.
export function run(args: string[]) {
  console.log(`> git ${args.join(' ')}`)
  execFileSync('git', args, { cwd: ROOT, stdio: 'inherit' })
}

// Vrai si le tag existe dans le repo local (penser à récupérer ceux d'origin avant).
export function tagExists(tagName: string): boolean {
  return git(['tag', '-l', tagName]) === tagName
}

// Pose une question oui/non à l'utilisateur, ou répond oui d'office avec --yes.
export async function askYesNo(question: string): Promise<boolean> {
  if (ASSUME_YES) {
    console.log(`${question} (o/N) o — --yes`)
    return true
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(`${question} (o/N) `)
  rl.close()
  return /^o(ui)?$/i.test(answer.trim())
}
