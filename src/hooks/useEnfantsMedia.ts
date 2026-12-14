// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook — galerie des « espèces filles » illustrées d'un taxon supra (story 18-24,
 * carrousel multi-espèces du bloc « En quelques mots »). Fetch la route 18-23
 * (`/api/taxons/[rang]/[cd_ref]/enfants-media`) qui renvoie le top-N espèces filles
 * × 1 photo (la `default_photo`) + `nbEspecesTotal` (compte de TOUTES les espèces
 * filles, illustrées ou non) pour le micro-label « N sur M ».
 *
 * MIROIR STRICT de `useTaxonMedia` (story 13-5) : `AbortController` au cleanup,
 * refetch piloté par la seule identité de la cible (`key`), init **eager**
 * (`loading: true` dès qu'une cible est fournie — anti-reflow D7), **AUCUNE**
 * écriture du store Zustand (contexte lecture isolé, cohérent fiches Epic 9). La
 * route 18-23 dégrade en `{ especes: [], nbEspecesTotal: 0 }` (fallback 42P01/42703,
 * instance non seedée) → ici `especes = []`, la moitié « En images » retombe sur le
 * cadre état-vide jumeau (gémellité 18-19), sans casser le duo.
 *
 * Cible **taxon-only** : la galerie d'espèces filles n'a de sens que pour un taxon
 * supra (règne…famille) ; pas d'union espèce comme `MediaTarget`.
 *
 * ⚠️ La route renvoie `nom = NULLIF(nom_vern, '')`, le `nom_vern` TaxRef BRUT (série
 * `backlog-noms-fr`) : `null` sans vernaculaire, sinon la LISTE concaténée des noms. Une réponse
 * mise en cache avant la série peut encore porter `nom = nom_valide`. Le carrousel nomme
 * l'espèce au rendu (`nomAffichableTaxon`), qui ne rend jamais deux fois le même nom.
 */

import { useEffect, useState } from 'react'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { MediaPhoto } from '@/lib/taxonMedia'
import { avecPreviewFetch } from '@/lib/previewFetch'

/** Cible galerie — taxon supra uniquement (rang + cd_ref entier). */
export interface EnfantsMediaTarget {
  rang: TaxonRangSupra
  cdRef: number
}

/** Une espèce fille illustrée : identité minimale (camelCase) + 1 photo. */
export interface EspeceEnfantMedia {
  cdRef: number
  /** `nom_vern` TaxRef brut si présent, sinon `null` : une donnée, jamais affichée telle quelle. */
  nom: string | null
  /** Binôme scientifique (toujours présent). */
  nomValide: string
  nbObs: number
  photo: MediaPhoto
}

export interface UseEnfantsMediaState {
  especes: EspeceEnfantMedia[]
  /** Total d'espèces filles du taxon (illustrées ou non) — label « N sur M ». */
  nbEspecesTotal: number
  loading: boolean
  error: string | null
}

const INITIAL_STATE: UseEnfantsMediaState = {
  especes: [],
  nbEspecesTotal: 0,
  loading: false,
  error: null,
}

/**
 * Construit l'URL de la route 18-23 pour une cible taxon. Pure (testable).
 */
export function enfantsMediaUrl(target: EnfantsMediaTarget): string {
  return `/api/taxons/${target.rang}/${target.cdRef}/enfants-media/`
}

/** Clé d'identité de la cible — refetch uniquement quand elle change. */
function targetKey(target: EnfantsMediaTarget | null): string | null {
  if (!target) return null
  return `taxon:${target.rang}:${target.cdRef}`
}

/** Forme brute d'une entrée du contrat route 18-23 (snake_case). */
interface EnfantMediaRaw {
  cd_ref: number
  nom: string | null
  nom_valide: string
  nb_obs: number | string
  photo: MediaPhoto
}

/** Forme brute du payload route 18-23. */
interface EnfantsMediaRaw {
  especes?: unknown
  nbEspecesTotal?: unknown
}

/** Mappe les entrées brutes (snake_case) en `EspeceEnfantMedia` (camelCase), en
 *  écartant défensivement les entrées malformées (photo/url absente). */
function mapEnfants(raw: unknown): EspeceEnfantMedia[] {
  if (!Array.isArray(raw)) return []
  const out: EspeceEnfantMedia[] = []
  for (const e of raw as EnfantMediaRaw[]) {
    if (!e || typeof e.photo?.url !== 'string') continue
    out.push({
      cdRef: e.cd_ref,
      nom: typeof e.nom === 'string' && e.nom.trim() !== '' ? e.nom : null,
      nomValide: e.nom_valide,
      nbObs: Number(e.nb_obs),
      photo: e.photo,
    })
  }
  return out
}

/**
 * Résout la galerie d'espèces filles d'une cible taxon. `null` ⇒ aucun fetch (état
 * repos). Initialisation eager : `loading: true` dès qu'une cible est fournie au
 * premier rendu — évite le flash `[] → carrousel` et laisse le bloc réserver la
 * dimension photo tant que `loading` (anti-reflow D7).
 */
export function useEnfantsMedia(target: EnfantsMediaTarget | null): UseEnfantsMediaState {
  const [state, setState] = useState<UseEnfantsMediaState>(() => ({
    especes: [],
    nbEspecesTotal: 0,
    loading: target !== null,
    error: null,
  }))
  const key = targetKey(target)

  // ⚠️ **Reset SYNCHRONE au changement de cible** (patron React « ajuster l'état pendant le
  // rendu »), aligné sur `useTaxonMedia` qui le portait déjà. L'initialiseur eager ci-dessus
  // ne joue qu'au MONTAGE : sans ce reset, le rendu qui suit un changement de cible garde
  // `especes` de la cible PRÉCÉDENTE avec `loading:false` — et comme `useEffect` s'exécute
  // APRÈS le paint, cette frame est RÉELLEMENT peinte : l'ancienne galerie s'affiche sous le
  // nouveau nom, légendes et liens `/espece/[cd_ref]` compris, qui pointent alors sur les
  // espèces d'un autre taxon.
  // Latent tant que ce hook n'alimentait que la FICHE (son identité ne bouge pas sans
  // remontage) ; permanent depuis que le cadre de l'arbre le consomme, où chaque clic de nœud
  // change la cible. Verrou : le test « AUCUN RENDU n'associe la galerie précédente à la
  // nouvelle identité » de `useFicheImages.test.tsx`, qui observe la SUITE des rendus — une
  // lecture post-`act()` serait aveugle (les effets y sont déjà vidés).
  const [stateKey, setStateKey] = useState<string | null>(key)
  if (stateKey !== key) {
    setStateKey(key)
    setState({ ...INITIAL_STATE, loading: key !== null })
  }

  useEffect(() => {
    if (!target || key === null) {
      setState(INITIAL_STATE)
      return
    }

    const controller = new AbortController()
    const { signal } = controller
    setState({ ...INITIAL_STATE, loading: true })

    fetch(avecPreviewFetch(enfantsMediaUrl(target)), { signal })
      .then((res) => {
        if (!res.ok) throw new Error(`enfants-media HTTP ${res.status}`)
        return res.json() as Promise<EnfantsMediaRaw>
      })
      .then((payload) => {
        if (signal.aborted) return
        const especes = mapEnfants(payload?.especes)
        const nbEspecesTotal =
          typeof payload?.nbEspecesTotal === 'number' ? payload.nbEspecesTotal : especes.length
        setState({ especes, nbEspecesTotal, loading: false, error: null })
      })
      .catch((err) => {
        if (signal.aborted) return
        const name = (err as { name?: string } | null)?.name
        if (name === 'AbortError') return
        console.error('Erreur chargement galerie espèces filles:', err)
        setState({
          especes: [],
          nbEspecesTotal: 0,
          loading: false,
          error: 'Erreur chargement de la galerie',
        })
      })

    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return state
}
