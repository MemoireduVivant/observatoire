// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-6` (D6-2 à D6-6) : **fixer la couleur d'un grand groupe**, le moteur.
 *
 *  - AC3 : sans épingle, rien ne bouge, à l'octet ;
 *  - AC4 : l'épingle remplace l'échantillon de rampe, pas la clarté (option B) ;
 *  - AC5 : épingler une ancre ne déplace aucune autre ancre (aucune réindexation), tirage 0 et 37 ;
 *  - AC6 : en lignée sous une ancre épinglée, les enfants se distinguent par la clarté seule ;
 *  - AC7 : une épingle orpheline n'a aucun effet de rendu (`epinglesOrphelines`) ;
 *  - AC8 : même couleur dans les trois constructeurs, sous filtre et après drill ;
 *  - AC9 : le plancher de lisibilité de la story 1 tient sur 500 épingles aléatoires.
 */
import { describe, it, expect } from 'vitest'
import { buildTaxoTree, computeAggregates, type TaxonDatum } from '../buildTaxoTree'
import type { TaxoSpecies } from '@/components/dashboards/representations/types'
import { buildPartition, colorForNode, type ColorableNode, type ColorRole } from '../partitionLayout'
import { buildTreemap } from '../treemapLayout'
import { buildRadialTree, type RadialDatum } from '../radialTreeAdapter'
import { arbreDeSource, racineImplicite } from '../arbreFiltre'
import { epinglesOrphelines, listerAncres } from '../listerAncres'
import { REGLAGES_ARBRE_DEFAUT, type ReglagesArbre } from '../reglagesArbre'
import { DEFAULT_RAMP } from '@/hooks/useChartRamp'
import { contrastRatio, getContrastTextColor } from '@/utils/colors'
import { deltaEOk, hexToOklch } from '@/utils/oklch'
import { SEUIL_LISIBILITE } from '@/lib/themeResolve'
import { couleurLibelle, couleurPeinte, DIMMED_OPACITY, ETEINT_COULEUR, ETEINT_OPACITY, PAGE_BACKGROUND } from '../segmentPaint'

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: '', phylum: '', classe: '', ordre: '', famille: '', ...o }
}

/** Herpéto : Amphibia est une classe, Squamata une ancre sans classe. */
const HERPETO: Array<[string, TaxoSpecies]> = [
  ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae', cdRefSp: 1 })],
  ['5', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Anura', famille: 'Bufonidae', cdRefSp: 5 })],
  ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Urodela', famille: 'Salamandridae', cdRefSp: 2 })],
  ['3', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Lacertidae', cdRefSp: 3 })],
  ['4', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Colubridae', cdRefSp: 4 })],
]
const CD_AMPHIBIA = 185961
const CD_SQUAMATA = 186254
const CD_REF_HERPETO = new Map<string, number>([
  ['regne:Animalia', 183716],
  ['phylum:Chordata', 185694],
  ['classe:Amphibia', CD_AMPHIBIA],
  ['ordre:Anura', 185983],
  ['ordre:Urodela', 186049],
  ['ordre:Squamata', CD_SQUAMATA],
  ['famille:Ranidae', 186066],
])

/** 32 classes et 5 ancres sans classe (`N + M = 37`), toutes avec un `cd_ref` (`5000 + i`, `6000 + i`). */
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
const CD_REF_REELS = new Map<string, number>([
  ...Array.from({ length: 32 }, (_, i): [string, number] => [`classe:Classe${i}`, 5000 + i]),
  ...Array.from({ length: 5 }, (_, i): [string, number] => [`ordre:SansClasse${i}`, 6000 + i]),
])

function arbre(especes: Array<[string, TaxoSpecies]>, cdRefs: ReadonlyMap<string, number>): TaxonDatum {
  const root = buildTaxoTree(new Map(especes), new Set(especes.map(([k]) => k)), cdRefs)!
  computeAggregates(root)
  return root
}

const avec = (base: ReglagesArbre, epingles: Array<[number, string]>): ReglagesArbre => ({
  ...base,
  epingles: new Map(epingles),
})
const LIGNEE: ReglagesArbre = { ...REGLAGES_ARBRE_DEFAUT, mode: 'lignee' }
const BLEU = '#2f6fd0'
const ROLES: ColorRole[] = ['fill', 'stroke', 'link', 'node']

type Noeud = { name: string } & ColorableNode
const peint = (nodes: Noeud[], nom: string, r: ReglagesArbre, role: ColorRole = 'fill') => {
  const n = nodes.find((x) => x.name === nom)
  if (!n) throw new Error(`nœud absent : ${nom}`)
  return colorForNode(n, DEFAULT_RAMP, role, r)
}
const ecartTeinte = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)

function aplatir(d: RadialDatum | null): RadialDatum[] {
  const out: RadialDatum[] = []
  const marche = (n: RadialDatum) => {
    out.push(n)
    n.children?.forEach(marche)
  }
  if (d) marche(d)
  return out
}

// ── AC3 ─────────────────────────────────────────────────────────────────────

describe('AC3 : sans épingle, rien ne bouge', () => {
  it('1 302 combinaisons × 4 rôles × 2 modes : une épingle absente, ou sur un autre cd_ref, ne change aucun octet', () => {
    let n = 0
    for (const base of [REGLAGES_ARBRE_DEFAUT, LIGNEE])
      for (let level = 0; level <= 6; level++)
        for (let classeIndex = -1; classeIndex <= 29; classeIndex++)
          for (let siblingIndex = 0; siblingIndex <= 5; siblingIndex++) {
            const noeud: ColorableNode = { level, classeIndex, siblingIndex, lignee: { j: 1, demiLargeur: 0.08 } }
            for (const role of ROLES) {
              const avant = colorForNode(noeud, DEFAULT_RAMP, role, base)
              expect(colorForNode(noeud, DEFAULT_RAMP, role, avec(base, [[42, BLEU]]))).toBe(avant)
              expect(colorForNode({ ...noeud, cdRefAncre: 7 }, DEFAULT_RAMP, role, avec(base, [[42, BLEU]]))).toBe(avant)
              expect(colorForNode({ ...noeud, cdRefAncre: 7 }, DEFAULT_RAMP, role, base)).toBe(avant)
            }
            n++
          }
    expect(n).toBe(1302 * 2)
  })

  it('les constructeurs ne posent `cdRefAncre` que sous une ancre épinglée', () => {
    const root = arbre(BASE_REELLE_LIKE, CD_REF_REELS)
    for (const r of [REGLAGES_ARBRE_DEFAUT, LIGNEE, avec(REGLAGES_ARBRE_DEFAUT, [[999999, BLEU]])]) {
      expect(buildPartition(root, { reglages: r }).filter((p) => 'cdRefAncre' in p)).toEqual([])
      expect(buildTreemap(root, { width: 800, height: 600, reglages: r }).filter((p) => 'cdRefAncre' in p)).toEqual([])
      expect(aplatir(buildRadialTree(root, { baseLevel: 5, racine: null }, r)).filter((p) => 'cdRefAncre' in p)).toEqual([])
    }
    expect(buildPartition(root, { reglages: avec(REGLAGES_ARBRE_DEFAUT, []) })).toEqual(buildPartition(root))
  })
})

// ── AC4 ─────────────────────────────────────────────────────────────────────

describe('AC4 : l’épingle remplace l’échantillon, pas la clarté (D6-3)', () => {
  const root = arbre(HERPETO, CD_REF_HERPETO)

  it('l’ancre épinglée a la teinte de l’épingle (± 2°) ; ses descendants aussi, un palier plus clair à chaque rang', () => {
    const r = avec(REGLAGES_ARBRE_DEFAUT, [[CD_AMPHIBIA, BLEU]])
    const nodes = buildPartition(root, { reglages: r })
    const cible = hexToOklch(BLEU)
    const [classe, ordre, famille] = ['Amphibia', 'Anura', 'Ranidae'].map((nom) => hexToOklch(peint(nodes, nom, r)))
    for (const c of [classe, ordre, famille]) expect(ecartTeinte(c.h, cible.h)).toBeLessThanOrEqual(2)
    expect(ordre.l).toBeGreaterThan(classe.l)
    expect(famille.l).toBeGreaterThan(ordre.l)
    // Squamata, non épinglée, garde sa couleur.
    expect(peint(nodes, 'Squamata', r)).toBe(peint(buildPartition(root), 'Squamata', REGLAGES_ARBRE_DEFAUT))
  })

  it('la clarté reste dans la bande des ancres, quelle que soit la clarté saisie', () => {
    // Bande des ancres au palier 0 : [CLASSE_L_MIN, CLASSE_L_MIN + CLASSE_L_SPAN] = [0,38 ; 0,64].
    for (const saisie of ['#f4f8ff', '#e6ffe6', '#050a1a', '#000000', '#ffffff', BLEU]) {
      const r = avec(REGLAGES_ARBRE_DEFAUT, [[CD_AMPHIBIA, saisie]])
      const l = hexToOklch(peint(buildPartition(root, { reglages: r }), 'Amphibia', r)).l
      expect(l, saisie).toBeGreaterThanOrEqual(0.38 - 0.005)
      expect(l, saisie).toBeLessThanOrEqual(0.64 + 0.005)
    }
  })

  it('une épingle très claire et une très sombre de même teinte rendent deux clartés différentes de la bande', () => {
    const rendu = (saisie: string) => {
      const r = avec(REGLAGES_ARBRE_DEFAUT, [[CD_AMPHIBIA, saisie]])
      return hexToOklch(peint(buildPartition(root, { reglages: r }), 'Amphibia', r))
    }
    const clair = rendu('#6f9ee0')
    const sombre = rendu('#2a4f8a')
    expect(clair.l).toBeGreaterThan(sombre.l)
    expect(ecartTeinte(clair.h, sombre.h)).toBeLessThan(4)
  })
})

// ── AC5 ─────────────────────────────────────────────────────────────────────

describe('AC5 : épingler une ancre ne déplace aucune autre (D6-4)', () => {
  const root = arbre(BASE_REELLE_LIKE, CD_REF_REELS)

  it.each([0, 37])('tirage %i, modes classe et lignée : seules l’ancre épinglée et sa descendance changent', (tirage) => {
    for (const mode of ['classe', 'lignee'] as const) {
      const sans: ReglagesArbre = { ...REGLAGES_ARBRE_DEFAUT, mode, tirage }
      const r = avec(sans, [[5007, BLEU]])
      const a = buildPartition(root, { reglages: sans })
      const b = buildPartition(root, { reglages: r })
      const sousClasse7 = new Set(['Classe7', 'Ordre7', 'Famille7'])
      let changes = 0
      a.forEach((n, i) => {
        const avant = colorForNode(n, DEFAULT_RAMP, 'fill', sans)
        const apres = colorForNode(b[i], DEFAULT_RAMP, 'fill', r)
        if (sousClasse7.has(n.name)) {
          expect(apres, n.name).not.toBe(avant)
          changes++
        } else {
          expect(apres, `${mode} ${n.name}`).toBe(avant)
        }
      })
      expect(changes).toBe(3)
    }
  })

  it('l’ancre épinglée ignore le tirage', () => {
    const couleurs = [0, 1, 37, 99].map((tirage) => {
      const r = avec({ ...REGLAGES_ARBRE_DEFAUT, tirage }, [[5007, BLEU]])
      return peint(buildPartition(root, { reglages: r }), 'Classe7', r)
    })
    expect(couleurs[0]).not.toBe(peint(buildPartition(root), 'Classe7', REGLAGES_ARBRE_DEFAUT))
    expect(new Set(couleurs).size).toBe(1)
  })

  it('une ancre sans classe s’épingle comme une classe', () => {
    const r = avec(REGLAGES_ARBRE_DEFAUT, [[6002, BLEU]])
    const c = hexToOklch(peint(buildPartition(root, { reglages: r }), 'SansClasse2', r))
    expect(ecartTeinte(c.h, hexToOklch(BLEU).h)).toBeLessThanOrEqual(2)
  })
})

// ── AC6 ─────────────────────────────────────────────────────────────────────

describe('AC6 : la lignée sous une ancre épinglée se lit par la clarté (D6-5)', () => {
  const root = arbre(HERPETO, CD_REF_HERPETO)
  const r = avec(LIGNEE, [[CD_AMPHIBIA, BLEU]])

  it.each([0, 37])('tirage %i : Anura et Urodela, même teinte, clartés différentes (ΔE ≥ 0,02)', (tirage) => {
    const rt = { ...r, tirage }
    const nodes = buildPartition(root, { reglages: rt })
    const anura = hexToOklch(peint(nodes, 'Anura', rt))
    const urodela = hexToOklch(peint(nodes, 'Urodela', rt))
    expect(ecartTeinte(anura.h, urodela.h)).toBeLessThanOrEqual(2)
    expect(Math.abs(anura.l - urodela.l)).toBeGreaterThan(0.02)
    expect(deltaEOk(anura, urodela)).toBeGreaterThanOrEqual(0.02)
  })

  it('aucune teinte hors épingle dans la branche, sur les quatre rôles', () => {
    const nodes = buildPartition(root, { reglages: r })
    const cible = hexToOklch(BLEU).h
    for (const nom of ['Amphibia', 'Anura', 'Urodela', 'Ranidae', 'Bufonidae', 'Salamandridae'])
      for (const role of ['fill', 'link', 'node'] as const) {
        const c = hexToOklch(peint(nodes, nom, r, role))
        expect(ecartTeinte(c.h, cible), `${nom} ${role}`).toBeLessThanOrEqual(2)
      }
  })

  it('les familles gardent la clarté de leur ordre, un palier au-dessus', () => {
    const nodes = buildPartition(root, { reglages: r })
    const l = (nom: string) => hexToOklch(peint(nodes, nom, r)).l
    expect(l('Ranidae')).toBeGreaterThan(l('Anura'))
    expect(l('Salamandridae')).toBeGreaterThan(l('Urodela'))
  })
})

// ── AC7 ─────────────────────────────────────────────────────────────────────

describe('AC7 : épingles orphelines (D6-2, D6-6)', () => {
  const root = arbre(HERPETO, CD_REF_HERPETO)

  it('`epinglesOrphelines` rend les cd_ref qui ne sont l’ancre d’aucun grand groupe, dans l’ordre stocké', () => {
    const ancres = listerAncres(root)
    const epingles = new Map([
      [999999, BLEU],
      [CD_AMPHIBIA, BLEU],
      [185983, BLEU], // Anura : un ordre sous une classe, pas une ancre
      [CD_SQUAMATA, BLEU],
    ])
    expect(epinglesOrphelines(epingles, ancres)).toEqual([999999, 185983])
    expect(epinglesOrphelines(new Map(), ancres)).toEqual([])
    expect(epinglesOrphelines(epingles, [])).toEqual([999999, CD_AMPHIBIA, 185983, CD_SQUAMATA])
  })

  it('une épingle orpheline, ou sur un nœud qui n’est pas une ancre, n’a aucun effet de rendu', () => {
    const r = avec(REGLAGES_ARBRE_DEFAUT, [
      [999999, BLEU],
      [185983, BLEU],
    ])
    const a = buildPartition(root)
    const b = buildPartition(root, { reglages: r })
    expect(b.map((n) => colorForNode(n, DEFAULT_RAMP, 'fill', r))).toEqual(a.map((n) => colorForNode(n, DEFAULT_RAMP)))
  })

  it('une ancre sans cd_ref n’est pas épinglable : aucun effet', () => {
    const sansCdRef = arbre(HERPETO, new Map())
    const r = avec(REGLAGES_ARBRE_DEFAUT, [[CD_AMPHIBIA, BLEU]])
    expect(buildPartition(sansCdRef, { reglages: r }).filter((p) => 'cdRefAncre' in p)).toEqual([])
  })
})

// ── AC8 ─────────────────────────────────────────────────────────────────────

describe('AC8 : la même couleur partout, sous filtre et après drill', () => {
  const r = avec(LIGNEE, [[CD_AMPHIBIA, BLEU]])
  const source = (selection: string[], mode: 'retirer' | 'griser') => ({
    speciesData: new Map(HERPETO),
    observedCdRefs: new Set(HERPETO.map(([k]) => k)),
    cdRefByNode: CD_REF_HERPETO,
    filtrage: { selection: new Set(selection), mode },
  })
  const complet = buildPartition(arbre(HERPETO, CD_REF_HERPETO), { reglages: r })
  const NOMS = ['Amphibia', 'Anura', 'Urodela', 'Ranidae', 'Salamandridae']
  const reference = (nom: string) => peint(complet, nom, r)

  it('la référence est bien épinglée (sinon le reste ne prouve rien)', () => {
    expect(reference('Anura')).not.toBe(peint(buildPartition(arbre(HERPETO, CD_REF_HERPETO), { reglages: LIGNEE }), 'Anura', LIGNEE))
  })

  it('Mosaïque, Empilement/Rayonnement, Couronne', () => {
    const root = arbre(HERPETO, CD_REF_HERPETO)
    const rects = buildTreemap(root, { width: 800, height: 600, reglages: r })
    const couronne = aplatir(buildRadialTree(root, { baseLevel: 5, racine: null }, r))
    for (const nom of NOMS) {
      expect(peint(rects, nom, r), `Mosaïque ${nom}`).toBe(reference(nom))
      expect(peint(couronne, nom, r), `Couronne ${nom}`).toBe(reference(nom))
    }
  })

  it('sous filtre griser et retirer', () => {
    for (const mode of ['griser', 'retirer'] as const) {
      const nodes = buildPartition(arbreDeSource(source(['1', '5', '2'], mode)), { reglages: r })
      for (const nom of NOMS) expect(peint(nodes, nom, r), `${mode} ${nom}`).toBe(reference(nom))
    }
  })

  it('Mosaïque élaguée : racine implicite Anura (une racine qui n’est pas l’ancre épinglée)', () => {
    const anoures = arbreDeSource(source(['1', '5'], 'retirer'))
    const racine = racineImplicite(anoures)?.at(-1) ?? anoures
    expect(racine?.name).toBe('Anura')
    const rects = buildTreemap(racine, { width: 800, height: 600, reglages: r })
    for (const nom of ['Ranidae', 'Bufonidae']) expect(peint(rects, nom, r), nom).toBe(peint(complet, nom, r))
    // La Couronne dessine le même arbre élagué.
    const couronne = aplatir(buildRadialTree(anoures, { baseLevel: 5, racine: null }, r))
    for (const nom of ['Anura', 'Ranidae']) expect(peint(couronne, nom, r), nom).toBe(reference(nom))
  })

  it('drill sur Amphibia puis sur Anura', () => {
    const root = arbre(HERPETO, CD_REF_HERPETO)
    for (const rootId of ['classe:Amphibia', 'ordre:Anura']) {
      const nodes = buildPartition(root, { rootId, reglages: r })
      for (const nom of ['Ranidae', 'Bufonidae']) expect(peint(nodes, nom, r), `${rootId} ${nom}`).toBe(peint(complet, nom, r))
    }
  })
})

// ── AC9 ─────────────────────────────────────────────────────────────────────

/** Générateur à graine fixe (mulberry32), celui de `segmentPaint.test.ts`. */
function couleursAleatoires(n: number, graine: number): string[] {
  let s = graine >>> 0
  const suivant = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return Array.from({ length: n }, () => `#${Math.floor(suivant() * 0x1000000).toString(16).padStart(6, '0')}`)
}

/** Plancher D1-8 de la story 1 : jamais moins lisible que ce que la couleur permet, plafonné à 4,5. */
function plancher(peinte: string): number {
  return Math.min(SEUIL_LISIBILITE, contrastRatio(getContrastTextColor(peinte), peinte))
}

describe('AC9 : le plancher de lisibilité tient sur 500 épingles aléatoires', () => {
  it('ancre, ordre et famille, classe et lignée, états normal, estompé, éteint', () => {
    const root = arbre(HERPETO, CD_REF_HERPETO)
    const etats = [
      { nom: 'normal', opacite: 1, estompe: false, eteint: false },
      { nom: 'estompé', opacite: DIMMED_OPACITY, estompe: true, eteint: false },
      { nom: 'éteint', opacite: ETEINT_OPACITY, estompe: false, eteint: true },
    ] as const
    const epingles = couleursAleatoires(500, 20261026)
    expect(new Set(epingles).size).toBeGreaterThan(490)
    let compares = 0
    for (const couleur of epingles)
      for (const base of [REGLAGES_ARBRE_DEFAUT, LIGNEE]) {
        const r = avec(base, [[CD_AMPHIBIA, couleur]])
        const nodes = buildPartition(root, { reglages: r })
        // La pile réelle de la Mosaïque : Animalia > Chordata > Amphibia > Urodela > Salamandridae.
        const pile = ['Animalia', 'Chordata', 'Amphibia', 'Urodela', 'Salamandridae'].map((nom) => peint(nodes, nom, r))
        for (const etat of etats) {
          let dessous = PAGE_BACKGROUND
          for (const fill of pile) {
            dessous = couleurPeinte(etat.eteint ? ETEINT_COULEUR : fill, etat.opacite, dessous)
            const texte = couleurLibelle(dessous, etat.estompe)
            expect(contrastRatio(texte, dessous), `${couleur} ${etat.nom} ${dessous}`).toBeGreaterThanOrEqual(plancher(dessous) - 1e-9)
            compares++
          }
        }
      }
    expect(compares).toBe(500 * 2 * etats.length * 5)
  })
})
