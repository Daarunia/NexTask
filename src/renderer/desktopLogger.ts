import log from 'electron-log/renderer'
import { setLogger } from '@core/logger'

// Journaux du renderer dans l'app desktop : console des DevTools, et fichier de
// log du main via l'IPC d'electron-log (cf. Logger.initialize() dans main.ts).
// Importé en premier par main.ts : aucun message n'est perdu au chargement
log.transports.console.level = import.meta.env.VITE_LOG_LEVEL
log.transports.ipc.level = import.meta.env.VITE_LOG_LEVEL

setLogger(log)
