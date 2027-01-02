import './desktopLogger'
import { mountApp } from './app'
import router from './router'

// Point d'entrée de l'app desktop (NexTask et NexTask Client), ponts exposés par le preload
await mountApp(router)
