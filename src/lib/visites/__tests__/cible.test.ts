// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-5-v1-pnr` (répétition AC5, AC6) : la cible d'une étape est choisie en
 * direct, selon ce que le visiteur peut atteindre.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { ATTR_FERMER, attendreCible, choisirCible } from '../cible'
import { CLASSE_RACINE_BULLE } from '../constantes'
import type { EtapeBulle } from '../types'

/** Rend un élément « visible » pour jsdom, qui n'a pas de mise en page. */
function rendreVisible(el: Element | null) {
  if (el) el.getClientRects = () => [{ x: 0, y: 0, width: 10, height: 10 }] as unknown as DOMRectList
}
const tous = () => document.querySelectorAll('*').forEach(rendreVisible)
const $ = (sel: string) => document.querySelector(sel)!

const ETAPE: EtapeBulle = {
  id: '1.5',
  forme: 'bulle',
  ancre: 'visite-test-1',
  action: 'Ouvrez la fiche.',
  attente: { type: 'jaiVu' },
  ancrePetit: { ancre: 'visite-test-2', action: 'Ouvrez les filtres.' },
}

beforeEach(() => {
  document.body.innerHTML = ''
})

describe('visites · choisirCible', () => {
  it('la cible visible, sans modale : la cible', () => {
    document.body.innerHTML = '<button data-tour="visite-test-1">fiche</button>'
    tous()
    expect(choisirCible(document, ETAPE, false)).toEqual({ raison: 'cible', el: $('[data-tour="visite-test-1"]') })
  })

  it('la cible derrière une modale ouverte : le contrôle qui la ferme', () => {
    document.body.innerHTML = `
      <button data-tour="visite-test-1">fiche</button>
      <div role="dialog" aria-modal="true"><button ${ATTR_FERMER} id="x">Fermer</button><p>filtres</p></div>`
    tous()
    expect(choisirCible(document, ETAPE, true)).toEqual({ raison: 'fermer', el: $('#x') })
  })

  it('une modale sans contrôle marqué : « fermer » sans élément (bulle centrée)', () => {
    document.body.innerHTML = `
      <button data-tour="visite-test-1">fiche</button>
      <div role="dialog" aria-modal="true"><p>bienvenue</p></div>`
    tous()
    expect(choisirCible(document, ETAPE, false)).toEqual({ raison: 'fermer', el: null })
  })

  it('le premier contrôle atteignable : « Retour » quand l’écran de choix couvre le X', () => {
    document.body.innerHTML = `
      <button data-tour="visite-test-1">fiche</button>
      <div role="dialog" aria-modal="true">
        <button ${ATTR_FERMER} id="x">Fermer les filtres</button>
        <div><button ${ATTR_FERMER} id="retour">Retour</button></div>
      </div>`
    tous()
    const atteignable = (el: Element) => el.id === 'retour'
    expect(choisirCible(document, ETAPE, true, atteignable)).toEqual({ raison: 'fermer', el: $('#retour') })
  })

  it('aucun contrôle atteignable : le dernier dans l’ordre du document', () => {
    document.body.innerHTML = `
      <button data-tour="visite-test-1">fiche</button>
      <div role="dialog" aria-modal="true"><button ${ATTR_FERMER} id="a">X</button><button ${ATTR_FERMER} id="b">Retour</button></div>`
    tous()
    expect(choisirCible(document, ETAPE, true, () => false)).toEqual({ raison: 'fermer', el: $('#b') })
  })

  it('la cible DANS la modale : la cible (la feuille ouverte la contient)', () => {
    document.body.innerHTML = `<div role="dialog" aria-modal="true"><button data-tour="visite-test-1">groupes</button></div>`
    tous()
    expect(choisirCible(document, ETAPE, true)).toEqual({ raison: 'cible', el: $('[data-tour="visite-test-1"]') })
  })

  it('une modale cachée ne couvre rien', () => {
    document.body.innerHTML = `
      <button data-tour="visite-test-1">fiche</button>
      <div role="dialog" aria-modal="true" id="m"><button ${ATTR_FERMER}>X</button></div>`
    rendreVisible($('[data-tour="visite-test-1"]'))
    expect(choisirCible(document, ETAPE, false)).toEqual({ raison: 'cible', el: $('[data-tour="visite-test-1"]') })
  })

  it('la bulle et la carte de la visite ne comptent jamais comme une modale de la page', () => {
    document.body.innerHTML = `
      <button data-tour="visite-test-1">fiche</button>
      <div role="dialog" aria-modal="true" class="${CLASSE_RACINE_BULLE}"><button>Passer</button></div>
      <div role="dialog" aria-modal="true" data-visite-carte><button>Commencer</button></div>`
    tous()
    expect(choisirCible(document, ETAPE, false)?.raison).toBe('cible')
  })

  it('étroit, cible absente : l’ouvreur (`ancrePetit`)', () => {
    document.body.innerHTML = '<button data-tour="visite-test-2">Filtres</button>'
    tous()
    expect(choisirCible(document, ETAPE, true)).toEqual({ raison: 'ouvreur', el: $('[data-tour="visite-test-2"]') })
  })

  it('étroit, l’étape attend un clic sur sa propre ancre : l’ouvreur, même si l’ancre du bureau est visible', () => {
    const etape: EtapeBulle = { ...ETAPE, attente: { type: 'clic', ancre: 'visite-test-1' } }
    document.body.innerHTML = '<button data-tour="visite-test-1">Filtres</button><button data-tour="visite-test-2">Espèces</button>'
    tous()
    expect(choisirCible(document, etape, true)).toEqual({ raison: 'ouvreur', el: $('[data-tour="visite-test-2"]') })
    // Au large, le bureau.
    expect(choisirCible(document, etape, false)).toEqual({ raison: 'cible', el: $('[data-tour="visite-test-1"]') })
  })

  it('au large, cible absente : rien (l’ouvreur est propre au gabarit étroit)', () => {
    document.body.innerHTML = '<button data-tour="visite-test-2">Filtres</button>'
    tous()
    expect(choisirCible(document, ETAPE, false)).toBeNull()
  })

  it('étroit, cible absente et ouvreur derrière une modale : rien (le visiteur est en chemin)', () => {
    document.body.innerHTML = `
      <button data-tour="visite-test-2">Filtres</button>
      <div role="dialog" aria-modal="true"><button ${ATTR_FERMER}>Retour</button><p>écran de choix</p></div>`
    tous()
    expect(choisirCible(document, ETAPE, true)).toBeNull()
  })

  // Story `backlog-visites-6-v2-herpeto` (répétition AC6 sur téléphone) : l'étape 2.2 laisse le
  // visiteur dans l'écran de choix des catégories ; à l'entrée de 2.3, il n'est pas « en chemin ».
  it('étroit, À L’ENTRÉE de l’étape, ouvreur derrière une modale : le contrôle qui la ferme', () => {
    document.body.innerHTML = `
      <button data-tour="visite-test-2">Espèces</button>
      <div role="dialog" aria-modal="true"><button ${ATTR_FERMER} id="retour">Retour</button><p>écran de choix</p></div>`
    tous()
    expect(choisirCible(document, ETAPE, true, undefined, { fermerDevantOuvreur: true })).toEqual({ raison: 'fermer', el: $('#retour') })
    // Au large, l'ouvreur n'existe pas : rien ne change.
    expect(choisirCible(document, ETAPE, false, undefined, { fermerDevantOuvreur: true })).toBeNull()
  })
})

describe('visites · attendreCible', () => {
  it('rend le choix dès qu’il existe, après coup', async () => {
    const { promesse } = attendreCible(() => choisirCible(document, ETAPE, false), { delaiMs: 2000, document })
    const b = document.createElement('button')
    b.setAttribute('data-tour', 'visite-test-1')
    rendreVisible(b)
    document.body.appendChild(b)
    expect(await promesse).toEqual({ raison: 'cible', el: b })
  })

  it('rend `null` à l’échéance', async () => {
    const { promesse } = attendreCible(() => null, { delaiMs: 20, document })
    expect(await promesse).toBeNull()
  })
})
