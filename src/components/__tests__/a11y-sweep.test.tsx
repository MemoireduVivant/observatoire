// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests a11y sweep — story backlog-a11y-sweep-30-composants (2026-05-03).
 *
 * Deux types de tests :
 *
 * 1. **Régression fixes** : verrouille les attributs ARIA ajoutés par la story
 *    pour les composants modifiés (les autres ont des tests dans leur fichier
 *    dédié : AdminSidebar, ShareWelcomePopup, ChartExportButton).
 *
 * 2. **Conformance smoke axe-core** : lance axe-core sur chaque composant
 *    simple isolable rendu dans le DOM, et asserte 0 violation critical/serious.
 *    Source de vérité = axe-core (l'engine sous-jacent à axe DevTools).
 *
 * Composants déjà fixés par R7 + cleanup-a11y-residuel : audit only, pas de fix
 * (Règle n°6 story).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup, fireEvent, act, screen } from '@testing-library/react'
import { expectNoA11yViolations } from '@/test/axe'

// ─── Mock Zustand store : pattern selector + objet complet ───
//
// Nos composants utilisent les 2 patterns :
//   - useAppStore(s => s.filters)  → selector
//   - useAppStore()                → objet complet
//
// Le mock applique le selector si fourni, sinon retourne l'état complet.
const mockState = {
  // ChoroplethLegend
  choroplethEnabled: true,
  choroplethMetric: 'obs' as const,
  choroplethData: [
    { code_zone: '80021', nb_obs: 100, nb_esp: 20 },
    { code_zone: '80001', nb_obs: 50, nb_esp: 10 },
    { code_zone: '80100', nb_obs: 200, nb_esp: 30 },
  ],
  choroplethColorConfig: null,
  choroplethFiltre: null,
  choroplethAllowedRanks: ['groupe', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'espece'],
  // FilterCountBadge
  filters: {
    selectedGroupe: 'Oiseaux',
    selectedGroup2: null,
    selectedMois: null,
    selectedRegne: null,
    selectedPhylum: null,
    selectedClasse: null,
    selectedOrdre: null,
    selectedFamille: null,
    selectedAnnee: null,
    selectedRedListCategory: null,
    selectedStatutReglementaire: null,
    selectedEspece: null,
    anneeDebut: null,
    anneeFin: null,
    excludeIncompleteYear: true,
    activeFilters: ['selectedGroupe'],
  },
  removeFilter: vi.fn(),
  speciesData: new Map(),
  isViewLocked: false,
}

vi.mock('@/store/useAppStore', () => ({
  useAppStore: <T,>(selector?: (s: typeof mockState) => T) =>
    selector ? selector(mockState) : mockState,
}))

// Hygiène inter-tests : reset des mocks vi.fn() (notamment removeFilter au scope module)
// et cleanup DOM entre tests pour éviter fuite de nœuds dans les scans axe-core successifs.
beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
})

import Footer from '@/components/Footer'
import ChoroplethLegend from '@/components/ChoroplethLegend'
import { OperatorBanner } from '@/components/admin/OperatorBanner'
import FilterCountBadge from '@/components/FilterCountBadge'
import ObsMapControls from '@/components/ObsMapControls'
import { StatCalqueHote } from '@/components/visu/StatCalqueHote'
import StatOverlay from '@/components/visu/StatOverlay'
import ActionsMenuList from '@/components/export/ActionsMenuList'

const obsMapControlsMinimalProps = {
  presentGroups: ['Oiseaux'],
  presentGroup2s: [],
  isDrillDown: false,
  groupeColors: { Oiseaux: '#3b82f6' },
  group2Colors: {},
  availableBasemaps: [{ key: 'streets', name: 'Streets' }, { key: 'topo', name: 'Topographie' }],
  mapStyle: 'streets',
  setMapStyle: vi.fn(),
}

describe('a11y sweep — Régression fixes (composants modifiés sans test dédié)', () => {
  it('FilterCountBadge — bouton suppression filtre expose aria-label explicite', () => {
    const { container } = render(<FilterCountBadge affectedByFilters={['selectedGroupe']} />)
    const removeButton = container.querySelector('button[aria-label^="Supprimer le filtre"]')
    expect(removeButton).not.toBeNull()
    expect(removeButton?.getAttribute('aria-label')).toBe('Supprimer le filtre Groupe')
  })

  it('FilterCountBadge — icône X dans bouton suppression a aria-hidden', () => {
    const { container } = render(<FilterCountBadge affectedByFilters={['selectedGroupe']} />)
    const xIcon = container.querySelector('button[aria-label^="Supprimer le filtre"] svg')
    expect(xIcon?.getAttribute('aria-hidden')).toBe('true')
  })

  it('ObsMapControls — <select> fond de carte expose aria-label', () => {
    const { container } = render(<ObsMapControls {...obsMapControlsMinimalProps} />)
    const select = container.querySelector('select')
    expect(select).not.toBeNull()
    expect(select?.getAttribute('aria-label')).toBe('Fond de carte')
  })
})

describe('a11y sweep — Conformance axe-core (composants simples)', () => {
  it('Footer — conforme axe-core (text non-vide)', async () => {
    const { container } = render(
      <Footer text="© 2026 Observatoire Exemple v0.1.0" lienCodeSource="https://forge.example/org/depot" />,
    )
    await expectNoA11yViolations(container)
  })

  it('Footer : conforme axe-core sans texte, le lien « Code source » seul', async () => {
    const { container } = render(<Footer text="" lienCodeSource="https://forge.example/org/depot" />)
    expect(container.textContent).toBe('Code source')
    await expectNoA11yViolations(container)
  })

  it('ChoroplethLegend — conforme axe-core', async () => {
    const { container } = render(<ChoroplethLegend />)
    await expectNoA11yViolations(container)
  })

  it('OperatorBanner — conforme axe-core (rendu actif)', async () => {
    const { container } = render(<OperatorBanner />)
    await expectNoA11yViolations(container)
  })

  it('FilterCountBadge — conforme axe-core (fixe story appliqué)', async () => {
    const { container } = render(<FilterCountBadge affectedByFilters={['selectedGroupe']} />)
    await expectNoA11yViolations(container)
  })

  it('ObsMapControls — conforme axe-core (fixe story appliqué)', async () => {
    const { container } = render(<ObsMapControls {...obsMapControlsMinimalProps} />)
    await expectNoA11yViolations(container)
  })

  // Story backlog-smartphone-8 (AC12) : le calque de stat ouvert, sur ses deux contenus à
  // contrôles. Les ✕ du calque n'existent qu'une fois ouvert : on l'OUVRE (toucher simulé) avant
  // de les chercher, sinon le scan passerait sur le seul popover d'ordinateur.
  it('StatOverlay ouvert sur Filtres — conforme axe-core, ✕ nommés', async () => {
    const { container } = render(
      <StatCalqueHote>
        <FilterCountBadge affectedByFilters={['selectedGroupe']} />
      </StatCalqueHote>,
    )
    const pastille = container.querySelector('button[aria-label^="Filtres actifs"]')!
    act(() => {
      fireEvent.pointerDown(pastille, { pointerType: 'touch' })
      fireEvent.click(pastille)
    })
    const calque = screen.getByRole('dialog', { name: 'Filtres' })
    expect(calque.querySelector('button[aria-label="Supprimer le filtre Groupe"]')).not.toBeNull()
    await expectNoA11yViolations(container)
  })

  it('StatOverlay ouvert sur Actions — conforme axe-core', async () => {
    const { container } = render(
      <StatCalqueHote>
        <StatOverlay panneau="Actions" titreStat="Groupes taxonomiques" etiquetteFermer="Fermer les actions" onFermer={vi.fn()} declencheur={null} focusInitial="premier-controle">
          <ActionsMenuList variante="calque" onInfos={vi.fn()} onPleinEcran={vi.fn()} onTableau={vi.fn()} onPng={vi.fn()} onDonnees={vi.fn()} onEmbed={vi.fn()} />
        </StatOverlay>
      </StatCalqueHote>,
    )
    expect(screen.getByRole('dialog', { name: 'Actions : Groupes taxonomiques' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })
})

// ─── Tests "self-check" du pipeline axe-core ───
//
// IMPORTANT : ces tests vérifient le COMPORTEMENT D'AXE-CORE lui-même sur des
// snippets HTML hand-crafted, pas le code du projet. Ils servent de filet de
// sécurité pipeline (si axe-core régresse ou si la config jsdom change). Ils
// NE remplacent PAS les tests régression composant — ces derniers sont colocalisés
// avec chaque composant fixé (HomePageClient, ChoroplethSection, AdminSidebar,
// ChartExportButton, ShareWelcomePopup) ou dans la section "Régression fixes"
// au-dessus pour les composants simples (FilterCountBadge, ObsMapControls).
describe('a11y sweep — Self-check axe-core (snippets HTML canoniques)', () => {
  it('button avec aria-pressed est valide WCAG (toggle pattern)', async () => {
    const div = document.createElement('div')
    div.innerHTML = '<button aria-pressed="false">Activer</button>'
    document.body.appendChild(div)
    await expectNoA11yViolations(div)
    document.body.removeChild(div)
  })

  it('dialog avec aria-modal + aria-labelledby est valide WCAG', async () => {
    const div = document.createElement('div')
    div.innerHTML = `
      <div role="dialog" aria-modal="true" aria-labelledby="title-1">
        <h2 id="title-1">Confirmer l'action</h2>
        <button>Valider</button>
      </div>
    `
    document.body.appendChild(div)
    await expectNoA11yViolations(div)
    document.body.removeChild(div)
  })

  it('dialog avec aria-modal + aria-label inline est valide WCAG', async () => {
    const div = document.createElement('div')
    div.innerHTML = `
      <div role="dialog" aria-modal="true" aria-label="Message d'accueil">
        <p>Bienvenue !</p>
        <button>Fermer</button>
      </div>
    `
    document.body.appendChild(div)
    await expectNoA11yViolations(div)
    document.body.removeChild(div)
  })

  it('nav avec aria-current=page sur lien actif est valide WCAG', async () => {
    const div = document.createElement('div')
    div.innerHTML = `
      <nav>
        <a href="/admin" aria-current="page">Tableau de bord</a>
        <a href="/admin/territoires">Territoires</a>
      </nav>
    `
    document.body.appendChild(div)
    await expectNoA11yViolations(div)
    document.body.removeChild(div)
  })

  it('bouton avec aria-expanded + aria-haspopup est valide WCAG (dropdown)', async () => {
    const div = document.createElement('div')
    div.innerHTML = '<button aria-label="Options" aria-expanded="false" aria-haspopup="menu">⋯</button>'
    document.body.appendChild(div)
    await expectNoA11yViolations(div)
    document.body.removeChild(div)
  })

  it('select avec aria-label est valide WCAG (alternative à <label>)', async () => {
    const div = document.createElement('div')
    div.innerHTML = `
      <select aria-label="Année">
        <option value="2024">2024</option>
        <option value="2025">2025</option>
      </select>
    `
    document.body.appendChild(div)
    await expectNoA11yViolations(div)
    document.body.removeChild(div)
  })
})

describe('a11y sweep — Self-check axe-core (patterns additionnels)', () => {
  it('form avec <label htmlFor> associé à <input id> est valide WCAG', async () => {
    const div = document.createElement('div')
    div.innerHTML = `
      <form>
        <label for="email">Adresse email</label>
        <input id="email" type="email" />
        <button type="submit">Envoyer</button>
      </form>
    `
    document.body.appendChild(div)
    await expectNoA11yViolations(div)
    document.body.removeChild(div)
  })

  it('<th scope="col"> dans un <table> est valide WCAG', async () => {
    const div = document.createElement('div')
    div.innerHTML = `
      <table>
        <caption>Espèces observées</caption>
        <thead>
          <tr>
            <th scope="col">Nom</th>
            <th scope="col">Observations</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Mésange charbonnière</td>
            <td>123</td>
          </tr>
        </tbody>
      </table>
    `
    document.body.appendChild(div)
    await expectNoA11yViolations(div)
    document.body.removeChild(div)
  })

  it('heading hierarchy h1 → h2 → h3 sans saut est valide WCAG', async () => {
    const div = document.createElement('div')
    div.innerHTML = `
      <article>
        <h1>Titre principal</h1>
        <h2>Section</h2>
        <h3>Sous-section</h3>
      </article>
    `
    document.body.appendChild(div)
    await expectNoA11yViolations(div)
    document.body.removeChild(div)
  })

  it('fieldset + legend pour grouper inputs liés est valide WCAG', async () => {
    const div = document.createElement('div')
    div.innerHTML = `
      <fieldset>
        <legend>Filtres taxonomiques</legend>
        <label><input type="checkbox" /> Oiseaux</label>
        <label><input type="checkbox" /> Mammifères</label>
      </fieldset>
    `
    document.body.appendChild(div)
    await expectNoA11yViolations(div)
    document.body.removeChild(div)
  })

  it('lien externe avec rel="noopener" et label clair est valide WCAG', async () => {
    const div = document.createElement('div')
    div.innerHTML = '<a href="https://docs.geonature.fr" target="_blank" rel="noopener">Documentation GeoNature (nouvel onglet)</a>'
    document.body.appendChild(div)
    await expectNoA11yViolations(div)
    document.body.removeChild(div)
  })
})

describe('a11y sweep — Détection violations (sanity check du pipeline)', () => {
  it('détecte un button-name manquant', async () => {
    const div = document.createElement('div')
    div.innerHTML = '<button></button>'
    document.body.appendChild(div)
    await expect(expectNoA11yViolations(div)).rejects.toThrow(/button-name/)
    document.body.removeChild(div)
  })

  it('détecte un image-alt manquant', async () => {
    const div = document.createElement('div')
    div.innerHTML = '<img src="x.png">'
    document.body.appendChild(div)
    await expect(expectNoA11yViolations(div)).rejects.toThrow(/image-alt/)
    document.body.removeChild(div)
  })

  it('détecte un select sans label/aria-label', async () => {
    const div = document.createElement('div')
    div.innerHTML = '<select><option>A</option></select>'
    document.body.appendChild(div)
    // Pin sur l'id de règle exact (`select-name`), pas sur un substring permissif.
    // Le helper inclut l'id dans le message d'erreur formaté.
    await expect(expectNoA11yViolations(div)).rejects.toThrow(/select-name/)
    document.body.removeChild(div)
  })
})
