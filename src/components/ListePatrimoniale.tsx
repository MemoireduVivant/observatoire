// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useState, useMemo } from 'react'
import { Shield, MousePointerClick } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { filterObservations } from '../utils/filterUtils'
import { buildSpeciesRepresentatives } from '../utils/dataJoiner'
import { isValueInFilter } from '../utils/filterHelpers'
import { formatNumberFull } from '../utils/formatters'
import { LR_COLORS, getContrastTextColor } from '../utils/colors'
import { lrSeverityRank } from '../lib/especeStatuts'
import { libelleCategorieLR, LIBELLE_COURT_DISPARUE } from '../utils/lrMapping'
import { hasProtectionStatut } from '../lib/statutProtection'

import NoDataAnimation from './NoDataAnimation'
import { FicheTaxonLink } from './FicheTaxonLink'
import { especeKeyFeed } from '@/lib/especeComptable'
import { PAS_SUR_CETTE_LISTE, type ColonneLr } from '@/lib/colonnesLr'
import { comparerNomsAffiches, nomAffichableTaxon, type NomAffichable } from '@/lib/nomsFr/nomAffichableTaxon'

// ─── Constantes hors composant (références stables) ─────────────────────────

// Rang de sévérité UICN complet, fini et NaN-safe (story 20-4). Source unique = le canonique
// `lrSeverityRank` de `especeStatuts.ts` (CR<EN<VU<NT<LC<DD<NA=NE). On repli le sentinel
// `Infinity` (code inconnu/null) sur `999` fini : `aO - bO` ne peut jamais valoir NaN
// (`Infinity - Infinity`), le départage `nbObs` reste toujours atteignable (AC6).
const lrSortRank = (code: string | null): number => {
  const r = lrSeverityRank(code ?? '')
  return Number.isFinite(r) ? r : 999
}

// Colonnes de Listes rouges (story backlog-liste-patrimoniale-colonnes-lr, AC4) : « Pas sur cette
// liste » trie après TOUT code, inconnu compris (999), et dans les deux sens.
const RANG_ABSENT = 1000

/** Aucune colonne : référence stable, le rendu sans réglage reste strictement celui d'avant. */
const AUCUNE_COLONNE: readonly ColonneLr[] = []

// ⛔ Story 28-3.7 (revue adverse) — PAS de map de libellés privée ici. Celle qui vivait à
// cette place portait **5** codes (`CR EN VU NT DD`) quand `LR_COLORS` en rend **8** : une
// espèce PROTÉGÉE dont la Liste rouge vaut `LC` ou `NA` entre dans la liste par
// `isProtected`, son badge est donc rendu — et il annonçait « Liste rouge : LC », c'est-à-dire
// deux lettres épelées par le lecteur d'écran, pendant que son infobulle rendait un `<div>`
// VIDE. Les deux cas sont dans la fixture unitaire depuis la story 20-4 (`sp-LCp`, `sp-NAp`).
// ⛔ Ne PAS « réparer » en complétant une seconde map : elle divergeait aussi de la surface de
// parité sur 2 codes des 5 qu'elle portait (`CR` → « En danger critique d'extinction » ici
// contre « En danger critique » sur la fiche taxon ; `NT` → « Quasi menacé » contre « Quasi
// menacée »), donc le même code se nommait de deux façons selon la page. Source unique =
// `getIucnCategoryLabel` (`IUCN_CATEGORY_LABELS`), déjà lu par `TaxonEspecesTable` — c'est ce
// qui rend la « parité stricte » de D6 vraie au lieu d'être affirmée.

// ─── Types ───────────────────────────────────────────────────────────────────

interface ListePatrimonialeProps {
  codeZone: string
  noCard?: boolean
  actionsSlot?: React.ReactNode
  fromHref?: string | null
  /**
   * Colonnes de Listes rouges réglées dans l'admin (story backlog-liste-patrimoniale-colonnes-lr),
   * résolues UNE fois par la page serveur, en-têtes compris. L'export lit la même liste. Absent :
   * aucune colonne de plus.
   */
  colonnesLr?: readonly ColonneLr[]
}

interface PatrimonialeRow {
  cdRef: string
  nomValide: string
  /**
   * Le nom AFFICHÉ (série `backlog-noms-fr`, D-N1, D-N4) : le nom français en principal, le latin
   * en second ; sans nom français, le latin seul, une fois. Jamais une valeur : le clic pose `cdRef`.
   * Clé du tri « Espèce » (suite « tris ») : la colonne trie sur ce qu'elle montre.
   */
  nom: NomAffichable
  groupe: string
  statutLR: string | null
  labelLR: string | null
  /** `Lb Type Statut` de la ligne retenue : la liste qui a donné le statut (infobulle, AC4). */
  listeLR: string | null
  isProtected: boolean
  nbObs: number
  derniereAnnee: number | null
  /**
   * Le code de chaque colonne réglée, par clé de liste, lu dans `lrParListe` du REPRÉSENTANT
   * (même `cd_ref` réel que le verdict). Clé absente : pas de ligne dans cette liste.
   */
  codesParListe: Readonly<Record<string, string>>
  /**
   * Les observations de chaque `cd_ref` réel replié sur la ligne (l'espèce et ses SSES). La
   * sélection `selectedEspece` porte sur un `cd_ref` brut : la ligne est en valeur dès qu'un de
   * ses `cd_ref` est choisi, et le compteur d'en-tête ne somme que ceux-là, comme le reste de la page.
   */
  obsParCdRef: ReadonlyMap<string, number>
}

/** Tri d'une colonne de Liste rouge : `lr:` suivi de la clé de liste. */
type SortFieldListe = `lr:${string}`
type SortField = 'nom' | 'groupe' | 'statutLR' | 'nbObs' | 'derniereAnnee' | SortFieldListe
type SortDir = 'asc' | 'desc'

// ─── Sous-composant badge LR ─────────────────────────────────────────────────

function LrBadge({ code, liste }: { code: string | null; liste: string | null }) {
  const [show, setShow] = useState(false)
  if (!code || !(code in LR_COLORS)) return null
  const libelle = libelleCategorieLR(code)
  // Story backlog-lr-badge-disparues-infobulle (AC3) : une disparue dit en clair ce qu'elle
  // est (« RE disparue »). Un code de deux lettres en tête d'un tableau trié par gravité se
  // lisait comme une catégorie de menace parmi d'autres.
  const court = Object.hasOwn(LIBELLE_COURT_DISPARUE, code) ? LIBELLE_COURT_DISPARUE[code] : undefined
  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- aucun geste : le survol montre une infobulle dont le libellé est déjà l'`aria-label` du badge
    <span
      className="relative inline-block"
      onMouseEnter={() => setShow(true)}
      onMouseLeave={() => setShow(false)}
    >
      <span
        // Story prep-postepic9-2-a11y AC2 — texte accessible (≥ 4.5:1) au lieu de
        // `text-white` systématique : `text-white` tombait à 1.84–2.95:1 sur les
        // fonds clairs (VU #f46d43, NT #fdae61, gris non-évalués). La palette
        // (LR_COLORS) reste inchangée — seule la couleur de texte s'adapte au fond.
        //
        // Story 28-3.7 (D6) — `aria-label` porteur du LIBELLÉ, parité stricte avec
        // `TaxonEspecesTable.tsx:129-134`. L'infobulle ci-dessous est pilotée par
        // `onMouseEnter`/`onMouseLeave` : au doigt, AUCUN geste ne la révèle, donc le
        // libellé n'existait que pour la souris (fait F12). ⛔ L'infobulle N'EST PAS
        // retirée — elle sert la souris, son retrait serait une régression desktop
        // gratuite. ⛔ `title` reste le CODE, pas le libellé : c'est le seul écart
        // assumé à la parité, et il est verrouillé par `ListePatrimoniale.test.tsx`
        // (`getAllByTitle('CR')`, `getAllByTitle('EN')`) — un `title` de libellé ne
        // répare d'ailleurs rien au doigt, où l'attribut est inerte.
        // ⛔ `role="img"` OBLIGATOIRE, et ce n'est pas de la décoration de balise : un `<span>`
        // nu a le rôle `generic`, sur lequel ARIA 1.2 **interdit** `aria-label` — les moteurs
        // ne calculent alors aucun nom accessible, et l'attribut est posé sans être annoncé.
        // Le test d'AC9 interroge l'ATTRIBUT (`getByLabelText`), jamais le nom calculé : il
        // serait donc vert sur un badge muet. `role="img"` fait du badge un nœud atomique dont
        // le nom EST le libellé, ce qui est précisément la promesse de la story.
        // Libellé : `libelleCategorieLR`, qui lit `IUCN_CATEGORY_LABELS` (parité avec la fiche)
        // et nomme en plus `CR*` (« Peut-être disparue »), que cette table laisse sans nom.
        role="img"
        aria-label={`Liste rouge : ${libelle}`}
        className="px-2 py-0.5 rounded-full text-xs font-bold cursor-help whitespace-nowrap"
        style={{ backgroundColor: LR_COLORS[code], color: getContrastTextColor(LR_COLORS[code]) }}
        title={code}
      >
        {code}
        {court && <span className="font-medium"> {court}</span>}
      </span>
      {show && (
        // Story backlog-lr-badge-disparues-infobulle (AC4) : l'infobulle s'ouvre À DROITE du
        // badge, centrée sur la ligne. ⛔ Jamais au-dessus (`bottom-full`) ni en dessous : elle
        // recouvrait la ligne voisine, et le chef de projet de Cap Biodiversité a lu le `CR` du
        // Butor étoilé comme le statut de la Pie-grièche grise, la ligne du dessus. À droite,
        // elle ne couvre que les colonnes de SA ligne ; sa hauteur (deux lignes en `text-xs`)
        // reste sous celle d'une ligne du tableau, que fixe le bouton Fiche (36 px + padding).
        <div
          role="tooltip"
          className="absolute z-50 left-full top-1/2 -translate-y-1/2 ml-2 pointer-events-none"
        >
          <div className="bg-white/95 backdrop-blur-md rounded-lg px-2.5 py-1 text-xs leading-4 shadow-xl whitespace-nowrap" style={{ border: `1px solid ${LR_COLORS[code]}30` }}>
            <div className="font-semibold flex items-center gap-1.5 text-gray-800">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: LR_COLORS[code] }} />
              {code} · <span className="font-normal">{libelle}</span>
            </div>
            {/* La liste qui a donné le statut, telle que la base la nomme (`Lb Type Statut`).
                ⚠️ Pas de nom de région : la base n'en porte pas (`cd_sig` est un code, et la
                table `cd_sig → région` est interdite, cf. `libellePorteeAffichee`). */}
            {liste && <div className="text-gray-600">{liste}</div>}
          </div>
        </div>
      )}
    </span>
  )
}

// ─── Composant principal ─────────────────────────────────────────────────────

export default function ListePatrimoniale({ codeZone, noCard = false, actionsSlot, fromHref, colonnesLr = AUCUNE_COLONNE }: ListePatrimonialeProps) {
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  // Amendement du 2026-10-11 : des colonnes réglées REMPLACENT « Statut LR »,
  // le tableau ne montre que les listes cochées dans l'admin, et se trie d'abord sur la première.
  // Sans réglage, « Statut LR » (le verdict) reste la colonne et le tri par défaut.
  const avecColonnes = colonnesLr.length > 0
  const triDefaut: SortField = avecColonnes ? `lr:${colonnesLr[0].cle}` : 'statutLR'
  const [sortChoisi, setSortChoisi] = useState<SortField | null>(null)
  // Un tri choisi sur une colonne qui n'est plus rendue (réglage prévisualisé) retombe sur le défaut.
  const sortField: SortField =
    sortChoisi === null ||
    (sortChoisi === 'statutLR' && avecColonnes) ||
    (sortChoisi.startsWith('lr:') && !colonnesLr.some((c) => `lr:${c.cle}` === sortChoisi))
      ? triDefaut
      : sortChoisi
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 50

  // Calcul des lignes patrimoniales
  const rows = useMemo((): PatrimonialeRow[] => {
    if (!communeData || !speciesData) return []
    const commune = communeData.get(codeZone)
    if (!commune) return []

    // Highlight-filter, comme « Liste des espèces » (`useFilteredSpecies`) : ignorer selectedEspece
    // pour garder toutes les lignes visibles, la ligne cliquée se met en valeur, les autres se grisent.
    const filtered = filterObservations(commune.observations, speciesData, { ...filters, selectedEspece: null })

    // Story 20-9 (ADR-20-04) : repli infra-spécifique → espèce parente. Une SSES et son
    // espèce (ES) partagent le même `Cd Ref Sp` et sont regroupées sur UNE ligne d'espèce,
    // en cohérence avec le KPI « nombre d'espèces » (20-2) et les autres affichages
    // territoire déjà foldés (top espèces / swarm / arbre, 20-3). Le représentant (un
    // `cd_ref` RÉEL) porte le nom, le groupe, la navigation ET le statut (LR + protection) :
    // on replie le Set de comptage, on lit le statut sur un seul cd_ref réel — jamais de
    // statut synthétique mergé (verrou anti faux-positif protégé, 20-5).
    const reps = buildSpeciesRepresentatives(filtered, speciesData)

    // 2. Agréger nbObs et maxYear par cd_ref_sp (repli gracieux `?? Cd Ref` sans la colonne).
    //    Garde alignée sur `buildSpeciesRepresentatives` : on ignore les obs dont `Cd Ref`
    //    n'a pas d'entrée `speciesData`, sinon un `cd_ref_sp` pourrait exister dans l'agrégat
    //    sans représentant dans `reps` (ligne fantôme). Cf. Dev Notes piège n°1.
    const spStats = new Map<string, { nbObs: number; maxYear: number; obsParCdRef: Map<string, number> }>()
    filtered.forEach(obs => {
      if (!speciesData.has(obs['Cd Ref'])) return
      const sp = especeKeyFeed(obs)
      if (sp === null) return // non-espèce : hors liste patrimoniale (Q1-bis)
      const existing = spStats.get(sp)
      if (existing) {
        existing.nbObs += obs['Nb Obs']
        existing.maxYear = Math.max(existing.maxYear, obs['An Obs'] ?? 0)
        existing.obsParCdRef.set(obs['Cd Ref'], (existing.obsParCdRef.get(obs['Cd Ref']) ?? 0) + obs['Nb Obs'])
      } else {
        spStats.set(sp, {
          nbObs: obs['Nb Obs'],
          maxYear: obs['An Obs'] ?? 0,
          obsParCdRef: new Map([[obs['Cd Ref'], obs['Nb Obs']]]),
        })
      }
    })

    // 3. Filtrer aux espèces patrimoniales — statut lu sur le REPRÉSENTANT (cd_ref réel).
    const result: PatrimonialeRow[] = []
    spStats.forEach((stats, cdRefSp) => {
      const representant = reps.get(cdRefSp)
      if (!representant) return  // ceinture+bretelles (garde d'agrégation alignée sur reps)
      const sp = speciesData.get(representant)
      if (!sp) return

      // Appartenance : le verdict que `joinSpeciesData` a tranché avec la définition de
      // l'instance (story backlog-patrimoniale-definition-instance). L'export lit le même.
      if (!sp.patrimoniale) return

      const lrCode = sp.listeRouge?.['Code Statut'] ?? null
      // Protégé = regroupement `Protection` (PN/PR) uniquement — définition correcte
      // partagée (story 20-5). Sert la colonne, plus l'appartenance.
      const isProtected = hasProtectionStatut(sp.statuts)
      // Une lecture par liste, jamais un verdict (INV-007) : `lrParListe` a déjà choisi, par la
      // règle partagée, la ligne de chaque liste. `?.` : une SpeciesData fabriquée hors jointure.
      const codesParListe: Record<string, string> = {}
      for (const { cle } of colonnesLr) {
        const code = sp.lrParListe?.[cle]?.['Code Statut']?.trim()
        if (code) codesParListe[cle] = code
      }

      const cdRefNum = Number(representant)
      result.push({
        cdRef: representant,
        nomValide: sp.nomValide,
        nom: nomAffichableTaxon({
          rang: 'espece',
          latin: sp.nomValide,
          nomVern: sp.nomVern,
          cdRef: Number.isFinite(cdRefNum) ? cdRefNum : null,
        }),
        groupe: sp.group2 || sp.groupe || '',
        statutLR: lrCode,
        labelLR: sp.listeRouge?.['Label Statut'] ?? null,
        listeLR: sp.listeRouge?.['Lb Type Statut']?.trim() || null,
        isProtected,
        nbObs: stats.nbObs,
        derniereAnnee: stats.maxYear,
        codesParListe,
        obsParCdRef: stats.obsParCdRef,
      })
    })

    // 4. Tri par défaut : sévérité UICN complète (CR→EN→VU→NT→LC→DD→NA/NE→inconnu),
    //    puis nbObs desc. Rang fini/NaN-safe (story 20-4 AC3/AC6).
    result.sort((a, b) => {
      const aLROrder = lrSortRank(a.statutLR)
      const bLROrder = lrSortRank(b.statutLR)
      if (aLROrder !== bLROrder) return aLROrder - bLROrder
      return b.nbObs - a.nbObs
    })

    return result
  }, [communeData, speciesData, codeZone, filters, colonnesLr])

  // Tri interactif
  const sortedRows = useMemo(() => {
    const sorted = [...rows]
    sorted.sort((a, b) => {
      let cmp = 0
      if (sortField === 'statutLR') {
        const aO = lrSortRank(a.statutLR)
        const bO = lrSortRank(b.statutLR)
        cmp = aO - bO
        if (cmp === 0) cmp = b.nbObs - a.nbObs  // nbObs desc comme départage
      } else if (sortField === 'nbObs') {
        cmp = a.nbObs - b.nbObs
      } else if (sortField === 'derniereAnnee') {
        cmp = (a.derniereAnnee ?? 0) - (b.derniereAnnee ?? 0)
      } else if (sortField.startsWith('lr:')) {
        const cle = sortField.slice(3)
        const aCode = a.codesParListe[cle]
        const bCode = b.codesParListe[cle]
        // « Pas sur cette liste » reste en dernier dans les deux sens : ce n'est pas un degré de
        // gravité, l'inverser le mettrait en tête d'un tri décroissant.
        if (!aCode !== !bCode) return aCode ? -1 : 1
        cmp = (aCode ? lrSortRank(aCode) : RANG_ABSENT) - (bCode ? lrSortRank(bCode) : RANG_ABSENT)
        // nbObs décroissant comme départage, comme « Statut LR ».
        if (cmp === 0) cmp = b.nbObs - a.nbObs
      } else if (sortField === 'nom') {
        cmp = comparerNomsAffiches(a.nom, b.nom)
      } else {
        cmp = a.groupe.localeCompare(b.groupe)
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
    return sorted
  }, [rows, sortField, sortDir])

  // Pagination
  const totalPages = Math.ceil(sortedRows.length / itemsPerPage)
  const startIndex = (currentPage - 1) * itemsPerPage
  const paginatedRows = sortedRows.slice(startIndex, startIndex + itemsPerPage)

  const handleSort = (field: SortField) => {
    if (field === sortField) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    } else {
      setSortChoisi(field)
      setSortDir('asc')
    }
    setCurrentPage(1)
  }

  const sortArrow = (field: SortField) => {
    if (field !== sortField) return null
    // R7 AC7 (W4 deferred-work) : flèche visuelle masquée aux lecteurs d'écran
    // — l'attribut `aria-sort` porte la sémantique sur le <th> correspondant.
    return (
      <span aria-hidden="true">{sortDir === 'asc' ? ' ↑' : ' ↓'}</span>
    )
  }

  // R7 AC7 — `aria-sort` (WAI-ARIA) sur les colonnes triables pour les lecteurs
  // d'écran. Renvoie `'none'` (pas trié), `'ascending'` ou `'descending'`.
  const ariaSortFor = (field: SortField): 'none' | 'ascending' | 'descending' => {
    if (field !== sortField) return 'none'
    return sortDir === 'asc' ? 'ascending' : 'descending'
  }

  // Sélection testée sur chaque `cd_ref` réel de la ligne : une SSES choisie ailleurs (« Liste des
  // espèces », URL) allume la ligne de son espèce. Même test de vérité que `SpeciesTable`.
  const selection = filters.selectedEspece
  const obsSelectionnees = (row: PatrimonialeRow): number => {
    if (!selection) return 0
    let n = 0
    row.obsParCdRef.forEach((nb, cdRef) => { if (isValueInFilter(selection, cdRef)) n += nb })
    return n
  }
  const estSelectionnee = (row: PatrimonialeRow): boolean =>
    !!selection && [...row.obsParCdRef.keys()].some(cdRef => isValueInFilter(selection, cdRef))

  // Le compteur d'en-tête porte sur la sélection quand une espèce est cliquée, comme « Liste des
  // espèces » : les observations des seuls `cd_ref` choisis, le chiffre que filtre le reste de la page.
  const lignesComptees = selection ? sortedRows.filter(estSelectionnee) : sortedRows
  const obsComptees = selection
    ? lignesComptees.reduce((sum, r) => sum + obsSelectionnees(r), 0)
    : sortedRows.reduce((sum, r) => sum + r.nbObs, 0)

  // AC5 (story backlog-liste-patrimoniale-colonnes-lr) : avec des colonnes de Listes rouges, le
  // tableau s'élargit et défile seul ; la colonne du nom reste FIGÉE à gauche pour qu'on sache
  // toujours de quelle espèce on lit les statuts. Fond OPAQUE (le texte des colonnes défilantes
  // passerait dessous), qui reprend le surlignage de survol de la ligne. Sans colonne : rien ne
  // change, la colonne n'est pas figée.
  // ⚠️ Figée selon la largeur du TABLEAU (requête de conteneur, sous 64rem), pas de la fenêtre :
  // à pleine largeur le tableau tient sans défiler, et un fond opaque y faisait un bloc blanc sur
  // le fond vitré de la carte (constaté au navigateur, 1383 px, trois colonnes) ; mais la
  // comparaison pose deux tableaux de ~580 px côte à côte sur un écran large, et ceux-là défilent.
  const figer = colonnesLr.length > 0
  const thFige = figer ? ' @max-5xl:sticky @max-5xl:left-0 @max-5xl:z-20 @max-5xl:bg-white' : ''

  if (rows.length === 0) {
    const emptyContent = (
      <>
        {(!noCard || actionsSlot) && (
          <h3 className="text-xl font-semibold mb-4 flex items-center gap-2">
            <Shield size={20} color="var(--color-accent-ink-site)" />
            <span className="text-gradient">Espèces patrimoniales</span>
          </h3>
        )}
        <div className="py-8">
          <NoDataAnimation message="Aucune espèce patrimoniale identifiée" portee="territoire" />
        </div>
      </>
    )

    return noCard ? (
      <div className="fade-in-up">{emptyContent}</div>
    ) : (
      <div className="modern-card shadow-xl fade-in-up">{emptyContent}</div>
    )
  }

  const mainContent = (
    <>
      <div className="flex justify-between items-center mb-6">
        {(!noCard || actionsSlot) && (
          <h3 className="text-xl font-semibold flex items-center gap-2">
            <Shield size={20} color="var(--color-accent-ink-site)" />
            <span className="text-gradient">Espèces patrimoniales</span>
          </h3>
        )}
        <div className={`flex items-center gap-3 flex-wrap ${noCard && !actionsSlot ? 'w-full justify-center' : ''}`}>
          <span className="species-count-title hidden sm:inline">
            {formatNumberFull(lignesComptees.length)} espèces • {formatNumberFull(obsComptees)} observations
          </span>
          {/* Story 8-3 D6 cas A : badge unifié couvrant les deux affordances
              (colonne Fiche → navigation vs reste de la ligne → filtre). */}
          <span
            className="desktop-only-inline-flex items-center gap-1 h-6 text-xs font-medium rounded-full px-2 whitespace-nowrap"
            style={{ color: 'var(--color-accent-ink-site)', border: '1px solid var(--color-accent-ink-site)' }}
          >
            <MousePointerClick size={12} />
            <span>
              Cliquez sur l&apos;icône <strong>Fiche</strong> pour voir l&apos;espèce · cliquez ailleurs sur la ligne pour filtrer
            </span>
          </span>
          {actionsSlot}
        </div>
      </div>

      <div className={`overflow-x-auto${figer ? ' @container' : ''}`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200/50">
              <th
                aria-sort={ariaSortFor('nom')}
                className={`text-left py-3 px-2 font-medium text-gray-700 cursor-pointer hover:bg-white/20 rounded${thFige}`}
                onClick={() => handleSort('nom')}
              >
                {/* Série `backlog-noms-fr` (D-N1) : la colonne nomme l'espèce, le français
                    d'abord, le latin quand il n'y a pas de nom français. Un seul libellé, à
                    toutes les largeurs (c'était déjà le libellé court de la story 28-3.7). */}
                Espèce
                {sortArrow('nom')}
              </th>
              <th className="text-left py-3 px-2 font-medium text-gray-700 hidden sm:table-cell">
                Nom scientifique
              </th>
              <th
                aria-sort={ariaSortFor('groupe')}
                className="text-left py-3 px-2 font-medium text-gray-700 cursor-pointer hover:bg-white/20 rounded hidden sm:table-cell"
                onClick={() => handleSort('groupe')}
              >
                Groupe{sortArrow('groupe')}
              </th>
              {!avecColonnes && (
                <th
                  aria-sort={ariaSortFor('statutLR')}
                  className="text-left py-3 px-2 font-medium text-gray-700 cursor-pointer hover:bg-white/20 rounded"
                  onClick={() => handleSort('statutLR')}
                >
                  <span className="hidden sm:inline">Statut LR</span>
                  <span className="sm:hidden">LR</span>
                  {sortArrow('statutLR')}
                </th>
              )}
              {/* Colonnes de Listes rouges réglées (story backlog-liste-patrimoniale-colonnes-lr,
                  AC4), à la place du verdict, dans l'ordre réglé. Visibles à toutes les largeurs (AC5). */}
              {colonnesLr.map(({ cle, libelle }) => (
                <th
                  key={cle}
                  aria-sort={ariaSortFor(`lr:${cle}`)}
                  className="text-left py-3 px-2 font-medium text-gray-700 cursor-pointer hover:bg-white/20 rounded"
                  onClick={() => handleSort(`lr:${cle}`)}
                >
                  {libelle}
                  {sortArrow(`lr:${cle}`)}
                </th>
              ))}
              {/* Story 28-3.7 (D2, levier 1) — colonne masquée sous `sm`. Elle coûtait
                  **92 px sur 381** pour afficher une icône de 16, et c'est son LIBELLÉ
                  d'en-tête qui fixait cette largeur (fait F7). ⛔ Rien n'est perdu :
                  l'indication de protection est REPLIÉE dans la cellule du nom
                  (`sm:hidden`, ci-dessous). Masquer sans replier serait une composition
                  dépendante du viewport, interdite par D6 de l'Epic 28. */}
              <th className="text-center py-3 px-2 font-medium text-gray-700 hidden sm:table-cell">
                Protection
              </th>
              <th
                aria-sort={ariaSortFor('nbObs')}
                className="text-right py-3 px-2 font-medium text-gray-700 cursor-pointer hover:bg-white/20 rounded"
                onClick={() => handleSort('nbObs')}
              >
                {/* ⛔ Story 28-3.7 — PAS de libellé court ici, et c'est une MESURE, pas un
                    oubli. D2 (levier 2) prescrit d'appliquer les libellés courts « et de
                    mesurer après chacun » : mesuré le 2026-09-06 à 360 px, cette colonne
                    vaut **52 px avec « Nb obs » comme avec « Obs. »** — sa largeur est
                    fixée par le contenu des cellules (« 1 240 »), jamais par l'en-tête.
                    Le raccourci ne rendait donc aucun pixel, et il déplaçait la cible de
                    `getByText(/Nb obs/)` du `<th>` vers un `<span>`, faisant rougir le test
                    « alterne asc/desc en cliquant deux fois sur le même en-tête » — que
                    l'AC10 de la story interdit d'ajuster. */}
                Nb obs{sortArrow('nbObs')}
              </th>
              <th
                aria-sort={ariaSortFor('derniereAnnee')}
                className="text-right py-3 px-2 font-medium text-gray-700 cursor-pointer hover:bg-white/20 rounded hidden sm:table-cell"
                onClick={() => handleSort('derniereAnnee')}
              >
                Dernière année{sortArrow('derniereAnnee')}
              </th>
              {/* Story 8-3 AC1 : colonne Fiche (FicheTaxonLink variant row-action). */}
              <th
                scope="col"
                className="text-left py-3 px-2 pl-3 font-medium text-gray-700 border-l border-gray-200/40 w-20"
              >
                Fiche
              </th>
            </tr>
          </thead>
          <tbody>
            {paginatedRows.map((row, index) => {
              const isSelected = estSelectionnee(row)
              const isDimmed = !isSelected && (
                !!selection ||
                (filters.selectedRedListCategory && row.statutLR && !isValueInFilter(filters.selectedRedListCategory, row.statutLR))
              )
              const selBg = isSelected ? 'bg-(--color-accent)' : ''
              return (
                <tr
                  key={row.cdRef}
                  onClick={() => applyFilterEvent({ filterKey: 'selectedEspece', value: row.cdRef, source: 'ListePatrimoniale' })}
                  // Story backlog-lr-badge-disparues-infobulle (AC4) : la ligne survolée est
                  // SURLIGNÉE, teinte d'accent du tenant : `hover:bg-white/10` ne se voyait pas sur
                  // le fond de carte, et l'œil ne savait pas à quelle ligne rattacher l'infobulle.
                  className={`transition-colors cursor-pointer${figer ? ' group' : ''} ${
                    isSelected
                      ? 'text-(--color-on-accent)'
                      : isDimmed
                        ? 'text-gray-300 hover:bg-(--color-accent)/10 border-b border-gray-100/30'
                        : 'hover:bg-(--color-accent)/10 border-b border-gray-100/30'
                  } ${!isSelected && index % 2 === 0 ? 'bg-white/5' : ''}`}
                >
                  <td className={`py-3 px-2 font-medium ${isSelected ? `text-(--color-on-accent) ${selBg} rounded-l-lg` : 'text-gray-800'}${
                    figer
                      ? ` @max-5xl:sticky @max-5xl:left-0 @max-5xl:z-10${isSelected ? '' : ' @max-5xl:bg-white @max-5xl:group-hover:bg-[color-mix(in_srgb,var(--color-accent)_10%,white)]'}`
                      : ''
                  }`}>
                    {/* D-N10 : le latin d'une espèce en italique, qu'il soit principal ou second. */}
                    <span data-nom-principal className={row.nom.secondaire === null && row.nom.italique ? 'italic' : undefined}>
                      {row.nom.principal}
                    </span>
                    {row.nom.secondaire !== null && (
                      <div className={`text-xs mt-0.5 sm:hidden italic ${isSelected ? 'text-(--color-on-accent)/80' : 'text-gray-500'}`}>
                        {row.nom.secondaire}
                      </div>
                    )}
                    {/* Story 28-3.7 (D2) — repli des DEUX colonnes masquées sous `sm` dont
                        AC2 exige qu'elles restent lisibles : le groupe (`hidden sm:table-cell`
                        depuis l'origine, et JAMAIS replié jusqu'ici) et l'indication de
                        protection (masquée par cette story). Patron `SpeciesTable.tsx:206-224`.
                        ⛔ L'indication de protection est un MOT, pas un second `<Shield>` :
                        l'icône dupliquée aurait porté le compte de boucliers rendus à 9 pour
                        9 lignes de données et fait rougir `ListePatrimoniale.test.tsx`
                        (« n'affiche pas l'icône Shield pour les espèces non protégées »,
                        `shields.length < rows.length - 1`), que l'AC10 de la story interdit
                        d'ajuster. Un mot dit d'ailleurs au doigt ce qu'une icône sans libellé
                        ne dit pas. */}
                    <div className={`text-xs mt-0.5 sm:hidden ${isSelected ? 'text-(--color-on-accent)/80' : 'text-gray-600'}`}>
                      {row.groupe || '—'}
                      {row.isProtected && (
                        <> · <span className="font-medium">Protégée</span></>
                      )}
                    </div>
                  </td>
                  {/* Le latin en colonne quand le principal est français ; sinon il est déjà dans la
                      colonne « Espèce » : jamais deux fois le même nom sur la ligne (D-N1). */}
                  <td className={`py-3 px-2 hidden sm:table-cell ${isSelected ? selBg : ''}`}>
                    {row.nom.secondaire !== null ? (
                      <em className={isSelected ? 'text-(--color-on-accent)/80' : 'text-gray-500'}>{row.nom.secondaire}</em>
                    ) : (
                      <span className={isSelected ? 'text-(--color-on-accent)/80' : 'text-gray-500'}>—</span>
                    )}
                  </td>
                  <td className={`py-3 px-2 hidden sm:table-cell ${isSelected ? `text-(--color-on-accent)/80 ${selBg}` : 'text-gray-600'}`}>
                    {row.groupe || '—'}
                  </td>
                  {!avecColonnes && (
                    <td className={`py-3 px-2 ${isSelected ? selBg : ''}`}>
                      <LrBadge code={row.statutLR} liste={row.listeLR} />
                    </td>
                  )}
                  {colonnesLr.map(({ cle, libelle }) => {
                    const code = row.codesParListe[cle]
                    return (
                      <td key={cle} className={`py-3 px-2 ${isSelected ? selBg : ''}`}>
                        {/* Une cellule n'est jamais vide (AC4) : le badge de SA liste, sinon le
                            dire. Un code hors rampe s'écrit en clair plutôt que de disparaître. */}
                        {code && code in LR_COLORS ? (
                          <LrBadge code={code} liste={libelle} />
                        ) : code ? (
                          <span className="text-xs font-semibold">{code}</span>
                        ) : (
                          <span className={`text-xs ${isSelected ? 'text-(--color-on-accent)/80' : 'text-gray-500'}`}>
                            {PAS_SUR_CETTE_LISTE}
                          </span>
                        )}
                      </td>
                    )
                  })}
                  <td className={`py-3 px-2 text-center hidden sm:table-cell ${isSelected ? selBg : ''}`}>
                    {row.isProtected ? (
                      <Shield size={16} color={isSelected ? 'var(--color-on-accent)' : 'var(--color-accent-ink-site)'} className="inline-block" />
                    ) : null}
                  </td>
                  <td className={`py-3 px-2 text-right font-medium ${isSelected ? `text-(--color-on-accent) ${selBg}` : 'text-gray-800'}`}>
                    {formatNumberFull(row.nbObs)}
                  </td>
                  <td className={`py-3 px-2 text-right hidden sm:table-cell ${isSelected ? `text-(--color-on-accent)/80 ${selBg}` : 'text-gray-600'}`}>
                    {(row.derniereAnnee ?? 0) > 0 ? row.derniereAnnee : '—'}
                  </td>
                  {/* Story 8-3 AC1/AC2/AC7/AC9 : cellule Fiche FicheTaxonLink variant
                      row-action. stopPropagation neutralise <tr onClick> aussi bien sur
                      l'icône que sur le padding de la cellule (cf. code review 2026-05-26
                      D1 — sinon clic dans le padding bubble et déclenche selectedEspece). */}
                  <td
                    className={`py-3 px-2 pl-3 border-l border-gray-200/40 ${isSelected ? `${selBg} rounded-r-lg` : ''}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <FicheTaxonLink
                      cdRef={row.cdRef}
                      ariaLabel={`Ouvrir la fiche de ${row.nom.principal || row.cdRef}`}
                      variant="row-action"
                      fromHref={fromHref}
                      className="w-10 h-10 sm:w-9 sm:h-9"
                      dataTour="territoire.patrimoniale-fiche"
                      dataTourCle={String(row.cdRef)}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination responsive */}
      {totalPages > 1 && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mt-4 pt-4 border-t border-gray-200/30">
          <div className="text-sm text-gray-600 text-center sm:text-left">
            Page {currentPage} sur {totalPages} •{' '}
            Affichage {startIndex + 1}-{Math.min(startIndex + itemsPerPage, sortedRows.length)} sur {sortedRows.length}
          </div>

          <div className="flex gap-2 justify-center sm:justify-end">
            <button
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1 bg-white/20 hover:bg-white/30 disabled:bg-gray-200/20 disabled:text-gray-400 text-gray-700 rounded-lg transition-colors text-sm"
            >
              <span className="hidden sm:inline">← Précédent</span>
              <span className="sm:hidden">←</span>
            </button>

            <div className="flex gap-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum
                if (totalPages <= 5) {
                  pageNum = i + 1
                } else if (currentPage <= 3) {
                  pageNum = i + 1
                } else if (currentPage >= totalPages - 2) {
                  pageNum = totalPages - 4 + i
                } else {
                  pageNum = currentPage - 2 + i
                }

                return (
                  <button
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`px-3 py-1 rounded-lg transition-colors text-sm ${
                      currentPage === pageNum
                        ? 'bg-gradient-primary text-(--color-on-degrade) font-medium shadow-md'
                        : 'bg-white/20 hover:bg-white/30 text-gray-700'
                    }`}
                  >
                    {pageNum}
                  </button>
                )
              })}
            </div>

            <button
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1 bg-white/20 hover:bg-white/30 disabled:bg-gray-200/20 disabled:text-gray-400 text-gray-700 rounded-lg transition-colors text-sm"
            >
              <span className="hidden sm:inline">Suivant →</span>
              <span className="sm:hidden">→</span>
            </button>
          </div>
        </div>
      )}
    </>
  )

  return noCard ? (
    <div className="fade-in-up">{mainContent}</div>
  ) : (
    <div className="modern-card shadow-xl fade-in-up">{mainContent}</div>
  )
}
