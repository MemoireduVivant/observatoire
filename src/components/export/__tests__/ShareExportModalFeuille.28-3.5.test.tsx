// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.5 — la modale Partager en FEUILLE sous 1024 px.
 *
 * ⚠️ Revirement daté (backlog-smartphone-3, 2026-10-08) : la feuille BASSE plafonnée à 85 % sous
 * `petit` seul (D1, D3 de 28-3.5) est devenue une feuille PLEIN ÉCRAN sous `petit` ET `moyen`
 * (P8-3), sans tap hors feuille (F4). Les tests de ce fichier qui décrivaient l'ancienne
 * géométrie sont RÉÉCRITS au nouveau contrat, pas supprimés : ce qui ne bouge pas (prédicat
 * positif, INV-002, Escape par niveau, cibles tactiles, zéro portail) reste gardé ici.
 *
 * ⚠️ `window.matchMedia` est `undefined` en jsdom : sans mock de `useGabarit`, le hook rend
 * `null` pour toujours et la feuille ne se monte JAMAIS. C'est ce qui rend les tests
 * historiques de `ShareExportModal.test.tsx` verts sans modification — et c'est aussi pourquoi
 * CE fichier doit mocker le hook pour atteindre la branche. Même patron que
 * `FilterBarFeuille.28-3.3.test.tsx`.
 *
 * ⛔ **Ce fichier ne prouve AUCUNE géométrie** : jsdom ne calcule pas de layout. Il prouve ce
 * qu'un test unitaire peut prouver — quelles classes sont posées, quel prédicat les décide, et
 * quel comportement les handlers ont. Les hauteurs, l'ancrage et les cibles tactiles sont
 * mesurés en E2E (`e2e/preview/modale-partager-territoire-28-3-5.spec.ts` pour le territoire,
 * `e2e/mobile/modale-partager-28-3-5.spec.ts` pour la fiche).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import { createMockStoreState, defaultFilters } from '@/test/mockStore'
import { MOTIF_VH_NU, MOTIF_H_SCREEN, classesEtStyles } from '@/test/motifsHauteurViewport'
import { MOTIF_GABARIT_NEGATIF } from '@/test/motifGabaritNegatif'
import { stripComments } from '@/test/stripComments'
import { __viderPileEscape } from '../partager/pileEscape'
import type { Gabarit } from '@/hooks/useGabarit'

if (typeof URL.createObjectURL === 'undefined') {
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:mock'), configurable: true })
}
if (typeof URL.revokeObjectURL === 'undefined') {
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })
}

vi.mock('@/utils/mapCapture', () => ({
  captureMapImage: vi.fn().mockResolvedValue('data:image/png;base64,map'),
}))
vi.mock('html-to-image', () => ({ toPng: vi.fn().mockResolvedValue('data:image/png;base64,test') }))
vi.mock('@tiptap/react', () => ({
  useEditor: vi.fn(() => ({
    getJSON: vi.fn(() => ({ type: 'doc', content: [] })),
    getText: () => '',
    chain: vi.fn(() => ({ focus: vi.fn(() => ({
      toggleBold: vi.fn(() => ({ run: vi.fn() })),
      toggleItalic: vi.fn(() => ({ run: vi.fn() })),
      toggleHeading: vi.fn(() => ({ run: vi.fn() })),
      setLink: vi.fn(() => ({ run: vi.fn() })),
    })) })),
    destroy: vi.fn(),
    commands: { setContent: vi.fn() },
    isActive: vi.fn(() => false),
  })),
  EditorContent: () => <div data-testid="tiptap-editor" />,
}))
vi.mock('@tiptap/starter-kit', () => ({ default: { configure: vi.fn(() => ({})) } }))
vi.mock('@tiptap/extension-link', () => ({ default: { configure: vi.fn(() => ({})) } }))
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <div data-testid="qrcode-svg">{value}</div>,
}))
vi.mock('@/utils/pdfBackground', () => ({
  generatePDFBackground: vi.fn(() => 'data:image/png;base64,bg'),
  imageToDataUrl: vi.fn(async () => 'data:image/png;base64,img'),
}))
vi.mock('@/store/useAppStore', () => {
  const impl = vi.fn((selector: (s: unknown) => unknown) => selector(createMockStoreState()))
  ;(impl as unknown as { getState: () => unknown }).getState = () => createMockStoreState()
  return { useAppStore: impl }
})
vi.mock('@/utils/urlUtils', () => ({
  generateTerritoireShareLink: vi.fn(() => 'https://observatoire.example/territoire/com/80021'),
}))
vi.mock('@/utils/exportUtils', () => ({
  exportChartsAsPNG: vi.fn().mockResolvedValue({}),
  computePeriodeFromSpecies: vi.fn().mockReturnValue({ periodeDebut: 2020, periodeFin: 2024 }),
}))
vi.mock('@/utils/dataExport', () => ({
  exportToCSV: vi.fn(),
  exportToXLSX: vi.fn().mockResolvedValue(undefined),
  buildCSVBlob: vi.fn().mockReturnValue(new Blob(['csv'])),
  buildXLSXBlob: vi.fn().mockResolvedValue(new Blob(['xlsx'])),
}))
vi.mock('@/utils/zipExport', () => ({
  generateZipBlob: vi.fn().mockResolvedValue(new Blob(['zip'], { type: 'application/zip' })),
}))
vi.mock('../PDFDocument', () => ({
  default: () => <div data-testid="pdf-document" />,
  generatePDFBlob: vi.fn().mockResolvedValue(new Blob(['pdf'])),
}))
vi.mock('next/dynamic', () => ({ default: () => () => <div data-testid="pdf-viewer">PDFViewer</div> }))
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,qr') } }))
vi.mock('react-focus-lock', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="focus-lock">{children}</div>,
}))

/** Le gabarit servi par le hook mocké. `null` = SSR / avant hydratation (D1). */
let gabaritCourant: Gabarit | null = null
vi.mock('@/hooks/useGabarit', () => ({ useGabarit: () => gabaritCourant }))

import ShareExportModal from '../ShareExportModal'
import { useAppStore } from '@/store/useAppStore'

const defaultProps = { isOpen: true, onClose: vi.fn(), type: 'com', code: '80021', nomZone: 'Amiens' }

function setMockedStoreState(state: ReturnType<typeof createMockStoreState>) {
  ;(useAppStore as unknown as { mockImplementation: (fn: (s: unknown) => unknown) => void })
    .mockImplementation((selector: (s: unknown) => unknown) => selector(state))
  ;(useAppStore as unknown as { getState: () => unknown }).getState = () => state
  return state
}

/**
 * Une `share_config` territoire COMPLÈTE.
 *
 * ⚠️ `options.partager` est obligatoire : `isCompleteSurfaceConfig` (`shareConfig.ts`) exige
 * `Array.isArray(v.options?.partager)`, et une surface partielle est traitée comme ABSENTE —
 * la cascade retombe alors sur les défauts tout-ON, et le test décrit vertement une composition
 * qu'il n'a jamais posée.
 */
function surfaceTerritoire(tabs: string[]) {
  return { territoire: { tabs, options: { partager: ['qrcode', 'social'] } } }
}

/** `n` filtres actifs — le bandeau de pastilles ne se rend que si `shareMode === 'filtered'`. */
function filtresActifs(n: number) {
  const cles = [
    'anneeDebut', 'anneeFin', 'selectedMois', 'selectedGroupe', 'selectedRegne',
    'selectedClasse', 'selectedOrdre', 'selectedFamille',
  ] as const
  const f: Record<string, unknown> = { ...defaultFilters }
  for (let i = 0; i < n; i++) f[cles[i]] = i < 2 ? 2000 + i : `valeur-${i}`
  f.activeFilters = cles.slice(0, n)
  return f as typeof defaultFilters
}

beforeEach(() => {
  vi.clearAllMocks()
  // ⛔ La pile des fermeurs Escape est un SINGLETON de module (revue adverse 28-3.5) : sa
  // fonction de purge existait, documentée, et n'avait AUCUN appelant. Une entrée oubliée par
  // un test rend l'Escape du suivant inerte — échec muet, dépendant du RANG du test dans le
  // fichier. Le nettoyage automatique de RTL suffit tant que chaque rendu est démonté ; ce
  // `beforeEach` est la ceinture, et elle est désormais bouclée.
  __viderPileEscape()
  gabaritCourant = null
  setMockedStoreState(createMockStoreState())
  Object.defineProperty(global, 'crypto', {
    value: { subtle: { digest: vi.fn().mockResolvedValue(new ArrayBuffer(32)) } },
    configurable: true,
  })
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    writable: true,
    configurable: true,
  })
})

/**
 * Le dialog du premier niveau. Son nom : « Partager / Exporter — Amiens » au bureau, « Partager
 * Amiens » en feuille (titre + sous-titre, `aria-labelledby`, backlog-smartphone-3 D3).
 */
const overlay = () => screen.getByRole('dialog', { name: /^Partager/ })
/**
 * Le panneau opaque, ciblé depuis un enfant réel (patron `Sidebar.test.tsx:1544`). En feuille,
 * c'est le dialog lui-même (D2 de backlog-smartphone-3) ; au bureau, l'enfant de l'overlay.
 */
const panneau = () => screen.getByTestId('share-tab-content').closest('.sidebar-overlay-solid')!

// ─────────────────────────────────────────────────────────────────────────────
// AC1 / AC2 — géométrie et prédicat de gabarit
// ─────────────────────────────────────────────────────────────────────────────

describe('28-3.5 / AC1 — la géométrie bascule sous 1024 px (`petit` et `moyen`), et là seulement', () => {
  it.each<Gabarit>(['petit', 'moyen'])(
    'sous `%s` : le dialog EST la feuille plein écran, sans voile, sans ancrage bas, sans arrondi',
    (g) => {
      gabaritCourant = g
      render(<ShareExportModal {...defaultProps} />)

      // backlog-smartphone-3 (D2) : la racine `role="dialog"` est la feuille elle-même.
      expect(panneau()).toBe(overlay())
      const cls = overlay().className
      for (const attendu of ['fixed', 'inset-0', 'flex-col', 'h-[100dvh]', 'sidebar-overlay-solid']) {
        expect(cls, attendu).toContain(attendu)
      }
      // ⛔ Ni voile flouté (la page ne se voit plus au-dessus), ni ancrage bas, ni coins arrondis,
      // ni plafond de 85 % : c'est la « zone haute vide » de la capture iPhone.
      expect(cls).not.toContain('backdrop-blur')
      expect(cls).not.toContain('bg-white/20')
      expect(cls).not.toContain('items-end')
      expect(cls).not.toMatch(/(^|\s)rounded/)
      expect(cls).not.toContain('max-h-[85dvh]')
      expect(cls).not.toMatch(/(^|\s)p-4(\s|$)/)
    },
  )

  it.each<Gabarit | null>(['large', null])(
    'sous `%s` : la modale est celle d’aujourd’hui (centrée, `h-[90dvh]`, `max-w-6xl`)',
    (g) => {
      gabaritCourant = g
      render(<ShareExportModal {...defaultProps} />)

      expect(overlay().className).toContain('items-center')
      expect(overlay().className).toMatch(/(^|\s)p-4(\s|$)/)
      expect(overlay().className).toContain('backdrop-blur-md')

      const cls = panneau().className
      expect(cls).toContain('h-[90dvh]')
      expect(cls).toContain('max-w-6xl')
      expect(cls).toContain('rounded-[24px]')
      expect(cls).not.toContain('h-[100dvh]')
      expect(panneau()).not.toBe(overlay())
    },
  )
})

describe('backlog-smartphone-3 / AC3 — l’en-tête de la feuille : « Partager », territoire en sous-titre', () => {
  it.each<Gabarit>(['petit', 'moyen'])('sous `%s` : titre et sous-titre sur une ligne chacun, nom accessible = le visible', (g) => {
    gabaritCourant = g
    render(<ShareExportModal {...defaultProps} />)

    const dialog = overlay()
    const titre = within(dialog).getByRole('heading', { level: 2 })
    expect(titre.textContent).toBe('Partager')
    // Le nom du territoire n'est plus dans le titre : il est en sous-titre (P8-4).
    const sousTitre = within(dialog).getByText('Amiens')
    expect(sousTitre.tagName).toBe('P')
    expect(sousTitre.className).toContain('truncate')
    expect(titre.querySelector('.truncate')).not.toBeNull()
    // Le nom accessible du dialog porte le titre ET le territoire, par `aria-labelledby`.
    expect(dialog.getAttribute('aria-label')).toBeNull()
    expect(dialog.getAttribute('aria-labelledby')).toBe(`${titre.id} ${sousTitre.id}`)
    expect(screen.getByRole('dialog', { name: 'Partager Amiens' })).toBe(dialog)
    // ⛔ Plus de « Partager / Exporter » en feuille (P8-4) ; le tiret cadratin non plus.
    expect(dialog.textContent).not.toContain('Partager / Exporter')
  })

  it('sans `nomZone` : aucun sous-titre, le dialog s’appelle « Partager »', () => {
    gabaritCourant = 'petit'
    render(<ShareExportModal {...defaultProps} nomZone={undefined} />)
    const dialog = screen.getByRole('dialog', { name: 'Partager' })
    expect(dialog.getAttribute('aria-labelledby')!.split(' ')).toHaveLength(1)
  })

  it('⛔ le bureau garde son titre, tiret cadratin compris (P7-2, F6)', () => {
    gabaritCourant = 'large'
    render(<ShareExportModal {...defaultProps} />)
    expect(screen.getByRole('dialog', { name: 'Partager / Exporter — Amiens' })).toBeDefined()
    expect(screen.getByTestId('share-modal-header')).toBeDefined()
  })

  it('le `ScopeSegmented` des onglets bêta descend sous l’en-tête en feuille, mêmes gates (D3)', () => {
    gabaritCourant = 'petit'
    setMockedStoreState(createMockStoreState({ adminBetaFeatures: { pdf: true, fiche_synthese: true, presentation: true } }))
    render(<ShareExportModal {...defaultProps} initialTab="pdf" />)
    const scope = screen.getByTestId('share-feuille-scope')
    expect(within(scope).getByRole('radiogroup')).toBeDefined()
    // Gate : masqué sur Partager (qui rend le sien à l'Étage 0).
    fireEvent.click(screen.getByRole('button', { name: 'Partager' }))
    expect(screen.queryByTestId('share-feuille-scope')).toBeNull()
  })
})

describe('28-3.5 / AC2 — le prédicat de gabarit est POSITIF', () => {
  /**
   * ⚠️ Le rideau G11(b) (`gabaritsCablage.test.ts`) interdit la forme `!== 'large'` dans tout
   * `src/**`. Ce test-ci est la SONDE DE MUTATION exigée par l'AC2 : il prouve que le motif du
   * rideau mordrait sur la forme fautive **écrite dans ce fichier-là**, ce qu'un rideau vert ne
   * dit jamais de lui-même.
   */
  /**
   * ⛔ **Le motif est celui du rideau, IMPORTÉ, jamais recopié** (revue adverse 28-3.5). La
   * première version de cette sonde redéclarait `/\bgabarit\s*!==?\s*'(petit|moyen|large)'/`,
   * qui ne couvrait **qu'une** des trois formes de G11(b) et exigeait en plus que la variable
   * s'appelle `gabarit` : elle prétendait prouver que **le rideau** mord, en exerçant une copie
   * locale plus faible que lui. C'est le duplicata de motif que cette story a interdit ailleurs,
   * et corrigé en créant `motifsHauteurViewport.ts`. Même remède, même raison.
   */
  const MOTIF_NEGATIF = MOTIF_GABARIT_NEGATIF

  /** Le source de production, COMMENTAIRES RETIRÉS. */
  async function sourceNue(fichier: string): Promise<string> {
    const fs = await import('node:fs')
    const path = await import('node:path')
    return stripComments(fs.readFileSync(path.resolve(__dirname, '..', fichier), 'utf8'))
  }

  it('le fichier n’emploie aucune forme négative de gabarit', async () => {
    // ⛔ `stripComments` est indispensable ICI, et il ne l'était pas avec l'ancien motif plus
    // faible : la docstring du prédicat NOMME la forme interdite (« jamais `!== 'large'` »,
    // « `null !== 'large'` vaut `true` ») pour expliquer pourquoi elle est refusée. Sans le
    // découpage, la garde tirerait sur la mémoire qu'elle protège — c'est la raison pour
    // laquelle le rideau lui-même écarte les commentaires (`estCommentaire`).
    const src = await sourceNue('ShareExportModal.tsx')
    expect(src).not.toMatch(MOTIF_NEGATIF)
    // Assertion-témoin (Epic 25 / B2) : la forme POSITIVE, elle, est bien présente.
    expect(src).toMatch(/gabarit\s*===\s*'petit'/)
  })

  it('sonde de mutation : le motif mord sur les TROIS formes fautives', () => {
    expect("const enFeuille = gabarit !== 'large'").toMatch(MOTIF_NEGATIF)
    expect("const enFeuille = gabarit != 'large'").toMatch(MOTIF_NEGATIF)
    // Les deux jumelles ajoutées en revue adverse de 28-3.3, que la copie locale ratait.
    expect("const enFeuille = 'large' !== gabarit").toMatch(MOTIF_NEGATIF)
    expect("const enFeuille = !(gabarit === 'large')").toMatch(MOTIF_NEGATIF)
    expect("const enFeuille = gabarit === 'petit'").not.toMatch(MOTIF_NEGATIF)
  })

  /**
   * ⛔ **AC22, moitié `[UNIT]` : elle manquait** (revue adverse 28-3.5). L'absence de portail
   * est aujourd'hui vraie dans le code, et rien ne l'empêchait demain — alors que le fichier
   * portait déjà deux gardes statiques du même type (AC20, AC26). D10 : les ancêtres de
   * l'overlay sont propres sur les deux surfaces vivantes, donc le portail de 28-3.3 serait un
   * troisième patron sans cause ; et un portail vers `document.body` sortirait la feuille du
   * `FocusLock` et du voile du niveau 1.
   */
  /**
   * backlog-smartphone-3 (D6) : l'écran suivant a UN portail, celui de la primitive
   * `filters/FeuilleEcranSuivant.tsx`, vers un nœud de la feuille. Les fichiers de Partager n'en
   * ont toujours aucun, et celui de la primitive ne vise jamais `document.body`.
   */
  it('AC22 — aucun `createPortal` dans les fichiers de la feuille ; celui de la primitive ne vise pas `document.body`', async () => {
    for (const f of ['ShareExportModal.tsx', 'PartagerTab.tsx', 'partager/FeuilleNiveau2.tsx']) {
      expect(await sourceNue(f), f).not.toMatch(/createPortal/)
    }
    const primitive = await sourceNue('../filters/FeuilleEcranSuivant.tsx')
    expect(primitive).toMatch(/createPortal\(/)
    expect(primitive).not.toMatch(/document\.body/)
    // Assertion-témoin : le découpage de commentaires n'a pas vidé la lecture.
    expect(await sourceNue('ShareExportModal.tsx')).toMatch(/enFeuille/)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC3 — le cliquet d'unité de hauteur, étendu au gabarit `petit` (F8, D3)
// ─────────────────────────────────────────────────────────────────────────────

describe("28-3.5 / AC3 — l'unité de hauteur reste dynamique SOUS LES DEUX GABARITS", () => {
  /**
   * ⚠️ Le cliquet de 28-1.5 (`ShareExportModal.test.tsx`) assertait le LITTÉRAL `h-[90dvh]` et
   * scannait tout le sous-arbre du dialog. Il ne pouvait donc rien dire de la feuille : sans
   * mock de `useGabarit`, jsdom rend `null` et il ne voit QUE la branche desktop. Ce jumeau
   * couvre la branche `petit` — avec **les mêmes motifs, importés**, jamais recopiés.
   *
   * ⛔ Ce test n'établit AUCUNE hauteur réelle : jsdom ne calcule pas de layout, et Chromium
   * headless n'a pas de barre d'URL rétractable. Il verrouille l'UNITÉ. L'effet est prouvé par
   * l'E2E mobile et par le rituel `[MANUEL]` sur appareil.
   */
  it.each<Gabarit>(['petit', 'moyen'])('sous `%s` : `h-[100dvh]`, et plus aucun littéral `vh` nu dans tout le sous-arbre', (g) => {
    gabaritCourant = g
    render(<ShareExportModal {...defaultProps} />)
    const cls = panneau().className

    // Positif d'abord : sans lui, supprimer purement la classe rendrait le négatif
    // trivialement vrai. (backlog-smartphone-3 : `max-h-[85dvh]` est devenu `h-[100dvh]`.)
    expect(cls).toContain('h-[100dvh]')
    expect(cls).toContain('flex-col')
    expect(cls).toContain('overflow-hidden')

    const tout = classesEtStyles(panneau())
    expect(tout).not.toMatch(MOTIF_VH_NU)
    expect(tout).not.toMatch(MOTIF_H_SCREEN)
  })

  it('sous `petit`, SECOND NIVEAU ouvert : son sous-arbre est scanné lui aussi', () => {
    gabaritCourant = 'petit'
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /QR code et réseaux sociaux/ }))

    const niveau2 = screen.getByTestId('feuille-niveau-2')
    // backlog-smartphone-3 (D6) : un écran suivant qui couvre la feuille, plus une feuille à 85 %.
    expect(niveau2.className).toContain('inset-0')
    expect(niveau2.className).not.toContain('max-h-[85dvh]')
    const tout = classesEtStyles(niveau2)
    expect(tout).not.toMatch(MOTIF_VH_NU)
    expect(tout).not.toMatch(MOTIF_H_SCREEN)
  })

  it('sonde de mutation : les motifs PARTAGÉS mordent toujours sur les formes de régression', () => {
    // ⛔ Rejoué ici en plus du fichier d'origine : les motifs ayant DÉMÉNAGÉ dans un module
    // partagé, un affaiblissement au passage serait invisible aux deux cliquets à la fois.
    for (const regression of [
      'h-[90vh]', 'max-h-[90.5vh]', 'h-[calc(100vh-4rem)]', 'h-[min(90vh,600px)]',
      'h-[clamp(300px,90vh,800px)]', '[height:90vh]', 'height: 90vh',
    ]) {
      expect(regression, regression).toMatch(MOTIF_VH_NU)
    }
    for (const legitime of ['max-h-[85dvh]', 'h-[90dvh]', 'h-[90svh]', 'h-[100lvh]', 'max-w-[90vw]']) {
      expect(legitime, legitime).not.toMatch(MOTIF_VH_NU)
    }
    expect('h-screen').toMatch(MOTIF_H_SCREEN)
    expect('min-h-screen').toMatch(MOTIF_H_SCREEN)
    expect('max-h-[85dvh]').not.toMatch(MOTIF_H_SCREEN)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC7 / AC8 — ce que le gabarit NE change PAS (INV-002)
// ─────────────────────────────────────────────────────────────────────────────

describe('28-3.5 / AC7 — INV-002 : le gabarit n’est PAS une vérité de composition', () => {
  const compositions: ReadonlyArray<{ nom: string; menu: unknown; beta: unknown; attendus: string[] }> = [
    { nom: '2 onglets (défaut, bêta OFF)', menu: undefined, beta: undefined, attendus: ['Partager', 'Données'] },
    {
      nom: '4 onglets (bêta ON)', menu: undefined,
      beta: { pdf: true, fiche_synthese: true, presentation: true },
      attendus: ['Partager', 'PDF', 'Fiche synthèse', 'Données'],
    },
    {
      nom: '1 onglet (composition réduite)',
      menu: surfaceTerritoire(['donnees']), beta: undefined,
      attendus: ['Données'],
    },
    {
      nom: '0 onglet (composition vide)',
      menu: surfaceTerritoire([]), beta: undefined, attendus: [],
    },
  ]

  it.each(compositions)('$nom — même liste et même ORDRE sous `petit` et sous `large`', ({ menu, beta, attendus }) => {
    const lire = (g: Gabarit) => {
      gabaritCourant = g
      setMockedStoreState(createMockStoreState({
        ...(menu ? { adminShareConfig: menu } : {}),
        ...(beta ? { adminBetaFeatures: beta } : {}),
      }))
      const { container, unmount } = render(<ShareExportModal {...defaultProps} />)
      // La barre d'onglets, ciblée par son défilement horizontal (F9 : un E2E existant cible
      // ce même sélecteur littéral, et il est intouchable).
      const barre = container.querySelector('.overflow-x-auto')!
      const labels = Array.from(barre.querySelectorAll('button'))
        .map((b) => b.textContent!.replace('Bêta', '').trim())
      unmount()
      return labels
    }
    const petit = lire('petit')
    expect(petit).toEqual(lire('large'))
    expect(petit).toEqual(attendus)
  })
})

describe('28-3.5 / AC8 — à ZÉRO onglet, la feuille rend l’état vide', () => {
  /**
   * ⚠️ Revirement (backlog-smartphone-3, P8) : 28-3.5 refusait toute hauteur imposée, parce
   * qu'une feuille BASSE de 85 % vide était le « bug de composition » du cadrage. La feuille est
   * désormais plein écran par décision : elle a donc une hauteur imposée, et l'état vide doit
   * être rendu DEDANS, avec sa sortie.
   */
  it('l’état vide existant est rendu dans la feuille plein écran, et on en sort', () => {
    gabaritCourant = 'petit'
    setMockedStoreState(createMockStoreState({ adminShareConfig: surfaceTerritoire([]) }))
    render(<ShareExportModal {...defaultProps} />)

    expect(screen.getByText(/Aucun mode de partage disponible/)).toBeDefined()
    expect(panneau().className).toContain('h-[100dvh]')
    expect(screen.getByRole('button', { name: 'Fermer le partage' })).toBeDefined()
    expect(screen.getByTestId('share-sheet-footer')).toBeDefined()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC13 (28-3.5) et AC4 (backlog-smartphone-3) — un seul défilement en feuille
// ─────────────────────────────────────────────────────────────────────────────

/** Les nœuds d'un sous-arbre dont la CLASSE pose un défilement vertical (`overflow-y-auto|scroll`). */
function defilantsParClasse(racine: Element): Element[] {
  return Array.from(racine.querySelectorAll('*')).filter((n) =>
    /(^|\s)overflow(-y)?-(auto|scroll)(\s|$)/.test(n.getAttribute('class') ?? ''),
  )
}

describe('28-3.5 / AC13 réécrit — la rangée Filtres n’est bornée NULLE PART', () => {
  const bandeau = () => screen.getByTestId('share-filtres-actifs')

  /**
   * Revirement (backlog-smartphone-3, D4) : 28-3.5 la bornait sous `petit` avec son propre
   * défilement. En feuille, elle est dans le corps qui défile : huit filtres poussent le contenu,
   * sans second ascenseur. Au bureau, elle n'a jamais été bornée.
   */
  it.each<Gabarit | null>(['petit', 'moyen', 'large', null])('sous `%s`, avec 8 filtres actifs : ni `max-h` ni défilement propre', (g) => {
    gabaritCourant = g
    setMockedStoreState(createMockStoreState({ filters: filtresActifs(8) }))
    render(<ShareExportModal {...defaultProps} />)

    const cls = bandeau().className
    expect(cls).not.toMatch(/max-h-/)
    expect(cls).not.toMatch(/overflow-y-(auto|scroll)/)
    // Les 8 pastilles sont bien rendues.
    expect(within(bandeau()).getAllByRole('button', { name: /^Retirer le filtre/ })).toHaveLength(8)
  })
})

describe('backlog-smartphone-3 / AC4 — en feuille, le corps est le SEUL scroller', () => {
  const corps = () => screen.getByTestId('share-feuille-corps')

  it.each<Gabarit>(['petit', 'moyen'])('sous `%s`, onglet Partager : un seul nœud défilant, le corps, qui contient filtres, onglets et contenu', (g) => {
    gabaritCourant = g
    setMockedStoreState(createMockStoreState({ filters: filtresActifs(8) }))
    render(<ShareExportModal {...defaultProps} />)

    expect(corps().className).toMatch(/(^|\s)overflow-y-auto(\s|$)/)
    expect(corps().className).toContain('overscroll-contain')
    expect(corps().className).toContain('min-h-0')
    expect(defilantsParClasse(overlay())).toEqual([corps()])
    // F1 : rangée Filtres, onglets et contenu sont DANS le corps, donc défilent avec lui.
    for (const id of ['share-filtres-actifs', 'share-tab-content', 'partager-body']) {
      expect(corps().contains(screen.getByTestId(id)), id).toBe(true)
    }
    // `partager-body` ne défile plus, et ne devient pas un conteneur de défilement (`clip`).
    const body = screen.getByTestId('partager-body').className
    expect(body).not.toContain('overflow-x-hidden')
    expect(body).toContain('overflow-x-clip')
    expect(screen.getByTestId('share-tab-content').className).not.toContain('overflow-hidden')
    // Aucun verrou de défilement posé sur la page (D7 de 28-3.3).
    expect(document.body.style.overflow).toBe('')
  })

  it('la barre d’onglets est collée, opaque et sans `backdrop-filter`', () => {
    gabaritCourant = 'petit'
    render(<ShareExportModal {...defaultProps} />)
    const barre = screen.getByRole('button', { name: 'Données' }).closest('.overflow-x-auto')!.parentElement!
    const cls = barre.className
    expect(cls).toContain('sticky')
    expect(cls).toContain('top-0')
    expect(cls).toContain('sidebar-overlay-solid')
    expect(cls).not.toContain('backdrop-blur')
    expect(corps().contains(barre)).toBe(true)
  })

  it('onglet Données : `DonneesTab` ne défile plus seul', () => {
    gabaritCourant = 'petit'
    render(<ShareExportModal {...defaultProps} initialTab="donnees" />)
    expect(defilantsParClasse(overlay())).toEqual([corps()])
  })

  it('onglets bêta : colonnes sans défilement propre, aperçu à hauteur explicite en `dvh`, périmètre en tête du corps', () => {
    gabaritCourant = 'petit'
    setMockedStoreState(createMockStoreState({ adminBetaFeatures: { pdf: true, fiche_synthese: true, presentation: true } }))
    render(<ShareExportModal {...defaultProps} initialTab="pdf" />)

    expect(defilantsParClasse(overlay())).toEqual([corps()])
    // L'aperçu est la seconde colonne du conteneur empilé (patron d'AC25).
    const conteneur = screen.getByTestId('share-tab-content').querySelector('.flex-1.gap-4')!
    const apercu = conteneur.children[1] as HTMLElement
    expect(apercu.className).toContain('rounded-xl')
    expect(apercu.className).toContain('h-[70dvh]')
    expect(apercu.className).toContain('shrink-0')
    expect(corps().contains(screen.getByTestId('share-feuille-scope'))).toBe(true)
    expect(corps().firstElementChild).toBe(screen.getByTestId('share-feuille-scope'))

    fireEvent.click(screen.getByRole('button', { name: /Fiche synthèse/ }))
    expect(defilantsParClasse(overlay())).toEqual([corps()])
  })

  /**
   * Un seul scroller pour tous les onglets : changer d'onglet après avoir défilé laissait le
   * visiteur au milieu du nouvel onglet. jsdom ne calcule aucun layout : la position naturelle de
   * la barre (fin de ce qui la précède) et le défilement sont posés à la main.
   */
  function poserGeometrie(defilement: number) {
    const barre = screen.getByRole('button', { name: 'Données' }).closest('.overflow-x-auto')!.parentElement!
    const avant = barre.previousElementSibling as HTMLElement
    Object.defineProperty(avant, 'offsetTop', { configurable: true, value: 0 })
    Object.defineProperty(avant, 'offsetHeight', { configurable: true, value: 40 })
    let top = defilement
    Object.defineProperty(corps(), 'scrollTop', { configurable: true, get: () => top, set: (v: number) => { top = v } })
    return () => top
  }

  it('changer d’onglet après avoir défilé remonte au début du nouvel onglet, sous la barre collée', () => {
    gabaritCourant = 'petit'
    setMockedStoreState(createMockStoreState({ filters: filtresActifs(1) }))
    render(<ShareExportModal {...defaultProps} />)
    const lire = poserGeometrie(600)
    fireEvent.click(screen.getByRole('button', { name: 'Données' }))
    expect(lire()).toBe(40)
  })

  it('⛔ un visiteur resté en haut n’est pas descendu', () => {
    gabaritCourant = 'petit'
    setMockedStoreState(createMockStoreState({ filters: filtresActifs(1) }))
    render(<ShareExportModal {...defaultProps} />)
    const lire = poserGeometrie(10)
    fireEvent.click(screen.getByRole('button', { name: 'Données' }))
    expect(lire()).toBe(10)
  })

  it.each<Gabarit | null>(['large', null])('sous `%s` : pas de corps de feuille, `partager-body` reste le scroller (14-9)', (g) => {
    gabaritCourant = g
    render(<ShareExportModal {...defaultProps} />)
    expect(screen.queryByTestId('share-feuille-corps')).toBeNull()
    const body = screen.getByTestId('partager-body').className
    expect(body).toContain('overflow-y-auto')
    expect(body).toContain('min-h-0')
    expect(screen.getByTestId('share-tab-content').className).toContain('overflow-hidden')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC19 — les deux cibles tactiles du CHROME de la feuille (D11)
// ─────────────────────────────────────────────────────────────────────────────

describe('28-3.5 / AC19 — les cibles tactiles du chrome de la feuille', () => {
  it('la croix « Fermer » de la feuille est le X de `EnteteFeuille` (44 px) et centre son glyphe', () => {
    gabaritCourant = 'petit'
    render(<ShareExportModal {...defaultProps} />)
    const cls = screen.getByRole('button', { name: 'Fermer le partage' }).className
    // backlog-smartphone-3 (D3) : le X rond de `BoutonFermerFeuille`, 44 × 44 FIXES.
    expect(cls).toMatch(/(^|\s)(min-)?w-11(\s|$)/)
    expect(cls).toMatch(/(^|\s)(min-)?h-11(\s|$)/)
    // ⚠️ Sans centrage, le plancher agrandit la boîte et laisse l'icône dans un coin :
    // la cible est atteinte et le rendu est faux (docstring de `CIBLE_TACTILE_ISOLEE`).
    expect(cls).toMatch(/(inline-)?flex/)
    expect(cls).toContain('items-center')
    expect(cls).toContain('justify-center')
  })

  it('la croix de retrait de pastille porte le plancher GROUPÉ (24 px)', () => {
    gabaritCourant = 'petit'
    setMockedStoreState(createMockStoreState({ filters: filtresActifs(1) }))
    render(<ShareExportModal {...defaultProps} />)
    const cls = screen.getAllByRole('button', { name: /^Retirer le filtre/ })[0].className
    expect(cls).toContain('min-w-6')
    expect(cls).toContain('min-h-6')
    expect(cls).toContain('items-center')
    expect(cls).toContain('justify-center')
  })

  it('⛔ la croix « Fermer » garde son plancher sous `large` aussi (une cible n’est jamais un luxe mobile)', () => {
    gabaritCourant = 'large'
    render(<ShareExportModal {...defaultProps} />)
    expect(screen.getByRole('button', { name: 'Fermer le partage' }).className).toContain('min-h-11')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC5 / AC21 — le pied de feuille et sa réserve de zone sûre (D9, D12)
// ─────────────────────────────────────────────────────────────────────────────

describe('28-3.5 / AC5 + AC21 — le pied de feuille', () => {
  it.each<Gabarit>(['petit', 'moyen'])('sous `%s` : un pied « Fermer » NU et SOBRE, avec la réserve de zone sûre', (g) => {
    gabaritCourant = g
    render(<ShareExportModal {...defaultProps} />)
    const pied = screen.getByTestId('share-sheet-footer')
    expect(pied.className).toContain('env(safe-area-inset-bottom)')
    const bouton = within(pied).getByRole('button', { name: 'Fermer' })
    // ⛔ « Fermer » NU : jamais « Fermer · 0 observation » (leçon 3 de 28-3.3).
    expect(bouton.textContent).toBe('Fermer')
    expect(bouton.className).toContain('min-h-11')
    // backlog-smartphone-3 (D7, P8-2) : sobre, sans dégradé ni texte blanc.
    expect(bouton.className).not.toContain('bg-gradient')
    expect(bouton.className).not.toContain('text-white')
    expect(bouton.className).toContain('text-(--color-accent-ink-site)')
  })

  it('le pied ferme la modale', () => {
    gabaritCourant = 'petit'
    const onClose = vi.fn()
    render(<ShareExportModal {...defaultProps} onClose={onClose} />)
    fireEvent.click(within(screen.getByTestId('share-sheet-footer')).getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it.each<Gabarit | null>(['large', null])('sous `%s` : aucun pied', (g) => {
    gabaritCourant = g
    render(<ShareExportModal {...defaultProps} />)
    expect(screen.queryByTestId('share-sheet-footer')).toBeNull()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC17 / AC18 — plus de tap hors feuille (D7 de 28-3.5 renversée, F4 de backlog-smartphone-3)
// ─────────────────────────────────────────────────────────────────────────────

describe('backlog-smartphone-3 / AC10 (ex-AC17/AC18 de 28-3.5) — aucun tap hors feuille', () => {
  /**
   * La feuille plein écran couvre l'overlay : il n'y a plus de « hors feuille » à toucher, et le
   * gestionnaire de D7 était devenu du code mort. Il est retiré ; au bureau, il n'a jamais été armé.
   */
  it.each<Gabarit | null>(['petit', 'moyen', 'large', null])('sous `%s`, un appui sur le dialog ne ferme pas', (g) => {
    gabaritCourant = g
    const onClose = vi.fn()
    render(<ShareExportModal {...defaultProps} onClose={onClose} />)
    fireEvent.mouseDown(overlay())
    expect(onClose).not.toHaveBeenCalled()
    // Assertion-témoin (Epic 25 / B2) : la modale est bien ouverte et fermable autrement.
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('le fichier ne porte plus aucun `onMouseDown` (le gestionnaire mort est retiré, pas désarmé)', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const src = stripComments(fs.readFileSync(path.resolve(__dirname, '..', 'ShareExportModal.tsx'), 'utf8'))
    expect(src).not.toMatch(/onMouseDown/)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC15 / AC16 / AC22 bis — le SECOND NIVEAU (D5, D6, F10 bis)
// ─────────────────────────────────────────────────────────────────────────────

describe('backlog-smartphone-3 / AC7 (ex-AC15 de 28-3.5) — le second niveau est un ÉCRAN SUIVANT, pas un dialog', () => {
  /** Ouvre le premier tiroir de l'onglet Partager. */
  function ouvrirPremierTiroir() {
    const decl = screen.getByRole('button', { name: /QR code et réseaux sociaux/ })
    decl.focus()
    fireEvent.click(decl)
    return decl
  }

  it.each<Gabarit>(['petit', 'moyen'])('sous `%s`, un tiroir ouvre un écran suivant dans la même feuille', (g) => {
    gabaritCourant = g
    render(<ShareExportModal {...defaultProps} />)
    ouvrirPremierTiroir()

    const niveau2 = screen.getByTestId('feuille-niveau-2')
    // ⛔ Ni dialog, ni modale : une région nommée par le titre du tiroir (P6-1).
    expect(niveau2.tagName).toBe('SECTION')
    expect(niveau2.getAttribute('role')).toBeNull()
    expect(niveau2.getAttribute('aria-modal')).toBeNull()
    expect(screen.getByRole('region', { name: 'QR code et réseaux sociaux' })).toBe(niveau2)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    // UN SEUL `FocusLock` dans l'arbre, celui de la feuille (mock de `docs/accessibility.md` §6).
    expect(screen.getAllByTestId('focus-lock')).toHaveLength(1)
    // L'écran est DANS la feuille, et le focus est sur lui.
    expect(overlay().contains(niveau2)).toBe(true)
    expect(document.activeElement).toBe(niveau2)
    // En-tête « Retour » + titre, sans X ni pied.
    const boutons = within(niveau2).getAllByRole('button').map((b) => b.textContent!.trim())
    expect(boutons[0]).toBe('Retour')
    expect(within(niveau2).queryByRole('button', { name: /Fermer|Terminé/ })).toBeNull()
    expect(within(niveau2).getByRole('heading', { name: 'QR code et réseaux sociaux' })).toBeDefined()
    // Le premier niveau reste MONTÉ dessous, inerte.
    expect(screen.getByTestId('share-tab-content')).toBeDefined()
    expect(screen.getByTestId('feuille-premier-niveau').hasAttribute('inert')).toBe(true)
    // Le contenu du tiroir a migré à l'écran suivant : il n'est pas rendu deux fois.
    expect(screen.getAllByTestId('qrcode-svg')).toHaveLength(1)
    expect(niveau2.contains(screen.getByTestId('qrcode-svg'))).toBe(true)
  })

  it('« Retour » démonte l’écran, retire `inert` et rend le focus au bouton du tiroir', () => {
    gabaritCourant = 'petit'
    render(<ShareExportModal {...defaultProps} />)
    const decl = ouvrirPremierTiroir()
    fireEvent.click(within(screen.getByTestId('feuille-niveau-2')).getByRole('button', { name: 'Retour' }))

    expect(screen.queryByTestId('feuille-niveau-2')).toBeNull()
    expect(screen.getByTestId('feuille-premier-niveau').hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /QR code et réseaux sociaux/ }))
    expect(document.activeElement).toBe(decl)
  })

  it('le déclencheur n’annonce plus de dialog (`aria-haspopup` retiré)', () => {
    gabaritCourant = 'petit'
    render(<ShareExportModal {...defaultProps} />)
    expect(screen.getByRole('button', { name: /QR code et réseaux sociaux/ }).getAttribute('aria-haspopup')).toBeNull()
  })

  it('sous `large`, le tiroir reste un `Disclosure` déplié EN PLACE — aucun second niveau', () => {
    gabaritCourant = 'large'
    render(<ShareExportModal {...defaultProps} />)
    ouvrirPremierTiroir()

    expect(screen.queryByTestId('feuille-niveau-2')).toBeNull()
    expect(screen.queryByTestId('feuille-premier-niveau')).toBeNull()
    expect(screen.getByTestId('qrcode-svg')).toBeDefined()
  })

  it('l’écran est rendu dans l’EMPLACEMENT de la feuille : hors du premier niveau inerte, hors du corps qui défile', () => {
    gabaritCourant = 'petit'
    render(<ShareExportModal {...defaultProps} />)
    ouvrirPremierTiroir()

    const niveau2 = screen.getByTestId('feuille-niveau-2')
    expect(screen.getByTestId('feuille-ecran-suivant-emplacement').contains(niveau2)).toBe(true)
    // ⛔ Dans le premier niveau, l'écran serait inerte lui aussi : plus rien ne serait atteignable.
    expect(screen.getByTestId('feuille-premier-niveau').contains(niveau2)).toBe(false)
    expect(screen.getByTestId('share-feuille-corps').contains(niveau2)).toBe(false)
    // ⛔ Jamais `document.body` (D10 de 28-3.5) : l'emplacement est dans le dialog.
    expect(overlay().contains(screen.getByTestId('feuille-ecran-suivant-emplacement'))).toBe(true)
  })
})

describe('28-3.5 / AC16 — Escape ferme LE NIVEAU DU DESSUS, un seul (D6, F13)', () => {
  it('un Escape referme le second niveau et LAISSE la feuille ouverte ; le suivant ferme la feuille', () => {
    gabaritCourant = 'petit'
    const onClose = vi.fn()
    render(<ShareExportModal {...defaultProps} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: /QR code et réseaux sociaux/ }))
    expect(screen.getByTestId('feuille-niveau-2')).toBeDefined()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('feuille-niveau-2')).toBeNull()
    // ⛔ L'assertion qui porte la story : la modale NE s'est PAS fermée avec.
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByTestId('share-tab-content')).toBeDefined()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('assertion-témoin (Epic 25 / B2) : SANS second niveau, un Escape ferme bien la feuille', () => {
    gabaritCourant = 'petit'
    const onClose = vi.fn()
    render(<ShareExportModal {...defaultProps} onClose={onClose} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('⛔ un re-rendu du parent ne rend PAS l’Escape au premier niveau (piège du fermeur instable)', () => {
    gabaritCourant = 'petit'
    const onClose = vi.fn()
    // `onClose` change d'identité à CHAQUE rendu, comme dans `TerritoirePageClient`.
    const { rerender } = render(<ShareExportModal {...defaultProps} onClose={() => onClose()} />)
    fireEvent.click(screen.getByRole('button', { name: /QR code et réseaux sociaux/ }))
    rerender(<ShareExportModal {...defaultProps} onClose={() => onClose()} />)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('feuille-niveau-2')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('l’écran suivant se ferme aussi par « Retour » (sa seule sortie visible, P6-1)', () => {
    gabaritCourant = 'petit'
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /QR code et réseaux sociaux/ }))
    fireEvent.click(within(screen.getByTestId('feuille-niveau-2')).getByRole('button', { name: 'Retour' }))
    expect(screen.queryByTestId('feuille-niveau-2')).toBeNull()
  })
})

describe('28-3.5 / AC20 — zéro poignée, zéro glisser (D8)', () => {
  it('aucun handler de glissement dans les deux fichiers de la feuille', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    for (const rel of ['ShareExportModal.tsx', 'partager/FeuilleNiveau2.tsx']) {
      const src = fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8')
      expect(src, rel).not.toMatch(/onTouchMove|onPointerMove|touchmove|pointermove/)
    }
  })

  it('aucune poignée décorative en tête de feuille', () => {
    gabaritCourant = 'petit'
    render(<ShareExportModal {...defaultProps} />)
    // Une poignée est une barrette centrée : `mx-auto` + petite hauteur, aria-hidden.
    const SELECTEUR_POIGNEE = 'div[aria-hidden="true"].mx-auto'
    expect(panneau().querySelectorAll(SELECTEUR_POIGNEE).length).toBe(0)

    // ⛔ Assertion-témoin dans le MÊME `it` (Epic 25 / B2, exigée par la story et manquante
    // ici jusqu'à la revue adverse) : sans elle, un sélecteur devenu faux — une classe
    // Tailwind renommée, un `aria-hidden` déplacé — rendrait ce test vert et VIDE, c'est-à-dire
    // exactement le mode d'échec que l'assertion existe pour interdire.
    const poignee = document.createElement('div')
    poignee.setAttribute('aria-hidden', 'true')
    poignee.className = 'mx-auto h-1 w-10 rounded-full bg-gray-300'
    panneau().prepend(poignee)
    expect(
      panneau().querySelectorAll(SELECTEUR_POIGNEE).length,
      'le sélecteur de poignée ne reconnaît plus une poignée : la garde est vide',
    ).toBe(1)
    poignee.remove()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC24 — la rotation ne rouvre rien (leçon 6 de 28-3.3)
// ─────────────────────────────────────────────────────────────────────────────

describe('28-3.5 / AC24 — passer `petit` → `large` → `petit` ne rouvre rien', () => {
  it('le second niveau ouvert sous `petit` ne revient pas après un aller-retour de gabarit', () => {
    gabaritCourant = 'petit'
    const { rerender } = render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /QR code et réseaux sociaux/ }))
    expect(screen.getByTestId('feuille-niveau-2')).toBeDefined()

    // backlog-smartphone-3 : `moyen` est désormais une feuille ; la sortie de feuille est `large`.
    act(() => { gabaritCourant = 'large' })
    rerender(<ShareExportModal {...defaultProps} />)
    expect(screen.queryByTestId('feuille-niveau-2')).toBeNull()

    act(() => { gabaritCourant = 'petit' })
    rerender(<ShareExportModal {...defaultProps} />)
    // ⛔ Le défaut réellement rencontré en 28-3.3 : l'état survit au passage et la feuille
    // se rouvre toute seule au retour en portrait.
    expect(screen.queryByTestId('feuille-niveau-2')).toBeNull()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC25 / AC26 — les onglets bêta (D13, F3)
// ─────────────────────────────────────────────────────────────────────────────

describe('28-3.5 / AC25 — sous `petit`, les colonnes 40/60 des onglets bêta s’EMPILENT', () => {
  const AVEC_BETA = { adminBetaFeatures: { pdf: true, fiche_synthese: true, presentation: true } }

  /**
   * ⚠️ Mesuré le 2026-09-06 avec `BETA_PDF=1 BETA_FICHE_SYNTHESE=1`, à 390 px : la colonne de
   * contrôles de l'onglet PDF fait **123,2 px** et l'aperçu **168,8 px** (parent 308 px) ;
   * côté Fiche synthèse, **110,6** et **165,4** (parent 292). Le cadrage estimait 143/215 :
   * c'est pire que ce qu'il croyait, et invisible sur l'instance (bêta OFF, INV-001).
   */
  it('onglet PDF : le conteneur passe en colonne et les deux panneaux en pleine largeur', () => {
    gabaritCourant = 'petit'
    setMockedStoreState(createMockStoreState(AVEC_BETA))
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /^PDF/ }))

    const contenu = screen.getByTestId('share-tab-content')
    const conteneur = contenu.querySelector('.flex-1.gap-4')!
    expect(conteneur.className).toContain('flex-col')
    expect(conteneur.className).not.toMatch(/(^|\s)flex-row(\s|$)/)
    for (const col of Array.from(conteneur.children) as HTMLElement[]) {
      expect(col.className).toContain('w-full')
    }
  })

  it('sous `large`, l’onglet PDF garde ses colonnes 40/60 INCHANGÉES', () => {
    gabaritCourant = 'large'
    setMockedStoreState(createMockStoreState(AVEC_BETA))
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /^PDF/ }))

    const contenu = screen.getByTestId('share-tab-content')
    const conteneur = contenu.querySelector('.flex-1.gap-4')!
    expect(conteneur.className).toContain('flex-row')
    expect(conteneur.querySelector('.w-2\\/5')).not.toBeNull()
    expect(conteneur.querySelector('.w-3\\/5')).not.toBeNull()
  })
})

describe('28-3.5 / AC26 — les 3 boutons des sous-vues Fiche synthèse sont ÉPINGLÉS', () => {
  /**
   * F5 : l'onglet PDF épingle correctement son bouton (`shrink-0`, `:1095`) ; les trois
   * sous-vues de Fiche synthèse ne le faisaient pas, alors qu'elles vivent dans une colonne
   * `overflow-y-auto`. Correction de SYMÉTRIE : une ligne × trois, aucune composition touchée.
   */
  it('chaque bouton « Télécharger … » d’une sous-vue porte `shrink-0`', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const src = fs.readFileSync(path.resolve(__dirname, '..', 'ShareExportModal.tsx'), 'utf8')

    for (const handler of ['handleDownloadFiche', 'handleDownloadTerrain', 'handleDownloadSignaletique']) {
      // Le bouton est le `<button onClick={handler}` : on lit les ~6 lignes qui suivent.
      const i = src.indexOf(`onClick={${handler}}`)
      expect(i, handler).toBeGreaterThan(-1)
      const bloc = src.slice(i, i + 600)
      expect(bloc, handler).toMatch(/className="[^"]*\bshrink-0\b/)
    }
  })
})
