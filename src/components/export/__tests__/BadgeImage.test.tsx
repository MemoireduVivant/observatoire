// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — section Badge territoire dans l'onglet Partager (ShareExportModal)
 *
 * Vérifie le rendu du snippet HTML et le bouton "Copier le code HTML" (14-12 : ex-"Copier le
 * snippet", migré hors du dépliable « Voir le code »).
 *
 * ⚠️ NOTE 14-3 — ce fichier est déclaré « INTOUCHABLE » par la story (D12), au motif qu'il
 * fossilise l'ARITÉ D'APPEL de `generateTerritoireShareLink` (`toHaveBeenCalledWith('com',
 * '80021', {})`, 3 args stricts — leçon 14-2a : « le contrat de parité inclut la forme de
 * l'appel, pas seulement l'effet observable »). Ce motif est EXACT, mais la conclusion « ne pas
 * y toucher » ne l'était pas : le fichier n'est pas qu'un fossile d'arité, il atteignait le badge
 * via `initialTab='lien'` — un onglet que 14-3 supprime. Il ne pouvait donc pas survivre
 * littéralement.
 *
 * Discipline appliquée : seule la PLOMBERIE change (chemin d'accès au badge, désormais
 * Étage 3 → « Voir le code »). L'assertion d'arité est conservée VERBATIM, et le badge continue
 * de porter `activeUrl` — les deux implémentations d'origine s'accordaient déjà sur ce point,
 * ce qui est précisément ce qui garde l'arité à 3 args vivante.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

// ─── Mocks nécessaires pour ShareExportModal ────────────────────────────────

vi.mock('@/utils/mapCapture', () => ({
  captureMapImage: vi.fn().mockResolvedValue('data:image/png;base64,map'),
}))

vi.mock('@/utils/pdfBackground', () => ({
  generatePDFBackground: vi.fn(() => 'data:image/png;base64,bg'),
  imageToDataUrl: vi.fn(async () => 'data:image/png;base64,img'),
}))

vi.mock('html-to-image', () => ({
  toPng: vi.fn().mockResolvedValue('data:image/png;base64,test'),
}))

vi.mock('@tiptap/react', () => ({
  useEditor: vi.fn((options?: { onUpdate?: (p: { editor: unknown }) => void }) => {
    const editor = {
      getJSON: vi.fn(() => ({ type: 'doc', content: [] })),
      getText: () => '',
      chain: vi.fn(() => ({
        focus: vi.fn(() => ({
          toggleBold: vi.fn(() => ({ run: vi.fn() })),
          toggleItalic: vi.fn(() => ({ run: vi.fn() })),
          toggleHeading: vi.fn(() => ({ run: vi.fn() })),
          setLink: vi.fn(() => ({ run: vi.fn() })),
        })),
      })),
      destroy: vi.fn(),
      commands: { setContent: vi.fn() },
      isActive: vi.fn(() => false),
    }
    void options
    return editor
  }),
  EditorContent: ({ editor: _editor }: { editor: unknown }) => (
    <div data-testid="tiptap-editor" />
  ),
}))

vi.mock('@tiptap/starter-kit', () => ({
  default: { configure: vi.fn(() => ({})) },
}))

vi.mock('@tiptap/extension-link', () => ({
  default: { configure: vi.fn(() => ({})) },
}))

vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => (
    <div data-testid="qrcode-svg">{value}</div>
  ),
}))

vi.mock('@/store/useAppStore', () => ({
  useAppStore: vi.fn((selector: (s: unknown) => unknown) =>
    selector({
      communeData: null,
      speciesData: null,
      statsOrder: [],
      adminStatsLabels: {},
      filters: {
        selectedGroupe: null,
        selectedGroup2: null,
        selectedMois: null,

        selectedStatutReglementaire: null,
        selectedRedListCategory: null,
      },
    })
  ),
}))

vi.mock('@/utils/exportUtils', () => ({
  exportChartsAsPNG: vi.fn().mockResolvedValue({}),
  computePeriodeFromSpecies: vi.fn().mockReturnValue({ periodeDebut: 2020, periodeFin: 2024 }),
}))

vi.mock('@/utils/dataExport', () => ({
  exportToCSV: vi.fn(),
  exportToXLSX: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/utils/urlUtils', () => ({
  generateTerritoireShareLink: vi.fn(
    (type: string, code: string) => `https://observatoire.example/territoire/${type}/${code}`
  ),
}))

vi.mock('../PDFDocument', () => ({
  default: () => <div data-testid="pdf-document" />,
  generatePDFBlob: vi.fn().mockResolvedValue(new Blob()),
}))

vi.mock('../SynthesePDFDocument', () => ({
  default: () => <div data-testid="synthese-pdf-document" />,
}))

vi.mock('../SocialShareButtons', () => ({
  default: ({ url }: { url: string }) => (
    <div data-testid="social-share-buttons">{url}</div>
  ),
}))

vi.mock('next/dynamic', () => ({
  default: (
    _loader: () => Promise<{ default: React.ComponentType }>,
    _opts: unknown
  ) => {
    const MockPDFViewer = ({ children }: { children: React.ReactNode }) => (
      <div data-testid="pdf-viewer">{children}</div>
    )
    MockPDFViewer.displayName = 'MockPDFViewer'
    return MockPDFViewer
  },
}))

// Mock navigator.clipboard
const writeTextMock = vi.fn().mockResolvedValue(undefined)
Object.defineProperty(navigator, 'clipboard', {
  value: { writeText: writeTextMock },
  writable: true,
})

import { generateTerritoireShareLink } from '@/utils/urlUtils'
import ShareExportModal from '../ShareExportModal'

// ─── Tests ───────────────────────────────────────────────────────────────────

const defaultProps = {
  isOpen: true,
  onClose: vi.fn(),
  type: 'com',
  code: '80021',
  nomZone: 'Abbeville',
  initialTab: 'partager' as const,
}

/**
 * Le badge vit désormais à l'Étage 3, et son CODE est encore d'un cran plus bas, derrière
 * « Voir le code » (§4ter — on montre l'aperçu, on cache le HTML). D'où ce helper : ce que les
 * tests d'origine obtenaient en ouvrant l'onglet demande maintenant deux ouvertures.
 */
function renderAndRevealSnippet() {
  const result = render(<ShareExportModal {...defaultProps} />)
  fireEvent.click(screen.getByRole('button', { name: /autres façons de partager/i }))
  fireEvent.click(screen.getByRole('button', { name: /voir le code/i }))
  return result
}

describe('Section Badge territoire dans l’onglet Partager', () => {
  beforeEach(() => {
    writeTextMock.mockReset()
    writeTextMock.mockResolvedValue(undefined)
  })

  // Ex-« affiche le titre "Badge territoire" » — RÉÉCRIT, pas supprimé : le bloc existe toujours,
  // sous le libellé filtrant du §4ter (« Intégrer sur un site web — pour la personne qui gère
  // votre site »). « Badge territoire » ne disait pas à qui il s'adressait.
  it('affiche le bloc d’intégration avec son libellé filtrant', () => {
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /autres façons de partager/i }))
    expect(screen.getByText(/Intégrer sur un site web/)).toBeTruthy()
    expect(screen.getByText(/pour la personne qui gère votre site/)).toBeTruthy()
  })

  it('affiche le composant badge avec le nom de zone', () => {
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /autres façons de partager/i }))
    // Le badge HTML/CSS contient le nom de zone dans plusieurs éléments
    const elements = screen.getAllByText('Abbeville')
    expect(elements.length).toBeGreaterThan(0)
  })

  // AC9 — nouveau : l'aperçu est montré AVANT le code, et le code ne s'impose pas.
  it('le code HTML est masqué derrière l’aperçu (§4ter / AC9)', () => {
    render(<ShareExportModal {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /autres façons de partager/i }))
    // L'aperçu du badge est là, le <pre> du snippet non.
    expect(screen.getAllByText('Abbeville').length).toBeGreaterThan(0)
    expect(document.querySelector('pre')).toBeNull()
  })

  it('affiche le snippet HTML avec le nom de zone et le lien territoire', () => {
    renderAndRevealSnippet()
    const allPreElements = document.querySelectorAll('pre')
    const snippetPre = Array.from(allPreElements).find((el) =>
      el.textContent?.includes('Abbeville') && el.textContent?.includes('/territoire/com/80021')
    )
    expect(snippetPre).toBeTruthy()
  })

  it('le snippet contient l\'URL du territoire', () => {
    renderAndRevealSnippet()
    // Chercher spécifiquement dans le <pre> du snippet HTML
    const allPreElements = document.querySelectorAll('pre')
    const snippetPre = Array.from(allPreElements).find((el) =>
      el.textContent?.includes('/territoire/com/80021')
    )
    expect(snippetPre).toBeTruthy()
  })

  // ⚠️ L'ASSERTION FOSSILE (D12) — conservée VERBATIM. 3 args stricts : c'est la forme d'appel
  // que 14-2a a promis de préserver, pas seulement l'URL produite. Si elle casse, c'est le code
  // qui a tort, jamais ce filet.
  it('le href du snippet provient de generateTerritoireShareLink', () => {
    vi.mocked(generateTerritoireShareLink).mockClear()
    renderAndRevealSnippet()
    expect(vi.mocked(generateTerritoireShareLink)).toHaveBeenCalledWith('com', '80021', {})
    // L'URL générée par le mock doit apparaître dans le snippet
    const allPreElements = document.querySelectorAll('pre')
    const snippetPre = Array.from(allPreElements).find((el) =>
      el.textContent?.includes('https://observatoire.example/territoire/com/80021')
    )
    expect(snippetPre).toBeTruthy()
  })

  // 14-12 (D2) — le bouton de copie a migré HORS du dépliable (bouton PRIMAIRE « Copier le code
  // HTML », au-dessus de « Voir le code »), et son libellé de feedback devient « Code copié ! ».
  // Le bouton de copie INTERNE au `Disclosure` (« Copier le snippet ») est retiré.
  it('affiche le bouton "Copier le code HTML"', () => {
    renderAndRevealSnippet()
    expect(screen.getByText('Copier le code HTML')).toBeTruthy()
    // L'ancien bouton interne a disparu.
    expect(screen.queryByText('Copier le snippet')).toBeNull()
  })

  it('appelle navigator.clipboard.writeText au clic sur "Copier le code HTML"', async () => {
    renderAndRevealSnippet()
    const btn = screen.getByText('Copier le code HTML')
    fireEvent.click(btn)
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1)
    })
    const snippetCopied = writeTextMock.mock.calls[0][0] as string
    // Le snippet est du HTML auto-contenu avec le nom de zone et l'URL territoire
    expect(snippetCopied).toContain('Abbeville')
    expect(snippetCopied).toContain('/territoire/com/80021')
  })

  it('affiche "Code copié !" après le clic', async () => {
    renderAndRevealSnippet()
    const btn = screen.getByText('Copier le code HTML')
    fireEvent.click(btn)
    await waitFor(() => {
      expect(screen.getByText('Code copié !')).toBeTruthy()
    })
  })
})
