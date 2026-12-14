// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — PartagePageClient, writer par surface (story 14-5).
 *
 * L'écran `/admin/partage` n'est couvert par AUCUN E2E : ces tests sont sa seule preuve.
 *
 * Ce qu'ils verrouillent :
 *  - AC9  — les 2 surfaces écrivent la MÊME clé `share_config`, en UN SEUL POST.
 *  - AC10 — les lignes territoire-only sont ABSENTES du panneau Espèces (pas grisées : absentes).
 *  - Story backlog-admin-14a (AC10) — `beta_features` est parti sur « Fonctions en test »
 *           (`FonctionsEnTestPanel.test.tsx`) : cet écran n'en garde qu'un renvoi, et ne l'écrit plus.
 *  - Story backlog-admin-10 (AC5, AC9) : l'enregistrement passe par la barre, qui n'apparaît
 *           qu'après une modification ; le brouillon vit au-dessus des onglets Territoires / Espèces.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, within } from '@testing-library/react'

const save = vi.fn(async () => ({ updated_at: new Date('2026-07-16T10:00:00Z') }))
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save,
    // Story backlog-admin-06 : le lot est simulé par des `save` successifs (cf. le helper).
    saveMany: saveManyParSave(save),
    dernierEchec: () => null,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    toast: { visible: false, message: '', isError: false },
    isSaving: () => false,
    // Story BAS-3 (AC13) — le hook expose désormais si le dernier `save` s'est heurté au refus
    // du bac à sable. Faux ici : ces tests décrivent le régime NORMAL (instance authentifiée).
    dernierRefusSandbox: () => false,
  }),
}))

const loadAdminConfig = vi.fn()
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/partage',
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))

import PartagePageClient from '../PartagePageClient'
import { DEFAULT_SHARE_CONFIG } from '@/lib/shareConfig'
import { AdminDraftProvider } from '@/components/admin/AdminDraftProvider'

/** Bascule l'interrupteur d'une ligne du panneau affiché (`ToggleList` du kit, story backlog-admin-13c). */
const basculer = (surface: string, libelle: string) =>
  fireEvent.click(within(panneau(surface)).getByRole('switch', { name: libelle }))

const EMPTY_CONFIG = { config: {}, updatedAt: {} }

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue(EMPTY_CONFIG)
})

const panneau = (surface: string) => screen.getByTestId(`partage-panel-${surface}`)

// ─── AC10 — pas de faux choix côté Espèces ───────────────────────────────────

describe('AC10 — les lignes territoire-only n\'apparaissent pas côté Espèces', () => {
  // 14-12 (AC7) — « Fiche officielle » n'est PLUS dans `OPTION_LABELS` (capacité mise de côté) :
  // elle disparaît des DEUX panneaux, donc plus dans aucune de ces deux listes.
  // « Données » en est sorti avec `backlog-fiche-actions-tete-reglables` (D3) : l'export fiche
  // existe depuis 14-8, la ligne est désormais un vrai choix côté Espèces.
  it.each(['Intégrer sur mon site', 'Options de composition du lien'])(
    '« %s » est ABSENT du panneau Espèces',
    async (label) => {
      // Ces clés n'existent pas dans `share_config.fiche` (§4ter) : afficher leur toggle
      // donnerait à Léa un interrupteur sans effet.
      render(<PartagePageClient surface="fiche" />)
      await screen.findByTestId('partage-panel-fiche')
      expect(within(panneau('fiche')).queryByText(label)).toBeNull()
    }
  )

  it.each(['Intégrer sur mon site', 'Options de composition du lien', 'Données'])(
    '« %s » est bien PRÉSENT côté Territoires',
    async (label) => {
      render(<PartagePageClient surface="territoire" />)
      await screen.findByTestId('partage-panel-territoire')
      expect(within(panneau('territoire')).getByText(label)).toBeDefined()
    }
  )

  // 14-12 (AC7) — la case « Fiche officielle » n'apparaît plus dans le panneau territoire.
  it('« Fiche officielle » est ABSENT du panneau Territoires (capacité retirée)', async () => {
    render(<PartagePageClient surface="territoire" />)
    await screen.findByTestId('partage-panel-territoire')
    expect(within(panneau('territoire')).queryByText('Fiche officielle')).toBeNull()
  })

  it('« Mode présentation » n\'est PAS dans le panneau de surface — c\'est une ligne beta (D8)', async () => {
    render(<PartagePageClient surface="territoire" />)
    await screen.findByTestId('partage-panel-territoire')
    expect(within(panneau('territoire')).queryByText('Mode présentation')).toBeNull()
  })
})

// ─── backlog-admin-14a (AC10) — un renvoi, jamais un second écrivain ─────────

describe('backlog-admin-14a / AC10 — `beta_features` vit sur « Fonctions en test »', () => {
  it.each(['territoire', 'fiche'] as const)('surface %s : aucun interrupteur beta, un renvoi avec lien', async (surface) => {
    render(<PartagePageClient surface={surface} />)
    await screen.findByTestId(`partage-panel-${surface}`)
    for (const label of ['PDF', 'Fiche synthèse', 'Mode présentation']) {
      expect(screen.queryByText(label)).toBeNull()
    }
    const renvoi = screen.getByTestId('partage-renvoi-beta')
    expect(renvoi.textContent).toContain('Le PDF, la fiche synthèse et la présentation se règlent dans Fonctions en test')
    expect(within(renvoi).getByRole('link', { name: 'Fonctions en test' })).toHaveAttribute('href', '/admin/fonctions-en-test')
  })

  it('l’enregistrement ne poste QUE `share_config`, jamais `beta_features`', async () => {
    render(<PartagePageClient surface="territoire" />)
    await screen.findByTestId('partage-panel-territoire')
    basculer('territoire', 'QR Code')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())
    expect(save.mock.calls.map((c) => c[0])).toEqual(['share_config'])
  })
})

// ─── AC9 / AC12 — ce qui est écrit, et par quel geste ────────────────────────

describe('AC9 — une seule clé de composition', () => {
  it('backlog-admin-10 : sans modification, ni barre ni « Enregistrer »', async () => {
    render(<PartagePageClient surface="fiche" />)
    await screen.findByTestId('partage-panel-fiche')
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
  })

  it('AC9 — un seul POST `share_config`, portant la clé ENTIÈRE (les 2 surfaces)', async () => {
    render(<PartagePageClient surface="fiche" />)
    await screen.findByTestId('partage-panel-fiche')
    basculer('fiche', 'QR Code')

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())

    const shareCalls = save.mock.calls.filter((c) => c[0] === 'share_config')
    expect(shareCalls).toHaveLength(1)
    // La clé écrite porte les DEUX surfaces : régler les fiches ne doit pas amputer le territoire.
    expect(shareCalls[0][1]).toHaveProperty('territoire')
    expect(shareCalls[0][1]).toHaveProperty('fiche')
  })

  it('AC9 — toggler un onglet ne mute QUE le panneau de la surface affichée', async () => {
    render(<PartagePageClient surface="fiche" />)
    await screen.findByTestId('partage-panel-fiche')

    basculer('fiche', 'Partager : l’essentiel')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())

    const écrit = save.mock.calls.find((c) => c[0] === 'share_config')![1] as typeof DEFAULT_SHARE_CONFIG
    expect(écrit.fiche.tabs).not.toContain('partager')
    // Le territoire est intact — les surfaces sont étanches (INV-C).
    expect(écrit.territoire).toEqual(DEFAULT_SHARE_CONFIG.territoire)
  })
})

// ─── backlog-admin-10 (AC5) : le brouillon vit au-dessus des onglets ─────────

describe('backlog-admin-10 / AC5 : une modification survit au changement d’onglet', () => {
  it('Territoires → Espèces → Territoires : la modification est là, la barre compte les deux onglets', async () => {
    // Le provider est celui du layout : il ne se remonte pas quand l'onglet change.
    const arbre = (surface: 'territoire' | 'fiche') => (
      <AdminDraftProvider>
        <PartagePageClient key={surface} surface={surface} />
      </AdminDraftProvider>
    )
    // ⚠️ `key={surface}` REMONTE le panneau à chaque onglet : le pire cas, celui où l'état de
    // l'écran serait perdu sans le brouillon.
    const { rerender } = render(arbre('territoire'))
    await screen.findByTestId('partage-panel-territoire')
    basculer('territoire', 'QR Code')
    expect(screen.getByRole('status')).toHaveTextContent('1 modification non enregistrée')

    rerender(arbre('fiche'))
    await screen.findByTestId('partage-panel-fiche')
    basculer('fiche', 'Réseaux sociaux & email')
    expect(screen.getByRole('status')).toHaveTextContent('2 modifications non enregistrées')

    rerender(arbre('territoire'))
    await screen.findByTestId('partage-panel-territoire')
    // La piste de « QR Code » territoire est toujours éteinte (le défaut l'allume).
    expect(within(panneau('territoire')).getByRole('switch', { name: 'QR Code' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('status')).toHaveTextContent('2 modifications non enregistrées')

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const écrit = save.mock.calls[0][1] as typeof DEFAULT_SHARE_CONFIG
    expect(écrit.territoire.options.partager).not.toContain('qrcode')
    expect(écrit.fiche.options.partager).not.toContain('social')
  })

  it('« Annuler » ramène les deux onglets à la configuration lue', async () => {
    render(<AdminDraftProvider><PartagePageClient surface="territoire" /></AdminDraftProvider>)
    await screen.findByTestId('partage-panel-territoire')
    basculer('territoire', 'QR Code')
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
    expect(save).not.toHaveBeenCalled()
  })
})

// ─── Composition : présence = autorisé ───────────────────────────────────────

describe('la composition est un ENSEMBLE de présences, pas des booléens', () => {
  it('retirer puis remettre un onglet le replace à son rang canonique (pas en queue)', async () => {
    render(<PartagePageClient surface="territoire" />)
    await screen.findByTestId('partage-panel-territoire')

    // Une autre modification, pour que la barre existe : retirer puis remettre un onglet ne
    // modifie rien à lui seul (backlog-admin-10, la barre disparaît).
    basculer('territoire', 'QR Code')
    basculer('territoire', 'Partager : l’essentiel') // retire
    basculer('territoire', 'Partager : l’essentiel') // remet
    expect(screen.getByRole('status')).toHaveTextContent('1 modification non enregistrée')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())

    const écrit = save.mock.calls.find((c) => c[0] === 'share_config')![1] as typeof DEFAULT_SHARE_CONFIG
    expect(écrit.territoire.tabs).toEqual(DEFAULT_SHARE_CONFIG.territoire.tabs)
  })

  it('part des DÉFAUTS quand la DB ne porte que le legacy — et ne réécrit jamais `share_menu`', async () => {
    // Le writer produit toujours la clé cible : sa 1ʳᵉ sauvegarde bascule l'instance sur
    // `share_config`. `share_menu` pourrit en base, jamais DROP, jamais réécrit.
    loadAdminConfig.mockResolvedValue({
      config: {
        share_menu: {
          tabs: { partage: true, lien: false, pdf: true, fiche: true, donnees: false },
          partage_options: { qrcode: true, social: true, fiche_officielle: true, presenter: true, integrer: true },
        },
      },
      updatedAt: {},
    })
    render(<PartagePageClient surface="territoire" />)
    await screen.findByTestId('partage-panel-territoire')

    basculer('territoire', 'QR Code')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())

    expect(save.mock.calls.find((c) => c[0] === 'share_menu')).toBeUndefined()
    // Les DÉFAUTS, au seul geste près : jamais la composition legacy.
    const attendu = {
      ...DEFAULT_SHARE_CONFIG,
      territoire: {
        ...DEFAULT_SHARE_CONFIG.territoire,
        options: { partager: DEFAULT_SHARE_CONFIG.territoire.options.partager.filter((x) => x !== 'qrcode') },
      },
    }
    expect(save.mock.calls.find((c) => c[0] === 'share_config')![1]).toEqual(attendu)
  })
})

// ─── backlog-fiche-actions-tete-reglables : les boutons de l'en-tête des fiches ─

describe('boutons de l’en-tête des fiches (backlog-fiche-actions-tete-reglables)', () => {
  const TITRE = 'Boutons de l’en-tête des fiches'
  const AVERTISSEMENT = 'Le bouton Télécharger ne s’affiche pas tant que l’onglet Données est désactivé.'
  const ecrit = () => save.mock.calls.find((c) => c[0] === 'share_config')![1] as typeof DEFAULT_SHARE_CONFIG

  it('AC9 : l’onglet Espèces affiche la carte, ses trois interrupteurs et leurs aides', async () => {
    render(<PartagePageClient surface="fiche" />)
    await screen.findByTestId('partage-panel-fiche')
    const p = panneau('fiche')
    expect(within(p).getByText(TITRE)).toBeDefined()
    expect(within(p).getByText(
      'Masquer un bouton ne retire pas l’onglet correspondant de la fenêtre de partage. Les trois boutons masqués, l’en-tête n’affiche plus de cadre d’actions.',
    )).toBeDefined()
    for (const [libelle, aide] of [
      ['Télécharger', 'Ouvre la fenêtre de partage sur l’onglet Données.'],
      ['Partager', 'Ouvre la fenêtre de partage.'],
      ['Lien', 'Copie l’adresse de la fiche, filtres compris.'],
    ]) {
      expect(within(p).getByRole('switch', { name: libelle })).toBeDefined()
      expect(within(p).getByText(aide)).toBeDefined()
    }
  })

  it('AC9 : la carte est placée avant « Onglets du modal… »', async () => {
    render(<PartagePageClient surface="fiche" />)
    await screen.findByTestId('partage-panel-fiche')
    const boutons = within(panneau('fiche')).getByText(TITRE)
    const onglets = within(panneau('fiche')).getByText('Onglets du modal des fiches espèces et taxons')
    expect(boutons.compareDocumentPosition(onglets) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('AC9 : l’onglet Territoires n’affiche pas cette carte', async () => {
    render(<PartagePageClient surface="territoire" />)
    await screen.findByTestId('partage-panel-territoire')
    expect(within(panneau('territoire')).queryByText(TITRE)).toBeNull()
  })

  it('AC10 : « Données » apparaît dans les onglets de la fenêtre de partage des fiches', async () => {
    render(<PartagePageClient surface="fiche" />)
    await screen.findByTestId('partage-panel-fiche')
    expect(within(panneau('fiche')).getByRole('switch', { name: 'Données' })).toBeDefined()
  })

  it('AC11 : Télécharger actif et Données inactif ⇒ avertissement, qui disparaît dès qu’une condition change', async () => {
    render(<PartagePageClient surface="fiche" />)
    await screen.findByTestId('partage-panel-fiche')
    expect(screen.queryByText(AVERTISSEMENT)).toBeNull()
    basculer('fiche', 'Données')
    expect(screen.getByText(AVERTISSEMENT)).toBeDefined()
    basculer('fiche', 'Télécharger')
    expect(screen.queryByText(AVERTISSEMENT)).toBeNull()
    basculer('fiche', 'Télécharger')
    expect(screen.getByText(AVERTISSEMENT)).toBeDefined()
    basculer('fiche', 'Données')
    expect(screen.queryByText(AVERTISSEMENT)).toBeNull()
  })

  it('AC12 : un POST share_config, territoire intact, fiche.boutons dans l’ordre FICHE_BOUTON_IDS', async () => {
    render(<PartagePageClient surface="fiche" />)
    await screen.findByTestId('partage-panel-fiche')
    // Instance sans champ `boutons` (défauts) : les trois interrupteurs ouvrent actifs.
    for (const libelle of ['Télécharger', 'Partager', 'Lien']) {
      expect(within(panneau('fiche')).getByRole('switch', { name: libelle })).toHaveAttribute('aria-checked', 'true')
    }
    basculer('fiche', 'Partager')
    basculer('fiche', 'Lien')
    basculer('fiche', 'Partager')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())

    expect(save.mock.calls.filter((c) => c[0] === 'share_config')).toHaveLength(1)
    expect(ecrit().territoire).toEqual(DEFAULT_SHARE_CONFIG.territoire)
    expect(ecrit().fiche.boutons).toEqual(['telecharger', 'partager'])
    // Les autres champs de la surface fiche ne bougent pas.
    expect(ecrit().fiche.tabs).toEqual(DEFAULT_SHARE_CONFIG.fiche.tabs)
  })

  it('AC12 : une share_config lue SANS boutons ouvre la carte avec les trois actifs ; le premier clic écrit le tableau complet moins l’id', async () => {
    const { boutons: _omis, ...ficheSansBoutons } = DEFAULT_SHARE_CONFIG.fiche
    loadAdminConfig.mockResolvedValue({
      config: { share_config: { territoire: DEFAULT_SHARE_CONFIG.territoire, fiche: ficheSansBoutons } },
      updatedAt: {},
    })
    render(<PartagePageClient surface="fiche" />)
    await screen.findByTestId('partage-panel-fiche')
    for (const libelle of ['Télécharger', 'Partager', 'Lien']) {
      expect(within(panneau('fiche')).getByRole('switch', { name: libelle })).toHaveAttribute('aria-checked', 'true')
    }
    basculer('fiche', 'Télécharger')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())
    expect(ecrit().fiche.boutons).toEqual(['partager', 'lien'])
  })

  it('AC12 : les trois retirés s’écrivent [] (jamais réparé)', async () => {
    render(<PartagePageClient surface="fiche" />)
    await screen.findByTestId('partage-panel-fiche')
    for (const libelle of ['Télécharger', 'Partager', 'Lien']) basculer('fiche', libelle)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())
    expect(ecrit().fiche.boutons).toEqual([])
  })
})
