// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-couronne-labels-4` (AC1, AC2) : la borne fermée du rayon de la Couronne.
 *
 * ⭐ **L'oracle est indépendant de la formule** : la boîte d'un libellé est reconstruite par le
 * placement RÉEL (`radialLabelPlacement`, contre-rotation de l'hémisphère gauche comprise) puis par
 * `boiteLabel`, celle de l'anti-collision, élargie du halo. Une borne écrite en convention
 * trigonométrique, ou qui oublierait que l'hémisphère gauche écrit lui aussi vers l'extérieur,
 * ferait sortir ces boîtes-là du cadre.
 */
import { describe, it, expect, vi } from 'vitest'
import { PLANCHER_RAYON, borneCandidat, placeAuCadre, rayonSansCoupure, type CadreCouronne, type CandidatFrange } from '../cadrageCouronne'
import { boiteLabel, rejeterCollisions } from '../radialLabelCollision'
import { LABEL_GAP, radialLabelPlacement } from '../radialTreeLayout'

vi.mock('../radialLabelCollision', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../radialLabelCollision')>()
  return { ...actual, rejeterCollisions: vi.fn(actual.rejeterCollisions) }
})

const DEMI_HALO = 1.1
const OPTS = { gap: LABEL_GAP, demiHalo: DEMI_HALO }
const TOL = 1e-6

/** Les coins du bloc, halo compris, posés comme le composant les peint, au rayon `R`. */
function coins(c: CandidatFrange, R: number, course = c.largeur) {
  const p = radialLabelPlacement(c.angle, c.rho * R)
  const largeur = Math.min(c.largeur, course) + 2 * DEMI_HALO
  return boiteLabel({
    x: p.x,
    y: p.y,
    rotateDeg: p.rotateDeg,
    // Le halo déborde aussi vers le nœud : le bloc élargi commence un demi-halo plus tôt.
    dx: p.anchor === 'start' ? p.dx - DEMI_HALO : p.dx + DEMI_HALO,
    anchor: p.anchor,
    largeur,
    hauteur: c.hauteur + 2 * DEMI_HALO,
    depth: 1,
    cheminId: '',
  })
}

function tient(c: CandidatFrange, R: number, cadre: CadreCouronne, course?: number): boolean {
  return coins(c, R, course).every(
    ([x, y]) => Math.abs(x) <= cadre.innerW / 2 + TOL && Math.abs(y) <= cadre.innerH / 2 + TOL
  )
}

/** Générateur déterministe (xorshift), pour balayer des angles et des tailles sans hasard réel. */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s ^= s << 13
    s >>>= 0
    s ^= s >>> 17
    s ^= s << 5
    s >>>= 0
    return s / 0x100000000
  }
}

function candidatsAleatoires(seed: number, n: number): CandidatFrange[] {
  const r = rng(seed)
  return Array.from({ length: n }, () => ({
    angle: r() * Math.PI * 2,
    rho: 0.5 + r() * 0.5,
    largeur: 20 + r() * 64,
    hauteur: r() < 0.3 ? 19.25 : 11,
  }))
}

describe('AC1 : borne pure', () => {
  // Cadres assez grands pour que le plancher (`PLANCHER_RAYON`) ne décide pas : l'AC2 le teste.
  it('un seul libellé à 3 h dans un cadre carré : R = innerW/2 − g − w − demi-halo, au pixel près', () => {
    const c: CandidatFrange = { angle: Math.PI / 2, rho: 1, largeur: 60, hauteur: 11 }
    const cadre = { innerW: 1000, innerH: 1000 }
    const { rayon, auPlancher } = rayonSansCoupure([c], cadre, OPTS)
    expect(auPlancher).toBe(false)
    expect(rayon).toBeCloseTo(500 - LABEL_GAP - 60 - DEMI_HALO, 6)
    // À ρ = 1/2, la même place se gagne deux fois plus loin.
    expect(borneCandidat({ ...c, rho: 0.5 }, cadre, OPTS)).toBeCloseTo((500 - LABEL_GAP - 60 - DEMI_HALO) / 0.5, 6)
  })

  it('à 9 h, hémisphère gauche contre-tourné : même borne qu’à 3 h, et la boîte réelle tient', () => {
    const droite: CandidatFrange = { angle: Math.PI / 2, rho: 1, largeur: 60, hauteur: 11 }
    const gauche: CandidatFrange = { ...droite, angle: (3 * Math.PI) / 2 }
    const cadre = { innerW: 1000, innerH: 1000 }
    const R = rayonSansCoupure([gauche], cadre, OPTS).rayon
    expect(R).toBeCloseTo(rayonSansCoupure([droite], cadre, OPTS).rayon, 9)
    expect(tient(gauche, R, cadre)).toBe(true)
    expect(tient(gauche, R + 0.01, cadre)).toBe(false)
  })

  it('un libellé à 12 h dans un cadre large : seule la hauteur décide', () => {
    const c: CandidatFrange = { angle: 0, rho: 1, largeur: 60, hauteur: 11 }
    const R = rayonSansCoupure([c], { innerW: 2000, innerH: 1000 }, OPTS).rayon
    expect(R).toBeCloseTo(500 - LABEL_GAP - 60 - DEMI_HALO, 6)
    // Élargir le cadre ne rend rien : la largeur ne contraint pas un nom vertical.
    expect(rayonSansCoupure([c], { innerW: 4000, innerH: 1000 }, OPTS).rayon).toBeCloseTo(R, 9)
  })

  it('un nom qui part vers le grand côté ne coûte rien : le disque décide', () => {
    const c: CandidatFrange = { angle: Math.PI / 2, rho: 1, largeur: 60, hauteur: 11 }
    const r = rayonSansCoupure([c], { innerW: 3000, innerH: 1000 }, OPTS)
    expect(r.rayon).toBe(500)
    expect(r.disque).toBe(500)
  })

  describe('optimalité : à R aucune boîte ne sort ; à R + ε au moins une, sauf si R est le disque', () => {
    const CADRES: CadreCouronne[] = [
      { innerW: 1400, innerH: 1000 },
      { innerW: 1900, innerH: 1060 },
      { innerW: 1100, innerH: 2000 },
      { innerW: 1500, innerH: 1500 },
    ]
    for (const cadre of CADRES) {
      for (const seed of [1, 7, 2613]) {
        it(`${cadre.innerW} × ${cadre.innerH}, graine ${seed}`, () => {
          const cands = candidatsAleatoires(seed, 40)
          const { rayon, disque, auPlancher } = rayonSansCoupure(cands, cadre, OPTS)
          expect(auPlancher).toBe(false)
          expect(cands.every((c) => tient(c, rayon, cadre))).toBe(true)
          if (rayon < disque) expect(cands.some((c) => !tient(c, rayon + 0.01, cadre))).toBe(true)
        })
      }
    }
  })

  it('indépendance de l’anti-collision : un candidat de plus ne peut que baisser R, sans appeler `rejeterCollisions`', () => {
    vi.mocked(rejeterCollisions).mockClear()
    const cadre = { innerW: 1900, innerH: 1060 }
    const base = candidatsAleatoires(11, 30)
    const R0 = rayonSansCoupure(base, cadre, OPTS).rayon
    // Un candidat collé sur un voisin (même angle à 1e-4 près) : l'anti-collision le rejetterait.
    const doublon: CandidatFrange = { ...base[0], angle: base[0].angle + 1e-4 }
    expect(rayonSansCoupure([...base, doublon], cadre, OPTS).rayon).toBeLessThanOrEqual(R0)
    for (const extra of candidatsAleatoires(12, 50)) {
      expect(rayonSansCoupure([...base, extra], cadre, OPTS).rayon).toBeLessThanOrEqual(R0 + TOL)
    }
    expect(rejeterCollisions).not.toHaveBeenCalled()
  })

  describe('seuil d’arc : un nom que l’arc masque ne réserve pas de place', () => {
    const cadre = { innerW: 1000, innerH: 1000 }
    const c: CandidatFrange = { angle: Math.PI / 2, rho: 1, largeur: 60, hauteur: 11 }
    const borne = 500 - LABEL_GAP - 60 - DEMI_HALO

    it('seuil au-dessus de la borne : R reste juste sous le seuil, le nom y est masqué', () => {
      const R = rayonSansCoupure([{ ...c, seuil: 470 }], cadre, OPTS).rayon
      expect(R).toBeLessThan(470)
      expect(R).toBeCloseTo(470, 3)
    })

    it('seuil sous la borne : le nom sera peint, la borne décide', () => {
      expect(rayonSansCoupure([{ ...c, seuil: 420 }], cadre, OPTS).rayon).toBeCloseTo(borne, 6)
    })

    it('seuil au-delà du disque : le nom ne contraint rien', () => {
      expect(rayonSansCoupure([{ ...c, seuil: 2000 }], cadre, OPTS).rayon).toBe(500)
    })
  })

  it('cadre non mesuré : rayon nul, jamais un NaN', () => {
    expect(rayonSansCoupure([], { innerW: 0, innerH: 0 }, OPTS)).toEqual({ rayon: 0, disque: 0, auPlancher: false })
    expect(rayonSansCoupure([{ angle: 1, rho: 1, largeur: 50, hauteur: 11 }], { innerW: 0, innerH: 300 }, OPTS).rayon).toBe(0)
  })
})

describe('AC2 : plancher', () => {
  // Cadre 374 × 600 (390 px moins les gouttières), marges de 10 px : boîte intérieure 354 × 580.
  const cadre = { innerW: 354, innerH: 580 }
  const police = 11
  // Familles de 18 caractères : 18 × 11 × 0,58 ≈ 115 px, abrégées à la course de frange (84).
  const LABEL_RUN = 84
  const cands = candidatsAleatoires(5, 60).map((c) => ({ ...c, rho: 1, largeur: LABEL_RUN, hauteur: police }))
  cands.push({ angle: Math.PI / 2, rho: 1, largeur: LABEL_RUN, hauteur: police })

  it('R vaut le plancher, une fraction du petit côté', () => {
    const r = rayonSansCoupure(cands, cadre, OPTS)
    expect(r.auPlancher).toBe(true)
    expect(r.rayon).toBe(PLANCHER_RAYON * 354)
    // Sans plancher, la borne serait bien plus bas : c'est lui qui décide ici.
    expect(Math.min(...cands.map((c) => borneCandidat(c, cadre, OPTS)))).toBeLessThan(PLANCHER_RAYON * 354)
  })

  it('chaque course vaut au plus sa place au cadre, et aucune boîte ne sort', () => {
    const { rayon } = rayonSansCoupure(cands, cadre, OPTS)
    let abreges = 0
    for (const c of cands) {
      const course = Math.min(LABEL_RUN, placeAuCadre(c, rayon, cadre, OPTS))
      if (course < c.largeur) abreges += 1
      expect(tient(c, rayon, cadre, course)).toBe(true)
    }
    // Non-vacuité : le plancher a bien imposé des abréviations.
    expect(abreges).toBeGreaterThan(0)
  })

  it('la place au cadre est exacte : un pixel de plus et la boîte sort', () => {
    const c: CandidatFrange = { angle: Math.PI / 2, rho: 1, largeur: LABEL_RUN, hauteur: police }
    const { rayon } = rayonSansCoupure([c], cadre, OPTS)
    const place = placeAuCadre(c, rayon, cadre, OPTS)
    expect(place).toBeCloseTo(177 - rayon - LABEL_GAP - DEMI_HALO, 6)
    expect(tient({ ...c, largeur: place }, rayon, cadre)).toBe(true)
    expect(tient({ ...c, largeur: place + 0.5 }, rayon, cadre)).toBe(false)
  })

  it('place négative : course nulle (le libellé sera masqué, jamais coupé)', () => {
    const c: CandidatFrange = { angle: Math.PI / 2, rho: 1, largeur: 50, hauteur: 11 }
    expect(placeAuCadre(c, 500, { innerW: 300, innerH: 300 }, OPTS)).toBe(0)
  })
})
