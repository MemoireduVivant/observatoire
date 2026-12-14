// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'
import { MOTIF_VH_NU, MOTIF_H_SCREEN, classesEtStyles } from '@/test/motifsHauteurViewport'

// jsdom ne fournit pas URL.createObjectURL — requis par maplibre-gl
if (typeof URL.createObjectURL === 'undefined') {
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:mock'), configurable: true })
}
if (typeof URL.revokeObjectURL === 'undefined') {
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })
}

// Mocks avant l'import du composant
vi.mock('@/utils/mapCapture', () => ({
  captureMapImage: vi.fn().mockResolvedValue('data:image/png;base64,map'),
}))

vi.mock('html-to-image', () => ({
  toPng: vi.fn().mockResolvedValue('data:image/png;base64,test'),
}))

// Contrôle du charCount et capture de l'éditeur pour les tests onglet lien
let mockGetTextFn = vi.fn(() => '')
let capturedEditorRef: any = null
vi.mock('@tiptap/react', () => ({
  useEditor: vi.fn((options?: { onUpdate?: (p: { editor: unknown }) => void }) => {
    const editor = {
      getJSON: vi.fn(() => ({ type: 'doc', content: [] })),
      getText: () => mockGetTextFn(),
      chain: vi.fn(() => ({ focus: vi.fn(() => ({
        toggleBold: vi.fn(() => ({ run: vi.fn() })),
        toggleItalic: vi.fn(() => ({ run: vi.fn() })),
        toggleHeading: vi.fn(() => ({ run: vi.fn() })),
        setLink: vi.fn(() => ({ run: vi.fn() })),
      })) })),
      destroy: vi.fn(),
      commands: { setContent: vi.fn() },
      isActive: vi.fn(() => false),
      _triggerUpdate: () => {
        options?.onUpdate?.({ editor })
      },
    }
    capturedEditorRef = editor
    return editor
  }),
  EditorContent: ({ editor: _editor }: { editor: unknown }) => <div data-testid="tiptap-editor" />,
}))

vi.mock('@tiptap/starter-kit', () => ({
  default: { configure: vi.fn(() => ({})) },
}))

vi.mock('@tiptap/extension-link', () => ({
  default: { configure: vi.fn(() => ({})) },
}))

vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <div data-testid="qrcode-svg">{value}</div>,
}))

vi.mock('@/utils/pdfBackground', () => ({
  generatePDFBackground: vi.fn(() => 'data:image/png;base64,bg'),
  imageToDataUrl: vi.fn(async () => 'data:image/png;base64,img'),
}))

vi.mock('@/store/useAppStore', () => {
  const impl = vi.fn((selector: (s: unknown) => unknown) => selector(createMockStoreState()))
  // ShareExportModal appelle useAppStore.getState() dans des effets (Toaster.notify)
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

vi.mock('next/dynamic', () => ({
  default: () => () => <div data-testid="pdf-viewer">PDFViewer</div>,
}))

vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,qr') },
}))

// react-focus-lock — passthrough en test (jsdom n'a pas de vrai gestionnaire focus)
vi.mock('react-focus-lock', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="focus-lock">{children}</div>,
}))

import ShareExportModal from '../ShareExportModal'
import { useAppStore } from '@/store/useAppStore'

const defaultProps = {
  isOpen: true,
  onClose: vi.fn(),
  type: 'com',
  code: '80021',
  nomZone: 'Amiens',
}

/**
 * ⚠️ Story 14-4 — pourquoi ces tests doivent parler de beta alors qu'ils testent la modale.
 *
 * Ce fichier rend `<ShareExportModal />` SANS provider dans l'arbre : l'auto-enveloppe monte
 * un VRAI `TerritoireShareProvider`, qui lit le `useAppStore` mocké ci-dessus. Le gate beta,
 * qui vit dans ce provider, atteint donc ce fichier. (C'est l'inverse de `PartagerTab.test.tsx`,
 * qui injecte un `ShareWorld` fabriqué et reste indifférent au gate.)
 *
 * `createMockStoreState()` laisse `adminBetaFeatures` absent — c'est le DÉFAUT RÉEL de l'app
 * (OFF). On ne le passe PAS à ON globalement pour garder les tests verts sans les lire : ce
 * serait un mock qui ment sur le défaut de l'app. Les tests qui portent sur le CONTENU d'un
 * onglet beta (leur objet survit, seule sa porte d'entrée change) ouvrent donc la porte
 * EXPLICITEMENT, via `mockStoreWithBeta()`.
 */

/**
 * Pose l'état que le `useAppStore` mocké servira — sélecteur ET `getState()`.
 *
 * Le cast est encapsulé ICI, une fois : `mockImplementation` attend la signature surchargée du
 * vrai `useAppStore`, qu'un sélecteur `(s: unknown)` ne satisfait pas. (Les call-sites plus bas
 * qui re-mockent à la main portent cette même dette de typage, pré-existante et acceptée —
 * cf. `docs/tests.md`. Ne pas en ajouter de nouvelles : passer par ce helper.)
 */
function setMockedStoreState(state: ReturnType<typeof createMockStoreState>) {
  ;(useAppStore as unknown as { mockImplementation: (fn: (s: unknown) => unknown) => void })
    .mockImplementation((selector: unknown) => (selector as (s: unknown) => unknown)(state))
  ;(useAppStore as unknown as { getState: () => unknown }).getState = () => state
  return state
}

/**
 * Restaure le store mocké sur le DÉFAUT RÉEL avant CHAQUE test.
 *
 * Nécessaire parce que `mockStoreWithBeta()` (et les autres re-mocks de ce fichier) posent une
 * `mockImplementation` PERSISTANTE : `vi.clearAllMocks()` remet les compteurs d'appels à zéro,
 * pas les implémentations. Sans ce filet, un test « beta ON » contaminerait silencieusement le
 * suivant — et un test qui vérifie le défaut OFF passerait ou échouerait selon son RANG dans le
 * fichier. Déclaré au niveau du module : il s'exécute avant ceux des `describe`, pour tous.
 */
beforeEach(() => {
  setMockedStoreState(createMockStoreState())
})

function mockStoreWithBeta(overrides: Parameters<typeof createMockStoreState>[0] = {}) {
  return setMockedStoreState(createMockStoreState({
    adminBetaFeatures: { pdf: true, fiche_synthese: true, presentation: true },
    ...overrides,
  }))
}

describe('ShareExportModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetTextFn = vi.fn(() => '')
    capturedEditorRef = null
    // Mock crypto.subtle.digest pour computeHash
    Object.defineProperty(global, 'crypto', {
      value: {
        subtle: {
          digest: vi.fn().mockResolvedValue(new ArrayBuffer(32)),
        },
      },
      configurable: true,
    })
    // Mock navigator.clipboard
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      writable: true,
      configurable: true,
    })
  })

  it('ne rend rien quand isOpen=false', () => {
    const { container } = render(<ShareExportModal {...defaultProps} isOpen={false} />)
    expect(container.firstChild).toBeNull()
  })

  // AC1 (14-4) — RÉÉCRIT, et c'est le CRITÈRE DE RÉUSSITE de la story, pas une régression.
  // 14-3 livrait 4 onglets en état « beta ON » assumé, en annonçant que « le "jamais 3" est
  // l'effet du gate beta commun à PDF+Fiche synthèse — c'est 14-4 qui le scelle ». Le voici
  // scellé : sur une instance vierge (aucune ligne `beta_features`, aucun BETA_*), la modale
  // rend EXACTEMENT 2 onglets. Ni « PDF », ni « Fiche synthèse ».
  it('affiche le modal avec les 2 onglets réels quand isOpen=true — défaut beta OFF (AC1)', () => {
    render(<ShareExportModal {...defaultProps} />)
    expect(screen.getByRole('dialog')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Partager' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Données' })).toBeDefined()
    // Les 2 onglets beta sont masqués tant que l'exploitant n'a rien dit.
    //
    // ⚠️ `/^PDF/` et non `'PDF'` : un `name` string est un match EXACT en testing-library. Or un
    // onglet beta rendu porte son badge dans le `<button>` ⇒ nom accessible « PDF Bêta ». Avec le
    // nom nu, l'assertion serait vacuously green — null même gate supprimé — sur le test qui porte
    // l'AC central. Les assertions POSITIVES de ce fichier matchent déjà en `/^PDF/` (AC8, infra) :
    // c'est la même vérité, elle doit valoir dans les deux sens.
    expect(screen.queryByRole('button', { name: /^PDF/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Fiche synthèse/ })).toBeNull()
  })

  // AC8 — le badge « Bêta » n'apparaît QUE sur les onglets beta, et seulement s'ils sont rendus.
  it('AC8 — un onglet beta rendu porte le badge « Bêta » ; les autres non', () => {
    mockStoreWithBeta()
    render(<ShareExportModal {...defaultProps} />)
    // 2 onglets beta rendus ⇒ 2 badges (PDF + Fiche synthèse), pas un de plus.
    expect(screen.getAllByText('Bêta')).toHaveLength(2)
    expect(screen.getByRole('button', { name: /^PDF/ })).toBeDefined()
    expect(screen.getByRole('button', { name: /^Fiche synthèse/ })).toBeDefined()
    // « Partager »/« Données » ne sont pas beta ⇒ leur libellé reste nu.
    expect(screen.getByRole('button', { name: 'Partager' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Données' })).toBeDefined()
  })

  it('AC8 — aucun badge « Bêta » quand les onglets beta sont masqués (défaut)', () => {
    render(<ShareExportModal {...defaultProps} />)
    expect(screen.queryByText('Bêta')).toBeNull()
  })

  it('AC1 — aucun onglet « Lien & Réseaux », dans aucun état', () => {
    render(<ShareExportModal {...defaultProps} />)
    expect(screen.queryByText('Lien & Réseaux')).toBeNull()
    expect(screen.queryByText('Partage rapide')).toBeNull()
  })

  it('affiche le nom de territoire dans le titre', () => {
    render(<ShareExportModal {...defaultProps} />)
    expect(screen.getByText('Partager / Exporter — Amiens')).toBeDefined()
  })

  it("affiche l'onglet Partager par défaut (sans initialTab)", () => {
    render(<ShareExportModal {...defaultProps} />)
    expect(screen.getByRole('button', { name: /copier le lien/i })).toBeDefined()
  })

  it("affiche le bouton Télécharger le PDF dans l'onglet PDF", () => {
    // Teste le CONTENU de l'onglet, pas sa gouvernance : son objet survit à 14-4, seule sa
    // porte d'entrée change ⇒ on ouvre la porte explicitement.
    mockStoreWithBeta()
    render(<ShareExportModal {...defaultProps} />)
    const tabPDF = screen.getByText('PDF')
    fireEvent.click(tabPDF)
    expect(screen.getByText('Télécharger le PDF')).toBeDefined()
  })

  it("change d'onglet vers Données au clic — affiche les boutons d'export", () => {
    render(<ShareExportModal {...defaultProps} />)
    const tabDonnees = screen.getByRole('button', { name: 'Données' })
    fireEvent.click(tabDonnees)
    // 14-12 (D4) — le bandeau est réactif : store par défaut = aucun filtre ⇒ shareMode `full` ⇒
    // « Export du territoire entier » (l'ancien libellé statique « Export du périmètre actuel »
    // n'apparaît plus qu'en mode filtré).
    expect(screen.getByText('Export du territoire entier')).toBeDefined()
    expect(screen.getAllByText('Télécharger CSV').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Télécharger XLSX').length).toBeGreaterThan(0)
  })

  // ⚠️ 28-3.5 — le nom accessible est passé de « Fermer » à « Fermer le partage ». Ce n'est pas
  // un renommage de confort : sous le gabarit `petit`, la feuille porte un PIED dont le bouton
  // s'appelle « Fermer ». Deux contrôles du même dialog portaient donc le même nom, et rien ne
  // les distinguait à la lecture d'écran. Précédent suivi : `FilterSheet` (croix « Fermer les
  // filtres », pied « Fermer »).
  it('appelle onClose au clic sur le bouton Fermer', () => {
    const onClose = vi.fn()
    render(<ShareExportModal {...defaultProps} onClose={onClose} />)
    const closeBtn = screen.getByRole('button', { name: 'Fermer le partage' })
    fireEvent.click(closeBtn)
    expect(onClose).toHaveBeenCalledOnce()
  })

  // ─── Ex-tests « onglet Lien & Réseaux » (:186-250) — SUPPRIMÉS (14-3, D12) ───
  //
  // Ils décrivaient un onglet qui n'existe plus : son contenu est devenu les Étages 1+2 de
  // « Partager », derrière des tiroirs repliés. Chaque assertion a été tracée avant suppression :
  //  - éditeur Tiptap, compteur « 0 / 500 », garde charCount > 500 → RE-PORTÉS dans
  //    `PartagerTab.test.tsx` (leur contrôle survit, juste ailleurs) ;
  //  - « Lien territoire entier »/« Lien copié ! » comme libellés du bouton copie → MORTS avec le
  //    bouton : le CTA ne nomme plus le périmètre (c'est le segmented qui le porte — dette D7) ;
  //  - champ « Email de contact » → contrôle TUÉ (D7/AC10), re-prouvé ABSENT dans
  //    `PartagerTab.test.tsx` ;
  //  - section « Partager sur… » → re-prouvée sous « QR code et réseaux sociaux » dans
  //    `PartagerTab.test.tsx` (14-9bis : le sous-tiroir « Plus d'options » a fusionné avec le QR).
  // Aucune n'a été retirée parce qu'elle était rouge.

  // P13 — D2 : confirmedComments — le PDF ne se régénère pas à chaque frappe
  describe('commentaires PDF (D2 — confirmedComments)', () => {
    // 14-4 : ces tests portent sur le CONTENU de l'onglet PDF — leur objet survit, seule sa
    // porte d'entrée est désormais gatée. Le store local doit donc ouvrir la porte.
    const storeWithStats = createMockStoreState({
      statsOrder: ['richesse'],
      adminStatsLabels: { richesse: 'Richesse spécifique' },
      adminBetaFeatures: { pdf: true, fiche_synthese: true, presentation: true },
    })

    const storeDefault = createMockStoreState()

    beforeEach(() => {
      vi.mocked(useAppStore).mockImplementation(
        (selector: (s: unknown) => unknown) => selector(storeWithStats)
      )
    })

    afterEach(() => {
      vi.mocked(useAppStore).mockImplementation(
        (selector: (s: unknown) => unknown) => selector(storeDefault)
      )
    })

    it('affiche le bouton Aperçu et les textareas de commentaires quand statsOrder est non vide', async () => {
      render(<ShareExportModal {...defaultProps} />)

      // Naviguer vers l'onglet PDF
      fireEvent.click(screen.getByText('PDF'))

      // Attendre que pdfReady=true (exportChartsAsPNG async mock se résout)
      await waitFor(() => {
        expect(screen.getByText('Contenu du rapport')).toBeDefined()
      })

      // Label de la stat 'richesse' visible (depuis adminStatsLabels)
      expect(screen.getByText('Richesse spécifique')).toBeDefined()

      // Textarea de commentaire présente
      const textareas = screen.getAllByRole('textbox')
      expect(textareas.length).toBeGreaterThan(0)
      const textarea = textareas[0]

      // Bouton "Voir l'aperçu" activé après résolution de exportChartsAsPNG.
      // deferred `:2051` — `findByRole` et non `getByRole` : ce bouton n'apparaît qu'une fois
      // `pdfReady` passé à true, c'est-à-dire après la résolution d'une promesse. Le `waitFor`
      // ci-dessus n'attend QUE « Contenu du rapport », rendu par une autre condition
      // (`statsOrder.length > 0`) : rien ne garantissait que le bouton soit déjà là. D'où le
      // flake. L'attente doit porter sur l'élément qu'on interroge.
      const apercuBtn = await screen.findByRole('button', { name: /voir l['’]aperçu/i })
      expect(apercuBtn).toBeDefined()
      expect((apercuBtn as HTMLButtonElement).disabled).toBe(false)

      // Typer un commentaire ne déclenche pas d'erreur
      fireEvent.change(textarea, { target: { value: 'Analyse de la richesse locale' } })

      // Clic Aperçu confirme les commentaires sans erreur
      fireEvent.click(apercuBtn)
    })
  })

  // ─── Ex-tests « champ email de contact » (Story 5.2c, :306-327) — SUPPRIMÉS (D7/AC10) ───
  //
  // Le contrôle est TUÉ : plus aucune UI n'écrit `shareOptions.from`. Le CONTRAT D'URL, lui, est
  // intact et n'est pas testé ici : `ShareLinkOptions.from` existe toujours et
  // `TerritoirePageClient.tsx:152` le LIT toujours — les liens `?from=` déjà diffusés continuent
  // de fonctionner. Ce chemin d'écriture devenu orphelin est documenté, pas supprimé.
  //
  // L'ex-test « section Partager sur… » (:329-336) est re-porté dans `PartagerTab.test.tsx` :
  // les réseaux sont maintenant sous le tiroir « QR code et réseaux sociaux », mail en tête
  // (§4ter ; 14-9bis a fusionné l'ex-« Plus d'options » avec le QR).

  // ─── Tests sous-onglets signalétique A3 (Story 5.10) ───

  it('onglet fiche — affiche les sous-onglets Fiche A4 et Signalétique A3', () => {
    mockStoreWithBeta()
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Fiche synthèse'))
    expect(screen.getByText('Fiche A4')).toBeInTheDocument()
    expect(screen.getByText('Signalétique A3')).toBeInTheDocument()
  })

  it('onglet fiche — switch vers Signalétique A3 affiche le panneau config signalétique', () => {
    mockStoreWithBeta()
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Fiche synthèse'))
    fireEvent.click(screen.getByText('Signalétique A3'))
    // Le panneau signalétique contient "A3" et la mention logo
    expect(screen.getByText('Signalétique A3 paysage')).toBeInTheDocument()
    expect(screen.getByText('Logo optionnel (PNG/JPEG)')).toBeInTheDocument()
  })
})

// ─── Tests bouton ZIP (Story 5.7) ───
describe('onglet Données — bouton dossier complet ZIP', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Reset crypto mock
    Object.defineProperty(global, 'crypto', {
      value: {
        subtle: { digest: vi.fn().mockResolvedValue(new ArrayBuffer(32)) },
      },
      configurable: true,
    })
    // Reset useAppStore to default state
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState())
    )
  })

  afterEach(() => {
    // P1 review 7-10 : restaurer getState après le test qui le surcharge via Object.assign
    ;(vi.mocked(useAppStore) as unknown as { getState: () => unknown }).getState = () => createMockStoreState()
  })

  it("affiche le bouton 'Télécharger le dossier complet' dans l'onglet Données", () => {
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Données'))
    expect(screen.getByText('Télécharger le dossier complet (.zip)')).toBeDefined()
  })

  it('le bouton ZIP est disabled si speciesData est null', () => {
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Données'))
    const zipBtn = screen.getByText('Télécharger le dossier complet (.zip)').closest('button') as HTMLButtonElement
    expect(zipBtn.disabled).toBe(true)
  })

  it('le bouton ZIP est activé si speciesData contient des données', async () => {
    const speciesMap = new Map([['12345', {
      cdRef: '12345',
      nomValide: 'Hirundo rustica',
      nomComplet: 'Hirundo rustica Linnaeus, 1758',
      nomVern: 'Hirondelle rustique',
      groupe: 'Oiseaux',
      group2: 'Oiseaux',
      regne: 'Animalia',
      classe: 'Aves',
      ordre: 'Passeriformes',
      famille: 'Hirundinidae',
      statuts: [],
      phenologie: [],
      observations: [{ 'Insee (Synthese!Insee)': '80001', 'An Obs': 2020, 'Cd Ref': '12345', 'Nb Obs': 5 }],
    }]])
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState({ speciesData: speciesMap }))
    )
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Données'))
    const zipBtn = screen.getByText('Télécharger le dossier complet (.zip)').closest('button') as HTMLButtonElement
    expect(zipBtn.disabled).toBe(false)
  })

  it('handleDownloadZip est appelé au clic (mock generateZipBlob)', async () => {
    const { generateZipBlob } = await import('@/utils/zipExport')
    const speciesMap = new Map([['12345', {
      cdRef: '12345',
      nomValide: 'Hirundo rustica',
      nomComplet: 'Hirundo rustica Linnaeus, 1758',
      nomVern: 'Hirondelle rustique',
      groupe: 'Oiseaux',
      group2: 'Oiseaux',
      regne: 'Animalia',
      classe: 'Aves',
      ordre: 'Passeriformes',
      famille: 'Hirundinidae',
      statuts: [],
      phenologie: [],
      observations: [{ 'Insee (Synthese!Insee)': '80001', 'An Obs': 2020, 'Cd Ref': '12345', 'Nb Obs': 5 }],
    }]])
    const mockState = createMockStoreState({ speciesData: speciesMap })
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) => selector(mockState))
    Object.assign(vi.mocked(useAppStore), { getState: vi.fn().mockReturnValue(mockState) })
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Données'))
    const zipBtn = screen.getByText('Télécharger le dossier complet (.zip)').closest('button') as HTMLButtonElement
    fireEvent.click(zipBtn)
    await vi.waitFor(() => {
      expect(vi.mocked(generateZipBlob)).toHaveBeenCalled()
    })
  })

  it('story 7-24 : le ZIP recapture les graphiques avec wrapInExportCard=true', async () => {
    const { exportChartsAsPNG } = await import('@/utils/exportUtils')
    const speciesMap = new Map([['12345', {
      cdRef: '12345',
      nomValide: 'Hirundo rustica',
      nomComplet: 'Hirundo rustica Linnaeus, 1758',
      nomVern: 'Hirondelle rustique',
      groupe: 'Oiseaux',
      group2: 'Oiseaux',
      regne: 'Animalia',
      classe: 'Aves',
      ordre: 'Passeriformes',
      famille: 'Hirundinidae',
      statuts: [],
      phenologie: [],
      observations: [{ 'Insee (Synthese!Insee)': '80001', 'An Obs': 2020, 'Cd Ref': '12345', 'Nb Obs': 5 }],
    }]])
    const mockState = createMockStoreState({ speciesData: speciesMap })
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) => selector(mockState))
    Object.assign(vi.mocked(useAppStore), { getState: vi.fn().mockReturnValue(mockState) })
    vi.mocked(exportChartsAsPNG).mockClear()
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Données'))
    const zipBtn = screen.getByText('Télécharger le dossier complet (.zip)').closest('button') as HTMLButtonElement
    fireEvent.click(zipBtn)
    await vi.waitFor(() => {
      // La recapture pour le ZIP utilise wrapInExportCard=true (cohérence ZIP ↔ PNG individuel)
      const calls = vi.mocked(exportChartsAsPNG).mock.calls
      const zipCall = calls.find((args) => args[1]?.wrapInExportCard === true)
      expect(zipCall).toBeDefined()
      expect(zipCall![1]).toEqual(expect.objectContaining({
        wrapInExportCard: true,
        territoireNom: expect.any(String),
        territoireType: expect.any(String),
        periodeDebut: expect.any(Number),
        periodeFin: expect.any(Number),
      }))
    })
  })
})

// ─── Tests sous-onglets Fiche synthèse (Story 5.8) ───
describe('onglet Fiche synthèse — sous-onglets Terrain A5', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(global, 'crypto', {
      value: { subtle: { digest: vi.fn().mockResolvedValue(new ArrayBuffer(32)) } },
      configurable: true,
    })
    // 14-4 : tout ce describe entre par l'onglet « Fiche synthèse », désormais gaté beta.
    // Il teste les sous-onglets, pas la gouvernance de l'onglet ⇒ on ouvre la porte.
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState({
        adminBetaFeatures: { pdf: true, fiche_synthese: true, presentation: true },
      }))
    )
  })

  it("le sous-onglet 'Terrain A5' est visible quand activeTab === 'fiche'", () => {
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Fiche synthèse'))
    expect(screen.getByText('Terrain A5')).toBeDefined()
    expect(screen.getByText('Synthèse A4')).toBeDefined()
  })

  it("clic sur 'Terrain A5' change le sous-onglet actif — panneau terrain visible", () => {
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Fiche synthèse'))
    fireEvent.click(screen.getByText('Terrain A5'))
    // Mode pédagogique est dans le panneau gauche, toujours visible (indépendant de ficheLoading)
    expect(screen.getByText('Mode pédagogique')).toBeDefined()
    expect(screen.getByText('Format recto-verso A5')).toBeDefined()
  })

  it("les 4 checkboxes mode pédagogique sont affichées dans le panneau Terrain A5", () => {
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Fiche synthèse'))
    fireEvent.click(screen.getByText('Terrain A5'))
    expect(screen.getByText("Nombre d'espèces")).toBeDefined()
    expect(screen.getByText('Groupe dominant')).toBeDefined()
    expect(screen.getByText('Période de pic')).toBeDefined()
    expect(screen.getByText("Nombre d'observations")).toBeDefined()
  })

  it("cocher un checkbox ajoute le champ dans pedagogiqueFields (checkbox coché)", () => {
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Fiche synthèse'))
    fireEvent.click(screen.getByText('Terrain A5'))

    // Trouver la checkbox Nombre d'espèces
    const checkboxes = screen.getAllByRole('checkbox')
    // Les checkboxes mode pédagogique — la première devrait être Nombre d'espèces
    const pedaCheckboxes = checkboxes.filter((cb) => !(cb as HTMLInputElement).id)
    expect(pedaCheckboxes.length).toBeGreaterThan(0)
    fireEvent.click(pedaCheckboxes[0])
    expect((pedaCheckboxes[0] as HTMLInputElement).checked).toBe(true)
  })

  it("le sous-onglet Synthèse A4 reste le contenu par défaut à l'ouverture de l'onglet fiche", () => {
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('Fiche synthèse'))
    // Le contenu Synthèse A4 est affiché par défaut (panneau gauche info, indépendant de ficheLoading)
    expect(screen.getByText('Template fixe institutionnel')).toBeDefined()
    // Mode pédagogique (terrain) ne doit pas être visible par défaut
    expect(screen.queryByText('Mode pédagogique')).toBeNull()
  })
})

describe("onglet Partager (ex-Partage rapide, Story 5.12 — fusionné par 14-3)", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      writable: true,
      configurable: true,
    })
  })

  it("l'onglet 'Partager' est le premier dans le DOM", () => {
    render(<ShareExportModal {...defaultProps} />)
    const tabs = screen.getAllByRole('button').filter((b) =>
      ['Partager', 'PDF', 'Fiche synthèse', 'Données'].includes(b.textContent ?? '')
    )
    expect(tabs[0].textContent).toBe('Partager')
  })

  it("n'affiche pas la barre des filtres quand aucun filtre n'est actif", () => {
    render(<ShareExportModal {...defaultProps} />)
    // Sans filtre actif, la barre "Filtres :" ne doit pas être rendue
    expect(screen.queryByText(/Filtres :/)).toBeNull()
  })

  it("copie du lien — navigator.clipboard.writeText appelé avec l'URL de partage", async () => {
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /copier le lien/i }))
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('https://observatoire.example/territoire/com/80021')
    })
  })

  // Ex-« accordéon Fiche officielle / Présenter » (:598-612) — SUPPRIMÉ : la carte « Présenter »
  // est morte (D11, foyer unique = le toggle `viewPresent`), et l'exclusion mutuelle des cartes
  // d'accordéon n'existe plus (chaque tiroir est indépendant — §4ter).
  //
  // Ex-« generateTerritoireShareLink appelé avec action=synthese pour le lien fiche » — SUPPRIMÉ
  // par 14-12 : la carte « Fiche officielle » est retirée du rendu (capacité mise de côté), donc
  // l'onglet ne dérive plus de lien synthèse. Le parseur `?action=synthese` reste vivant (il sert
  // encore `?action=pdf|donnees`), mais plus aucun bouton ne le produit — rien à asserter ici.

  // Ex-test `it.skip` « generateTerritoireShareLink appelé avec viewPresent et lock » — SUPPRIMÉ.
  // Il était SKIPPÉ depuis R6 parce que `PartageRapideTab` fabriquait son `presentUrl` à la main
  // (l'une des deux implémentations concurrentes que D11 vient de réduire à une seule). Le
  // toggle `viewPresent` produit bien cet appel aujourd'hui, mais il vit à l'Étage 2 : l'assertion
  // est re-portée là où le contrôle se trouve, dans `PartagerTab.test.tsx`. Un test skippé qui
  // décrit un composant supprimé n'a aucune valeur de filet — il ne fait que se croire vert.

  it("le snippet badge contient le lien vers le territoire partagé", () => {
    render(<ShareExportModal {...defaultProps} />)

    // §4ter — le code est désormais DOUBLEMENT caché (Étage 3, puis « Voir le code ») : on montre
    // l'aperçu du badge, pas le HTML. D'où les deux ouvertures là où il n'en fallait qu'une.
    fireEvent.click(screen.getByRole('button', { name: /autres façons de partager/i }))
    fireEvent.click(screen.getByRole('button', { name: /voir le code/i }))

    // Le snippet est un badge HTML auto-contenu (inline styles + SVG) qui pointe vers l'URL de partage
    const snippetEl = document.querySelector('pre')
    expect(snippetEl?.textContent).toContain('https://observatoire.example/territoire/com/80021')
    expect(snippetEl?.textContent).toContain('<a href=')
  })
})

describe("toggle shareMode (filtré / territoire entier)", () => {
  const filtersWithGroupe = { ...createMockStoreState().filters as Record<string, unknown>, selectedGroupe: 'Oiseaux' }

  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(global, 'crypto', {
      value: { subtle: { digest: vi.fn().mockResolvedValue(new ArrayBuffer(32)) } },
      configurable: true,
    })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      writable: true,
      configurable: true,
    })
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState({ filters: filtersWithGroupe }))
    )
  })

  // AC7 (D3) — les libellés viennent désormais de `world.scopeLabels` et non plus du tronc en
  // dur. L'invariant testé est INCHANGÉ (le toggle existe, il bascule) ; seuls les libellés
  // attendus changent, parce que c'est précisément l'objet de la story.
  it("affiche le toggle quand des filtres sont actifs", () => {
    render(<ShareExportModal {...defaultProps} />)
    expect(screen.getAllByText('Vue filtrée actuelle').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Territoire entier').length).toBeGreaterThan(0)
  })

  it("le mode filtré est sélectionné par défaut quand des filtres sont actifs", () => {
    render(<ShareExportModal {...defaultProps} />)
    // L'état est porté par `aria-checked` du segmented, plus par le libellé du bouton copie.
    const filtered = screen.getAllByRole('radio', { name: /vue filtrée actuelle/i })[0]
    expect(filtered.getAttribute('aria-checked')).toBe('true')
  })

  it("affiche les pastilles de filtres actifs", () => {
    render(<ShareExportModal {...defaultProps} />)
    expect(screen.getByText('Groupe:')).toBeDefined()
    expect(screen.getByText('Oiseaux')).toBeDefined()
  })

  it("bascule vers 'territoire entier' au clic", () => {
    render(<ShareExportModal {...defaultProps} />)
    const full = screen.getAllByRole('radio', { name: /territoire entier/i })[0]
    fireEvent.click(full)
    expect(full.getAttribute('aria-checked')).toBe('true')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC5 (14-12) — le ScopeSegmented du header suit l'onglet
// ─────────────────────────────────────────────────────────────────────────────

describe('AC5 (14-12) — ScopeSegmented du header vs corps', () => {
  beforeEach(() => {
    vi.clearAllMocks()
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

  const headerRadiogroup = () =>
    within(screen.getByTestId('share-modal-header')).queryByRole('radiogroup')

  it('PRÉSENT dans le header sur PDF et Fiche synthèse (invariant antérieur préservé)', () => {
    mockStoreWithBeta()
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /^PDF/ }))
    expect(headerRadiogroup()).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Fiche synthèse/ }))
    expect(headerRadiogroup()).not.toBeNull()
  })

  it('ABSENT du header sur Données — mais TOUJOURS rendu, dans le corps de l’onglet (D3)', () => {
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: 'Données' }))
    expect(headerRadiogroup()).toBeNull()
    // Le toggle n'a pas disparu : il est relocalisé entre le bandeau et la grille de formats.
    expect(screen.getByRole('radiogroup')).toBeTruthy()
  })

  it('ABSENT du header sur Partager (rend le sien à l’Étage 0)', () => {
    render(<ShareExportModal {...defaultProps} />)
    expect(headerRadiogroup()).toBeNull()
  })
})

// ─── Tests de composition (Story 5.13 ; migrés sur `share_config` par 14-5) ───

describe('ShareExportModal — composition du menu (Story 5.13 / 14-5)', () => {
  afterEach(() => {
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState())
    )
  })

  // ⚠️ 14-4 — beta ON EXPLICITE, et c'est le POINT de ce test. Sans ça il resterait VERT tout en
  // ayant cessé de tester ce que son nom promet : avec le défaut beta OFF, `queryByText('PDF')`
  // est `null` de toute façon, et l'assertion passerait sans jamais interroger `share_menu`.
  // Beta ON isole la variable : ce qui masque l'onglet ici est bien `tabs.pdf = false`.
  it('masque l\'onglet PDF quand tabs.pdf = false', () => {
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState({
        adminShareMenu: {
          tabs: { partage: true, lien: true, pdf: false, fiche: true, donnees: true },
          partage_options: { qrcode: true, social: true, fiche_officielle: true, presenter: true, integrer: true },
        },
          adminBetaFeatures: { pdf: true, fiche_synthese: true, presentation: true },
      }))
    )

    render(<ShareExportModal {...defaultProps} />)

    // L'onglet PDF ne doit pas apparaître dans la barre de navigation.
    //
    // ⚠️ `queryByRole(… /^PDF/)` et non `queryByText('PDF')` : activer beta ci-dessus ne suffisait
    // PAS à rendre ce test capable d'échouer. Le badge est frère de `{tab.label}` DANS le bouton
    // ⇒ le `textContent` d'un onglet PDF rendu vaut « PDFBêta », que `queryByText('PDF')` ne matche
    // jamais. Le test serait donc resté vert même si `tabs.pdf = false` cessait de masquer quoi
    // que ce soit — le vert vacuous que le commentaire ci-dessus croyait avoir chassé.
    expect(screen.queryByRole('button', { name: /^PDF/ })).toBeNull()
    // Les autres onglets actifs sont présents
    expect(screen.getByText('Données')).toBeDefined()
  })

  it('affiche le message vide quand tous les onglets sont désactivés', () => {
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState({
        adminShareMenu: {
          tabs: { partage: false, lien: false, pdf: false, fiche: false, donnees: false },
          partage_options: { qrcode: true, social: true, fiche_officielle: true, presenter: true, integrer: true },
        },
      }))
    )

    render(<ShareExportModal {...defaultProps} />)

    expect(screen.getByText(/Aucun mode de partage disponible/)).toBeDefined()
  })

  it('fallback sur le premier onglet actif si initialTab est désactivé', () => {
    // ⚠️ Le cas d'origine (`partage: false, lien: true` ⇒ bascule sur « Lien & Réseaux ») n'existe
    // plus : avec le fail-open D2, cette même config REND l'onglet « Partager ». C'est l'objet
    // d'un test dédié ci-dessous. Ici on garde l'invariant du fallback en coupant les DEUX clés,
    // seule façon de désactiver réellement l'onglet Partager.
    // 14-4 : beta ON, car le fallback attendu EST l'onglet PDF — sans ça le test décrirait un
    // autre scénario (fallback vers « Données ») que celui que son corps assert.
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState({
        adminShareMenu: {
          tabs: { partage: false, lien: false, pdf: true, fiche: true, donnees: true },
          partage_options: { qrcode: true, social: true, fiche_officielle: true, presenter: true, integrer: true },
        },
          adminBetaFeatures: { pdf: true, fiche_synthese: true, presentation: true },
      }))
    )

    render(<ShareExportModal {...defaultProps} initialTab="partager" />)

    // L'onglet partage est désactivé → doit basculer sur 'pdf' (premier actif)
    expect(screen.queryByRole('button', { name: 'Partager' })).toBeNull()
    expect(screen.getByText('Configuration du rapport PDF')).toBeDefined()
  })

  // D2 (14-3) — LE test de la réaffectation de la clé `lien`. Le schéma admin n'est pas touché
  // (périmètre 14-5) : la clé survit, mais gouverne les Étages 1+2 au lieu d'un onglet. Un tenant
  // qui avait coupé « Partage rapide » en gardant « Lien & Réseaux » doit donc TOUJOURS voir
  // l'onglet fusionné — sinon la fusion lui retirerait une capacité qu'il avait activée.
  it('fail-open D2 : { partage:false, lien:true } ⇒ l’onglet « Partager » est RENDU', () => {
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState({
        adminShareMenu: {
          tabs: { partage: false, lien: true, pdf: false, fiche: false, donnees: false },
          partage_options: { qrcode: true, social: true, fiche_officielle: true, presenter: true, integrer: true },
        },
      }))
    )

    render(<ShareExportModal {...defaultProps} />)

    expect(screen.getByRole('button', { name: 'Partager' })).toBeDefined()
    expect(screen.getByRole('button', { name: /copier le lien/i })).toBeDefined()
    // Et les étages gouvernés par `lien` sont bien là.
    expect(screen.getByRole('button', { name: /soigner l’aperçu/i })).toBeDefined()
  })

  // AC1 — la seconde configuration explicitement nommée par l'AC.
  it('AC1 : { pdf:false, fiche:false } ⇒ exactement Partager · Données', () => {
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState({
        adminShareMenu: {
          tabs: { partage: true, lien: true, pdf: false, fiche: false, donnees: true },
          partage_options: { qrcode: true, social: true, fiche_officielle: true, presenter: true, integrer: true },
        },
      }))
    )

    render(<ShareExportModal {...defaultProps} />)

    expect(screen.getByRole('button', { name: 'Partager' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Données' })).toBeDefined()
    // Préfixe obligatoire — cf. la note de l'AC1 : « PDF Bêta » échappe au nom nu.
    expect(screen.queryByRole('button', { name: /^PDF/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Fiche synthèse/ })).toBeNull()
  })

  // ── 14-5 — la composition CIBLE (`share_config`) et l'ordre qu'elle porte (AC6/AC7) ──
  //
  // ⚠️ Les tests `adminShareMenu` ci-dessus restent VOLONTAIREMENT en place : ils sont devenus
  // des tests d'intégration du SHIM (la branche qui protège les instances en prod, et que ni
  // les E2E ni la modale ne couvraient jusqu'ici). Ceux ci-dessous exercent la branche cible.

  it('AC7 — l\'ORDRE des onglets vient de l\'admin, pas de TABS_ALL', () => {
    // Le point de l'AC : un tenant qui écrit `["donnees","partager"]` voit Données EN PREMIER.
    // Avant 14-5, l'ordre était celui du code (`TABS_ALL`) et l'admin ne pouvait pas le dire.
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState({
        adminShareConfig: {
          territoire: { tabs: ['donnees', 'partager'], options: { partager: ['qrcode', 'social'] } },
          fiche: { tabs: ['partager'], options: { partager: [] } },
        },
      }))
    )

    render(<ShareExportModal {...defaultProps} />)

    const onglets = screen.getAllByRole('button', { name: /^(Partager|Données)$/ })
    expect(onglets.map((b) => b.textContent)).toEqual(['Données', 'Partager'])
  })

  it('AC6 — `share_config` PRIME sur `share_menu` : la clé legacy devient morte', () => {
    // Dès la 1ʳᵉ écriture du writer, `share_menu` ne doit plus rien gouverner. Ici il autorise
    // « Données » et `share_config` ne l'expose pas : c'est `share_config` qui gagne.
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState({
        adminShareConfig: {
          territoire: { tabs: ['partager'], options: { partager: ['qrcode'] } },
          fiche: { tabs: ['partager'], options: { partager: [] } },
        },
        adminShareMenu: {
          tabs: { partage: true, lien: true, pdf: true, fiche: true, donnees: true },
          partage_options: { qrcode: true, social: true, fiche_officielle: true, presenter: true, integrer: true },
        },
        adminBetaFeatures: { pdf: true, fiche_synthese: true, presentation: true },
      }))
    )

    render(<ShareExportModal {...defaultProps} />)

    expect(screen.getByRole('button', { name: 'Partager' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Données' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^PDF/ })).toBeNull()
  })

  it('AC7 — le gate beta n\'intervertit pas l\'ordre, il ne fait que retirer', () => {
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState({
        adminShareConfig: {
          territoire: { tabs: ['donnees', 'pdf', 'partager'], options: { partager: [] } },
          fiche: { tabs: ['partager'], options: { partager: [] } },
        },
        // `pdf` reste beta OFF ⇒ retiré du milieu, sans réordonner les survivants.
        adminBetaFeatures: { pdf: false, fiche_synthese: false, presentation: false },
      }))
    )

    render(<ShareExportModal {...defaultProps} />)

    const onglets = screen.getAllByRole('button', { name: /^(Partager|Données)$/ })
    expect(onglets.map((b) => b.textContent)).toEqual(['Données', 'Partager'])
    expect(screen.queryByRole('button', { name: /^PDF/ })).toBeNull()
  })

  // 14-4 — beta ON pour isoler la variable : ce test porte sur le fallback de `share_menu`
  // (fail-OPEN), pas sur celui de beta. Sans ça, l'échec du fallback share_menu serait
  // indiscernable du masquage beta.
  it('utilise le fallback tout-activé quand adminShareMenu est null', () => {
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState({
        adminShareMenu: null,
        adminBetaFeatures: { pdf: true, fiche_synthese: true, presentation: true },
      }))
    )

    render(<ShareExportModal {...defaultProps} />)

    // Les 4 onglets réels doivent être visibles — et « Lien & Réseaux » ne revient pas
    // par la porte du fallback.
    expect(screen.getByRole('button', { name: 'Partager' })).toBeDefined()
    expect(screen.getByRole('button', { name: /^PDF/ })).toBeDefined()
    expect(screen.getByRole('button', { name: /^Fiche synthèse/ })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Données' })).toBeDefined()
    expect(screen.queryByText('Lien & Réseaux')).toBeNull()
  })

  // AC12 — LE test de la divergence assumée des deux fallbacks. Rien n'est hydraté : aucune des
  // 2 clés de composition, ni `beta_features`. L'étape 3 de la cascade `getShareConfig` est
  // fail-OPEN (composition : un tenant dont la config n'a pas chargé garde ses onglets) ;
  // `DEFAULT_BETA_FEATURES` est fail-SAFE (cycle de vie : une capacité en test ne s'expose jamais
  // par accident). Aligner l'un sur l'autre casserait l'un des deux contrats.
  it('AC12 — store non hydraté : composition fail-open MAIS beta fail-safe ⇒ 2 onglets', () => {
    setMockedStoreState(createMockStoreState({ adminShareMenu: null, adminBetaFeatures: null }))

    render(<ShareExportModal {...defaultProps} />)

    expect(screen.getByRole('button', { name: 'Partager' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Données' })).toBeDefined()
    // Préfixe obligatoire — cf. la note de l'AC1 : « PDF Bêta » échappe au nom nu.
    expect(screen.queryByRole('button', { name: /^PDF/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Fiche synthèse/ })).toBeNull()
  })
})

describe('ShareExportModal — R7 AC5 a11y modal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAppStore).mockImplementation((selector: (s: unknown) => unknown) =>
      selector(createMockStoreState())
    )
    ;(useAppStore as unknown as { getState: () => unknown }).getState = () => createMockStoreState()
  })

  it('rend role=dialog + aria-modal + FocusLock quand isOpen=true', () => {
    render(<ShareExportModal {...defaultProps} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(screen.getAllByTestId('focus-lock').length).toBeGreaterThan(0)
  })

  it('appelle onClose quand on presse Escape', () => {
    const onClose = vi.fn()
    render(<ShareExportModal {...defaultProps} onClose={onClose} />)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('n\'appelle pas onClose pour d\'autres touches', () => {
    const onClose = vi.fn()
    render(<ShareExportModal {...defaultProps} onClose={onClose} />)

    fireEvent.keyDown(document, { key: 'Enter' })
    fireEvent.keyDown(document, { key: 'a' })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('ne déclenche plus l\'Escape quand isOpen=false (cleanup useEffect)', () => {
    const onClose = vi.fn()
    const { rerender } = render(<ShareExportModal {...defaultProps} onClose={onClose} />)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    rerender(<ShareExportModal {...defaultProps} isOpen={false} onClose={onClose} />)

    fireEvent.keyDown(document, { key: 'Escape' })
    // Doit rester à 1 (le listener a été nettoyé par le cleanup du useEffect)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 14-9 — GARDE DE CLASSES (cliquet, PAS une preuve de comportement — Contrat §1)
// ─────────────────────────────────────────────────────────────────────────────

describe('14-9 — garde min-h-0 du conteneur contenu-onglet (cliquet)', () => {
  /**
   * ⚠️ jsdom ne calcule aucun layout : ce test n'établit PAS que le scroll fonctionne — il verrouille
   * la seule contrainte structurelle que 14-9 pose sur le TRONC (D1). Le nœud contenu-onglet est le
   * maillon COMMUN aux 4 onglets (D5) : si une story future retire `min-h-0` en croyant nettoyer, le
   * scroll de TOUS les onglets casse d'un coup. La preuve de comportement vit en E2E
   * (`e2e/preview/partage-scroll-14-9.spec.ts`, vrai Chromium).
   */
  it('le conteneur `share-tab-content` porte min-h-0 (D1)', () => {
    render(<ShareExportModal {...defaultProps} />)
    const content = screen.getByTestId('share-tab-content')
    expect(content.className).toContain('min-h-0')
    // Sanity : il reste bien le conteneur flex clippant qui borne la hauteur des onglets.
    expect(content.className).toContain('overflow-hidden')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 28-1.5 — GARDE D'UNITÉ DE HAUTEUR (cliquet, PAS une preuve de layout)
// ─────────────────────────────────────────────────────────────────────────────

describe("28-1.5 — la hauteur de la modale n'est plus en vh (cliquet)", () => {
  /**
   * ⚠️ jsdom ne calcule aucun layout, et Chromium headless n'a pas de barre d'URL rétractable
   * (M11 de l'Epic 28) : ce test n'établit PAS que la modale tient dans la zone visible d'un
   * iPhone. Il verrouille l'UNITÉ ; l'EFFET est prouvé par le rituel `[MANUEL]` de l'AC5 sur
   * appareil réel. Sur iOS Safari, l'unité de viewport historique vaut la hauteur GRANDE (barres
   * rétractées) : une boîte centrée plus haute que la zone visible déborde des DEUX côtés, et
   * l'en-tête — donc la croix de fermeture — passe sous la barre d'URL.
   *
   * ⚠️ Le motif est `/(?<![dsl])vh\b/`, PAS `/\[\d+vh\]/` (revue adverse 2026-09-05).
   * Deux exigences opposées se rencontrent ici, et la première version n'en tenait qu'une :
   *   - il ne doit PAS mordre sur `dvh]`/`svh]`/`lvh]`, sinon le test échoue sur le correctif
   *     lui-même — c'est le piège que `/vh\]/` (le motif de `Sidebar.test.tsx`) déclenche ;
   *   - il doit mordre sur TOUTE réintroduction. Or `/\[\d+vh\]/` exige un chiffre collé au
   *     crochet ouvrant : mesuré, il laisse passer `max-h-[90.5vh]`, `h-[calc(100vh-4rem)]`,
   *     `h-[min(90vh,600px)]`, `h-[clamp(300px,90vh,800px)]` et `[height:90vh]`, c'est-à-dire
   *     les formes par lesquelles la régression reviendrait réellement.
   * Le lookbehind `(?<![dsl])` sépare les deux : il exclut les unités dynamiques par leur
   * PRÉFIXE, pas par la forme de ce qui précède. `max-w-[90vw]` reste hors d'atteinte (`vw`).
   *
   * ⚠️ Le scan porte sur TOUT le sous-arbre du dialog, racine comprise, et sur les attributs
   * `style` autant que `class` : lire la seule `className` du conteneur ne verrait ni un `vh`
   * réintroduit dans l'en-tête, la barre d'onglets ou `PartagerTab` (c'est précisément là que
   * 14-9 avait dû poser un `min-h-0`), ni un style inline — idiome déjà pratiqué dans le dépôt
   * (`global-error.tsx:36`, `embed/layout.tsx:14` portent `minHeight: '100vh'`).
   */
  // ⚠️ 28-3.5 — les deux motifs et le collecteur sont désormais PARTAGÉS
  // (`src/test/motifsHauteurViewport.ts`) : la story a ajouté un second cliquet, pour le
  // gabarit `petit`, dans `ShareExportModalFeuille.28-3.5.test.tsx`. Deux copies de motif
  // divergeraient en silence — l'une resterait verte pendant que l'autre mord, et rien ne
  // dirait laquelle fait foi. ⛔ Les motifs eux-mêmes sont INCHANGÉS : leur docstring, qui
  // explique chaque caractère, a suivi dans le module.

  it("le conteneur du dialog porte h-[90dvh] et plus aucun littéral vh (AC1)", () => {
    render(<ShareExportModal {...defaultProps} />)
    // Ciblé depuis un enfant réel plutôt que par un testid de complaisance (patron Sidebar.test.tsx:1544).
    const dialog = screen.getByTestId('share-tab-content').closest('.sidebar-overlay-solid')
    expect(dialog).not.toBeNull()
    const cls = dialog!.className
    // Positif : la hauteur EXISTE et porte la bonne unité. Sans lui, supprimer purement la
    // classe rendrait le négatif trivialement vrai.
    expect(cls).toContain('h-[90dvh]')
    // Témoins D3 : l'unité change, la PROPRIÉTÉ ne change pas. Un `max-h-` casserait la chaîne
    // flex de 14-9 sur les 4 onglets à la fois (`flex-1` n'aurait plus de hauteur à partager).
    expect(cls).toContain('flex-col')
    expect(cls).toContain('overflow-hidden')

    // Négatif, sur tout le sous-arbre.
    const tout = classesEtStyles(dialog!)
    expect(tout).not.toMatch(MOTIF_VH_NU)
    expect(tout).not.toMatch(MOTIF_H_SCREEN)
  })

  it('le motif de garde mord sur les formes par lesquelles la régression revient (anti-tautologie)', () => {
    // Sans ce cas, rien ne distingue un motif qui garde d'un motif qui ne peut plus rien voir.
    for (const regression of [
      'h-[90vh]',
      'max-h-[90.5vh]',
      'h-[calc(100vh-4rem)]',
      'h-[min(90vh,600px)]',
      'h-[clamp(300px,90vh,800px)]',
      '[height:90vh]',
      'height: 90vh',
    ]) {
      expect(regression).toMatch(MOTIF_VH_NU)
    }
    // …et ne mord ni sur le correctif, ni sur les largeurs.
    for (const legitime of ['h-[90dvh]', 'max-h-[80dvh]', 'h-[90svh]', 'h-[100lvh]', 'max-w-[90vw]']) {
      expect(legitime).not.toMatch(MOTIF_VH_NU)
    }
    expect('h-screen').toMatch(MOTIF_H_SCREEN)
    expect('min-h-screen').toMatch(MOTIF_H_SCREEN)
    expect('h-[90dvh]').not.toMatch(MOTIF_H_SCREEN)
  })
})

/**
 * Story `backlog-sommaire-11b` (AC4) : le PDF, sa capture PNG et la liste « Contenu du rapport »
 * suivent l'ordre AFFICHÉ (`world.statsOrderAffiche`), jamais `statsOrder` brut. Scène du retrait :
 * store H1, F, H3 ; écran H1, H3, F. Un export qui relirait le brut contredirait l'écran.
 */
describe('ShareExportModal — l’export suit l’ordre affiché (story backlog-sommaire-11b)', () => {
  it('liste « Contenu du rapport » et capture des graphiques dans l’ordre affiché', async () => {
    mockStoreWithBeta({
      statsOrder: ['groupes', 'accumulationCurve', 'topEspeces'],
      adminStatsLabels: { groupes: 'H1 groupes', accumulationCurve: 'F accumulation', topEspeces: 'H3 top' },
    })
    const { exportChartsAsPNG } = await import('@/utils/exportUtils')
    vi.mocked(exportChartsAsPNG).mockClear()
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('PDF'))
    await waitFor(() => expect(screen.getByText('Contenu du rapport')).toBeDefined())

    const libelles = screen.getAllByText(/^(H1 groupes|F accumulation|H3 top)$/).map((n) => n.textContent)
    expect(libelles).toEqual(['H1 groupes', 'H3 top', 'F accumulation'])
    expect(vi.mocked(exportChartsAsPNG).mock.calls[0][0]).toEqual(['groupes', 'topEspeces', 'accumulationCurve'])
  })
})

/**
 * Story `backlog-cliquables-2` (AC2) : chaque graphique de « Contenu du rapport » s'inclut ou
 * s'exclut par un vrai interrupteur. L'ancien `<label onClick>` sans input n'était ni focalisable
 * ni annoncé ; un `<button>` natif reçoit le focus au Tab et bascule à Espace et Entrée.
 */
describe('ShareExportModal, « Contenu du rapport » : de vrais interrupteurs (story backlog-cliquables-2)', () => {
  it('chaque graphique est un `<button type="button" role="switch">` dont `aria-checked` suit l’inclusion', async () => {
    mockStoreWithBeta({
      statsOrder: ['groupes', 'topEspeces'],
      adminStatsLabels: { groupes: 'H1 groupes', topEspeces: 'H3 top' },
    })
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByText('PDF'))
    await waitFor(() => expect(screen.getByText('Contenu du rapport')).toBeDefined())

    const groupes = screen.getByRole('switch', { name: 'H1 groupes' })
    expect(groupes.tagName).toBe('BUTTON')
    expect(groupes.getAttribute('type')).toBe('button')
    expect(groupes.className).toContain('focus-visible:outline-[var(--color-accent)]')
    expect(groupes.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(groupes)
    expect(screen.getByRole('switch', { name: 'H1 groupes' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('switch', { name: 'H3 top' }).getAttribute('aria-checked')).toBe('true')
  })
})
