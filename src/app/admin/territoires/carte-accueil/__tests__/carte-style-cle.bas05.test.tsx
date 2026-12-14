// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-05-bas-choropleth-style-cle`, AC6 : `/admin/carte` lit le style par
 * `loadAdminConfig` (valeur stockée, ou style publié du shim quand la clé est absente) et l'écrit
 * par `useAdminConfig.save('choropleth_style', …)`, COMPACTÉ. Plus aucune écriture vers la table.
 *
 * L'éditeur de style est stubé en un témoin qui affiche ce qu'il reçoit : ce fichier prouve le
 * câblage de l'écran, `ChoroplethStyleEditor.test.tsx` prouve l'éditeur.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'

const save = vi.fn(async () => ({ updated_at: new Date('2026-10-02T10:00:00Z') }))
// ⚠️ Story backlog-admin-06 : l'écran lit `sandbox` par le hook (le rideau D lui interdit le
// contexte). Le mock relaie donc le VRAI provider, comme le hook le fait.
vi.mock('@/hooks/useAdminConfig', async () => {
  const { useSandboxCharge } = await import('@/components/admin/SandboxChargeProvider')
  return { useAdminConfig: () => ({
    sandbox: useSandboxCharge().sandbox,
    save,
    // Story backlog-admin-06 : le lot est simulé par des `save` successifs (cf. le helper).
    saveMany: saveManyParSave(save),
    notify: vi.fn(),
    ouvrirPreview: vi.fn(),
    dernierEchec: () => null,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    toast: { visible: false, message: '', isError: false },
    isSaving: () => false,
    dernierRefusSandbox: () => false,
  }) }
})

const loadAdminConfig = vi.fn()
const loadStyleCartePublie = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
  loadStyleCartePublie: (...a: unknown[]) => loadStyleCartePublie(...a),
}))

vi.mock('@/components/ChoroplethTaxoSearch', () => ({ default: () => <div /> }))
vi.mock('@/components/admin/RampCurationEditor', () => ({ default: () => <div /> }))
// Story backlog-admin-13c : le témoin porte aussi un geste (opacité à 0,5), puisque la barre ne
// poste que ce qui a été modifié.
vi.mock('@/components/admin/ChoroplethStyleEditor', () => ({
  default: ({
    label,
    value,
    outlineWidthFactor,
    couleursTheme,
    onChange,
  }: {
    label: string
    value: { ramp: string[]; fill_opacity: number }
    outlineWidthFactor?: number
    couleursTheme?: { claire: string; sombre: string }
    onChange: (v: unknown) => void
  }) => (
    <div>
      <div data-testid={`editeur-${label}`}>{`${value.ramp.join(',')}|${value.fill_opacity}`}</div>
      <div data-testid={`facteur-${label}`}>{String(outlineWidthFactor)}</div>
      <div data-testid={`theme-${label}`}>{couleursTheme ? `${couleursTheme.claire}|${couleursTheme.sombre}` : 'absent'}</div>
      <button type="button" onClick={() => onChange({ ...value, fill_opacity: 0.5 })}>
        {`opacité 0,5 : ${label}`}
      </button>
    </div>
  ),
}))

import { SandboxChargeProvider } from '@/components/admin/SandboxChargeProvider'
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))
// Story backlog-admin-14a : le style de la carte a quitté `/admin/carte` pour « Carte d'accueil ».
import { CarteAccueilPanel as CartePage } from '../CarteAccueilPanel'
import { rampeDeBibliotheque } from '@/lib/choroplethStyle'

const DEFAUT_ESPECES = ['#eff3ff', '#bdd7e7', '#6baed6', '#2171b5', '#084594']

async function monter(config: Record<string, unknown>, { sandbox = false } = {}) {
  loadAdminConfig.mockResolvedValue({ config, updatedAt: {} })
  render(sandbox ? <SandboxChargeProvider sandbox><CartePage /></SandboxChargeProvider> : <CartePage />)
  await waitFor(() => expect(screen.getByText('Style de la carte')).toBeInTheDocument())
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
}

const editeur = (label: string) => screen.getByTestId(`editeur-${label}`).textContent

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
  loadStyleCartePublie.mockReset()
})

describe('AC6 : la lecture', () => {
  it('clé PRÉSENTE ⇒ les éditeurs peignent la valeur stockée, et le style publié n’est pas lu', async () => {
    await monter({
      choropleth_style: { obs: { ramp_id: 'viridis', fill_opacity: 0.8, outline_color_light: null, outline_color_dark: null } },
    })
    await waitFor(() => expect(editeur('Observations')).toBe(`${rampeDeBibliotheque('viridis')!.join(',')}|0.8`))
    // L'analyse absente de la clé garde son défaut.
    expect(editeur('Espèces')).toBe(`${DEFAUT_ESPECES.join(',')}|1`)
    expect(loadStyleCartePublie).not.toHaveBeenCalled()
  })

  it('clé ABSENTE ⇒ les éditeurs peignent le style PUBLIÉ (table traduite par le shim serveur)', async () => {
    // ⚠️ Le piège évité : afficher les défauts du produit à un tenant au style réglé en table, et
    // publier ces défauts au premier « Enregistrer ».
    loadStyleCartePublie.mockResolvedValue({
      obs: { color_start: '#111111', color_end: '#333333', ramp: ['#111111', '#222222', '#333333'], fill_opacity: 0.7, outline_color_light: null, outline_color_dark: null },
    })
    await monter({})
    await waitFor(() => expect(editeur('Observations')).toBe('#111111,#222222,#333333|0.7'))
    expect(loadStyleCartePublie).toHaveBeenCalledTimes(1)
  })

  it('clé ABSENTE et style publié illisible ⇒ les défauts, sans casser l’écran', async () => {
    loadStyleCartePublie.mockRejectedValue(new Error('Erreur API /api/choropleth-ui/: 500'))
    await monter({})
    await waitFor(() => expect(editeur('Espèces')).toBe(`${DEFAUT_ESPECES.join(',')}|1`))
    // ⛔ …mais jamais publiés : la clé créée avec les défauts écraserait le style de la table.
    expect(screen.getByText(/n'a pas pu être lu/)).toBeInTheDocument()
    // Story backlog-admin-13c : un style MODIFIÉ bloque la barre, avec sa raison…
    fireEvent.click(screen.getByRole('button', { name: 'opacité 0,5 : Observations' }))
    const enregistrer = screen.getByRole('button', { name: 'Enregistrer' })
    expect(enregistrer).toHaveProperty('disabled', true)
    expect(enregistrer).toHaveAccessibleDescription(/rechargez la page/)
    // …un autre réglage seul, non : il ne publie pas le style.
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Espèce' }))
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toHaveProperty('disabled', false)
  })

  it('…sauf en bac à sable : aucune écriture n’y atteint la base, le geste reste ouvert', async () => {
    loadStyleCartePublie.mockRejectedValue(new Error('Style publié illisible (/api/choropleth-ui/)'))
    await monter({}, { sandbox: true })
    await waitFor(() => expect(editeur('Espèces')).toBe(`${DEFAUT_ESPECES.join(',')}|1`))
    expect(screen.queryByText(/n'a pas pu être lu/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'opacité 0,5 : Observations' }))
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toHaveProperty('disabled', false)
  })
})

describe('AC6 : l’écriture', () => {
  it('« Enregistrer » écrit la clé `choropleth_style`, COMPACTÉE, et rien dans la table', async () => {
    const fetchEspion = vi.fn()
    vi.stubGlobal('fetch', fetchEspion)
    await monter({
      choropleth_style: { obs: { ramp_id: 'viridis', fill_opacity: 0.8, outline_color_light: null, outline_color_dark: '#ffffff' } },
    })
    // Story backlog-admin-13c : la barre ne poste que le style, seul modifié.
    fireEvent.click(screen.getByRole('button', { name: 'opacité 0,5 : Observations' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))

    const appel = save.mock.calls.find((c) => (c as unknown[])[0] === 'choropleth_style') as unknown[]
    expect(appel[1]).toEqual({
      // La rampe de bibliothèque repart par son IDENTIFIANT (AC3)…
      obs: { ramp_id: 'viridis', fill_opacity: 0.5, outline_color_light: null, outline_color_dark: '#ffffff' },
      // …le défaut des Espèces, qui n'est pas au catalogue, par ses couleurs.
      species: { ramp: DEFAUT_ESPECES, fill_opacity: 1, outline_color_light: null, outline_color_dark: null },
    })
    // ⛔ Aucun appel réseau direct : plus de `PUT /api/admin/choropleth-config/`.
    expect(fetchEspion).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})

describe('backlog-admin-26, AC8 : l’épaisseur des contours, un bandeau commun', () => {
  const curseur = () => screen.getByRole('slider', { name: 'Épaisseur des contours' }) as HTMLInputElement
  const STYLE_OBS = { obs: { ramp_id: 'viridis', fill_opacity: 0.8, outline_color_light: null, outline_color_dark: null } }

  it('un seul curseur pour toute la carte, AU-DESSUS des éditeurs par analyse', async () => {
    await monter({ choropleth_style: STYLE_OBS })
    expect(screen.getAllByRole('slider', { name: 'Épaisseur des contours' })).toHaveLength(1)
    const editeurObs = screen.getByTestId('editeur-Observations')
    expect(curseur().compareDocumentPosition(editeurObs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('lecture : le cran stocké est affiché ; clé sans champ ⇒ « Normal »', async () => {
    await monter({ choropleth_style: { ...STYLE_OBS, outline_width_factor: 0.5 } })
    expect(curseur().getAttribute('aria-valuetext')).toBe('Fin')
  })

  it('clé absente (shim) ⇒ « Normal », la table ne porte aucune épaisseur', async () => {
    loadStyleCartePublie.mockResolvedValue({})
    await monter({})
    await waitFor(() => expect(curseur().getAttribute('aria-valuetext')).toBe('Normal'))
  })

  it('changer seulement le cran est une modification du style, postée COMPACTÉE avec le facteur', async () => {
    await monter({ choropleth_style: STYLE_OBS })
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
    fireEvent.change(curseur(), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const appel = save.mock.calls.find((c) => (c as unknown[])[0] === 'choropleth_style') as unknown[]
    expect(appel[1]).toEqual({
      ...STYLE_OBS,
      species: { ramp: DEFAUT_ESPECES, fill_opacity: 1, outline_color_light: null, outline_color_dark: null },
      outline_width_factor: 0.5,
    })
  })

  it('le remettre à « Normal » revient à l’état lu : plus rien à enregistrer', async () => {
    await monter({ choropleth_style: STYLE_OBS })
    fireEvent.change(curseur(), { target: { value: '3' } })
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeInTheDocument()
    fireEvent.change(curseur(), { target: { value: '2' } })
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
  })

  it('le facteur arrive en prop dans les éditeurs, pour leur aperçu', async () => {
    await monter({ choropleth_style: { ...STYLE_OBS, outline_width_factor: 1.5 } })
    expect(screen.getByTestId('facteur-Observations').textContent).toBe('1.5')
    expect(screen.getByTestId('facteur-Espèces').textContent).toBe('1.5')
  })
})

describe('backlog-admin-28 / AC5 : l’aperçu reçoit le thème DU TENANT', () => {
  const STYLE_OBS = { obs: { ramp_id: 'viridis', fill_opacity: 0.8, outline_color_light: null, outline_color_dark: null } }

  it('les couleurs de contour du thème chargé arrivent en prop dans les éditeurs', async () => {
    await monter({ choropleth_style: STYLE_OBS, theme: { polygon_color_light: '#8b0000', polygon_color_dark: '#00ffff' } })
    expect(screen.getByTestId('theme-Observations').textContent).toBe('#8b0000|#00ffff')
    expect(screen.getByTestId('theme-Espèces').textContent).toBe('#8b0000|#00ffff')
  })

  it('thème non réglé : les défauts du thème, jamais rien', async () => {
    await monter({ choropleth_style: STYLE_OBS })
    expect(screen.getByTestId('theme-Observations').textContent).toBe('#2d5016|#ffffff')
  })
})
