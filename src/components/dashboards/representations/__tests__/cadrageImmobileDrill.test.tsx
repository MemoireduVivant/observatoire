// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-cadrage-immobile-representations` — **explorer ne recadre JAMAIS le viewport.**
 *
 * ⭐ **Le défaut, tel qu'il se voit** (rapport navigateur du porteur, 2026-08-04, mesuré ici en
 * sonde Playwright sur `localhost:3000/especes`) : on zoome sur une branche, on ouvre un taxon —
 * et le dessin DÉZOOME d'un coup jusqu'au cadrage plein. Mesuré à ×7,24 sur la Couronne
 * (`regne:Plantae`) et à ×6,81 sur le Rayonnement (`phylum:Mollusca`) : le `transform` repasse au
 * fit dans les deux cas. *« Je ne veux aucun mouvement. »*
 *
 * ⭐⭐ **La cause est la même que celle de 26-11quinquies, à un cran de plus.** Cette story-là avait
 * retiré `vue.baseLevel` de la `resetKey` de la Couronne, ce qui a bien immobilisé le CROSS-FILTER
 * (vérifié : clic simple stable sur les 4 reprs à viewport). Restait l'ÉTAT DE VUE lui-même —
 * `vue.open` (Couronne) et `focusId` (Empilement, Rayonnement) — qui y figurait à dessein
 * (« sans lui, ouvrir une branche laisserait le cadrage sur l'ancienne étendue »). Cette raison
 * est FAUSSE pour ces trois représentations : leur `contentWidth/Height` **est la boîte mesurée**
 * (`size.width/height`), jamais une grandeur dérivée des données. L'étendue du dessin ne change
 * donc pas au drill — seul son CONTENU change. Il n'y avait rien à re-cadrer.
 *
 * ⛔ **La Mosaïque n'a pas de drill** et sa `resetKey` ne parlait déjà que de la boîte : elle entre
 * ici comme TÉMOIN, pas comme correction. Si un jour on lui ajoute un drill, ce test l'attend.
 *
 * ⚠️ **Le `size` RESTE dans la clé** : un redimensionnement de fenêtre doit re-cadrer (c'est la
 * seule façon que le dessin reste collé à ses bords), et il n'est pas un geste d'exploration.
 * `reset()` (pilule « Recadrer ») reste le seul retour au cadre déclenché par l'utilisateur.
 *
 * ⛔⛔ **RETOURNÉ pour l'Empilement et le Rayonnement le 2026-09-29**
 * (`backlog-especes-vue-derivee-du-filtre-1`, décision M6) : quand la RACINE de la vue
 * change, le cadrage revient au plein. La raison du verrou d'août (« ouvrir un taxon dézoome ») a
 * disparu : le simple clic ne change plus la racine (M1), donc il ne bouge plus le cadrage, et c'est
 * la moitié du verrou qui reste gardée ici. Seuls les gestes de NAVIGATION changent la racine
 * (double clic, ancêtre du fil principal, vidage du filtre) : garder un zoom ×6 sur un sujet qui
 * n'existe plus laisserait le visiteur devant un fragment. La racine est donc DANS la clé de ces
 * deux représentations. La Couronne (story 2) et la Mosaïque (sans drill) restent sous le verrou
 * d'août, inchangées.
 *
 * ⛔⛔ **RETOURNÉ pour la Couronne le 2026-09-29** (`backlog-especes-vue-derivee-du-filtre-2`, même
 * décision M6) : elle se re-roote désormais sur la racine de la PAGE comme les deux autres, sa
 * `resetKey` porte donc le CHEMIN de sa racine de vue. La Mosaïque (sans drill) reste seule témoin
 * du verrou d'août.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup, screen, fireEvent } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { HierarchySource, RepresentationProps, SupraCoord, TaxoSpecies } from '../types'
import { AUCUN_SIGNAL_VUE, TreeViewSignalsProvider } from '../TreeViewSignalsContext'

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))
vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => false }))

/** Les `resetKey` successivement reçues par le viewport — le signal EXACT du re-cadrage. */
const capture = vi.hoisted(() => ({ cles: [] as string[] }))

vi.mock('@/components/dashboards/PanZoomViewport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/dashboards/PanZoomViewport')>()
  return {
    ...actual,
    default: ({ resetKey, children }: { resetKey?: string | number; children: React.ReactNode }) => {
      capture.cles.push(String(resetKey))
      return <div data-testid="viewport">{children}</div>
    },
  }
})

/**
 * Les charts sont remplacés par un bouton qui déclenche le drill. jsdom ne mesure rien
 * (`size = 0x0`) : aucun nœud n'y est dessiné, donc le double-clic réel est hors de portée d'un
 * test de rendu. Ce qu'on veut prouver n'est de toute façon pas le geste — c'est ce que l'état de
 * vue fait à la `resetKey`.
 */
function ChartFactice({
  onDrillNode,
  onFilterNode,
}: {
  onDrillNode?: (n: unknown) => void
  onFilterNode?: (c: unknown) => void
}) {
  return (
    <>
      <button onClick={() => onDrillNode?.({ coord: { kind: 'supra', rang: 'classe', lbNom: 'Insecta' } })}>drill</button>
      <button onClick={() => onFilterNode?.({ kind: 'supra', rang: 'ordre', lbNom: 'Diptera' })}>filtre</button>
    </>
  )
}
vi.mock('../PartitionChart', () => ({ default: ChartFactice }))
vi.mock('../SunburstChart', () => ({ default: ChartFactice }))
// Les constantes de la Couronne (police de rôle, course de frange) restent les vraies : son cadrage
// les lit (`backlog-couronne-labels-4`).
vi.mock('../RadialTreeChart', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../RadialTreeChart')>()),
  default: ChartFactice,
}))
vi.mock('../TreemapChart', () => ({ default: () => <button>drill</button> }))

import IcicleRepresentation from '../IcicleRepresentation'
import SunburstRepresentation from '../SunburstRepresentation'
import RadialTreeRepresentation from '../RadialTreeRepresentation'
import TreemapRepresentation from '../TreemapRepresentation'

function source(): HierarchySource {
  const speciesData = new Map<string, TaxoSpecies>()
  const observedCdRefs = new Set<string>()
  for (let i = 0; i < 12; i++) {
    const cd = String(200_000 + i)
    speciesData.set(cd, {
      regne: 'Animalia',
      phylum: 'Arthropoda',
      classe: 'Insecta',
      ordre: 'Diptera',
      famille: `Fam${i}`,
      cdRefSp: 200_000 + i,
    })
    observedCdRefs.add(cd)
  }
  return { speciesData, observedCdRefs, cdRefByNode: new Map() }
}

const props = {
  source: source(),
  activeSelection: null,
  onFilterNode: () => {},
  onNavigateSpecies: () => {},
  onHover: () => {},
}

/**
 * Les trois représentations dont la racine vient de la page (stories `-vue-derivee-du-filtre-1`
 * et `-2`). `cleZoom` : la clé après un double clic sur Insecta. Les partitions nomment la racine
 * par son id `rang:nom`, la Couronne par son CHEMIN (son identité de nœud).
 */
const REPRS_A_RACINE = [
  { nom: 'Empilement', Composant: IcicleRepresentation, cleZoom: '0x0:classe:Insecta' },
  { nom: 'Rayonnement', Composant: SunburstRepresentation, cleZoom: '0x0:classe:Insecta' },
  { nom: 'Couronne', Composant: RadialTreeRepresentation, cleZoom: '0x0:Animalia/Arthropoda/Insecta' },
] as const

/** Témoin inchangé du verrou d'août : la Mosaïque (sans drill). */
const REPRS_TEMOINS = [
  { nom: 'Mosaïque (témoin — pas de drill)', Composant: TreemapRepresentation },
] as const

/**
 * Harnais « page » minimal : tient la racine de vue et la sélection comme `EspecesPageClient`.
 * Le double clic pose les deux ; le simple clic ne change que la sélection (M1).
 */
function AvecPage({ Composant }: { Composant: React.ComponentType<RepresentationProps> }) {
  const [racineVue, setRacineVue] = React.useState<SupraCoord | null>(null)
  const [selection, setSelection] = React.useState<SupraCoord | null>(null)
  const signals = React.useMemo(
    () => ({
      ...AUCUN_SIGNAL_VUE,
      racineVue,
      onZoomNode: (c: SupraCoord) => {
        setSelection(c)
        setRacineVue(c)
      },
    }),
    [racineVue]
  )
  return (
    <TreeViewSignalsProvider signals={signals}>
      <Composant {...props} activeSelection={selection} onFilterNode={setSelection} />
    </TreeViewSignalsProvider>
  )
}

beforeEach(() => {
  capture.cles.length = 0
  window.history.replaceState({}, '', '/especes')
})
afterEach(cleanup)

describe('Empilement, Rayonnement, Couronne : le cadrage suit la RACINE, et elle seule (M6)', () => {
  it.each(REPRS_A_RACINE)('$nom : un simple clic (filtre sous la même racine) ne recadre pas', ({ Composant }) => {
    render(<AvecPage Composant={Composant} />)
    fireEvent.click(screen.getByRole('button', { name: 'drill' }))
    const apresZoom = capture.cles[capture.cles.length - 1]

    fireEvent.click(screen.getByRole('button', { name: 'filtre' }))
    expect(capture.cles[capture.cles.length - 1]).toBe(apresZoom)
  })

  it.each(REPRS_A_RACINE)('$nom : le double clic change la racine, donc la `resetKey`', ({ Composant, cleZoom }) => {
    render(<AvecPage Composant={Composant} />)
    expect(capture.cles[capture.cles.length - 1]).toBe('0x0:racine')

    fireEvent.click(screen.getByRole('button', { name: 'drill' }))
    expect(capture.cles[capture.cles.length - 1]).toBe(cleZoom)
  })

  it.each(REPRS_A_RACINE)('$nom : sans racine, la `resetKey` ne parle que de la boîte (et de « racine »)', ({ Composant }) => {
    render(<Composant {...props} />)
    // Ni sélection, ni rang, ni chemin : la sélection seule ne doit JAMAIS entrer dans la clé.
    expect(capture.cles[capture.cles.length - 1]).toBe('0x0:racine')
  })
})

describe('Mosaïque : le verrou d’août reste entier', () => {
  it.each(REPRS_TEMOINS)('$nom : ouvrir un taxon laisse la `resetKey` INCHANGÉE', ({ Composant }) => {
    render(<Composant {...props} />)
    const avant = capture.cles[capture.cles.length - 1]

    fireEvent.click(screen.getByRole('button', { name: 'drill' }))
    const apres = capture.cles[capture.cles.length - 1]

    expect(apres).toBe(avant)
  })

  it.each(REPRS_TEMOINS)('$nom : la `resetKey` ne parle QUE de la boîte mesurée', ({ Composant }) => {
    render(<Composant {...props} />)
    // jsdom ne mesure rien ⇒ `0x0`, et RIEN d'autre : ni rang, ni focus, ni chemin déplié.
    expect(capture.cles[capture.cles.length - 1]).toBe('0x0')
  })
})

/**
 * Garde STATIQUE — un test de rendu ne voit que la clé produite ; celui-ci voit l'EXPRESSION.
 * Elle attrape la régression que le rendu laisserait passer : une composante ajoutée à la clé qui
 * se trouve valoir `''` sur la fixture du test (un `focusId` nul, un `open` absent) produirait la
 * même chaîne `0x0` tout en re-cadrant sur le terrain.
 *
 * Depuis `backlog-especes-vue-derivee-du-filtre-1` (M6), l'Empilement et le Rayonnement y ajoutent
 * la racine de VUE, et RIEN d'autre : surtout pas la sélection, dont le changement est le simple
 * clic que la décision M1 veut immobile.
 */
describe('Garde statique : composantes autorisées dans les `resetKey`', () => {
  it.each([
    ['IcicleRepresentation.tsx', "resetKey={`${size.width}x${size.height}:${rootId ?? 'racine'}`}"],
    ['SunburstRepresentation.tsx', "resetKey={`${size.width}x${size.height}:${rootId ?? 'racine'}`}"],
    ['RadialTreeRepresentation.tsx', "resetKey={`${size.width}x${size.height}:${chemin ?? 'racine'}`}"],
    ['TreemapRepresentation.tsx', 'resetKey={`${size.width}x${size.height}`}'],
  ])('%s', (fichier, attendu) => {
    const src = readFileSync(join(process.cwd(), 'src/components/dashboards/representations', fichier), 'utf8')
    const ligne = src.split('\n').find((l) => l.trimStart().startsWith('resetKey='))
    expect(ligne, `aucune prop \`resetKey\` trouvée dans ${fichier}`).toBeDefined()
    expect(ligne!.trim()).toBe(attendu)
  })

  it.each(['IcicleRepresentation.tsx', 'SunburstRepresentation.tsx'])(
    '%s : `rootId` dérive de la racine de VUE du contexte, jamais de la sélection',
    (fichier) => {
      const src = readFileSync(join(process.cwd(), 'src/components/dashboards/representations', fichier), 'utf8')
      expect(src).toMatch(/const rootIdPage = racineVue \? partitionNodeId\(racineVue\) : null/)
      // Story `backlog-filtres-especes-10` (gate du 2026-10-02) : repli sur la racine implicite du
      // mode retirer, dérivée de l'arbre élagué, jamais de `activeSelection` (cf. la Couronne).
      expect(src).toMatch(/rootIdPage \?\? \(source\.filtrage\?\.mode === 'retirer' \? idRacineImplicite\(root\) : null\)/)
      expect(src).not.toMatch(/idRacineImplicite\([^)]*activeSelection/)
    }
  )

  it('RadialTreeRepresentation.tsx : `chemin` dérive de la racine de VUE du contexte, jamais de la sélection', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/dashboards/representations/RadialTreeRepresentation.tsx'), 'utf8')
    // Story `backlog-filtres-especes-10` (gate du 2026-10-02) : repli sur la RACINE IMPLICITE du mode
    // retirer, dérivée de l'arbre élagué (`racineImplicite(root)`), jamais de `activeSelection`. Un
    // filtre qui change ce que l'arbre CONTIENT peut donc recadrer, c'est voulu : le dessin n'est plus
    // le même. Un clic de cross-filter, lui, ne touche ni `racineVue` ni l'arbre élagué.
    expect(src).toMatch(/vueZoomee\(root, cheminDepuisCoord\(root, racineVue\) \?\? cheminImplicite\)/)
    expect(src).toMatch(/source\.filtrage\?\.mode === 'retirer' \? racineImplicite\(root\) : null/)
    expect(src).not.toMatch(/racineImplicite\([^)]*activeSelection/)
    expect(src).toMatch(/const chemin = zoom\.racine\?\.path \?\? null/)
  })
})
