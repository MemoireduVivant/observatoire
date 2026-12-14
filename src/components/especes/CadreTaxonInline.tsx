// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `CadreTaxonInline` — le « cadre 2 » de l'arbre du vivant en mode Tableau (story 26-12,
 * ADR-26-13, option « C »). Il rend, **à côté** de l'arbre, ce qu'on vient d'y trouver.
 *
 * ⛔⛔ **CONDITION D'ARRÊT LOCALE — la liste des blocs est FERMÉE à SIX, et elle est ici.**
 * Dans l'ORDRE DE DÉCOUVERTE (story `backlog-cadre-2`, AC-A1) : *qui c'est · à quoi ça
 * ressemble · d'où ça vient · combien il y en a · ce que ça vaut · lesquelles*.
 *   1. identité (FR + latin + rang + lien fiche)   4. KPI (4 cartes)
 *   2. carrousel de photos, pleine largeur         5. statuts de conservation
 *   3. « Apparu en… » + À propos (Wikipédia)       6. liste d'espèces descendantes
 * ⚠️ **SIX ici, SIX dans les citations de 26-12 ci-dessous, et ce n'est PAS le même six** : la
 * citation compte les blocs d'AVANT le réagencement d'AC-A1 (qui a fusionné « identité » et
 * « À propos » en un seul rendu, `PanneauDescription` + son slot), la liste ci-dessus compte
 * ceux d'aujourd'hui, statuts inclus. Le compteur suit la liste, jamais la citation — un
 * garde-fou dont le nombre ne correspond pas à sa propre énumération autorise le bloc de trop
 * en donnant l'impression du contraire.
 *
 * ⚠️ **Le bloc 5 est entré par la porte prévue, et c'est le seul précédent à retenir.** La
 * version d'origine écrivait : « la 7ᵉ demande de bloc arrivera — c'est certain […] elle se
 * tranche en cadrage, pas dans ce fichier ». Elle est arrivée, elle a été tranchée en cadrage
 * (cadrage du 2026-08-06 → story `backlog-cadre-statuts-b`, arbitrée sur trois tours avec
 * mesures en base), et elle monte les composants de fiche **existants** — `BlocStatutsEspece`
 * (S3) et `BlocRepartitionLr` (S4) — sans en créer aucun (AC-N1). La suivante repasse par le
 * même chemin : rouvrir la liste ci-dessus, pas ajouter un `&&` de plus.
 *
 * Pas de carte, pas de chart, pas de cube structure, pas de bandeau `statutsAgreges`, pas de
 * `donneesLimitees`, pas de tracking, pas d'export. ⚠️ **Le « pas de pourcentage » de 26-12 a
 * été REFORMULÉ, pas supprimé** (story `backlog-cadre-statuts-a`, D9) : un ratio est admis
 * **à condition de se dénoncer** — d'où la `LectureSeulePill` inconditionnelle du bloc 5 en
 * mode taxon. L'écran filtre, le cadre non ; un ratio muet y serait indistinguable d'un ratio
 * filtré.
 *
 * ⛔⛔ **CONDITION D'ARRÊT DU MODE ESPÈCE** (story `backlog-cadre-2`, 2026-07-29) —
 * verbatim, parce que c'est ici qu'elle sera relue :
 *
 * > **Le mode espèce rend les mêmes SIX blocs que le mode taxon, dans le même ordre.** Deux
 * > écarts, et deux seulement, tous deux déjà en production : le bloc KPI monte le composant
 * > **sœur** du grain espèce (`EspeceKpiCards`, 4 cartes existantes) ; la liste d'espèces
 * > descendantes **n'existe pas** pour une feuille. Aucun bloc, filtre ou interaction propre à
 * > l'espèce ne s'ajoute ici. La demande suivante sera forcément « ajoutez X aux **deux**
 * > modes » — et ça repasse par le cadrage des six blocs, pas par cette story. **Le mode
 * > espèce est un redirecteur de grain sur un rendu déjà fermé, pas une seconde surface à
 * > enrichir.**
 *
 * (Le fil d'Ariane d'une ligne n'est pas un 7ᵉ bloc : c'est le **chemin de retour** du mode
 * espèce — AC-B4/B5 — et il n'est rendu que là, cf. `FilAriane` plus bas.)
 *
 * ⚠️ **Composant de CÂBLAGE, pas de présentation.** Les six blocs existent tous en production
 * et sont prop-driven purs : il compose, il ne dessine pas. Toute ligne qui *présenterait*
 * quelque chose de neuf est le signe qu'on a quitté le périmètre (ADR-26-13 : « le travail se
 * réduit à un conteneur split + le câblage d'un hook »).
 *
 * ⚠️ **Il vit ICI et pas dans `EspecesPageClient`** (D2) — décision contre-intuitive qui décide
 * du coût réseau de la page. `EspecesPageClient` est monté quelle que soit la représentation :
 * si les hooks y étaient appelés, **chaque clic de nœud** déclencherait 2 fetch en Rayonnement,
 * en Empilement, en Mosaïque, en Galaxie… pour un cadre 2 qui **n'y existe pas**. Or le clic de
 * nœud est le geste le plus fréquent de l'écran. Créer l'élément JSX n'exécute aucun hook ; seul
 * son RENDU le fait — et le host ne le rend qu'en mode Tableau. Corollaire gratuit : quitter le
 * mode Tableau **démonte** ce composant ⇒ `AbortController` déclenché, requêtes en vol annulées.
 *
 * ⚠️ **Lecture seule du store, via `activeNode` uniquement** : le nœud actif est la source de
 * vérité UNIQUE (patron prep-postepic10-9). Aucun état parallèle « dernier taxon vu », aucune
 * écriture (contexte de lecture isolé, cohérent Epic 8/9).
 */

import React, { useEffect, useMemo, useRef } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useTaxonPanelData } from '@/hooks/useTaxonPanelData'
import { useEspecePanelData } from '@/hooks/useEspecePanelData'
import { useFicheImages } from '@/hooks/useFicheImages'
import type { MediaTarget } from '@/hooks/useTaxonMedia'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { taxonPathFromActiveNode } from '@/lib/taxonPath'
import PanneauDescription from './PanneauDescription'
import FicheImagesContent from './FicheImagesContent'
import EspeceKpiCards, { TaxonKpiCards } from '@/components/fiche-taxon/sections/EspeceKpiCards'
import { TaxonEspecesTable } from '@/components/fiche-taxon/sections/TaxonEspecesTable'
// ⛔ **Les composants de FICHE, jamais des copies** (AC-N1). La doctrine du 2026-06-30 (parité
// stricte + code partagé, « improve once, benefit both ») a déjà coûté la suppression de
// `FicheChartActions`/`FicheChartExportCard`. Un `CadreStatutsBar` serait le signal qu'on s'est
// trompé de story.
import { BlocStatutsEspece } from '@/components/fiche-taxon/sections/BlocStatutsEspece'
import BlocRepartitionLr from '@/components/fiche-taxon/sections/BlocRepartitionLr'
import LectureSeulePill from '@/components/fiche-taxon/sections/LectureSeulePill'
import { construireRepartitionLr } from '@/lib/statutsRepartition'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { translateTaxonLabel } from '@/utils/formatters'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import { isTaxonRangSupra, RANG_LIBELLE, type TaxonRangSupra } from '@/lib/taxonRang'
import type { ActiveNode } from '@/store/slices/types'
import { PastillesSousEspeces, pastillesDepuisCatalogue } from '@/components/fiche-taxon/sections/PastillesSousEspeces'
import { useSousEspeces } from '@/hooks/useSousEspeces'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { RegionRef } from '@/lib/especeStatuts'
import type { ResolvedStatutsConfig } from '@/lib/statutsConfig'
import type { DefinitionPatrimoniale } from '@/lib/patrimoniale'

/**
 * ⛔⛔ **LA PILULE « Toutes zones · toutes périodes » A ÉTÉ RETIRÉE — ne pas la remettre.**
 * (story `backlog-cadre-2`, D4 — décision du porteur, prise CONTRE l'avis de la revue,
 * consignée et non re-plaidée : *« on comprend bien que c'est une vue globale »*.)
 *
 * ⚠️ **L'ÉCART QU'ELLE NOMMAIT, LUI, EXISTE TOUJOURS.** L'écran est **filtrant** (cliquer
 * *Aves* pose `selectedClasse`, ce qui restreint la liste de la colonne de droite ET les KPI
 * d'en-tête) ; les routes taxon, elles, sont **absolues**. La colonne de droite peut donc
 * afficher 180 espèces pendant que le cadre 2 en affiche 604. Si cela remonte un jour comme
 * un « bug de comptage », le correctif est de **re-nommer** l'écart (une pilule), **jamais**
 * d'étendre les routes aux filtres : ça voudrait dire contourner les VMs cold-first et
 * re-prouver la parité — ADR-26-13, *« 2 j deviennent 10 j »*.
 *
 * ❌ **AC-A5, AC négatif** : aucun pourcentage, aucun ratio, aucune formulation relative n'est
 * ajouté « pour compenser » le retrait. Dans un écran filtrant, un ratio à dénominateur fixe
 * est indistinguable d'un ratio filtré — et calculé naïvement il vaudrait `100 %`, en silence.
 * La prop `chip` de `TaxonKpiCards`/`EspeceKpiCards`/`TaxonEspecesTable` **existe toujours**
 * (elle sert les fiches routées) ; le cadre a simplement cessé de la passer.
 */

/**
 * Squelettes qui **réservent la hauteur cible** (anti-reflow, patron D7 de 13-5) — jamais
 * l'état vide tant que ça charge : un cadre qui affiche « aucune espèce » puis se remplit ment
 * pendant une seconde, et le saut de layout se paie sur l'ascenseur du cadre 2.
 */
function BlocSkeleton({ className, label }: { className: string; label: string }) {
  return (
    <div className={className} role="status" aria-busy="true" aria-label={label}>
      <div className="h-full w-full animate-pulse rounded-xl bg-gray-100" />
    </div>
  )
}

/** Message d'erreur BORNÉ au bloc concerné (AC-12h) — les blocs 100 % client restent rendus. */
function BlocErreur({ message }: { message: string }) {
  return (
    <p role="status" className="modern-card p-4 text-sm italic text-gray-500">
      {message}
    </p>
  )
}

/** Invite — aucun nœud regardé du tout (repos). */
function Invite() {
  return (
    <div className="modern-card p-6" data-testid="cadre-taxon-invite">
      <p aria-live="polite" className="text-sm text-muted-text italic text-center px-2">
        Sélectionnez un groupe dans la liste de gauche
        <br />
        ou une espèce dans celle de droite pour afficher sa fiche.
      </p>
    </div>
  )
}

/**
 * **SOURCE UNIQUE du prédicat « le cadre 2 rend-il du contenu ? »** (26-12, correctif de revue ;
 * élargi au mode espèce par la story `backlog-cadre-2`, D2).
 *
 * ⚠️ **Ce prédicat fait DEUX jobs, et c'est exprès qu'il n'en fait qu'un seul nom.** Il gate le
 * rendu du cadre **et** le retrait de l'instance sidebar du panneau « À propos » dans
 * `EspecesPageClient` (D7 de 26-12, anti-doublon). Le scinder en `cadreRendContenu` /
 * `cadreSupplanteAproposSidebar` donnerait **deux noms pour une seule vérité** : la trappe
 * « divergence muette » de 26-12, à l'envers. Le retrait D7 retire un DOUBLON — or le doublon
 * existe exactement quand le cadre rend `PanneauDescription`, ni plus ni moins.
 *
 * ⚠️ **Il était `cadreRendPanneauApropos` et supra-only jusqu'à la story `backlog-cadre-2`.**
 * Le mode espèce fait rendre `PanneauDescription` par le cadre **aussi** pour une espèce ⇒ le
 * doublon existe désormais pour l'espèce, donc le prédicat doit devenir vrai dans les deux cas,
 * sur les **deux** call-sites, dans le même commit. Aucun alias sur l'ancien nom : ce serait le
 * troisième plancher que 26-12 interdit précisément.
 */
export function cadreRendContenu(node: ActiveNode | null): boolean {
  return node !== null
}

/**
 * Le bloc « liste d'espèces descendantes » n'a **aucun sens sur une feuille** — c'est le SEUL
 * prédicat neuf de la story (AC-B2), et le second des deux écarts autorisés par la condition
 * d'arrêt du mode espèce.
 *
 * ⛔ « Rien ne la remplace » fait partie de l'AC : pas de « 0 espèce », pas de bloc vide, pas
 * de liste des espèces *sœurs* — ce serait un 7ᵉ bloc déguisé.
 */
/**
 * ⚠️ **Type-guard, et pas `boolean`** (correctif de code-review) : le composant dérivait plus
 * bas `const supra = node !== null && node.rang !== 'espece' ? node : null` — le corps de cette
 * fonction, RÉÉCRIT À LA MAIN dix lignes sous sa propre source unique. C'est la « divergence
 * MUETTE » que D2 nomme, en miniature : le jour où ce prédicat exclut un rang de plus, le bloc 5
 * disparaîtrait de l'écran pendant que `supra` resterait non-null ⇒ `useTaxonPanelData`
 * continuerait d'appeler `/especes` pour une liste que personne ne rend. Une seule fonction,
 * consommée aux DEUX endroits.
 */
export function cadreRendListeEspeces(node: ActiveNode | null): node is NodeSupra {
  return node !== null && node.rang !== 'espece'
}

/** La branche supra d'`ActiveNode` — celle dont les routes taxon savent parler. */
type NodeSupra = Extract<ActiveNode, { rang: TaxonRangSupra }>
/** La branche espèce d'`ActiveNode` — celle dont les routes espèce savent parler. */
type NodeEspece = Extract<ActiveNode, { rang: 'espece' }>

/**
 * Fil d'Ariane d'UNE ligne — le **chemin de retour** du mode espèce (AC-B4/B5).
 *
 * ⚠️ **C'est de l'ASCENDANCE, jamais de l'historique** (D5). Le libellé est « ← Salamandridés »
 * (le taxon parent), **jamais « Retour »** : ce n'est pas d'où l'on vient, c'est un cran
 * au-dessus dans l'arbre. Une espèce atteinte par la **recherche** affiche donc un parent où
 * l'utilisateur n'est jamais allé — **comportement voulu**, honnête et déterministe : un
 * historique serait invérifiable et dépendrait du chemin.
 *
 * ⚠️ **Ascendance indisponible ⇒ AUCUN fil d'Ariane**, aucun repli inventé (AC-B4), le reste du
 * cadre rend normalement. Précédent exact : `cdRef == null` ⇒ hooks au repos, blocs masqués,
 * *« jamais un `0` ni un cadre vide »*.
 *
 * ⚠️ **Le clic appelle `onPinTaxon` — le cadre reste en LECTURE SEULE**, c'est la page qui
 * écrit le store. Aucun `focusNode` en store : l'ancre est **dérivable** du nœud actif, et la
 * dédoubler recréerait l'état parallèle interdit par prep-postepic10-9.
 */
function FilAriane({
  node,
  catalogue,
  onPinTaxon,
}: {
  node: ActiveNode
  catalogue: readonly EspeceCatalogue[]
  onPinTaxon?: (sel: { rang: TaxonRangSupra; cdRef: number | null; nom: string }) => void
}) {
  const parent = useMemo(() => {
    const segments = taxonPathFromActiveNode(node, catalogue)
    // Le dernier segment SUPRA non-courant EXPLOITABLE = le parent immédiat.
    // `taxonPathFromActiveNode` saute déjà les rangs au nom vide (« bucket Inconnu ») : on
    // hérite de ce filtrage.
    // ⚠️ **`cdRef == null` est écarté au même titre qu'un nom vide** (correctif de code-review).
    // `EspeceCatalogue.cd_ref_{rang}` est `number | null` **ligne par ligne** — ce n'est pas le
    // seul cas tenant « catalogue sans les colonnes » d'AC-B4, c'est une condition ORDINAIRE.
    // Un parent sans `cd_ref` reste cliquable mais ramène à `activeNode.cdRef === null`, donc à
    // un cadre AMPUTÉ (ni KPI, ni carrousel, ni liste) sans le moindre signal : un chemin de
    // retour qui dégrade l'écran est pire que pas de chemin de retour (AC-B5). On remonte donc
    // au premier ancêtre réellement navigable, et à défaut on ne rend AUCUN fil (AC-B4).
    for (let i = segments.length - 1; i >= 0; i--) {
      const s = segments[i]
      if (!s.isCurrent && isTaxonRangSupra(s.rang) && s.cdRef != null) {
        return { rang: s.rang, nom: s.nom, cdRef: s.cdRef }
      }
    }
    return null
  }, [node, catalogue])

  if (!parent || !onPinTaxon) return null

  return (
    <nav aria-label="Remonter dans la classification" data-testid="cadre-fil-ariane">
      <button
        type="button"
        onClick={() => onPinTaxon({ rang: parent.rang, cdRef: parent.cdRef, nom: parent.nom })}
        title={`${RANG_LIBELLE[parent.rang]} — ${parent.nom}`}
        className="inline-flex items-center gap-1 text-sm font-semibold rounded px-1 py-0.5 hover:underline focus-visible:outline-2 focus-visible:outline-offset-1"
        style={{ color: 'var(--color-accent-ink-site)' }}
      >
        <ArrowLeft size={14} aria-hidden="true" />
        {translateTaxonLabel(parent.nom)}
      </button>
    </nav>
  )
}

/**
 * Remonte au premier ancêtre DÉFILANT (AC-B6, T9). Le scroller du cadre 2 n'appartient pas à ce
 * composant : il est posé par `RepresentationHost` (`role="region"` + `overflow-y-auto`), qui
 * porte aussi le `tabIndex` qui va avec. On le RETROUVE plutôt que de le nommer : coder en dur
 * son `data-testid` ici ferait de la chaîne un contrat implicite entre deux fichiers, cassable
 * en silence par un renommage côté host.
 */
function scrollerAncetre(el: HTMLElement | null): HTMLElement | null {
  let cur = el?.parentElement ?? null
  while (cur) {
    const oy = getComputedStyle(cur).overflowY
    // ⚠️ **`overflowY` seul ne suffit PAS à élire un scroller** (correctif de code-review) : en
    // CSS, dès que l'un des deux axes vaut autre chose que `visible`, l'autre CALCULE en `auto`.
    // Un simple wrapper `overflow-x-auto` (barre d'onglets, tableau large) intercalé entre le
    // cadre et le host serait donc élu, et le `scrollTo({top:0})` y serait un no-op silencieux
    // pendant que le vrai scroller reste où il était. Le débordement vertical effectif tranche.
    if ((oy === 'auto' || oy === 'scroll') && cur.scrollHeight > cur.clientHeight) return cur
    cur = cur.parentElement
  }
  return null
}

export interface CadreTaxonInlineProps {
  /** Nœud actif du store (source de vérité UNIQUE). `null` ⇒ invite, aucun fetch. */
  node: ActiveNode | null
  /** Catalogue global — alimente la lignée du panneau « À propos ». */
  catalogue: readonly EspeceCatalogue[]
  /** Épingle un ancêtre cliqué dans le mini-fil d'héritage du panneau. */
  onPinTaxon?: (sel: { rang: TaxonRangSupra; cdRef: number | null; nom: string }) => void
  /** Href de retour propagé aux liens fiche (`?from=`). Défaut `/especes`. */
  fromHref?: string
  /**
   * Ce que le tenant a choisi de MONTRER des statuts (story `backlog-statuts-s6`, réglages (c)
   * et (d)), résolu SERVEUR par `/especes/page.tsx`. Absent ⇒ tout est visible (statu quo).
   *
   * ⚠️ **Un maillon coupé laisse la page NORMALE et le réglage inerte** : une famille masquée
   * par l'admin disparaîtrait de la fiche et resterait dans le cadre, sans erreur ni test rouge.
   * Motif exact du câblage `maxZooms` (26-15) — verrouillé ici par `cadreStatutsCablage.test.ts`.
   */
  statutsConfig?: ResolvedStatutsConfig
  /** Région de référence du tenant (SSR-hint) — sans elle, la LRR du tenant se classe comme
   *  celle d'une AUTRE région. Défaut neutre : aucune priorisation régionale. */
  regionRef?: RegionRef
  /**
   * Définition patrimoniale RÉSOLUE de l'instance (story
   * `backlog-patrimoniale-definition-instance`), la même que celle du raccourci « Patrimoniales »
   * (`parametresRaccourcis.patrimoniale`) : la case « Patrimoniales seulement » de la liste
   * d'espèces et la pastille de l'accueil ne peuvent pas diverger. ⚠️ Requise, sans défaut.
   */
  definitionPatrimoniale: DefinitionPatrimoniale
}

export default function CadreTaxonInline({
  node,
  catalogue,
  onPinTaxon,
  fromHref = '/especes',
  statutsConfig,
  regionRef,
  definitionPatrimoniale,
}: CadreTaxonInlineProps) {
  // ⚠️ **Un redirecteur de GRAIN, pas deux surfaces.** Le nœud actif est soit un taxon supra
  // (routes `/api/taxons/…`), soit une espèce (routes `/api/especes/…`). Les deux branches
  // alimentent le MÊME arbre JSX plus bas — jamais deux rendus concurrents, qui divergeraient
  // à la première retouche apportée à un seul d'entre eux.
  // ⚠️ `cadreRendListeEspeces` et non un test réécrit : UNE seule définition de « ce nœud est un
  // supra » pour le fetch ET pour le rendu du bloc 5 (D2, correctif de code-review).
  const supra: NodeSupra | null = cadreRendListeEspeces(node) ? node : null
  const espece: NodeEspece | null = node !== null && node.rang === 'espece' ? node : null

  const rang: TaxonRangSupra | null = supra ? supra.rang : null
  // `cdRef == null` = tenant dont le catalogue ne porte pas les colonnes `cd_ref_*` : les hooks
  // restent au repos et les blocs à données sont masqués — jamais un `0` ni un cadre vide.
  // ⚠️ Côté espèce, `cdRef` est un `number` NON nullable par construction du type `ActiveNode`
  // (`Zone5Especes` l'écrit depuis `espece.cd_ref`) : pas de branche « espèce sans identité ».
  const cdRefTaxon: number | null = supra ? supra.cdRef : null
  const cdRefEspece: number | null = espece ? espece.cdRef : null
  const sousEspeces = useSousEspeces(cdRefEspece)
  const pastillesCadre = useMemo(
    () => (espece ? pastillesDepuisCatalogue(sousEspeces, { cd_ref: espece.cdRef, nom_valide: espece.espece.nom_valide, nom_vern: espece.espece.nom_vern }) : []),
    [sousEspeces, espece],
  )

  // ⚠️ Les hooks sont appelés INCONDITIONNELLEMENT (règles des hooks) ; c'est leur ARGUMENT qui
  // porte le court-circuit (`null` ⇒ état de repos, zéro fetch), patron `useTaxonMedia`. Les
  // DEUX hooks de données coexistent donc à chaque rendu, mais **un seul travaille** : en mode
  // espèce, `useTaxonPanelData(null, null)` n'émet rien, et réciproquement.
  const {
    loading: taxonLoading,
    loadingStatuts: taxonLoadingStatuts,
    errorKpi: taxonErrorKpi,
    errorEspeces,
    errorStatuts: taxonErrorStatuts,
    kpi: taxonKpi,
    especes,
    total,
    statutsCube,
  } = useTaxonPanelData(rang, cdRefTaxon)
  const {
    loading: especeLoading,
    loadingStatuts: especeLoadingStatuts,
    errorKpi: especeErrorKpi,
    errorStatuts: especeErrorStatuts,
    kpi: especeKpi,
    statuts: especeStatuts,
  } = useEspecePanelData(cdRefEspece)

  /**
   * Modèle du bloc « Répartition Liste rouge » — composé ICI, au site de rendu, jamais dans le
   * hook (T2). `construireRepartitionLr` est une fonction de COMPOSITION : la placer dans le
   * hook la rendrait invisible au site où le bug se produit, et empêcherait toute future
   * auto-exclusion d'axe de s'y greffer. Même découpage que le binding de fiche.
   *
   * ⚠️ Appelé INCONDITIONNELLEMENT (règles des hooks) — en mode espèce le cube est vide, donc
   * la fonction rend `VIDE` et le bloc n'est de toute façon pas monté.
   */
  const repartitionLr = useMemo(() => construireRepartitionLr(statutsCube), [statutsCube])

  // Cible média — inchangée dans sa FORME ; c'est ce qu'on en fait qui a changé.
  // ⚠️ Ce cadre appelait `useTaxonMedia` directement, ce qui, pour un taxon supra, servait les
  // photos de l'UNIQUE espèce représentative (`nb_obs DESC LIMIT 1`) là où la fiche servait
  // 10 espèces filles. Deux surfaces, deux sources, une divergence : Aphididae rendait un cadre
  // VIDE (son espèce dominante n'est pas seedée) et Arthropodes 5 photos du seul Vulcain.
  // Depuis, `useFicheImages` est le seul arbitre — pour les DEUX surfaces et les DEUX grains.
  // Ne pas revenir à un hook média direct ici : la garde `ficheImagesCablage.test.ts` rougit.
  const mediaTarget: MediaTarget | null =
    cdRefEspece !== null
      ? { kind: 'espece', cdRef: cdRefEspece }
      : rang !== null && cdRefTaxon !== null
        ? { kind: 'taxon', rang, cdRef: cdRefTaxon }
        : null
  const images = useFicheImages(mediaTarget)
  const photosLoading = images.loading

  /**
   * AC-B6 — le cadre se **re-scrolle en haut** à chaque changement de nœud actif : on
   * recommence par l'identité, jamais au milieu d'un contenu qui n'existe plus. Sans ça,
   * passer d'un taxon de 600 espèces (donc d'un cadre très long, scrollé bas) à une espèce
   * — dont le contenu tient en un écran — laisse le visiteur devant du vide.
   *
   * ⚠️ La clé d'effet est l'IDENTITÉ du nœud (`rang:cdRef:nom`), pas l'objet `node` : le store
   * peut recréer un objet équivalent, et un re-scroll à chaque re-rendu volerait la position à
   * un utilisateur en train de lire.
   */
  const racineRef = useRef<HTMLDivElement>(null)
  const reducedMotion = usePrefersReducedMotion()
  // ⚠️ **`reducedMotion` est une OPTION de l'effet, jamais son DÉCLENCHEUR** (correctif de
  // code-review). Le mettre en dépendance produisait exactement ce que le commentaire ci-dessus
  // dit vouloir éviter : `usePrefersReducedMotion` initialise à `false` puis lit `matchMedia`
  // dans un effet ET s'abonne à `change` ⇒ (a) deux `scrollTo` au montage chez un utilisateur
  // « réduire les animations », (b) un retour en haut VOLÉ à qui bascule le réglage système
  // (ou dont l'OS le bascule seul : économie d'énergie, thème auto macOS) au milieu d'une
  // fiche de 600 espèces. La `ref` donne la valeur courante à l'appel sans réveiller l'effet.
  const reducedMotionRef = useRef(reducedMotion)
  reducedMotionRef.current = reducedMotion
  const nodeKey = node ? `${node.rang}:${node.cdRef ?? 'null'}:${node.nom}` : null
  useEffect(() => {
    if (nodeKey === null) return
    const scroller = scrollerAncetre(racineRef.current)
    // ⚠️ `scrollTo` n'existe pas sur les éléments en jsdom : garde de type, pas de politesse.
    if (typeof scroller?.scrollTo === 'function') {
      scroller.scrollTo({ top: 0, behavior: reducedMotionRef.current ? 'auto' : 'smooth' })
    } else if (scroller) {
      scroller.scrollTop = 0
    }
  }, [nodeKey])

  if (!cadreRendContenu(node) || node === null) return <Invite />

  // Le nom que le carrousel annonce (`alt`, nom accessible). Série `backlog-noms-fr` (D-N4) : une
  // espèce prend son nom français (`nomFrancaisEspece`), pas son latin ; un rang supra, le sien.
  const nomAffiche = (
    node.rang === 'espece'
      ? nomAffichableTaxon({ rang: 'espece', latin: node.nom, nomVern: node.espece.nom_vern, cdRef: node.cdRef })
      : nomAffichableTaxon({ rang: node.rang, latin: node.nom })
  ).principal
  // Aucune identité de route ⇒ seuls les blocs 100 % client ont de quoi vivre.
  const aDonnees = cdRefTaxon !== null || cdRefEspece !== null
  const loading = espece ? especeLoading : taxonLoading
  const errorKpi = espece ? especeErrorKpi : taxonErrorKpi
  // ⛔ **Un drapeau de chargement PAR ROUTE, exactement comme les drapeaux d'erreur**
  // (correctif de revue adverse). Le bloc 5 est le seul à attendre la route de statuts : le
  // servir avec le `loading` commun ferait attendre les KPI — et, côté taxon, la liste
  // d'espèces — sur une route qu'ils n'ont jamais demandée. La régression de latence était
  // invisible en test, et payée à chaque clic de nœud.
  const loadingStatuts = espece ? especeLoadingStatuts : taxonLoadingStatuts
  const errorStatuts = espece ? especeErrorStatuts : taxonErrorStatuts
  // Masquage FRANC de la moitié photo quand il n'y en a pas (D2 de 13-5) : le cadre 2 n'est pas
  // le duo de la fiche, il n'a pas de jumeau à apparier — un cadre état-vide y serait orphelin.
  // ⚠️ `images.hasContent` et non `photos.length > 0` : le grain taxon n'expose plus une liste
  // de photos mais une liste d'espèces filles. La présence est dérivée DANS le hook — la
  // recalculer ici la ferait exister à deux endroits, c'est-à-dire recommencer la faute.
  const photoRendue = aDonnees && (photosLoading || images.hasContent)

  /**
   * Bloc 2 — le carrousel, injecté dans le SLOT de `PanneauDescription` (D3) et non plus
   * posé en demi-case à côté de lui. L'ordre de lecture demandé (AC-A1) intercale la photo
   * ENTRE le nom et « Apparu en… » : ces trois blocs vivent dans un seul composant, donc
   * soit on l'ouvre par un slot, soit on l'éclate — et l'éclater déplace la
   * `<section aria-label="À propos du taxon">` hors de la racine, c'est-à-dire casse le
   * `@invariant` en mode STRICT de `e2e/fiches-especes/panneau-description.spec.ts`.
   *
   * ⚠️ **AC-A2 — pleine largeur, ratio FIXE 16:10, hauteur plafonnée ~380 px.** Le plafond
   * n'est pas cosmétique : sans lui, une photo pleine largeur dans un cadre de ~1250 px
   * occuperait à elle seule un écran de haut et pousserait les chiffres sous la ligne de
   * flottaison — le visiteur croirait qu'il n'y en a pas.
   * ⚠️ Les deux utilitaires passent par un **variant d'enfant** (`[&_img]:…`) parce que le
   * ratio est écrit sur l'`<img>` de `PhotoSlide` (`aspect-[3/2]`, composant PARTAGÉ avec la
   * fiche espèce : on ne le touche pas). Un sélecteur descendant a une spécificité (0,1,1)
   * contre (0,1,0) pour la classe simple ⇒ il gagne **par spécificité**, pas par ordre de
   * déclaration — donc de façon stable quel que soit l'ordre de la feuille générée.
   * ⛔ jsdom ne voit RIEN de tout ça (ni ratio, ni plafond) : la preuve est la revue
   * navigateur (T4), pas un test unitaire.
   */
  const carrouselEl = photoRendue ? (
    // ⚠️ `mb-4` — le carrousel est suivi SANS séparateur par le corps de
    // `PanneauDescription` (« Apparu en… » puis le récit), qui ne porte aucune marge haute :
    // sans marge basse ici, la ligne de pagination (les dots) touche le libellé géologique.
    // La marge appartient au SLOT, pas à `PhotoCarousel` : le même carrousel est rendu en
    // demi-case sur la fiche (`FicheEnQuelquesMotsDuo`), où rien ne le suit dans le flux.
    <div className="mt-3 mb-4 w-full [&_img]:aspect-[16/10] [&_img]:max-h-[380px]">
      <DashboardErrorBoundary statKey="cadreTaxonPhotos">
        {photosLoading ? (
          <BlocSkeleton className="aspect-[16/10] max-h-[380px] w-full" label="Chargement des photos" />
        ) : (
          <FicheImagesContent state={images} taxonName={nomAffiche} fromHref={fromHref} />
        )}
      </DashboardErrorBoundary>
    </div>
  ) : null

  return (
    // `@container` — ⭐ décision de la revue navigateur (T7 de 26-12). La mise en page de ce
    // cadre doit réagir à SA PROPRE largeur, jamais à celle du viewport : à 1280 px,
    // `lg:grid-cols-2` (qui se déclenche dès 1024 px de FENÊTRE) coupait en deux un cadre de
    // ~450 px et rendait le texte « À propos » sur une colonne de ~130 px — illisible. Le
    // cadre 2 est un conteneur imbriqué entre l'arbre et la sidebar : sa largeur n'a aucun
    // rapport avec celle de l'écran. C'est ce `@container` que consomment le `@2xl:` de la
    // grille KPI en variant `'cadre'` (AC-A3) — le retirer ferait silencieusement retomber
    // les cartes sur 2 colonnes en toute largeur.
    <div
      ref={racineRef}
      className="@container flex flex-col gap-3 p-1"
      data-testid="cadre-taxon-contenu"
    >
      {/* ─── Chemin de retour (mode espèce SEULEMENT) — AC-B4/B5 ─────────────────────────
          Pas un 7ᵉ bloc : en mode taxon, le fil d'Ariane de la page (header de la card arbre)
          fait déjà ce travail ; en mode espèce, la colonne de droite a écrit un nœud FEUILLE
          et rien ne remonte plus. `null` si l'ascendance est indisponible (AC-B4). */}
      {espece && <FilAriane node={espece} catalogue={catalogue} onPinTaxon={onPinTaxon} />}

      {/* ─── Blocs 1 · 2 · 3 — l'ordre de découverte (AC-A1) ─────────────────────────────
          identité (nom + latin + lien fiche) → carrousel PLEINE LARGEUR → « Apparu en… » +
          description. Les trois sont rendus par `PanneauDescription`, le carrousel via son
          slot : plus de demi-case photo à côté du texte (l'ancienne rangée haute `@3xl:
          grid-cols-2` est SUPPRIMÉE, pas mise en sommeil).
          ⚠️ `node` et non `supra` : `PanneauDescription` sait DÉJÀ rendre une espèce (titre
          vernaculaire + surtitre scientifique via `nodeHeader`, lien `especeFicheHref` via
          `ficheHrefForNode`) — c'était vrai avant cette story, seul le prédicat le refusait.
          ⛔ Et on ne touche PAS `nodeHeader` pour y mettre le taxon parent en surtitre (D6) :
          la règle projet « vern ⇒ titre / scientifique ⇒ surtitre » est en production sur un
          composant partagé, et le parent a déjà sa place — dans le fil d'Ariane ci-dessus. */}
      <div className="modern-card">
        <DashboardErrorBoundary statKey="cadreTaxonDescription">
          <PanneauDescription
            node={node}
            catalogue={catalogue}
            fromHref={fromHref}
            onPinTaxon={onPinTaxon}
            variant="cadre"
            slotApresIdentite={carrouselEl}
          />
        </DashboardErrorBoundary>
      </div>

      {/* ─── Bloc 4 — les KPI, ABSOLUS ───────────────────────────────────────────────────
          ⚠️ **Premier des deux écarts autorisés du mode espèce** : le composant SŒUR
          (`EspeceKpiCards`, 4 cartes — Observations · Communes · Période · Dernière
          observation) au lieu de `TaxonKpiCards` (… · Espèces présentes · … · Zones). Deux
          jeux de cartes déjà en production, réemployés VERBATIM : aucune carte neuve, et
          surtout pas de « Statut de conservation » (D7, → `deferred-work.md`).
          ⛔ Ne PAS alimenter ces cartes depuis le store pour « régler » l'écart avec les KPI
          d'en-tête : on perdrait `an_min`/`an_max`/`nb_zones` (absents du catalogue) et on
          créerait une seconde source de vérité pour un chiffre déjà servi par une route. */}
      {aDonnees && (
        <DashboardErrorBoundary statKey="cadreTaxonKpi">
          {loading ? (
            <BlocSkeleton className="h-28 w-full" label="Chargement des chiffres" />
          ) : errorKpi ? (
            <BlocErreur message="Chiffres momentanément indisponibles." />
          ) : espece ? (
            // ⚠️ Branche FRANCHE sur le grain, jamais une cascade (correctif de code-review) :
            // `: taxonKpi ?` en repli d'un `especeKpi` absent ferait dépendre l'honnêteté de
            // l'écran d'une propriété DISTANTE — le reset synchrone de `useTaxonPanelData`, qui
            // vit dans un autre fichier et n'est gardé par aucun test d'ici. Il tient
            // aujourd'hui ; le jour où il tomberait, ce cadre peindrait « Espèces présentes :
            // 604 » sous « Mésange charbonnière », en silence.
            especeKpi && (
              <>
                <EspeceKpiCards values={especeKpi} variant="cadre" />
                {/* Story `backlog-fiche-espece-perimetre-sous-especes` (D10) : le MÊME composant de
                    pastilles que le bloc « Observations » de la fiche, en lecture seule : sans choix,
                    sans phrase, sans communes, chiffres NON filtrés du catalogue. La card cliquée
                    porte le total REPLIÉ ; les pastilles disent de quoi il est fait. */}
                {pastillesCadre.length > 0 && (
                  <div className="mt-3">
                    <PastillesSousEspeces pastilles={pastillesCadre} />
                  </div>
                )}
              </>
            )
          ) : (
            // Story `backlog-visites-13-retours-2026-10-29` : la visite V2 lit ce bloc (ancre posée
            // sur le contenu chargé, jamais sur le squelette). Une enveloppe, aucun comportement.
            taxonKpi && (
              <div data-tour="especes.cadre-kpi">
                <TaxonKpiCards values={taxonKpi} variant="cadre" />
              </div>
            )
          )}
        </DashboardErrorBoundary>
      )}

      {/* ─── Bloc 5 — les statuts de conservation (story `backlog-cadre-statuts-b`) ───────
          « Sous les KPI », donc APRÈS le bloc 4 et AVANT la liste.

          ⚠️ **Un `if/else` sur la NATURE du nœud, pas deux blocs concurrents** : espèce →
          `BlocStatutsEspece` (les lignes de `v_bdc_status`, des FAITS) ; taxon supra →
          `BlocRepartitionLr` (des POURCENTAGES sur une population). Ce sont les composants de
          FICHE, montés tels quels (AC-N1/AC-N2) : aucune règle de statut n'est réécrite ici —
          ni sélection, ni gravité, ni repli de grappe. Un second exemplaire est EXACTEMENT ce
          que C2 a payé (111 espèces dont la pilule contredisait le badge de leur propre fiche).

          ⚠️ **La pastille « Non filtré » est INCONDITIONNELLE, et seulement côté TAXON.**
          Côté taxon (AC2/AC3) parce que le bloc affiche des pourcentages ET son dénominateur
          en clair (« N évaluées sur M présentes ») : dans un écran qui filtre, un ratio à
          dénominateur fixe est indistinguable d'un ratio filtré (D9). On ne recopie PAS le
          `etatPiluleFor(...) === 'nonFiltre'` du binding de fiche — la fiche filtre *parfois*,
          le cadre *jamais* : la condition dépendrait ici d'un état inexistant, et sa première
          valeur par défaut ferait disparaître la pastille en silence.
          ⛔ Côté espèce (AC4) elle est ABSENTE, et c'est voulu : un statut LRN 2016 est un
          statut LRN 2016, sans dénominateur ni population de référence — les filtres ne le
          changeraient pas. Une pastille y avertirait contre un risque inexistant. **Ne pas
          « harmoniser » les deux branches.**

          ⚠️ Les deux blocs rendent `null` d'eux-mêmes quand ils n'ont rien à dire (zéro famille
          rendable côté espèce — le cas MAJORITAIRE, 72,5 % du catalogue ; zéro espèce présente
          côté taxon, dont le cube vide d'une instance mdv sans `v_bdc_status`, AC11). Le
          prédicat de vide vit donc dans les fonctions pures, à UN seul endroit pour l'encart ET
          son contenu — doctrine `isCouchesPanelVisible`. Aucune carte fantôme après chargement. */}
      {aDonnees && (
        <DashboardErrorBoundary statKey="cadreTaxonStatuts">
          {loadingStatuts ? (
            <BlocSkeleton className="h-32 w-full" label="Chargement des statuts" />
          ) : errorStatuts ? (
            <BlocErreur message="Statuts momentanément indisponibles." />
          ) : espece ? (
            <BlocStatutsEspece
              statuts={especeStatuts}
              regionRef={regionRef}
              statutsConfig={statutsConfig}
              variant="cadre"
            />
          ) : (
            <div data-tour="especes.cadre-statuts">
              <BlocRepartitionLr
                repartition={repartitionLr}
                variant="cadre"
                chip={<LectureSeulePill testId="cadre-statuts-non-filtre" />}
              />
            </div>
          )}
        </DashboardErrorBoundary>
      )}

      {/* ─── Bloc 6 — la liste d'espèces descendantes ─────────────────────────────────────
          ⚠️ **Second des deux écarts autorisés** : `cadreRendListeEspeces` la retire pour une
          feuille (AC-B2) — et RIEN ne la remplace, pas même un « 0 espèce ». */}
      {aDonnees && cadreRendListeEspeces(node) && (
        <DashboardErrorBoundary statKey="cadreTaxonEspeces">
          {loading ? (
            <BlocSkeleton className="h-64 w-full" label="Chargement de la liste d’espèces" />
          ) : errorEspeces ? (
            <BlocErreur message="Liste d’espèces momentanément indisponible." />
          ) : (
            <div data-tour="especes.cadre-liste">
              <TaxonEspecesTable
                especes={especes}
                total={total}
                fromHref={fromHref}
                definitionPatrimoniale={definitionPatrimoniale}
              />
            </div>
          )}
        </DashboardErrorBoundary>
      )}
    </div>
  )
}
