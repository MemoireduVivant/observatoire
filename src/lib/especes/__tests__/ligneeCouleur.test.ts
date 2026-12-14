// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-3` (D3-2 à D3-7) : **des couleurs voisines à l'intérieur de chaque
 * grand groupe**, et un tirage qui redistribue les ancres.
 *
 *  - AC3 : au défaut (`classe`, tirage 0), `colorForNode` rend la couleur d'avant la story, à l'octet ;
 *  - AC4 : le tirage déplace les ancres, jamais le tronc, toujours de la même façon ;
 *  - AC5 : en lignée, les frères se distinguent (mesuré, pas supposé) ;
 *  - AC6 : la couleur d'un enfant d'ancre ne bouge ni au filtre, ni à l'élagage, ni au drill ;
 *  - AC7 : aucun enfant ne tombe plus près d'une autre ancre que de la sienne ;
 *  - AC8 : la teinte d'un enfant est celle de `sampleRamp(tEnfant)` (ADR-26-22).
 */
import { describe, it, expect } from 'vitest'
import { buildTaxoTree, computeAggregates, type TaxonDatum } from '../buildTaxoTree'
import type { TaxoSpecies } from '@/components/dashboards/representations/types'
import {
  buildAncres,
  buildPartition,
  colorForNode,
  demiLargeurs,
  positionAncre,
  positionEnfant,
  refleter,
  type ColorRole,
} from '../partitionLayout'
import { buildTreemap } from '../treemapLayout'
import { buildRadialTree, type RadialDatum } from '../radialTreeAdapter'
import { arbreDeSource, racineImplicite } from '../arbreFiltre'
import { CRAN_LIGNEE, LARGEURS_ARBRE, REGLAGES_ARBRE_DEFAUT, type ReglagesArbre } from '../reglagesArbre'
import { DEFAULT_RAMP } from '@/hooks/useChartRamp'
import { sampleRamp } from '@/utils/colors'
import { deltaEOk, hexToOklch } from '@/utils/oklch'

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: '', phylum: '', classe: '', ordre: '', famille: '', ...o }
}

function arbre(especes: Array<[string, TaxoSpecies]>): TaxonDatum {
  const root = buildTaxoTree(new Map(especes), new Set(especes.map(([k]) => k)))!
  computeAggregates(root)
  return root
}

/** `φ` tel que l'écrivait `fillForNode` avant la story : la référence de l'AC3. */
const PHI_AVANT = 0.618033988749895

const LIGNEE: ReglagesArbre = { mode: 'lignee', tirage: 0, largeur: 'moyenne' }

/** Herpéto (navigateur du 2026-10-26) : Amphibia est une classe, Squamata n'en a pas. */
const HERPETO: Array<[string, TaxoSpecies]> = [
  ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae', cdRefSp: 1 })],
  ['5', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Anura', famille: 'Bufonidae', cdRefSp: 5 })],
  ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Urodela', famille: 'Salamandridae', cdRefSp: 2 })],
  ['3', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Lacertidae', cdRefSp: 3 })],
  ['4', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Colubridae', cdRefSp: 4 })],
]

/**
 * Comme une base réelle : 32 classes réelles et 5 ancres sans classe (`N + M = 37`), la cardinalité d'une
 * instance riche. Les noms sont synthétiques, seule la forme compte.
 */
const BASE_REELLE_LIKE: Array<[string, TaxoSpecies]> = [
  ...Array.from({ length: 32 }, (_, i): [string, TaxoSpecies] => [
    `c${i}`,
    sp({ regne: 'Animalia', phylum: i % 2 ? 'Chordata' : 'Arthropoda', classe: `Classe${i}`, ordre: `Ordre${i}`, famille: `Famille${i}`, cdRefSp: 100 + i }),
  ]),
  ...Array.from({ length: 5 }, (_, i): [string, TaxoSpecies] => [
    `a${i}`,
    sp({ regne: 'Animalia', phylum: 'Chordata', ordre: `SansClasse${i}`, famille: `FamilleSC${i}`, cdRefSp: 200 + i }),
  ]),
]

const ROLES: ColorRole[] = ['fill', 'stroke', 'link', 'node']

// ── AC3 ─────────────────────────────────────────────────────────────────────

describe('AC3 : au défaut, la couleur d’avant la story, à l’octet', () => {
  it('`positionAncre(i, 0)` est exactement `(i · φ) % 1` (l’expression d’avant)', () => {
    for (let i = -1; i <= 200; i++) expect(positionAncre(i, 0)).toBe((i * PHI_AVANT) % 1)
  })

  it('1 302 combinaisons × 4 rôles : 3 arguments = 4 arguments au défaut, et une lignée posée est ignorée en mode classe', () => {
    let n = 0
    for (let level = 0; level <= 6; level++)
      for (let classeIndex = -1; classeIndex <= 29; classeIndex++)
        for (let siblingIndex = 0; siblingIndex <= 5; siblingIndex++) {
          const noeud = { level, classeIndex, siblingIndex }
          for (const role of ROLES) {
            const avant = colorForNode(noeud, DEFAULT_RAMP, role)
            expect(colorForNode(noeud, DEFAULT_RAMP, role, REGLAGES_ARBRE_DEFAUT)).toBe(avant)
            expect(colorForNode({ ...noeud, lignee: { j: 1, demiLargeur: 0.08 } }, DEFAULT_RAMP, role)).toBe(avant)
          }
          n++
        }
    expect(n).toBe(1302)
  })

  it('au défaut, aucun constructeur ne pose de lignée (goldens d’avant identiques)', () => {
    const root = arbre(BASE_REELLE_LIKE)
    expect(buildPartition(root).filter((p) => 'lignee' in p)).toEqual([])
    expect(buildTreemap(root, { width: 800, height: 600 }).filter((p) => 'lignee' in p)).toEqual([])
    expect(buildPartition(root, { reglages: REGLAGES_ARBRE_DEFAUT })).toEqual(buildPartition(root))
  })
})

// ── AC4 ─────────────────────────────────────────────────────────────────────

describe('AC4 : le tirage', () => {
  const ancres = Array.from({ length: 37 }, (_, classeIndex) => ({ level: 3, classeIndex, siblingIndex: 0 }))

  it('tirage 1 change la couleur d’au moins une ancre ; une même valeur rend toujours la même couleur', () => {
    const t0 = ancres.map((a) => colorForNode(a, DEFAULT_RAMP))
    const t1 = ancres.map((a) => colorForNode(a, DEFAULT_RAMP, 'fill', { ...REGLAGES_ARBRE_DEFAUT, tirage: 1 }))
    expect(t1.filter((c, i) => c !== t0[i]).length).toBeGreaterThan(0)
    for (let tirage = 0; tirage < 100; tirage++) {
      const r = { ...REGLAGES_ARBRE_DEFAUT, tirage }
      expect(ancres.map((a) => colorForNode(a, DEFAULT_RAMP, 'fill', r))).toEqual(
        ancres.map((a) => colorForNode(a, DEFAULT_RAMP, 'fill', r)),
      )
    }
  })

  it('le tronc ne change jamais, quel que soit le tirage ou le mode', () => {
    for (let level = 0; level <= 2; level++)
      for (let siblingIndex = 0; siblingIndex < 4; siblingIndex++) {
        const tronc = { level, classeIndex: -1, siblingIndex }
        const avant = colorForNode(tronc, DEFAULT_RAMP)
        for (const tirage of [1, 7, 42, 99]) {
          expect(colorForNode(tronc, DEFAULT_RAMP, 'fill', { mode: 'lignee', tirage, largeur: 'large' })).toBe(avant)
        }
      }
  })
})

// ── AC5 ─────────────────────────────────────────────────────────────────────

/** ΔE OkLab entre les remplissages de deux nœuds nommés d'une construction. */
function ecart(nodes: Array<{ name: string } & Parameters<typeof colorForNode>[0]>, a: string, b: string, r: ReglagesArbre) {
  const c = (nom: string) => hexToOklch(colorForNode(nodes.find((n) => n.name === nom)!, DEFAULT_RAMP, 'fill', r))
  return deltaEOk(c(a), c(b))
}

describe('AC5 : la lignée distingue les frères (herpéto, `DEFAULT_RAMP`)', () => {
  const root = arbre(HERPETO)
  const SEUIL = 0.035 // `src/utils/oklch.ts`, `deltaEOk` : « confortablement lisible »

  it('mode classe : Anura et Urodela sont de la MÊME teinte (le défaut que la story corrige)', () => {
    const nodes = buildPartition(root)
    const c = (nom: string) => hexToOklch(colorForNode(nodes.find((n) => n.name === nom)!, DEFAULT_RAMP))
    expect(c('Anura').h).toBeCloseTo(c('Urodela').h, 6)
  })

  it('écart moyen, tirage 0 : Squamata passe le seuil, Amphibia NON (valeur soumise au gate du 29/10)', () => {
    const nodes = buildPartition(root, { reglages: LIGNEE })
    expect(ecart(nodes, 'Lacertidae', 'Colubridae', LIGNEE)).toBeGreaterThanOrEqual(SEUIL)
    // ⚠️ Mesuré 0,0247 : Amphibia, ancre d'index 0, est à `t = 0`, le BORD de la rampe ; la
    // réflexion replie ses deux enfants du même côté (0,019 et 0,042). Seuil NON abaissé (AC5).
    const amphibiens = ecart(nodes, 'Anura', 'Urodela', LIGNEE)
    expect(amphibiens).toBeLessThan(SEUIL)
    expect(amphibiens).toBeCloseTo(0.0247, 3)
  })

  it('écart fort, tirage 0 : les deux paires passent le seuil', () => {
    const r: ReglagesArbre = { ...LIGNEE, largeur: 'large' }
    const nodes = buildPartition(root, { reglages: r })
    expect(ecart(nodes, 'Anura', 'Urodela', r)).toBeGreaterThanOrEqual(SEUIL)
    expect(ecart(nodes, 'Lacertidae', 'Colubridae', r)).toBeGreaterThanOrEqual(SEUIL)
  })

  it('écart moyen : « Essayer une autre répartition » trouve vite une répartition lisible (≥ 80 tirages sur 100)', () => {
    let lisibles = 0
    for (let tirage = 0; tirage < 100; tirage++) {
      const r = { ...LIGNEE, tirage }
      const nodes = buildPartition(root, { reglages: r })
      if (ecart(nodes, 'Anura', 'Urodela', r) >= SEUIL && ecart(nodes, 'Lacertidae', 'Colubridae', r) >= SEUIL) lisibles++
    }
    expect(lisibles).toBeGreaterThanOrEqual(80)
    // Le tirage 1 est le premier essai de l'écran : il passe.
    const r1 = { ...LIGNEE, tirage: 1 }
    expect(ecart(buildPartition(root, { reglages: r1 }), 'Anura', 'Urodela', r1)).toBeGreaterThanOrEqual(SEUIL)
  })

  it('l’ancre garde sa couleur ; ses enfants s’en écartent', () => {
    const classe = buildPartition(root)
    const lignee = buildPartition(root, { reglages: LIGNEE })
    const coul = (ns: typeof classe, nom: string, r: ReglagesArbre) =>
      colorForNode(ns.find((n) => n.name === nom)!, DEFAULT_RAMP, 'fill', r)
    expect(coul(lignee, 'Amphibia', LIGNEE)).toBe(coul(classe, 'Amphibia', REGLAGES_ARBRE_DEFAUT))
    expect(coul(lignee, 'Squamata', LIGNEE)).toBe(coul(classe, 'Squamata', REGLAGES_ARBRE_DEFAUT))
    expect(coul(lignee, 'Anura', LIGNEE)).not.toBe(coul(classe, 'Anura', REGLAGES_ARBRE_DEFAUT))
  })

  it('les familles héritent de la position de leur ordre (même teinte, un palier plus clair)', () => {
    const nodes = buildPartition(root, { reglages: LIGNEE })
    const anura = nodes.find((n) => n.name === 'Anura')!
    const ranidae = nodes.find((n) => n.name === 'Ranidae')!
    expect(ranidae.lignee).toEqual(anura.lignee)
    const h = (n: typeof anura) => hexToOklch(colorForNode(n, DEFAULT_RAMP, 'fill', LIGNEE))
    expect(h(ranidae).h).toBeCloseTo(h(anura).h, 0)
    expect(h(ranidae).l).toBeGreaterThan(h(anura).l)
  })
})

// ── AC6 ─────────────────────────────────────────────────────────────────────

describe('AC6 : la couleur d’Anura ne bouge ni au filtre, ni à l’élagage, ni au drill', () => {
  const source = (selection: string[], mode: 'retirer' | 'griser') => ({
    speciesData: new Map(HERPETO),
    observedCdRefs: new Set(HERPETO.map(([k]) => k)),
    cdRefByNode: new Map<string, number>(),
    filtrage: { selection: new Set(selection), mode },
  })
  const AMPHIBIA = ['1', '5', '2']
  const reference = colorForNode(buildPartition(arbre(HERPETO), { reglages: LIGNEE }).find((n) => n.name === 'Anura')!, DEFAULT_RAMP, 'fill', LIGNEE)
  const couleur = (nodes: Array<{ name: string } & Parameters<typeof colorForNode>[0]>, nom = 'Anura') =>
    colorForNode(nodes.find((n) => n.name === nom)!, DEFAULT_RAMP, 'fill', LIGNEE)

  it('filtre sur Amphibia, mode griser puis retirer', () => {
    expect(couleur(buildPartition(arbreDeSource(source(AMPHIBIA, 'griser')), { reglages: LIGNEE }))).toBe(reference)
    expect(couleur(buildPartition(arbreDeSource(source(AMPHIBIA, 'retirer')), { reglages: LIGNEE }))).toBe(reference)
  })

  it('Mosaïque élaguée (racine implicite Amphibia), puis racine implicite Anura (lignée figée)', () => {
    const elague = arbreDeSource(source(AMPHIBIA, 'retirer'))
    const dessin = racineImplicite(elague)?.at(-1) ?? elague
    expect(dessin?.name).toBe('Amphibia')
    expect(couleur(buildTreemap(dessin, { width: 800, height: 600, reglages: LIGNEE }))).toBe(reference)

    // Sous les seules grenouilles, la racine implicite est Anura : ses familles gardent sa lignée.
    const complet = buildPartition(arbre(HERPETO), { reglages: LIGNEE })
    const anoures = arbreDeSource(source(['1', '5'], 'retirer'))
    const racineAnura = racineImplicite(anoures)?.at(-1) ?? anoures
    expect(racineAnura?.name).toBe('Anura')
    const rects = buildTreemap(racineAnura, { width: 800, height: 600, reglages: LIGNEE })
    for (const nom of ['Ranidae', 'Bufonidae']) expect(couleur(rects, nom), nom).toBe(couleur(complet, nom))
  })

  it('drill sur Amphibia', () => {
    expect(couleur(buildPartition(arbre(HERPETO), { rootId: 'classe:Amphibia', reglages: LIGNEE }))).toBe(reference)
  })

  it('même couleur dans les trois constructeurs (Empilement/Rayonnement, Mosaïque, Couronne)', () => {
    const root = arbre(HERPETO)
    expect(couleur(buildTreemap(root, { width: 800, height: 600, reglages: LIGNEE }))).toBe(reference)
    const plat: RadialDatum[] = []
    const marche = (d: RadialDatum) => {
      plat.push(d)
      d.children?.forEach(marche)
    }
    marche(buildRadialTree(root, { baseLevel: 5, racine: null }, LIGNEE)!)
    expect(couleur(plat)).toBe(reference)
  })

  it('le compte d’ancres est celui de l’arbre complet, même élagué', () => {
    expect(buildAncres(arbre(HERPETO)).nbAncres).toBe(2)
    expect(buildAncres(arbreDeSource(source(AMPHIBIA, 'retirer'))!).nbAncres).toBe(2)
  })
})

// ── AC7 ─────────────────────────────────────────────────────────────────────

describe('AC7 : aucun enfant n’empiète sur une ancre voisine', () => {
  it('`refleter` : idempotente sur [0, 1], réfléchit aux bornes', () => {
    for (const t of [0, 0.25, 0.5, 1]) expect(refleter(t)).toBe(t)
    expect(refleter(1.07)).toBeCloseTo(0.93, 12)
    expect(refleter(-0.05)).toBeCloseTo(0.05, 12)
    expect(refleter(0.95 + 0.12)).toBeCloseTo(0.93, 12)
  })

  it.each([
    ['herpéto', 2],
    ['base réelle', 37],
  ])('%s (%i ancres) : trois écarts, tirages 0..99, 30 enfants par ancre', (_nom, nbAncres) => {
    // Un compteur et une assertion finale : 12 millions d'`expect` feraient expirer le test.
    let verifies = 0
    const violations: string[] = []
    for (const largeur of LARGEURS_ARBRE)
      for (let tirage = 0; tirage < 100; tirage++) {
        const demi = demiLargeurs(nbAncres, tirage, CRAN_LIGNEE[largeur])
        const positions = Array.from({ length: nbAncres }, (_, i) => positionAncre(i, tirage))
        positions.forEach((tA, i) => {
          for (let j = 0; j < 30; j++) {
            const tE = positionEnfant(tA, j, demi[i])
            const horsRampe = tE < 0 || tE > 1
            const empiete = positions.some((tB, k) => k !== i && Math.abs(tE - tA) > Math.abs(tE - tB) + 1e-12)
            if (horsRampe || empiete) violations.push(`${largeur} tirage ${tirage} ancre ${i} enfant ${j}`)
            verifies++
          }
        })
      }
    expect(violations).toEqual([])
    expect(verifies).toBe(3 * 100 * nbAncres * 30)
  })

  it('les constructeurs posent la demi-largeur de `demiLargeurs` (base réelle)', () => {
    const r: ReglagesArbre = { mode: 'lignee', tirage: 13, largeur: 'large' }
    const nodes = buildPartition(arbre(BASE_REELLE_LIKE), { reglages: r })
    const demi = demiLargeurs(37, 13, CRAN_LIGNEE.large)
    const enfants = nodes.filter((n) => n.lignee)
    expect(enfants.length).toBeGreaterThan(37)
    for (const n of enfants) expect(n.lignee!.demiLargeur).toBe(demi[n.classeIndex])
  })
})

// ── AC8 ─────────────────────────────────────────────────────────────────────

describe('AC8 : la teinte d’un enfant est un échantillon de la rampe (ADR-26-22)', () => {
  it('teinte du remplissage = teinte de `sampleRamp(tEnfant)`, avant replacement de la clarté', () => {
    let compares = 0
    for (const largeur of LARGEURS_ARBRE)
      for (const tirage of [0, 1, 5, 42]) {
        const r: ReglagesArbre = { mode: 'lignee', tirage, largeur }
        for (const n of buildPartition(arbre(BASE_REELLE_LIKE), { reglages: r }).filter((p) => p.lignee)) {
          const tE = positionEnfant(positionAncre(n.classeIndex, tirage), n.lignee!.j, n.lignee!.demiLargeur)
          const echantillon = hexToOklch(sampleRamp(tE, DEFAULT_RAMP))
          const peint = hexToOklch(colorForNode(n, DEFAULT_RAMP, 'fill', r))
          if (echantillon.c < 0.04 || peint.c < 0.04) continue // teinte instable sous ce seuil
          const dh = Math.abs(((peint.h - echantillon.h + 540) % 360) - 180)
          expect(dh, `${n.name} t=${tE}`).toBeLessThan(3)
          compares++
        }
      }
    expect(compares).toBeGreaterThan(300)
  })
})
