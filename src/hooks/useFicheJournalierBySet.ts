// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook re-query POST debouncé du grain journalier d'un SOUS-ENSEMBLE de `cd_ref` (story 18-59).
 *
 * Quand un filtre DISCRIMINANT (LR / réglementaire / groupe) est posé sur une fiche TAXON SUPRA,
 * le calendrier doit refléter le sous-ensemble d'espèces matchant. Le client résout ce set de
 * `cd_ref` (depuis `obsFiltrables`) et le POSTe en BODY (`{ cdRefs }`) — JAMAIS en query string
 * (aucune clé de cache polluée ; le GET lazy 17-2/17-4 garde son cache). Le serveur agrège la VM
 * densité par set (`SUM(nb_obs)/jour`) : le spike AC-S1 impose cette agrégation serveur (grain
 * par-espèce-par-jour = 8 Mo Animalia côté client).
 *
 * Architecture (miroir `useFicheMaillesData`, 17-6) :
 *   - **Debounce 300 ms** + **AbortController dédié** (abort du précédent → pas de course périmée).
 *   - **Event-driven** (réagit au set), HORS du `Promise.all` identité mount-once.
 *   - `cdRefs === null` ⇒ hook en VEILLE (aucun POST) : le câblage retombe sur le GET lazy non filtré.
 *   - `cdRefs === []` ⇒ POST quand même → `{ journalier: [] }` (calendrier vide honnête, set passant vide).
 *   - Aucun `useAppStore`/`setFilter` (isolation AD1/CS4).
 *
 * ⚠️ Le set est dérivé des SEULS axes discriminants (le TEMPOREL est appliqué client-pur PAR-DESSUS
 * via `filterJournalierTemporal`) → ce hook ne re-POSTe PAS sur un changement de mois/années.
 */
import { useEffect, useRef, useState } from 'react'
import type { JournalierPoint } from '@/lib/fiches/journalierFilter'
import { avecPreviewFetch } from '@/lib/previewFetch'

const DEBOUNCE_MS = 300

export interface UseFicheJournalierBySetResult {
  /** Journalier agrégé du set, ou `null` tant qu'aucun POST n'a résolu / hook en veille. */
  journalier: JournalierPoint[] | null
  isFetching: boolean
}

interface Options {
  /** Endpoint POST, e.g. `/api/taxons/classe/123/journalier`. */
  endpoint: string
  /**
   * Set de `cd_ref` matchant les filtres discriminants. `null` ⇒ veille (le câblage utilise le GET
   * lazy). `[]` ⇒ POST → calendrier vide honnête. Identité stable attendue (mémoïsé côté appelant).
   */
  cdRefs: number[] | null
}

export function useFicheJournalierBySet({ endpoint, cdRefs }: Options): UseFicheJournalierBySetResult {
  const [journalier, setJournalier] = useState<JournalierPoint[] | null>(null)
  const [isFetching, setIsFetching] = useState(false)
  const controllerRef = useRef<AbortController | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Clé stable du set → évite une boucle de fetch sur une nouvelle identité de tableau à contenu égal.
  const cdRefsKey = cdRefs === null ? null : cdRefs.join(',')

  useEffect(() => {
    // Veille : pas de set discriminant → on laisse le câblage retomber sur le GET lazy.
    if (cdRefs === null) {
      setJournalier(null)
      setIsFetching(false)
      return
    }

    if (debounceRef.current !== null) clearTimeout(debounceRef.current)

    debounceRef.current = setTimeout(() => {
      controllerRef.current?.abort()
      const controller = new AbortController()
      controllerRef.current = controller
      setIsFetching(true)

      // ⚠️ Un `POST` porte le preview comme un `GET` (BAS-2, D12) : le middleware lit
      // `req.nextUrl.searchParams`, pas la méthode. La route ne lit pas la config aujourd'hui,
      // donc la décoration y est un no-op — et c'est EXACTEMENT pour cela qu'elle est faite (D4).
      fetch(avecPreviewFetch(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cdRefs }),
        signal: controller.signal,
      })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          return res.json() as Promise<{ journalier?: JournalierPoint[] }>
        })
        .then((data) => {
          if (controller.signal.aborted) return
          setJournalier(Array.isArray(data?.journalier) ? data.journalier : [])
          setIsFetching(false)
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return
          if ((err as { name?: string })?.name === 'AbortError') return
          console.error('[useFicheJournalierBySet] fetch error:', err)
          // Dégradé gracieux : calendrier vide propre, pas de crash.
          setJournalier([])
          setIsFetching(false)
        })
    }, DEBOUNCE_MS)

    return () => {
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current)
        debounceRef.current = null
      }
      // Abort de la requête DÉJÀ partie (hors fenêtre de debounce) : sans ça, un POST en vol
      // résoudrait après un changement de set (ou un retour en veille `cdRefs===null`) et
      // écraserait l'état avec des données périmées — violant le contrat « `cdRefs===null` ⇒
      // journalier null ». L'abort fait court-circuiter les `.then`/`.catch` (guard `aborted`).
      controllerRef.current?.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `cdRefsKey` (string) capture le contenu du set.
  }, [endpoint, cdRefsKey])

  // Abort au unmount (le cleanup de l'effet principal couvre déjà ce cas ; ceinture-bretelles).
  useEffect(() => () => controllerRef.current?.abort(), [])

  return { journalier, isFetching }
}
