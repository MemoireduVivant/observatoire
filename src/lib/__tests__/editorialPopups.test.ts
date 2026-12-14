// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — src/lib/editorialPopups.ts (story 12-5)
 *
 * Couvre le cadrage §4 (tests 12-5) côté modèle pur :
 * - résolution par surface (4 cas du cadrage, dont « 2 popups différentes »)
 * - migration douce du contenu legacy (sans réécriture)
 * - dérivation des 2 blocs admin + construction du payload (référence pas copie,
 *   séparation sans perte)
 */
import { describe, it, expect } from 'vitest'
import {
  resolveEditorialPopups,
  popupForSurface,
  deriveEditState,
  buildPopupsPayload,
  type EditorialPopup,
  type EditorialLike,
} from '../editorialPopups'

// ─── Migration douce (D-s2 / AC4) ────────────────────────────────────────────

describe('resolveEditorialPopups — migration douce legacy (D-s2/AC4)', () => {
  it('interprète une config legacy comme une entrée territoire (sans popups)', () => {
    const popups = resolveEditorialPopups({
      welcome: 'Bienvenue',
      welcome_title: 'Titre',
      welcome_image: 'data:image/png;base64,AAAA',
    })
    expect(popups).toEqual([
      {
        title: 'Titre',
        content: 'Bienvenue',
        image: 'data:image/png;base64,AAAA',
        surfaces: ['territoire'],
      },
    ])
  })

  it('renvoie popups[] tel quel quand présent (source de vérité)', () => {
    const popups: EditorialPopup[] = [
      { content: 'Esp', surfaces: ['espece'] },
    ]
    expect(resolveEditorialPopups({ welcome: 'legacy', popups })).toBe(popups)
  })

  it('renvoie une entrée territoire vide quand legacy sans welcome', () => {
    expect(resolveEditorialPopups({})).toEqual([
      { title: undefined, content: '', image: undefined, surfaces: ['territoire'] },
    ])
  })

  it('renvoie [] pour null/undefined', () => {
    expect(resolveEditorialPopups(null)).toEqual([])
    expect(resolveEditorialPopups(undefined)).toEqual([])
  })
})

// ─── Résolution par surface (4 cas du cadrage §2.5) ──────────────────────────

describe('popupForSurface — 4 cas du cadrage (AC1/AC5)', () => {
  it('cas 1 — 1 popup commune aux deux mondes (référence)', () => {
    const editorial: EditorialLike = {
      popups: [{ content: 'Commun', surfaces: ['territoire', 'espece'] }],
    }
    expect(popupForSurface(editorial, 'territoire')?.content).toBe('Commun')
    expect(popupForSurface(editorial, 'espece')?.content).toBe('Commun')
  })

  it('cas 2 — 1 popup ciblée sur un seul monde (espèce)', () => {
    const editorial: EditorialLike = {
      popups: [{ content: 'Esp seule', surfaces: ['espece'] }],
    }
    expect(popupForSurface(editorial, 'territoire')).toBeNull()
    expect(popupForSurface(editorial, 'espece')?.content).toBe('Esp seule')
  })

  it('cas 3 — 2 popups DIFFÉRENTES simultanées, une par monde (J-2)', () => {
    const editorial: EditorialLike = {
      popups: [
        { content: 'Terr', surfaces: ['territoire'] },
        { content: 'Esp', surfaces: ['espece'] },
      ],
    }
    expect(popupForSurface(editorial, 'territoire')?.content).toBe('Terr')
    expect(popupForSurface(editorial, 'espece')?.content).toBe('Esp')
  })

  it('cas 4 — aucune popup (entrées vides ⇒ null)', () => {
    const editorial: EditorialLike = {
      popups: [{ content: '', surfaces: ['territoire', 'espece'] }],
    }
    expect(popupForSurface(editorial, 'territoire')).toBeNull()
    expect(popupForSurface(editorial, 'espece')).toBeNull()
  })

  it('affiche une popup image-seule (texte vide mais image présente)', () => {
    const editorial: EditorialLike = {
      popups: [{ content: '', image: 'data:image/png;base64,AAAA', surfaces: ['territoire'] }],
    }
    expect(popupForSurface(editorial, 'territoire')?.image).toBe('data:image/png;base64,AAAA')
  })

  it('legacy → territoire rend la popup, espèce reste null (AC4)', () => {
    const editorial = { welcome: 'Coucou', welcome_title: 'T' }
    expect(popupForSurface(editorial, 'territoire')?.content).toBe('Coucou')
    expect(popupForSurface(editorial, 'espece')).toBeNull()
  })
})

// ─── Dérivation des 2 blocs admin (AC2) ──────────────────────────────────────

describe('deriveEditState — reverse mapping modèle → 2 blocs (AC2/AC4)', () => {
  it('legacy → bloc territoire pré-rempli (activé), bloc espèce vide/désactivé, sameContent=false', () => {
    const state = deriveEditState({ welcome: 'Salut', welcome_title: 'Hello' })
    expect(state.territoire).toEqual({ enabled: true, title: 'Hello', content: 'Salut', image: undefined })
    expect(state.espece).toEqual({ enabled: false, title: '', content: '', image: undefined })
    expect(state.sameContent).toBe(false)
  })

  it('entrée commune deux surfaces → sameContent=true, espèce reflète territoire', () => {
    const state = deriveEditState({
      popups: [{ title: 'X', content: 'Commun', surfaces: ['territoire', 'espece'] }],
    })
    expect(state.sameContent).toBe(true)
    expect(state.territoire.content).toBe('Commun')
    expect(state.espece.content).toBe('Commun')
  })

  it('deux entrées mono-surface → sameContent=false, chaque bloc lit la sienne', () => {
    const state = deriveEditState({
      popups: [
        { content: 'Terr', surfaces: ['territoire'] },
        { content: 'Esp', surfaces: ['espece'] },
      ],
    })
    expect(state.sameContent).toBe(false)
    expect(state.territoire.content).toBe('Terr')
    expect(state.espece.content).toBe('Esp')
  })
})

// ─── Construction du payload (AC1/AC3 — référence pas copie) ──────────────────

describe('buildPopupsPayload — forward mapping 2 blocs → modèle (AC1/AC3)', () => {
  it('sameContent=true → UNE entrée à deux surfaces (référence, pas copie)', () => {
    const payload = buildPopupsPayload({
      territoire: { enabled: true, title: 'T', content: 'Commun', image: undefined },
      espece: { enabled: true, title: 'T', content: 'Commun', image: undefined },
      sameContent: true,
    })
    expect(payload).toHaveLength(1)
    expect(payload[0].surfaces).toEqual(['territoire', 'espece'])
    expect(payload[0].content).toBe('Commun')
  })

  it('sameContent=false → deux entrées mono-surface indépendantes', () => {
    const payload = buildPopupsPayload({
      territoire: { enabled: true, content: 'Terr', image: undefined },
      espece: { enabled: true, content: 'Esp', image: undefined },
      sameContent: false,
    })
    expect(payload).toHaveLength(2)
    expect(payload[0].surfaces).toEqual(['territoire'])
    expect(payload[1].surfaces).toEqual(['espece'])
    expect(payload[1].content).toBe('Esp')
  })

  it('on/off — un bloc désactivé garde son contenu mais ne s’affiche pas (AC2/INV-A)', () => {
    const payload = buildPopupsPayload({
      territoire: { enabled: false, content: 'Texte conservé', image: undefined },
      espece: { enabled: true, content: 'Esp', image: undefined },
      sameContent: false,
    })
    const editorial = { popups: payload }
    // Le contenu territoire est bien stocké…
    expect(payload[0].content).toBe('Texte conservé')
    expect(payload[0].enabled).toBe(false)
    // … mais ne s'affiche pas (désactivé)
    expect(popupForSurface(editorial, 'territoire')).toBeNull()
    expect(popupForSurface(editorial, 'espece')?.content).toBe('Esp')
  })

  it('round-trip référence : éditer la source commune se reflète sur les 2 surfaces', () => {
    // 1 entrée 2 surfaces → édition → toujours 1 entrée → les 2 surfaces voient la modif
    const payload = buildPopupsPayload({
      territoire: { enabled: true, content: 'Modifié', image: undefined },
      espece: { enabled: true, content: 'Modifié', image: undefined },
      sameContent: true,
    })
    const editorial = { popups: payload }
    expect(popupForSurface(editorial, 'territoire')?.content).toBe('Modifié')
    expect(popupForSurface(editorial, 'espece')?.content).toBe('Modifié')
  })

  it('round-trip séparation sans perte : décochage → 2 entrées, espèce garde la copie', () => {
    // Simule le décochage : le caller a recopié territoire → espece avant build
    const payload = buildPopupsPayload({
      territoire: { enabled: true, content: 'Source', image: undefined },
      espece: { enabled: true, content: 'Source', image: undefined }, // copie au décochage (D-s3)
      sameContent: false,
    })
    const editorial = { popups: payload }
    expect(popupForSurface(editorial, 'espece')?.content).toBe('Source')
    // puis édition indépendante de la source territoire ne touche plus l'espèce
    const state = deriveEditState(editorial)
    const reEdited = buildPopupsPayload({
      ...state,
      territoire: { ...state.territoire, content: 'Source modifiée' },
    })
    expect(popupForSurface({ popups: reEdited }, 'espece')?.content).toBe('Source')
    expect(popupForSurface({ popups: reEdited }, 'territoire')?.content).toBe('Source modifiée')
  })
})

// ─── backlog-images-admin-config / AC11 — l'image est la MÊME aux deux surfaces ───

/**
 * AC11 — « aux deux surfaces ». Sur la configuration mesurée, UNE seule entrée porte
 * `surfaces: ['territoire','espece']` : l'image servie aux deux surfaces est donc la même
 * chaîne, au caractère près. C'est ce qui rend la vérification visuelle d'UNE surface
 * suffisante pour les deux — et ce qui la rendrait insuffisante si deux entrées divergeaient.
 */
describe('popupForSurface — image identique aux deux surfaces (AC11)', () => {
  const IMAGE = 'data:image/jpeg;base64,RECOMPRESSEE'
  it('une entrée à deux surfaces sert la MÊME image des deux côtés', () => {
    const editorial = {
      welcome: '',
      popups: [
        { title: 'Bienvenue', content: 'Texte', image: IMAGE, enabled: true, surfaces: ['territoire', 'espece'] as ('territoire' | 'espece')[] },
      ],
    }
    const terr = popupForSurface(editorial, 'territoire')
    const esp = popupForSurface(editorial, 'espece')
    expect(terr?.image).toBe(IMAGE)
    expect(esp?.image).toBe(IMAGE)
    expect(terr).toEqual(esp)
  })

  it('⚠️ deux entrées mono-surface peuvent porter des images DIFFÉRENTES', () => {
    // Le corollaire, écrit pour qu'on ne généralise pas le cas ci-dessus : sur une instance
    // scindée, vérifier une seule surface ne prouve rien de l'autre.
    const editorial = {
      welcome: '',
      popups: [
        { content: 'T', image: 'data:image/jpeg;base64,AAA', surfaces: ['territoire'] as ('territoire' | 'espece')[] },
        { content: 'E', image: 'data:image/jpeg;base64,BBB', surfaces: ['espece'] as ('territoire' | 'espece')[] },
      ],
    }
    expect(popupForSurface(editorial, 'territoire')?.image).not.toBe(
      popupForSurface(editorial, 'espece')?.image,
    )
  })
})
