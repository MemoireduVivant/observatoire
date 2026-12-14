// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `Zone5Especes` — zone 5 de la home espèce (`/especes`), card #1 de la sidebar
 * `w-80`. Story 10-6 (Epic 10) — miroir structurel de la card territoire de
 * `Sidebar.tsx` : titre « Espèces », champ recherche, liste virtualisée.
 *
 * Composition (haut → bas) :
 *  - titre « Espèces » (le compteur du périmètre filtré vit désormais dans le KPI
 *    header zone 3, `EspecesPageClient` — pas de doublon dans le titre de liste).
 *  - champ « Nom de l'espèce » : filtre texte **LOCAL** (vern + scientifique),
 *    **sans chip** (UX-A), ∩ avec la zone 6 (faceting taxo, câblé 10-8).
 *  - **bloc de périmètre** quand un taxon SUPRA est actif (story B, T2).
 *  - liste **virtualisée** (`@tanstack/react-virtual`, `useFlushSync:false`) — seules
 *    ~20-30 `CardEspece` montées sur les ~9 543 ; tri `nb_obs` décroissant (AC4).
 *
 * ── Modèle de sélection (story `backlog-selection-perimetre-supra-especes`) ──
 * `CardMiseEnAvant` (card promue en tête, gabarit agrandi) a été SUPPRIMÉE des deux
 * côtés. Deux cas structurellement différents, et c'est le cœur de la story :
 *  - **espèce** — elle EST dans la liste : elle y reste, À SON INDEX, simplement
 *    inversée. Rien ne s'insère au-dessus du champ de recherche, aucun repère de
 *    scroll n'est perdu. Désélection par re-clic (toggle), pas de croix.
 *  - **taxon supra** — il n'est dans AUCUNE liste : il obtient un bloc de contexte
 *    au gabarit de la liste.
 * La bascule entre les deux est la garde anti-doublon (`perimetreSupra`), dont le
 * critère est « présent dans la liste ou pas », JAMAIS « supra vs espèce ».
 *
 * ⚠️ **ADR-B-01 RENVERSÉE** (story `spec-perimetre-supra-reclic-desactive`, décision
 * du 2026-08-03). Elle disait : « ce bloc AFFICHE la sélection, il ne la PORTE
 * pas — on sort d'un périmètre par l'arbre ». C'était vrai dans l'absolu et faux à
 * l'usage : les TROIS autres surfaces qui portent ce même `activeNode` se referment
 * au re-clic (card espèce ci-dessous, nœud du dendrogramme, ligne de la table via
 * `handleFilterNode(null)`). Ce bloc — le plus visible des quatre — était le seul
 * cul-de-sac. Il PORTE donc maintenant la sélection : re-clic = toggle-off, au même
 * contrat que les trois autres. « Sortir par l'arbre » reste possible, ce n'est
 * simplement plus la seule issue.
 *
 * ⚠️ Ce comportement est écrit ICI, pas dans un hook partagé avec `Sidebar.tsx`
 * (ADR-A-01) : les deux surfaces ont des modèles de sélection incompatibles —
 * `selection ⊂ list` côté territoires, `selection ⊄ list` ici. Un `useListSelection`
 * postulerait le premier, faux par construction sur cette surface.
 *
 * Frontière données (AD4) : le catalogue vit dans `useCatalogueEspeces` (état
 * local du hook), JAMAIS dans le store territoire. La zone 6 (chips/faceting) est
 * câblée en **Story 10-8** ; ici `facetPartage(catalogue, {})` = catalogue intégral
 * (aucun filtre taxo actif — dérivation partagée depuis la story B3, voir
 * `src/lib/especes/catalogueDerivation.ts`). Le champ recherche se **compose** (∩)
 * avec ce faceting.
 *
 * « Vidé au changement d'axe » (AC3) : l'état (query, sélection) est **local** à
 * ce composant, monté dans `/especes` ; basculer vers `/territoires` (AxeSwitch)
 * démonte la page → réinitialisation naturelle (pas de persistance).
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import LienInterne from '@/components/LienInterne'
import { Search, Eye, Leaf, FileText } from 'lucide-react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { filtreLrActif, filtresCatalogueDepuisStore } from '@/hooks/useCatalogueEspeces'
import { useCatalogueObservations } from '@/hooks/useSurcoucheObservations'
import BandeauSurcouche from './BandeauSurcouche'
import { useAnciensNoms } from '@/hooks/useAnciensNoms'
import { facetPartage } from '@/lib/especes/catalogueDerivation'
import { CardEspece } from '@/components/especes/CardEspece'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { useAppStore } from '@/store/useAppStore'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { formatNumberFull } from '@/utils/formatters'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import { taxonFicheHref } from '@/lib/ficheRoutes'
import { heritageDepuisAccueil } from '@/lib/especes/accueilVersFiche'
import { RANG_LIBELLE } from '@/lib/taxonRang'
import { STATUTS_CARTE_DEFAUT, type StatutsCarte } from '@/lib/statutsCarte'
import { cleEspece } from '@/lib/especeComptable'
import {
  COMPARATEUR_PAR_DEFAUT,
  LIBELLE_TRI,
  comparateurTri,
  triEffectif,
  trisOfferts,
  type ComparateurEspeces,
} from '@/lib/especes/triListeEspeces'
import { TRI_ACCUEIL_DEFAUT } from '@/lib/especes/filtresAccueilUrl'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import type { EspeceCatalogue, AncienNom } from '@/types/espece-catalogue'
import { Spinner } from '@/components/ui/Spinner'

/**
 * Nom scientifique stable porté par le nœud actif espèce (identité, pas affichage —
 * la card refait sa propre résolution vern/scientifique via `resolveEspeceHeader`).
 */
function especeNom(espece: EspeceCatalogue): string {
  // B2 — repli `nom_complet` remonté dans le SQL de la route. ⭐ Il était écrit ici en `??`
  // et chez `CardEspece` en `||`, sous un commentaire qui se disait « miroir » : une ligne à
  // `nom_valide: ''` s'affichait sur la card et portait `nom: ''` ici. Le `NULLIF(btrim(…), '')`
  // du SQL a fermé la divergence — mais `''` reste falsy, donc on le traite explicitement.
  return espece.nom_valide?.trim() || `cd_ref ${espece.cd_ref}`
}

/**
 * Repli de casse + diacritiques pour la recherche : « Mésange » et « mesange »
 * deviennent comparables (catalogue francophone). `NFD` décompose les caractères
 * accentués, le retrait des marques diacritiques (`\p{Diacritic}`) les aplatit.
 */
function foldText(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/**
 * Une ligne du feed a-t-elle sa place dans la LISTE ? Oui si elle compte comme espèce au sens du
 * compteur (`cleEspece`, INV-004) : même prédicat des deux côtés, donc la liste et le compteur ne
 * peuvent pas diverger. Un feed SANS la colonne `cd_ref_sp` (chemin live) garde toutes ses lignes,
 * comme son compteur les compte toutes.
 */
export function estLigneDeListe(e: EspeceCatalogue): boolean {
  return cleEspece(e.cd_ref, e.cd_ref_sp) !== null
}

/**
 * Filtre texte local (vern + scientifique, `includes` insensible à la casse ET aux
 * accents) puis tri (AC3 + AC4) : `nb_obs` décroissant par défaut, le tri choisi depuis la
 * story `backlog-filtres-especes-6`. Fonction **pure** — testable hors React. Ne mute jamais
 * l'entrée (copie avant tri). Tri stabilisé par `cd_ref` en départage (ordre déterministe →
 * clés de virtualisation stables).
 */
export function filterAndSortCatalogue(
  catalogue: EspeceCatalogue[],
  query: string,
  comparateur: ComparateurEspeces = COMPARATEUR_PAR_DEFAUT
): EspeceCatalogue[] {
  const q = foldText(query.trim())
  const filtered =
    q === ''
      ? // ⛔ D3 (lot comptage) — la LISTE est une surface de comptage : elle contient exactement
        // les espèces que le compteur annonce, donc sans les non-espèces (genre, famille…). Le
        // feed les garde : elles portent des observations du TOTAL (T-b), et `deriveCatalogueKpi`
        // doit les sommer. Filtrer le feed au lieu de la liste casserait NR-1.
        catalogue.filter(estLigneDeListe)
      : // D10 — la RECHERCHE est une surface de navigation : elle garde les non-espèces, que la
        // card distingue (`CardEspece`, mention « non identifié à l'espèce »). Silence < inexact.
        catalogue.filter(
          (e) =>
            foldText(e.nom_vern ?? '').includes(q) ||
            // B2 — repli `nom_complet` appliqué en SQL par la route. ⚠️ La recherche ne
            // perd rien : `nom_complet` portait l'auteur (« (Linnaeus, 1758) »), mais il
            // était derrière un `??` que `nom_valide` ne laissait jamais passer — chercher
            // « Linnaeus » ne rendait déjà aucun résultat.
            foldText(e.nom_valide ?? '').includes(q)
        )
  // Story `backlog-filtres-especes-6` : l'ordre est celui que le visiteur choisit (`triListeEspeces`),
  // le tri historique par défaut. Chaque comparateur départage par `cd_ref` (AC3).
  return [...filtered].sort(comparateur)
}

/** Ligne de la liste : une espèce du catalogue, plus l'ancien nom qui l'a fait trouver. */
export type EspeceListee = EspeceCatalogue & { ancienNom?: string }

/**
 * Fusion des résultats par ANCIEN NOM (story `backlog-recherche-anciens-noms`, D4). Fonction
 * **pure**, à côté de `filterAndSortCatalogue` qu'elle ne modifie pas :
 *  - les résultats directs gardent leur ordre et leur priorité (AC2) ; sans ajout, la liste
 *    directe est rendue **telle quelle**, même référence ;
 *  - ⛔ seuls les `cd_ref` présents dans `catalogue` sont ajoutés (AC4). C'est ce qui applique
 *    le périmètre de règnes ET les filtres taxonomiques : la route ne connaît ni l'un ni
 *    l'autre (D3), `catalogue` est déjà facetté ;
 *  - une espèce déjà trouvée directement n'est pas répétée, et ne porte pas de mention (AC3) ;
 *  - les ajouts sont triés comme le reste (le tri choisi, story 6), et chacun
 *    porte le PREMIER de ses anciens noms par ordre alphabétique.
 * Un ancien nom qui vise plusieurs espèces actuelles (*Rana esculenta*) les ajoute toutes.
 */
export function ajouterAnciensNoms(
  directs: EspeceCatalogue[],
  catalogue: EspeceCatalogue[],
  anciens: AncienNom[],
  comparateur: ComparateurEspeces = COMPARATEUR_PAR_DEFAUT
): EspeceListee[] {
  if (anciens.length === 0) return directs
  const dejaTrouves = new Set(directs.map((e) => e.cd_ref))
  const parCdRef = new Map(catalogue.map((e) => [e.cd_ref, e]))
  const premierAncienNom = new Map<number, string>()
  for (const { cd_ref, ancien_nom } of anciens) {
    if (dejaTrouves.has(cd_ref) || !parCdRef.has(cd_ref)) continue
    const actuel = premierAncienNom.get(cd_ref)
    if (actuel === undefined || ancien_nom < actuel) premierAncienNom.set(cd_ref, ancien_nom)
  }
  if (premierAncienNom.size === 0) return directs
  const ajouts: EspeceListee[] = [...premierAncienNom].map(([cd_ref, ancienNom]) => ({
    ...parCdRef.get(cd_ref)!,
    ancienNom,
  }))
  ajouts.sort(comparateur)
  return [...directs, ...ajouts]
}

/** Href de retour par défaut des liens fiche (`?from=/especes`), quand la page n'en fournit pas. */
const FROM_HREF = '/especes'

export interface Zone5EspecesProps {
  /** Hauteur estimée d'une `CardEspece` (px) — virtualisation. Override pour test. */
  estimatedCardHeight?: number
  /**
   * Ce que la pastille montre (story `backlog-statuts-s6`), RÉSOLU serveur. Défaut = statu
   * quo (pastille allumée, aucune préférence) : une instance vierge ne change pas.
   */
  statutsCarte?: StatutsCarte
  /**
   * Story `backlog-filtres-especes-1-etat-url` (AC5) : l'adresse COMPLÈTE de l'accueil (filtres et
   * `repr`), écrite dans le `?from=` des cards et du lien de fiche du périmètre, pour que le retour
   * de la fiche restaure les filtres. Calculée UNE fois par la page (`hrefAccueilEspeces`).
   * ⚠️ Deux points de montage (colonne desktop, tiroir étroit) : les deux la reçoivent.
   * Défaut `/especes` (statu quo des montages qui ne la passent pas).
   */
  fromHref?: string
  /**
   * Story `backlog-filtres-especes-6` (AC2) : entrées activées par l'admin (`filters_config_arbre`).
   * Le contrôle « Trier par » n'est rendu que si `tri` en fait partie ; sinon la liste garde le tri
   * par défaut, quoi que porte le store. Défaut : aucun réglage, donc statu quo.
   * ⚠️ Deux points de montage (colonne desktop, tiroir étroit) : les deux la reçoivent.
   */
  arbreFilterKeys?: readonly ArbreFilterKey[]
  /**
   * Story backlog-smartphone-2 (D4) : `true` ne rend pas le `h3` « Espèces ». C'est le tiroir
   * étroit de `/especes` qui le pose : son en-tête de feuille (`EnteteFeuille`) porte déjà ce
   * titre, et la carte le répétait juste dessous. Défaut `false` : la colonne du grand gabarit
   * garde son titre.
   * ⚠️ Le titre était la cible de reprise de focus de `handleToggleSupra` : masqué, il est
   * remplacé par `refTitreExterne`. ⛔ Jamais un `h3` laissé en `sr-only` (focus invisible).
   */
  masquerTitre?: boolean
  /**
   * La ref du titre qui remplace le `h3` quand `masquerTitre` est vrai (celle que la page passe
   * à `EnteteFeuille` par `refTitre`). ⛔ Jamais le champ de recherche : le focaliser ouvre le
   * clavier virtuel.
   */
  refTitreExterne?: React.RefObject<HTMLHeadingElement | null>
}

export default function Zone5Especes({
  estimatedCardHeight = 68,
  statutsCarte = STATUTS_CARTE_DEFAUT,
  fromHref = FROM_HREF,
  arbreFilterKeys,
  masquerTitre = false,
  refTitreExterne,
}: Zone5EspecesProps) {
  // ⚠️ `facet` n’est plus consommé ici depuis B3 : la dérivation passe par `facetPartage`,
  // qui partage le calcul avec les deux autres consommateurs de la page.
  // Story `backlog-filtres-especes-7` (AC5) : la liste et ses cards lisent le catalogue SOUS
  // OBSERVATION (espèces présentes, comptes de la surcouche) ; la valeur unique et les tris offerts
  // restent calculés sur le catalogue ENTIER (F11 : ils ne bougent pas avec les filtres).
  const observation = useCatalogueObservations()
  const { catalogue, catalogueObs, loading, error } = observation
  // Zone 6 = source de vérité (Story 10-8) : la liste se réduit au sous-ensemble
  // taxo filtré (faceting client-side 10-5). `filters` (réf stable Zustand) ⇒ pas
  // de boucle de rendu. Le catalogue (hors store) n'est jamais vidé par les chips.
  const filters = useAppStore((s) => s.filters)
  // `clearFilters` = remise à zéro TOTALE, réservée au bouton « Réinitialiser » de
  // l'état vide (l'utilisateur demande explicitement de tout relâcher).
  const clearFilters = useAppStore((s) => s.clearFilters)
  // `clearTaxoLineage` = les 5 clés du parcours de l'arbre SEULEMENT. C'est l'outil du
  // re-clic de désélection : il défait le focus lignée posé par le clic sans toucher
  // aux filtres orthogonaux (`selectedGroup2`, mois, statuts, années).
  const clearTaxoLineage = useAppStore((s) => s.clearTaxoLineage)
  const setLineageFocus = useAppStore((s) => s.setLineageFocus)
  // Story prep-postepic10-9 — nœud actif = source de vérité UNIQUE (arbre + liste).
  // Remplace l'ancien `selected` local : l'espèce promue est désormais lue depuis le
  // store (rang `'espece'`), où elle coexiste avec les taxons promus par l'arbre.
  const activeNode = useAppStore((s) => s.activeNode)
  const setActiveNode = useAppStore((s) => s.setActiveNode)
  const setFilter = useAppStore((s) => s.setFilter)
  // Story `backlog-filtres-especes-5` (AC10) : rangs, Liste rouge et réglementaire, par la projection
  // unique que lisent aussi les KPI de la page.
  const taxoFilters = useMemo(() => filtresCatalogueDepuisStore(filters), [filters])
  const [query, setQuery] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  // Cible de la reprise de focus quand le bloc de périmètre se referme sur lui-même
  // (cf. `handleToggleSupra`). Un titre, donc rien qui ouvre un clavier virtuel.
  const listeTitreRef = useRef<HTMLHeadingElement>(null)
  const prefersReducedMotion = usePrefersReducedMotion()

  /* Story B3 (AC08) — `facetPartage` au lieu de `facet` : la page monte DEUX `Zone5Especes`
   * (branche bureau et branche étroite, toutes deux dans le DOM — D6 de 28-4.3a interdit
   * d'en démonter une), et le KPI d'en-tête fait le même facettage. Le calcul est fait une
   * fois et servi trois fois. ⛔ Le TRI ci-dessous n'est PAS partagé, et ne doit pas l'être :
   * il dépend du `query` LOCAL de ce montage, et chaque montage a son champ de recherche —
   * partager le tri servirait à l'un le résultat de la recherche de l'autre, sans erreur ni
   * log, sur la surface la plus visible de la page (D6 de B3). */
  const faceted = useMemo(() => facetPartage(catalogueObs, taxoFilters), [catalogueObs, taxoFilters])
  // ⛔ Story `backlog-filtres-especes-13` (AC1) : plus de valeur unique dite à côté du titre
  // (« Animaux »), ni ailleurs (décision PO du 2026-10-06). Le champ à valeur unique reste masqué
  // dans le panneau Filtres (story 4, AC4). Garde : `Zone5Especes.test.tsx`.
  // Story `backlog-filtres-especes-6` : le tri choisi (store, donc adresse), appliqué seulement si
  // l'admin active `tri` (AC2). Le tri par gravité lit la portée du filtre Liste rouge ACTIF, la
  // pilule de la card sinon (AC1).
  // ⚠️ AC4 : sous filtre d'observation, les lignes de `faceted` PORTENT les comptes de la surcouche
  // (story 7, `appliquerSurcouche`) : le tri par observations ou par communes range donc la liste
  // selon les chiffres que les cards montrent.
  const triDisponible = arbreFilterKeys?.includes('tri') ?? false
  const offerts = useMemo(() => trisOfferts(catalogue), [catalogue])
  // AC5 : premier calcul sous filtre d'observation, la liste est encore celle du catalogue ; ses
  // comptes (toutes périodes) ne s'affichent pas. En échec, ils s'affichent sous le bandeau qui
  // dit le filtre non appliqué (AC8).
  const comptesMasques = observation.filtreObservation && observation.enCalcul && !observation.comptesFiltres
  const tri = triEffectif(filters.selectedTriEspeces, arbreFilterKeys, offerts)
  const comparateur = useMemo(
    () => comparateurTri(tri, { lr: tri === 'liste_rouge' ? filtreLrActif(taxoFilters) : null }),
    [tri, taxoFilters]
  )
  const triId = useId()
  const directs = useMemo(() => filterAndSortCatalogue(faceted, query, comparateur), [faceted, query, comparateur])
  // Recherche par ANCIEN NOM (backlog-recherche-anciens-noms) : un appel par montage, sur le
  // `query` LOCAL — même raison que le tri ci-dessus. Les ajouts sont bornés à `faceted`, donc
  // au périmètre de règnes et aux filtres taxonomiques courants (D3, AC4).
  const anciensNoms = useAnciensNoms(query)
  const filtered = useMemo(
    () => ajouterAnciensNoms(directs, faceted, anciensNoms, comparateur),
    [directs, faceted, anciensNoms, comparateur]
  )

  // Story B (T1) — l'espèce sélectionnée reste À SON INDEX D'ORIGINE : plus de
  // promotion en tête, donc plus rien à retirer de la liste. `listItems` a disparu
  // avec la card promue ; la liste virtualisée consomme directement `filtered`.

  // Index de l'espèce active dans la liste rendue. `-1` = absente (taxon supra actif,
  // ou espèce sortie du filtre courant) — c'est aussi le critère de la garde
  // anti-doublon ci-dessous.
  // ⚠️ La présence se teste sur l'IDENTITÉ COMPLÈTE (`rang` + `cd_ref`), jamais sur le
  // `cd_ref` seul : les lignes de cette liste sont toutes de rang espèce, et rien ne
  // garantit qu'un `cd_ref` de famille ne coïncide pas avec un `cd_ref` d'espèce du
  // catalogue (les `cd_ref_{rang}` dénormalisés d'un tenant ne sont pas forcément des
  // cd_ref TaxRef canoniques). Sans le test de rang, une telle collision rendrait la
  // sélection supra INVISIBLE — ni bloc de périmètre (`activeIndex >= 0`), ni card
  // enfoncée (`CardEspece` exige `rang === 'espece'`) — et ferait scroller vers une
  // espèce sans rapport. Bénéfice secondaire : plus de scan O(n) sur ~9 500 lignes à
  // chaque changement de filtre quand un taxon supra est actif.
  const activeIndex = useMemo(
    () =>
      activeNode?.rang === 'espece'
        ? filtered.findIndex((e) => e.cd_ref === activeNode.cdRef)
        : -1,
    [filtered, activeNode]
  )

  // ── Garde anti-doublon (T2) ────────────────────────────────────────────────
  // LE CRITÈRE, ET LUI SEUL : « présent dans la liste ou pas ». Jamais « supra vs
  // espèce » — cette formulation reste juste si la définition du périmètre change un
  // jour. Il est isolé dans sa propre expression EXPRÈS : le test de rang qui suit ne
  // doit jamais pouvoir se lire comme une seconde moitié du critère.
  const orphelin = activeNode != null && activeIndex === -1 ? activeNode : null
  // Narrowing de type APPLIQUÉ APRÈS le critère, et lui seul : `ActiveNode` est une
  // union discriminée dont la branche `'espece'` ne porte ni `nbObs`/`nbEspeces` ni de
  // libellé dans `RANG_LIBELLE`. Le cas « espèce orpheline » est un rendu TRANSITOIRE
  // (l'effet de désélection ci-dessous la referme au tick suivant) : on ne rend rien.
  const perimetreSupra = orphelin != null && orphelin.rang !== 'espece' ? orphelin : null

  // `false` pendant le tout premier passage d'effects (montage / deep-link) : une
  // animation au montage se lit comme un bug de rendu → `behavior: 'auto'`.
  const mountedRef = useRef(false)
  // Dernière IDENTITÉ (`cd_ref`) réellement scrollée — le déclencheur de l'effet T3.
  // ⚠️ C'est la SÉLECTION qui doit déclencher un scroll, pas l'INDEX : `activeIndex` est
  // dérivé de `filtered`, donc il bouge à CHAQUE frappe dans la recherche et à chaque
  // changement de facette zone 6. Piloter l'effet sur l'index ferait sauter la liste
  // sous les doigts de qui tape, alors qu'aucune sélection n'a eu lieu.
  const lastScrolledCdRef = useRef<number | null>(null)

  // Referme l'espèce active si elle disparaît du filtre courant (recherche + zone 6).
  // Gardé au rang `'espece'` : un taxon supra actif n'est jamais une ligne de la liste,
  // il ne doit pas être refermé par ce filtre (sa fermeture est pilotée par le parent
  // quand le chip correspondant est retiré).
  useEffect(() => {
    if (activeNode?.rang === 'espece' && !filtered.some(e => e.cd_ref === activeNode.cdRef)) {
      setActiveNode(null)
    }
  }, [filtered, activeNode, setActiveNode])

  const rowVirtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimatedCardHeight,
    overscan: 8,
    // React 19 : éviter flushSync pendant le cycle de rendu (warning).
    useFlushSync: false,
  })

  // ── T3 — rendre visible la card sélectionnée ───────────────────────────────
  // ⚠️ En liste virtualisée, `scrollIntoView` (le geste de la story A) ne peut PAS
  // servir : la card visée n'est pas montée si elle est hors fenêtre — précisément le
  // cas où l'on voudrait scroller. `scrollToIndex({align:'auto'})` en est l'équivalent
  // exact : `'auto'` ne fait RIEN si la ligne est déjà visible (pas de recentrage
  // gratuit), comme `block: 'nearest'`.
  //
  // Déclencheur = CHANGEMENT D'IDENTITÉ SÉLECTIONNÉE, jamais changement d'index.
  // Une frappe dans la recherche ou un chip zone 6 réordonne `filtered` sans rien
  // sélectionner : `lastScrolledCdRef` est inchangé ⇒ aucun scroll.
  //
  // ⚠️ Il n'y a VOLONTAIREMENT plus de garde « la sélection vient de la liste, donc on
  // ne scrolle pas » : `align:'auto'` la rend inutile ET elle était nuisible. Inutile,
  // parce qu'une card sous le doigt de l'utilisateur est par définition visible, et que
  // `'auto'` ne fait alors rien. Nuisible, parce que le clic pose AUSSI le focus lignée
  // (`setLineageFocus`) : la liste se refacette de ~9 500 à ~200 items, le navigateur
  // clampe le `scrollTop` devenu hors bornes, et la card cliquée se retrouve HORS ÉCRAN.
  // C'est exactement le cas où le correctif doit s'appliquer — l'ancien drapeau le
  // supprimait, et se faisait de toute façon consommer par le premier des deux rendus.
  //
  // ⚠️ Ne jamais appeler `.focus()` ici : le scroll ne déplace pas le focus clavier,
  // et c'est le comportement voulu (la sélection peut venir de l'arbre).
  useEffect(() => {
    const cdRef = activeNode?.rang === 'espece' ? activeNode.cdRef : null
    if (cdRef === null || activeIndex < 0) {
      // Désélection / périmètre supra : on réarme, la prochaine sélection scrollera
      // (y compris la même espèce re-sélectionnée après un toggle).
      lastScrolledCdRef.current = null
      return
    }
    if (lastScrolledCdRef.current === cdRef) return
    lastScrolledCdRef.current = cdRef
    const instant = !mountedRef.current || prefersReducedMotion
    rowVirtualizer.scrollToIndex?.(activeIndex, {
      align: 'auto',
      behavior: instant ? 'auto' : 'smooth',
    })
    // `rowVirtualizer` est recréé à chaque rendu : le lister en dépendance relancerait
    // l'effet en boucle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, activeNode, prefersReducedMotion])

  useEffect(() => { mountedRef.current = true }, [])

  const handleReset = () => {
    setQuery('')
    setActiveNode(null)
    clearFilters()
  }

  // Sélection espèce (clic CardEspece) : pose le NŒUD ACTIF sur l'ESPÈCE cliquée
  // (rang `'espece'`, `cd_ref` espèce, payload catalogue) — correction directe du bug
  // « clic espèce → info famille » (D4 : c'est bien l'identité espèce qui est portée,
  // jamais celle de sa famille). En PARALLÈLE on pose le focus lignée sur la FAMILLE
  // de l'espèce → l'arbre (zone 4) illumine le chemin (Vivant → … → famille) et la
  // liste se facette à cette famille (comportement conservé, commits e51e148/e3023be).
  // Décision D3=B : l'illumination reste portée par le canal `selectedFamille` (set
  // idempotent → cliquer une 2ᵉ espèce de la même famille maintient le focus), DISTINCT
  // du nœud actif ci-dessus. Famille absente (`null`) ⇒ pas de focus à illuminer.
  //
  // Story B (T1) — TOGGLE : re-cliquer la card sélectionnée la désélectionne. Pas de
  // croix (un contrôle 44×44 collé au lien fiche rendrait le mis-clic certain, et
  // asymétriquement puni : on quitterait la page au lieu de désélectionner).
  // Le re-clic doit défaire CE QUE LE CLIC A FAIT, ni plus ni moins : le clic a posé un
  // focus lignée sur la famille, le re-clic le retire — sinon la liste resterait
  // facettée sans plus rien de sélectionné, sans issue depuis ici.
  // ⚠️ `clearTaxoLineage` et NON `clearFilters` : l'ancien ✕ effaçait tout, mais c'était
  // un contrôle qu'on visait délibérément. Le re-clic est devenu le geste ordinaire (et
  // le double-clic par réflexe le produit) : lui faire détruire `selectedGroup2`,
  // `selectedMois`, les statuts et la borne d'années que l'utilisateur a posés ailleurs
  // serait une punition sans rapport avec l'intention « je referme cette card ».
  const handleSelectEspece = (espece: EspeceCatalogue) => {
    if (activeNode?.rang === 'espece' && activeNode.cdRef === espece.cd_ref) {
      setActiveNode(null)
      clearTaxoLineage()
      return
    }
    setActiveNode({ rang: 'espece', cdRef: espece.cd_ref, nom: especeNom(espece), espece })
    if (espece.famille) setLineageFocus('selectedFamille', espece.famille)
  }

  // Toggle-off du bloc de périmètre supra (ADR-B-01 renversée, cf. en-tête).
  // MIROIR COMPORTEMENTAL de la branche toggle de `handleSelectEspece` ci-dessus et de
  // `handleFilterNode(null)` (`EspecesPageClient`) : mêmes deux appels, même portée.
  // ⚠️ L'ORDRE des deux appels, lui, DIFFÈRE déjà entre les deux patrons existants
  // (`handleFilterNode` fait `clearTaxoLineage()` puis `setActiveNode(null)`) : ce sont
  // deux setters Zustand indépendants, aucun rendu n'observe l'état intermédiaire. Ne
  // pas écrire « même ordre » ici — ce serait faux pour l'un des deux.
  // ⚠️ `clearTaxoLineage` et NON `clearFilters`, pour la raison exacte qui a fait
  // corriger la card espèce en revue : le re-clic est le geste ORDINAIRE de sortie,
  // pas un contrôle qu'on vise délibérément. Il défait la lignée que le clic d'arbre a
  // posée, et laisse vivre `selectedGroup2`, les mois, les statuts et les années que
  // l'utilisateur a posés ailleurs. `clearFilters` reste au segment racine du fil
  // d'Ariane et à la poubelle du header (`handleClearAll`).
  // ⚠️ `setActiveNode(null)` est écrit ICI et n'est pas délégué à l'effet de cohérence
  // §6.4 d'`EspecesPageClient` (qui referme le nœud quand le filtre de son rang
  // disparaît) : ce composant est monté SEUL dans ses tests, l'effet n'existe alors
  // pas. Il doit être correct par lui-même, pas correct par son parent.
  const handleToggleSupra = () => {
    setActiveNode(null)
    clearTaxoLineage()
    // ⚠️ REPRISE DE FOCUS — obligatoire ICI, et c'est la seule vraie asymétrie avec la
    // card espèce. Celle-ci RESTE MONTÉE après son toggle (elle est à son index dans la
    // liste) : le focus y survit sans rien faire. Ce bloc, lui, DISPARAÎT avec la
    // sélection qu'il affiche — le contrôle qu'on vient d'activer quitte le DOM, et
    // sans reprise le focus retombe sur `<body>` : l'utilisateur clavier repart du haut
    // de la page, sans rien entendre de ce qui s'est produit.
    // Cible = le TITRE de la liste, PAS le champ de recherche : focaliser un `<input>`
    // ouvre le clavier virtuel sur mobile, effet parasite pour qui vient de
    // désélectionner au doigt. Le titre est stable, adjacent, et son annonce
    // (« Espèces ») dit exactement où l'on se retrouve.
    // Appel synchrone : le titre n'est jamais démonté, il est déjà là.
    // Titre masqué (tiroir étroit, backlog-smartphone-2 D4) : c'est celui de l'en-tête de
    // feuille, au-dessus de la carte, qui dit la même chose.
    const cible = masquerTitre ? refTitreExterne : listeTitreRef
    cible?.current?.focus()
  }

  const count = filtered.length

  return (
    <section
      aria-label="Catalogue des espèces"
      className="modern-card shadow-xl h-full flex flex-col"
    >
      {/* En-tête fixe : titre + recherche + bloc de périmètre (T2) */}
      <div className="shrink-0 px-3 pt-4">
        {/* Compteur déplacé dans le KPI header zone 3 (case « Espèces ») — le titre
            de la liste reste sobre pour éviter le doublon visuel. */}
        {/* `tabIndex={-1}` : hors de l'ordre de tabulation (on ne tabule pas vers un
            titre), mais focalisable PAR PROGRAMME — c'est la cible de reprise de focus
            de `handleToggleSupra`. Sans lui, `.focus()` est un no-op silencieux. */}
        {!masquerTitre && (
          <div className="flex items-center gap-2 mb-3 min-w-0">
            <h3
              ref={listeTitreRef}
              tabIndex={-1}
              className="text-lg font-bold flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-primary)"
            >
              <Search size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
              <span className="text-gradient">Espèces</span>
            </h3>
          </div>
        )}

        {/* Story `backlog-filtres-especes-7` : calcul en cours, échec (filtre non appliqué), mention des
            sommes de plusieurs lieux. Rien sans filtre d'observation. */}
        <BandeauSurcouche
          surcouche={observation.surcouche}
          sommeLieux={observation.sommeLieux}
          comptesFiltres={observation.comptesFiltres}
        />

        {/* Champ « Nom de l'espèce » — filtre local, SANS chip (UX-A) */}
        <div className="mb-3">
          <div className="relative">
            <Search
              size={16}
              color="var(--color-primary-end)"
              className="absolute left-3 top-1/2 transform -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nom de l'espèce"
              aria-label="Nom de l'espèce"
              className="rounded-xl border border-field-border/50 px-3 py-2 text-sm focus:outline-hidden font-medium w-full pl-10 pr-4 input-commune input-search-bg"
            />
          </div>
        </div>

        {/* ⛔ Story `backlog-filtres-especes-13` (AC2) : aucun raccourci ici. Ils vivent dans le
            panneau Filtres (`FiltresPanel`), la colonne va droit à la liste. */}

        {/* Story `backlog-filtres-especes-6` : « Trier par », compact, au-dessus de la liste (AC2).
            Une liste native : clavier, lecteur d'écran et mobile sans code. Le défaut ne s'écrit
            pas (clé remise à `null`), comme dans l'adresse. */}
        {triDisponible && (
          <div className="mb-2 flex items-center gap-2 min-w-0">
            <label htmlFor={triId} className="text-xs font-semibold text-(--color-accent-ink-site) shrink-0">
              Trier par
            </label>
            <select
              id={triId}
              value={tri}
              onChange={(e) => {
                const v = offerts.find((t) => t === e.target.value) ?? TRI_ACCUEIL_DEFAUT
                setFilter('selectedTriEspeces', v === TRI_ACCUEIL_DEFAUT ? null : v)
              }}
              className="min-w-0 flex-1 rounded-lg border border-field-border/50 bg-white/70 px-2 py-1 text-xs font-medium text-gray-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--color-primary)"
            >
              {offerts.map((t) => (
                <option key={t} value={t}>
                  {LIBELLE_TRI[t]}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* ⛔ **Aucune ligne d'en-tête de portée ici** (retrait PO du 2026-08-06). S5 (AC5) puis
            S6 (AC9) rendaient au-dessus de la liste une phrase — « Liste rouge : nationale, puis
            régionale, … » — qui disait de quelle Liste rouge parle un `LC`. Elle mangeait deux
            lignes en tête de colonne, entre le champ de recherche et la première card, sur
            l'écran d'accueil espèce : coût de place jugé supérieur au service rendu.
            Ne pas la ré-introduire sans décision PO — `libellePorteeServie` reste exportée et
            testée dans `statutsNomenclature.ts`, donc re-câblable en une ligne. Garde du retrait :
            `src/lib/__tests__/statutsCarteCablage.s6.test.ts` + `Zone5Especes.test.tsx`. */}

        {/* ── Bloc de périmètre (T2) ───────────────────────────────────────────
            Un taxon supra n'est JAMAIS un item de la liste d'espèces : il n'y a donc
            pas de rupture de gabarit à contexte constant ici — on donne un corps à un
            objet qui n'en avait pas.
            Il PORTE la sélection (ADR-B-01 renversée, cf. en-tête) : re-clic =
            toggle-off, au contrat exact de la card espèce. Toujours PAS de croix — un
            second contrôle collé au lien fiche rendrait le mis-clic certain, et
            asymétriquement puni (on quitterait la page au lieu de désélectionner).
            Rendu HORS du conteneur de liste, et sans `role="option"` : porter la
            sélection ne fait pas de lui un ITEM de la liste. Un lecteur d'écran ne doit
            pas l'annoncer « 1 sur 43 » alors qu'il n'est pas le premier des 43. D'où
            son propre libellé de région. */}
        {perimetreSupra && (() => {
          // Série `backlog-noms-fr` (D-N1, D-N10) : le nom français en principal, le latin d'un
          // rang supra en sous-ligne, en ROMAIN. `perimetreSupra.nom` reste la valeur (D-N2).
          const nomSupra = nomAffichableTaxon({ rang: perimetreSupra.rang, latin: perimetreSupra.nom })
          const fr = nomSupra.principal
          return (
          <DashboardErrorBoundary statKey="perimetreSupra">
            <section
              aria-label="Périmètre courant"
              // Pas de règle de séparation (décision du 2026-07-21) : le bloc de
              // périmètre se fond dans le rythme de la liste. `mb-1.5` = 6px, l'ESPACEMENT
              // EXACT entre deux cards de la liste virtualisée (`paddingBottom: '6px'`,
              // miroir du `space-y-1.5` territoire). Un `mb-4 pb-3 border-b` faisait de ce
              // bloc un objet d'une autre nature visuelle alors qu'il est au gabarit de la
              // liste — c'était le grief.
              className="mb-1.5"
            >
              {/* Dégradé porté par un calque interne CARRÉ, arrondi par le seul
                  `overflow-hidden` — cf. note détaillée dans `Sidebar.tsx` (double
                  anticrénelage fond+clip ⇒ liseré clair dans l'arc des coins droits). */}
              {/* ⚠️ `title` PORTÉ PAR LE WRAPPER, pas par les lignes de texte
                  (`docs/accessibility.md` §5.3) : celles-ci sont `pointer-events-none`
                  (voir l'overlay ci-dessous), et une infobulle sur un contenu
                  `pointer-events: none` NE S'AFFICHE JAMAIS — le navigateur hit-teste
                  l'overlay puis remonte SES ancêtres, dont ce wrapper. Le nom d'un taxon
                  `truncate` redevient donc lisible au survol. Le lien fiche garde son
                  propre `title`, plus proche, qui l'emporte sur sa propre surface. */}
              <div
                className="relative w-full p-2.5 rounded-xl overflow-hidden text-white shadow-lg"
                // « Classe · Oiseaux · Aves » : le rang, le nom français, puis le latin quand il diffère.
                title={[RANG_LIBELLE[perimetreSupra.rang], fr, nomSupra.secondaire].filter(Boolean).join(' · ')}
              >
                {/* `pointer-events-none` : ce calque est `inset-0` au MÊME `z-0` que
                    l'overlay de toggle, et ne lui cède les clics que par l'ordre du DOM
                    — garantie invisible, et qu'aucun test ne peut tenir (jsdom ne fait
                    pas de hit-testing). L'inertiser supprime la classe de panne entière :
                    déplacer ce span sous l'overlay avalerait sinon tous les clics du
                    corps, en silence, avec la suite au vert. */}
                <span aria-hidden="true" className="absolute inset-0 z-0 bg-gradient-primary pointer-events-none" />
                {/* Overlay de toggle-off — pattern a11y PREP-2, celui de `CardEspece`.
                    ⚠️ La sélection DOIT être portée par un vrai `<button>` SIBLING du lien
                    fiche, jamais par un `onClick` sur la `<section>` ni par un
                    `role="button"` sur un wrapper : le bloc contient un `<Link>`, et
                    l'englober dans un élément cliquable rouvre la violation axe
                    `nested-interactive` déjà corrigée sur cette surface.
                    Le contenu passe `pointer-events-none` ⇒ les clics « corps » retombent
                    ici ; le lien réactive `pointer-events-auto` et reste donc navigable
                    SANS refermer le périmètre au passage.
                    `aria-pressed` est constamment `true` : ce bloc n'existe QUE sélectionné
                    (rendu sous `perimetreSupra != null`), il n'a pas d'état relâché. */}
                <button
                  type="button"
                  aria-pressed={true}
                  // ⚠️ `aria-label` ÉCRASE le nom accessible : il doit REPRENDRE le nom du
                  // taxon, sinon c'est le seul objet de la page qu'un lecteur d'écran
                  // annonce sans dire DE QUOI il s'agit (le piège a11y corrigé sur la card
                  // espèce — un ajout a11y qui produit une régression a11y).
                  aria-label={`${fr} — cliquer pour désélectionner`}
                  onClick={handleToggleSupra}
                  className="absolute inset-0 z-0 cursor-pointer rounded-xl focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
                />
                {/* Même repère non chromatique que la card sélectionnée : invisible en rendu
                    normal (`border-transparent` — en blanc il coupait le dégradé), repeint par
                    le seul variant `forced-colors:`. Porte `data-selected-marker` depuis que
                    le bloc porte la sélection : cet attribut est l'oracle des tests de
                    sélection, et ce bloc en est une. */}
                <span
                  data-selected-marker
                  aria-hidden="true"
                  className="absolute left-0 top-1 bottom-1 border-l-4 border-transparent forced-colors:border-[CanvasText] rounded-full z-10 pointer-events-none"
                />
                {/* `relative z-10` : le contenu est en flux, donc peint SOUS tout élément
                    positionné — dont le calque de dégradé ci-dessus. Sans ça, il disparaît.
                    `pointer-events-none` : voir l'overlay. */}
                <div className="relative z-10 min-w-0 mb-1 pointer-events-none">
                  {/* Micro-label de rang : distinctif ET informatif — « Famille · Columbidés ».
                      Pas de `title` ici : il serait inerte (`pointer-events-none`), c'est le
                      wrapper qui le porte. */}
                  <div className="font-medium text-sm truncate">
                    <span className="font-normal opacity-80">{RANG_LIBELLE[perimetreSupra.rang]}</span>
                    <span className="opacity-60"> · </span>
                    {fr}
                  </div>
                  {nomSupra.secondaire !== null && (
                    <div className="text-xs truncate opacity-80">
                      {nomSupra.secondaire}
                    </div>
                  )}
                </div>

                {/* KPI inline au GABARIT DE LA LISTE — surtout pas les gros chiffres
                    de l'ancienne card promue (c'est le grief même de la story A). */}
                <div className="relative z-10 text-xs opacity-80 flex items-center justify-between gap-2 min-w-0 pointer-events-none">
                  <div className="flex items-center gap-3 min-w-0 shrink">
                    <span className="whitespace-nowrap flex items-center gap-1">
                      <Eye size={11} color="white" aria-hidden="true" />
                      {formatNumberFull(perimetreSupra.nbObs)} obs.
                    </span>
                    <span className="whitespace-nowrap flex items-center gap-1">
                      <Leaf size={11} color="white" aria-hidden="true" />
                      {formatNumberFull(perimetreSupra.nbEspeces)} esp.
                    </span>
                  </div>
                  {/* `cdRef === null` (taxon non rattaché à ce rang, ~1,7 % spike 10-1)
                      ⇒ bloc SANS lien : jamais de lien cassé (UX §7). Le toggle-off, lui,
                      reste disponible : la sortie du périmètre ne dépend pas de
                      l'existence d'une fiche. */}
                  {perimetreSupra.cdRef !== null && (
                    <LienInterne
                      href={taxonFicheHref(
                        perimetreSupra.rang,
                        perimetreSupra.cdRef,
                        fromHref,
                        // Story `backlog-filtres-especes-11-heritage-fiche` : taxonomie tronquée au
                        // nœud sur le catalogue (domaine, jamais `catalogueObs`, INV-010).
                        heritageDepuisAccueil(fromHref, { rang: perimetreSupra.rang, nom: perimetreSupra.nom, catalogue })
                      )}
                      aria-label={`Ouvrir la fiche de ${fr}`}
                      title="Ouvrir la fiche taxon"
                      className="pointer-events-auto shrink-0 p-1.5 rounded-lg transition-all duration-300 bg-white/20 hover:bg-white/30 hover:drop-shadow-lg inline-flex items-center justify-center"
                    >
                      <FileText size={20} color="#ffffff" aria-hidden="true" />
                    </LienInterne>
                  )}
                </div>
              </div>
            </section>
          </DashboardErrorBoundary>
          )
        })()}
      </div>

      {/* Région scrollable : liste virtualisée OU états dégradés.
          `data-liste-region` est un attribut de CONTRAT (patron `data-kpi-valeur`) : la spec
          mobile de backlog-mobile-2 mesure cette région (AC2) sans s'ancrer sur une classe. */}
      <div
        ref={scrollRef}
        data-liste-region
        // Story `backlog-filtres-especes-7` (AC7) : pendant le calcul, la liste précédente reste,
        // atténuée ; jamais une liste vide intermédiaire.
        aria-busy={observation.enCalcul || undefined}
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100 px-3 pb-4 transition-opacity${observation.enCalcul ? ' opacity-50' : ''}`}
      >
        {/* Chargement */}
        {loading && (
          <div className="modern-card shadow-lg p-4 text-center mt-2">
            <Spinner taille={32} surface="catalogue" className="mx-auto mb-3" />
            <p className="data-label-unified font-medium text-sm">Chargement du catalogue…</p>
          </div>
        )}

        {/* Erreur réseau (message non bloquant) */}
        {!loading && error && (
          <div className="modern-card shadow-lg p-4 text-center mt-2">
            <p className="data-label-unified font-medium text-sm text-gray-600">
              Le catalogue d&apos;espèces n&apos;a pas pu être chargé.
            </p>
          </div>
        )}

        {/* Catalogue vide (état légitime, pas une erreur) */}
        {!loading && !error && catalogue.length === 0 && (
          <div className="modern-card shadow-lg p-4 text-center mt-2">
            <p className="data-label-unified font-medium text-sm">Aucune espèce à afficher</p>
          </div>
        )}

        {/* Filtres / recherche sans résultat */}
        {!loading && !error && catalogue.length > 0 && count === 0 && (
          <div className="modern-card shadow-lg p-4 text-center mt-2">
            <p className="data-label-unified font-medium text-sm mb-3">
              Aucune espèce ne correspond à ces filtres.
            </p>
            <button
              type="button"
              onClick={handleReset}
              className="px-4 py-2 rounded-xl bg-gradient-primary text-(--color-on-degrade) text-sm font-semibold shadow-lg hover:drop-shadow-lg transition-all duration-200"
            >
              Réinitialiser
            </button>
          </div>
        )}

        {/* Liste virtualisée — seules ~20-30 cards montées */}
        {!loading && !error && count > 0 && (
          <div
            data-liste-especes
            data-tour="especes.liste"
            style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative', width: '100%' }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const espece = filtered[virtualRow.index]
              return (
                <div
                  key={espece.cd_ref}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`,
                    paddingBottom: '6px',
                  }}
                >
                  <CardEspece
                    espece={espece}
                    pilule={statutsCarte.pilule}
                    selected={activeNode?.rang === 'espece' && activeNode.cdRef === espece.cd_ref}
                    onSelect={handleSelectEspece}
                    fromHref={fromHref}
                    ancienNom={espece.ancienNom}
                    comptesMasques={comptesMasques}
                  />
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
