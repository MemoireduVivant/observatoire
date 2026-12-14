// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RepresentationProps, SupraCoord } from './types'
// ⚠️ Plus de `UNKNOWN_BUCKET` : `activate` lit le drapeau `isUnknown` porté par la `FlatRow`,
// il ne compare plus au jeton (D3).
import { computeAggregates } from '@/lib/especes/buildTaxoTree'
import { NOEUD_ETEINT_TOOLTIP, arbreDeSource, attributsNoeud, etatNoeud, libelleComptesNoeud } from '@/lib/especes/arbreFiltre'
import { ETEINT_LABEL } from '@/lib/especes/segmentPaint'
import {
  flattenTaxoTree,
  ancestorKeysOf,
  ancestorKeysOfSpecies,
  defaultExpandedKeys,
  type FlatRow,
  type SiblingSort,
} from '@/lib/especes/flattenTaxoTree'
import type { TaxonDatum } from '@/lib/especes/buildTaxoTree'
import { useTreeViewSignals } from './TreeViewSignalsContext'
import { isDrillableNode } from '@/lib/especes/partitionLayout'
import { useTreeKeyboardNav } from '@/hooks/useTreeKeyboardNav'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { formatNumberFull } from '@/utils/formatters'
import { libelleNoeudTaxo } from '@/lib/especes/libelleTaxon'
import { RANG_LIBELLE } from '@/lib/taxonRang'

/**
 * Epic 23 (story 23-2) — représentation TABLE de l'arbre du vivant : **arborescence
 * `role="tree"` hiérarchique (règne → famille)** navigable au clavier (roving tabindex),
 * comptant la richesse spécifique par nœud, **cross-filtrant** comme le dendrogramme.
 *
 * PREMIÈRE représentation à consommer le contrat `RepresentationProps` (23-1, écrit mais pas
 * encore consommé) → prouve le contrat bout-en-bout. **N'importe JAMAIS `useAppStore`**
 * (lint-guard P1 / INV-A) : tout entre/sort par les 4 props + `onHover?`. C'est le container
 * `/especes` (host) qui traduit store ↔ contrat.
 *
 * a11y (§P3, tranché) : `role="tree"` **PAS `role="treegrid"`** — le compteur est décoratif,
 * intégré au **nom accessible** du nœud (« Aves, 412 espèces observées »), pas une 2ᵉ colonne
 * navigable. `role="group"` pour les enfants dépliés. Un seul focusable (roving tabindex).
 *
 * Métrique : `value` = `COUNT(DISTINCT cd_ref_sp)` (ADR-20-04, INV-F), JAMAIS `nb_obs`. UI
 * dit « espèces observées », JAMAIS « biodiversité » (§P7).
 *
 * PAS de virtualisation (le windowing casserait `aria-setsize`/`aria-posinset`, AC12) ;
 * PAS de `*_MARGINS` (DOM Tailwind, pas un SVG Nivo).
 */

/** La ligne active correspond-elle à la sélection cross-filter courante ? */
function isCurrent(row: FlatRow, sel: SupraCoord | null): boolean {
  return !!sel && sel.rang === row.rang && sel.lbNom === row.lbNom
}

/**
 * Le latin à montrer en SOUS-LIGNE de la ligne visible (série `backlog-noms-fr`, D-N11), ou `null` :
 * seulement quand le libellé affiché est un nom français (sinon le latin y est déjà, D-N1), jamais
 * pour un bucket (pas de nom scientifique, le jeton « Inconnu » reviendrait). Même règle que le nom
 * accessible ci-dessous : la ligne vue et la ligne entendue ne peuvent pas diverger.
 */
function latinSecondaire(row: FlatRow): string | null {
  if (row.isUnknown) return null
  return libelleNoeudTaxo(row.lbNom, row.rang, row.isUnknown) === row.lbNom ? null : row.lbNom
}

/** Nom accessible du nœud — libellé FR + nom scientifique latin (quand il diffère, précédent
 *  fil d'Ariane French·Latin, ex. « Oiseaux, Aves ») + compteur richesse décoratif (§P3/§P7). */
/**
 * Nom accessible d'une ligne — **rang COMPRIS** (story
 * `backlog-rangs-taxo-compaction-trou-mobile`, AC9).
 *
 * ⛔ **L'étiquette de rang est la contrepartie obligatoire de la compaction, pas une
 * décoration** (D-B1-4). Depuis que la chaîne se raccourcit, l'indentation ne dit plus le
 * rang : sous « Plantes », quatre phylums d'algues et la classe `Equisetopsida` sont au même
 * cran. Sans le rang, l'écran juxtapose des objets de nature différente sans le dire — et un
 * lecteur d'écran, qui n'a même pas l'indentation, n'a alors plus rien du tout.
 *
 * ⚠️ **Sur TOUTES les lignes, jamais seulement sur les branches trouées.** Une étiquette qui
 * n'apparaît que là où ça cloche est un signal d'anomalie ; ici c'est une information que le
 * public visé veut lire de toute façon. Et la conditionner supposerait de savoir « cette
 * branche est-elle trouée ? » au rendu, c'est-à-dire de rejouer la règle ailleurs.
 */
function accessibleName(row: FlatRow): string {
  const fr = libelleNoeudTaxo(row.lbNom, row.rang, row.isUnknown)
  // ⚠️ Le bucket n'a PAS de nom scientifique à accoler : « Classe non renseignée, Inconnu »
  // remettrait à l'oreille le mot que l'écran vient de retirer — et un lecteur d'écran est
  // précisément la surface où l'on ne peut pas voir que c'est un artefact technique.
  const latin = latinSecondaire(row)
  const namePart = latin === null ? fr : `${fr}, ${latin}`
  const n = row.value
  // Story `backlog-filtres-especes-10` (AC3) : sous filtre, « 4 sur 61 espèces » quand le nœud n'est
  // pas retenu en entier ; la ligne éteinte dit en plus POURQUOI elle ne réagit pas (AC6).
  const especes =
    libelleComptesNoeud(row) ?? `${formatNumberFull(n)} espèce${n > 1 ? 's' : ''} observée${n > 1 ? 's' : ''}`
  const etat = etatNoeud(row) === 'eteint' ? `, ${NOEUD_ETEINT_TOOLTIP.toLowerCase()}` : ''
  return `${namePart}, ${RANG_LIBELLE[row.rang]}, ${especes}${etat}`
}

export default function TaxoTreeTable({
  source,
  activeSelection,
  onFilterNode,
  onNavigateSpecies: _onNavigateSpecies, // câblé no-op : la table n'affiche pas d'espèces (contrat commun P1)
  onHover,
}: RepresentationProps) {
  const prefersReducedMotion = usePrefersReducedMotion()

  // DATA-ADAPTER partagé (audit §D-2) : la table lit la MÊME hiérarchie que le dendrogramme.
  // Référence STABLE tant que la source ne change pas (le cross-filter ne réduit jamais la
  // structure — C1). Import depuis le module PUR (jamais depuis TreeTaxonomique, mocké dans
  // plusieurs tests `/especes`).
  const root = useMemo(() => {
    // Story `backlog-filtres-especes-10` : `arbreDeSource` (annoté, élagué en mode retirer).
    const r = arbreDeSource(source)
    if (r) computeAggregates(r)
    return r
  }, [source])

  // Repliée sur les règnes par défaut (AC2). Le dépliage vit dans la table (état de vue local,
  // pas dans le store — la table est présentationnelle).
  const [expandedKeys, setExpandedKeys] = useState<ReadonlySet<string>>(() => new Set())
  const [sort, setSort] = useState<SiblingSort>('alpha')

  /**
   * Déplie un chemin — **fusion, jamais écrasement** : le dépliage manuel de l'utilisateur
   * survit, et un chemin déjà ouvert renvoie le `Set` précédent (identité stable ⇒ pas de
   * re-flatten). Source unique des TROIS dépliages automatiques ci-dessous.
   */
  const deplier = useCallback((cles: readonly string[]) => {
    if (cles.length === 0) return
    setExpandedKeys((prev) => {
      const manquantes = cles.filter((k) => !prev.has(k))
      if (manquantes.length === 0) return prev
      const next = new Set(prev)
      for (const k of manquantes) next.add(k)
      return next
    })
  }, [])

  // AC5 IN — auto-déplie les ancêtres de la sélection active pour rendre la ligne `aria-current`
  // visible.
  useEffect(() => {
    deplier(ancestorKeysOf(root, activeSelection))
  }, [root, activeSelection, deplier])

  /**
   * Révèle la lignée de l'ESPÈCE sélectionnée en zone 5 (`TreeViewSignalsContext`). Sans ça,
   * cliquer une card faisait descendre le fil d'Ariane jusqu'à la famille pendant que l'arbre
   * restait entièrement replié — deux surfaces de la même page à deux positions différentes.
   *
   * ⚠️ **Dépliage SEUL** : aucune `aria-current`, aucun `onFilterNode`. La sélection est
   * l'espèce, et l'espèce n'a pas de ligne ici (la table s'arrête à la famille, §P3) — marquer
   * sa famille ferait dire à la table une sélection qui n'est pas la sienne.
   */
  const { selectedSpecies, resetNonce, onZoomNode } = useTreeViewSignals()
  useEffect(() => {
    deplier(ancestorKeysOfSpecies(source.speciesData, selectedSpecies))
  }, [source, selectedSpecies, deplier])

  /**
   * Ouverture AU REPOS : un règne unique s'ouvre d'emblée (cf. `defaultExpandedKeys`).
   *
   * ⚠️ **UNE SEULE FOIS par arbre, et c'est tout l'objet du `ref`.** Sans lui, l'effet se
   * rejouerait à chaque changement d'identité de `root` et surtout **ré-ouvrirait le règne que
   * l'utilisateur vient de replier** — un chevron qui ne tient pas, sans erreur ni test rouge.
   * Le garde-fou est l'identité de `root` (mémoïsée sur `source`), pas un booléen : un vrai
   * changement de catalogue a droit à son ouverture, un simple re-render n'en a aucun.
   */
  const semePourRootRef = useRef<TaxonDatum | null>(null)
  useEffect(() => {
    if (!root || semePourRootRef.current === root) return
    semePourRootRef.current = root
    deplier(defaultExpandedKeys(root))
  }, [root, deplier])

  /**
   * Geste « remets tout à zéro » (poubelle du header arbre, segment racine « Vivant ») → **retour
   * à la POSITION DE BASE**. Sans ça, vider les filtres laissait l'écran à mi-chemin : zone
   * centrale redevenue « Sélectionnez un taxon », cadre 2 vide, et l'arbre toujours ouvert
   * jusqu'à l'ordre de l'espèce qu'on venait d'abandonner.
   *
   * ⚠️ **REMPLACE, ne fusionne pas** — seul des quatre dépliages à le faire. Passer par
   * `deplier()` ne replierait rien : le geste n'aurait aucun effet visible, et le bug serait
   * exactement celui qu'on corrige.
   *
   * ⚠️ **Position de base = `defaultExpandedKeys`, PAS « tout replié »** : sur une instance à
   * règne unique, tout replier rendrait la table à la seule ligne « Animaux » que l'ouverture par
   * défaut existe précisément pour éviter. Un seul juge de ce qu'est le repos.
   *
   * ⚠️ **Comparaison au nonce VU, jamais `resetNonce !== 0`** : le ref est initialisé à la valeur
   * reçue AU MONTAGE, donc un nonce hérité (l'utilisateur a vidé, puis rouvert une espèce, puis la
   * table s'est remontée) n'écrase pas la lignée qu'on vient de révéler.
   */
  const nonceVuRef = useRef(resetNonce)
  useEffect(() => {
    if (resetNonce === nonceVuRef.current) return
    nonceVuRef.current = resetNonce
    setExpandedKeys(new Set(defaultExpandedKeys(root)))
  }, [resetNonce, root])

  const rows = useMemo(() => flattenTaxoTree(root, expandedKeys, sort), [root, expandedKeys, sort])

  const expand = useCallback((nodeKey: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev)
      next.add(nodeKey)
      return next
    })
  }, [])
  const collapse = useCallback((nodeKey: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev)
      next.delete(nodeKey)
      return next
    })
  }, [])
  const toggleExpand = useCallback(
    (nodeKey: string) => {
      setExpandedKeys((prev) => {
        const next = new Set(prev)
        if (next.has(nodeKey)) next.delete(nodeKey)
        else next.add(nodeKey)
        return next
      })
    },
    []
  )

  // Activation = cross-filter (AC5 OUT). TOGGLE : re-cliquer le nœud actif efface (émet `null`).
  // Parité SVG : le bucket « Inconnu » n'est PAS filtrable (le SQL sur 'Inconnu' ne matche pas
  // le NULL en base — cf. `handleNodeClick` de TreeTaxonomique) → activation no-op côté filtre.
  const activate = useCallback(
    (row: FlatRow) => {
      // Drapeau ÉMIS par `buildTaxoTree`, jamais redéduit du nom (D3).
      if (row.isUnknown) return
      // Story `backlog-filtres-especes-10` (AC6) : une ligne éteinte par les filtres ne filtre pas.
      if (etatNoeud(row) === 'eteint') return
      onFilterNode(isCurrent(row, activeSelection) ? null : row.coord)
    },
    [activeSelection, onFilterNode]
  )

  /**
   * Maj+Entrée : équivalent clavier du DOUBLE CLIC de l'Empilement et du Rayonnement (story
   * `backlog-especes-vue-derivee-du-filtre-1`, M8) : les SVG sont `aria-hidden` (INV-C), cette table
   * est le seul chemin clavier. Sur un nœud forable, la page pose le filtre ET la racine de zoom.
   * Sur une famille ou sur « Inconnu », le double clic ne fait que ses simples clics : Maj+Entrée
   * y fait donc ce que fait Entrée. Même prédicat que le geste souris (`isDrillableNode`).
   */
  const zoomer = useCallback(
    (row: FlatRow) => {
      // AC6 : Maj+Entrée sur une ligne éteinte ne zoome pas non plus.
      if (etatNoeud(row) === 'eteint') return
      if (!isDrillableNode(row)) {
        activate(row)
        return
      }
      onZoomNode(row.coord)
    },
    [activate, onZoomNode]
  )

  const { tabIndexFor, registerRow, onKeyDown, setActiveIndex } = useTreeKeyboardNav(rows, {
    onExpand: expand,
    onCollapse: collapse,
    onActivate: activate,
    onZoom: zoomer,
    prefersReducedMotion,
  })

  // ⚠️ `depth === 1` (racines RENDUES), jamais `level === 1` : un taxon dont le règne
  // n'est pas renseigné a une racine de rang phylum ou plus bas. Compter les `level === 1`
  // annoncerait au lecteur d'écran moins de branches que la table n'en rend.
  const kingdomCount = rows.filter((r) => r.depth === 1).length

  // Rendu NESTED (AC3 `role="group"`) reconstruit depuis la liste plate DFS `rows` : chaque
  // nœud consomme ses descendants contigus (PROFONDEUR supérieure).
  //
  // ⛔ **`depth`, JAMAIS `level`** (story `backlog-rangs-taxo-compaction-trou-mobile`). Depuis
  // que la chaîne de rangs se raccourcit, deux FRÈRES peuvent porter des rangs différents —
  // sous `Chordata`, la classe `Aves` (level 3) et l'ordre `Squamata` (level 4). Comparer les
  // `level` faisait de `Squamata` un enfant d'`Aves` et le retirait du DOM tant qu'`Aves`
  // n'était pas déplié : une branche entière disparue, en silence. `depth` est la profondeur
  // RENDUE, elle croît de 1 exactement, et c'est la seule qui décrit ce qu'on dessine. L'index de rendu = index plat
  // = ordre de `flattenTaxoTree` → parité avec le roving tabindex de la nav clavier. Le
  // `treeitem` est un BLOC : sa ligne visuelle (`.taxo-tree-line`) au-dessus, son `role="group"`
  // dessous (enfants indentés). `stopPropagation` sur le clic : un clic d'enfant n'active pas
  // le parent (l'événement remonterait sinon à travers le bloc parent).
  const renderForest = () => {
    let idx = 0
    const renderNode = (): React.ReactNode => {
      const myIndex = idx
      const row = rows[idx]
      idx++
      const children: React.ReactNode[] = []
      while (idx < rows.length && rows[idx].depth > row.depth) {
        children.push(renderNode())
      }
      const current = isCurrent(row, activeSelection)
      const unknown = row.isUnknown
      const eteint = etatNoeud(row) === 'eteint'
      const latin = latinSecondaire(row)
      return (
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- arbre WAI-ARIA : Entrée et Espace activent le nœud focalisé, par `useTreeKeyboardNav` écouté sur le `role="tree"`
        <div
          key={row.nodeKey}
          role="treeitem"
          aria-level={row.depth}
          aria-setsize={row.setSize}
          aria-posinset={row.posInSet}
          aria-expanded={row.hasChildren ? row.isExpanded : undefined}
          // Sélection = nœud cross-filtré courant. `aria-selected` (idiome WAI-ARIA Tree
          // single-select) + `aria-current` (AC5) : le premier porte la sémantique de
          // sélection sur TOUS les treeitems, le second marque « où je suis » sur l'actif.
          aria-selected={current}
          aria-current={current ? 'true' : undefined}
          aria-label={accessibleName(row)}
          tabIndex={tabIndexFor(myIndex)}
          ref={registerRow(myIndex)}
          data-node-key={row.nodeKey}
          data-tour="especes.arbre-noeud"
          data-tour-cle={row.nodeKey}
          {...attributsNoeud(row)}
          className="taxo-tree-item"
          onClick={(e) => {
            e.stopPropagation()
            setActiveIndex(myIndex)
            activate(row)
          }}
        >
          {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- aucun geste : le survol ne fait que surligner le nœud dans les autres vues, le clic et le clavier vivent sur le treeitem */}
          <div
            className="taxo-tree-line"
            onMouseEnter={() => onHover?.(row.coord)}
            onMouseLeave={() => onHover?.(null)}
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: 6,
              paddingLeft: 8 + (row.depth - 1) * 16,
              paddingTop: 3,
              paddingBottom: 3,
              cursor: unknown || eteint ? 'default' : 'pointer',
              // AC1, mode griser : la ligne éteinte s'efface (le nom accessible porte l'état).
              color: eteint ? ETEINT_LABEL : undefined,
            }}
          >
            {/* Chevron de dépliage — décoratif (aria-hidden) : le clavier déplie via →/← (parité
                d'action). Souris : clic sur le chevron déplie sans filtrer (stopPropagation). */}
            {row.hasChildren ? (
              <span
                aria-hidden="true"
                onClick={(e) => {
                  e.stopPropagation()
                  toggleExpand(row.nodeKey)
                }}
                style={{ width: 14, flexShrink: 0, textAlign: 'center', userSelect: 'none', cursor: 'pointer', color: 'var(--color-accent-ink-site)' }}
              >
                {row.isExpanded ? '▾' : '▸'}
              </span>
            ) : (
              <span aria-hidden="true" style={{ width: 14, flexShrink: 0 }} />
            )}
            {/* Contenu visible décoratif : le nom accessible (aria-label) porte déjà la sémantique
                (compteur inclus), on masque donc ce contenu à l'AT pour ne pas le lire deux fois. */}
            {/* Série `backlog-noms-fr` (D-N11) : une ligne de liste porte le latin en SOUS-LIGNE,
                en romain (rang supra, D-N10), seulement quand le nom affiché est français : jamais
                deux fois le même nom, jamais sur un bucket (il n'a pas de nom scientifique). */}
            <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span style={{ fontWeight: row.depth <= 2 ? 600 : 400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {libelleNoeudTaxo(row.lbNom, row.rang, row.isUnknown)}
              </span>
              {latin !== null && (
                <span
                  data-testid="taxo-tree-latin"
                  className="data-label-unified"
                  style={{ fontSize: 12, opacity: 0.6, fontStyle: 'normal', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                  {latin}
                </span>
              )}
            </span>
            {/* AC9 — le rang, toujours affiché : l'indentation ne le dit plus (cf. `accessibleName`).
                `aria-hidden` comme le reste de la ligne, le nom accessible le porte déjà. */}
            <span aria-hidden="true" className="data-label-unified" style={{ fontSize: 12, opacity: 0.5, whiteSpace: 'nowrap', flexShrink: 0 }}>
              {RANG_LIBELLE[row.rang]}
            </span>
            <span aria-hidden="true" className="data-label-unified" style={{ fontSize: 12, opacity: 0.75, whiteSpace: 'nowrap', flexShrink: 0 }}>
              {/* « 4 / 61 » sous filtre quand le nœud n'est pas retenu en entier (AC3). */}
              {libelleComptesNoeud(row) !== null
                ? `${formatNumberFull(row.retenues!)} / ${formatNumberFull(row.total!)}`
                : formatNumberFull(row.value)}
            </span>
          </div>
          {row.hasChildren && row.isExpanded && children.length > 0 && (
            <div role="group">{children}</div>
          )}
        </div>
      )
    }
    const forest: React.ReactNode[] = []
    while (idx < rows.length && rows[idx].depth === 1) forest.push(renderNode())
    return forest
  }

  const nextSort: SiblingSort = sort === 'alpha' ? 'richesse' : 'alpha'

  if (!root || rows.length === 0) {
    // Story 23-2 (code-review) — le backbone a11y `role="tree"` reste monté INCONDITIONNELLEMENT
    // (invariant docs/accessibility.md §5.7 : « ≥1 backbone role=tree monté inconditionnellement »),
    // y compris catalogue vide : un lecteur d'écran ne doit jamais perdre la structure d'arbre
    // annoncée. Arbre vide = aucun `treeitem`, seul un message d'état interne.
    return (
      <div role="tree" aria-label="Arbre du vivant — aucune espèce au catalogue">
        <p className="data-label-unified" style={{ padding: 12, fontSize: 13 }}>
          Aucune espèce au catalogue.
        </p>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* Contrôle de tri (AC6) — bascule alphabétique ↔ richesse spécifique décroissante.
          La flèche est décorative (aria-hidden). Métrique = espèces observées (cd_ref_sp),
          jamais « biodiversité ». */}
      <div style={{ flexShrink: 0, padding: '4px 8px' }}>
        {/* L'état du tri est porté par l'`aria-label` : l'ordre courant, puis ce que l'activation
            fera. PAS d'`aria-sort` : WAI-ARIA ne le permet que sur un en-tête de colonne
            (`columnheader`/`rowheader`), et l'arbre est un `role="tree"` qui n'en a pas. Le
            misuse longtemps « assumé » ici faisait échouer axe (`aria-allowed-attr`, critical)
            sur `/especes` ; retiré par la story `backlog-e2e-reprise-3-a11y-axe` (2026-10-05),
            qui a aussi supprimé le filtre sélectif de `e2e/especes/arbre-table-clavier.spec.ts`.
            Voir docs/accessibility.md §5.7. */}
        <button
          type="button"
          onClick={() => setSort(nextSort)}
          aria-label={
            sort === 'alpha'
              ? 'Tri alphabétique. Activer pour trier par nombre d’espèces observées décroissant.'
              : 'Tri par nombre d’espèces observées. Activer pour trier par ordre alphabétique.'
          }
          className="modern-card"
          style={{ fontSize: 12, padding: '4px 10px', borderRadius: 8, cursor: 'pointer' }}
        >
          Tri :{' '}
          {sort === 'alpha' ? 'A→Z' : 'Espèces observées'}
          <span aria-hidden="true"> {sort === 'alpha' ? '↓' : '⇅'}</span>
        </button>
        <span className="sr-only" role="status" aria-live="polite">
          {sort === 'alpha' ? 'Arbre trié par ordre alphabétique' : 'Arbre trié par nombre d’espèces observées'}
        </span>
      </div>
      {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus -- arbre à tabindex mouvant : le treeitem actif porte le focus, le `tree` écoute les touches qui en remontent */}
      <div
        role="tree"
        aria-label={`Arbre du vivant — ${kingdomCount} règne${kingdomCount > 1 ? 's' : ''}, navigable au clavier`}
        onKeyDown={onKeyDown}
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', fontSize: 13, padding: '0 4px 8px' }}
      >
        {renderForest()}
      </div>
    </div>
  )
}
