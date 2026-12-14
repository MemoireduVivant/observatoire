// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import TaxoTreeTable from '../TaxoTreeTable'
import { AUCUN_SIGNAL_VUE, TreeViewSignalsProvider, type TreeViewSignals } from '../TreeViewSignalsContext'
import type { HierarchySource, TaxoSpecies, RepresentationProps } from '../types'

/**
 * Story 23-2 (AC2/AC3/AC6/AC8) — assertions ARIA jsdom de la représentation TABLE :
 * `role="tree"`/`treeitem`, `aria-level`/`setsize`/`posinset`, roving tabindex (un seul
 * `tabindex=0`), nom accessible avec compteur, `aria-expanded`, replié-sur-règnes par
 * défaut, tri (état porté par l'`aria-label`, sans `aria-sort`), cross-filter IN (auto-dépliage
 * + `aria-current`) / OUT (toggle).
 */
function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: null, phylum: null, classe: null, ordre: null, famille: null, ...o }
}

// Animalia (2 espèces : Turdidae cd_ref_sp 1 ×2 → 1, Corvidae 1) ; Plantae (3 espèces).
// Richesse : Plantae(3) > Animalia(2) — DISTINCT de l'ordre alpha (Animalia < Plantae).
const speciesData = new Map<string, TaxoSpecies>([
  ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
  ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
  ['3', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 3 })],
  ['10', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae', cdRefSp: 10 })],
  ['11', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Fagales', famille: 'Fagaceae', cdRefSp: 11 })],
  ['12', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Pinopsida', ordre: 'Pinales', famille: 'Pinaceae', cdRefSp: 12 })],
])
const source: HierarchySource = {
  speciesData,
  observedCdRefs: new Set(['1', '2', '3', '10', '11', '12']),
  cdRefByNode: new Map(),
}

function renderTable(overrides: Partial<RepresentationProps> = {}) {
  const onFilterNode = vi.fn()
  const onNavigateSpecies = vi.fn()
  const onHover = vi.fn()
  const props: RepresentationProps = {
    source,
    activeSelection: null,
    onFilterNode,
    onNavigateSpecies,
    onHover,
    ...overrides,
  }
  render(<TaxoTreeTable {...props} />)
  return { onFilterNode, onNavigateSpecies, onHover }
}

beforeEach(() => vi.restoreAllMocks())

describe('TaxoTreeTable — structure ARIA de base', () => {
  it('conteneur role="tree" + aria-label mentionnant le nombre de règnes', () => {
    renderTable()
    const tree = screen.getByRole('tree')
    expect(tree).toHaveAttribute('aria-label', expect.stringMatching(/2 règnes/))
  })

  it('replié sur les règnes par défaut : 2 treeitems level 1, aria-setsize=2', () => {
    renderTable()
    const items = screen.getAllByRole('treeitem')
    expect(items).toHaveLength(2)
    for (const it of items) {
      expect(it).toHaveAttribute('aria-level', '1')
      expect(it).toHaveAttribute('aria-setsize', '2')
    }
    expect(items[0]).toHaveAttribute('aria-posinset', '1')
    expect(items[1]).toHaveAttribute('aria-posinset', '2')
  })

  it('nom accessible = libellé + compteur richesse (« … N espèces observées »)', () => {
    renderTable()
    const items = screen.getAllByRole('treeitem')
    // Alpha : Animalia (2 espèces) posinset 1, Plantae (3 espèces) posinset 2.
    expect(items[0].getAttribute('aria-label')).toMatch(/2 espèces observées$/)
    expect(items[1].getAttribute('aria-label')).toMatch(/3 espèces observées$/)
  })

  it('roving tabindex : exactement un treeitem à tabindex=0', () => {
    renderTable()
    const zero = screen.getAllByRole('treeitem').filter((el) => el.getAttribute('tabindex') === '0')
    expect(zero).toHaveLength(1)
  })

  it('aria-expanded=false sur les règnes (ils ont des enfants), repliés', () => {
    renderTable()
    for (const it of screen.getAllByRole('treeitem')) {
      expect(it).toHaveAttribute('aria-expanded', 'false')
    }
  })
})

// Story backlog-e2e-reprise-3-a11y-axe : `aria-sort` n'est permis que sur un en-tête de colonne
// (`aria-allowed-attr`, critical). L'arbre est un `role="tree"` sans en-tête : l'état du tri est
// porté par le nom accessible du bouton, qui dit l'ordre courant et ce que l'activation fera.
describe('TaxoTreeTable — tri fratrie, état dans le nom accessible (AC6)', () => {
  it('bouton de tri : nom « Tri alphabétique » → « Tri par nombre d’espèces » + réordonne, sans aria-sort', () => {
    renderTable()
    const sortBtn = screen.getByRole('button')
    expect(sortBtn).not.toHaveAttribute('aria-sort')
    expect(sortBtn).toHaveAccessibleName(/^Tri alphabétique\./)
    // Alpha : premier règne = Animalia (2 espèces).
    expect(screen.getAllByRole('treeitem')[0].getAttribute('aria-label')).toMatch(/2 espèces/)

    fireEvent.click(sortBtn)
    expect(screen.getByRole('button')).not.toHaveAttribute('aria-sort')
    expect(screen.getByRole('button')).toHaveAccessibleName(/^Tri par nombre d’espèces observées\./)
    // Richesse décroissante : premier règne = Plantae (3 espèces).
    expect(screen.getAllByRole('treeitem')[0].getAttribute('aria-label')).toMatch(/3 espèces/)
  })
})

describe('TaxoTreeTable — clavier (roving + expand + activation)', () => {
  it('ArrowDown déplace le roving tabindex sur la ligne suivante', () => {
    renderTable()
    const tree = screen.getByRole('tree')
    fireEvent.keyDown(tree, { key: 'ArrowDown' })
    const items = screen.getAllByRole('treeitem')
    expect(items[0]).toHaveAttribute('tabindex', '-1')
    expect(items[1]).toHaveAttribute('tabindex', '0')
  })

  it('ArrowRight déplie le règne actif (aria-expanded true + phylum apparaît en role=group)', () => {
    renderTable()
    const tree = screen.getByRole('tree')
    fireEvent.keyDown(tree, { key: 'ArrowRight' }) // déplie Animalia (index 0)
    const animalia = screen.getAllByRole('treeitem')[0]
    expect(animalia).toHaveAttribute('aria-expanded', 'true')
    // Le phylum Chordata est désormais un treeitem level 2 dans un role=group.
    expect(within(animalia).getByRole('group')).toBeInTheDocument()
    expect(screen.getAllByRole('treeitem').some((it) => it.getAttribute('aria-level') === '2')).toBe(true)
  })

  it('Enter émet onFilterNode avec le SupraCoord du nœud actif ; jamais onNavigateSpecies', () => {
    const { onFilterNode, onNavigateSpecies } = renderTable()
    fireEvent.keyDown(screen.getByRole('tree'), { key: 'Enter' })
    expect(onFilterNode).toHaveBeenCalledTimes(1)
    expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
    expect(onNavigateSpecies).not.toHaveBeenCalled()
  })
})

describe('TaxoTreeTable — cross-filter IN/OUT (AC5)', () => {
  it('activeSelection IN (famille) → auto-déplie les ancêtres + aria-current sur la ligne', () => {
    renderTable({ activeSelection: { kind: 'supra', rang: 'famille', lbNom: 'Turdidae' } })
    const turdidae = screen.getByRole('treeitem', { name: /Turdidae/ })
    expect(turdidae).toHaveAttribute('aria-current', 'true')
    expect(turdidae).toHaveAttribute('aria-level', '5')
    // Fixture MORDANTE cd_ref_sp : Turdidae = 1 espèce (espèce + sous-espèce repliées), INV-F.
    expect(turdidae.getAttribute('aria-label')).toMatch(/1 espèce observée$/)
    // Les ancêtres (règne→ordre) sont dépliés → présents dans le DOM.
    expect(screen.getByRole('treeitem', { name: /Passeriformes/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('clic sur la ligne active (= activeSelection) → TOGGLE : émet null (clear)', () => {
    const { onFilterNode } = renderTable({
      activeSelection: { kind: 'supra', rang: 'famille', lbNom: 'Turdidae' },
    })
    fireEvent.click(screen.getByRole('treeitem', { name: /Turdidae/ }))
    expect(onFilterNode).toHaveBeenCalledWith(null)
  })

  it('clic sur une ligne non active → émet son SupraCoord', () => {
    const { onFilterNode } = renderTable()
    fireEvent.click(screen.getByRole('treeitem', { name: /2 espèces/ })) // Animalia
    expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
  })
})

/**
 * Story `backlog-arbre-inconnu-libelle-honnete` — la TABLE est la 7ᵉ surface, celle que le
 * cadrage avait oubliée (il en citait 6). L'oubli s'était prolongé jusqu'ici : la garde
 * `if (row.isUnknown) return` d'`activate` n'était couverte par AUCUN test de cette suite, et
 * le « verrou AC-N1 » d'`inconnuVerrousNegatifs.test.ts` ne l'atteignait pas — il cherchait la
 * ligne PAR `isUnknown` puis vérifiait que `isUnknown` valait `true`. Retirer la garde laissait
 * l'ensemble VERT.
 *
 * ⚠️ Un AC négatif se prouve sur le CALLBACK, jamais sur le drapeau qui a servi à trouver la
 * ligne. Et il lui faut son témoin positif dans le MÊME rendu : sans lui, un `activate` qui
 * ne ferait plus rien du tout passerait aussi.
 */
describe('TaxoTreeTable — AC-N1 : le bucket de rang non renseigné n’est pas activable', () => {
  // Miroir du cas réel mesuré : `Animalia > Chordata > ∅(classe) > Squamata > Anguidae`.
  // ⚠️ Rangs manquants = CHAÎNES VIDES (la donnée qui existe en base), pas `null` : c'est la
  // moitié du piège `??` de D3 que ces fixtures doivent exercer.
  const avecBucket: HierarchySource = {
    speciesData: new Map<string, TaxoSpecies>([
      ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: '', ordre: 'Squamata', famille: 'Anguidae', cdRefSp: 1 })],
      ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 2 })],
    ]),
    observedCdRefs: new Set(['1', '2']),
    cdRefByNode: new Map(),
  }

  /** Déplie jusqu'à la famille sous le bucket — seule façon de rendre la ligne cliquable. */
  function renderAvecBucket() {
    return renderTable({
      source: avecBucket,
      activeSelection: { kind: 'supra', rang: 'famille', lbNom: 'Anguidae' },
    })
  }

  it('RETOURNÉ — il n’y a plus de ligne de bucket à cliquer', () => {
    // ⚠️ Story `backlog-rangs-taxo-compaction-trou-mobile` : la classe absente ne produit plus
    // de ligne. `Squamata` est rendu directement sous `Chordata`. La garde `if (row.isUnknown)
    // return` de `activate` reste en place — elle ne mord simplement plus sur aucun cas produit.
    renderAvecBucket()
    expect(screen.queryByRole('treeitem', { name: /non renseignée?/i })).toBeNull()
    expect(screen.queryByRole('treeitem', { name: /Inconnu/ })).toBeNull()
  })

  it('témoin — dans le MÊME rendu, une ligne renseignée reste activable', () => {
    const { onFilterNode } = renderAvecBucket()
    fireEvent.click(screen.getByRole('treeitem', { name: /^Animaux|^Animalia/ }))
    expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
  })

  it('RETOURNÉ — le rang manquant n’atteint plus le lecteur d’écran DU TOUT', () => {
    // Le remède d'AC1 (« dire quel rang manque ») était le moins mauvais tant que le nœud
    // existait. Il n'existe plus : la meilleure façon de ne pas dire « Inconnu » à l'oreille
    // reste de n'avoir rien à nommer. ⛔ Ce qui compte est que la FAMILLE reste atteignable,
    // et d'un cran plus près qu'avant.
    renderAvecBucket()
    const aria = screen
      .getAllByRole('treeitem')
      .map((el) => el.getAttribute('aria-label') ?? '')
      .join(' | ')
    expect(aria).not.toMatch(/Inconnu|non renseign/i)
    // ⛔ Le cas qui a révélé le bug de rendu nested : `Squamata` (ORDRE, level 4) est FRÈRE
    // d'`Aves` (CLASSE, level 3) sous `Chordata`. Un rendu qui reconstruit la hiérarchie en
    // comparant les levels en faisait son ENFANT, et le masquait entièrement du DOM tant
    // qu'`Aves` n'était pas déplié — une branche qui disparaît, sans une erreur.
    expect(screen.getByRole('treeitem', { name: /Squamates|Squamata/ })).toBeInTheDocument()
    expect(screen.getByRole('treeitem', { name: /Anguidae/ })).toBeInTheDocument()
  })
})

/**
 * Story `backlog-arbre-table-depliage-initial` — ce que la table montre AVANT toute
 * interaction, et ce qu'elle révèle quand une ESPÈCE est sélectionnée en zone 5.
 *
 * Terrain (captures du 2026-08-07, `/especes/?repr=table` sur une instance en service) :
 *  - au repos, la colonne gauche affichait « ▸ Animaux 7917 » — un seul règne, replié, donc un
 *    clic obligatoire avant que la représentation ne montre quoi que ce soit ;
 *  - après un clic sur une card espèce, le fil d'Ariane descendait jusqu'à `Fringillidés`
 *    pendant que l'arbre restait, lui, entièrement replié : deux surfaces de la MÊME page
 *    racontant deux positions différentes.
 */
describe('dépliage initial — au repos (aucune sélection)', () => {
  it('DEUX règnes → rien n’est déplié (le visiteur choisit sa branche)', () => {
    renderTable()
    expect(screen.getAllByRole('treeitem')).toHaveLength(2)
  })

  it('⭐ UN SEUL règne → il s’ouvre tout seul, ses phylums sont visibles', () => {
    const monoRegne: HierarchySource = {
      speciesData: new Map<string, TaxoSpecies>([
        ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
      ]),
      observedCdRefs: new Set(['1']),
      cdRefByNode: new Map(),
    }
    renderTable({ source: monoRegne })
    expect(screen.getByRole('treeitem', { name: /^Animaux/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('treeitem', { name: /Chordata/ })).toBeInTheDocument()
    // …et pas au-delà : un seul cran offert, pas un arbre entier déroulé d'office.
    expect(screen.queryByRole('treeitem', { name: /Aves/ })).not.toBeInTheDocument()
  })

  it('⛔ le dépliage par défaut se REPLIE : il ne se réarme pas dans le dos de l’utilisateur', () => {
    const monoRegne: HierarchySource = {
      speciesData: new Map<string, TaxoSpecies>([
        ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
      ]),
      observedCdRefs: new Set(['1']),
      cdRefByNode: new Map(),
    }
    renderTable({ source: monoRegne })
    const regne = screen.getByRole('treeitem', { name: /^Animaux/ })
    // Le chevron déplie/replie sans filtrer (stopPropagation) — c'est le geste de l'utilisateur.
    fireEvent.click(within(regne).getByText('▾'))
    expect(screen.getByRole('treeitem', { name: /^Animaux/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('treeitem', { name: /Chordata/ })).not.toBeInTheDocument()
  })
})

describe('dépliage initial — espèce sélectionnée en zone 5 (TreeViewSignalsProvider)', () => {
  /** Monte la table sous le Provider, comme le fait `EspecesPageClient` (desktop ET mobile). */
  function renderAvecEspece(cdRef: number | null, overrides: Partial<RepresentationProps> = {}) {
    const props: RepresentationProps = {
      source,
      activeSelection: null,
      onFilterNode: vi.fn(),
      onNavigateSpecies: vi.fn(),
      onHover: vi.fn(),
      ...overrides,
    }
    render(
      <TreeViewSignalsProvider signals={{ ...AUCUN_SIGNAL_VUE, selectedSpecies: cdRef, resetNonce: 0 }}>
        <TaxoTreeTable {...props} />
      </TreeViewSignalsProvider>
    )
  }

  it('⭐⭐ la lignée s’ouvre jusqu’à la FAMILLE de l’espèce, sans aucun clic', () => {
    // cd_ref 3 = Animalia > Chordata > Aves > Passeriformes > Corvidae.
    renderAvecEspece(3)
    for (const nom of [/^Animaux/, /Chordata/, /Aves/, /Passeriformes/]) {
      expect(screen.getByRole('treeitem', { name: nom })).toHaveAttribute('aria-expanded', 'true')
    }
    expect(screen.getByRole('treeitem', { name: /Corvidae/ })).toBeInTheDocument()
  })

  it('⛔ l’autre règne reste replié : on révèle un chemin, on ne déroule pas l’arbre', () => {
    renderAvecEspece(3)
    expect(screen.getByRole('treeitem', { name: /^Plantes|^Plantae/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('treeitem', { name: /Tracheophyta/ })).not.toBeInTheDocument()
  })

  it('⛔ révéler n’est PAS filtrer : aucun onFilterNode émis, aucune ligne aria-current', () => {
    const onFilterNode = vi.fn()
    renderAvecEspece(3, { onFilterNode })
    expect(onFilterNode).not.toHaveBeenCalled()
    expect(document.querySelectorAll('[aria-current="true"]')).toHaveLength(0)
  })

  it('aucune espèce sélectionnée → statu quo (deux règnes repliés)', () => {
    renderAvecEspece(null)
    expect(screen.getAllByRole('treeitem')).toHaveLength(2)
  })

  it('hors Provider, la table monte et se comporte comme avant (jamais un throw)', () => {
    renderTable()
    expect(screen.getByRole('tree')).toBeInTheDocument()
  })
})

/**
 * Retour à la position de base — geste « remets tout à zéro » (poubelle du header arbre et
 * segment racine « Vivant » du fil d'Ariane, même `handleClearAll`).
 *
 * Terrain (capture du 2026-08-07, `localhost:3000/especes/?repr=table`) : après la poubelle, la
 * zone centrale redisait « Sélectionnez un taxon » et le cadre 2 était vide — mais l'arbre
 * restait ouvert jusqu'à `Passériformes`. Vider les filtres sans remettre la vue laisse l'écran
 * à mi-chemin entre deux états.
 */
describe('resetNonce — retour à la position de base', () => {
  /** Les deux signaux de DÉPLIAGE ; la racine de vue et son geste restent neutres ici. */
  type SignauxDepliage = Pick<TreeViewSignals, 'selectedSpecies' | 'resetNonce'>
  function monter(signals: SignauxDepliage, src: HierarchySource = source) {
    const props: RepresentationProps = {
      source: src,
      activeSelection: null,
      onFilterNode: vi.fn(),
      onNavigateSpecies: vi.fn(),
      onHover: vi.fn(),
    }
    const vue = (s: SignauxDepliage) => (
      <TreeViewSignalsProvider signals={{ ...AUCUN_SIGNAL_VUE, ...s }}>
        <TaxoTreeTable {...props} />
      </TreeViewSignalsProvider>
    )
    const { rerender } = render(vue(signals))
    return { rejouer: (s: SignauxDepliage) => rerender(vue(s)) }
  }

  it('⭐⭐ une lignée révélée se REPLIE quand le nonce change', () => {
    const { rejouer } = monter({ selectedSpecies: 3, resetNonce: 0 })
    expect(screen.getByRole('treeitem', { name: /Corvidae/ })).toBeInTheDocument()
    // La poubelle : `activeNode` retombe à null ET le nonce avance.
    rejouer({ selectedSpecies: null, resetNonce: 1 })
    expect(screen.getAllByRole('treeitem')).toHaveLength(2)
    expect(screen.queryByRole('treeitem', { name: /Corvidae/ })).not.toBeInTheDocument()
  })

  it('⭐ le dépliage MANUEL est emporté lui aussi : c’est un geste visé, il a ce droit', () => {
    // ⚠️ Le reset REMPLACE, il ne fusionne pas — contrairement aux trois dépliages automatiques.
    // Un merge laisserait l'arbre exactement là où il était : le geste n'aurait aucun effet.
    const { rejouer } = monter({ selectedSpecies: null, resetNonce: 0 })
    const animaux = screen.getByRole('treeitem', { name: /^Animaux/ })
    fireEvent.click(within(animaux).getByText('▸'))
    expect(screen.getByRole('treeitem', { name: /Chordata/ })).toBeInTheDocument()
    rejouer({ selectedSpecies: null, resetNonce: 1 })
    expect(screen.getAllByRole('treeitem')).toHaveLength(2)
  })

  it('⭐ « position de base » = le DÉFAUT, pas « tout replié » : le règne unique se rouvre', () => {
    const monoRegne: HierarchySource = {
      speciesData: new Map<string, TaxoSpecies>([
        ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
      ]),
      observedCdRefs: new Set(['1']),
      cdRefByNode: new Map(),
    }
    const { rejouer } = monter({ selectedSpecies: 1, resetNonce: 0 }, monoRegne)
    rejouer({ selectedSpecies: null, resetNonce: 1 })
    expect(screen.getByRole('treeitem', { name: /^Animaux/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('treeitem', { name: /Chordata/ })).toBeInTheDocument()
    // …et rien au-delà : on revient au défaut, on ne conserve pas un cran de l'état précédent.
    expect(screen.queryByRole('treeitem', { name: /Aves/ })).not.toBeInTheDocument()
  })

  it('⛔ un nonce INCHANGÉ ne replie rien (sinon tout re-render effacerait la vue)', () => {
    const { rejouer } = monter({ selectedSpecies: 3, resetNonce: 4 })
    rejouer({ selectedSpecies: 3, resetNonce: 4 })
    expect(screen.getByRole('treeitem', { name: /Corvidae/ })).toBeInTheDocument()
  })

  it('⛔ au MONTAGE, un nonce non nul ne remet rien à zéro : la lignée reste révélée', () => {
    // Un nonce hérité (l'utilisateur a vidé, puis rouvert une espèce, puis la table se remonte
    // au changement de représentation) ne doit pas écraser le chemin qu'on vient de révéler.
    monter({ selectedSpecies: 3, resetNonce: 7 })
    expect(screen.getByRole('treeitem', { name: /Corvidae/ })).toBeInTheDocument()
  })
})

/**
 * Story `backlog-rangs-taxo-compaction-trou-mobile` — AC9 : les nœuds portent leur RANG.
 *
 * ⚠️ **C'est la contrepartie obligatoire de la compaction, pas une décoration** (D-B1-4). La
 * chaîne raccourcie ne rend pas les branches comparables : sous « Plantes », quatre phylums
 * d'algues et la classe `Equisetopsida` deviennent frères, au même cran d'indentation. Sans
 * étiquette, l'écran juxtapose des objets de nature différente sans le dire — et c'est
 * précisément le public qui sait faire la différence qui le remarquera.
 */
describe('AC9 — l’étiquette de rang', () => {
  const plantaeTrouee: HierarchySource = {
    speciesData: new Map<string, TaxoSpecies>([
      // Le cas RÉEL du PNR, mesuré : 89 % de la branche Plantae est sous `Equisetopsida`.
      ['1', sp({ regne: 'Plantae', phylum: '', classe: 'Equisetopsida', ordre: 'Asparagales', famille: 'Orchidaceae', cdRefSp: 1 })],
      ['2', sp({ regne: 'Plantae', phylum: 'Rhodophyta', classe: 'Florideophyceae', ordre: 'Ceramiales', famille: 'Ceramiaceae', cdRefSp: 2 })],
    ]),
    observedCdRefs: new Set(['1', '2']),
    cdRefByNode: new Map(),
  }

  function lignesDepliees() {
    renderTable({
      source: plantaeTrouee,
      activeSelection: { kind: 'supra', rang: 'classe', lbNom: 'Equisetopsida' },
    })
    return screen.getAllByRole('treeitem')
  }

  it('⭐ deux FRÈRES de rangs différents annoncent chacun le sien', () => {
    const noms = lignesDepliees().map((el) => el.getAttribute('aria-label') ?? '')
    // `Equisetopsida` est une CLASSE rendue au cran d'un phylum ; `Rhodophyta` est un phylum.
    expect(noms.find((n) => n.includes('Equisetopsida'))).toMatch(/Classe/)
    expect(noms.find((n) => n.includes('Rhodophyta'))).toMatch(/Embranchement/)
  })

  it('le rang est aussi VISIBLE, pas seulement annoncé', () => {
    const { container } = { container: (lignesDepliees(), document.body) }
    expect(container.textContent).toContain('Classe')
    expect(container.textContent).toContain('Embranchement')
  })

  it('le règne porte le sien aussi — l’étiquette n’est pas réservée aux branches trouées', () => {
    const noms = lignesDepliees().map((el) => el.getAttribute('aria-label') ?? '')
    expect(noms.find((n) => n.includes('Plantae') || n.includes('Plantes'))).toMatch(/Règne/)
  })
})

/**
 * Story `backlog-especes-vue-derivee-du-filtre-1` (M8, AC15) : **Maj+Entrée est le double clic du
 * clavier.** Les SVG de l'Empilement et du Rayonnement sont `aria-hidden` : cette table est le seul
 * chemin clavier vers le geste « sélectionner ET explorer ».
 */
describe('Maj+Entrée : équivalent clavier du double clic (AC15)', () => {
  function monterAvecZoom(overrides: Partial<RepresentationProps> = {}) {
    const onFilterNode = vi.fn()
    const onZoomNode = vi.fn()
    render(
      <TreeViewSignalsProvider signals={{ ...AUCUN_SIGNAL_VUE, onZoomNode }}>
        <TaxoTreeTable
          source={source}
          activeSelection={null}
          onFilterNode={onFilterNode}
          onNavigateSpecies={vi.fn()}
          {...overrides}
        />
      </TreeViewSignalsProvider>
    )
    return { onFilterNode, onZoomNode }
  }

  it('Maj+Entrée sur un nœud forable (règne) → `onZoomNode`, et AUCUN toggle', () => {
    const { onFilterNode, onZoomNode } = monterAvecZoom()
    fireEvent.keyDown(screen.getByRole('tree'), { key: 'Enter', shiftKey: true })
    expect(onZoomNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
    expect(onFilterNode).not.toHaveBeenCalled()
  })

  it('Maj+Entrée sur un nœud déjà filtré → toujours `onZoomNode` (jamais un retrait, M3)', () => {
    const { onFilterNode, onZoomNode } = monterAvecZoom({
      activeSelection: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' },
    })
    fireEvent.keyDown(screen.getByRole('tree'), { key: 'Enter', shiftKey: true })
    expect(onZoomNode).toHaveBeenCalledTimes(1)
    expect(onFilterNode).not.toHaveBeenCalled()
  })

  it('Entrée seule reste le toggle du filtre, sans zoom', () => {
    const { onFilterNode, onZoomNode } = monterAvecZoom()
    fireEvent.keyDown(screen.getByRole('tree'), { key: 'Enter' })
    expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
    expect(onZoomNode).not.toHaveBeenCalled()
  })

  it('Maj+Entrée sur une FAMILLE (non forable) → comme Entrée, aucun zoom (D2)', () => {
    const { onFilterNode, onZoomNode } = monterAvecZoom({
      // La famille active déplie ses ancêtres ; on place le roving dessus au clic. Elle reste
      // active : Entrée en est le TOGGLE, donc un retrait (`null`), et Maj+Entrée doit faire pareil.
      activeSelection: { kind: 'supra', rang: 'famille', lbNom: 'Turdidae' },
    })
    const turdidae = screen.getByRole('treeitem', { name: /Turdidae/ })
    fireEvent.click(turdidae) // roving sur Turdidae (et toggle-off, émis puis ignoré ici)
    onFilterNode.mockClear()
    fireEvent.keyDown(screen.getByRole('tree'), { key: 'Enter', shiftKey: true })
    expect(onZoomNode).not.toHaveBeenCalled()
    expect(onFilterNode).toHaveBeenCalledTimes(1)
    expect(onFilterNode).toHaveBeenCalledWith(null)
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N1, D-N10, D-N11) : la ligne visible d'une liste porte le nom
 * français, puis le latin en SOUS-LIGNE, en romain (rang supra). Sans nom français, le latin seul,
 * une fois.
 */
describe('Nom français, latin en sous-ligne (série backlog-noms-fr)', () => {
  const sourceNoms: HierarchySource = {
    speciesData: new Map<string, TaxoSpecies>([
      ['1', sp({ regne: 'Animalia', phylum: 'Mollusca', classe: 'Gastropoda', ordre: 'Stylommatophora', famille: 'Succineidae', cdRefSp: 1 })],
      ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 2 })],
    ]),
    observedCdRefs: new Set(['1', '2']),
    cdRefByNode: new Map(),
  }

  it('Aves : « Oiseaux » sur la ligne, « Aves » en sous-ligne romaine', () => {
    renderTable({ source: sourceNoms, activeSelection: { kind: 'supra', rang: 'classe', lbNom: 'Aves' } })
    const ligne = screen.getByRole('treeitem', { name: /^Oiseaux, Aves, Classe/ })
    const latin = within(ligne.querySelector('.taxo-tree-line') as HTMLElement).getByTestId('taxo-tree-latin')
    expect(latin.textContent).toBe('Aves')
    expect(latin.style.fontStyle).toBe('normal')
    expect(within(ligne.querySelector('.taxo-tree-line') as HTMLElement).getByText('Oiseaux')).toBeInTheDocument()
  })

  it('famille absente du fichier : le latin seul, une fois, sans sous-ligne', () => {
    renderTable({ source: sourceNoms, activeSelection: { kind: 'supra', rang: 'famille', lbNom: 'Succineidae' } })
    const ligne = screen.getByRole('treeitem', { name: /^Succineidae, Famille/ })
    const contenu = ligne.querySelector('.taxo-tree-line') as HTMLElement
    expect(within(contenu).queryByTestId('taxo-tree-latin')).toBeNull()
    expect((contenu.textContent?.match(/Succineidae/g) ?? []).length).toBe(1)
  })
})
