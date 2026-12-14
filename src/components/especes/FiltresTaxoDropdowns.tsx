// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Champs taxonomiques du panneau Filtres de l'accueil Espèce.
 *
 * Depuis backlog-filtres-especes-4 (décision F5), ce ne sont plus des listes déroulantes, malgré
 * le nom du fichier gardé pour ne pas déplacer ses gardes :
 *  - chaque rang activé est un **champ à suggestions** (`ChampRangSuggestions`, AC1), chaque
 *    suggestion portant son nombre d'espèces (AC3) ;
 *  - l'entrée `taxon_unifie` rend le **champ unifié du territoire** (`RechercheTaxonUnifiee`, AC2),
 *    alimenté par le catalogue ;
 *  - un champ dont le domaine a au plus une valeur sur le catalogue ENTIER n'est pas rendu
 *    (`verdictTaxoPartage`, AC4, F11) : poser un filtre ne masque jamais un champ.
 *
 * ⛔ Tous écrivent par `applyFilterEvent` (AC6), dans les clés existantes du store : aucune clé neuve.
 *
 * Dans une feuille plein écran (le tiroir du menu Espèce, story backlog-smartphone-4, D3), chaque
 * rang est une LIGNE qui ouvre un écran de choix (`LigneSuggestionsEspeces`) : même source, même
 * moteur, même écriture. C'est la feuille qui le dit (`useEcranSuivant()`), ⛔ jamais le gabarit.
 * Le champ unifié reste un champ (D11, story 5).
 */
import React, { useCallback, useMemo } from 'react'
import { useAppStore } from '@/store/useAppStore'
import ChampRangSuggestions from './ChampRangSuggestions'
import LigneSuggestionsEspeces from './LigneSuggestionsEspeces'
import { useEcranSuivant } from '@/components/filters/FeuilleEcranSuivant'
import { videDepuisNom } from '@/lib/filters/ecranDeChoix'
import RechercheTaxonUnifiee from '@/components/RechercheTaxonUnifiee'
import {
  type CatalogueTaxoFilters,
  filtreLrActif,
  filtreReglActif,
  filtresCatalogueDepuisStore,
} from '@/hooks/useCatalogueEspeces'
import { useCatalogueObservations } from '@/hooks/useSurcoucheObservations'
import { optionsMenusPartage, verdictTaxoPartage, type MenuADeriver, type OptionMenu } from '@/lib/especes/catalogueDerivation'
import { libelleValeurFiltre, type ArbreTaxoKey } from '@/lib/filterConfig'
import {
  CLES_TAXO_UNIFIE,
  stateKeyTaxoUnifie,
  type CleTaxoUnifiee,
  type DisponiblesTaxo,
  type EspeceIndexable,
  type NbEspecesTaxo,
} from '@/lib/filters/rechercheTaxonUnifiee'
import { RANG_LIBELLE } from '@/lib/taxonRang'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { FilterState } from '@/types'

export type TaxoFilterKey =
  | 'selectedRegne'
  | 'selectedPhylum'
  | 'selectedClasse'
  | 'selectedOrdre'
  | 'selectedFamille'
  | 'selectedGroup2'

/** Un champ du panneau : un rang (sa clé de store) ou le champ unifié. */
export type ChampTaxo = TaxoFilterKey | 'taxon_unifie'

interface ChampRangConfig {
  key: TaxoFilterKey
  col: ArbreTaxoKey & keyof EspeceCatalogue
  /** Nom accessible et placeholder : un champ vide filtre sur toutes les valeurs. */
  nom: string
  rang: string
}

// ⛔ Aucun `translate` par entrée (story `backlog-libelles-fr-filtres-taxo`) : le libellé d'une
// option vient du REGISTRE (`valeursLatines` de `FilterDef`), résolu dans `optionsMenusPartage` ;
// la `value` reste le latin. Le phylum n'a pas de champ (« puces (aucun menu) »,
// `docs/admin-config/filters-config-arbre.md`) : il n'est dérivé que pour le champ unifié.
const CHAMPS_RANG: ChampRangConfig[] = [
  { key: 'selectedRegne', col: 'regne', nom: 'Tous les règnes', rang: RANG_LIBELLE.regne },
  { key: 'selectedGroup2', col: 'group2_inpn', nom: "Tous les groupes d'espèces", rang: "Groupe d'espèces" },
  { key: 'selectedClasse', col: 'classe', nom: 'Toutes les classes', rang: RANG_LIBELLE.classe },
  { key: 'selectedOrdre', col: 'ordre', nom: 'Tous les ordres', rang: RANG_LIBELLE.ordre },
  { key: 'selectedFamille', col: 'famille', nom: 'Toutes les familles', rang: RANG_LIBELLE.famille },
]

/** Champs rendus sans réglage admin : les cinq rangs, ordre par défaut (INV-E). */
const CHAMPS_DEFAUT: ChampTaxo[] = CHAMPS_RANG.map((c) => c.key)

/** Les six menus que le champ unifié indexe (le phylum compris). */
const MENUS_UNIFIE: MenuADeriver[] = CLES_TAXO_UNIFIE.map((cle) => ({
  key: stateKeyTaxoUnifie(cle) as keyof CatalogueTaxoFilters,
  col: cle,
}))

function toSelectedArray(value: unknown): string[] {
  if (value === null || value === undefined) return []
  if (Array.isArray(value)) return value.map(String)
  return [String(value)]
}

/** Les rangs seuls (les filtres que le champ unifié peut lui-même poser). */
function rangsSeuls(filters: FilterState): CatalogueTaxoFilters {
  return {
    selectedRegne: filters.selectedRegne,
    selectedPhylum: filters.selectedPhylum,
    selectedClasse: filters.selectedClasse,
    selectedOrdre: filters.selectedOrdre,
    selectedFamille: filters.selectedFamille,
    selectedGroup2: filters.selectedGroup2,
  }
}

/** Le catalogue vu par l'index du champ unifié : une ligne, son volume déjà agrégé. */
function versIndexable(e: EspeceCatalogue): EspeceIndexable {
  return {
    regne: e.regne ?? '',
    phylum: e.phylum ?? '',
    classe: e.classe ?? '',
    ordre: e.ordre ?? '',
    famille: e.famille ?? '',
    group2: e.group2_inpn ?? '',
    nbObs: e.nb_obs ?? 0,
  }
}

interface FiltresTaxoDropdownsProps {
  id?: string
  onAfterToggle?: () => void
  /** Champs activés par l'admin, dans l'ordre du réglage (`filters_config_arbre`).
   *  `undefined` ⇒ les cinq rangs, ordre par défaut (comportement d'avant, INV-E). */
  orderedKeys?: ChampTaxo[]
  /** Story `backlog-filtres-especes-10` (gate du 2026-10-02) : un rang (règne → famille) vient
   *  d'être choisi dans le panneau. La page y répond en zoomant l'arbre dessus. */
  onRangChoisi?: () => void
  /** Pied des écrans de choix multiples (« 1 204 espèces », `null` inconnu) : voir `FiltresPanel`. */
  compteEspeces?: string | null
}

/** Les clés de lignée : un choix sur l'une d'elles est un geste de navigation dans l'arbre. */
const CLES_LIGNEE: ReadonlySet<keyof FilterState> = new Set<keyof FilterState>([
  'selectedRegne',
  'selectedPhylum',
  'selectedClasse',
  'selectedOrdre',
  'selectedFamille',
])

export default function FiltresTaxoDropdowns({ id, onAfterToggle, orderedKeys, onRangChoisi, compteEspeces }: FiltresTaxoDropdownsProps) {
  // D3 : le contenant décide. Dans une feuille plein écran, des lignes ; ailleurs, les champs.
  const enFeuille = useEcranSuivant() !== null
  // Story `backlog-filtres-especes-7` : verdict et index de recherche sur le catalogue ENTIER,
  // comptes des options sur le catalogue SOUS OBSERVATION (années, mois, lieux posés).
  const { catalogue, catalogueObs, loading } = useCatalogueObservations()
  const filters = useAppStore((s) => s.filters)
  const applyFilterEvent = useAppStore((s) => s.applyFilterEvent)

  // AC4 : verdict lu sur le catalogue ENTIER, une fois par catalogue chargé. Aucun filtre n'y entre.
  const verdict = useMemo(() => verdictTaxoPartage(catalogue), [catalogue])

  // ⚠️ Mémoïsés : ces tableaux sont des DÉPENDANCES de la dérivation ci-dessous (story B3).
  // Recréer leur identité à chaque rendu annulerait le partage, sans rien casser de visible.
  const champs = useMemo(() => orderedKeys ?? CHAMPS_DEFAUT, [orderedKeys])
  const champsRang = useMemo(
    () =>
      champs
        .map((k) => CHAMPS_RANG.find((c) => c.key === k))
        .filter((c): c is ChampRangConfig => c !== undefined && !verdict.masquees.has(c.col)),
    [champs, verdict]
  )
  // Le champ unifié n'a de sens que si l'un de ses six rangs a plus d'une valeur.
  const avecUnifie = useMemo(
    () => champs.includes('taxon_unifie') && CLES_TAXO_UNIFIE.some((cle) => !verdict.masquees.has(cle)),
    [champs, verdict]
  )
  const menus = useMemo<MenuADeriver[]>(
    () => (avecUnifie ? MENUS_UNIFIE : champsRang.map(({ key, col }) => ({ key, col }))),
    [avecUnifie, champsRang]
  )

  /* Story B3 (AC06, AC07) — la dérivation est faite UNE FOIS par `(catalogue, filtres,
   * menus rendus)` et servie aux deux montages de ce composant (le panneau de la branche
   * étroite et l'overlay de la branche bureau sont tous deux dans le DOM quand le visiteur
   * clique ses filtres). Le `useMemo` reste : il évite l'appel quand rien n'a changé ; le
   * cache de module, lui, évite le RECALCUL quand c'est l'autre montage qui a déjà payé.
   * ⛔ Ne pas y substituer un démontage conditionné au gabarit (D6 de 28-4.3a, interdiction
   * permanente) — voir l'en-tête de `catalogueDerivation.ts`. */
  const options = useMemo(
    // Story `backlog-filtres-especes-5` : les comptes suivent aussi la Liste rouge et le réglementaire.
    () => optionsMenusPartage(catalogueObs, filtresCatalogueDepuisStore(filters), menus),
    [catalogueObs, filters, menus]
  ) as Partial<Record<TaxoFilterKey, OptionMenu[]>>

  const poser = useCallback(
    (filterKey: keyof FilterState, value: string, source: string) => {
      applyFilterEvent({ filterKey, value, source })
      // Après l'écriture : la page lit le store à jour pour décider du zoom.
      if (CLES_LIGNEE.has(filterKey)) onRangChoisi?.()
      onAfterToggle?.()
    },
    [applyFilterEvent, onAfterToggle, onRangChoisi]
  )

  // ── Champ unifié (AC2) : mêmes options que les champs de rang, une saisie pour six rangs ──
  const especesIndexables = useMemo(
    () => (avecUnifie ? catalogue.map(versIndexable) : null),
    [avecUnifie, catalogue]
  )
  const { disponibles, nbEspeces } = useMemo(() => {
    const d: DisponiblesTaxo = {}
    const n: NbEspecesTaxo = {}
    if (!avecUnifie) return { disponibles: d, nbEspeces: n }
    for (const cle of CLES_TAXO_UNIFIE) {
      // Un rang à valeur unique n'est pas proposé : le poser ne filtrerait rien (AC4).
      if (verdict.masquees.has(cle)) continue
      const opts = options[stateKeyTaxoUnifie(cle) as TaxoFilterKey] ?? []
      d[cle] = opts.map((o) => o.value)
      n[cle] = new Map(opts.map((o) => [o.value, o.nbEspeces]))
    }
    return { disponibles: d, nbEspeces: n }
  }, [avecUnifie, options, verdict])
  const selectionUnifie = useMemo(
    () =>
      Object.fromEntries(
        CLES_TAXO_UNIFIE.map((cle) => [cle, toSelectedArray(filters[stateKeyTaxoUnifie(cle)])])
      ) as Record<CleTaxoUnifiee, string[]>,
    [filters]
  )
  // Story `backlog-filtres-especes-5` : la Liste rouge et le réglementaire bornent aussi les
  // suggestions, le « rien trouvé » doit le dire.
  const autresFiltresActifs = useMemo(
    () =>
      Object.values(rangsSeuls(filters)).some((v) => toSelectedArray(v).length > 0) ||
      filtreLrActif(filters) !== null ||
      filtreReglActif(filters).length > 0,
    [filters]
  )

  // ⚠️ Pas de champ tant que le catalogue charge : sans domaine connu, rien n'est masqué (AC4),
  // et un champ à valeur unique apparaîtrait puis disparaîtrait sous les yeux du visiteur. Le
  // panneau monte sa propre instance du hook, qui recharge à chaque ouverture (mesuré le
  // 2026-10-01 : le champ Règne clignotait sur biodivhdf).
  if (loading) {
    return (
      <p id={id} role="status" className="text-xs text-gray-500 italic">
        Chargement des filtres…
      </p>
    )
  }

  return (
    <div id={id} className="flex flex-col gap-3">
      {champs.map((champ) => {
        if (champ === 'taxon_unifie') {
          if (!avecUnifie) return null
          // ⛔ Une SAISIE, jamais un état : la suggestion choisie est écrite dans le `stateKey`
          // EXISTANT de son rang, par `applyFilterEvent` (règle 9). Garde G6 :
          // `taxoUnifieCablage.test.ts`.
          return (
            <RechercheTaxonUnifiee
              key={champ}
              especes={especesIndexables}
              disponibles={disponibles}
              nbEspeces={nbEspeces}
              selection={selectionUnifie}
              onToggle={(cle, valeur) => poser(stateKeyTaxoUnifie(cle), valeur, 'TaxonUnifie')}
              autresFiltresActifs={autresFiltresActifs}
              compteEcran={compteEspeces}
              className="w-full!"
            />
          )
        }
        const config = champsRang.find((c) => c.key === champ)
        if (!config) return null
        if (enFeuille) {
          return (
            <LigneSuggestionsEspeces
              key={champ}
              titre={config.rang}
              invite={config.nom}
              vide={videDepuisNom(config.nom)}
              options={options[champ] ?? []}
              selection={toSelectedArray(filters[champ])}
              libelleHorsOptions={(v) => libelleValeurFiltre(champ, v)}
              onToggle={(value) => poser(champ, value, 'CatalogueFiltres')}
              compteEspeces={compteEspeces}
            />
          )
        }
        return (
          <ChampRangSuggestions
            key={champ}
            nom={config.nom}
            rang={config.rang}
            options={options[champ] ?? []}
            selection={toSelectedArray(filters[champ])}
            libelleHorsOptions={(v) => libelleValeurFiltre(champ, v)}
            onToggle={(value) => poser(champ, value, 'CatalogueFiltres')}
          />
        )
      })}
    </div>
  )
}
