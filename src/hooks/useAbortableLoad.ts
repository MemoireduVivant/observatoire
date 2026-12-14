// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useState, type DependencyList } from 'react'

export interface AbortableLoadResult<T> {
  data: T | null
  isLoading: boolean
  error: Error | null
}

/**
 * Hook minimal — exécute `loader(signal)` au mount et expose `{ data, isLoading, error }`.
 *
 * Cleanup au unmount via `controller.abort()`. Les rejets de type `AbortError`
 * sont silencés. Aucun cache, aucune revalidation, aucun retry : périmètre strict
 * voulu (règle n°2 de `backlog-cleanup-dry-admin-pages`).
 *
 * **Contrat consumer** : le `loader` est traité comme stable et n'est PAS dans les
 * deps de l'effet interne (le `eslint-disable react-hooks/exhaustive-deps` ci-dessous
 * supprime aussi la garde côté consumer). Toutes les variables capturées par le
 * loader (state, props, ids…) DOIVENT figurer dans `deps` sous peine de closure
 * stale silencieuse. Pour un loader paramétré, préférer `useAbortableLoad((s) =>
 * loadFoo(id, s), [id])` à la capture implicite.
 */
export function useAbortableLoad<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList = [],
): AbortableLoadResult<T> {
  const [data, setData] = useState<T | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    setIsLoading(true)
    setError(null)
    setData(null)

    let promise: Promise<T>
    try {
      promise = loader(controller.signal)
    } catch (err) {
      if (controller.signal.aborted) return
      setError(
        err instanceof Error
          ? err
          : new Error('Loader threw a non-Error value', { cause: err }),
      )
      setIsLoading(false)
      return () => controller.abort()
    }

    promise
      .then((result) => {
        if (controller.signal.aborted) return
        setData(result)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        const name =
          typeof err === 'object' && err !== null && 'name' in err
            ? String((err as { name: unknown }).name)
            : ''
        if (name === 'AbortError') return
        setError(
          err instanceof Error
            ? err
            : new Error('Loader threw a non-Error value', { cause: err }),
        )
      })
      .finally(() => {
        if (controller.signal.aborted) return
        setIsLoading(false)
      })

    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return { data, isLoading, error }
}
