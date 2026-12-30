import { useSyncExternalStore } from 'react'

export const go = (path: string) => {
  location.hash = path
}
export function useRoute() {
  const hash = useSyncExternalStore(
    (l) => (window.addEventListener('hashchange', l), () => window.removeEventListener('hashchange', l)),
    () => location.hash,
  )
  return hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent)
}
