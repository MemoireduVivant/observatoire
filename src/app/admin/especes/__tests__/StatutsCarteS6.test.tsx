// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — statuts de conservation, moitié `carte` (pastille, Liste rouge privilégiée), page
 * « Espèces › Page Espèces » (story `backlog-statuts-s6` ; découpage de la story backlog-admin-14a).
 *
 * ⛔ AC8 de 14a : cette page n'écrit que la moitié `carte`, la moitié `fiche` repart telle que la
 * base la porte. La moitié `fiche` est testée avec `FicheEspecePanel` (`fiche/__tests__`).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, within, act } from '@testing-library/react'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))
vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DragOverlay: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  closestCenter: vi.fn(),
  PointerSensor: vi.fn(),
  KeyboardSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn(() => []),
}))
vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  verticalListSortingStrategy: vi.fn(),
  useSortable: () => ({
    attributes: {}, listeners: {}, setNodeRef: vi.fn(), transform: null, transition: '', isDragging: false,
  }),
  arrayMove: vi.fn((arr) => arr),
  sortableKeyboardCoordinates: vi.fn(),
}))
vi.mock('@dnd-kit/utilities', () => ({ CSS: { Transform: { toString: () => '' } } }))

const save = vi.fn(async () => ({ updated_at: new Date('2026-08-05T10:00:00Z') }))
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
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))

import { PageEspecesPanel } from '../PageEspecesPanel'
import type { InventaireStatuts } from '@/lib/statutsConfig'

/** Inventaire mesuré sur une base réelle le 2026-08-05 (sonde `spike_statuts_s6_config.ts`). */
const INVENTAIRE: InventaireStatuts = {
  listes: [
    { cle: 'LRN|TERFXFR', libelle: 'Liste rouge nationale', niveauAdmin: 'Territoire', nbTaxons: 1483, nbExclusifs: 527 },
    { cle: 'LRR|INSEER32', libelle: 'Liste rouge régionale', niveauAdmin: 'Région', nbTaxons: 640, nbExclusifs: 34 },
    { cle: 'LRR|INSEER22', libelle: 'Liste rouge régionale', niveauAdmin: 'Ancienne région', nbTaxons: 437, nbExclusifs: 12 },
  ],
  familles: [
    { cle: 'Liste rouge', libelle: 'Liste rouge', niveauAdmin: null, nbTaxons: 2415, nbExclusifs: 1703 },
    { cle: 'Protection', libelle: 'Protection', niveauAdmin: null, nbTaxons: 1908, nbExclusifs: 1 },
  ],
  nbTaxonsAvecBloc: 2641,
}

const config = (statuts?: unknown) => ({
  config: {
    features: {},
    filters_config: [],
    filters_config_arbre: [],
    filters_config_fiche: [],
    ...(statuts === undefined ? {} : { statuts_config: statuts }),
  },
  updatedAt: {},
})

async function rendre(statuts?: unknown) {
  loadAdminConfig.mockResolvedValue(config(statuts))
  render(<PageEspecesPanel inventaireStatuts={INVENTAIRE} />)
  await screen.findByTestId('statuts-especes-config')
  // ⚠️ La section apparaît AVANT que l'effet de chargement n'ait appliqué la base : sans ce vidage,
  // un clic immédiat pouvait être écrasé par l'effet (course mesurée, intermittente).
  await act(async () => {})
}

// Story backlog-admin-13c : « Enregistrer » est celui de la barre, la pastille un interrupteur.
const enregistrer = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
const pastille = () => screen.getByRole('switch', { name: /Pastille Liste rouge/ })
const payloadStatuts = () => save.mock.calls.find((c) => c[0] === 'statuts_config')?.[1]

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
})

describe('la moitié `carte` : la pastille et la Liste rouge privilégiée', () => {
  it('instance vierge : la pastille est cochée, aucune liste préférée', async () => {
    await rendre(undefined)
    expect(pastille()).toHaveAttribute('aria-checked', 'true')
    expect((screen.getByRole('combobox', { name: /Liste rouge privilégiée/ }) as HTMLSelectElement).value).toBe('')
  })

  it('aucune case de la moitié `fiche` sur cette page (backlog-admin-14a, AC8)', async () => {
    await rendre(undefined)
    // Story backlog-admin-13c : la carte « Composition » porte deux interrupteurs (À propos,
    // pastille) ; aucune case ni aucun interrupteur de la moitié `fiche`.
    expect(within(screen.getByTestId('composition-especes-toggles')).getAllByRole('switch')).toHaveLength(2)
    expect(screen.queryByRole('checkbox', { name: /^Protection/ })).toBeNull()
    expect(screen.queryByRole('switch', { name: /^Protection/ })).toBeNull()
  })

  it('⛔ AC8 — décocher la pastille poste la moitié `carte` ; la moitié `fiche` repart TELLE QU’EN BASE', async () => {
    await rendre({ fiche: { listes_masquees: ['LRR|INSEER22'] } })
    fireEvent.click(pastille())
    enregistrer()
    await vi.waitFor(() => expect(payloadStatuts()).toBeDefined())
    // Absences préservées : ni `familles_masquees` ni `liste_preferee` matérialisés à `[]`/`null`
    // au-delà de ce que l'écran a réglé (le `pilule` et la préférence affichée).
    expect(payloadStatuts()).toEqual({
      carte: { pilule: false, liste_preferee: null },
      fiche: { listes_masquees: ['LRR|INSEER22'] },
    })
  })

  it('⚠️ n’écrit RIEN quand rien n’a bougé (le « Modifié le… » ne doit pas mentir)', async () => {
    await rendre({ carte: { pilule: false } })
    // Story backlog-admin-13c : sans modification, pas de barre ; un aller-retour n'en compte aucune.
    expect(screen.queryByTestId('save-bar')).toBeNull()
    fireEvent.click(pastille())
    expect(screen.getByTestId('save-bar')).toBeInTheDocument()
    fireEvent.click(pastille())
    expect(screen.queryByTestId('save-bar')).toBeNull()
    expect(save).not.toHaveBeenCalled()
  })

  it('choisir puis retirer une Liste rouge privilégiée ne compte rien (même rendu résolu)', async () => {
    await rendre(undefined)
    const select = screen.getByRole('combobox', { name: /Liste rouge privilégiée/ })
    fireEvent.change(select, { target: { value: 'LRR|INSEER32' } })
    expect(screen.getByTestId('save-bar')).toBeInTheDocument()
    fireEvent.change(select, { target: { value: '' } })
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})

describe('avertissements', () => {
  it('AC8 — une liste préférée ET masquée est signalée, sans être réparée', async () => {
    await rendre({
      carte: { liste_preferee: 'LRR|INSEER32' },
      fiche: { listes_masquees: ['LRR|INSEER32'] },
    })
    // ⚠️ Matcher par FONCTION : les entités `&apos;` du JSX découpent le paragraphe en
    // plusieurs nœuds texte, et le matcher par défaut compare nœud par nœud.
    // Matcher par FONCTION borné aux `<p>` : les entités `&apos;` du JSX découpent le
    // paragraphe en plusieurs nœuds texte (le matcher par défaut compare nœud par nœud), et
    // les ancêtres du paragraphe contiennent eux aussi le texte.
    // ⚠️ L'avertissement disait « la préférence ne s'applique pas tant qu'elle l'est ». Reformulé
    // le 2026-08-06 en « la PASTILLE ne la cite pas » : depuis le retrait du badge consolidé de la
    // fiche espèce, la pastille des cards est la seule surface que la préférence oriente. Ce que
    // l'AC8 tient est INCHANGÉ — l'incohérence est SIGNALÉE et jamais réparée ; seul le nom de la
    // surface concernée a cessé d'être faux.
    // Story backlog-admin-13c : l'avertissement est une `AdminNotice`, lue par son conteneur.
    await vi.waitFor(() =>
      expect(screen.getByTestId('statuts-preferee-masquee').textContent).toContain('la pastille ne la cite pas')
    )
    // backlog-admin-14a (AC8) : l'avertissement reste sur cette page, avec un lien vers la page
    // qui porte le masque.
    expect(within(screen.getByTestId('statuts-preferee-masquee')).getByRole('link', { name: 'Fiche espèce et taxon' }))
      .toHaveAttribute('href', '/admin/especes/fiche')
    // ⛔ L'état incohérent reste tel quel en base : aucune réparation à l'écriture.
    fireEvent.click(pastille())
    enregistrer()
    await vi.waitFor(() => expect(payloadStatuts()).toBeDefined())
    expect(payloadStatuts()).toMatchObject({
      carte: { liste_preferee: 'LRR|INSEER32' },
      fiche: { listes_masquees: ['LRR|INSEER32'] },
    })
  })
})

describe('corrections de revue adverse (2026-08-05)', () => {
  it('AC7 — une préférence ORPHELINE reste visible, sélectionnée et signalée', async () => {
    // Sans son option de repli, le `<select>` sortait de ses valeurs (`selectedIndex = -1`) :
    // le champ paraissait vide alors que la préférence continuait de déplacer le verdict sur
    // tout le site, et l'admin ne pouvait ni la lire ni la retirer.
    await rendre({ carte: { liste_preferee: 'LRW|WALLONIE' } })
    const select = () =>
      screen.getByRole('combobox', { name: /Liste rouge privilégiée/ }) as HTMLSelectElement
    await vi.waitFor(() => expect(select().value).toBe('LRW|WALLONIE'))
    expect(select().selectedIndex).toBeGreaterThanOrEqual(0)
    expect(await screen.findByTestId('statuts-preferee-orpheline')).toBeTruthy()
  })

  it("un enregistrement REFUSÉ ne rend pas le clic suivant silencieux", async () => {
    // ⚠️ `save()` ne throw jamais : il rend `null` et affiche un toast rouge. La référence
    // d'empreinte avançait quand même, de sorte que le 2ᵉ clic n'émettait plus aucun POST —
    // toast VERT, réglage perdu, aucune trace.
    await rendre(undefined)
    // ⚠️ Le refus doit viser CETTE clé : `enregistrer()` déclenche plusieurs `save()`, et un
    // `mockResolvedValueOnce` serait consommé par le premier venu (`filters_config_arbre`).
    save.mockImplementation(async (key: unknown) =>
      key === 'statuts_config' ? null : { updated_at: new Date('2026-08-05T10:00:00Z') }
    )
    fireEvent.click(pastille())
    enregistrer()
    await vi.waitFor(() => expect(payloadStatuts()).toBeDefined())

    save.mockClear()
    // Story backlog-admin-13c : l'échec garde le brouillon, la barre reste ; on attend la fin du vol
    // (« Enregistrement… » redevient « Enregistrer »).
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() =>
      expect(payloadStatuts(), 'le second essai doit reposter, pas se taire').toBeDefined()
    )
    save.mockReset()
    save.mockResolvedValue({ updated_at: new Date('2026-08-05T10:00:00Z') })
  })
})
