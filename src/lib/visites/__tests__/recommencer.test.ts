// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-4-etat-visiteur` (D4-5, AC4) : « Recommencer pour le visiteur suivant ».
 *
 * Au stand, un même poste enchaîne les visiteurs : le suivant ne doit jamais arriver sur une page
 * encore filtrée par le précédent, ni sur une visite marquée faite.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useAppStore } from '@/store/useAppStore'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { hrefRecommencer, recommencer } from '../recommencer'
import { CLE_FAITES, CLE_PROGRESSION, COOKIE_VISITE } from '../constantes'

const ETAT_STORE_INITIAL = useAppStore.getState()

beforeEach(() => {
  useAppStore.setState(ETAT_STORE_INITIAL, true)
  window.sessionStorage.clear()
  window.localStorage.clear()
})

function env() {
  return {
    store: useAppStore,
    session: () => window.sessionStorage,
    local: () => window.localStorage,
    document,
    naviguer: vi.fn<(href: string) => void>(),
  }
}

describe('visites · recommencer (D4-5, AC4)', () => {
  it('vide les filtres, rétablit les statistiques du registre, efface l’état de visite, puis navigue', () => {
    const s = useAppStore.getState()
    s.applyFilterEvent({ filterKey: 'selectedMois', value: 5, source: 'test' })
    s.applyFilterEvent({ filterKey: 'selectedMois', value: 6, source: 'test' })
    s.setFilter('selectedGroup2', 'Amphibiens')
    s.clearAllStats()
    const autre = STATS_REGISTRY.find((x) => !x.defaultVisible)
    if (autre) s.toggleStatVisibility(autre.key)
    window.sessionStorage.setItem(CLE_PROGRESSION, JSON.stringify({ parcours: 'moteur', etape: 3, demarreeLe: '' }))
    window.localStorage.setItem(CLE_FAITES, JSON.stringify(['moteur', 'cartes']))
    window.localStorage.setItem('une-autre-cle', 'intacte')
    document.cookie = `${COOKIE_VISITE}=moteur; Path=/`

    const e = env()
    recommencer('/visite/sonneur-elise/?src=stand', e)

    const apres = useAppStore.getState()
    expect(apres.filters.selectedMois).toBeNull()
    expect(apres.filters.selectedGroup2).toBeNull()
    expect(apres.filters.activeFilters).toEqual([])
    const defaut = STATS_REGISTRY.filter((x) => x.defaultVisible).map((x) => x.key)
    expect(apres.statsOrder).toEqual(defaut)
    expect(apres.visibleStats).toEqual(Object.fromEntries(STATS_REGISTRY.map((x) => [x.key, x.defaultVisible])))
    expect(window.sessionStorage.getItem(CLE_PROGRESSION)).toBeNull()
    expect(window.localStorage.getItem(CLE_FAITES)).toBeNull()
    // ⛔ Seulement l'état de la visite : le reste du navigateur n'est pas à elle.
    expect(window.localStorage.getItem('une-autre-cle')).toBe('intacte')
    expect(document.cookie).not.toContain(COOKIE_VISITE)
    expect(e.naviguer).toHaveBeenCalledTimes(1)
    expect(e.naviguer).toHaveBeenCalledWith('/visite/sonneur-elise/?src=stand')
  })

  it('stockage inaccessible (navigation privée) : la remise à zéro du store et la navigation ont lieu quand même', () => {
    useAppStore.getState().setFilter('selectedGroup2', 'Amphibiens')
    const e = {
      ...env(),
      session: () => {
        throw new Error('SecurityError')
      },
      local: () => null,
    }
    recommencer('/visite/x/', e)
    expect(useAppStore.getState().filters.selectedGroup2).toBeNull()
    expect(e.naviguer).toHaveBeenCalledWith('/visite/x/')
  })
})

describe('visites · la liaison `recommencer` (D4-5)', () => {
  it.each([
    ['un chemin interne', '/visite/sonneur-elise/?src=stand', '/visite/sonneur-elise/?src=stand'],
    [
      'l’adresse de l’autre instance',
      'https://pnr-livradois-forez.memoireduvivant.com/visite/sonneur-elise/?src=stand',
      'https://pnr-livradois-forez.memoireduvivant.com/visite/sonneur-elise/?src=stand',
    ],
    ['absente', undefined, null],
    ['vide', '', null],
    ['à définir', 'A_DEFINIR', null],
    ['un script', 'javascript:alert(1)', null],
    ['une double barre', '//ailleurs.example/', null],
  ])('%s', (_l, valeur, attendu) => {
    const liaisons: Record<string, string> = valeur === undefined ? {} : { recommencer: valeur }
    expect(hrefRecommencer(liaisons)).toBe(attendu)
  })
})
