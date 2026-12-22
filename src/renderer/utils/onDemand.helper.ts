import { shallowRef, watch, type Component, type ShallowRef } from 'vue'
import { getLogger } from './logger'

/**
 * Composant chargé la première fois qu'il est demandé (dialogue, volet), pour ne
 * pas occuper de mémoire avant, puis gardé. À monter avec un `v-if` sur la valeur
 * renvoyée : il est alors créé déjà demandé, et doit s'ouvrir dès son montage.
 *
 * @param requested Vrai quand le composant doit s'afficher
 * @param load Import dynamique du composant
 * @param onFailure Chargement impossible : retire la demande, pour qu'une suivante réessaie
 * @returns Le composant, null tant qu'il n'a pas été chargé
 */
export function useOnDemandComponent<T extends Component>(
  requested: () => boolean,
  load: () => Promise<{ default: T }>,
  onFailure: () => void,
): Readonly<ShallowRef<T | null>> {
  const component = shallowRef(null) as ShallowRef<T | null>

  const stop = watch(
    requested,
    async (value) => {
      if (!value) return
      try {
        component.value = (await load()).default
        stop()
      } catch (error) {
        getLogger().error('Chargement à la demande impossible :', error)
        onFailure()
      }
    },
    { immediate: true },
  )

  return component
}
