// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LA SOURCE du filtre taxonomique du choroplèthe (`ChoroplethTaxoSearch`, story
 * backlog-smartphone-5, D1, D3) : le fetch des suggestions, son débounce, son annulation, le
 * filtre `allowed_ranks` du tenant, et le MODE de requête dérivé de l'état (découverte, affinage,
 * recherche). La liste flottante (grand gabarit, admin) et l'écran de choix (menu Territoire sous
 * 1024 px) la lisent toutes deux : ⛔ jamais un second fetch.
 *
 * Le composant garde ce qui est propre à la liste flottante : sa position, son
 * `IntersectionObserver`, son option active au clavier.
 */

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { loadChoroplethSuggestions, type ChoroplethSuggestionCategory } from '@/lib/data/choropleth'
import { childDimOf, makeChoroplethFiltre, type ChoroplethDim, type ChoroplethFiltre } from '@/lib/choroplethTaxo'
import { ligneSuggestionChoroplethe, type ItemSuggestionChoroplethe } from '@/lib/choroplethNoms'
import type { OptionChoix, SourceChoix } from '@/lib/filters/ecranDeChoix'

const DEBOUNCE_MS = 250
export const MIN_Q_CHOROPLETHE = 2
/** Options de tête de l'écran (D3, D4) : ne peuvent pas être une valeur `rang:id`. */
export const VALEUR_TOUS_LES_TAXONS = '\u0000tous'
export const VALEUR_PARCOURIR = '\u0000parcourir'
const isAbort = (e: unknown) => e instanceof Error && e.name === 'AbortError'

/** Rang au singulier pour la ligne secondaire « famille · Orchidaceae » (AC5). */
export const RANG_LABEL: Record<ChoroplethDim, string> = {
  groupe: 'groupe',
  regne: 'règne',
  phylum: 'embranchement',
  classe: 'classe',
  ordre: 'ordre',
  famille: 'famille',
  espece: 'espèce',
}

export interface EntreeSourceChoroplethTaxo {
  /** Mode contrôlé (écran admin) : voir `ChoroplethTaxoSearch`. Absent : le store. */
  value?: ChoroplethFiltre | null
  onChange?: (f: ChoroplethFiltre | null) => void
  allowedRanks?: ChoroplethDim[]
  territoireType?: string
  /** Liste ou écran ouvert : le fetch ne part qu'à cette condition. */
  actif: boolean
}

export function useSourceChoroplethTaxo({ value, onChange, allowedRanks, territoireType, actif }: EntreeSourceChoroplethTaxo) {
  const store = useAppStore()
  // Contrôlé dès qu'un `onChange` est fourni (l'admin pilote l'état) ; sinon branché sur le store.
  const controlled = onChange !== undefined
  const choroplethFiltre = controlled ? (value ?? null) : store.choroplethFiltre
  const setChoroplethFiltre = controlled ? onChange : store.setChoroplethFiltre
  const choroplethAllowedRanks = allowedRanks ?? store.choroplethAllowedRanks
  const activeTerritoireType = territoireType ?? store.activeTerritoireType

  const [query, setQuery] = useState('')
  const [categories, setCategories] = useState<ChoroplethSuggestionCategory[]>([])
  const [loading, setLoading] = useState(false)
  // La saisie qui a PRODUIT `categories` : le surlignage et « aussi : X » se calculent sur elle, pas
  // sur la frappe en cours (debounce de 250 ms, revue backlog-noms-fr-2, N3).
  const [saisieServie, setSaisieServie] = useState<string | undefined>(undefined)
  // Une réponse est-elle revenue pour le contexte de requête courant ? Gate les états
  // « vide » pour ne pas flasher un message entre l'ouverture et le premier fetch.
  const [hasFetched, setHasFetched] = useState(false)
  // « Parcourir les groupes » (AC6) force la découverte même quand un filtre supra est
  // actif (qui déclencherait sinon l'affinage). Remis à false dès qu'on tape ou sélectionne.
  const [browseGroups, setBrowseGroups] = useState(false)

  // Mode de requête dérivé de l'état (jamais dupliqué) :
  //  - q ≥ 2 car → recherche ;
  //  - sinon, filtre supra avec enfants ET pas de « parcourir » forcé → affinage (descente) ;
  //  - sinon → découverte (groupes du territoire).
  const parentDescent =
    !browseGroups &&
    query.trim().length < MIN_Q_CHOROPLETHE &&
    choroplethFiltre?.kind === 'supra' &&
    childDimOf(choroplethFiltre.rang) !== null
      ? `${choroplethFiltre.rang}:${choroplethFiltre.id}`
      : undefined
  const searchQ = query.trim().length >= MIN_Q_CHOROPLETHE ? query.trim() : undefined

  // Fetch débonçé + annulable. Découverte/affinage : instantané à l'ouverture (pas de debounce) ;
  // recherche : debounce ~250 ms (AC12).
  useEffect(() => {
    if (!actif) {
      // À la fermeture : plus de suggestions périmées cliquables à la réouverture.
      setCategories([])
      return
    }
    setHasFetched(false)
    const controller = new AbortController()
    const delay = searchQ ? DEBOUNCE_MS : 0
    const t = setTimeout(() => {
      setLoading(true)
      loadChoroplethSuggestions(
        { type: activeTerritoireType, q: searchQ, parent: parentDescent },
        controller.signal,
      )
        .then((res) => { setCategories(res.categories); setSaisieServie(searchQ) })
        .catch((e) => { if (!isAbort(e)) setCategories([]) })
        .finally(() => { setLoading(false); if (!controller.signal.aborted) setHasFetched(true) })
    }, delay)
    return () => { clearTimeout(t); controller.abort() }
  }, [actif, searchQ, parentDescent, activeTerritoireType])

  // Policy tenant (D2) : `allowed_ranks` gate AUSSI les résultats de recherche, pas
  // seulement le parcours — une seule autorité, deux surfaces.
  const visibleCategories = useMemo(
    () => categories.filter((c) => (choroplethAllowedRanks as string[]).includes(c.rang)),
    [categories, choroplethAllowedRanks],
  )
  const flatOptions = useMemo(
    () => visibleCategories.flatMap((cat) => cat.items.map((item) => ({ rang: cat.rang, item }))),
    [visibleCategories],
  )

  /**
   * La ligne affichée d'une suggestion (backlog-noms-fr-2, D2-2) : nom français, latin en
   * sous-ligne, parent traduit, « aussi : X » quand la saisie a trouvé un nom secondaire.
   */
  const nommer = (rang: ChoroplethDim, item: ItemSuggestionChoroplethe) => ligneSuggestionChoroplethe(rang, item, saisieServie)

  /**
   * Pose le filtre (même écriture qu'avant) ; rend le filtre posé, `null` si le rang est inconnu.
   * ⚠️ D-N2 : `id` reste l'identifiant de la route (latin ou `cd_ref_sp`) ; seul `label`, cosmétique,
   * reçoit le nom affiché au moment du choix (le seul nom d'une espèce que le client connaisse).
   */
  const appliquer = (rang: string, id: number | string, label: string): ChoroplethFiltre | null => {
    const filtre = makeChoroplethFiltre(rang, id, label)
    if (!filtre) return null
    setChoroplethFiltre(filtre)
    setQuery('')
    setBrowseGroups(false)
    return filtre
  }

  const clearFiltre = () => {
    setChoroplethFiltre(null)
    setBrowseGroups(false)
    setQuery('')
  }

  /**
   * L'écran de choix (D3, D4) : choix SIMPLE, un taxon s'applique et revient. En tête,
   * « Tous les taxons » (retirer le filtre, sans saisie), et « Parcourir les groupes » en mode
   * affinage ou quand la recherche ne trouve rien (l'issue de secours d'AC6). Rouvrir l'écran
   * après un taxon supra montre ses enfants : le mode affinage se dérive de l'état.
   */
  const affinage = parentDescent !== undefined
  const rechercheVide = Boolean(searchQ) && hasFetched && flatOptions.length === 0
  const tete: OptionChoix[] = [
    ...(searchQ ? [] : [{ value: VALEUR_TOUS_LES_TAXONS, label: 'Tous les taxons' }]),
    ...(affinage || rechercheVide ? [{ value: VALEUR_PARCOURIR, label: 'Parcourir les groupes' }] : []),
  ]
  // L'écran porte un `detail` texte : « aussi : X » y est sans surlignage (la liste flottante, elle,
  // le surligne). Typographie (D-N10, backlog-noms-fr-4) : la ligne d'un rang supra est en romain
  // (`detailRomain`), celle d'une espèce en italique, son binôme en tête ; une espèce sans nom
  // français a son binôme en titre, en italique (`labelItalique`).
  const optionsTaxons: OptionChoix[] = visibleCategories.flatMap((cat) =>
    cat.items.map((item) => {
      const ligne = nommer(cat.rang, item)
      const detail = [ligne.latin?.texte, RANG_LABEL[cat.rang], ligne.parent].filter(Boolean).join(' · ')
      const espece = cat.rang === 'espece'
      return {
        value: `${cat.rang}:${item.id}`,
        label: ligne.titre,
        groupe: cat.label,
        detail: ligne.aussi ? `${detail} · aussi : ${ligne.aussi}` : detail,
        ...(espece ? {} : { detailRomain: true }),
        ...(espece && ligne.latin === null ? { labelItalique: true } : {}),
      }
    }),
  )
  const source: SourceChoix = {
    requete: query,
    setRequete: (q) => { setQuery(q); setBrowseGroups(false) },
    options: [...tete, ...optionsTaxons],
    // « Chargement » seulement tant qu'aucune option n'est là : pendant une frappe, la liste
    // précédente reste affichée jusqu'à la réponse (même règle que la liste flottante).
    chargement: actif && !hasFetched && flatOptions.length === 0,
    valeurs: choroplethFiltre ? [`${choroplethFiltre.rang}:${choroplethFiltre.id}`] : [VALEUR_TOUS_LES_TAXONS],
    onChoisir: (v) => {
      if (v === VALEUR_TOUS_LES_TAXONS) return void clearFiltre()
      if (v === VALEUR_PARCOURIR) {
        setBrowseGroups(true)
        setQuery('')
        return false // l'écran reste, sur les groupes
      }
      const trouve = flatOptions.find(({ rang, item }) => `${rang}:${item.id}` === v)
      // Rang inconnu : rien n'est posé, l'écran reste (jamais un retour muet).
      if (trouve && appliquer(trouve.rang, trouve.item.id, nommer(trouve.rang, trouve.item).titre)) return
      return false
    },
    multiple: false,
  }

  return {
    source,
    choroplethFiltre,
    query,
    setQuery,
    loading,
    hasFetched,
    browseGroups,
    setBrowseGroups,
    searchQ,
    saisieServie,
    parentDescent,
    categories,
    visibleCategories,
    flatOptions,
    nommer,
    appliquer,
    clearFiltre,
  }
}
