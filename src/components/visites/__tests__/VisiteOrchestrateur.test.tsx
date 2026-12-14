// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-1-moteur` (D1-11 à D1-13, AC3, AC4, AC9) : l'orchestrateur, de bout en bout
 * sur le parcours de test, avec un rendu factice (l'adaptateur driver.js a ses propres tests).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, waitFor } from '@testing-library/react'
import { useAppStore } from '@/store/useAppStore'
import { CLE_FAITES, CLE_PROGRESSION, DELAI_ANCRE_MS, MESSAGE_CALQUE_A_FERMER } from '@/lib/visites/constantes'
import type { BulleVisite, RappelsRendu, RenduEtiquette } from '@/lib/visites/rendu'

const nav = vi.hoisted(() => ({ push: vi.fn(), pathname: '/territoires/' }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('../renduDriver', () => ({ creerRenduDriver: () => { throw new Error('rendu réel interdit ici') } }))

import VisiteOrchestrateur from '../VisiteOrchestrateur'

const ETAT_STORE_INITIAL = useAppStore.getState()

function renduFactice() {
  const affichages: { bulle: BulleVisite; cible: Element | null; rappels: RappelsRendu }[] = []
  const rendu: RenduEtiquette = {
    afficher: vi.fn((bulle, cible, rappels) => {
      affichages.push({ bulle, cible, rappels })
    }),
    masquer: vi.fn(),
    detruire: vi.fn(),
  }
  return { rendu, affichages, dernier: () => affichages[affichages.length - 1] }
}

function poserAncre(ancre: string, tag = 'button') {
  const el = document.createElement(tag)
  el.setAttribute('data-tour', ancre)
  el.textContent = ancre
  el.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList
  document.body.appendChild(el)
  return el
}

function lancer(etape = 0, parcours = 'moteur', retour?: string) {
  const f = renduFactice()
  const onFin = vi.fn()
  const naviguer = vi.fn<(href: string) => void>()
  const element = (
    <VisiteOrchestrateur
      instance="__test__"
      progression={{ parcours, etape, demarreeLe: '2026-11-04T09:00:00.000Z', ...(retour ? { retour } : {}) }}
      onFin={onFin}
      fabriqueRendu={() => f.rendu}
      naviguerPleinePage={naviguer}
    />
  )
  const vue = render(element)
  /** Un nouveau rendu, mêmes props : ce que fait un changement de route (`usePathname`). */
  const rerendre = () => vue.rerender(element)
  return { ...f, onFin, naviguer, vue, rerendre }
}

const progression = () => JSON.parse(window.sessionStorage.getItem(CLE_PROGRESSION) ?? 'null')

beforeEach(() => {
  document.body.innerHTML = ''
  window.sessionStorage.clear()
  window.localStorage.clear()
  useAppStore.setState(ETAT_STORE_INITIAL, true)
  nav.push.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('visites · orchestrateur', () => {
  it('affiche la première bulle sur son ancre, et annonce l’étape poliment', async () => {
    const bouton = poserAncre('visite-test-1')
    const { dernier, vue } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
    expect(dernier().cible).toBe(bouton)
    expect(dernier().bulle).toMatchObject({ numero: 1, total: 3, question: 'Par où commencer ?' })
    expect(progression()).toEqual({ parcours: 'moteur', etape: 0, demarreeLe: '2026-11-04T09:00:00.000Z' })
    const statut = vue.container.querySelector('[role="status"][aria-live="polite"]')
    expect(statut?.textContent).toContain('étape 1 sur 3')
  })

  it('story 13 (retours du 2026-10-30) : la bulle attend que sa cible ait fini de charger', async () => {
    const zone = poserAncre('visite-test-1', 'div')
    const chargement = document.createElement('div')
    chargement.setAttribute('aria-busy', 'true')
    zone.appendChild(chargement)
    const { affichages, dernier } = lancer()
    // Ancre présente, graphique en chargement : aucune bulle.
    await new Promise((r) => setTimeout(r, 600))
    expect(affichages).toHaveLength(0)
    // Le graphique est dessiné : la bulle arrive, sur la zone.
    chargement.remove()
    zone.appendChild(document.createElement('svg'))
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
    expect(dernier().cible).toBe(zone)
  })

  it('avance au geste attendu, et libère l’attente de l’étape quittée', async () => {
    const bouton1 = poserAncre('visite-test-1')
    poserAncre('visite-test-2')
    const { dernier, rendu } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))

    act(() => bouton1.click())
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('deux'))
    expect(dernier().bulle.boutonJaiVu).toBe('jaiVu')
    expect(rendu.masquer).toHaveBeenCalled()
    expect(progression().etape).toBe(1)

    // ⛔ Le clic de l'étape 1, rejoué, ne doit RIEN faire : son attente est libérée.
    act(() => bouton1.click())
    await new Promise((r) => setTimeout(r, 0))
    expect(dernier().bulle.etapeId).toBe('deux')

    // « J'ai vu » remplit l'attente de l'étape 2.
    poserAncre('visite-test-3')
    act(() => dernier().rappels.jaiVu())
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('trois'))
  })

  it('« Passer » avance sans le geste', async () => {
    poserAncre('visite-test-1')
    poserAncre('visite-test-2')
    const { dernier } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
    act(() => dernier().rappels.passer())
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('deux'))
  })

  it('Échap quitte : progression effacée, rendu détruit, fin signalée', async () => {
    poserAncre('visite-test-1')
    const { dernier, rendu, onFin } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    await waitFor(() => expect(onFin).toHaveBeenCalledTimes(1))
    expect(progression()).toBeNull()
    expect(rendu.detruire).toHaveBeenCalled()
    expect(window.localStorage.getItem(CLE_FAITES)).toBeNull()
  })

  it('Échap reçu quand le focus est dans la page (une liste ouverte) : la visite continue', async () => {
    poserAncre('visite-test-1')
    const liste = document.createElement('button')
    document.body.appendChild(liste)
    const { dernier, onFin } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
    liste.focus()
    act(() => {
      liste.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    })
    await new Promise((r) => setTimeout(r, 20))
    expect(onFin).not.toHaveBeenCalled()
    expect(progression()).not.toBeNull()
  })

  it('« Quitter » de la bulle quitte aussi', async () => {
    poserAncre('visite-test-1')
    const { dernier, onFin } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
    act(() => dernier().rappels.quitter())
    await waitFor(() => expect(onFin).toHaveBeenCalledTimes(1))
  })

  it('la dernière attente remplie termine la visite et la note faite sur ce navigateur', async () => {
    poserAncre('visite-test-3')
    const { dernier, onFin } = lancer(2)
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('trois'))
    act(() => useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 5, source: 'test' }))
    await waitFor(() => expect(onFin).toHaveBeenCalledTimes(1))
    expect(JSON.parse(window.localStorage.getItem(CLE_FAITES) ?? '[]')).toEqual(['moteur'])
    expect(progression()).toBeNull()
  })

  it('ancre introuvable après 8 s : bulle centrée « Cet élément n’est pas affiché. », Passer en avant', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { dernier } = lancer()
    // La recherche commence quand le contenu est chargé, ce que dit l'écriture de la progression.
    await waitFor(() => expect(progression()?.etape).toBe(0))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000)
    })
    await waitFor(() => expect(dernier()?.bulle.introuvable).toBe(true))
    expect(dernier().cible).toBeNull()
    expect(dernier().bulle.titre).toBe('Cet élément n’est pas affiché.')
    expect(dernier().bulle.relance).toBe(true)
  })

  it('après 20 s sans action, « Passer » est mis en avant', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    poserAncre('visite-test-1')
    const { dernier } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
    expect(dernier().bulle.relance).toBe(false)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000)
    })
    await waitFor(() => expect(dernier().bulle.relance).toBe(true))
  })

  it('parcours inconnu de l’instance : rien ne s’affiche, la progression est effacée', async () => {
    window.sessionStorage.setItem(CLE_PROGRESSION, JSON.stringify({ parcours: 'fantome', etape: 0, demarreeLe: '' }))
    const { onFin, rendu } = lancer(0, 'fantome')
    await waitFor(() => expect(onFin).toHaveBeenCalledTimes(1))
    expect(rendu.afficher).not.toHaveBeenCalled()
    expect(progression()).toBeNull()
  })

  describe('cartes (story backlog-visites-2-cartes, AC4)', () => {
    const carte = () => document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]')

    it('carte d’ouverture → « Commencer » → première bulle, sans bulle driver.js pendant la carte', async () => {
      const bouton = poserAncre('visite-test-1')
      const { dernier, rendu } = lancer(0, 'cartes')
      await waitFor(() => expect(carte()?.textContent).toContain('La carte d’ouverture'))
      // ⛔ Deux couches modales se disputeraient le focus et l'Échap : la bulle est masquée.
      expect(rendu.afficher).not.toHaveBeenCalled()
      expect(rendu.masquer).toHaveBeenCalled()
      expect(progression()).toMatchObject({ parcours: 'cartes', etape: 0 })

      act(() => (carte()!.querySelector('[data-autofocus]') as HTMLElement).click())
      await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('milieu'))
      expect(dernier().cible).toBe(bouton)
      expect(carte()).toBeNull()
    })

    it('dernière bulle → carte de fin ; son « Quitter » termine la visite, notée faite', async () => {
      const bouton = poserAncre('visite-test-1')
      const { dernier, onFin } = lancer(1, 'cartes')
      await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('milieu'))
      act(() => bouton.click())
      await waitFor(() => expect(carte()?.textContent).toContain('La carte de fin'))
      expect(carte()!.textContent).not.toContain('Adresse à fournir')

      act(() => {
        const quitter = [...carte()!.querySelectorAll('button')].find((b) => b.textContent === 'Quitter')
        quitter!.click()
      })
      await waitFor(() => expect(onFin).toHaveBeenCalledTimes(1))
      expect(progression()).toBeNull()
      expect(JSON.parse(window.localStorage.getItem(CLE_FAITES) ?? '[]')).toEqual(['cartes'])
      expect(carte()).toBeNull()
    })

    it('« Quitter » sur la carte d’ouverture quitte : progression effacée, visite non notée faite', async () => {
      const { onFin } = lancer(0, 'cartes')
      await waitFor(() => expect(carte()).not.toBeNull())
      act(() => {
        const quitter = [...carte()!.querySelectorAll('button')].find((b) => b.textContent === 'Quitter')
        quitter!.click()
      })
      await waitFor(() => expect(onFin).toHaveBeenCalledTimes(1))
      expect(progression()).toBeNull()
      expect(window.localStorage.getItem(CLE_FAITES)).toBeNull()
    })

    it('Échap sur une carte quitte une seule fois (la carte porte l’Échap, pas l’orchestrateur)', async () => {
      const { onFin } = lancer(0, 'cartes')
      await waitFor(() => expect(carte()).not.toBeNull())
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
      })
      await waitFor(() => expect(onFin).toHaveBeenCalledTimes(1))
      expect(progression()).toBeNull()
      expect(carte()).toBeNull()
    })
  })

  it('n’écrit jamais dans le store', async () => {
    const avant = useAppStore.getState()
    poserAncre('visite-test-1')
    const { dernier } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
    expect(useAppStore.getState()).toBe(avant)
  })

  describe('état du visiteur (story backlog-visites-4-etat-visiteur)', () => {
    const carte = () => document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]')
    const boutonCarte = (nom: string) => [...carte()!.querySelectorAll('button')].find((b) => b.textContent === nom)
    const toasts = () => useAppStore.getState().notifications
    const RETOUR = '/territoire/com/63113/?stats=pheno'

    async function jusquALaFin(retour?: string) {
      const bouton = poserAncre('visite-test-1')
      const l = lancer(1, 'cartes', retour)
      await waitFor(() => expect(l.dernier()?.bulle.etapeId).toBe('milieu'))
      act(() => bouton.click())
      await waitFor(() => expect(carte()?.textContent).toContain('La carte de fin'))
      return l
    }

    it('AC3 · « Quitter » ne défait rien des filtres, publie le toast avec « Revenir » s’il y a une vue de départ', async () => {
      act(() => useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 5, source: 'test' }))
      const filtres = useAppStore.getState().filters
      poserAncre('visite-test-1')
      const { dernier, onFin, naviguer } = lancer(0, 'moteur', RETOUR)
      await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
      act(() => dernier().rappels.quitter())
      await waitFor(() => expect(onFin).toHaveBeenCalledTimes(1))

      expect(useAppStore.getState().filters).toBe(filtres)
      expect(toasts()).toHaveLength(1)
      expect(toasts()[0]).toMatchObject({ type: 'info', message: 'Visite quittée, vos filtres sont conservés.', duration: 5000 })
      expect(toasts()[0].action?.libelle).toBe('Revenir à ma vue de départ')
      act(() => toasts()[0].action!.surClic())
      expect(naviguer).toHaveBeenCalledWith(RETOUR)
    })

    it('AC3 · sans vue de départ, Échap publie le toast sans bouton', async () => {
      poserAncre('visite-test-1')
      const { dernier, onFin } = lancer()
      await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      })
      await waitFor(() => expect(onFin).toHaveBeenCalledTimes(1))
      expect(toasts()).toHaveLength(1)
      expect(toasts()[0].message).toBe('Visite quittée, vos filtres sont conservés.')
      expect(toasts()[0].action).toBeUndefined()
    })

    it('AC2 · « Revenir à ma vue de départ » termine la visite et y navigue ; aucun toast', async () => {
      const { onFin, naviguer } = await jusquALaFin(RETOUR)
      act(() => boutonCarte('Revenir à ma vue de départ')!.click())
      await waitFor(() => expect(onFin).toHaveBeenCalledTimes(1))
      expect(naviguer).toHaveBeenCalledWith(RETOUR)
      expect(JSON.parse(window.localStorage.getItem(CLE_FAITES) ?? '[]')).toEqual(['cartes'])
      expect(toasts()).toHaveLength(0)
    })

    it('AC2 · « Explorer librement l’observatoire » termine la visite sans naviguer ni toast', async () => {
      const { onFin, naviguer } = await jusquALaFin(RETOUR)
      expect(document.activeElement).toBe(boutonCarte('Explorer librement l’observatoire'))
      act(() => boutonCarte('Explorer librement l’observatoire')!.click())
      await waitFor(() => expect(onFin).toHaveBeenCalledTimes(1))
      expect(naviguer).not.toHaveBeenCalled()
      expect(toasts()).toHaveLength(0)
      expect(JSON.parse(window.localStorage.getItem(CLE_FAITES) ?? '[]')).toEqual(['cartes'])
    })

    it('AC2 · sans vue de départ, la carte de fin ne propose pas « Revenir »', async () => {
      await jusquALaFin()
      expect(boutonCarte('Revenir à ma vue de départ')).toBeUndefined()
      expect(boutonCarte('Explorer librement l’observatoire')).toBeDefined()
    })

    it('AC4 · « Recommencer » sur la carte de fin : poste remis à zéro, navigation vers la liaison `recommencer`', async () => {
      const { naviguer } = await jusquALaFin(RETOUR)
      act(() => useAppStore.getState().setFilter('selectedGroup2', 'Amphibiens'))
      window.localStorage.setItem(CLE_FAITES, JSON.stringify(['moteur']))
      act(() => boutonCarte('Recommencer pour le visiteur suivant')!.click())
      expect(naviguer).toHaveBeenCalledWith('/visite/etat/?src=stand')
      expect(useAppStore.getState().filters.selectedGroup2).toBeNull()
      expect(window.localStorage.getItem(CLE_FAITES)).toBeNull()
      // Et la visite ne réécrit pas sa progression, ni ne se note faite, avant le départ de la page.
      await new Promise((r) => setTimeout(r, 0))
      expect(progression()).toBeNull()
      expect(window.localStorage.getItem(CLE_FAITES)).toBeNull()
      expect(toasts()).toHaveLength(0)
    })

    it('AC4 · la bulle offre « Recommencer » quand l’instance a la liaison', async () => {
      poserAncre('visite-test-1')
      const { dernier, naviguer } = lancer()
      await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
      expect(dernier().rappels.recommencer).toBeTypeOf('function')
      act(() => dernier().rappels.recommencer!())
      expect(naviguer).toHaveBeenCalledWith('/visite/etat/?src=stand')
      await new Promise((r) => setTimeout(r, 0))
      expect(progression()).toBeNull()
    })
  })
})

// Story `backlog-visites-5-v1-pnr` (répétition AC6) : la cible est suivie en direct. Une modale
// ouverte devant elle fait désigner ce qui la ferme ; la modale fermée, la bulle revient sur la cible.
describe('visites · orchestrateur, cible suivie en direct', () => {
  it('cible derrière une feuille ouverte : la bulle désigne « Fermer », puis la cible une fois la feuille fermée', async () => {
    const cible = poserAncre('visite-test-1')
    const feuille = document.createElement('div')
    feuille.setAttribute('role', 'dialog')
    feuille.setAttribute('aria-modal', 'true')
    feuille.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList
    const fermer = document.createElement('button')
    fermer.setAttribute('data-tour-fermer', '')
    fermer.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList
    feuille.appendChild(fermer)
    document.body.appendChild(feuille)

    const { dernier } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
    expect(dernier()?.cible).toBe(fermer)
    expect(dernier()?.bulle.titre).toBe(MESSAGE_CALQUE_A_FERMER)
    expect(dernier()?.bulle.rappel).toBe('Cliquez sur l’élément mis en valeur.')

    act(() => {
      feuille.remove()
    })
    await waitFor(() => expect(dernier()?.cible).toBe(cible))
    expect(dernier()?.bulle.titre).toBe('Cliquez sur l’élément mis en valeur.')
    expect(dernier()?.bulle.question).toBe('Par où commencer ?')
  })

  it('cible apparue après coup, l’étape affichée centrée : la bulle la rejoint', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { dernier } = lancer()
    await waitFor(() => expect(progression()?.etape).toBe(0))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DELAI_ANCRE_MS + 50)
    })
    await waitFor(() => expect(dernier()?.bulle.introuvable).toBe(true))
    expect(dernier()?.cible).toBeNull()
    let cible: Element | null = null
    act(() => {
      cible = poserAncre('visite-test-1')
    })
    await waitFor(() => expect(dernier()?.cible).toBe(cible))
    expect(dernier()?.bulle.introuvable).toBe(false)
  })
})

// Story `backlog-visites-6-v2-herpeto` (D6-4, AC3) : la bulle sans cible et son bouton.
describe('visites · orchestrateur, bouton de bulle (backlog-visites-6-v2-herpeto, AC3)', () => {
  it('bulle centrée par nature, le bouton navigue, remplit l’attente, et l’étape suivante commence', async () => {
    const cible = poserAncre('visite-test-1')
    const avant = poserAncre('visite-test-2')
    const { dernier } = lancer(0, 'bouton')
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('avant'))
    expect(dernier().cible).toBe(avant)
    // La cible de l'étape d'avant disparaît avec son geste (le bouton « Activer les filtres »).
    act(() => dernier().rappels.jaiVu())
    avant.remove()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('revenir'))
    // ⛔ Jamais la cible de l'étape d'avant : driver.js poserait la bulle en (0, 0), sur un élément détaché.
    expect(dernier().cible).toBeNull()
    // Centrée par nature : ni l'aveu « élément introuvable », ni « Passer » mis en avant.
    expect(dernier().bulle).toMatchObject({ introuvable: false, relance: false, bouton: 'Revenir à la liste', titre: 'Revenez à la liste.' })
    expect(nav.push).not.toHaveBeenCalled()
    // Au-delà de l'anti-rebond (500 ms) qui suit « J'ai vu ».
    const plusTard = Date.now() + 1000
    const horloge = vi.spyOn(Date, 'now').mockReturnValue(plusTard)
    act(() => dernier().rappels.bouton?.())
    horloge.mockRestore()
    expect(nav.push).toHaveBeenCalledWith('/especes/?lr=nationale%3AVU')
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('apres'))
    expect(dernier().cible).toBe(cible)
  })

  it('une bulle sans bouton ne reçoit pas de rappel `bouton`', async () => {
    poserAncre('visite-test-1')
    const { dernier } = lancer(2, 'bouton')
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('apres'))
    expect(dernier().bulle.bouton).toBeNull()
    expect(dernier().rappels.bouton).toBeUndefined()
  })

  it('une adresse réécrite hors du routeur (`history.replaceState`) remplit l’attente `route` (répétition AC6)', async () => {
    poserAncre('visite-test-1')
    window.history.replaceState(null, '', '/especes/')
    const { dernier } = lancer(3, 'bouton')
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('tableau'))
    // Ni `usePathname` ni `useSearchParams` ne changent : seul l'intervalle peut le voir.
    window.history.replaceState(window.history.state, '', '/especes/?repr=table')
    await waitFor(() => expect(window.sessionStorage.getItem(CLE_PROGRESSION)).toBeNull())
    window.history.replaceState(null, '', '/')
  })

  it('story 13 (D13-5) : la page change, la cible part avec elle, l’étape faite n’est pas recherchée 8 s', async () => {
    // Mesure du 2026-10-29 : « ouvrez la page du parc » puis « ouvrez la fiche » attendaient 8 s
    // une ancre restée sur l'ancienne page, la bulle « introuvable » clignotait, puis l'étape passait.
    const ancre = poserAncre('visite-test-1')
    window.history.replaceState(null, '', '/especes/')
    const { dernier, rerendre } = lancer(3, 'bouton')
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('tableau'))
    // La navigation : la nouvelle adresse, l'ancienne page démontée avec la cible.
    window.history.pushState(null, '', '/especes/?repr=table')
    ancre.remove()
    nav.pathname = '/especes/'
    rerendre()
    await waitFor(() => expect(window.sessionStorage.getItem(CLE_PROGRESSION)).toBeNull(), { timeout: 1500 })
    expect(dernier().bulle.introuvable).toBe(false)
    nav.pathname = '/territoires/'
    window.history.replaceState(null, '', '/')
  })
})
