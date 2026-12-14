// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — ChoroplethSection (ex-panneau du choroplèthe, converti en section inline par
 * la story 25-5 / ADR-25-03 — `git log --follow` porte son historique).
 *
 * ⚠️ 25-5 a supprimé les QUATRE tests `dialog`/`Escape` de ce fichier (issus du sweep
 * a11y `backlog-a11y-sweep-30-composants`), faute d'objet : ils verrouillaient le fix
 * ARIA CONDITIONNEL du mode mobile (`role="dialog"` + `aria-modal` + `aria-labelledby`
 * + `FocusLock` + Escape quand `isMobile`). Ce contrat était la CONSÉQUENCE d'une
 * modale plein écran ; la modale a disparu avec `activePanel`, et la prop `isMobile`
 * avec elle. Garder un `FocusLock` autour d'un contenu qui n'enferme plus rien serait
 * la vraie régression. Deux tests-témoins ci-dessous verrouillent leur ABSENCE — et ils
 * la verrouillent sur ce que la modale POSAIT RÉELLEMENT (`role="dialog"`, bouton
 * « Fermer », sentinelles `react-focus-lock`, listener `keydown` sur `document`), pas
 * sur un effet de bord qu'elle n'a jamais eu. ⚠️ La première version de « Escape ne
 * déclenche plus rien » assertait `setChoroplethEnabled` non appelé : Escape appelait
 * `onClose` (une prop), jamais le store — l'assertion aurait été verte sur l'ANCIEN code,
 * c'est-à-dire sur le comportement même qu'elle prétendait interdire.
 *
 * ⚠️ AUCUN enfant n'est mocké ici, à l'INVERSE du choix fait dans `Sidebar.test.tsx`
 * (qui, lui, mocke `ChoroplethControls` et `ChoroplethTaxoSearch`). C'est volontaire et
 * c'est le point : ici les enfants réels SONT l'objet du test — sans eux, plus aucun
 * test ne verrait la hiérarchie de headings réelle (`h5` « Choroplèthe » + `h5`
 * « Filtres »), qui est précisément ce que le passage `h4` → `h5` déplace.
 *
 * ⚠️ Le CYCLE DE DONNÉES (fetch filtré/non-filtré, bootstrap) a QUITTÉ ce composant pour
 * le hook `useChoroplethData` (story backlog-choropleth-d) — ces tests-là vivent dans
 * `src/hooks/__tests__/useChoroplethData.test.tsx`. Cette section est de l'UI pure.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup, act } from '@testing-library/react'
import { expectNoA11yViolations } from '@/test/axe'
import type { ChoroplethAnalysisId } from '@/lib/choropleth/analyses'

// ─── Mock Zustand store ───
//
// ⚠️ Étendu par 25-5 aux clés que lisent les enfants RÉELS (`ChoroplethControls` :
// métrique + opacité ; `ChoroplethTaxoSearch` : filtre, rangs autorisés, type de
// territoire). Le mock est un objet plat sans `Proxy` : une clé absente vaut
// `undefined` et fait planter le rendu (`configs.find`, puis `.includes`).
//
// ⚠️ `loadChoroplethSuggestions` n'est PAS mocké, et n'a pas à l'être : le fetch de
// `ChoroplethTaxoSearch` est gardé par `if (!open) return`, et `open` vaut `false` au
// montage. Rien ne part tant qu'aucun test ne FOCALISE le champ — aucun ne le fait.
const mockState = {
  choroplethEnabled: true,
  choroplethError: null as string | null,
  choroplethConfigRows: null as null | Array<{ metric: string; color_start: string; color_end: string }>,
  setChoroplethEnabled: vi.fn(),
  // Type DÉRIVÉ du registre : une union recopiée ici resterait verte pendant que le
  // registre en propose une troisième (story backlog-choroplethe-analyses-generiques).
  choroplethMetric: 'obs' as ChoroplethAnalysisId,
  choroplethOpacity: 0.8,
  setChoroplethMetric: vi.fn(),
  setChoroplethOpacity: vi.fn(),
  choroplethFiltre: null as null | { kind: 'espece' | 'supra'; rang: string; id: number | string; label: string },
  choroplethAllowedRanks: ['groupe', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'espece'],
  setChoroplethFiltre: vi.fn(),
  activeTerritoireType: 'com',
}

vi.mock('@/store/useAppStore', () => ({
  useAppStore: <T,>(selector?: (s: typeof mockState) => T) =>
    selector ? selector(mockState) : mockState,
}))

import ChoroplethSection from '../ChoroplethSection'
import { CHOROPLETH_ROW_GUTTER_CLASS, CHOROPLETH_ROW_ICON_SIZE } from '@/lib/choroplethLayout'

beforeEach(() => {
  vi.clearAllMocks()
  mockState.choroplethError = null
  mockState.choroplethEnabled = true
  mockState.choroplethFiltre = null
})

afterEach(() => {
  cleanup()
})

describe('ChoroplethSection — UI pure', () => {
  it('affiche le bandeau d\'erreur quand choroplethError est renseigné', () => {
    // ⚠️ La fixture était un VRAI ZÉRO (« Aucune observation de « Oiseaux » … ») — cas que
    // la story `backlog-choropleth-g1` a rendu impossible : le fetch filtré ne pose plus
    // l'absence de résultat dans `choroplethError` (contrat écrit dans `types.ts`). Le
    // seul exemple de `choroplethError` de cette suite documentait donc l'inverse du
    // contrat en vigueur, et restait vert puisque le store est mocké directement.
    mockState.choroplethError = 'Impossible de charger les données du choroplèthe.'
    render(<ChoroplethSection />)
    // `role="status"` (poli) et non `alert` : un second canal — la légende — annonce déjà
    // le même incident, et AC7 interdit de couper la parole pour une couche de carte.
    expect(screen.getByRole('status')).toHaveTextContent('Impossible de charger')
  })

  it('rend les contrôles + le champ de recherche taxo', () => {
    render(<ChoroplethSection />)
    // Porté sur du VRAI rendu (les enfants ne sont plus mockés) : les deux boutons de
    // métrique de `ChoroplethControls`, et le combobox de `ChoroplethTaxoSearch`.
    // ⚠️ Libellés EXACTS depuis que la croix de vidage existe : son `aria-label`
    // (« Désactiver l'analyse « Nombre d'observations » ») contient le libellé de
    // l'analyse, donc une regex en trouverait deux.
    expect(screen.getByRole('button', { name: "Nombre d'observations" })).toBeTruthy()
    expect(screen.getByRole('button', { name: "Nombre d'espèces" })).toBeTruthy()
    expect(screen.getByRole('combobox')).toBeTruthy()
  })

  /**
   * Story backlog-choroplethe-analyses-generiques (T3) — DÉPLACEMENTS, pas duplications.
   * ⚠️ Ces deux tests ne valent que sur les enfants RÉELS : mocker `ChoroplethControls`
   * les rendrait aveugles à l'endroit exact où le champ a atterri.
   */
  it('T3 — le champ de filtre est monté UNE SEULE FOIS, et dans la ligne d\'actions', () => {
    const { container } = render(<ChoroplethSection />)
    expect(screen.getAllByRole('combobox')).toHaveLength(1)
    const ligne = container.querySelector('[data-testid="analyse-actions-row"]')!
    expect(ligne.contains(screen.getByRole('combobox'))).toBe(true)
  })

  it('T3 — la sortie est montée UNE SEULE FOIS, et dans la ligne d\'actions', () => {
    const { container } = render(<ChoroplethSection />)
    const sorties = screen.getAllByRole('button', { name: 'Désactiver la carte choroplèthe' })
    expect(sorties).toHaveLength(1)
    expect(container.querySelector('[data-testid="analyse-actions-row"]')!.contains(sorties[0])).toBe(true)
  })

  it('T3 — sans analyse active, ni filtre ni sortie ne sont rendus (pas de contrôle mort)', () => {
    // Conséquence VOULUE du déplacement : un filtre qui ne filtre aucune carte, et une
    // sortie qui n'éteint rien, ne s'affichent plus. Même doctrine que le curseur d'opacité.
    mockState.choroplethEnabled = false
    render(<ChoroplethSection />)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Désactiver la carte choroplèthe' })).toBeNull()
    // Témoin positif : les boutons d'analyse, eux, restent proposés.
    expect(screen.getByRole('button', { name: "Nombre d'observations" })).toBeTruthy()
  })
})

describe('ChoroplethSection — enveloppe de section, plus de panneau (25-5)', () => {
  it('le titre est un h5 « Choroplèthe » (il vit sous le h4 « Couches » de la card)', () => {
    render(<ChoroplethSection />)
    expect(screen.getByRole('heading', { name: 'Choroplèthe' }).tagName).toBe('H5')
  })

  it('plus AUCUNE enveloppe de modale : ni dialog, ni « Fermer », ni piège de focus', () => {
    // ⚠️ Assertions d'absence — donc accompagnées d'un TÉMOIN POSITIF, sinon elles
    // seraient vertes sur un composant qui ne rendrait plus rien du tout.
    const { container } = render(<ChoroplethSection />)
    expect(screen.getByRole('heading', { name: 'Choroplèthe' })).toBeTruthy() // témoin
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Fermer' })).toBeNull()
    expect(container.querySelector('[aria-modal]')).toBeNull()
    // `react-focus-lock` encadre son contenu de sentinelles `data-focus-guard` : c'est
    // à ELLES qu'on reconnaît un `FocusLock` réintroduit autour d'un contenu qui
    // n'enferme plus rien. Sans cette assertion, ni `dialog` ni « Fermer » ne le verrait.
    expect(container.querySelector('[data-focus-guard], [data-focus-lock-disabled]')).toBeNull()
  })

  it('la section n\'installe AUCUN listener clavier global (plus de couche à refermer)', () => {
    // ⚠️ C'est l'assertion qui mord vraiment sur Escape : le listener du panneau vivait
    // sur `document` et appelait `onClose` — une prop, jamais le store. Guetter un appel
    // de store aurait donc été vert sur l'ANCIEN code. On guette ce que le panneau
    // faisait : poser un `keydown` sur `document`.
    const spy = vi.spyOn(document, 'addEventListener')
    render(<ChoroplethSection />)
    expect(spy.mock.calls.filter(([type]) => type === 'keydown')).toEqual([])

    // …et Escape ne démonte rien (témoin positif : le contenu est toujours là).
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(screen.getByRole('heading', { name: 'Choroplèthe' })).toBeTruthy()
    spy.mockRestore()
  })

  it('la hiérarchie de headings réelle est plate mais sans saut (h5 + h5)', () => {
    // C'est CE test que le mock des enfants aurait rendu aveugle : « Filtres » est
    // rendu par `ChoroplethTaxoSearch`, pas par la section.
    const { container } = render(<ChoroplethSection />)
    const niveaux = Array.from(container.querySelectorAll('h1,h2,h3,h4,h5,h6')).map((h) => h.tagName)
    expect(niveaux).toEqual(['H5', 'H5'])
    expect(screen.getByRole('heading', { name: 'Filtres' }).tagName).toBe('H5')
  })

  it('est conforme axe-core, enfants réels compris', async () => {
    mockState.choroplethFiltre = { kind: 'supra', rang: 'classe', id: 'Aves', label: 'Aves' }
    const { container } = render(<ChoroplethSection />)
    await expectNoA11yViolations(container)
  })
})

/**
 * Story backlog-couches-panneau-cosmetique — ce qui se voit dans la card « Couches ».
 * ⚠️ C'est ici, et pas dans les tests unitaires des enfants, que la gouttière PARTAGÉE
 * (ADR-04) est vérifiable : elle relie deux composants qui ne se connaissent pas.
 */
describe('ChoroplethSection — vérité visuelle du panneau « Couches »', () => {
  it('AC6 — le bouton porte le libellé exact « Désactiver la carte choroplèthe »', () => {
    render(<ChoroplethSection />)
    expect(screen.getByRole('button', { name: 'Désactiver la carte choroplèthe' })).toBeTruthy()
    // L'ancien libellé ne doit plus exister nulle part (pas de doublon rémanent).
    expect(screen.queryByRole('button', { name: 'Désactiver le choroplèthe' })).toBeNull()
  })

  it('AC6 — le bouton est peint en accent, plus en « texte mort » gris souligné', () => {
    // ⚠️ On assert la RÉFÉRENCE au token d'accent et l'absence du gris, jamais la valeur
    // hexadécimale (elle est réglable par tenant depuis /admin/couleurs — l'asserter
    // serait du théâtre). ADR-03 : accent en style SECONDAIRE — donc pas de fond plein,
    // sinon « Désactiver » devient aussi attirant qu'« Analyser ».
    render(<ChoroplethSection />)
    const bouton = screen.getByRole('button', { name: 'Désactiver la carte choroplèthe' })
    expect(bouton.className).toContain('--color-accent')
    expect(bouton.className).not.toContain('text-gray-500')
    expect(bouton.className).not.toMatch(/\bbg-/)
  })

  it('AC1 — au repos (choroplèthe éteint), la card ne montre AUCUNE rampe', () => {
    mockState.choroplethEnabled = false
    const { container } = render(<ChoroplethSection />)
    expect(container.querySelectorAll('[data-testid="ramp-swatch"]')).toHaveLength(0)
    expect(screen.getByRole('heading', { name: 'Choroplèthe' })).toBeTruthy() // témoin
  })

  it('AC5 — « Filtres » et les lignes d\'analyse partagent LA MÊME classe de gouttière', () => {
    // ⚠️ L'alignement se teste par l'IDENTITÉ DE LA CLASSE, jamais par une mesure de
    // pixels : jsdom ne fait pas de layout, un test de position y serait vert quoi qu'il
    // arrive. Ce qui doit mordre, c'est qu'un `pl-6` maison réapparaisse d'un seul côté.
    render(<ChoroplethSection />)
    const selecteur = `.${CHOROPLETH_ROW_GUTTER_CLASS.split(' ').join('.')}`
    // ⚠️ Pas de décompte global : d'autres nœuds de la card portent ces mêmes utilitaires
    // par coïncidence (le `h5` « Choroplèthe »), et un total les compterait comme des
    // preuves. On vérifie les DEUX surfaces nommément — c'est le lien qui doit tenir.
    expect(screen.getByRole('heading', { name: 'Filtres' }).matches(selecteur)).toBe(true)
    // ⚠️ Libellés EXACTS : une regex `/Nombre d/` attraperait aussi la croix de vidage,
    // dont l'`aria-label` nomme l'analyse — et la croix n'est pas une ligne à aligner.
    for (const label of ["Nombre d'observations", "Nombre d'espèces"]) {
      expect(screen.getByRole('button', { name: label }).querySelector(selecteur)).toBeTruthy()
    }
  })

  it('AC5 — une seule taille d\'icône pour les deux surfaces (la changer les déplace ensemble)', () => {
    const { container } = render(<ChoroplethSection />)
    const tailles = Array.from(container.querySelectorAll('svg.lucide'))
      .map((svg) => svg.getAttribute('width'))
    // Les icônes de LIGNE (analyses + Filtres) sont toutes à la taille partagée. Le `h5`
    // « Choroplèthe » (18) et l'icône de recherche ne sont pas des lignes : on vérifie
    // qu'au moins trois icônes portent la constante, pas que toute la card l'utilise.
    const partagees = tailles.filter((w) => w === String(CHOROPLETH_ROW_ICON_SIZE))
    expect(partagees.length).toBeGreaterThanOrEqual(3)
  })
})
