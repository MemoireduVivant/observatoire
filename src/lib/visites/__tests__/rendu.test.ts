// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-5-v1-pnr` (répétition AC5) : le côté de la bulle suit l'étape.
 */
import { describe, it, expect } from 'vitest'
import { bulleDepuisEtape } from '../rendu'
import type { EtapeBulle } from '../types'
import { MESSAGE_CALQUE_A_FERMER } from '../constantes'

const ETAPE: EtapeBulle = {
  id: '1.1',
  forme: 'bulle',
  ancre: 'accueil.type-territoire',
  action: 'Choisissez.',
  attente: { type: 'clic', ancre: 'accueil.type-option', cle: 'pnr' },
  cote: 'left',
}
const ARGS = { introuvable: false, relance: false, numero: 2, total: 11 }

describe('visites · bulleDepuisEtape, côté de la bulle', () => {
  it('l’étape qui déclare un côté le passe à la bulle', () => {
    expect(bulleDepuisEtape(ETAPE, ARGS).cote).toBe('left')
  })

  it('sans côté déclaré : aucun', () => {
    const { cote: _c, ...sans } = ETAPE
    void _c
    expect(bulleDepuisEtape(sans, ARGS)).not.toHaveProperty('cote')
  })

  it('cible introuvable : bulle centrée, sans côté', () => {
    expect(bulleDepuisEtape(ETAPE, { ...ARGS, introuvable: true })).not.toHaveProperty('cote')
  })
})

describe('visites · bulleDepuisEtape, selon la cible choisie (backlog-visites-5-v1-pnr)', () => {
  const AVEC_OUVREUR: EtapeBulle = {
    ...ETAPE,
    question: 'Par où entrer ?',
    attente: { type: 'jaiVu' },
    ancrePetit: { ancre: 'accueil.tiroir', action: 'Ouvrez le menu.' },
  }

  it('ouvreur : la consigne de `ancrePetit`, la question gardée, aucun côté', () => {
    const b = bulleDepuisEtape(AVEC_OUVREUR, { ...ARGS, raison: 'ouvreur' })
    expect(b).toMatchObject({ titre: 'Ouvrez le menu.', question: 'Par où entrer ?', introuvable: false })
    expect(b).not.toHaveProperty('cote')
  })

  it('cible : la consigne de l’étape', () => {
    expect(bulleDepuisEtape(AVEC_OUVREUR, { ...ARGS, raison: 'cible' }).titre).toBe('Choisissez.')
    // L'élément du bureau atteint en étroit (tiroir ouvert) : sa consigne, pas celle de l'ouvreur.
    expect(bulleDepuisEtape(AVEC_OUVREUR, { ...ARGS, raison: 'cible', etroit: true }).titre).toBe('Choisissez.')
  })

  // Story `backlog-visites-11-telephone-bandeau` (D11-3) : au doigt, le même graphique se filtre en
  // deux gestes (toucher, puis le bouton du bandeau). `ancrePetit` désigne alors le même élément,
  // et ne change que la consigne.
  it('même élément en étroit : la consigne téléphone ; au large, celle de l’étape', () => {
    const MEME: EtapeBulle = {
      ...ETAPE,
      ancre: 'territoire.pheno',
      action: 'Cliquez sur mai.',
      attente: { type: 'store', id: 'mois-mai-pose' },
      ancrePetit: { ancre: 'territoire.pheno', action: 'Touchez mai, puis « Filtrer sur Mai ».' },
    }
    expect(bulleDepuisEtape(MEME, { ...ARGS, raison: 'cible', etroit: true }).titre).toBe('Touchez mai, puis « Filtrer sur Mai ».')
    expect(bulleDepuisEtape(MEME, { ...ARGS, raison: 'cible', etroit: false }).titre).toBe('Cliquez sur mai.')
    expect(bulleDepuisEtape(MEME, { ...ARGS, raison: 'cible' }).titre).toBe('Cliquez sur mai.')
    // Introuvable : l'aveu rappelle la consigne que le visiteur a sous les yeux.
    expect(bulleDepuisEtape(MEME, { ...ARGS, introuvable: true, etroit: true }).rappel).toBe('Touchez mai, puis « Filtrer sur Mai ».')
  })

  it('fermer : le message du moteur, l’action rappelée, ni question ni « J’ai vu »', () => {
    const b = bulleDepuisEtape(AVEC_OUVREUR, { ...ARGS, raison: 'fermer' })
    expect(b).toMatchObject({ titre: MESSAGE_CALQUE_A_FERMER, rappel: 'Choisissez.', boutonJaiVu: null, introuvable: false })
    expect(b.question).toBeUndefined()
    expect(b).not.toHaveProperty('cote')
  })
})

// Story `backlog-visites-8-habillage` (D8-3, D8-6).
describe('visites · bulleDepuisEtape, étiquette tactile et fil d’Ariane (backlog-visites-8-habillage)', () => {
  const avecAttente = (attente: EtapeBulle['attente']): EtapeBulle => ({ ...ETAPE, attente })

  // Story `backlog-visites-11-telephone-bandeau` (D11-3) : un état du store se pose aussi par le
  // bouton du bandeau de l'étiquette tactile ; un clic ou un attribut visent un élément de la page.
  it('le bouton de l’étiquette tactile ne reçoit le contour que pour une attente `store`', () => {
    const parEtiquette = (a: EtapeBulle['attente']) => bulleDepuisEtape(avecAttente(a), ARGS).gesteParEtiquette
    expect(parEtiquette({ type: 'store', id: 'mois-mai-pose' })).toBe(true)
    expect(parEtiquette({ type: 'clic', ancre: 'fiche.lien' })).toBe(false)
    expect(parEtiquette({ type: 'attribut', ancre: 'especes.arbre-noeud', attribut: 'aria-expanded', valeur: 'true' })).toBe(false)
    expect(parEtiquette({ type: 'route', chemin: '/especes/' })).toBe(false)
    expect(parEtiquette({ type: 'jaiVu' })).toBe(false)
    expect(parEtiquette({ type: 'visible', ancre: 'fiche.kpi' })).toBe(false)
  })

  it('derrière un aveu (cible introuvable, calque à fermer) : aucun contour sur le bouton de l’étiquette', () => {
    const etape = avecAttente({ type: 'store', id: 'mois-mai-pose' })
    expect(bulleDepuisEtape(etape, { ...ARGS, introuvable: true }).gesteParEtiquette).toBe(false)
    expect(bulleDepuisEtape(etape, { ...ARGS, raison: 'fermer' }).gesteParEtiquette).toBe(false)
  })

  it('les lieux du parcours et l’indice du lieu de l’étape ; sans lieux, pas de fil', () => {
    const lieux = ['Accueil', 'Le parc']
    expect(bulleDepuisEtape({ ...ETAPE, lieu: 'Le parc' }, { ...ARGS, lieux }).ariane).toEqual({ lieux, courant: 1 })
    expect(bulleDepuisEtape({ ...ETAPE, lieu: 'Ailleurs' }, { ...ARGS, lieux }).ariane).toEqual({ lieux, courant: -1 })
    expect(bulleDepuisEtape(ETAPE, ARGS)).not.toHaveProperty('ariane')
    expect(bulleDepuisEtape(ETAPE, { ...ARGS, lieux: [] })).not.toHaveProperty('ariane')
  })
})

describe('visites · bulleDepuisEtape, cadrage de plusieurs ancres (backlog-visites-13, D13-4)', () => {
  const CADREE: EtapeBulle = { ...ETAPE, ancre: 'territoire.pheno', cadrer: ['territoire.groupes', 'territoire.listes-rouges'] }

  it('l’étape qui cadre passe les sélecteurs de ses ancres à la bulle', () => {
    expect(bulleDepuisEtape(CADREE, ARGS).cadre).toEqual([
      '[data-tour="territoire.groupes"]',
      '[data-tour="territoire.listes-rouges"]',
    ])
  })

  it('le cadre vaut pour la cible seulement : ni pour l’ouvreur, ni derrière un aveu', () => {
    expect(bulleDepuisEtape(CADREE, { ...ARGS, raison: 'ouvreur' })).not.toHaveProperty('cadre')
    expect(bulleDepuisEtape(CADREE, { ...ARGS, introuvable: true })).not.toHaveProperty('cadre')
    expect(bulleDepuisEtape(ETAPE, ARGS)).not.toHaveProperty('cadre')
  })
})
