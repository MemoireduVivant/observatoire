// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Zone filtres de la fiche explorable (Epic 15, story 15-10a — AC2 / AC3 / D5 / D6).
 *
 * Remplit l'emplacement réservé `FicheZoneFiltres` (15-2). Modèle de filtre INVERSÉ
 * (A.3) : la taxonomie est ANCRÉE (fiche = un taxon) donc PAS de filtre taxo (AC5) ;
 * les axes libres sont le LIEU (typeahead territoire, mono-sélection) et le TEMPS
 * (mois cliquables). Filtre additif, jamais bloquant, sans présélection.
 *
 * Provider-scoped : lit/écrit le store fiche factory (15-8) via `useFicheFilters`
 * (`applyFilterEvent`/`setAnnee` — JAMAIS `setFilter`, règle dure de `docs/store-reference.md`).
 *
 * AXE ANNÉE (prep-postEpic15-6, DR6) : levée du report V1. Deux inputs « Depuis l'année »
 * / « Jusque l'année » (plage continue `an_obs`, bornes ouvertes par null). Le filtre est
 * 100 % client-side : le grain `an_obs` est déjà dans la matière UNION `/territoires` (zéro
 * changement API). Clamp `min ≤ max` et « Tout effacer » → année à null vivent dans le
 * réducteur pur 15-6 (DR8/DR9).
 *
 * FRONTIÈRE STORE vs PRÉSENTATION (story 18-20) — la règle Epic 15 AD1/CS4 protège le STORE,
 * pas la présentation : jamais d'import de store/action (le store factory fiche ne doit pas
 * retomber sur le singleton territoire). Les primitives store-agnostiques de
 * `src/components/filters/` (`YearRangeInputs`, `ClearAllButton`, le chrome `FilterBarShell`)
 * sont au contraire la SOURCE UNIQUE de présentation : on les importe et on leur câble le
 * store fiche via `useFicheFilters` (`applyFilterEvent`/`setAnnee` — JAMAIS `setFilter`).
 */

import React, { useEffect, useId, useMemo, useState } from 'react'
import { MapPin } from 'lucide-react'
import TerritoireTypeahead from './TerritoireTypeahead'
import YearRangeInputs from '@/components/filters/YearRangeInputs'
import ClearAllButton from '@/components/filters/ClearAllButton'
import MonthSelect from '@/components/filters/MonthSelect'
import FilterControlsRow from '@/components/filters/FilterControlsRow'
import ActiveFilterChips, { type FilterChip } from '@/components/filters/ActiveFilterChips'
import FilterSheet from '@/components/filters/FilterSheet'
import FilterSheetTrigger from '@/components/filters/FilterSheetTrigger'
import FilterSheetFooter from '@/components/filters/FilterSheetFooter'
import FilterGroupCollapsible from '@/components/filters/FilterGroupCollapsible'
import { EcranSuivant } from '@/components/filters/FeuilleEcranSuivant'
import {
  BoutonModifierFiltres,
  PiedRetourFiltres,
  TitreResumeFiltres,
  type EtatFiltresActifs,
} from '@/components/filters/ResumeFiltresMenu'
import CustomSelect from '@/components/CustomSelect'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { FICHE_FILTER_KEYS, FICHE_FILTER_REGISTRY, ficheFilterAxesInContext, type FicheFilterKey } from '@/lib/filterConfig'
import { grouperFiltres, groupeOuvertParDefaut } from '@/lib/filters/filterGroups'
import { useGabarit } from '@/hooks/useGabarit'
import { chipColorAt } from '@/lib/filterChipColor'
import { REGL_TAG_LABEL, getIucnCategoryLabel } from '@/lib/especeStatuts'
import { pastillesFiltresFiche, type PastilleFiltreFiche } from '@/lib/fiches/pastillesFiltresFiche'
import type { AvailableTerritoire } from '@/lib/fiches/selectors'
import type { FicheContext } from '@/lib/fiches/types'
import { groupeSousEspecesActif } from '@/lib/fiches/perimetreEspece'
import { MENTION_SOMME_LIEUX } from '@/lib/especes/surcoucheObservations'
import { heritageRecu } from '@/lib/especes/accueilVersFiche'

export interface FicheFiltresProps {
  /** Territoires présents dans la matière (15-9). */
  availableTerritoires: AvailableTerritoire[]
  /** Mois (1-12) présents — axe temporel filtrable. */
  availableMonths: number[]
  /** Années présentes — bornent les inputs « Depuis/Jusque l'année » (placeholders réels). */
  availableYears: number[]
  /** Story 12-2b — axes activés/ordonnés par l'admin (SSR-hint `filters_config_fiche`).
   *  `undefined` ⇒ les 3 axes lieu/mois/année, ordre du registre (INV-E, comportement actuel).
   *  Masquer un axe = retirer son CONTRÔLE de la barre — JAMAIS purger un filtre déjà appliqué
   *  (deep-link préservé) ; le cross-filter au clic sur graphique reste actif (D-PO1). */
  axes?: FicheFilterKey[]
  /**
   * Codes Liste Rouge DISPONIBLES (story 17-5) — DÉJÀ gatés par l'appelant (`availableAxes`
   * ≥2 valeurs + garde-fou « visu statut visible »). Vide/absent ⇒ axe LR non rendu
   * (pas de contrôle orphelin). Les chips sont multi (toggle cumulatif, parité mois).
   */
  availableListeRouge?: string[]
  /**
   * Tags réglementaires DISPONIBLES (`'protege'`/`'znieff'`, story 17-5) — DÉJÀ gatés par
   * l'appelant. Vide/absent ⇒ axe réglementaire non rendu. Chips multi (toggle cumulatif).
   */
  availableStatutsRegl?: string[]
  /**
   * Contexte fiche (`'espece'`/`'taxon'`, story 18-2, AC2/AC3) — DURCIT la séparation :
   * les axes activés-admin sont intersectés avec la capability contextuelle
   * (`ficheFilterAxesInContext`) AVANT rendu, de sorte que `taxo`/`liste_rouge`/
   * `statuts_regl` ne soient JAMAIS proposés hors-contexte (espèce). L'inertie n'est plus
   * une omission de câblage mais une donnée déclarative. Absent (tests / échappatoire) ⇒
   * aucune contrainte de contexte (rétrocompat dure).
   */
  context?: FicheContext
  /**
   * Story 18-18 — `true` ssi le contrôle FRÈRE de sélection taxo (`FicheAffinerSousTaxon`,
   * ancré sous le fil d'Ariane par l'Explorable) est MONTÉ. Sa seule raison d'être : éviter
   * DEUX surfaces de retrait pour l'axe `taxo` (le chip taxo de cette barre n'apparaît QUE
   * lorsque le contrôle frère est absent — anti-double, AC4). Absent/`false` (espèce, tests)
   * ⇒ le chip taxo de la barre porte le retrait si `filters.taxo` est posé. À NE PAS confondre
   * avec le découplage LR/réglo (chip ET contrôle dans CE composant : pas de prop nécessaire).
   */
  taxoControlMounted?: boolean
  /**
   * Story opt-in #5 (AC4) — `true` ssi le taxon est `tooLarge` (matière `/territoires` absente
   * par construction) ET l'opt-in est armé. Le filtrage PAR LIEU est alors réellement
   * indisponible (le lieu EST le découpage territoires, seule exception non sourçable sans lui).
   * On rend un contrôle lieu DÉSACTIVÉ + libellé honnête (jamais un domaine vide muet, ni un
   * contrôle actif-mais-inerte). Absent/`false` ⇒ comportement normal (lieu sourcé de la matière).
   */
  lieuIndisponible?: boolean
  /**
   * Story 28-3.3 (AC11 / D12) — la fiche est-elle réellement filtrable ? `false` ⇒ AUCUNE feuille
   * plein écran, aucun déclencheur : c'est la barre historique qui est rendue sur les trois
   * gabarits. Les CONTRÔLES restent donc accessibles au visiteur mobile (D6 de l'Epic : les mêmes
   * filtres partout, seule la PRÉSENTATION change) — ce qui disparaît est le panneau, dont le pied
   * annoncerait un nombre que la fiche ne sait pas re-dériver.
   *
   * Absent ⇒ `true` (rétrocompat dure : 13+ écrans de test montent ce composant sans la prop).
   */
  filterable?: boolean
  /**
   * Story 28-3.3 (D8, corrigé par F19) — le PIED de la feuille, fourni par l'explorable.
   *
   * ⛔ **C'est une RENDER PROP, et c'est structurel** : elle n'est appelée QUE dans la branche du
   * panneau ouvert. Le pied porte le hook du bandeau (`useEspeceKpiValues` /
   * `useTaxonKpiValues`), qui s'abonne aux slices `rows`/`obsFiltrables` et paie un scan `O(n)` ;
   * l'évaluer au rendu de cette barre — montée en permanence — le ferait payer à tout le parc,
   * y compris sur les postes de bureau qui ne verront jamais la feuille. Cf. le ⛔ de
   * `FicheFeuillePied.tsx`.
   *
   * Absente ⇒ la feuille rend un pied minimal (fermeture + « Tout effacer »), **sans compte** —
   * un pied nu, jamais `undefined` : sans pied, la seule sortie du panneau serait la croix en
   * haut à droite, hors de portée du pouce sur 844 px de haut, et « Tout effacer » disparaîtrait.
   */
  piedFeuille?: (callbacks: { onClose: () => void; onClearAll?: () => void }) => React.ReactNode
  /**
   * Nombre de sous-espèces observées de l'espèce (story `backlog-fiche-espece-perimetre-sous-especes`).
   * Sert au SEUL libellé de la pastille du périmètre (« Avec sa sous-espèce » / « Avec ses
   * sous-espèces »). Le contrôle du choix vit HORS de cette barre (bloc « Observations ») ; sa
   * pastille, elle, y est toujours visible et retirable dès que le choix est posé (patron `taxo`).
   */
  nbSousEspeces?: number
  /**
   * Où la barre est rendue (story backlog-bandeau-3, D3-9 et D3-10), comme `FilterBar` : `'page'`
   * (défaut), ou `'menu'` : le résumé des filtres du menu plein écran de la page et son écran
   * « Filtres d'exploration », qui porte le corps de la feuille. Mêmes pastilles, même corps.
   */
  rendu?: 'page' | 'menu'
  /**
   * Publie le nombre de pastilles (celui du bouton « Filtres ») et s'il reste à effacer
   * (`!isEmpty`), pour le badge et la ligne du menu de la page. Une fonction stable.
   */
  onEtatFiltres?: (etat: EtatFiltresActifs) => void
}

/**
 * Publie l'état des filtres actifs, rendu DANS le JSX de la barre (story backlog-bandeau-3) : la
 * barre a un retour anticipé AVANT le calcul des pastilles, et un hook n'y a pas sa place. Barre
 * vide (retour `null`) : la sonde est démontée et publie zéro.
 */
function PublierEtatFiltres({ nb, effacable, publier }: EtatFiltresActifs & { publier: (etat: EtatFiltresActifs) => void }) {
  useEffect(() => {
    publier({ nb, effacable })
  }, [publier, nb, effacable])
  useEffect(() => () => publier({ nb: 0, effacable: false }), [publier])
  return null
}

export default function FicheFiltres({
  availableTerritoires,
  availableMonths,
  availableYears,
  axes,
  availableListeRouge,
  availableStatutsRegl,
  context,
  taxoControlMounted,
  lieuIndisponible,
  filterable = true,
  piedFeuille,
  nbSousEspeces = 0,
  rendu = 'page',
  onEtatFiltres,
}: FicheFiltresProps) {
  const { filters, applyFilterEvent, setAnnee, resetGeographic, reset, isEmpty } = useFicheFilters()
  // Story `backlog-filtres-especes-11-heritage-fiche` (AC4) : fiche ouverte depuis l'accueil filtré,
  // lu UNE fois dans l'adresse d'ouverture (comme la restauration du store). Le bouton qui efface tout
  // dit alors ce qu'il rend : toutes les observations.
  const [heritageAccueil] = useState(() => typeof window !== 'undefined' && heritageRecu(window.location.search))

  /**
   * Story 28-3.3 (D3) — PRÉDICAT POSITIF, jamais `useGabarit() !== 'large'` : le hook est
   * TRI-ÉTAT et `null !== 'large'` vaut `true`, ce qui monterait la feuille sur un écran de
   * bureau le temps d'un frame. Même prédicat, mot pour mot, que la barre territoire — sans quoi
   * un seul des deux mondes basculerait.
   */
  const gabarit = useGabarit()
  const gabaritEnFeuille = (gabarit === 'petit' || gabarit === 'moyen') && filterable
  const feuilleId = useId()
  const [feuilleOuverte, setFeuilleOuverte] = useState(false)
  const [groupesOuverts, setGroupesOuverts] = useState<Record<string, boolean> | null>(null)
  // L'écran « Filtres d'exploration » du menu de la page (rendu `menu`, backlog-bandeau-3).
  const [ecranFiltres, setEcranFiltres] = useState(false)
  const idResume = useId()

  // Axes activés-admin (ordre du config), défaut = registre complet (INV-E). Story 18-2 :
  // intersection avec la capability contextuelle (donnée déclarative) — sur espèce,
  // `taxo`/`liste_rouge`/`statuts_regl` sont retirés au plus près de la source unique, pas
  // par un garde JSX. `context` absent ⇒ aucune contrainte (rétrocompat).
  const adminAxes = axes ?? [...FICHE_FILTER_KEYS]
  const enabledAxes = context ? ficheFilterAxesInContext(adminAxes, context) : adminAxes
  // Un axe est rendu ssi activé-admin ET présent dans la matière.
  const showLieu = enabledAxes.includes('lieu') && availableTerritoires.length > 0
  const showMois = enabledAxes.includes('mois') && availableMonths.length > 0
  const showAnnee = enabledAxes.includes('annee') && availableYears.length > 0
  // Axes grain-ligne LR/réglementaire (story 17-5) — les tableaux fournis sont DÉJÀ gatés
  // par l'appelant (availableAxes ≥2 + garde de visibilité). L'axe `taxo`, lui, est rendu HORS de
  // cette barre (ancré sous le fil d'Ariane par l'Explorable, AC-A6 b) → jamais ici.
  const showLr = enabledAxes.includes('liste_rouge') && (availableListeRouge?.length ?? 0) > 0
  const showRegl = enabledAxes.includes('statuts_regl') && (availableStatutsRegl?.length ?? 0) > 0

  // story 18-18 — sélections grain-ligne lues DIRECTEMENT du store (jamais le montage du
  // contrôle). Le CHIP actif d'un axe grain-ligne est DÉCOUPLÉ de son CONTRÔLE de sélection :
  // un filtre posé par un drill de cube (translators.ts) doit toujours être visible+retirable
  // dans la barre haut, même si `showLr`/`showRegl`/le contrôle taxo frère n'est pas monté
  // (domaine local < 2, visu désactivée admin…). Les BOUTONS de sélection (`axisBlocks`)
  // restent gatés par `showLr`/`showRegl` — SEUL le chip actif est découplé. Pour `taxo`, le
  // contrôle vit dans un composant FRÈRE (`FicheAffinerSousTaxon`) → le chip taxo de la barre
  // n'apparaît QUE si ce frère n'est pas monté (`!taxoControlMounted`, anti-double retrait AC4).
  const lrSelected = (
    filters.listeRouge == null ? [] : Array.isArray(filters.listeRouge) ? filters.listeRouge : [filters.listeRouge]
  )
  const reglSelected = (
    filters.statutReglementaire == null ? [] : Array.isArray(filters.statutReglementaire) ? filters.statutReglementaire : [filters.statutReglementaire]
  )
  // Axe `taxo` (single, forme array 1-élément). La valeur est déjà lisible (nom de
  // famille/ordre/espèce selon le rang) — affichée telle quelle dans le chip.
  const taxoSelected = filters.taxo ?? []
  // Axe `groupe` (`group2_inpn`, story 18-9) — multi (toggle cumulatif). Posé par un drill de cube
  // (`heatmapGroupe` 18-10, `groupes`/GroupBubble 18-47) via `applyFilterEvent`, MAIS son contrôle de
  // sélection n'est PAS rendu dans cette barre (exposition chipset/admin). Comme `taxo`, son CHIP actif
  // doit pourtant TOUJOURS être visible+retirable ici (sinon filtre posable mais invisible — bug
  // d'honnêteté P-AXIS). La valeur EST déjà le libellé (`group2_inpn`, ex. « Céphalopodes »).
  const groupeSelected = (
    filters.groupe == null ? [] : Array.isArray(filters.groupe) ? filters.groupe : [filters.groupe]
  )
  const showLrChips = lrSelected.length > 0
  const showReglChips = reglSelected.length > 0
  const showTaxoChip = !taxoControlMounted && taxoSelected.length > 0
  const showGroupeChips = groupeSelected.length > 0
  // Story `backlog-fiche-espece-perimetre-sous-especes` (D2) : le choix « avec ses sous-espèces »
  // compte comme un filtre utilisateur : sa pastille est visible et retirable ici, alors que son
  // contrôle (le segmenté du bloc « Observations ») vit ailleurs. Découplée des contrôles, comme
  // `taxo`/`groupe` : un lien « Vue filtrée » qui ne porterait QUE `sse=1` garde la barre montée.
  const showPerimetreChip = groupeSousEspecesActif(filters)

  /**
   * Story 28-3.3 (AC6) — les groupes du panneau, construits sur les axes RÉELLEMENT RENDUS par
   * cette barre, jamais sur `FICHE_FILTER_REGISTRY` entier.
   *
   * ⛔ `taxo` et `groupe` n'en font JAMAIS partie : leurs `axisBlocks` valent `null` (la fiche
   * est ancrée sur un taxon ; l'axe « Affiner sous… » vit hors barre, dans
   * `FicheAffinerSousTaxon`). Le groupe « Quelles espèces » n'a donc AUCUN membre côté fiche et
   * n'est pas rendu — symétrique exact du groupe « Où », vide côté territoire. Doctrine
   * `isCouchesPanelVisible` : un groupe sans membre rendable ne se rend pas, jamais un en-tête
   * qui ne déplie rien.
   */
  const axesRendus = useMemo(
    () =>
      enabledAxes.filter((a) =>
        a === 'lieu' ? showLieu || Boolean(lieuIndisponible)
          : a === 'mois' ? showMois
          : a === 'annee' ? showAnnee
          : a === 'liste_rouge' ? showLr
          : a === 'statuts_regl' ? showRegl
          : false,
      ),
    [enabledAxes, showLieu, lieuIndisponible, showMois, showAnnee, showLr, showRegl],
  )
  const groupes = useMemo(() => grouperFiltres(axesRendus, FICHE_FILTER_REGISTRY), [axesRendus])

  /**
   * Story 28-3.3 (AC6b) — ⛔ **AUCUN groupe rendable ⇒ ni feuille, ni déclencheur**, symétrique
   * exact du `return null` de `FilterBar` côté territoire.
   *
   * ⚠️ L'état est ATTEIGNABLE, et il ne l'était pas de façon évidente : la garde de sortie
   * ci-dessous est PLUS PERMISSIVE que `axesRendus` — elle laisse la barre montée dès qu'un chip
   * grain-ligne doit s'afficher (`showLrChips`/`showReglChips`/`showTaxoChip`/`showGroupeChips`)
   * alors que les cinq `show*` de CONTRÔLE sont faux. Sans cette condition, le visiteur ouvrait
   * un panneau plein écran intitulé « Filtres » ne contenant pas un seul filtre : la card à
   * titre et à vide que la doctrine `isCouchesPanelVisible` refuse, invoquée quatre fois par
   * cette story.
   *
   * ⚠️ Elle ferme aussi un second défaut, celui-là en cours d'interaction : dans cette
   * configuration, retirer la DERNIÈRE pastille faisait retomber la garde de sortie et
   * démontait le dialog sans que rien ne l'ait fermé, `FocusLock` rendant alors le focus à un
   * déclencheur détruit.
   */
  const enFeuille = gabaritEnFeuille && groupes.length > 0

  /**
   * ⚠️ La feuille ne survit PAS à la sortie de son gabarit. `useGabarit` est vivant (il écoute
   * `change`) : `enFeuille` retombe dès qu'une tablette ouverte en portrait passe en paysage,
   * qu'un écran est branché, ou qu'un clavier logiciel redimensionne le viewport. Sans cette
   * remise à zéro, le dialog était retiré en pleine interaction (focus perdu sur `<body>`, le
   * `returnFocus` de `FocusLock` visant un déclencheur lui aussi démonté) et le retour au
   * gabarit étroit ROUVRAIT le panneau spontanément, sans clic, sur un repli périmé.
   */
  useEffect(() => {
    if (!enFeuille) {
      setFeuilleOuverte(false)
      setGroupesOuverts(null)
    }
  }, [enFeuille])

  // Rien à rendre (route absente / tooLarge OU tous les axes activés-admin absents de la
  // matière) → emplacement collapsé (jamais un « trou gris ») : la fiche reste fonctionnelle
  // via les charts non-territorialisés ; le cross-filter au clic graphique reste actif.
  // story 18-18 — MAIS jamais collapser si un chip grain-ligne actif doit s'afficher
  // (filet edge tooLarge/domaine-pauvre où aucun contrôle n'est monté).
  // story opt-in #5 (AC4) — `lieuIndisponible` (lieu honnête désactivé) garde aussi la barre montée.
  if (
    !showLieu && !showMois && !showAnnee && !showLr && !showRegl &&
    !showLrChips && !showReglChips && !showTaxoChip && !showGroupeChips && !lieuIndisponible &&
    !showPerimetreChip
  ) return null

  // Axe géographique. Le typeahead est mono-sélection (V1, DR5) et remplace la sélection
  // précédente (`handleSelectTerritoire` ci-dessous) ; aucun graphique de fiche n'émet l'axe
  // (vérifié en navigateur le 2026-09-30). PLUSIEURS lieux d'un même type n'arrivent que par un
  // lien typé (`?type_lieu=com&lieu=a,b`, story `backlog-filtres-especes-8`, héritage de l'accueil
  // en story 11) : une pastille par code actif (AC3/DR3), le typeahead lit le 1ᵉʳ ; un lien sans
  // type est ramené à son premier code au parse (`parseFicheShareState`).
  const geo = filters.geographic
  const selectedCodes = geo == null ? [] : Array.isArray(geo) ? geo : [geo]
  const selectedCode = selectedCodes[0] ?? null

  // Nom affiché sur la pastille — fallback sur le code si le territoire n'est pas (ou
  // plus) dans la matière : le filtre reste TOUJOURS visible et révocable.
  const nomTerritoire = (code: string) =>
    availableTerritoires.find((t) => t.code_zone === code)?.nom_zone ?? code

  // Mono-territoire : on efface l'ancienne sélection avant d'appliquer la nouvelle
  // (sinon `toggleMultiValue` ferait dériver l'axe en tableau multi-territoire).
  // Le type de la zone choisie part avec son code (story `backlog-filtres-especes-8`, AC2) : le lien
  // « Vue filtrée » l'écrit (`type_lieu`), le re-fetch stats n'a plus à le deviner.
  const handleSelectTerritoire = (code: string) => {
    resetGeographic()
    const typeLieu = availableTerritoires.find((t) => t.code_zone === code)?.type_territoire
    applyFilterEvent({ axis: 'geographic', value: code, source: 'fiche.filtres.territoire', ...(typeLieu ? { typeLieu } : {}) })
  }

  // Dismiss ciblé d'UNE pastille : toggle du seul code visé (cohérent avec l'aria-label
  // « Retirer le filtre territoire X ») — équivaut à resetGeographic en mono-sélection.
  const handleDismissTerritoire = (code: string) => {
    applyFilterEvent({ axis: 'geographic', value: code, source: 'fiche.filtres.pastille' })
  }

  const handleToggleMois = (mois: number) => {
    applyFilterEvent({ axis: 'temporal', value: mois, source: 'fiche.filtres.mois' })
  }

  // prep-postepic16-6 (AC5) — mois sélectionnés (ordre croissant). Le bouton mois est la
  // surface de SÉLECTION (`aria-pressed`), la pastille la surface de RETRAIT (rôles séparés,
  // décision UX) ; les deux lisent le MÊME `filters.temporal` (source unique).
  const moisSelected = (
    filters.temporal == null ? [] : Array.isArray(filters.temporal) ? filters.temporal : [filters.temporal]
  ).slice().sort((a, b) => a - b)
  // Croix de la pastille = retrait RÉEL via le store : re-toggle de chaque mois actif (le toggle
  // d'une valeur active la retire — primitive 15-6) → recalcule KPI + Annuel + Phéno, et
  // dé-presse les boutons (même source `filters`).
  const handleClearMois = () => {
    moisSelected.forEach((m) => applyFilterEvent({ axis: 'temporal', value: m, source: 'fiche.filtres.pastille.mois' }))
  }

  // story epic18-39b — clear des axes grain-ligne LR / réglementaire pour le × du trigger
  // `CustomSelect` (parité `handleClearMois`) : re-toggle de chaque valeur active (la primitive
  // 15-6 retire une valeur déjà posée) → recalcule les surfaces re-dérivées et vide la sélection.
  const handleClearLr = () => {
    lrSelected.forEach((code) => applyFilterEvent({ axis: 'listeRouge', value: code, source: 'fiche.filtres.lr.clear' }))
  }
  const handleClearRegl = () => {
    reglSelected.forEach((tag) => applyFilterEvent({ axis: 'statutReglementaire', value: tag, source: 'fiche.filtres.regl.clear' }))
  }

  // Axe année (prep-postEpic15-6) : bornes réelles de la matière en placeholders ; un input
  // VIDE = borne ouverte (null), JAMAIS la borne réelle pré-remplie (sinon isEmpty resterait
  // false et « Tout effacer » serait affiché en permanence). Le clamp min ≤ max vit dans le
  // réducteur pur (DR9) — l'UI ne fait que poser la paire.
  const anMin = availableYears[0]
  const anMax = availableYears[availableYears.length - 1]
  const anneeMin = filters.annee?.min ?? null
  const anneeMax = filters.annee?.max ?? null

  // prep-postepic17-9 — SET d'années CLIQUÉ (axe `anneeSelect`, DISTINCT de la BORNE
  // `annee` min/max). Un clic année sur un chart (Accumulation / Annuel) empile ici. Sans
  // ces pastilles, le filtre était actif (la donnée se re-dérive) mais INVISIBLE dans la
  // barre — désync barre/charts. Chaque année porte SA pastille révocable (retrait = toggle
  // `anneeSelect`, primitive 15-6), à parité des axes multi mois / LR / réglementaire.
  const anneeSetSelected = (filters.selectedAnnees ?? []).slice().sort((a, b) => a - b)

  const parseAnnee = (raw: string): number | null => {
    if (!raw) return null
    const n = Number.parseInt(raw, 10)
    return Number.isNaN(n) ? null : n
  }
  const handleAnneeMinChange = (raw: string) => setAnnee(parseAnnee(raw), anneeMax)
  const handleAnneeMaxChange = (raw: string) => setAnnee(anneeMin, parseAnnee(raw))
  // Adaptateur borne→handler (story 18-20) : `YearRangeInputs` remonte la saisie brute,
  // le parse/clamp/store reste ici (réducteur pur 15-6) — byte-identique au markup précédent.
  const handleAnneeRangeChange = (borne: 'depuis' | 'jusque', raw: string) =>
    borne === 'depuis' ? handleAnneeMinChange(raw) : handleAnneeMaxChange(raw)

  // Blocs d'axes (story 12-2b) — rendus dans l'ordre de `enabledAxes` (config admin).
  // Chaque bloc reproduit À L'IDENTIQUE le markup pré-12-2b (gabarit FilterBar recopié).
  const axisBlocks: Record<FicheFilterKey, React.ReactNode> = {
    // story 18-39 — label gris « Lieu » SUPPRIMÉ (AC1) : le typeahead porte son propre nom
    // accessible (`<label sr-only>` + placeholder « Filtrer par territoire »), rendu directement
    // comme item du `FilterControlsRow` centré (parité « Rechercher une espèce »).
    lieu: showLieu ? (
      <TerritoireTypeahead
        key="lieu"
        territoires={availableTerritoires}
        selectedCode={selectedCode}
        onSelect={handleSelectTerritoire}
        onClear={resetGeographic}
      />
    ) : lieuIndisponible ? (
      // story opt-in #5 (AC4) — lieu DÉSACTIVÉ + libellé honnête sur un taxon `tooLarge` : le
      // filtrage par lieu EST le découpage territoires (absent par construction), seule exception
      // non sourçable sans lui. Non interactif (`aria-disabled`), jamais un domaine vide muet.
      <div key="lieu" className="w-fit max-w-full">
        <div
          data-testid="fiche-lieu-indisponible"
          role="textbox"
          aria-disabled="true"
          aria-label="Filtrage par lieu indisponible sur ce volume"
          /* story `backlog-fiche-espece-filtres-toujours-presents` (D4/AC11) : `tabIndex={0}`
             maintient ce contrôle DANS l'ordre de tabulation malgré `aria-disabled` : un `disabled`
             HTML brut l'en aurait retiré, et le lecteur d'écran serait passé dessus sans un mot
             (exactement le silence que la story existe pour tuer). Additif, aucun changement de
             comportement pour le taxon supra qui porte déjà ce même contrôle (opt-in #5).
             `focus-visible:ring-2` est le corollaire obligé : un contrôle focusable sans indicateur
             visuel de focus laisse un visiteur clavier deviner s'il est dessus (WCAG 2.4.7),
             exactement le même silence sous une autre forme. */
          tabIndex={0}
          className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-400 cursor-not-allowed select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
        >
          <MapPin size={15} aria-hidden="true" className="shrink-0 opacity-50" />
          <span className="truncate">Filtrage par lieu indisponible sur ce volume</span>
        </div>
      </div>
    ) : null,
    // prep-postEpic15-6 — axe ANNÉE (« Depuis/Jusque l'année »). story 18-39 : bascule sur la
    // forme TERRITOIRE de `YearRangeInputs` (parité peau) — labels gris SUPPRIMÉS (AC1),
    // placeholders TEXTE « Depuis/Jusque l'année » (AC3, PAS les bornes chiffrées), `aria-label`
    // substitut pour conserver le nom accessible (AC2), wrapper `flex gap-3` pour garder la paire
    // SOLIDAIRE au wrap (AC5). Pas de pastille année dans le contrôle (DR7).
    annee: showAnnee ? (
      <YearRangeInputs
        key="annee"
        depuis={anneeMin}
        jusque={anneeMax}
        onChange={handleAnneeRangeChange}
        placeholders={{ depuis: "Depuis l'année", jusque: "Jusque l'année" }}
        min={anMin}
        max={anMax}
        inputMode="numeric"
        widthClass="w-40"
        ariaLabels={{ depuis: "Depuis l'année", jusque: "Jusque l'année" }}
        groupClassName="flex gap-3"
        // bug 18-62 — commit au blur : le réducteur swap-e min ≤ max (DR9) ; dispatcher par
        // frappe corrompait la borne sœur sur une saisie partielle. Buffer local → commit au blur.
        commitOnBlur
      />
    ) : null,
    // story 18-21 — MOIS en dropdown unifié (`MonthSelect`, même contrôle que le territoire).
    // story 18-39 — label gris « Mois » SUPPRIMÉ (AC1) : le dropdown porte son propre nom
    // accessible (placeholder « Mois d'observation », pattern `CustomSelect`), rendu directement.
    mois: showMois ? (
      <MonthSelect
        key="mois"
        months={availableMonths}
        value={moisSelected}
        onToggle={handleToggleMois}
        onClear={handleClearMois}
      />
    ) : null,
    // Axe `taxo` (« Affiner sous… ») — rendu HORS de cette barre, ancré sous le fil
    // d'Ariane par l'Explorable (AC-A6 b, composant `FicheAffinerSousTaxon`). Jamais ici.
    taxo: null,
    // Axes grain-ligne LR / réglementaire (story 17-5). story epic18-39b — parité LOOK avec le
    // territoire : chips → MÊME primitive partagée `CustomSelect` que `FilterBar` (axes mois/
    // groupe/LR/réglo territoire). Données fiche INCHANGÉES — `onToggle` émet le CODE ('CR'…) /
    // TAG ('protege'…) brut, exactement comme l'ancien `onClick` ; seul l'AFFICHAGE passe au
    // libellé complet. Le moteur (`filterRows`), le store factory et le payload réduit ne bougent
    // pas. Le placeholder porte le nom accessible (combobox) → plus de label gris empilé (AC1 18-39).
    liste_rouge: showLr ? (
      <CustomSelect
        key="liste_rouge"
        multi
        placeholder="Statuts de listes rouges"
        titreLigne="Listes rouges"
        videLigne="Toutes"
        // « CR — En danger critique » (code + libellé) : le code reste l'ancre courte pour le
        // naturaliste, le libellé sert le grand public (décision UX, tout public).
        // `getIucnCategoryLabel` replie sur le CODE quand la catégorie n'a pas de libellé
        // court (`CR*`, dont l'intitulé source est une phrase — `backlog-statuts-c1` AC2) :
        // sans ce test, l'option s'affichait « CR* — CR* ».
        // ⚠️ Story `backlog-statuts-s2` — `availableListeRouge` porte des CATÉGORIES, et la
        // catégorie EST la clé canonique du filtre « toutes portées » (`cleStatutFiltrable`
        // rend la forme courte quand aucune portée n'est contrainte). L'option n'a donc PAS à
        // fabriquer de clé : ce contrôle n'offre, et ne peut offrir, que des filtres toutes
        // portées — le choix d'une portée appartient aux blocs de S3/S4.
        options={availableListeRouge!.map((code) => {
          const label = getIucnCategoryLabel(code)
          return { value: code, label: label === code ? code : `${code} — ${label}` }
        })}
        onChange={() => {}}
        selected={lrSelected}
        onToggle={(code) => applyFilterEvent({ axis: 'listeRouge', value: code, source: 'fiche.filtres.lr' })}
        onClear={handleClearLr}
        countLabel="statuts LR"
        className="shrink-0 min-w-max"
      />
    ) : null,
    statuts_regl: showRegl ? (
      <CustomSelect
        key="statuts_regl"
        multi
        placeholder="Statuts réglementaires"
        titreLigne="Statuts réglementaires"
        videLigne="Tous"
        // Libellé court humain (`REGL_TAG_LABEL`, même source que la pastille) — pas de
        // `dropdownMinWidth=420` (utile au territoire pour les longs libellés d'arrêtés ; la
        // fiche n'a que 'Protégé'/'ZNIEFF dét.', tags booléens du payload réduit).
        options={availableStatutsRegl!.map((tag) => ({
          value: tag,
          label: REGL_TAG_LABEL[tag] ?? tag,
        }))}
        onChange={() => {}}
        selected={reglSelected}
        onToggle={(tag) => applyFilterEvent({ axis: 'statutReglementaire', value: tag, source: 'fiche.filtres.regl' })}
        onClear={handleClearRegl}
        countLabel="statuts régl."
        className="shrink-0 min-w-max"
      />
    ) : null,
    // Axe `groupe` (story 18-9) — MOTEUR posé (réducteur + filterRows + traducteur), AUCUN
    // contrôle de barre rendu ici : son exposition UI (chipset/admin) est 18-6 et son câblage
    // chart 18-10/18-11. `null` = inerte, comme `taxo` (rendu hors barre). Présent UNIQUEMENT
    // pour satisfaire le Record exhaustif `FicheFilterKey`.
    groupe: null,
  }

  // Pastilles actives gatées par axe (deep-link préservé : un axe masqué garde son état,
  // on n'affiche juste pas sa pastille). story 18-21 — la garde de RENDU est désormais portée par
  // le builder `ficheChips` + le self-collapse d'`ActiveFilterChips` ; territoire (`showLieu`) et
  // bornes année (`showAnnee && anneeMin/Max !== null`) sont testés inline dans le builder.
  // prep-postepic17-9 — pastilles SET année gatées comme la borne (même axe `annee` admin).
  const showAnneeSetChips = showAnnee && anneeSetSelected.length > 0
  // prep-postepic16-6 (AC5) — pastille mois rendue ssi au moins un mois actif (vrai filtre,
  // désormais légitime puisqu'il RECALCULE les chiffres). Jamais de pastille mois vide.
  const showMoisChips = showMois && moisSelected.length > 0

  // prep-postepic17-4 (AC2) — pastilles cumulées des axes GRAIN-LIGNE Liste Rouge /
  // réglementaire (story 17-5). Ces axes re-dérivent désormais les surfaces (KPI/statuts/
  // phéno) ⇒ leur cumul mérite une mémoire visible, à parité du mois. Multi (toggle) : une
  // pastille retirable par valeur ; le retrait re-toggle la valeur (primitive 15-6). L'axe
  // taxo, lui, a déjà SA pastille réversible (FicheAffinerSousTaxon, ancrée sous le fil).
  // story 18-18 — `lrSelected`/`reglSelected`/`taxoSelected`/`show*Chip` sont dérivés EN AMONT
  // (avant l'early-return) pour que la garde `return null` ne masque jamais un chip grain-ligne actif.

  // story 18-21 — VM UNIQUE des pastilles actives, rendu par la primitive partagée
  // `ActiveFilterChips` (forme + ponctuation `&nbsp;:` unifiées fiche↔territoire, AC2/AC3).
  // L'ORDRE est FIGÉ (anti-scintillement AC4, hérité 18-18) — Mois → Territoire(s) → Année min →
  // Année max → SET année → Liste Rouge → Réglementaire → Taxo. La couleur (`chipColorAt`,
  // prep-postepic16-7) est POSITIONNELLE : assignée par l'index dans cette liste figée (elle
  // n'encode rien ; le label porte l'information). Les aria-label / valeurs / handlers de retrait
  // sont RECOPIÉS À L'IDENTIQUE de l'ancien JSX (zéro changement de contrat de retrait, AC6).
  // Story `backlog-filtres-especes-8` (AC4, Q3 option A) : sous plusieurs lieux, les comptes sont la
  // somme des zones, comme sur l'accueil Espèce, et la fiche le DIT avec la même phrase. Sous un
  // seul lieu la somme est exacte : aucune mention.
  const mentionSommeLieux = selectedCodes.length > 1 ? (
    <p data-testid="fiche-mention-somme-lieux" className="text-xs text-gray-600">
      {MENTION_SOMME_LIEUX}
    </p>
  ) : null
  // Story `backlog-export-png-1` (D1) : les pastilles viennent de la source pure
  // `pastillesFiltresFiche`, la même que la ligne « Filtres actifs » du PNG. Ce composant y ajoute,
  // par clé, ce qui appartient à l'écran : la garde d'axe RENDU (un axe masqué garde son état sans
  // pastille ; `taxo` s'efface quand son contrôle vit ailleurs), le retrait et l'`aria-label`.
  // Périmètre EN TÊTE (QUOI avant OÙ/QUAND, `FILTER_DISPLAY_ORDER`) : pastille SANS terme en gras,
  // « Avec ses sous-espèces × » se lit seule (D2 de la story du périmètre).
  // Story `backlog-filtres-especes-8` : sur une fiche `tooLarge` (lieu grisé, matière de zone non
  // servie), un lieu TYPÉ arrivé par l'adresse est appliqué par le re-fetch serveur. Il garde sa
  // pastille, révocable : un filtre appliqué ne se tait jamais.
  const showTerritoireChips = showLieu || (Boolean(lieuIndisponible) && filters.typeLieu != null && selectedCodes.length > 0)
  const pastilleRendue = (p: PastilleFiltreFiche): boolean => {
    switch (p.axe) {
      case 'perimetreEspece': return showPerimetreChip
      case 'mois': return showMoisChips
      case 'territoire': return showTerritoireChips
      case 'anneeMin':
      case 'anneeMax': return showAnnee
      case 'anneeSet': return showAnneeSetChips
      case 'listeRouge': return showLrChips
      case 'reglementaire': return showReglChips
      case 'taxo': return showTaxoChip
      case 'groupe': return showGroupeChips
    }
  }
  // Retrait et `aria-label` RECOPIÉS À L'IDENTIQUE de l'ancien JSX (zéro changement de contrat).
  // Les aria-label des bornes année évitent la locution « depuis l'année » (= label de l'input)
  // pour ne pas collisionner getByLabel input↔pastille (strict mode E2E/RTL).
  const retraitPastille = (p: PastilleFiltreFiche): Pick<FilterChip, 'onRemove' | 'ariaLabel'> => {
    switch (p.axe) {
      case 'perimetreEspece':
        return {
          onRemove: () => applyFilterEvent({ axis: 'perimetreEspece', value: 'seule', source: 'fiche.filtres.pastille.perimetreEspece' }),
          ariaLabel: `Retirer le filtre « ${p.valeur} » (revenir à l’espèce seule)`,
        }
      case 'mois':
        return { onRemove: handleClearMois, ariaLabel: 'Retirer le filtre mois' }
      case 'territoire':
        return { onRemove: () => handleDismissTerritoire(String(p.brut)), ariaLabel: `Retirer le filtre territoire ${p.valeur}` }
      case 'anneeMin':
        return { onRemove: () => setAnnee(null, anneeMax), ariaLabel: `Retirer le filtre à partir de ${p.valeur}` }
      case 'anneeMax':
        return { onRemove: () => setAnnee(anneeMin, null), ariaLabel: `Retirer le filtre jusqu'à ${p.valeur}` }
      case 'anneeSet':
        return {
          onRemove: () => applyFilterEvent({ axis: 'anneeSelect', value: Number(p.brut), source: 'fiche.filtres.pastille.anneeSelect' }),
          ariaLabel: `Retirer le filtre année ${p.valeur}`,
        }
      // ⚠️ Story `backlog-statuts-s2`, AC5 : la VALEUR émise au retrait reste la clé intacte : on
      // n'affiche pas ce qu'on retire, on retire ce qui est posé.
      case 'listeRouge':
        return {
          onRemove: () => applyFilterEvent({ axis: 'listeRouge', value: String(p.brut), source: 'fiche.filtres.pastille.lr' }),
          ariaLabel: `Retirer le filtre Liste rouge ${p.valeur}`,
        }
      case 'reglementaire':
        return {
          onRemove: () => applyFilterEvent({ axis: 'statutReglementaire', value: String(p.brut), source: 'fiche.filtres.pastille.regl' }),
          ariaLabel: `Retirer le filtre statut réglementaire ${p.valeur}`,
        }
      case 'taxo':
        return {
          onRemove: () => applyFilterEvent({ axis: 'taxo', value: null, source: 'fiche.filtres.pastille.taxo' }),
          ariaLabel: `Retirer le filtre taxon ${p.valeur}`,
        }
      // Chip(s) `groupe` (story 18-9 / P-AXIS) : le drill bulle/heatmap POSE le filtre ; ce chip le
      // rend VISIBLE et RÉVOCABLE dans la barre (parité `taxo`, dont le contrôle vit aussi ailleurs).
      case 'groupe':
        return {
          onRemove: () => applyFilterEvent({ axis: 'groupe', value: String(p.brut), source: 'fiche.filtres.pastille.groupe' }),
          ariaLabel: `Retirer le filtre groupe ${p.valeur}`,
        }
    }
  }
  const ficheChips: FilterChip[] = pastillesFiltresFiche(filters, { nomTerritoire, nbSousEspeces })
    .filter(pastilleRendue)
    .map((p) => ({ key: p.cle, label: p.libelle, value: p.valeur, color: '', ...retraitPastille(p) }))
  // Couleur positionnelle (rampe vert→or) assignée APRÈS construction — index dans la liste figée.
  ficheChips.forEach((chip, i) => { chip.color = chipColorAt(i, ficheChips.length) })

  /* ─────────── Story 28-3.3 — PANNEAU PLEIN ÉCRAN (`petit` / `moyen`), côté FICHE ───────────
   *
   * Même feuille, même déclencheur, même repli initial que la barre territoire : les primitives
   * de `src/components/filters/` sont store-agnostiques, c'est ce qui permet à un seul composant
   * de servir les deux mondes sans qu'aucun store ne les traverse.
   */
  function axeActif(axe: FicheFilterKey): boolean {
    switch (axe) {
      case 'lieu': return selectedCodes.length > 0
      case 'mois': return moisSelected.length > 0
      // L'axe « année » porte DEUX filtres distincts : la BORNE (`annee.min`/`max`) et le SET
      // d'années cliquées (`selectedAnnees`). L'un sans l'autre laisserait un groupe replié sur
      // un filtre actif — exactement l'état que la story existe pour supprimer.
      case 'annee': return anneeMin !== null || anneeMax !== null || anneeSetSelected.length > 0
      case 'liste_rouge': return lrSelected.length > 0
      case 'statuts_regl': return reglSelected.length > 0
      default: return false
    }
  }

  // ⚠️ Nommé une fois, lu par DEUX sites (instantané d'ouverture, et repli d'un groupe qui
  // APPARAÎT pendant que le panneau est ouvert — un axe dont le domaine arrive en différé,
  // typiquement le cube statuts de la fiche taxon supra). Sans le second, un tel groupe naissait
  // replié même porteur d'une valeur, c'est-à-dire hors de la règle D4.
  const ouvertureParDefaut = (g: (typeof groupes)[number]) =>
    groupeOuvertParDefaut(g, {
      porteUneValeur: g.keys.some((k) => axeActif(k as FicheFilterKey)),
      // ⚠️ La fiche n'a PAS de partition défaut/avancés (`resolveTerritoireFilterSections`
      // est territoire-only) : tous ses axes sont « mis en avant » par construction, donc
      // tous ses groupes s'ouvrent. Ce n'est pas un raccourci, c'est la traduction exacte
      // de D4 sur une surface qui n'a qu'une section.
      contientUnDefaut: true,
    })

  function ouvrirFeuille() {
    setGroupesOuverts(Object.fromEntries(groupes.map((g) => [g.id, ouvertureParDefaut(g)])))
    setFeuilleOuverte(true)
  }
  // `groupesOuverts` REDEVIENT `null` — l'état documenté « pas encore ouvert » doit rester
  // atteignable, et la réouverture suivante repartir d'un instantané frais.
  const fermerFeuille = () => {
    setFeuilleOuverte(false)
    setGroupesOuverts(null)
  }

  /* Les groupes du corps de la feuille : UNE construction, deux contenants (la feuille, l'écran
     « Filtres d'exploration » du menu de la page, backlog-bandeau-3 D3-10). */
  const corpsGroupes = () => groupes.map((g) => (
    <FilterGroupCollapsible
      key={g.id}
      label={g.label}
      regionId={`${feuilleId}-${g.id}`}
      open={groupesOuverts?.[g.id] ?? ouvertureParDefaut(g)}
      onToggle={() =>
        setGroupesOuverts((etat) => ({
          ...etat,
          // Même défaut qu'au rendu : sinon le PREMIER clic sur un groupe apparu
          // ouvert après l'ouverture du panneau le remettait à `true`, donc ne
          // faisait rien de visible.
          [g.id]: !(etat?.[g.id] ?? ouvertureParDefaut(g)),
        }))
      }
      activeCount={g.keys.filter((k) => axeActif(k as FicheFilterKey)).length}
    >
      {g.keys.map((k) => axisBlocks[k as FicheFilterKey])}
    </FilterGroupCollapsible>
  ))
  const sonde = onEtatFiltres ? (
    <PublierEtatFiltres nb={ficheChips.length} effacable={!isEmpty} publier={onEtatFiltres} />
  ) : null

  if (rendu === 'menu') {
    const fermerEcran = () => {
      setEcranFiltres(false)
      setGroupesOuverts(null)
    }
    // Le même prédicat que la feuille : sans groupe rendable (ou sans matière filtrable), pas de
    // « Modifier », jamais un écran intitulé « Filtres » vide (AC6b de 28-3.3).
    const modifiable = groupes.length > 0 && filterable
    return (
      <div data-testid="menu-filtres-resume" className="flex flex-col gap-3">
        {sonde}
        <div className="flex items-center justify-between gap-3">
          <TitreResumeFiltres id={idResume} titre="Filtres" nb={ficheChips.length} />
          {!isEmpty && (
            /* Enveloppe rétrécissable, comme côté territoire (`ClearAllButton` porte `w-full` sous 640 px). */
            <div className="min-w-0 shrink">
              <ClearAllButton onClick={reset} type="button" aria-label="Tout effacer les filtres" />
            </div>
          )}
        </div>
        <ActiveFilterChips chips={ficheChips} />
        {mentionSommeLieux}
        {modifiable && (
          <BoutonModifierFiltres
            onClick={() => {
              setGroupesOuverts(Object.fromEntries(groupes.map((g) => [g.id, ouvertureParDefaut(g)])))
              setEcranFiltres(true)
            }}
          />
        )}
        {modifiable && ecranFiltres && (
          <EcranSuivant
            titre="Filtres d'exploration"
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
      <section data-testid="fiche-filtres" aria-label="Filtres d'exploration" className="flex flex-col gap-3">
        {sonde}
        <FilterSheetTrigger
          count={ficheChips.length}
          open={feuilleOuverte}
          onOpen={ouvrirFeuille}
          controlsId={feuilleId}
        />

        {feuilleOuverte && (
          <FilterSheet
            id={feuilleId}
            onClose={fermerFeuille}
            /* ⚠️ `title` ET `ariaLabel` disent LA MÊME CHOSE, volontairement : sans `title`,
               le `h2` visible affichait le défaut « Filtres » pendant que le nom accessible du
               dialogue valait « Filtres d'exploration » — deux noms concurrents pour la même
               boîte, et une cible que la commande vocale ne peut pas désigner. */
            ariaLabel="Filtres d'exploration"
            title="Filtres d'exploration"
            footer={
              /* ⛔ Repli sur un pied NU, jamais `undefined` : `FilterSheet` rend `{footer}` tel
                 quel, donc l'absence de render prop retirait le bouton « Fermer » ET
                 « Tout effacer » du bas de l'écran. La docstring de `piedFeuille` promettait
                 déjà ce repli ; il n'était pas écrit.
                 ⚠️ Sans compte : ce pied-là ne porte pas le hook du bandeau, et un `0` fabriqué
                 serait un chiffre faux. */
              piedFeuille
                ? piedFeuille({ onClose: fermerFeuille, onClearAll: isEmpty ? undefined : reset })
                : <FilterSheetFooter onClose={fermerFeuille} onClearAll={isEmpty ? undefined : reset} />
            }
          >
            {/* AC7 — pastilles actives EN TÊTE, hors des groupes, MÊME VM `ficheChips` que la
                barre large : aucun second mapping, donc aucun contrat de retrait qui diverge. */}
            {ficheChips.length > 0 && (
              <div className="mb-2 border-b border-black/5 pb-3">
                <ActiveFilterChips chips={ficheChips} />
                {mentionSommeLieux}
              </div>
            )}

            {corpsGroupes()}
          </FilterSheet>
        )}
      </section>
    )
  }

  return (
    // prep-postEpic15-2 : la carte `.modern-card` titrée est désormais portée par le
    // cadre chrome `FicheZoneFiltres` (parité visuelle FilterBar). `FicheFiltres` est le
    // CONTENU interne du cadre — plus de carte propre (sinon double glass imbriqué). Logique
    // de filtrage (15-10a/b) strictement inchangée ; l'ORDRE des axes suit le config admin (12-2b).
    <section
      data-testid="fiche-filtres"
      aria-label="Filtres d'exploration"
      className="flex flex-col gap-3"
    >
      {sonde}
      {/* story 18-39 — conteneur de contrôles via la primitive de layout PARTAGÉE
          `FilterControlsRow` (recette « centré + wrap » = `flex flex-wrap items-center
          justify-center gap-3`, source unique avec la barre territoire, décision A/AC4).
          Remplace l'ancien `sm:justify-between` + labels gris empilés (« bordereau »). */}
      <FilterControlsRow>
        {enabledAxes.map((axis) => axisBlocks[axis])}
      </FilterControlsRow>

      {/* story 18-21 — rangée filtres actifs rendue par la primitive partagée `ActiveFilterChips`
          (source unique fiche↔territoire : forme du chip, rampe `chipColorAt`, ponctuation
          `&nbsp;:`, croix a11y). Le mapping store→VM `ficheChips` reste ICI (la fiche connaît ses
          axes : lieu/mois/année/SET année/LR/réglo/taxo, tel que laissé par 18-18) — `ActiveFilterChips`
          ne connaît ni « mois » ni « LR ». Le composant rend le wrapper `flex flex-wrap gap-2 flex-1`
          et se collapse seul (return null) quand aucun chip actif → la condition de garde explicite
          n'est plus nécessaire (parité layout strictement préservée). */}
      {!isEmpty && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <ActiveFilterChips chips={ficheChips} />

          {/* aria-label distinct du « Tout effacer » de FicheStatsToggle (même page) :
              deux actions différentes ne partagent pas le même nom accessible. story 18-20 :
              primitive partagée `ClearAllButton` (`sm:ml-auto` propre à la fiche, non unifié → 18-21). */}
          <ClearAllButton
            onClick={reset}
            type="button"
            {...(heritageAccueil
              ? { label: 'Voir toutes les observations', 'aria-label': 'Voir toutes les observations' }
              : { 'aria-label': 'Effacer tous les filtres' })}
            alignClass="sm:ml-auto"
          />
        </div>
      )}
      {mentionSommeLieux}
    </section>
  )
}
