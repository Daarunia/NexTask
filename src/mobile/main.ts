import { installBridges } from './bridge'

// Point d'entrée de l'app Android. Les helpers du renderer lisent les ponts dès
// leur chargement : ils sont installés avant d'importer l'app et ses routes
await installBridges()

const [{ mountApp }, { default: router }] = await Promise.all([import('../renderer/app'), import('./router')])
await import('./mobile.css')
await mountApp(router)
