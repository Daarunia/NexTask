import Logger, { type CoreLogger } from '@core/logger'

/**
 * Journal du renderer : la façade de core, branchée au démarrage par le point
 * d'entrée (electron-log dans l'app desktop, cf. desktopLogger.ts). Les modules
 * de core/client appelés par le renderer écrivent ainsi au même endroit.
 */
export const getLogger = (): CoreLogger => Logger
