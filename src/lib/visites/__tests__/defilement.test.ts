// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-6-v2-herpeto` (D6-5, AC4) : le défilement guidé dans une liste
 * virtualisée. La carte visée n'est pas montée tant que la liste n'a pas défilé jusqu'à elle.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { defilerJusquA } from '../defilement'
import type { Horloge } from '../defilementDoux'

const HAUTEUR_CARTE = 68
const HAUTEUR_FENETRE = 200

/**
 * Une liste virtualisée minimale : seules les cartes dans la fenêtre (plus une de marge) sont
 * montées, et le contenu suit `scrollTop`, comme `@tanstack/react-virtual` au défilement.
 */
function listeVirtualisee(cles: string[]) {
  const region = document.createElement('div')
  const liste = document.createElement('div')
  liste.setAttribute('data-tour', 'especes.liste')
  liste.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList
  region.appendChild(liste)
  document.body.appendChild(region)

  let haut = 0
  const monter = () => {
    liste.replaceChildren()
    const premier = Math.max(0, Math.floor(haut / HAUTEUR_CARTE) - 1)
    const dernier = Math.min(cles.length - 1, Math.ceil((haut + HAUTEUR_FENETRE) / HAUTEUR_CARTE))
    for (let i = premier; i <= dernier; i++) {
      const carte = document.createElement('a')
      carte.setAttribute('data-tour', 'especes.carte-fiche')
      carte.setAttribute('data-tour-cle', cles[i])
      carte.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList
      liste.appendChild(carte)
    }
  }
  const total = cles.length * HAUTEUR_CARTE
  Object.defineProperty(liste, 'scrollHeight', { value: total })
  Object.defineProperty(liste, 'clientHeight', { value: total })
  Object.defineProperty(region, 'scrollHeight', { value: total })
  Object.defineProperty(region, 'clientHeight', { value: HAUTEUR_FENETRE })
  const positions: number[] = []
  Object.defineProperty(region, 'scrollTop', {
    get: () => haut,
    set: (v: number) => {
      haut = Math.max(0, Math.min(v, total - HAUTEUR_FENETRE))
      positions.push(haut)
      monter()
    },
  })
  monter()
  return { region, positions }
}

const CLES = Array.from({ length: 40 }, (_, i) => String(1000 + i))
const image = (rappel: () => void) => {
  queueMicrotask(rappel)
}
/**
 * Story `backlog-visites-9-trajet` (D9-7) : chaque pas est un trajet animé. Ici, le temps avance de
 * `pasMs` à chaque lecture : `Infinity`, chaque trajet tient en une image.
 */
const horlogeQuiAvance = (pasMs = 1e9): Horloge => {
  let t = 0
  return {
    maintenant: () => (t += pasMs),
    image: (rappel) => {
      queueMicrotask(rappel)
      return 1
    },
    annulerImage: () => {},
  }
}

beforeEach(() => {
  document.body.innerHTML = ''
})

describe('visites · défilement guidé (backlog-visites-6-v2-herpeto, D6-5, AC4)', () => {
  it('trouve la carte d’une espèce hors de la fenêtre après le défilement du conteneur', async () => {
    const { positions } = listeVirtualisee(CLES)
    const cible = CLES[20]
    expect(document.querySelector(`[data-tour-cle="${cible}"]`)).toBeNull()
    const { promesse } = defilerJusquA(
      { liste: 'especes.liste', ancre: 'especes.carte-fiche', cle: cible },
      { delaiMs: 1000, image, horloge: horlogeQuiAvance() },
    )
    const el = await promesse
    expect(el?.getAttribute('data-tour-cle')).toBe(cible)
    expect(positions.length).toBeGreaterThan(0)
  })

  it('la 4ᵉ carte déjà montée : trouvée sans défiler', async () => {
    const { positions } = listeVirtualisee(CLES)
    const el = await defilerJusquA({ liste: 'especes.liste', ancre: 'especes.carte-fiche', cle: CLES[3] }, { delaiMs: 1000, image, horloge: horlogeQuiAvance() }).promesse
    expect(el?.getAttribute('data-tour-cle')).toBe(CLES[3])
    expect(positions).toEqual([])
  })

  it('une carte plus haut que la fenêtre : la liste repart du haut', async () => {
    const { region } = listeVirtualisee(CLES)
    region.scrollTop = 30 * HAUTEUR_CARTE
    const el = await defilerJusquA({ liste: 'especes.liste', ancre: 'especes.carte-fiche', cle: CLES[2] }, { delaiMs: 1000, image, horloge: horlogeQuiAvance() }).promesse
    expect(el?.getAttribute('data-tour-cle')).toBe(CLES[2])
  })

  it('une espèce absente de la liste : `null` au bas de la liste, jamais une boucle sans fin', async () => {
    listeVirtualisee(CLES)
    const el = await defilerJusquA({ liste: 'especes.liste', ancre: 'especes.carte-fiche', cle: 'absente' }, { delaiMs: 1000, image, horloge: horlogeQuiAvance() }).promesse
    expect(el).toBeNull()
  })

  it('la liste n’est pas encore là : elle est attendue, puis parcourue', async () => {
    const r = defilerJusquA({ liste: 'especes.liste', ancre: 'especes.carte-fiche', cle: CLES[25] }, { delaiMs: 1000, image, horloge: horlogeQuiAvance() })
    listeVirtualisee(CLES)
    expect((await r.promesse)?.getAttribute('data-tour-cle')).toBe(CLES[25])
  })

  it('annuler arrête la recherche et rend `null`', async () => {
    const r = defilerJusquA({ liste: 'especes.liste', ancre: 'especes.carte-fiche', cle: CLES[25] }, { delaiMs: 1000, image, horloge: horlogeQuiAvance() })
    r.annuler()
    expect(await r.promesse).toBeNull()
  })

  it('chaque pas est un trajet animé, à la vitesse de la visite (backlog-visites-9-trajet, D9-7)', async () => {
    const { positions } = listeVirtualisee(CLES)
    const el = await defilerJusquA(
      { liste: 'especes.liste', ancre: 'especes.carte-fiche', cle: CLES[20] },
      { delaiMs: 1000, image, horloge: horlogeQuiAvance(16) },
    ).promesse
    expect(el?.getAttribute('data-tour-cle')).toBe(CLES[20])
    // Des positions intermédiaires : jamais un saut d'une fenêtre à la suivante.
    expect(positions.some((p) => p % 160 !== 0)).toBe(true)
  })

  it('le visiteur reprend la main (molette) : la recherche s’arrête, `null`', async () => {
    const { positions } = listeVirtualisee(CLES)
    const r = defilerJusquA(
      { liste: 'especes.liste', ancre: 'especes.carte-fiche', cle: CLES[30] },
      { delaiMs: 1000, image, horloge: horlogeQuiAvance(16) },
    )
    while (positions.length === 0) await Promise.resolve()
    window.dispatchEvent(new Event('wheel'))
    expect(await r.promesse).toBeNull()
    expect(positions.at(-1)!).toBeLessThan(160)
  })

  it('mouvement réduit : un saut par pas, comme avant', async () => {
    const { positions } = listeVirtualisee(CLES)
    await defilerJusquA({ liste: 'especes.liste', ancre: 'especes.carte-fiche', cle: CLES[20] }, { delaiMs: 1000, image, mouvementReduit: true }).promesse
    expect(positions.every((p) => p % 160 === 0)).toBe(true)
  })
})
