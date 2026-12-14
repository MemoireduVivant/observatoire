// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — planificateur de migration des images (story `backlog-images-admin-config`, T8/AC9).
 *
 * ⛔ **AC9 (idempotence) est prouvé ici, pas en lançant deux fois le script.** Le critère de
 * recompression est DIMENSIONNEL : après une passe, l'image est dans les bornes de sa cible,
 * donc la passe suivante la saute par construction. On simule ça avec une sonde/compresseur
 * de test qui reproduisent l'arithmétique réelle du module de production.
 */
import { describe, it, expect } from 'vitest'
import {
  cibleDuChemin,
  doitRecompresser,
  migrerCle,
  miroirImageMort,
  normaliserChemin,
} from '../adminImageMigration'
import { CIBLE_FAVICON, CIBLE_LOGO, CIBLE_POPUP, calculerDimensions } from '../imageCompression'

/**
 * Image en ligne factice portant ses dimensions dans son contenu, pour que la « sonde » de
 * test puisse les relire. Sa LONGUEUR est proportionnelle à la surface : c'est ce qui permet
 * de vérifier que l'allègement est réel sans encodeur JPEG.
 */
function fausseImage(largeur: number, hauteur: number, mime = 'image/jpeg'): string {
  const entete = `data:${mime};base64,${largeur}x${hauteur}|`
  // ~0,05 caractère par pixel : une image plus petite est plus courte, comme dans la réalité.
  return entete + 'A'.repeat(Math.max(4, Math.round(largeur * hauteur * 0.05)))
}

function dimensionsDe(dataUrl: string): { largeur: number; hauteur: number } {
  const m = dataUrl.match(/base64,(\d+)x(\d+)\|/)!
  return { largeur: Number(m[1]), hauteur: Number(m[2]) }
}

const sonde = async (dataUrl: string) => dimensionsDe(dataUrl)

/** Compresseur de test : applique la VRAIE arithmétique de `calculerDimensions`. */
const compresseur = async (dataUrl: string, cible: Parameters<typeof calculerDimensions>[2]) => {
  const { largeur, hauteur } = dimensionsDe(dataUrl)
  const d = calculerDimensions(largeur, hauteur, cible)
  return fausseImage(d.width, d.height)
}

function svgEnLigne(contenu: string): string {
  return 'data:image/svg+xml;base64,' + Buffer.from(contenu, 'utf8').toString('base64')
}

// ─── Résolution de cible par chemin ──────────────────────────────────────────

describe('cibleDuChemin', () => {
  it('normalise les indices de tableau (les 10 pop’ups partagent une cible)', () => {
    expect(normaliserChemin('editorial.popups[7].image')).toBe('editorial.popups[].image')
    expect(cibleDuChemin('editorial.popups[7].image')).toBe(CIBLE_POPUP)
  })

  it('résout logo / favicon vers leurs cibles propres', () => {
    expect(cibleDuChemin('logo.data')).toBe(CIBLE_LOGO)
    expect(cibleDuChemin('favicon.data')).toBe(CIBLE_FAVICON)
  })

  it('⚠️ l’image LEGACY `welcome_image` a une cible : elle est encore LUE sans `popups`', () => {
    expect(cibleDuChemin('editorial.welcome_image')).toBe(CIBLE_POPUP)
  })

  it('un chemin inconnu n’a pas de cible (et ne sera pas touché au hasard)', () => {
    expect(cibleDuChemin('futur.image_inconnue')).toBeNull()
  })
})

// ─── Le critère de recompression ─────────────────────────────────────────────

describe('doitRecompresser — critère DIMENSIONNEL', () => {
  it('vrai au-dessus des bornes', () => {
    expect(doitRecompresser(1280, 705, CIBLE_POPUP)).toBe(true)
  })

  it('faux dans les bornes', () => {
    expect(doitRecompresser(960, 529, CIBLE_POPUP)).toBe(false)
  })

  it('⛔ faux pour la SORTIE de sa propre compression — la clé de l’idempotence', () => {
    const d = calculerDimensions(4032, 3024, CIBLE_POPUP)
    expect(doitRecompresser(d.width, d.height, CIBLE_POPUP)).toBe(false)
  })

  it('honore la borne de HAUTEUR du logo', () => {
    expect(doitRecompresser(300, 1200, CIBLE_LOGO)).toBe(true)
    expect(doitRecompresser(100, 400, CIBLE_LOGO)).toBe(false)
  })
})

// ─── Miroir mort ─────────────────────────────────────────────────────────────

describe('miroirImageMort', () => {
  it('mort quand `popups` existe ET `welcome_image` est renseigné', () => {
    expect(miroirImageMort({ popups: [{ content: 'x', surfaces: ['territoire'] }], welcome_image: 'data:image/png;base64,A' })).toBe(true)
  })

  it('⛔ VIVANT sans `popups` — le retirer effacerait l’image du site public (AC2)', () => {
    expect(miroirImageMort({ welcome: 'x', welcome_image: 'data:image/png;base64,A' })).toBe(false)
  })

  it('faux quand il n’y a rien à retirer', () => {
    expect(miroirImageMort({ popups: [] })).toBe(false)
    expect(miroirImageMort({ popups: [], welcome_image: '' })).toBe(false)
    expect(miroirImageMort(null)).toBe(false)
  })
})

// ─── AC9 — idempotence ───────────────────────────────────────────────────────

describe('AC9 — idempotence', () => {
  const editorialFautif = {
    footer: '',
    legal: '',
    welcome: 'Bienvenue',
    welcome_image: fausseImage(1280, 705),
    popups: [{ content: 'Bienvenue', image: fausseImage(1280, 705), surfaces: ['territoire'] }],
  }

  it('passe 1 : retire le miroir ET recompresse le popup', async () => {
    const { valeur, actions } = await migrerCle('editorial', editorialFautif, sonde, compresseur)
    expect(actions.map((a) => a.genre).sort()).toEqual(['miroir-retire', 'recompressee'])
    expect(Object.hasOwn(valeur as object, 'welcome_image')).toBe(false)
    const img = (valeur as { popups: { image: string }[] }).popups[0].image
    expect(dimensionsDe(img)).toEqual({ largeur: 960, hauteur: 529 })
  })

  it('⛔ passe 2 : AUCUNE modification — l’état est identique au bit près', async () => {
    const p1 = await migrerCle('editorial', editorialFautif, sonde, compresseur)
    const p2 = await migrerCle('editorial', p1.valeur, sonde, compresseur)
    expect(JSON.stringify(p2.valeur)).toBe(JSON.stringify(p1.valeur))
    expect(p2.actions.every((a) => a.genre !== 'recompressee' && a.genre !== 'miroir-retire')).toBe(true)
  })

  it('⛔ passe 3 : toujours identique (pas de délitement générationnel)', async () => {
    let etat: unknown = editorialFautif
    const empreintes: string[] = []
    for (let i = 0; i < 3; i++) {
      const r = await migrerCle('editorial', etat, sonde, compresseur)
      etat = r.valeur
      empreintes.push(JSON.stringify(etat))
    }
    expect(empreintes[1]).toBe(empreintes[2])
  })

  it('⚠️ `--forcer` casse l’idempotence — c’est documenté, et c’est testé', async () => {
    // ⛔ **Ce cas ne prouvait RIEN avant le 2026-09-13**, et c'est instructif : il attendait
    //    `'recompressee' || 'sautee-dimensions'`, une disjonction que la passe SANS `forcer`
    //    satisfait déjà. Supprimer entièrement le paramètre `forcer` du planificateur
    //    laissait donc le test VERT — il ne distinguait pas les deux mondes qu'il prétend
    //    séparer. Relevé en revue adverse.
    //
    // ⇒ On compte les appels au compresseur : c'est la seule observation qui distingue
    //    « l'image a été re-traitée » de « l'image a été sautée ».
    let appels = 0
    const compteur: typeof compresseur = async (d, c) => {
      appels++
      return compresseur(d, c)
    }
    const p1 = await migrerCle('editorial', editorialFautif, sonde, compteur)

    appels = 0
    await migrerCle('editorial', p1.valeur, sonde, compteur)
    const sansForcer = appels

    appels = 0
    await migrerCle('editorial', p1.valeur, sonde, compteur, { forcer: true })
    const avecForcer = appels

    // Sans `forcer`, le critère DIMENSIONNEL saute l'image : zéro appel — c'est l'idempotence.
    expect(sansForcer).toBe(0)
    // Avec `forcer`, elle est re-traitée : c'est précisément la perte générationnelle que
    // l'option assume, et pourquoi elle reste un geste manuel d'exploitant.
    expect(avecForcer).toBeGreaterThan(0)
  })

  it('la valeur d’ENTRÉE n’est jamais mutée (l’avant reste montrable)', async () => {
    const avant = JSON.stringify(editorialFautif)
    await migrerCle('editorial', editorialFautif, sonde, compresseur)
    expect(JSON.stringify(editorialFautif)).toBe(avant)
  })
})

// ─── AC2 — non-régression legacy ─────────────────────────────────────────────

describe('AC2 — une instance LEGACY ne perd pas son image', () => {
  it('sans `popups`, `welcome_image` est COMPRESSÉE mais CONSERVÉE', async () => {
    const legacy = { footer: '', legal: '', welcome: 'x', welcome_image: fausseImage(1280, 705) }
    const { valeur, actions } = await migrerCle('editorial', legacy, sonde, compresseur)
    expect(actions.map((a) => a.genre)).toEqual(['recompressee'])
    const img = (valeur as { welcome_image: string }).welcome_image
    expect(img).toBeDefined()
    expect(dimensionsDe(img)).toEqual({ largeur: 960, hauteur: 529 })
  })
})

// ─── SVG ─────────────────────────────────────────────────────────────────────

describe('SVG — jamais rastérisé, mais signalé s’il est douteux', () => {
  it('un SVG propre est SAUTÉ, intact', async () => {
    const logo = { data: svgEnLigne('<svg xmlns="x"><rect/></svg>'), alt: '', href: '/' }
    const { valeur, actions } = await migrerCle('logo', logo, sonde, compresseur)
    expect(actions[0].genre).toBe('sautee-svg')
    expect((valeur as { data: string }).data).toBe(logo.data)
  })

  it('⛔ un SVG DANGEREUX hérité est SIGNALÉ (sinon personne ne le nommera jamais)', async () => {
    const logo = { data: svgEnLigne('<svg xmlns="x"><script/></svg>'), alt: '', href: '/' }
    const { actions } = await migrerCle('logo', logo, sonde, compresseur)
    expect(actions[0].genre).toBe('svg-dangereux')
    expect(actions[0].detail).toBe('<script>')
  })
})

// ─── Garde-fou contre l'alourdissement ───────────────────────────────────────

describe('une recompression qui ALOURDIT n’est pas écrite', () => {
  it('conserve la valeur d’origine si la sortie est plus longue', async () => {
    const compresseurQuiAlourdit = async (d: string) => d + 'PLUS_LOURD'
    const logo = { data: fausseImage(4000, 4000), alt: '', href: '/' }
    const { valeur, actions } = await migrerCle('logo', logo, sonde, compresseurQuiAlourdit)
    expect((valeur as { data: string }).data).toBe(logo.data)
    expect(actions[0].detail).toMatch(/plus lourde/)
  })
})
