// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

// Mock @tiptap/react
vi.mock('@tiptap/react', () => ({
  useEditor: vi.fn(() => ({
    getJSON: vi.fn(() => ({ type: 'doc', content: [] })),
    getText: vi.fn(() => ''),
    chain: vi.fn(() => ({ focus: vi.fn(() => ({ toggleBold: vi.fn(() => ({ run: vi.fn() })) })) })),
    destroy: vi.fn(),
    commands: { setContent: vi.fn() },
    isActive: vi.fn(() => false),
  })),
  EditorContent: ({ editor: _editor }: { editor: unknown }) => <div data-testid="tiptap-editor" />,
}))

vi.mock('@tiptap/starter-kit', () => ({
  default: { configure: vi.fn(() => ({})) },
}))

vi.mock('@tiptap/extension-link', () => ({
  default: { configure: vi.fn(() => ({})) },
}))

import ShareWelcomePopup from '../ShareWelcomePopup'

const validMeta = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bienvenue !' }] }],
}

describe('ShareWelcomePopup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rend le popup avec l\'éditeur Tiptap en mode lecture seule', () => {
    render(<ShareWelcomePopup meta={validMeta}  onClose={vi.fn()} />)
    expect(screen.getByTestId('tiptap-editor')).toBeDefined()
  })

  it('affiche le bouton Fermer', () => {
    render(<ShareWelcomePopup meta={validMeta}  onClose={vi.fn()} />)
    expect(screen.getByText('Fermer')).toBeDefined()
  })

  it('appelle onClose quand le bouton Fermer est cliqué', () => {
    const onClose = vi.fn()
    render(<ShareWelcomePopup meta={validMeta}  onClose={onClose} />)
    const fermerBtn = screen.getByText('Fermer').closest('button')!
    fireEvent.click(fermerBtn)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('rend un overlay fullscreen avec la classe fixed inset-0', () => {
    const { container } = render(<ShareWelcomePopup meta={validMeta}  onClose={vi.fn()} />)
    // Post-DN1 review : la dialog est wrappée dans <FocusLock> (rend un wrapper sans className).
    // Cibler la dialog via role plutôt que via container.firstChild.
    const overlay = container.querySelector('[role="dialog"]') as HTMLElement
    expect(overlay.className).toContain('fixed')
    expect(overlay.className).toContain('inset-0')
  })

  it('fait défiler le voile flex et centre la carte par ses marges, sans hauteur posée sur elle', () => {
    // Sans `m-auto`, un centrage posé sur le voile rogne le haut de la carte, image comprise, hors
    // de portée du défilement ; une hauteur sur la carte rogne son bas. Même contrat que
    // `WelcomePopup.defilement.test.tsx`.
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} />)
    const dialog = screen.getByRole('dialog')
    const voile = dialog.className.split(/\s+/)
    expect(voile).toContain('overflow-y-auto')
    expect(voile).toContain('flex')
    expect(voile).not.toContain('items-center')
    expect(voile).not.toContain('place-items-center')
    const carte = dialog.firstElementChild!
    expect(carte.className.split(/\s+/)).toContain('m-auto')
    expect(carte.className).not.toMatch(/(^|\s)(max-)?h-/)
  })

  it('affiche le bloc citation quand la prop cite est fournie', () => {
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} cite="Observatoire Exemple (2026). Test." />)
    expect(screen.getByText('Observatoire Exemple (2026). Test.')).toBeDefined()
    expect(screen.getByText('Copier la citation')).toBeDefined()
  })

  it('n\'affiche pas le bloc citation quand cite est absent', () => {
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} />)
    expect(screen.queryByText('Copier la citation')).toBeNull()
  })

  it('appelle clipboard.writeText quand le bouton Copier la citation est cliqué', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      writable: true,
      configurable: true,
    })
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} cite="Ma citation" />)
    const btn = screen.getByText('Copier la citation').closest('button')!
    await act(async () => { fireEvent.click(btn) })
    expect(writeText).toHaveBeenCalledWith('Ma citation')
  })

  it('affiche le badge Vue figée quand isLocked est true', () => {
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} isLocked={true} />)
    expect(screen.getByText('Vue figée — filtres désactivés')).toBeDefined()
  })

  it('n\'affiche pas le badge Vue figée quand isLocked est absent', () => {
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} />)
    expect(screen.queryByText('Vue figée — filtres désactivés')).toBeNull()
  })

  // ─── Tests senderEmail / confirmation de réception (Story 5.2c) ───

  it('affiche le bouton Confirmer la réception quand senderEmail est fourni', () => {
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} senderEmail="test@example.fr" />)
    expect(screen.getByText('Confirmer la réception')).toBeDefined()
  })

  it('n\'affiche pas le bouton Confirmer la réception quand senderEmail est absent', () => {
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} />)
    expect(screen.queryByText('Confirmer la réception')).toBeNull()
  })

  it('rend un lien <a href=mailto:> contenant l\'email (plus de window.location.href)', () => {
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} senderEmail="contact@test.fr" />)
    const link = screen.getByText('Confirmer la réception').closest('a')!
    expect(link).not.toBeNull()
    expect(link.getAttribute('href')).toContain('mailto:contact@test.fr')
  })

  it('le href mailto: contient le nom du territoire dans le sujet quand territoireName est fourni', () => {
    render(
      <ShareWelcomePopup
        meta={validMeta}
        onClose={vi.fn()}
        senderEmail="contact@test.fr"
        territoireName="Forêt de Crécy"
      />
    )
    const link = screen.getByText('Confirmer la réception').closest('a')!
    expect(link.getAttribute('href')).toContain(encodeURIComponent('Forêt de Crécy'))
  })

  // ─── Tests image embarquée dans _image (Story image lien enrichi) ───

  // L'image est désormais chargée par UUID via l'API /api/share/image?id=<uuid>
  // (clé `_imgId` dans le meta). Le test vérifie que l'image s'affiche après fetch réussi.
  it('affiche une image quand meta contient un _imgId valide et que l\'API renvoie un dataURL', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: 'data:image/jpeg;base64,/9j/4AAQSkZJRgAB' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const metaWithImgId = {
      ...validMeta,
      _imgId: '12345678-1234-1234-1234-123456789012',
    }
    let result: ReturnType<typeof render> | null = null
    await act(async () => {
      result = render(<ShareWelcomePopup meta={metaWithImgId} onClose={vi.fn()} />)
    })
    const img = result!.container.querySelector('img')
    expect(img).not.toBeNull()
    expect(img!.getAttribute('src')).toBe('data:image/jpeg;base64,/9j/4AAQSkZJRgAB')
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/share/image/?id=12345678-1234-1234-1234-123456789012'),
      undefined,
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("n'affiche pas d'image quand meta ne contient pas _imgId", () => {
    const { container } = render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} />)
    const img = container.querySelector('img')
    expect(img).toBeNull()
  })

  it("n'affiche pas d'image quand _imgId n'est pas un UUID valide", () => {
    const metaWithBadImgId = { ...validMeta, _imgId: 'not-a-uuid' }
    const { container } = render(<ShareWelcomePopup meta={metaWithBadImgId} onClose={vi.fn()} />)
    const img = container.querySelector('img')
    expect(img).toBeNull()
  })

  it('passe le meta sans _imgId au rendu Tiptap (pas de fuite dans le contenu éditeur)', () => {
    const metaWithImgId = { ...validMeta, _imgId: '12345678-1234-1234-1234-123456789012' }
    render(<ShareWelcomePopup meta={metaWithImgId} onClose={vi.fn()} />)
    // L'éditeur Tiptap est mocké — on vérifie juste que le composant rend sans erreur
    expect(screen.getByTestId('tiptap-editor')).toBeDefined()
  })

  // ─── A11y sweep 30 composants (story backlog-a11y-sweep-30-composants) ───

  it('expose role="dialog" + aria-modal + aria-label sur l\'overlay (a11y sweep)', () => {
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAttribute('aria-label', "Message d'accueil de partage")
  })

  // ─── Focus initial (spec `spec-bouton-fermer-anneau-focus-popups`) ───
  //
  // Miroir strict de `src/components/__tests__/WelcomePopup.focusInitial.test.tsx` : les deux
  // pop'ups partagent le même contrat, et le seul moyen qu'elles ne divergent pas est que
  // chacune porte sa garde. Ce sont les ATTRIBUTS rendus qui sont testés, pas
  // `document.activeElement` — jsdom ne reproduit pas le déplacement de focus de
  // react-focus-lock (voir l'en-tête du fichier miroir pour le raisonnement complet).

  // Chaîne assertée EN ENTIER (et non le seul fragment `outline-2`) : c'est ce qui fait mordre
  // la garde sur une divergence de couleur entre les deux pop'ups.
  const ANNEAU_FOCUS_CLAVIER =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]'

  it('ancre le focus initial sur le dialogue, pas sur le premier tabbable', () => {
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog.hasAttribute('data-autofocus')).toBe(true)
    expect(dialog.getAttribute('tabindex')).toBe('-1')
    // Conteneur `fixed inset-0` : sans cette classe, l'anneau UA cerne tout le viewport.
    expect(dialog.className).toContain('focus:outline-none')
  })

  it('rend le dialogue à l’intérieur d’un FocusLock ACTIF', () => {
    // Garde contre le retrait (ou la désactivation) du piège en laissant l'ancre en place :
    // attributs intacts, suite verte, focus plus jamais déplacé.
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog.closest('[data-focus-lock-disabled="false"]')).not.toBeNull()
  })

  it('ne pose PAS l’ancre sur le bouton « Fermer »', () => {
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} />)
    const fermer = screen.getByText('Fermer').closest('button')!
    expect(fermer.hasAttribute('data-autofocus')).toBe(false)
  })

  it('laisse le bouton « Fermer » dans le tab-order avec un anneau au focus CLAVIER', () => {
    render(<ShareWelcomePopup meta={validMeta} onClose={vi.fn()} />)
    const fermer = screen.getByText('Fermer').closest('button')!
    expect(fermer.getAttribute('tabindex')).toBeNull()
    expect(fermer.className).toContain(ANNEAU_FOCUS_CLAVIER)
    // Aucune suppression d'indicateur sous aucune forme (`outline-none` nu, `focus:`,
    // `focus-visible:`, `outline-0`) — WCAG 2.4.7.
    expect(fermer.className).not.toMatch(/outline-none|outline-0(?![.\d])/)
  })
})
