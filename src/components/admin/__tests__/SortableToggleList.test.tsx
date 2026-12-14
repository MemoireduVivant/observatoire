// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — src/components/admin/SortableToggleList.tsx
 *
 * Story backlog-cleanup-a11y-residuel AC2 — overlay drag clone non Tab-focusable.
 *
 * Le clone DragOverlay rendu pendant un drag actif ne reçoit pas les
 * `attributes` injectés par dnd-kit (tabIndex={0}, role="button"). Sans
 * intervention le drag handle clone garde son tabIndex par défaut (0) et
 * dupliquerait l'original dans le tab order. On force `tabIndex={-1}` quand
 * `overlay=true`.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DragOverlay: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  closestCenter: vi.fn(),
  // backlog-filtres-territoire-sections-avancees : mode 2 sections (T5).
  closestCorners: vi.fn(),
  useDroppable: vi.fn(() => ({ setNodeRef: vi.fn(), isOver: false })),
  PointerSensor: vi.fn(),
  KeyboardSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn(() => []),
}))

vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  verticalListSortingStrategy: vi.fn(),
  useSortable: () => ({
    attributes: { tabIndex: 0, role: 'button' },
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    transition: '',
    isDragging: false,
  }),
  arrayMove: vi.fn((arr) => arr),
  sortableKeyboardCoordinates: vi.fn(),
}))

vi.mock('@dnd-kit/utilities', () => ({
  CSS: { Transform: { toString: () => '' } },
}))

// Story backlog-admin-parite-personnaliser-axes : le registre territoire n'est plus vide —
// deux entrées suffisent à couvrir les deux branches de `showAxes` DANS LES DEUX MONDES :
//  - `phenologie` (clé PROMUE en fiche, défaut territoire AVEC axes) → axes affichés côté
//    fiche, et son placeholder prouve l'héritage territoire (AC6) ;
//  - `sansAxes` (défaut SANS axes) → `showAxes === false` côté TERRITOIRE, seul moyen
//    d'éprouver « payload à 2 clés quel que soit le monde » (AC4/D4) — un registre vide
//    rendrait `defaultInfo === null` et donc `showAxes` toujours vrai en territoire.
vi.mock('@/lib/statsRegistry', () => ({
  STATS_REGISTRY: [
    {
      key: 'phenologie',
      title: 'Phénologie',
      kind: 'chart',
      category: 'phenologie',
      defaultVisible: true,
      info: {
        axes: { x: 'Mois', y: "Nombre d'observations" },
        method: 'Méthode territoire phéno',
        insight: 'Intérêt territoire phéno',
      },
    },
    {
      key: 'sansAxes',
      title: 'Stat sans axes',
      kind: 'chart',
      category: 'taxonomie',
      defaultVisible: true,
      info: { method: 'Méthode territoire', insight: 'Intérêt territoire' },
    },
  ],
}))

// Story backlog-admin-parite-personnaliser-icone-titre : le registre d'icônes n'est plus
// vide. Un `{}` rendait une grille de ZÉRO pastille — toute assertion sur le sélecteur
// d'icône y aurait été vide de sens (0 === 0). Trois entrées suffisent : `Calendar` sert de
// défaut registre (état « hérité »), `Bird` d'override, `Gauge` de témoin non impliqué.
vi.mock('@/lib/statIconRegistry', () => ({
  STAT_ICON_REGISTRY: {
    Calendar: () => <span data-testid="icon-Calendar" />,
    Bird: () => <span data-testid="icon-Bird" />,
    Gauge: () => <span data-testid="icon-Gauge" />,
  },
}))

// Le reste de `lucide-react` est le vrai : `SortableToggleList` importe `EnConstruction`, qui tire
// tout le registre de navigation de l'admin et ses icônes (commit 4364ebfc, 2026-10-31).
vi.mock('lucide-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('lucide-react')>()),
  GripVertical: () => <span data-testid="grip" />,
  ChevronRight: () => <span data-testid="chevron" />,
  ArrowUpDown: () => <span data-testid="arrow-up-down" />,
  Info: () => <span data-testid="info-icon" />,
  // Story backlog-admin-11 : œil de la colonne « Par défaut », icônes d'`AdminNotice`.
  Eye: () => <span data-testid="eye-icon" />,
  TriangleAlert: () => <span data-testid="triangle-alert-icon" />,
  CircleX: () => <span data-testid="circle-x-icon" />,
  CircleCheck: () => <span data-testid="circle-check-icon" />,
}))

import {
  SortableRow,
  SortableToggleList,
  ADMIN_ICON_WHITELIST,
  reindexBySection,
  axesExplicationAffiches,
  type SortableItem,
} from '../SortableToggleList'
import type { FicheContext } from '@/lib/fiches/types'
import type { StatInfoOverride } from '@/lib/statInfoTypes'

const baseProps = {
  item: {
    key: 'redListBar',
    label: 'Liste rouge',
    enabled: true,
    order: 0,
  },
  items: [
    {
      key: 'redListBar',
      label: 'Liste rouge',
      enabled: true,
      order: 0,
    },
  ],
  onChange: vi.fn(),
  showVisibleByDefault: false,
  showDisponibilite: false,
  showAccordion: false,
  expanded: false,
  onToggleExpand: vi.fn(),
}

describe('SortableRow — story 18-22 : « Visible par défaut » PAR CONTEXTE (path fiche)', () => {
  const ficheItem = {
    key: 'radialBarPheno',
    label: 'Phénologie cadran',
    enabled: true,
    order: 0,
    availableContexts: ['espece', 'taxon'] as FicheContext[],
    disponibilite: 'both' as const,
    visibleByDefaultCtx: 'taxon' as const,
  }
  const ficheProps = {
    ...baseProps,
    item: ficheItem,
    items: [ficheItem],
    showVisibleByDefault: true,
    showDisponibilite: true,
  }

  it('disponibilité "both" → 2 toggles défaut (espèce + taxon), état reflète l\'enum', () => {
    render(<SortableRow {...ficheProps} />)
    const esp = screen.getByRole('checkbox', { name: /Visible par défaut sur la fiche espèce pour Phénologie cadran/i }) as HTMLInputElement
    const tax = screen.getByRole('checkbox', { name: /Visible par défaut sur la fiche taxon pour Phénologie cadran/i }) as HTMLInputElement
    expect(esp.checked).toBe(false) // enum 'taxon' → espèce OFF
    expect(tax.checked).toBe(true)  // taxon ON
  })

  it('cocher espèce sur un enum "taxon" → onChange avec "both"', () => {
    const onChange = vi.fn()
    render(<SortableRow {...ficheProps} onChange={onChange} />)
    fireEvent.click(screen.getByRole('checkbox', { name: /fiche espèce/i }))
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ key: 'radialBarPheno', visibleByDefaultCtx: 'both' }),
    ])
  })

  it('disponibilité "taxon" (taxon-only) → SEUL le toggle taxon est rendu', () => {
    const taxonOnly = { ...ficheItem, key: 'listesRouges', label: 'Listes rouges', availableContexts: ['taxon'] as FicheContext[], disponibilite: 'taxon' as const }
    render(<SortableRow {...ficheProps} item={taxonOnly} items={[taxonOnly]} />)
    expect(screen.queryByRole('checkbox', { name: /fiche espèce/i })).toBeNull()
    expect(screen.getByRole('checkbox', { name: /fiche taxon/i })).toBeTruthy()
  })

  it('path TERRITOIRE (showDisponibilite=false) → toggle booléen UNIQUE, pas de toggles par contexte (ISO)', () => {
    const territoireItem = { key: 'groupes', label: 'Groupes', enabled: true, order: 0, visible_by_default: true }
    render(
      <SortableRow
        {...baseProps}
        item={territoireItem}
        items={[territoireItem]}
        showVisibleByDefault
        showDisponibilite={false}
      />,
    )
    // aucun toggle « fiche espèce/taxon »
    expect(screen.queryByRole('checkbox', { name: /fiche espèce|fiche taxon/i })).toBeNull()
    // le toggle booléen unique est bien présent (title « Visible par défaut »)
    expect(screen.getByTitle('Visible par défaut')).toBeTruthy()
  })
})

describe('SortableRow — AC2 overlay drag handle non Tab-focusable', () => {
  it('overlay=true → tabIndex du drag handle = -1 (le clone n\'apparaît pas dans le tab order)', () => {
    render(<SortableRow {...baseProps} overlay />)
    const handle = screen.getByRole('button', { name: /Réordonner Liste rouge/i })
    expect(handle.getAttribute('tabindex')).toBe('-1')
  })

  it('overlay=false (cas nominal) → tabIndex injecté par dnd-kit attributes (= 0 dans le mock)', () => {
    render(<SortableRow {...baseProps} overlay={false} />)
    const handle = screen.getByRole('button', { name: /Réordonner Liste rouge/i })
    // useSortable mock exporte tabIndex: 0 via attributes
    expect(handle.getAttribute('tabindex')).toBe('0')
  })
})

describe('SortableRow — story seuil-rang (AC6) : dropdown dès/jusqu’à + icône ⇅', () => {
  const taxonItem = {
    key: 'phenologie',
    label: 'Phénologie',
    enabled: true,
    order: 0,
    availableContexts: ['espece', 'taxon'] as FicheContext[],
    disponibilite: 'both' as const,
  }
  const taxonProps = {
    ...baseProps,
    item: taxonItem,
    items: [taxonItem],
    showDisponibilite: true,
  }

  it('visu taxon-capable (path fiche) → dropdown seuil rendu, libellé "dès :" par défaut', () => {
    render(<SortableRow {...taxonProps} />)
    const select = screen.getByRole('combobox', { name: /Seuil de rang d’affichage de Phénologie/i })
    expect(select).toBeTruthy()
    // 5 rangs + « Tous rangs » = 6 options
    expect((select as HTMLSelectElement).options.length).toBe(6)
    expect(screen.getByText('dès :')).toBeTruthy()
  })

  it('AUCUN seuil posé → icône ⇅ ABSENTE', () => {
    render(<SortableRow {...taxonProps} />)
    expect(screen.queryByLabelText(/Inverser le sens du seuil de rang/i)).toBeNull()
  })

  it('seuil posé → icône ⇅ PRÉSENTE', () => {
    const withSeuil = { ...taxonItem, minRang: 'ordre' as const }
    render(<SortableRow {...taxonProps} item={withSeuil} items={[withSeuil]} />)
    expect(screen.getByLabelText(/Inverser le sens du seuil de rang/i)).toBeTruthy()
  })

  it('⇅ bascule le sens ET le libellé : "haut" → "bas" (dès: ↔ jusqu’à:)', () => {
    const onChange = vi.fn()
    const withSeuil = { ...taxonItem, minRang: 'ordre' as const, minRangSens: 'haut' as const }
    render(<SortableRow {...taxonProps} item={withSeuil} items={[withSeuil]} onChange={onChange} />)
    expect(screen.getByText('dès :')).toBeTruthy()
    fireEvent.click(screen.getByLabelText(/Inverser le sens du seuil de rang/i))
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ key: 'phenologie', minRangSens: 'bas' }),
    ])
  })

  it('sens "bas" → libellé "jusqu’à :"', () => {
    const bas = { ...taxonItem, minRang: 'ordre' as const, minRangSens: 'bas' as const }
    render(<SortableRow {...taxonProps} item={bas} items={[bas]} />)
    expect(screen.getByText('jusqu’à :')).toBeTruthy()
  })

  it('choisir un rang → onChange avec minRang + sens "haut" par défaut', () => {
    const onChange = vi.fn()
    render(<SortableRow {...taxonProps} onChange={onChange} />)
    fireEvent.change(screen.getByRole('combobox', { name: /Seuil de rang/i }), {
      target: { value: 'ordre' },
    })
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ key: 'phenologie', minRang: 'ordre', minRangSens: 'haut' }),
    ])
  })

  it('visu ESPÈCE-ONLY → AUCUN contrôle de rang (le seuil n’a de sens que sur taxon)', () => {
    const especeOnly = {
      ...taxonItem,
      key: 'fiche.statutsDetail',
      label: 'Détail des statuts',
      availableContexts: ['espece'] as FicheContext[],
      disponibilite: 'espece' as const,
    }
    render(<SortableRow {...taxonProps} item={especeOnly} items={[especeOnly]} />)
    expect(screen.queryByRole('combobox', { name: /Seuil de rang/i })).toBeNull()
  })

  it('path TERRITOIRE (showDisponibilite=false) → AUCUN contrôle de rang', () => {
    render(<SortableRow {...taxonProps} showDisponibilite={false} />)
    expect(screen.queryByRole('combobox', { name: /Seuil de rang/i })).toBeNull()
  })
})

describe('SortableRow — story 19-17 : édition info world-aware (contexte fiche)', () => {
  const ficheItem = { key: 'fiche.kpi', label: 'Chiffres clés', enabled: true, order: 0 }
  const ficheProps = {
    ...baseProps,
    item: ficheItem,
    items: [ficheItem],
    showAccordion: true,
    // Panneau déplié, comme un admin qui l'ouvre : replié, il n'est plus monté
    // (story backlog-admin-accordeons-montage-paresseux).
    expanded: true,
    world: 'fiche' as const,
    onInfoChange: vi.fn(),
  }

  it('gate levé (AC5) : bouton dépliant rendu en contexte fiche', () => {
    render(<SortableRow {...ficheProps} expanded={false} />)
    expect(
      screen.getByRole('button', { name: /Personnaliser Chiffres clés/i }),
    ).toBeTruthy()
  })

  it('`fiche.kpi` (défaut SANS axes) : Méthode + Intérêt, aucun axe — D5, pas le monde', () => {
    render(<SortableRow {...ficheProps} />)
    expect(screen.getByText('Méthode de calcul')).toBeTruthy()
    expect(screen.getByText('Intérêt')).toBeTruthy()
    // Les axes restent absents ICI parce que le défaut `fiche.kpi` n'en porte pas
    // (3ᵉ branche de `showAxes`, D5) — plus parce que le monde serait `fiche`.
    expect(screen.queryByText('Abscisse')).toBeNull()
    expect(screen.queryByText('Ordonnée')).toBeNull()
  })

  // ⚠️ L'assertion de la story 19-17 était « AUCUNE section icône ni titre côté fiche » —
  // INVALIDÉE EXPRÈS par la story backlog-admin-parite-personnaliser-icone-titre (T4), qui
  // donne à `visu_config` les records `icone`/`titre_alt`/`label` que 19-17 constatait
  // absents. Le test est retourné, pas supprimé : c'est lui qui prouve le changement.
  it('AC13 — sections icône ET titre RENDUES côté fiche (visu_config les persiste désormais)', () => {
    // ⚠️ Clé PROMUE (`phenologie`) : son en-tête est rendu par `FichePromotedChartCard`,
    // seul lecteur de la décoration. `fiche.kpi` ne conviendrait PAS — voir le test suivant.
    const promue = { key: 'phenologie', label: 'Phénologie', enabled: true, order: 0 }
    render(<SortableRow {...ficheProps} item={promue} items={[promue]} />)
    expect(screen.getByText('Icône')).toBeTruthy()
    expect(screen.getByText('Titre dans le dashboard')).toBeTruthy()
  })

  // Revue adversariale — la parité de PERSISTANCE ne suffit pas : il faut un RENDU qui lise
  // la valeur. `fiche.kpi` / `fiche.map` / `fiche.statutsDetail` / `fiche.especes` ont un en-tête
  // littéral dans leur propre section ⇒ leur proposer icône et titre persisterait des valeurs
  // que personne n'affiche. C'est le mode de panne « l'écran ment » que la story ferme.
  it.each(['fiche.kpi', 'fiche.map', 'fiche.statutsDetail', 'fiche.especes'])(
    'clé à section dédiée (%s) : NI grille d\'icônes NI champ titre, et le motif est dit',
    (key) => {
      const item = { key, label: 'X', enabled: true, order: 0 }
      render(<SortableRow {...ficheProps} item={item} items={[item]} />)
      expect(screen.queryByText('Icône')).toBeNull()
      expect(screen.queryByText('Titre dans le dashboard')).toBeNull()
      expect(screen.getByText(/en-tête rendu par sa propre section/i)).toBeTruthy()
      // Le volet reste utile : les informations (Méthode/Intérêt) y sont toujours éditables.
      expect(screen.getByText('Méthode de calcul')).toBeTruthy()
    },
  )

  it('territoire : le gate de décoration ne s\'applique JAMAIS (aucune notion de monde dans le prédicat)', () => {
    // Collision de clé hypothétique : une clé territoire homonyme d'une native fiche non
    // décorable ne doit pas perdre son panneau — le gate est volontairement world-aware.
    const terrItem = { key: 'fiche.kpi', label: 'Chiffres clés', enabled: true, order: 0 }
    render(<SortableRow {...baseProps} item={terrItem} items={[terrItem]} showAccordion expanded onInfoChange={vi.fn()} />)
    expect(screen.getByText('Icône')).toBeTruthy()
  })

  it('placeholder = défaut résolu du monde fiche (AC7) — natif fiche.kpi', () => {
    render(<SortableRow {...ficheProps} />)
    // Le défaut natif fiche.kpi (FICHE_VISU_REGISTRY) alimente le placeholder Méthode.
    const methode = screen.getByPlaceholderText(/Synthèse chiffrée du taxon/i)
    expect(methode).toBeTruthy()
  })

  it('territoire (world défaut) : le bouton dit « Personnaliser » et les axes/icône restent possibles', () => {
    const terrItem = { key: 'phenologie', label: 'Phénologie', enabled: true, order: 0 }
    render(
      <SortableRow
        {...baseProps}
        item={terrItem}
        items={[terrItem]}
        showAccordion expanded
        onInfoChange={vi.fn()}
      />,
    )
    expect(screen.getByText('Personnaliser')).toBeTruthy()
    expect(screen.getByText('Icône')).toBeTruthy()
  })
})

// ─── Story backlog-admin-parite-personnaliser-axes (Story A) ──────────────────

describe('SortableRow — parité « Personnaliser » monde Espèces (axes éditables)', () => {
  /** Clé PROMUE : présente dans les 2 mondes, défaut territoire AVEC axes. */
  const promue = { key: 'phenologie', label: 'Phénologie', enabled: true, order: 0 }
  const fichePromueProps = {
    ...baseProps,
    item: promue,
    items: [promue],
    showAccordion: true,
    // Panneau déplié, comme un admin qui l'ouvre : replié, il n'est plus monté
    // (story backlog-admin-accordeons-montage-paresseux).
    expanded: true,
    world: 'fiche' as const,
  }

  /** La dernière explication émise vers le brouillon de la page (story backlog-admin-13b). */
  const derniereEmise = (onInfoChange: ReturnType<typeof vi.fn>) => {
    expect(onInfoChange).toHaveBeenCalled()
    return onInfoChange.mock.calls.at(-1)![1] as Record<string, unknown>
  }

  // ── Test 1 (AC3) — les axes sont rendus en monde fiche ──

  it('clé promue avec axes par défaut → champs Abscisse/Ordonnée RENDUS en monde fiche', () => {
    render(<SortableRow {...fichePromueProps} onInfoChange={vi.fn()} />)
    expect(screen.getByText('Abscisse')).toBeTruthy()
    expect(screen.getByText('Ordonnée')).toBeTruthy()
  })

  it('clé fiche-native avec axes (fiche.accumulationObs) → axes rendus sans aucun override', () => {
    const natif = { key: 'fiche.accumulationObs', label: "Accumulation d'observations", enabled: true, order: 0 }
    render(
      <SortableRow {...baseProps} item={natif} items={[natif]} showAccordion expanded world="fiche" onInfoChange={vi.fn()} />,
    )
    expect(screen.getByText('Abscisse')).toBeTruthy()
    expect(screen.getByText('Ordonnée')).toBeTruthy()
  })

  // ── Test 2 (AC4) : les axes partent dès que showAxes (story backlog-admin-13b : la règle est
  // `axesExplicationAffiches`, relue par l'écriture de la page) ──

  it('showAxes vrai en fiche → l’axe saisi part dans le brouillon, et la règle d’écriture le garde', () => {
    const onInfoChange = vi.fn()
    render(<SortableRow {...fichePromueProps} onInfoChange={onInfoChange} />)
    fireEvent.change(screen.getByPlaceholderText('Mois'), { target: { value: 'Mois de l’année' } })

    expect(onInfoChange.mock.calls.at(-1)![0]).toBe('phenologie')
    expect(derniereEmise(onInfoChange)).toEqual({ abscisse: 'Mois de l’année' })
    expect(axesExplicationAffiches('phenologie', 'fiche', undefined)).toBe(true)
  })

  // ── Test 3 (AC5) — effaçabilité d'un axe ──

  it('axe enregistré puis VIDÉ → le champ QUITTE l’explication (→ NULL côté route), jamais l’ancienne valeur', () => {
    const onInfoChange = vi.fn()
    render(
      <SortableRow
        {...fichePromueProps}
        infoOverride={{ abscisse: 'Ancienne valeur', ordonnee: 'Obs' }}
        onInfoChange={onInfoChange}
      />,
    )
    const abscisse = screen.getByDisplayValue('Ancienne valeur')
    fireEvent.change(abscisse, { target: { value: '' } })

    const emise = derniereEmise(onInfoChange)
    expect(emise).toEqual({ ordonnee: 'Obs' })
    expect(emise.abscisse).toBeUndefined()
  })

  // ── Test 4 (AC4/D4) — showAxes faux ⇒ 2 clés, QUEL QUE SOIT le monde ──

  it('showAxes faux en monde FICHE (fiche.kpi) → aucun champ d’axe, et la règle d’écriture les écarte', () => {
    const kpi = { key: 'fiche.kpi', label: 'Chiffres clés', enabled: true, order: 0 }
    render(<SortableRow {...baseProps} item={kpi} items={[kpi]} showAccordion expanded world="fiche" onInfoChange={vi.fn()} />)
    expect(screen.queryByText('Abscisse')).toBeNull()
    expect(axesExplicationAffiches('fiche.kpi', 'fiche', undefined)).toBe(false)
  })

  it('showAxes faux en monde TERRITOIRE (défaut sans axes) → la règle d’écriture écarte les axes (D4 protège aussi le territoire)', () => {
    const terr = { key: 'sansAxes', label: 'Stat sans axes', enabled: true, order: 0 }
    render(<SortableRow {...baseProps} item={terr} items={[terr]} showAccordion expanded onInfoChange={vi.fn()} />)
    expect(screen.queryByText('Abscisse')).toBeNull()
    expect(axesExplicationAffiches('sansAxes', 'territoire', undefined)).toBe(false)
  })

  it('un override d’axe enregistré garde les champs d’axe, pour qu’il reste effaçable', () => {
    expect(axesExplicationAffiches('fiche.kpi', 'fiche', { abscisse: 'x' })).toBe(true)
  })

  it('story backlog-admin-13b (AC4) : plus aucun bouton « Enregistrer les infos » dans le panneau', () => {
    render(<SortableRow {...fichePromueProps} onInfoChange={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Enregistrer/ })).toBeNull()
  })

  // ── Test 9 (AC9) — libellé unique ──

  it('le bouton dit « Personnaliser » dans les DEUX mondes ; « Contenu info » n’existe plus', () => {
    const { unmount } = render(<SortableRow {...fichePromueProps} onInfoChange={vi.fn()} />)
    expect(screen.getByText('Personnaliser')).toBeTruthy()
    expect(screen.queryByText('Contenu info')).toBeNull()
    unmount()

    render(<SortableRow {...baseProps} item={promue} items={[promue]} showAccordion expanded onInfoChange={vi.fn()} />)
    expect(screen.getByText('Personnaliser')).toBeTruthy()
    expect(screen.queryByText('Contenu info')).toBeNull()
  })

  // ── AC10 (D10) — l'input `label` cesse de mentir ──

  // ⚠️ Retourné par la story backlog-admin-parite-personnaliser-icone-titre (T4/D17) :
  // la story A avait posé `readOnly` pour que l'écran cesse de mentir en attendant la
  // persistance. Celle-ci est livrée (`ficheItemsToVisuConfig` écrit `visu_config.label`),
  // donc l'input redevient actif — dans le MÊME commit, jamais avant (condition D17).
  it('AC19 — monde FICHE : l’input `label` est de nouveau ÉDITABLE (F-dette-1 close)', () => {
    const onChange = vi.fn()
    render(<SortableRow {...fichePromueProps} onChange={onChange} onInfoChange={vi.fn()} />)
    const input = screen.getByDisplayValue('Phénologie') as HTMLInputElement
    expect(input.readOnly).toBe(false)
    // Éditable ≠ seulement « non readOnly » : la frappe doit remonter au parent, sinon
    // l'écran mentirait à nouveau, d'une autre façon.
    fireEvent.change(input, { target: { value: 'Saisonnalité' } })
    expect(onChange).toHaveBeenCalled()
    expect(onChange.mock.calls[0][0][0].label).toBe('Saisonnalité')
  })

  it('monde TERRITOIRE : l’input `label` reste éditable (il y est réellement persisté)', () => {
    render(<SortableRow {...baseProps} item={promue} items={[promue]} showAccordion expanded onInfoChange={vi.fn()} />)
    const input = screen.getByDisplayValue('Phénologie') as HTMLInputElement
    expect(input.readOnly).toBe(false)
  })

  // ── AC1.2 / D6 — les blocs éditoriaux n'ont AUCUN contrôle d'information ──

  it('bloc kind:"editorial" (fiche.apropos) → ni bouton « Personnaliser » ni section INFORMATIONS', () => {
    const editorial = { key: 'fiche.apropos', label: 'À propos', enabled: true, order: 0 }
    render(
      <SortableRow {...baseProps} item={editorial} items={[editorial]} showAccordion expanded world="fiche" onInfoChange={vi.fn()} />,
    )
    expect(screen.queryByText('Personnaliser')).toBeNull()
    expect(screen.queryByText('Méthode de calcul')).toBeNull()
    expect(screen.queryByText('Informations')).toBeNull()
  })

  // ── AC6 (D7) — placeholder d'héritage ──

  it('champ Abscisse vide en fiche → placeholder = valeur héritée du territoire', () => {
    render(<SortableRow {...fichePromueProps} onInfoChange={vi.fn()} />)
    // `Mois` vient de STATS_REGISTRY.phenologie.info.axes.x — c'est exactement ce que le
    // public affiche déjà sur la fiche faute d'override (cascade `statInfoResolver`).
    expect(screen.getByPlaceholderText('Mois')).toBeTruthy()
  })

  // ── AC8 (D8) — ligne de portée sur les clés présentes dans les 2 mondes ──

  it('clé promue (présente dans les 2 mondes) → ligne de portée « monde Espèces » en fiche', () => {
    render(<SortableRow {...fichePromueProps} onInfoChange={vi.fn()} />)
    expect(screen.getByText(/ne s’appliquent qu’au monde Espèces/i)).toBeTruthy()
  })

  it('même clé promue côté TERRITOIRE → ligne de portée « monde Territoires »', () => {
    render(<SortableRow {...baseProps} item={promue} items={[promue]} showAccordion expanded onInfoChange={vi.fn()} />)
    expect(screen.getByText(/ne s’appliquent qu’au monde Territoires/i)).toBeTruthy()
  })

  it('clé fiche-native (mono-monde) → AUCUNE ligne de portée (rien à désambiguïser)', () => {
    const kpi = { key: 'fiche.kpi', label: 'Chiffres clés', enabled: true, order: 0 }
    render(<SortableRow {...baseProps} item={kpi} items={[kpi]} showAccordion expanded world="fiche" onInfoChange={vi.fn()} />)
    expect(screen.queryByText(/ne s’appliquent qu’au monde/i)).toBeNull()
  })
})

// ─── Story backlog-admin-parite-personnaliser-icone-titre (Story B) ───────────

describe('SortableRow — icône + titre personnalisables en monde Espèces', () => {
  /** Clé promue, décorée comme le fait `visuConfigToSortableItems` : défauts du registre. */
  const decoree = {
    key: 'phenologie',
    label: 'Phénologie',
    enabled: true,
    order: 0,
    defaultIconKey: 'Calendar',
    defaultTitle: 'Phénologie',
  }
  const ficheDecoreeProps = {
    ...baseProps,
    item: decoree,
    items: [decoree],
    showAccordion: true,
    // Panneau déplié, comme un admin qui l'ouvre : replié, il n'est plus monté
    // (story backlog-admin-accordeons-montage-paresseux).
    expanded: true,
    world: 'fiche' as const,
    onInfoChange: vi.fn(),
  }

  // ── AC13 — la grille des 41 icônes + le champ titre existent côté fiche ──

  it('la grille rend TOUTE la whitelist (source unique, pas un sous-ensemble fiche)', () => {
    render(<SortableRow {...ficheDecoreeProps} />)
    const pastilles = screen.getAllByRole('button', { name: /icône/i })
    expect(pastilles.length).toBe(Object.keys(ADMIN_ICON_WHITELIST).length)
  })

  // ── D21 — trois états : choisi / hérité / neutre ──

  it('AUCUN override → l’icône du registre est présentée comme HÉRITÉE, jamais comme choisie', () => {
    render(<SortableRow {...ficheDecoreeProps} />)
    // Le défaut n'est PAS `aria-pressed` : il n'a pas été choisi par l'admin.
    const heritee = screen.getByRole('button', { name: /Reprendre l'icône héritée Calendar/i })
    expect(heritee.getAttribute('aria-pressed')).toBe('false')
    // …et sa provenance est DITE. Une grille muette laisserait croire « aucune icône »
    // alors que le public en affiche une.
    expect(screen.getByText(/Icône héritée du registre/i)).toBeTruthy()
    expect(screen.queryByText(/Icône sélectionnée/i)).toBeNull()
  })

  it('override posé → l’icône est CHOISIE (aria-pressed) et la mention change', () => {
    const item = { ...decoree, icone: 'Bird' }
    render(<SortableRow {...ficheDecoreeProps} item={item} items={[item]} />)
    expect(screen.getByRole('button', { name: /Choisir l'icône Bird/i }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText(/Icône sélectionnée/i)).toBeTruthy()
    // Le défaut du registre n'est plus signalé comme hérité : il est remplacé.
    expect(screen.queryByText(/Icône héritée du registre/i)).toBeNull()
  })

  it('cliquer l’icône HÉRITÉE la matérialise en override (D21)', () => {
    const onChange = vi.fn()
    render(<SortableRow {...ficheDecoreeProps} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Reprendre l'icône héritée Calendar/i }))
    expect(onChange.mock.calls[0][0][0].icone).toBe('Calendar')
  })

  it('re-cliquer un override le RETIRE (retour au registre, pas de valeur ineffaçable)', () => {
    const onChange = vi.fn()
    const item = { ...decoree, icone: 'Bird' }
    render(<SortableRow {...ficheDecoreeProps} item={item} items={[item]} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Choisir l'icône Bird/i }))
    expect(onChange.mock.calls[0][0][0].icone).toBeUndefined()
  })

  it('champ titre vide → placeholder = titre du registre (l’héritage se LIT, D21)', () => {
    render(<SortableRow {...ficheDecoreeProps} />)
    const input = screen.getByLabelText('Titre dans le dashboard') as HTMLInputElement
    expect(input.value).toBe('')
    expect(input.placeholder).toBe('Phénologie')
  })

  it('saisir un titre remonte `titre_alt` au parent', () => {
    const onChange = vi.fn()
    render(<SortableRow {...ficheDecoreeProps} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Titre dans le dashboard'), { target: { value: 'Quand les voir' } })
    expect(onChange.mock.calls[0][0][0].titre_alt).toBe('Quand les voir')
  })

  // ── AC20 (D19) — les blocs éditoriaux ne reçoivent NI icône NI titre ──

  it('bloc kind:"editorial" → ni section Icône ni champ Titre (D19, frontière inchangée)', () => {
    const editorial = { key: 'fiche.apropos', label: 'À propos', enabled: true, order: 0 }
    render(
      <SortableRow {...baseProps} item={editorial} items={[editorial]} showAccordion expanded world="fiche" onInfoChange={vi.fn()} />,
    )
    expect(screen.queryByText('Icône')).toBeNull()
    expect(screen.queryByText('Titre dans le dashboard')).toBeNull()
  })

  // ── AC18 — indépendance des mondes au niveau du CONTRÔLE ──

  it('le panneau TERRITOIRE rend exactement les mêmes contrôles (parité de contrôles)', () => {
    render(<SortableRow {...ficheDecoreeProps} world="territoire" />)
    expect(screen.getByText('Icône')).toBeTruthy()
    expect(screen.getByText('Titre dans le dashboard')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /icône/i }).length).toBe(
      Object.keys(ADMIN_ICON_WHITELIST).length,
    )
  })
})

// ─── reindexBySection (mirroir de filterConfig.reindexFilterItemsBySection) ───────────
describe('reindexBySection', () => {
  function item(overrides: Partial<SortableItem> & { key: string }): SortableItem {
    return { label: overrides.key, enabled: true, order: 0, ...overrides }
  }

  it('réindexe 0..n-1 séparément par section, en préservant l\'ordre relatif fourni', () => {
    const input = [
      item({ key: 'a', section: 'default', order: 9 }),
      item({ key: 'b', section: 'avance', order: 9 }),
      item({ key: 'c', section: 'default', order: 0 }),
    ]
    const result = reindexBySection(input)
    expect(result.find(i => i.key === 'a')!.order).toBe(0)
    expect(result.find(i => i.key === 'c')!.order).toBe(1)
    expect(result.find(i => i.key === 'b')!.order).toBe(0)
  })

  it("section absente ⇒ traité comme 'default'", () => {
    const result = reindexBySection([item({ key: 'a' })])
    expect(result[0].order).toBe(0)
    expect(result[0].section).toBeUndefined()
  })
})

// ─── Mode 2 sections (backlog-filtres-territoire-sections-avancees, AC6-11) ───────────
describe('SortableToggleList — mode 2 sections (Props.sections)', () => {
  const sectionsConfig = {
    labels: { default: 'Filtres par défaut', avance: 'Filtres avancés' },
    avanceEmptyHint: 'Glissez ici les filtres à masquer derrière le bouton Filtres avancés',
    defaultEmptyWarning: 'La barre de filtres visiteur sera vide',
  }

  it('rend les deux titres de section', () => {
    const items = [
      { key: 'a', label: 'A', enabled: true, order: 0, section: 'default' as const },
      { key: 'b', label: 'B', enabled: true, order: 0, section: 'avance' as const },
    ]
    render(<SortableToggleList items={items} onChange={vi.fn()} sections={sectionsConfig} />)
    // Story backlog-admin-14a (S3-D5) : les boutons de reclassement portent le même nom que la
    // section de destination ; les titres, eux, sont comptés une fois chacun en plus des boutons.
    expect(screen.getAllByText('Filtres par défaut').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Filtres avancés').length).toBeGreaterThanOrEqual(1)
  })

  it('S3-D5 — les boutons de reclassement disent « Filtres avancés » et « Filtres par défaut », sans flèche', () => {
    const items = [
      { key: 'a', label: 'A', enabled: true, order: 0, section: 'default' as const },
      { key: 'b', label: 'B', enabled: true, order: 0, section: 'avance' as const },
    ]
    render(<SortableToggleList items={items} onChange={vi.fn()} sections={sectionsConfig} />)
    expect(screen.getByRole('button', { name: 'Déplacer « A » vers les filtres avancés' }).textContent).toBe('Filtres avancés')
    expect(screen.getByRole('button', { name: 'Déplacer « B » vers les filtres par défaut' }).textContent).toBe('Filtres par défaut')
    expect(screen.queryByText(/Avancés →|← Par défaut/)).toBeNull()
  })

  it("affiche le texte d'invite quand la section avancée est vide", () => {
    const items = [{ key: 'a', label: 'A', enabled: true, order: 0, section: 'default' as const }]
    render(<SortableToggleList items={items} onChange={vi.fn()} sections={sectionsConfig} />)
    expect(screen.getByText(sectionsConfig.avanceEmptyHint)).toBeTruthy()
  })

  it("n'affiche pas le texte d'invite quand la section avancée est non vide", () => {
    const items = [
      { key: 'a', label: 'A', enabled: true, order: 0, section: 'default' as const },
      { key: 'b', label: 'B', enabled: true, order: 0, section: 'avance' as const },
    ]
    render(<SortableToggleList items={items} onChange={vi.fn()} sections={sectionsConfig} />)
    expect(screen.queryByText(sectionsConfig.avanceEmptyHint)).toBeNull()
  })

  it('affiche un avertissement quand la section par défaut devient vide', () => {
    const items = [{ key: 'a', label: 'A', enabled: true, order: 0, section: 'avance' as const }]
    render(<SortableToggleList items={items} onChange={vi.fn()} sections={sectionsConfig} />)
    expect(screen.getByText(new RegExp(sectionsConfig.defaultEmptyWarning))).toBeTruthy()
  })

  it("l'état par défaut n'affiche jamais l'avertissement (non vide)", () => {
    const items = [{ key: 'a', label: 'A', enabled: true, order: 0, section: 'default' as const }]
    render(<SortableToggleList items={items} onChange={vi.fn()} sections={sectionsConfig} />)
    expect(screen.queryByText(new RegExp(sectionsConfig.defaultEmptyWarning))).toBeNull()
  })

  it("alternative non-drag : bouton « Filtres avancés » déplace un item vers la section avancée", () => {
    const items = [
      { key: 'a', label: 'A', enabled: true, order: 0, section: 'default' as const },
      { key: 'b', label: 'B', enabled: true, order: 1, section: 'default' as const },
    ]
    const onChange = vi.fn()
    render(<SortableToggleList items={items} onChange={onChange} sections={sectionsConfig} />)
    // Le nom accessible porte l'ITEM : on vise « A » nommément, plus par index de position
    // (un `getAllByRole(...)[0]` constatait l'ambiguïté des 11 boutons au lieu de la signaler).
    fireEvent.click(screen.getByRole('button', { name: 'Déplacer « A » vers les filtres avancés' }))
    const result = onChange.mock.calls[0][0] as SortableItem[]
    const moved = result.find(i => i.key === 'a')!
    expect(moved.section).toBe('avance')
    expect(moved.order).toBe(0)
    // 'b' reste en default, réindexé à 0
    expect(result.find(i => i.key === 'b')!.section).not.toBe('avance')
    expect(result.find(i => i.key === 'b')!.order).toBe(0)
  })

  it("alternative non-drag : bouton « Filtres par défaut » ramène un item avancé en section par défaut", () => {
    const items = [
      { key: 'a', label: 'A', enabled: true, order: 0, section: 'default' as const },
      { key: 'b', label: 'B', enabled: true, order: 0, section: 'avance' as const },
    ]
    const onChange = vi.fn()
    render(<SortableToggleList items={items} onChange={onChange} sections={sectionsConfig} />)
    fireEvent.click(screen.getByRole('button', { name: 'Déplacer « B » vers les filtres par défaut' }))
    const result = onChange.mock.calls[0][0] as SortableItem[]
    expect(result.find(i => i.key === 'b')!.section).toBe('default')
  })

  it('mode absent (Props.sections non fourni) : aucun titre de section, aucun bouton de reclassement (non-régression)', () => {
    const items = [{ key: 'a', label: 'A', enabled: true, order: 0 }]
    render(<SortableToggleList items={items} onChange={vi.fn()} />)
    expect(screen.queryByText('Filtres par défaut')).toBeNull()
    expect(screen.queryByRole('button', { name: /vers les filtres avancés/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /vers les filtres par défaut/ })).toBeNull()
  })
})

// ─── Story backlog-admin-accordeons-montage-paresseux ─────────────────────────

describe('Panneau « Personnaliser » : monté au premier dépliage, inerte replié', () => {
  const lignes: SortableItem[] = [
    { key: 'phenologie', label: 'Phénologie', enabled: true, order: 0 },
    { key: 'sansAxes', label: 'Stat sans axes', enabled: true, order: 1 },
  ]

  /** La page tient le brouillon des explications, comme `StatistiquesPanel`. */
  function Page({ onInfoChange }: { onInfoChange?: (key: string, data: StatInfoOverride) => void }) {
    const [infos, setInfos] = React.useState<Record<string, StatInfoOverride>>({})
    return (
      <SortableToggleList
        items={lignes}
        onChange={vi.fn()}
        showAccordion
        infoOverrides={infos}
        onInfoChange={(key, data) => {
          setInfos((prev) => ({ ...prev, [key]: data }))
          onInfoChange?.(key, data)
        }}
      />
    )
  }

  const panneau = (key: string) => screen.getByTestId(`panneau-personnaliser-${key}`)
  const bouton = (libelle: string) => screen.getByLabelText(`Personnaliser ${libelle}`, { selector: 'button' })
  const reduire = (libelle: string) => screen.getByLabelText(`Réduire ${libelle}`, { selector: 'button' })

  it('AC1 : une ligne jamais ouverte ne monte ni pastille d’icône ni champ d’explication', () => {
    render(<Page />)
    for (const { key } of lignes) {
      expect(panneau(key).querySelector('button')).toBeNull()
      expect(panneau(key).querySelector('textarea, input')).toBeNull()
    }
    expect(screen.queryByText('Méthode de calcul')).toBeNull()
    expect(screen.queryByTestId('icon-Calendar')).toBeNull()
  })

  it('AC2 : déplier monte le panneau de CETTE ligne seulement, sans `inert`', () => {
    render(<Page />)
    fireEvent.click(bouton('Phénologie'))
    expect(panneau('phenologie').hasAttribute('inert')).toBe(false)
    expect(panneau('phenologie').textContent).toContain('Méthode de calcul')
    expect(panneau('sansAxes').querySelector('textarea')).toBeNull()
  })

  it('AC2 : replier garde le panneau monté, sous un conteneur `inert` (hors tabulation)', () => {
    render(<Page />)
    expect(panneau('phenologie').hasAttribute('inert')).toBe(true)
    fireEvent.click(bouton('Phénologie'))
    fireEvent.click(reduire('Phénologie'))
    expect(panneau('phenologie').hasAttribute('inert')).toBe(true)
    expect(panneau('phenologie').textContent).toContain('Méthode de calcul')
  })

  it('AC3 : une saisie repliée puis redépliée est intacte, et le brouillon l’a reçue', () => {
    const onInfoChange = vi.fn()
    render(<Page onInfoChange={onInfoChange} />)
    fireEvent.click(bouton('Phénologie'))
    const champ = screen.getByText('Méthode de calcul').nextElementSibling as HTMLTextAreaElement
    fireEvent.change(champ, { target: { value: 'Ma méthode' } })
    fireEvent.click(reduire('Phénologie'))
    fireEvent.click(bouton('Phénologie'))
    expect((screen.getByText('Méthode de calcul').nextElementSibling as HTMLTextAreaElement).value).toBe('Ma méthode')
    expect(onInfoChange).toHaveBeenLastCalledWith('phenologie', expect.objectContaining({ methode: 'Ma méthode' }))
  })
})
