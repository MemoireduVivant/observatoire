// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Conteneur de rendu d'une stat territoire **promue** en fiche (story 16-7, A.1/A.9).
 *
 * Enveloppe `modern-card` (cohérence visuelle territoire — « exposition », pas « tableur »,
 * A.1) + titre de section + `<DashboardErrorBoundary>` au site de rendu (`docs/accessibility.md`) +
 * un conteneur de HAUTEUR DÉFINIE (les présentations 16-5/16-6 utilisent `Responsive*` Nivo
 * qui exige un parent dimensionné). Aucune marge Nivo ici (portées par les présentations).
 *
 * ⚠️ INVARIANT HAUTEUR (régression 16-11 / docs/nivo-patterns.md §« Dimensionner un
 * Responsive* ») : le conteneur du chart porte une HAUTEUR DÉFINIE (px responsive `{base,sm}`
 * via variables CSS `--fh-*` + classe `[height:var(--fh-base)]`, story prep-postepic16-2) et NE
 * DOIT JAMAIS être `flex-1`/`min-h-0`. `flex-1` = `flex-basis:0%` qui écrase la hauteur dans un
 * flex-column de hauteur indéfinie (la `modern-card` est `h-full` dans une ligne de grille auto)
 * → le parent s'effondre à ~0px → les `Responsive*` Nivo se rendent dans 0px = cartes BLANCHES.
 * `calendarObs` survivait seul car il porte ses propres hauteurs internes
 * (`CalendarObservationsPresentation`, div `height:160` par année). Garde-fou : E2E
 * `e2e/fiches-especes/chart-non-collapsed.spec.ts` (offsetHeight > 0) + test unitaire de ce fichier.
 *
 * PAS un composant graphique neuf (A.14 #1) : il ne fait que CADRER une présentation
 * partagée alimentée par un adaptateur fiche pur. `'use client'`.
 */

import React from 'react'
import { AlertTriangle } from 'lucide-react'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import MobileScrollContainer from '@/components/MobileScrollContainer'
import InfoPill from '@/components/ui/InfoPill'
import LectureSeulePill from './LectureSeulePill'
import { STAT_ICON_REGISTRY } from '@/lib/statIconRegistry'
import { fichePromotedHeight, chartHeightStyle } from '@/lib/chartHeights'
import { ficheVisuIconDefaut, ficheStatMobileMinWidth } from '@/lib/fiches/registry'
import { ficheVisuIconOverride, ficheVisuTitreAltOverride } from '@/lib/fiches/visuDecoration'
import FicheChipBadge from '../FicheChipBadge'
import type { EtatPilule } from '@/lib/fiches/pilulesEtat'
import { StatCalqueContexte, useStatCalque, PLANCHER_CALQUE } from '@/components/visu/StatCalqueHote'

/*
 * Icône + couleur : la cascade `promue territoire > native fiche` vit désormais dans
 * `ficheVisuIconDefaut` (registry.ts), partagée avec l'éditeur admin. Le `FICHE_STAT_ICON`
 * local a été supprimé : deux définitions du « défaut » avaient déjà divergé (le panneau
 * admin annonçait « Aucune icône » là où la carte en affichait une).
 */

/**
 * Classe de hauteur responsive CONSTANTE (Tailwind-safe). Les px passent par les variables
 * CSS `--fh-base`/`--fh-sm` (style inline, non scanné par Tailwind) ; cette classe arbitraire
 * littérale les lit (scannée une fois par Oxide). ⚠️ NE PAS la construire par template
 * (`` `[height:${…}]` ``) → le scanner ne la générerait pas (story prep-postepic16-2 §Garde-fou n°1).
 *
 * story 19-7 — `relative` AJOUTÉ en classe STATIQUE : fait de la zone graphe l'ancêtre de
 * positionnement requis par un overlay plein-cadre `absolute inset-0` (slot `overlay`, vue
 * tableau 19-8). ⚠️ PAS de `z-10` ici (contrairement au territoire `ZoneDashboards` [l.397]
 * `flex-1 relative z-10`) : tant que la vue tableau (19-3) est rendue depuis l'EN-TÊTE
 * (`ChartDataTable` `absolute inset-0 z-10`, SŒUR ANTÉRIEURE dans le DOM via le slot `actions`),
 * poser `z-10` sur la zone graphe — POSTÉRIEURE dans le DOM, z-index ÉGAL — la peindrait
 * PAR-DESSUS le tableau (égalité de z ⇒ départage par ordre DOM → le graphe gagne → tableau
 * masqué). `relative` seul suffit : l'overlay header z-10 (positionné) reste au-dessus de la zone
 * graphe z-auto, et un futur overlay ENFANT (19-8) porte son propre z-10. `z-10` réintroductible
 * en 19-8 quand l'overlay vit DANS la zone graphe. ⚠️ JAMAIS `flex-1` ici (la fiche tient sa
 * hauteur de `--fh-*`, pas du parent — `flex-1` = collapse 16-11) ; `position: relative` n'altère
 * NI le flux NI la hauteur calculée.
 */
const FICHE_HEIGHT_CLASS = 'relative w-full shrink-0 [height:var(--fh-base)] sm:[height:var(--fh-sm)]'

export interface FichePromotedChartCardProps {
  /** Clé de la stat promue (pilote la hauteur + l'identifiant ErrorBoundary + les axes affectants). */
  statKey: string
  /** Titre de section (libellé fiche). */
  title: string
  /**
   * Le cross-filtering de la carte est-il ACTIF (matière territoriale présente) ? (story
   * prep-postepic16-5, P7). `false` (matière absente/tooLarge) ⇒ la carte rend la vérité-terrain
   * `/stats` NON re-dérivée ⇒ le chip est masqué même si un filtre (ex. défaut admin année) est
   * posé — sinon le chip mentirait sur un cross-filtre inopérant (AC3). Défaut `true`.
   */
  filterable?: boolean
  /**
   * Carte NON re-dérivée par les filtres en Phase 1 (story prep-postepic16-6, AC7 ;
   * étiquette d'honnêteté retirée 2026-06-21). Le drapeau survit pour SUPPRIMER le chip
   * « entonnoir » sur ces cartes (calendrier, richesse annuelle taxon…) : un chip y
   * mentirait sur un cross-filtre inopérant. Gaté par `filterable` (sans matière
   * territoriale, aucun filtre actionnable). Un cube statique qui DRILLE rétablit le
   * chip via `coexistChipWithHint`.
   */
  unfilteredHint?: boolean
  /**
   * ⭐ **UNIQUE prop d'état de pilule** (story backlog-pilule-etat-unique, D4) — décision DÉJÀ
   * PRISE par `pilulesEtat()` dans le binding : `'nonFiltre'` ⇒ la carte rend la pilule « Non
   * filtré » ; `null`/absent ⇒ rien.
   *
   * ⚠️ Elle REMPLACE le couple `readOnlyReason` + `grainSkipped` qui peignait à DEUX endroits :
   * la double pilule était donc EXPRIMABLE, et une garde de test n'aurait fait que la rendre
   * *interdite*. Une prop, un rendu ⇒ elle devient INEXPRIMABLE. C'est structurellement plus fort
   * qu'un test, et c'est ce qui rend le cas `funnelFraicheur` (double pilule PERMANENTE, sans
   * qu'aucun filtre soit posé) impossible à reproduire par un futur call-site.
   *
   * La carte ne fait que RENDRE : la RÈGLE (« un filtre utilisateur est actif ET cette carte ne le
   * reflète pas ») vit dans `pilulesEtat`, jamais ici, jamais dans `InfoPill`.
   */
  etatPilule?: EtatPilule | null
  /**
   * Cube STATIQUE qui DRILLE (story 18-15, §D) — `sankeyGroupesStatuts`/`bumpStatutsLR` posent
   * `unfilteredHint` EN DUR (leur matrice/série ne re-dérive jamais) MAIS exposent un axe de drill
   * RETIRABLE (`listeRouge`). Par défaut `unfilteredHint` SUPPRIME le chip (pas de chip menteur sur
   * une carte non re-dérivée). Avec ce flag, le badge est RÉTABLI : il signale « tu as drillé ici,
   * retire-le » même si la série ne re-dérive pas. Défaut `false`.
   */
  coexistChipWithHint?: boolean
  /**
   * Pastille « {année} : année partielle » (story 18-29, P16) — RENDU ADDITIF à côté du chip/hint.
   * Un NOMBRE ⇒ pastille `InfoPill` (icône `AlertTriangle`) affichée pour cette année ; `null`/absent
   * ⇒ aucune pastille. Ce composant ne fait que RENDRE : la DÉCISION (`showPartialYearPill`, whitelist
   * `YEAR_AXIS_REPS` + flag + année affichée) est calculée UNE FOIS en amont dans le moteur commun
   * `FicheCrossFilterBindingBase` (commun espèce ≡ taxon) — jamais ici, jamais dans `InfoPill`.
   * Identique au territoire ([ZoneDashboards.tsx:288]). `InfoPill` non modifié.
   */
  partialYear?: number | null
  /**
   * MODE DÉGRADÉ VOLUME (story 18-34, AC6) — la matière grain-ligne est SAUTÉE (`isGrainSkipped` :
   * `nb_obs ≥ seuil` + filtre user posé, sans override serveur) ⇒ la carte ne peut PAS re-dériver.
   * `true` ⇒ **le chip « entonnoir » est neutralisé** (pas de chip actif-mais-inerte). Défaut
   * `false`. Mutuellement informé par `isGrainSkipped` au binding.
   *
   * ⚠️ **NE PEINT PLUS RIEN** depuis `backlog-pilule-etat-unique` (D3/AC8) : la pilule est
   * désormais pilotée par la seule `etatPilule`. Ce drapeau reste dans la signature parce qu'il
   * n'est PAS une prop d'affichage — c'est un PRÉDICAT MÉTIER (« la matière grain-ligne est
   * absente ») qui gate `showBadge` ici, et `mapCdRefs` / `calendarUniverseSize` au binding. Le
   * supprimer serait un refactor de comportement déguisé en changement cosmétique : il passerait
   * la revue visuelle et casserait une carte trois semaines plus tard. On a débranché son
   * AFFICHAGE, pas sa logique.
   */
  grainSkipped?: boolean
  /**
   * Contrôle de drill rendu après le libellé du titre (story 18-64, AC5/AC6) — parité
   * TERRITOIRE (la pilule `useDrillBack` y vit au même endroit). Depuis backlog-smartphone-12
   * (D4), il est dans la LIGNE de titre et non plus dans le `<h3>` : à côté du titre au-delà de
   * 640 px, sous lui, dans la rangée, en dessous. Porte SOIT
   * la `<DrillPilule>` (un cran franchi), SOIT le libellé de niveau de départ au plancher
   * (« par groupe »…) — c'est le BINDING qui décide du contenu (la carte ne fait que le placer).
   * `undefined` ⇒ rien (toutes les cartes hors pilote drill restent visuellement inchangées).
   */
  drillPilule?: React.ReactNode
  /**
   * Slot OPAQUE d'actions de carte (story 19-2, ADR-19-09 « Touche ») — un `ReactNode` déjà
   * construit par le BINDING (menu `ChartExportButton` host-driven, story 19-10), placé à droite du titre après
   * les pastilles. La carte ne fait que le PLACER (présentation pure, comme `drillPilule`) : AUCUNE
   * logique de menu/capabilities ici (garde #3). Le nom est `actions` (jamais `host`/`capabilities`/
   * `target`) ; la carte n'importe ni `ChartHost`, ni `ficheChartHost`, ni de composant de menu.
   * `undefined` ⇒ rien (cartes sans menu inchangées).
   */
  actions?: React.ReactNode
  /**
   * Slot OPAQUE d'overlay PLEIN-CADRE de la zone graphe (story 19-7, ADR-19-11) — un `ReactNode`
   * déjà construit par le BINDING, rendu DANS le conteneur relatif de la zone graphe, APRÈS
   * `{children}` (miroir EXACT du territoire `ZoneDashboards` qui rend `{enhancedElement}` puis
   * le panneau info / `<ChartDataTable>` en `absolute inset-0` [l.397-443]). La carte ne fait que
   * le PLACER (présentation pure, comme `actions`/`drillPilule`) : AUCUNE logique de table/info/
   * capture ici (garde #3). Destiné aux panneaux `absolute inset-0` (vue tableau 19-8) — d'où le
   * conteneur `relative` (AC1). DISTINCT de `actions` (menu coin haut-droit de l'EN-TÊTE) :
   * `overlay` vit dans la zone graphe, jamais dans l'en-tête. `undefined` ⇒ rien (inchangé).
   */
  overlay?: React.ReactNode
  /**
   * `ref` vers le nœud DOM de la zone graphe live (story 19-7) — posé sur le conteneur relatif
   * (AC1), c.-à-d. l'élément qui ceint le DOM Nivo peint. MÊME nœud que `chartRef` côté territoire
   * ([ZoneDashboards.tsx:397]). Handle DOM destiné à la capture PNG DOM-live (19-10). Prop nommée
   * (jamais `forwardRef` imposé aux call-sites) alignée sur le `chartRef` territoire. Non fourni
   * par les call-sites fiche en 19-7 (le câblage = 19-10) ; `undefined` ⇒ rendu strictement inchangé.
   */
  chartZoneRef?: React.Ref<HTMLDivElement>
  /**
   * La sélection du graphique, écrite pour la visite guidée (story
   * `backlog-visites-13-retours-2026-10-29`, D13-8) : le filtre vit dans le store de fiche, qu'une
   * attente de visite ne peut pas observer ; elle attend cet attribut. Aucun comportement.
   */
  tourSelection?: string
  children: React.ReactNode
}

export default function FichePromotedChartCard({ statKey, title, filterable = true, unfilteredHint = false, etatPilule = null, coexistChipWithHint = false, partialYear = null, grainSkipped = false, drillPilule, actions, overlay, chartZoneRef, tourSelection, children }: FichePromotedChartCardProps) {
  // Hauteur DÉRIVÉE du territoire (patron override ?? territoire ?? filet {360,360}),
  // responsive {base,sm} — story prep-postepic16-2 (remplace l'ancien px PLAT).
  const heightStyle = chartHeightStyle(fichePromotedHeight(statKey), 'fh')
  // Résolution d'icône par FALLBACK natif→territoire (story prep-postepic16-10, écart 3 — SEAM),
  // désormais porté par `ficheVisuIconDefaut` (registry.ts) : une clé FICHE-NATIVE (Option B,
  // hors STATS_REGISTRY) résout son icône via FICHE_VISU_REGISTRY.
  // Story backlog-admin-parite-personnaliser-icone-titre (T5/AC17) — l'override admin
  // (`visu_config.icone`) passe EN TÊTE de cette cascade :
  //   override admin > promue territoire > native fiche.
  // Il ne pouvait pas être posé À L'INTÉRIEUR de `ficheVisuIconMeta` : pour une clé PROMUE,
  // le défaut territoire court-circuite ce fallback, donc l'override n'y serait jamais lu —
  // et les clés promues sont précisément la majorité de la fiche.
  // ⚠️ Deux garde-fous, tous deux issus de la revue adversariale de la story :
  //  1. un override NON RÉSOLUBLE (icône retirée de la whitelist, valeur écrite en psql —
  //     la LECTURE d'`admin_config` ne passe par aucun Zod) ne doit pas faire DISPARAÎTRE
  //     l'icône : on retombe sur le défaut, comme une absence d'override ;
  //  2. l'override ne porte QUE le nom d'icône ; la COULEUR reste celle du défaut. Sinon le
  //     geste « cliquer l'icône héritée pour la figer » (D21), présenté comme neutre,
  //     changerait la couleur de la carte publique sans que l'admin l'ait demandé.
  const iconDefaut = ficheVisuIconDefaut(statKey)
  const iconOverride = ficheVisuIconOverride(statKey)
  const iconName = (iconOverride?.icon && STAT_ICON_REGISTRY[iconOverride.icon] ? iconOverride.icon : undefined)
    ?? iconDefaut?.icon
  const iconMeta = iconName ? { icon: iconName, color: iconDefaut?.color } : undefined
  const Icon = iconMeta ? STAT_ICON_REGISTRY[iconMeta.icon] : undefined
  // Titre de carte : override `titre_alt` > titre reçu en prop (déjà `ficheVisuLabel(key)`,
  // qui porte lui-même l'override `label`). Résolu ICI, en un seul point, plutôt qu'aux ~40
  // call-sites qui passent `title` — même raison que le porteur de décoration (D16).
  const displayTitle = ficheVisuTitreAltOverride(statKey) ?? title

  // — Chip « entonnoir » par carte (story prep-postepic16-5, P7 ; cœur EXTRAIT story 18-15) —
  //   `<FicheChipBadge>` porte toute la logique (détails par axe réactif + libellés de la table
  //   unique des deux mondes + retrait GLOBAL ; la projection du VERBE de nature a été retirée
  //   par la story `backlog-popover-filtres…`, D6 — la nature reste dans le type, elle n'est plus
  //   dite), lit le store fiche isolé (AD1/CS4 : JAMAIS `useAppStore`) et rend `null`
  //   quand aucun axe n'est actif ⇒ parité display-only conservée (AC6).
  //
  // §D (story 18-15 ; étiquette d'honnêteté retirée 2026-06-21) — une carte non re-dérivée
  // (`unfilteredHint && filterable`) SUPPRIME le chip « entonnoir » (pas de chip menteur sur une
  // série qui ne re-dérive pas). Un cube STATIQUE qui DRILLE (`coexistChipWithHint`, sankey/bump)
  // rétablit le badge.
  // story 18-34 (AC6) — RÉCONCILIATION : `grainSkipped` (dégradé volume, pas de re-dérivation
  // possible) NEUTRALISE le chip « entonnoir » — pas de chip actif-mais-inerte. Sinon, 18-15.
  // ⚠️ story backlog-pilule-etat-unique (D3/AC10) — la ligne `showBadge` ci-dessous est
  // STRICTEMENT INCHANGÉE : `grainSkipped` a perdu son rôle d'AFFICHAGE de pilule, jamais son
  // rôle de prédicat métier. Ne pas la « simplifier » en la branchant sur `etatPilule` : la
  // pilule est désormais gardée par « filtre utilisateur actif », le chip ne l'est pas — les
  // fusionner rétablirait un chip menteur sur une carte inerte au premier taxon dense sans filtre.
  const nonRedrivable = unfilteredHint && filterable
  const showBadge = !grainSkipped && (!nonRedrivable || coexistChipWithHint)

  // Story backlog-smartphone-8 (D8-1, T5) : la carte est HÔTE du calque de sa stat, en miroir de
  // `ChartCard` territoire : la racine porte le marqueur de stat (P7-4), la zone graphe reçoit le
  // calque. ⛔ La largeur n'est PAS lue ici : `ChartExportButton` (slot `actions`) et l'entonnoir
  // décident seuls d'y ouvrir (D8-2, R-1). L'état d'ouverture de PAGE du binding (`openInfoKey`,
  // F6) reste celui de l'ordinateur.
  const calque = useStatCalque()
  const { refZone } = calque
  const refZoneGraphe = React.useCallback((el: HTMLDivElement | null) => {
    refZone(el)
    if (typeof chartZoneRef === 'function') chartZoneRef(el)
    else if (chartZoneRef) (chartZoneRef as React.MutableRefObject<HTMLDivElement | null>).current = el
  }, [refZone, chartZoneRef])

  return (
    <StatCalqueContexte.Provider value={calque.valeur}>
    {/* prep-postepic17-4 (AC1) — `fiche-coordinated-transition` : token de durée/easing
        UNIQUE partagé par toutes les surfaces re-dérivées (pas de magie par composant).
        story 18-65 — `data-testid="fiche-card-{statKey}"` sur la carte ENTIÈRE (titre + chart) : la
        pilule de drill vit dans le `<h3>`, SŒUR (pas enfant) du conteneur `fiche-chart-{statKey}` ;
        ce testid permet de scoper les assertions E2E de pilule/jauge/libellé PAR carte (7 cartes en
        portent une — sans scope, les sélecteurs globaux résolvent en multi-match). Additif, neutre. */}
    {/* backlog-smartphone-12 (D1) — `data-cadre-stat` : sous 640 px, la règle de `globals.css`
        retire l'habillage de verre et porte la carte à 8 px du bord de l'écran. Le nœud reste. */}
    <div data-testid={`fiche-card-${statKey}`} data-tour={statKey === 'phenologie' ? 'fiche.pheno' : statKey === 'listesRouges' ? 'fiche.listes-rouges' : undefined} data-tour-selection={tourSelection} {...calque.propsRacine} className="modern-card p-4 h-full flex flex-col fiche-coordinated-transition" data-cadre-stat>
      {/* En-tête parité TERRITOIRE (ZoneDashboards l.147/270) : titre à gauche, chip à droite
          (`justify-between`). Icône lucide + text-gradient — « exposition, pas tableur » (A.1/A.9).
          Le titre s'ajoute AU-DESSUS du chart : la carte est naturellement plus haute, le chart
          reste à taille territoire (invariant chart ≠ carte — ce surplus titre n'est PAS un override). */}
      {/* story 28-1.3 — `flex-wrap` : l'en-tête PEUT passer à la ligne, et c'est le seul remède
          au débordement mesuré (M15 : 399,1 px réclamés pour 310 disponibles à 390, soit 9 px
          HORS VIEWPORT). Ses deux enfants sont incompressibles — le groupe droit est `shrink-0`
          (voir juste dessous) et le `h3` garde sa taille minimale automatique —, donc sans
          retour à la ligne rien ne peut céder. Parité TERRITOIRE `ZoneDashboards.tsx:252,268`,
          qui empile son en-tête sous `sm` ET laisse son groupe droit passer à la ligne : la
          fiche en était un fork non déclaré (le commentaire ci-dessus n'affirmait la parité que
          sur la COMPOSITION, jamais sur le comportement à l'étroit).
          ⛔ PAS de `min-w-0` sur le `h3` : `min-w-0` et `flex-wrap` sont ANTAGONISTES (mesuré en
          28-1.2/F3 — le premier annule le second), et il est ici INUTILE, le `h3` se repliant déjà
          sur ses espaces (min-content mesuré à 183 px pour 280 disponibles à 360).
          ⛔ Pas de `sm:flex-row`/`flex-col` comme le territoire : empiler TOUJOURS coûterait une
          hauteur d'en-tête à chacune des 19 cartes de la fiche taxon supra ; `flex-wrap` ne la
          coûte qu'aux cartes qui débordent réellement. Cliquet : `FichePromotedChartCard.test.tsx`.

          backlog-smartphone-12 (D3, D4, D5) — sous 640 px, les classes `max-sm:` et la règle
          `[data-entete-stat]` de `globals.css` recomposent CE MÊME arbre : la ligne de titre et le
          groupe droit passent en `display: contents`, le titre et le menu ⋯ tiennent la première
          ligne (`-order-2`, `-order-1`), et la rangée (drill, pastilles, entonnoir) passe dessous,
          retirée à 20 px (`pl-3` de l'en-tête, `-ml-3` du titre). Le saut de ligne n'existe que si
          un membre est rendu. Au-delà de 640, aucune de ces classes ne joue : même rendu qu'avant.
          ⛔ Pas de second rendu du drill ni de lecture de largeur en JS : un bouton en double casse
          les sélecteurs stricts des E2E, et les importeurs de seuil sont figés (G10). */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 max-sm:justify-start max-sm:gap-x-2 max-sm:gap-y-1 max-sm:pl-3" data-entete-stat>
        {/* La LIGNE DE TITRE : le `h3` et le contrôle de drill. Le drill en est sorti (il était
            dans le `h3`, 18-64) pour pouvoir passer sous le titre sur téléphone ; au-delà, cette
            ligne le garde exactement à la même place, juste après le titre. */}
        <div className="flex items-center gap-2 max-sm:contents">
          <h3 className="text-lg sm:text-xl font-bold flex items-center gap-2 max-sm:-order-2 max-sm:flex-1 max-sm:-ml-3">
            {Icon && <Icon size={20} color={iconMeta?.color ?? 'var(--color-accent)'} aria-hidden="true" />}
            <span className="text-gradient">{displayTitle}</span>
          </h3>
          <span data-saut-rangee aria-hidden="true" className="hidden" />
          {/* story 18-64 — contrôle de drill (pilule mono-cran OU libellé de départ), parité
              territoire (`ZoneDashboards`). Monté par le binding, pas par la présentation. */}
          {drillPilule}
        </div>
        {/* story 28-1.3 (D2) — ⛔ `shrink-0` CONSERVÉ, et ne doit ni être retiré ni doublé d'un
            `flex-wrap`. Le retirer laisserait le groupe se comprimer quand le titre est long, et
            ses membres portent `whitespace-nowrap` (`InfoPill.tsx:37`) : ils déborderaient À
            L'INTÉRIEUR du groupe, c'est-à-dire hors de la carte, SANS que le conteneur passe à la
            ligne — un débordement remplacé par un autre, moins visible. Un `flex-wrap` posé ICI
            serait par ailleurs inerte (un `shrink-0` garde sa taille max-content) : une classe qui
            ne fait rien est pire qu'absente, elle se lit comme une protection. */}
        <div className="flex items-center gap-2 shrink-0 max-sm:contents" data-groupe-stat>
          {/* story 18-29 (P16) — pastille « année partielle » (charts à axe année, flag admin coché +
              année en cours affichée). Source unique de style `InfoPill` (icône AlertTriangle),
              IDENTIQUE au territoire (ZoneDashboards l.288). Décision calculée en amont (moteur commun). */}
          {partialYear != null && (
            <InfoPill
              icon={AlertTriangle}
              label={`${partialYear} : année partielle`}
              title={`Inclut ${partialYear} (année en cours, données partielles)`}
            />
          )}
          {/* story backlog-pilule-etat-unique (D4/AC8) — SITE DE RENDU UNIQUE de la pilule d'état.
              La décision est prise en amont par `pilulesEtat()` (binding) : la carte ne connaît ni
              le seuil, ni l'opt-in, ni l'état des filtres. Deux pilules ne sont pas « interdites » :
              elles sont INEXPRIMABLES. ⚠️ NE JAMAIS rajouter un second `&&` de pilule ici — c'est
              exactement ce qui a produit la double pilule permanente de `funnelFraicheur`.
              L'`ariaLabel` porte le sens complet même quand le libellé visible est masqué < sm. */}
          {etatPilule === 'nonFiltre' && <LectureSeulePill testId={`non-filtre-${statKey}`} />}
          {showBadge && <FicheChipBadge statKey={statKey} filterable={filterable} />}
          {/* story 19-2 (ADR-19-09 « Touche ») — slot OPAQUE d'actions (menu Info/Plein écran monté
              par le binding), après les pastilles. `ml-auto shrink-0` : poussé à droite, jamais
              compressé. Vit dans l'EN-TÊTE (`shrink-0`), pas dans la zone chart → invariant hauteur
              `--fh-*` préservé (régression 16-11). */}
          {actions && <span className="ml-auto shrink-0 max-sm:-order-1" data-menu-stat>{actions}</span>}
        </div>
      </div>
      <DashboardErrorBoundary statKey={`fiche.promoted.${statKey}`}>
        {/* HAUTEUR DÉFINIE OBLIGATOIRE (voir INVARIANT en tête) — `shrink-0` empêche que le flex
            parent écrase la hauteur ; jamais de `flex-1`/`min-h-0` ici (collapse Responsive*).
            Px portés par variables CSS (Tailwind-safe) — voir FICHE_HEIGHT_CLASS.
            story 19-7 — conteneur RELATIF (via FICHE_HEIGHT_CLASS, SANS `z-10` — voir le pourquoi
            sur la constante) ceignant la SEULE zone graphe :
            (1) `chartZoneRef` = handle DOM du graphe live (capture PNG 19-10), même nœud que
            `chartRef` territoire ; (2) `{overlay}` rendu APRÈS `{children}` = panneau plein-cadre
            `absolute inset-0` (vue tableau 19-8). Topologie miroir `ZoneDashboards` [l.397-443].
            L'en-tête `<h3>` reste SŒUR (hors ce relatif) → un overlay ne recouvre jamais le titre. */}
        <div ref={refZoneGraphe} {...calque.propsZone} style={heightStyle} className={`${FICHE_HEIGHT_CLASS} ${PLANCHER_CALQUE}`} data-testid={`fiche-chart-${statKey}`}>
          {/* story 28-2.2 (R4) — LARGEUR NATURELLE : sous le plancher déclaré par la clé, le
              graphique se rend à sa taille et la zone DÉFILE, au lieu d'être écrasé dans les
              310 px de la carte à 390. L'activation est par la MESURE (`clientWidth < minWidth`,
              28-1.4/D5), jamais par une classe de gabarit. Sans plancher, le conteneur est
              TOTALEMENT transparent (`return <>{children}</>`) : aucun div, aucune classe.

              ⛔ **La valeur vient du RÉSOLVEUR `ficheStatMobileMinWidth`, JAMAIS de
              `STATS_REGISTRY.find((s) => s.key === statKey)?.mobileMinWidth`.** Ce second geste
              est celui qu'écrivent les DEUX call-sites territoire (`ZoneDashboards`,
              `ComparisonStatsGrid`) — il y est correct, ils rendent des entrées de
              `STATS_REGISTRY` —, il est donc ce que le copier-coller produit ici. Et il rendrait
              `undefined` pour les 10 clés de `FICHE_MOBILE_MIN_WIDTH` (`phenologie`, `groupes`,
              `statutsReglementaires`, `fiche.accumulationObs`…) : elles se compriment comme avant,
              la page se rend, `tsc` passe, et AUCUN test ne rougit. Échec parfaitement muet, qui
              annule 10 décisions de la story 28-2.1.
              ⚠️ **`decouvertesAnnuelles` a QUITTÉ cette liste d'exemples le 2026-09-07** (28-2.5) :
              elle porte désormais un plancher CÔTÉ TERRITOIRE, donc le geste fautif lui rendrait
              550 et non `undefined`. La citer ici enseignait l'inverse de ce que ce rideau garde —
              relevé en revue adverse. Une clé n'illustre l'échec muet que tant qu'elle vit dans la
              table fiche SEULE. Deux rideaux le
              gardent — `mobileScrollContainerCablage.test.ts` (texte) et l'E2E sur `phenologie`
              (comportement) — parce qu'aucun des deux seul ne suffit.

              ⛔ **`{overlay}` reste DEHORS, frère du conteneur.** C'est un panneau plein cadre
              `absolute inset-0` (vue tableau 19-8) dont l'ancêtre de positionnement doit rester
              cette zone.
              ⚠️ **Correction d'un motif FAUX écrit ici le 2026-09-06** (revue adverse) : il était
              dit que l'overlay « se positionnerait contre le SCROLLER et défilerait avec le
              graphique ». Les deux moitiés sont fausses, et vérifiables par lecture. Le scroller
              est `position: static` — il n'est jamais bloc conteneur d'un `absolute` ; seule la
              racine du conteneur est `relative`, et elle a exactement la même boîte que cette
              zone. Un `absolute` dont le bloc conteneur est un ANCÊTRE du scroller n'est ni
              décalé par le défilement ni clippé par son `overflow`. Placé dedans, l'overlay
              rendrait donc **au pixel près au même endroit**. (Depuis backlog-smartphone-12, la
              racine est une boîte mesurée sans `relative`, et c'est son enfant qui l'est.)
              ⛔ **La décision « dehors » reste néanmoins la bonne**, pour les raisons qui sont
              vraies : l'overlay n'hérite pas du `min-width` de la piste (dedans, il mesurerait
              700 px au lieu de la boîte), il reste hors du `overflow-y-clip`, et son
              positionnement ne dépend pas d'un `relative` qui vit dans un AUTRE composant.
              ⚠️ Le mécanisme inventé vaut d'être noté plutôt qu'effacé : dans ce dépôt les
              commentaires sont la mémoire des décisions, et raisonner sur un modèle faux coûte
              plus cher que l'absence de commentaire.

              ⛔ **Aucun `syncGroup`.** Son unique appelant est `ComparisonStatsGrid`, où il fait
              défiler ENSEMBLE deux graphiques comparant deux territoires. La fiche n'a pas de
              paires : lui en donner un fabriquerait un registre global que rien ne consommerait.

              ⚠️ Invariant hauteur 16-11 (voir `FICHE_HEIGHT_CLASS` ci-dessus) : les quatre `div`
              du conteneur sont `h-full`, la chaîne tient. ⛔ Ne JAMAIS y poser `flex-1` ni
              `min-h-0` — les `Responsive*` Nivo se rendraient dans 0 px, cartes BLANCHES. */}
          <MobileScrollContainer minWidth={ficheStatMobileMinWidth(statKey)}>
            {children}
          </MobileScrollContainer>
          {overlay}
        </div>
      </DashboardErrorBoundary>
    </div>
    </StatCalqueContexte.Provider>
  )
}
