import axios, { AxiosRequestConfig } from 'axios'
import { currentLocale } from '../i18n'
import { reportNetworkError, reportServerReachable, reportUnauthorized } from './server.helper'

// URL de l'API (serveur Fastify local, ou serveur de NexTask Client),
// transmise par le main via le preload
const baseUrl = globalThis.server.url

/**
 * En-têtes de chaque requête : jeton de l'API locale ou du serveur, et langue de
 * l'interface pour les textes produits par le serveur (colonnes par défaut,
 * motifs d'import). L'API locale suit la langue de l'interface sans eux.
 */
function serverHeaders(): Record<string, string> {
  return { ...globalThis.server.headers(), 'Accept-Language': currentLocale() }
}

/**
 * Erreur HTTP renvoyée par l'API, avec son code de statut et le corps de la
 * réponse. Le message garde le format historique `HTTP <code> - <texte> - <corps>`.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/**
 * Code HTTP d'une erreur levée par `api`, ou `undefined` (erreur réseau, autre erreur).
 * @param error Erreur interceptée
 */
export function httpStatus(error: unknown): number | undefined {
  return error instanceof ApiError ? error.status : undefined
}

/**
 * Motif de refus (`code`) renvoyé dans le corps d'une erreur de l'API, ou `undefined`.
 * @param error Erreur interceptée
 */
export function apiErrorCode(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined
  const code = (error.data as { code?: unknown } | undefined)?.code
  return typeof code === 'string' ? code : undefined
}

const axiosInstance = axios.create({
  baseURL: baseUrl,
  headers: { 'Content-Type': 'application/json' },
})

// Écritures en cours, y compris l'envoi d'un document dont le dialogue est refermé
let pendingWrites = 0

// Écritures lancées depuis l'ouverture de la page
let startedWrites = 0

/** Vrai si une écriture attend encore la réponse du serveur. */
export function hasPendingWrites(): boolean {
  return pendingWrites > 0
}

/** Nombre d'écritures lancées, pour savoir si l'une est partie pendant une relecture. */
export function startedWriteCount(): number {
  return startedWrites
}

async function request<T>(method: string, url: string, data?: unknown, options?: AxiosRequestConfig): Promise<T> {
  const isWrite = method !== 'GET'
  if (isWrite) {
    pendingWrites++
    startedWrites++
  }

  try {
    const response = await axiosInstance.request<T>({
      method,
      url,
      data,
      ...options,
      headers: { ...serverHeaders(), ...options?.headers },
    })
    reportServerReachable()
    return response.data
  } catch (err) {
    // Axios error handling
    if (axios.isAxiosError(err) && err.response) {
      // Jeton refusé (NexTask Client) : retour à l'écran de connexion
      if (err.response.status === 401) void reportUnauthorized()
      else reportServerReachable()
      throw new ApiError(
        err.response.status,
        `HTTP ${err.response.status} - ${err.response.statusText} - ${JSON.stringify(err.response.data)}`,
        err.response.data,
      )
    } else {
      // Pas de réponse : serveur injoignable (bandeau de NexTask Client)
      if (axios.isAxiosError(err) && err.request) reportNetworkError()
      throw err
    }
  } finally {
    if (isWrite) pendingWrites--
  }
}

/**
 * PATCH qui survit à la fermeture de la page (`fetch` en `keepalive`, que
 * axios ne sait pas faire). Sert à envoyer une modification en attente au
 * déchargement de la fenêtre, sans attendre de réponse, d'où l'absence de
 * retour. Les erreurs sont ignorées, la page n'est plus là pour les montrer.
 *
 * @param url Chemin de la route, relatif au serveur
 * @param data Corps envoyé en JSON
 */
function patchOnUnload(url: string, data: unknown): void {
  fetch(`${baseUrl}${url}`, {
    method: 'PATCH',
    headers: { ...serverHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    keepalive: true,
  }).catch(() => undefined)
}

export const api = {
  get: <T>(url: string, options?: AxiosRequestConfig) => request<T>('GET', url, undefined, options),
  post: <T>(url: string, data?: unknown, options?: AxiosRequestConfig) => request<T>('POST', url, data, options),
  put: <T>(url: string, data?: unknown, options?: AxiosRequestConfig) => request<T>('PUT', url, data, options),
  patch: <T>(url: string, data?: unknown, options?: AxiosRequestConfig) => request<T>('PATCH', url, data, options),
  patchOnUnload,
  delete: <T>(url: string, options?: AxiosRequestConfig) => request<T>('DELETE', url, undefined, options),
}
