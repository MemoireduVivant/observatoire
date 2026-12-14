// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { Search, ChevronDown } from 'lucide-react'
import { FilterBarHeaderCluster } from './filters/FilterBarShell'
import FilterControlsRow from './filters/FilterControlsRow'
import YearRangeInputs from './filters/YearRangeInputs'
import ClearAllButton from './filters/ClearAllButton'
import MonthSelect from './filters/MonthSelect'
import ActiveFilterChips, { type FilterChip } from './filters/ActiveFilterChips'
import FilterSheet from './filters/FilterSheet'
import FilterSheetTrigger from './filters/FilterSheetTrigger'
import FilterSheetFooter from './filters/FilterSheetFooter'
import FilterGroupCollapsible from './filters/FilterGroupCollapsible'
import { EcranSuivant } from './filters/FeuilleEcranSuivant'
import {
  BoutonModifierFiltres,
  PiedRetourFiltres,
  TitreResumeFiltres,
  type EtatFiltresActifs,
} from './filters/ResumeFiltresMenu'
import { getFilterDisplayValue, isExcludableFilterKey } from '../utils/filterHelpers'
import { FILTER_REGISTRY, libelleValeurFiltre, optionsValeursFiltre, resolveTerritoireFilterSections } from '../lib/filterConfig'
import { filterLabel } from '../lib/filters/filterLabels'
import { grouperFiltres, groupeOuvertParDefaut } from '../lib/filters/filterGroups'
import { matchesSpeciesFilters } from '../utils/filterUtils'
import { chipColorAt } from '../lib/filterChipColor'
import { isValidLRFilterValue } from '../utils/lrMapping'
import { useGabarit } from '../hooks/useGabarit'
import CustomSelect from './CustomSelect'
import SpeciesAutocomplete from './SpeciesAutocomplete'
import RechercheTaxonUnifiee from './RechercheTaxonUnifiee'
import { CLES_TAXO_UNIFIE, stateKeyTaxoUnifie, type CleTaxoUnifiee } from '../lib/filters/rechercheTaxonUnifiee'
import type { FilterEvent, FilterState } from '../types'
import { categorieListeRouge } from '@/utils/lrMapping'
import { nomFrancaisEspece } from '@/lib/nomVernaculaire'

/** Formate une date ISO "YYYY-MM-DD" en "DD/MM/YYYY" pour les badges filtre. */
function formatDateForBadge(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

const MONTH_NAMES = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
]

/** Convertit une valeur store (null | single | array) en array pour CustomSelect.selected */
function toSelectedArray(value: unknown): (string | number)[] {
  if (value === null || value === undefined) return []
  if (Array.isArray(value)) return value
  return [value as string | number]
}

/**
 * Un filtre du registre territoire est-il actif dans le store `filters` ? (décision 4 de
 * backlog-filtres-territoire-sections-avancees) — dérive l'ouverture automatique de la
 * section « Filtres avancés », sans code de détection « vient d'une URL » : le lien
 * partagé restaure ses valeurs dans ce même état `filters` (`applyFiltersFromURL`).
 * `annees` n'a pas de `stateKey` unique dans `FILTER_REGISTRY` (deux champs bornes).
 *
 * ⚠️ **`annees` : « actif » veut dire POSÉ PAR LE VISITEUR, pas « non nul ».** Le store
 * pré-remplit `anneeDebut` avec `features.default_year_start` à l'init
 * (`adminSlice.initFromAdminConfig`) ET le RESTAURE sur `clearFilters` / changement de
 * territoire (`filtersSlice`). Un test `anneeDebut != null` rendait donc `annees`
 * éternellement actif sur tout tenant ayant réglé une année de début : la section avancée
 * s'ouvrait d'office à l'atterrissage, le libellé annonçait « (1 actif) » sans que le
 * visiteur ait rien fait, et « Effacer tout » ne la refermait pas — soit exactement
 * l'inverse de l'objectif éditorial de la story.
 */
function isFilterKeyActive(
  key: string,
  filters: FilterState,
  defaultAnneeDebut: number | null
): boolean {
  if (key === 'annees') {
    return filters.anneeFin != null ||
      (filters.anneeDebut != null && filters.anneeDebut !== defaultAnneeDebut)
  }
  const stateKey = FILTER_REGISTRY.find(f => f.key === key)?.stateKey
  if (!stateKey) return false
  const value = filters[stateKey]
  if (value === null || value === undefined) return false
  return Array.isArray(value) ? value.length > 0 : true
}

interface FilterBarProps {
  noBottomMargin?: boolean
  compactPadding?: boolean
  className?: string
  isLocked?: boolean
  /**
   * Story 28-3.3 (AC10) — nombre d'observations que les filtres courants laissent, affiché au
   * pied du panneau plein écran (« Fermer · N observations »).
   *
   * ⛔ **C'est une PROP, et ce n'est pas négociable : le store ne peut pas la fournir ici.**
   * `FilterBar` lit `communeData` (la Map de TOUTES les zones) sans savoir laquelle est
   * courante — et `ComparisonHeader` le monte sur DEUX territoires à la fois. L'appelant passe
   * donc la valeur qu'il affiche DÉJÀ dans son bandeau (`filteredStats.totalObs`, issu de
   * `sommeNbObs`) : le pied et le bandeau ne lisent pas seulement la même formule, ils lisent
   * la MÊME VARIABLE.
   *
   * Absente ⇒ le pied rend « Fermer » sans compte. C'est le cas de la grille de comparaison,
   * où deux territoires sont filtrés ensemble : un chiffre unique y désignerait un territoire
   * que rien ne nomme. Mieux vaut pas de nombre qu'un nombre ambigu.
   */
  nbObsFiltrees?: number
  /**
   * Nom du territoire consulté, lu par le champ « Groupe taxonomique » pour que son « rien
   * trouvé » dise OÙ (backlog-filtre-taxo-unifie-territoire, AC12). Même raison que
   * `nbObsFiltrees` : la barre ne sait pas quel territoire est courant. Absent (grille de
   * comparaison, deux territoires) ⇒ le champ dit « ici », jamais un nom au hasard.
   */
  nomTerritoire?: string
  /**
   * Où la barre est rendue (story backlog-bandeau-3, D3-9 et D3-10). `'page'` (défaut) : la barre
   * de toujours (barre large, ou bouton et feuille sous 1024 px). `'menu'` : dans le menu plein
   * écran de la page, le RÉSUMÉ des filtres (titre, « Tout effacer », pastilles, « Modifier les
   * filtres »), et l'écran suivant « Filtres » qui porte le corps de la feuille, le même. Les
   * pastilles et le corps sont ceux de la feuille, jamais une seconde construction.
   */
  rendu?: 'page' | 'menu'
  /**
   * Publie le nombre de filtres actifs (celui du bouton « Filtres », à l'identique) et s'il reste
   * quelque chose à effacer, pour le badge et la ligne du menu de la page. `effacable` est faux
   * quand le seul filtre actif est l'année de début par défaut du tenant, que « Tout effacer »
   * remet à sa valeur (T0 de backlog-bandeau-3). Passer une fonction stable (un `setState`).
   */
  onEtatFiltres?: (etat: EtatFiltresActifs) => void
}

export default function FilterBar({ compactPadding = false, noBottomMargin = false, className = '', isLocked = false, nbObsFiltrees, nomTerritoire, rendu = 'page', onEtatFiltres }: FilterBarProps) {
  /**
   * Story 28-3.3 (D3) — PRÉDICAT POSITIF, jamais `useGabarit() !== 'large'`.
   *
   * `useGabarit()` est TRI-ÉTAT : il rend `null` pendant le SSR et le premier rendu client.
   * `null !== 'large'` vaut `true` — la forme négative monterait donc la feuille et le
   * déclencheur sur un poste de bureau, puis les démonterait après hydratation. La docstring du
   * module l'interdit en toutes lettres (« tout appelant qui MONTE quelque chose de coûteux doit
   * tester `=== 'large'` / `=== 'petit'`, jamais une valeur par défaut »), avec la régression
   * citée : le double montage de MapLibre de `backlog-perf-accueil-payload` (F5).
   *
   * Pendant `null`, `enFeuille` vaut donc `false` : c'est la barre HISTORIQUE qui est rendue.
   * Un rideau statique interdit la forme négative dans tout `src/**` (`gabaritsCablage.test.ts`),
   * parce qu'une docstring ne rougit pas.
   */
  const gabarit = useGabarit()
  const enFeuille = gabarit === 'petit' || gabarit === 'moyen'
  // ⚠️ `useMobileInitialCollapse` N'EST PLUS APPELÉ ICI (D12 bis) : sous `petit`/`moyen` la barre
  // n'est plus une carte repliable, `isOpen` n'y gouverne plus rien, et le repli initial n'a plus
  // d'objet. ⛔ Le hook lui-même n'est PAS supprimé : `StatsToggle.tsx:25` en reste consommateur
  // et 28-3.4 le nomme comme le mécanisme du repli initial du chipset. Le retirer ici obligerait
  // 28-3.4 à le réécrire, c'est-à-dire à rejouer la duplication que son extraction avait fermée.
  const [isOpen, setIsOpen] = useState(true)
  const feuilleId = useId()
  const [feuilleOuverte, setFeuilleOuverte] = useState(false)
  // Repli par groupe — calculé À L'OUVERTURE (les filtres ont pu changer depuis le montage),
  // remis à plat à la fermeture. `null` ⇒ pas encore ouvert.
  const [groupesOuverts, setGroupesOuverts] = useState<Record<string, boolean> | null>(null)
  /**
   * ⚠️ La feuille ne survit PAS à la sortie de son gabarit. `useGabarit` est vivant (il écoute
   * `change`), donc `enFeuille` retombe à `false` dès qu'une tablette ouverte en portrait passe
   * en paysage, qu'un écran est branché, ou qu'un clavier logiciel redimensionne le viewport.
   * Sans cette remise à zéro, deux défauts s'enchaînaient : le dialog était retiré en pleine
   * interaction sans que rien ne le ferme (le `returnFocus` de `FocusLock` visant un
   * déclencheur lui aussi démonté, le focus retombait sur `<body>`), et le retour au gabarit
   * étroit ROUVRAIT le panneau spontanément, sans clic, avec un repli de groupes périmé.
   */
  useEffect(() => {
    if (!enFeuille) {
      setFeuilleOuverte(false)
      setGroupesOuverts(null)
    }
  }, [enFeuille])
  const {
    filters,
    setFilter,
    removeFilter,
    clearFilters,
    communeData,
    speciesData,
    adminFiltersConfig,
    // Année de début PAR DÉFAUT posée par l'admin (`features.default_year_start`) — sert
    // à distinguer « le visiteur a filtré » de « la config a pré-rempli », cf.
    // `isFilterKeyActive`. Sans elle, `annees` en section avancée est toujours « actif ».
    adminDefaultAnneeDebut,
    applyFilterEvent,
  } = useAppStore()

  const { defaut: defautKeys, avance: avanceKeys } = useMemo(
    () => resolveTerritoireFilterSections(adminFiltersConfig, FILTER_REGISTRY),
    [adminFiltersConfig]
  )

  // Ouverture de la section avancée : état local 100% dérivé/éphémère (décision 4), jamais
  // une donnée stockée (ni URL, ni localStorage — AC21).
  //
  // ⚠️ **L'ouverture automatique est MONOTONE : elle ouvre, elle ne referme JAMAIS.** Une
  // formule `ouvert = manuel ?? (count > 0)` avait deux modes de panne opposés, tous deux
  // muets. (1) Tant que le visiteur n'avait pas cliqué, effacer la DERNIÈRE valeur avancée
  // depuis le panneau (backspace dans `YearRangeInputs`, désélection du dernier item d'un
  // `CustomSelect`) faisait retomber `count` à 0 et DÉMONTAIT le contrôle en cours d'édition
  // sous le curseur, focus rendu à `<body>`. (2) Après un seul clic, la branche dérivée
  // était morte pour la vie du composant : un filtre avancé activé ensuite par un clic sur
  // graphique (`applyFilterEvent`) filtrait les données et affichait son chip, mais son
  // contrôle restait invisible et rien ne le rouvrait — AC15 cassé sans bruit.
  const avanceActifsCount = avanceKeys.filter(
    k => isFilterKeyActive(k, filters, adminDefaultAnneeDebut)
  ).length
  const [avanceOuvert, setAvanceOuvert] = useState(() => avanceActifsCount > 0)
  useEffect(() => {
    // Ouvre (jamais ne ferme) quand un filtre avancé devient actif — couvre l'atterrissage
    // sur un lien partagé restauré par `applyFiltersFromURL` APRÈS le premier rendu, sans
    // aucun code de détection « vient d'une URL ». Ne déplace pas le focus (AC17).
    if (avanceActifsCount > 0) setAvanceOuvert(true)
  }, [avanceActifsCount])

  /**
   * Story 28-3.3 (AC6) — les groupes du panneau plein écran, construits sur les filtres
   * RÉELLEMENT RENDUS par la barre (donc issus du résolveur admin), jamais sur les onze entrées
   * du registre. Un panneau qui ignorerait cette partition rendrait le réglage de l'admin sans
   * effet sur `petit` et `moyen`, sans qu'aucun test ne rougisse (F12).
   *
   * L'ordre reçu est `defaut` puis `avance` — c'est l'ordre de l'admin, préservé À L'INTÉRIEUR
   * de chaque groupe par `grouperFiltres`.
   */
  const groupes = useMemo(
    () => grouperFiltres([...defautKeys, ...avanceKeys], FILTER_REGISTRY),
    [defautKeys, avanceKeys],
  )

  // --- Options réactives au contexte (exclude-self filtering) ---
  // Chaque dropdown ne montre que les valeurs qui produisent ≥1 résultat
  // en tenant compte de tous les AUTRES filtres actifs.
  const availableOptions = useMemo(() => {
    const empty = {
      regnes: [] as string[], phylums: [] as string[], classes: [] as string[],
      ordres: [] as string[], familles: [] as string[], group2: [] as string[],
      redListCategories: [] as string[], statutsReglementaires: [] as string[],
    }
    if (!speciesData) return empty

    // Filtre speciesData en excluant une clé de filtre (exclude-self)
    const getFilteredSpecies = (excludeKey: string) => {
      const modified = { ...filters, [excludeKey]: null }
      const result: Parameters<typeof matchesSpeciesFilters>[0][] = []
      speciesData.forEach(s => {
        if (matchesSpeciesFilters(s, modified as FilterState)) result.push(s)
      })
      return result
    }

    const regneSpecies = getFilteredSpecies('selectedRegne')
    const phylumSpecies = getFilteredSpecies('selectedPhylum')
    const classeSpecies = getFilteredSpecies('selectedClasse')
    const ordreSpecies = getFilteredSpecies('selectedOrdre')
    const familleSpecies = getFilteredSpecies('selectedFamille')
    const group2Species = getFilteredSpecies('selectedGroup2')
    const redListSpecies = getFilteredSpecies('selectedRedListCategory')
    const statutReglSpecies = getFilteredSpecies('selectedStatutReglementaire')

    // Extraction taxonomique simple
    const unique = <T,>(list: T[], getter: (item: T) => string | undefined, fallback?: string) => {
      const set = new Set<string>()
      list.forEach(item => {
        const v = getter(item)
        if (v) set.add(v)
        else if (fallback) set.add(fallback)
      })
      return Array.from(set).sort()
    }

    // Extraction LR
    const redListCategories = new Set<string>()
    redListSpecies.forEach(s => {
      // Même clé que les graphiques (RedListBar, Waffle) : une catégorie par code, jamais
      // une par variante de genre du libellé brut (« Quasi menacé » / « Quasi menacée »).
      redListCategories.add(categorieListeRouge(s.listeRouge))
    })

    // Extraction statuts réglementaires
    const statutsReglementaires = new Set<string>()
    statutReglSpecies.forEach(s => {
      if (s.statuts && s.statuts.length > 0) {
        s.statuts.forEach(st => {
          const label = st['LABEL STATUT (statuts)']
          if (label) statutsReglementaires.add(label)
        })
      } else {
        statutsReglementaires.add('Non réglementé')
      }
    })

    return {
      // R6/Lot 1 hardening URL : ne pas injecter 'Inconnu' comme option sélectionnable.
      // Un clic produirait un filtre `?selectedRegne=Inconnu` qui ne matche aucune
      // espèce (`row.regne` est null/undefined ou un règne réel — jamais la string
      // 'Inconnu'), donc zéro résultat silencieux. Aligne le règne sur les autres
      // dropdowns taxonomiques (phylum/classe/ordre/famille/group2 — tous sans fallback).
      regnes: unique(regneSpecies, s => s.regne),
      phylums: unique(phylumSpecies, s => s.phylum),
      classes: unique(classeSpecies, s => s.classe),
      ordres: unique(ordreSpecies, s => s.ordre),
      familles: unique(familleSpecies, s => s.famille),
      group2: unique(group2Species, s => s.group2),
      redListCategories: Array.from(redListCategories).sort(),
      statutsReglementaires: Array.from(statutsReglementaires).sort(),
    }
  }, [speciesData, filters])

  const {
    regnes: availableRegnes, phylums: availablePhylums, classes: availableClasses,
    ordres: availableOrdres, familles: availableFamilles, group2: availableGroup2,
    redListCategories: availableRedListCategories, statutsReglementaires: availableStatutsReglementaires,
  } = availableOptions

  // --- Champ « Groupe taxonomique » (backlog-filtre-taxo-unifie-territoire) ---
  // Ses suggestions sont les MÊMES listes que les six menus : bornées au territoire et aux
  // autres filtres, calculées ci-dessus. Aucune requête ajoutée.
  const disponiblesTaxoUnifie = useMemo(() => ({
    group2_inpn: availableGroup2, regne: availableRegnes, phylum: availablePhylums,
    classe: availableClasses, ordre: availableOrdres, famille: availableFamilles,
  }), [availableGroup2, availableRegnes, availablePhylums, availableClasses, availableOrdres, availableFamilles])
  const especesTaxoUnifie = useMemo(() => (speciesData ? Array.from(speciesData.values()) : null), [speciesData])
  const selectionTaxoUnifie = useMemo(
    () => Object.fromEntries(CLES_TAXO_UNIFIE.map((cle) => [
      cle, toSelectedArray(filters[stateKeyTaxoUnifie(cle)]).map(String),
    ])) as Record<CleTaxoUnifiee, string[]>,
    [filters],
  )

  // --- Auto-nettoyage des sélections orphelines ---
  // Si un filtre contient des valeurs qui ne sont plus dans les options disponibles,
  // on les retire silencieusement.
  const prevOptionsRef = useRef(availableOptions)
  useEffect(() => {
    if (prevOptionsRef.current === availableOptions) return
    prevOptionsRef.current = availableOptions

    const cleanups: Array<{ key: keyof FilterState; available: string[]; isValid?: (v: string, available: string[]) => boolean }> = [
      { key: 'selectedRegne', available: availableRegnes },
      { key: 'selectedPhylum', available: availablePhylums },
      { key: 'selectedClasse', available: availableClasses },
      { key: 'selectedOrdre', available: availableOrdres },
      { key: 'selectedFamille', available: availableFamilles },
      { key: 'selectedGroup2', available: availableGroup2 },
      // selectedRedListCategory : les charts (ChordGroupesStatuts, BumpStatutsLR…) envoient
      // un Code Statut court ('LC', 'VU'…) tandis que `availableRedListCategories` ne contient
      // que des Label Statut. Sans ce validator personnalisé, le cleanup supprimerait
      // immédiatement tout filtre code court — d'où le bug "seul Non évalué fonctionne".
      { key: 'selectedRedListCategory', available: availableRedListCategories, isValid: isValidLRFilterValue },
      { key: 'selectedStatutReglementaire', available: availableStatutsReglementaires },
    ]

    cleanups.forEach(({ key, available, isValid }) => {
      const current = filters[key]
      if (current === null || current === undefined) return
      const selected = Array.isArray(current) ? current : [current]
      const validator = isValid ?? ((v, list) => list.includes(v))
      const valid = selected.filter(v => validator(String(v), available))
      if (valid.length === selected.length) return // rien à nettoyer
      if (valid.length === 0) {
        // Cleanup déclenché par changement de `availableOptions` (premier render
        // post-applyFiltersFromURL) : bypass de la garde `?lock=1` pour désinfecter
        // les valeurs invalides venues de l'URL. Cohérent avec `bootstrap` urlUtils.ts.
        removeFilter(key, { force: true })
      } else {
        // Sibling-call-site du cleanup auto : URL avec mix valide/invalide
        // (ex. `?selectedMois=1,99`) → on garde le sous-ensemble valide. Bootstrap
        // identique à la branche full-invalid ci-dessus → même bypass `force: true`
        // pour rester cohérent sous `?lock=1` (sinon partial-invalid resterait
        // silencieusement dans le store, asymétrique à full-invalid).
        setFilter(
          key,
          (valid.length === 1 ? valid[0] : valid) as FilterState[typeof key],
          { force: true }
        )
      }
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableOptions, removeFilter, setFilter])

  // --- Filtres actifs (nécessaire aussi pour la vue figée) ---
  const activeFilterEntries = Object.entries(filters).filter(
    ([key, value]) => value !== null && !isExcludableFilterKey(key)
  )

  // Story backlog-bandeau-3 (AC3, AC5) : le menu de la page lit CE nombre, celui du bouton
  // « Filtres ». ⚠️ AVANT tout retour anticipé (règle des hooks).
  const nbFiltresActifs = activeFilterEntries.length
  const filtresEffacables = activeFilterEntries.some(
    ([key, value]) => !(key === 'anneeDebut' && value === adminDefaultAnneeDebut),
  )
  useEffect(() => {
    onEtatFiltres?.({ nb: nbFiltresActifs, effacable: filtresEffacables })
  }, [onEtatFiltres, nbFiltresActifs, filtresEffacables])
  // L'écran « Filtres » du menu (rendu `menu`) : ouvert ou non.
  const [ecranFiltres, setEcranFiltres] = useState(false)
  const idResume = useId()

  const formatFilterValue = (key: string, value: any) => {
    if (key === 'selectedDate') {
      if (Array.isArray(value)) {
        const formatted = (value as string[]).map(formatDateForBadge)
        if (formatted.length <= 2) return formatted.join(', ')
        return `${formatted.slice(0, 2).join(', ')} et ${formatted.length - 2} autres`
      }
      return formatDateForBadge(value as string)
    }
    if (key === 'selectedMois') return getFilterDisplayValue(value, MONTH_NAMES)
    if (key === 'selectedAnnee' || key === 'selectedRedListCategory' || key === 'selectedStatutReglementaire') {
      return getFilterDisplayValue(value)
    }
    if (key === 'selectedEspece' && speciesData) {
      const values = Array.isArray(value) ? value : [value]
      // Série `backlog-noms-fr` (D-N4) : le nom français de l'espèce, jamais la liste `nom_vern`
      // brute ; la pastille garde le `cd_ref` pour valeur (D-N2).
      const names = values.map((cdRef: string) => {
        const sp = speciesData.get(String(cdRef))
        return nomFrancaisEspece(Number(cdRef), sp?.nomVern) || sp?.nomValide || String(cdRef)
      })
      if (names.length <= 2) return names.join(', ')
      return `${names.slice(0, 2).join(', ')} et ${names.length - 2} autres`
    }
    if (value === null || value === undefined || value === '') return 'Valeur vide'
    // La clé passée au foyer de rendu y applique les libellés français des rangs (registre,
    // `valeursLatines`) : aucune clé taxonomique n'est testée ici, `group2_inpn` reste tel quel.
    if (Array.isArray(value)) return getFilterDisplayValue(value, undefined, key)
    return libelleValeurFiltre(key, String(value))
  }

  // Vue figée : pastilles read-only uniquement (sans dropdowns ni bouton effacer)
  if (isLocked) {
    if (activeFilterEntries.length === 0) return null
    const pastillesFigees = (
          <div className="flex flex-wrap gap-2 flex-1">
            {activeFilterEntries.map(([key, value], index) => {
              // Rampe positionnelle vert→or partagée fiche↔territoire (prep-postepic16-7).
              const background = chipColorAt(index, activeFilterEntries.length)
              const displayValue = formatFilterValue(key, value)
              return (
                <div
                  key={key}
                  className="inline-flex items-center gap-1 backdrop-blur-sm border border-white/30 rounded-lg px-2 py-1 text-xs text-white max-w-[280px] overflow-hidden"
                  style={{ background, opacity: 0.9 }}
                >
                  <span className="font-medium shrink-0">{filterLabel(key)}&nbsp;:</span>
                  <span className="opacity-90 truncate min-w-0 flex-1" title={displayValue}>{displayValue}</span>
                </div>
              )
            })}
          </div>
    )
    // Dans le menu de la page (backlog-bandeau-3, AC10) : les mêmes pastilles en lecture seule,
    // ni ×, ni « Tout effacer », ni « Modifier ».
    if (rendu === 'menu') {
      return (
        <div data-testid="menu-filtres-resume" className="flex flex-col gap-3">
          <TitreResumeFiltres id={idResume} titre="Filtres actifs" nb={0} />
          {pastillesFigees}
        </div>
      )
    }
    return (
      <div className={`modern-card z-filters shadow-xl fade-in-up ${noBottomMargin ? '' : 'mb-8'} ${compactPadding ? 'p-3' : ''} ${className}`}>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <Search size={18} color="var(--color-accent-ink-site)" />
            <span className="text-base font-bold text-gradient">Filtres actifs</span>
          </div>
          {pastillesFigees}
        </div>
      </div>
    )
  }

  if (defautKeys.length === 0 && avanceKeys.length === 0) return null

  // --- Handlers multi-sélection (toggle via applyFilterEvent) ---
  const handleRegneToggle = (value: string) => {
    applyFilterEvent({ filterKey: 'selectedRegne', value, source: 'FilterBar' })
  }
  const handlePhylumToggle = (value: string) => {
    applyFilterEvent({ filterKey: 'selectedPhylum', value, source: 'FilterBar' })
  }
  const handleClasseToggle = (value: string) => {
    applyFilterEvent({ filterKey: 'selectedClasse', value, source: 'FilterBar' })
  }
  const handleOrdreToggle = (value: string) => {
    applyFilterEvent({ filterKey: 'selectedOrdre', value, source: 'FilterBar' })
  }
  const handleFamilleToggle = (value: string) => {
    applyFilterEvent({ filterKey: 'selectedFamille', value, source: 'FilterBar' })
  }
  const handleGroup2Toggle = (value: string) => {
    applyFilterEvent({ filterKey: 'selectedGroup2', value, source: 'FilterBar' })
  }

  const handleMoisClear = () => removeFilter('selectedMois')

  const handleRedListToggle = (value: string) => {
    applyFilterEvent({ filterKey: 'selectedRedListCategory', value, source: 'FilterBar' })
  }
  const handleRedListClear = () => removeFilter('selectedRedListCategory')

  const handleStatutReglToggle = (value: string) => {
    applyFilterEvent({ filterKey: 'selectedStatutReglementaire', value, source: 'FilterBar' })
  }
  const handleStatutReglClear = () => removeFilter('selectedStatutReglementaire')

  // --- Handlers année début/fin (inchangés) ---
  const handleAnneeDebutChange = (value: string) => {
    const year = value ? parseInt(value, 10) : null
    if (year && !isNaN(year)) {
      setFilter('anneeDebut', year)
    } else if (!value) {
      setFilter('anneeDebut', null)
    }
  }
  const handleAnneeFinChange = (value: string) => {
    const year = value ? parseInt(value, 10) : null
    if (year && !isNaN(year)) {
      setFilter('anneeFin', year)
    } else if (!value) {
      setFilter('anneeFin', null)
    }
  }
  // Adaptateur borne→handler existant (story 18-20) : le parse/store reste inchangé,
  // `YearRangeInputs` ne fait que remonter la saisie brute (byte-identique au markup précédent).
  const handleAnneeRangeChange = (borne: 'depuis' | 'jusque', raw: string) => {
    if (borne === 'depuis') handleAnneeDebutChange(raw)
    else handleAnneeFinChange(raw)
  }

  // Rendu par clé, extrait du JSX pour être appelé une fois par section (défaut ET
  // avancée) sans dupliquer les 11 `case` — cf. Dev Notes de la story
  // backlog-filtres-territoire-sections-avancees.
  const renderFilterControl = (key: string) => {
    switch (key) {
      case 'regne':
        return (
          <CustomSelect
            key={key}
            multi
            placeholder="Tous les règnes"
            titreLigne="Règnes"
            videLigne="Tous"
            options={optionsValeursFiltre('regne', availableRegnes)}
            libelleHorsOptions={(v) => libelleValeurFiltre('regne', v)}
            onChange={() => {}}
            selected={toSelectedArray(filters.selectedRegne)}
            onToggle={handleRegneToggle}
            onClear={() => removeFilter('selectedRegne')}
            countLabel="règnes"
            className="shrink-0 min-w-max"
          />
        )
      case 'phylum':
        return (
          <CustomSelect
            key={key}
            multi
            placeholder="Tous les phylums"
            titreLigne="Phylums"
            videLigne="Tous"
            options={optionsValeursFiltre('phylum', availablePhylums)}
            libelleHorsOptions={(v) => libelleValeurFiltre('phylum', v)}
            onChange={() => {}}
            selected={toSelectedArray(filters.selectedPhylum)}
            onToggle={handlePhylumToggle}
            onClear={() => removeFilter('selectedPhylum')}
            countLabel="phylums"
            className="shrink-0 min-w-max"
          />
        )
      case 'classe':
        return (
          <CustomSelect
            key={key}
            multi
            placeholder="Toutes les classes"
            titreLigne="Classes"
            videLigne="Toutes"
            options={optionsValeursFiltre('classe', availableClasses)}
            libelleHorsOptions={(v) => libelleValeurFiltre('classe', v)}
            onChange={() => {}}
            selected={toSelectedArray(filters.selectedClasse)}
            onToggle={handleClasseToggle}
            onClear={() => removeFilter('selectedClasse')}
            countLabel="classes"
            className="shrink-0 min-w-max"
          />
        )
      case 'ordre':
        return (
          <CustomSelect
            key={key}
            multi
            placeholder="Tous les ordres"
            titreLigne="Ordres"
            videLigne="Tous"
            options={optionsValeursFiltre('ordre', availableOrdres)}
            libelleHorsOptions={(v) => libelleValeurFiltre('ordre', v)}
            onChange={() => {}}
            selected={toSelectedArray(filters.selectedOrdre)}
            onToggle={handleOrdreToggle}
            onClear={() => removeFilter('selectedOrdre')}
            countLabel="ordres"
            className="shrink-0 min-w-max"
          />
        )
      case 'famille':
        return (
          <CustomSelect
            key={key}
            multi
            placeholder="Toutes les familles"
            titreLigne="Familles"
            videLigne="Toutes"
            options={optionsValeursFiltre('famille', availableFamilles)}
            libelleHorsOptions={(v) => libelleValeurFiltre('famille', v)}
            onChange={() => {}}
            selected={toSelectedArray(filters.selectedFamille)}
            onToggle={handleFamilleToggle}
            onClear={() => removeFilter('selectedFamille')}
            countLabel="familles"
            className="shrink-0 min-w-max"
          />
        )
      case 'group2_inpn':
        return (
          <CustomSelect
            key={key}
            multi
            placeholder="Tous les groupes d'espèces"
            titreLigne="Groupes d'espèces"
            videLigne="Tous"
            options={availableGroup2.map(g => ({ value: g, label: g }))}
            onChange={() => {}}
            selected={toSelectedArray(filters.selectedGroup2)}
            onToggle={handleGroup2Toggle}
            onClear={() => removeFilter('selectedGroup2')}
            countLabel="groupes"
            className="shrink-0 min-w-max"
            dataTour="territoire.filtre-groupes"
          />
        )
      case 'liste_rouge':
        return (
          <CustomSelect
            key={key}
            multi
            placeholder="Statuts de listes rouges"
            titreLigne="Listes rouges"
            videLigne="Toutes"
            options={availableRedListCategories.map(c => ({ value: c, label: c }))}
            onChange={() => {}}
            selected={toSelectedArray(filters.selectedRedListCategory)}
            onToggle={handleRedListToggle}
            onClear={handleRedListClear}
            countLabel="statuts LR"
            className="shrink-0 min-w-max"
          />
        )
      case 'statuts_regl':
        return (
          <CustomSelect
            key={key}
            multi
            placeholder="Statuts réglementaires"
            titreLigne="Statuts réglementaires"
            videLigne="Tous"
            options={availableStatutsReglementaires.map(s => ({ value: s, label: s }))}
            onChange={() => {}}
            selected={toSelectedArray(filters.selectedStatutReglementaire)}
            onToggle={handleStatutReglToggle}
            onClear={handleStatutReglClear}
            countLabel="statuts régl."
            className="shrink-0 min-w-max"
            maxDropdownHeight={512}
            dropdownMinWidth={420}
          />
        )
      case 'mois':
        // story 18-21 — dropdown MOIS partagé (`MonthSelect`). Bascule PURE de composant :
        // mêmes options (`formatMonthLong` = ex-`MONTH_NAMES`), même placeholder, même `onClear`.
        return (
          <MonthSelect
            key={key}
            value={toSelectedArray(filters.selectedMois).map(Number)}
            onToggle={(mois) => applyFilterEvent({ filterKey: 'selectedMois', value: mois, source: 'FilterBar' })}
            onClear={handleMoisClear}
          />
        )
      case 'espece':
        return (
          <SpeciesAutocomplete
            key={key}
            speciesData={speciesData}
            selected={toSelectedArray(filters.selectedEspece) as string[]}
            onToggle={(cdRef) => applyFilterEvent({ filterKey: 'selectedEspece', value: cdRef, source: 'FilterBar' })}
            onClear={() => removeFilter('selectedEspece')}
            className="shrink-0 min-w-max"
          />
        )
      case 'taxon_unifie':
        // ⛔ Une SAISIE, jamais un état : la suggestion choisie est écrite dans le `stateKey`
        // EXISTANT de son rang, par `applyFilterEvent` (règle 9). Lien partagé, chips, « Tout
        // effacer », exports et menu du rang la voient donc exactement comme si elle venait du
        // menu déroulant (AC8, parité d'URL). Garde G6 : `taxoUnifieCablage.test.ts`.
        return (
          <RechercheTaxonUnifiee
            key={key}
            especes={especesTaxoUnifie}
            disponibles={disponiblesTaxoUnifie}
            selection={selectionTaxoUnifie}
            onToggle={(cle, valeur) => applyFilterEvent({ filterKey: stateKeyTaxoUnifie(cle), value: valeur, source: 'TaxonUnifie' })}
            nomTerritoire={nomTerritoire}
            autresFiltresActifs={activeFilterEntries.length > 0}
            className="shrink-0"
          />
        )
      case 'annees':
        return (
          <YearRangeInputs
            key={key}
            depuis={filters.anneeDebut ?? null}
            jusque={filters.anneeFin ?? null}
            onChange={handleAnneeRangeChange}
            placeholders={{ depuis: "Depuis l'année", jusque: "Jusque l'année" }}
            min="1900"
            max="2030"
            widthClass="w-40"
          />
        )
      default:
        return null
    }
  }

  /**
   * Story 28-3.3 (AC7) — VM des pastilles actives, construite UNE FOIS et lue par les DEUX
   * rendus (barre large, panneau plein écran). ⛔ Aucun second mapping : deux tableaux de chips
   * recopiés ne donnent pas « presque les mêmes pastilles », ils donnent deux contrats de
   * retrait qui divergent au premier axe ajouté.
   *
   * Extrait à l'identique du JSX de la barre large (`aria-label`, couleur positionnelle,
   * `onRemove`) — zéro changement de comportement.
   */
  const chipsActifs: FilterChip[] = activeFilterEntries.map(([key, value], index): FilterChip => ({
    key,
    label: filterLabel(key),
    value: formatFilterValue(key, value),
    // Rampe positionnelle vert→or partagée fiche↔territoire (prep-postepic16-7).
    color: chipColorAt(index, activeFilterEntries.length),
    onRemove: () => removeFilter(key as keyof typeof filters),
    ariaLabel: `Retirer le filtre ${filterLabel(key)}`,
  }))

  /* ─────────────── Story 28-3.3 — PANNEAU PLEIN ÉCRAN (`petit` / `moyen`) ───────────────
   *
   * ⚠️ Cette branche est APRÈS `if (isLocked)` (D12 : sous `?lock=1`, la story n'existe pas —
   * `clearFilters` n'a AUCUNE garde `isViewLocked`, contrairement à `setFilter`/`removeFilter`/
   * `applyFilterEvent`, et un pied portant « Tout effacer » offrirait en un clic ce que la garde
   * interdit ailleurs) ET après `if (defautKeys.length === 0 && avanceKeys.length === 0)`
   * (AC6b : aucun groupe rendable ⇒ ni panneau, ni déclencheur).
   */
  // Repli initial (D4) : ouvert ssi le groupe porte une valeur OU contient un filtre que
  // l'admin a rangé en section « défaut ». La seconde condition évite qu'un visiteur sans
  // filtre ouvre un panneau ENTIÈREMENT REPLIÉ — une table des matières là où il attendait
  // des contrôles.
  // ⚠️ Nommé une fois et lu par DEUX sites : l'instantané pris à l'ouverture, et le repli des
  // groupes qui APPARAISSENT pendant que le panneau est ouvert (un axe dont le domaine arrive
  // en différé). Sans le second, un tel groupe naissait replié même porteur d'une valeur,
  // c'est-à-dire hors de la règle D4 que ce module existe pour appliquer.
  const ouvertureParDefaut = (g: (typeof groupes)[number]) =>
    groupeOuvertParDefaut(g, {
      porteUneValeur: g.keys.some((k) => isFilterKeyActive(k, filters, adminDefaultAnneeDebut)),
      contientUnDefaut: g.keys.some((k) => defautKeys.includes(k)),
    })

  function ouvrirFeuille() {
    setGroupesOuverts(Object.fromEntries(groupes.map((g) => [g.id, ouvertureParDefaut(g)])))
    setFeuilleOuverte(true)
  }
  // ⚠️ `groupesOuverts` REDEVIENT `null` : c'est ce que « remis à plat à la fermeture » veut
  // dire, et le commentaire le promettait avant que le code ne le fasse. Sans ce retour à
  // `null`, l'état documenté « pas encore ouvert » devenait inatteignable dès la première
  // ouverture, et la réouverture suivante repartait d'un instantané périmé.
  const fermerFeuille = () => {
    setFeuilleOuverte(false)
    setGroupesOuverts(null)
  }

  /* Les groupes du corps de la feuille : UNE construction, deux contenants (la feuille de la page et
     de la comparaison, l'écran « Filtres » du menu de la page, backlog-bandeau-3 D3-10). */
  const corpsGroupes = () => groupes.map((g) => (
    <FilterGroupCollapsible
      key={g.id}
      label={g.label}
      regionId={`${feuilleId}-${g.id}`}
      open={groupesOuverts?.[g.id] ?? ouvertureParDefaut(g)}
      onToggle={() =>
        setGroupesOuverts((etat) => ({
          ...etat,
          // Même défaut qu'au rendu : sans lui, le PREMIER clic sur un groupe apparu
          // ouvert après l'ouverture du panneau le remettait à `true`, donc ne
          // faisait rien de visible.
          [g.id]: !(etat?.[g.id] ?? ouvertureParDefaut(g)),
        }))
      }
      activeCount={
        g.keys.filter((k) => isFilterKeyActive(k, filters, adminDefaultAnneeDebut)).length
      }
    >
      {g.keys.map(renderFilterControl)}
    </FilterGroupCollapsible>
  ))

  if (rendu === 'menu') {
    const fermerEcran = () => {
      setEcranFiltres(false)
      setGroupesOuverts(null)
    }
    return (
      <div data-testid="menu-filtres-resume" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <TitreResumeFiltres id={idResume} titre="Filtres" nb={activeFilterEntries.length} />
          {activeFilterEntries.length > 0 && (
            /* Enveloppe rétrécissable : `ClearAllButton` porte `w-full sm:w-auto` et `shrink-0`, il
               débordait de 75 px à 390 px à côté du titre (même remède que `FilterSheetFooter`). */
            <div className="min-w-0 shrink">
              <ClearAllButton onClick={clearFilters} type="button" aria-label="Tout effacer les filtres" />
            </div>
          )}
        </div>
        <ActiveFilterChips chips={chipsActifs} />
        <BoutonModifierFiltres
          onClick={() => {
            setGroupesOuverts(Object.fromEntries(groupes.map((g) => [g.id, ouvertureParDefaut(g)])))
            setEcranFiltres(true)
          }}
        />
        {ecranFiltres && (
          <EcranSuivant
            titre="Filtres"
            onRetour={fermerEcran}
            testId="menu-filtres-ecran"
            imbrique
            pied={<PiedRetourFiltres onRetour={fermerEcran} />}
          >
            {corpsGroupes()}
          </EcranSuivant>
        )}
      </div>
    )
  }

  if (enFeuille) {
    return (
      <div className={`${noBottomMargin ? '' : 'mb-8'} ${className}`.trim()}>
        <FilterSheetTrigger
          count={activeFilterEntries.length}
          open={feuilleOuverte}
          onOpen={ouvrirFeuille}
          controlsId={feuilleId}
        />

        {feuilleOuverte && (
          <FilterSheet
            id={feuilleId}
            onClose={fermerFeuille}
            ariaLabel="Filtres"
            footer={
              /* ⛔ `nbObs={nbObsFiltrees}` SANS `?? 0` : la prop est optionnelle jusqu'au
                 bout, et son absence rend « Fermer » nu. Un `?? 0` affichait
                 « Fermer · 0 observation » sur la grille de comparaison — le seul call-site
                 qui ne passe pas la valeur — c'est-à-dire un chiffre faux là où la docstring
                 de la prop promettait justement « pas de nombre ».
                 ⚠️ « Tout effacer » est gaté sur la présence d'un filtre actif, comme la
                 barre large juste en dessous : le panneau n'offre pas d'effacer le vide. */
              <FilterSheetFooter
                nbObs={nbObsFiltrees}
                onClose={fermerFeuille}
                onClearAll={activeFilterEntries.length > 0 ? clearFilters : undefined}
              />
            }
          >
            {/* AC7 — les pastilles actives EN TÊTE du corps, hors des groupes. C'est la
                fermeture du défaut central de la story : elles partageaient la garde `isOpen`
                de la barre repliée (`:617` avant 28-3.3), donc un lien partagé portant des
                filtres arrivait sur un téléphone où rien ne disait qu'il y en avait. */}
            {chipsActifs.length > 0 && (
              <div className="mb-2 border-b border-black/5 pb-3">
                <ActiveFilterChips chips={chipsActifs} />
              </div>
            )}

            {corpsGroupes()}
          </FilterSheet>
        )}
      </div>
    )
  }

  const avanceLabel = avanceActifsCount > 0
    ? `Filtres avancés (${avanceActifsCount} actif${avanceActifsCount > 1 ? 's' : ''})`
    : 'Filtres avancés'

  return (
    <div className={`modern-card z-filters shadow-xl fade-in-up ${noBottomMargin ? '' : 'mb-8'} ${compactPadding ? 'p-3' : ''} ${className}`}>
      <div className={`flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${isOpen ? 'min-h-[72px]' : ''}`}>
        <FilterBarHeaderCluster
          title="Filtres"
          icon={<Search size={20} color="var(--color-accent-ink-site)" />}
          collapsed={!isOpen}
          onToggleCollapse={() => setIsOpen(v => !v)}
          collapsibleId="filterbar-collapsible"
          collapseLabels={{ collapse: 'Replier les filtres', expand: 'Déplier les filtres' }}
          className="flex items-center gap-2 shrink-0"
        />

        <FilterControlsRow id="filterbar-collapsible" hidden={!isOpen} className="flex-1">
        {isOpen && <>
          {defautKeys.map(renderFilterControl)}
          {avanceKeys.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-sm font-bold text-gradient whitespace-nowrap">{avanceLabel}</span>
              <button
                type="button"
                onClick={() => setAvanceOuvert(o => !o)}
                aria-expanded={avanceOuvert}
                aria-controls="filterbar-avance-panel"
                aria-label={`${avanceOuvert ? 'Replier' : 'Déplier'} les filtres avancés${avanceActifsCount > 0 ? ` (${avanceActifsCount} actif${avanceActifsCount > 1 ? 's' : ''})` : ''}`}
                className="shrink-0 flex items-center justify-center w-6 h-6 rounded-md border border-field-border/50 input-search-bg"
              >
                <ChevronDown
                  size={14}
                  color="var(--color-accent-ink-site)"
                  strokeWidth={2.5}
                  className={`transition-transform duration-200 ${avanceOuvert ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          )}
        </>}
        </FilterControlsRow>
      </div>

      {isOpen && avanceKeys.length > 0 && (
        <div
          id="filterbar-avance-panel"
          hidden={!avanceOuvert}
          className="mt-3 flex flex-wrap items-center gap-3"
        >
          {avanceOuvert && avanceKeys.map(renderFilterControl)}
        </div>
      )}

      {isOpen && activeFilterEntries.length > 0 && (
        <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          {/* story 18-21 — rangée de chips actifs rendue par la primitive partagée
              `ActiveFilterChips`. Le mapping store→VM reste ICI (territoire connaît ses axes) ;
              le composant unifie forme + ponctuation `&nbsp;:` (le territoire converge vers la
              fiche, AC2/AC3). a11y : la croix gagne un `aria-label` (auparavant absent côté barre). */}
          <ActiveFilterChips chips={chipsActifs} />

          <ClearAllButton onClick={clearFilters} />
        </div>
      )}
    </div>
  )
}
