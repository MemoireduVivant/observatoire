// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import SoignerApercu from '../SoignerApercu'

/**
 * Étage 1 — les deux contrats que le `Disclosure` lui impose (revue 14-3).
 *
 * Cet étage est DÉMONTÉ dès qu'on replie son tiroir (`Disclosure` démonte son contenu, ce qui est
 * voulu : c'est ce qui rend AC2/AC10 vérifiables en « absent du DOM »). Ni `PartageRapideTab` ni
 * `LienTab` ne subissaient ça — c'étaient des onglets, montés tant qu'actifs. Deux bugs bloquants
 * en découlaient, verrouillés ici :
 *
 *  1. LIFTING STATE — replier pendant un upload laissait `isLinkReady=false` chez le parent POUR
 *     TOUJOURS (bouton Copier mort + spinner perpétuel, sans upload visible pour l'expliquer).
 *  2. ÉTAT PERDU — l'image et le message étaient des états locaux, alors que le LIEN, lui, les
 *     gardait. Replier/rouvrir remontait un éditeur vierge avec `imageId=null`, et la frappe
 *     suivante écrasait silencieusement `_imgId` : l'image sortait du lien sans un mot.
 *
 * (Le mock Tiptap garde ce fichier centré sur ces contrats — l'éditeur réel est exercé par
 * `PartagerTab.test.tsx`.)
 */

vi.mock('@tiptap/react', () => ({
  useEditor: (opts: { content?: unknown }) => ({
    getJSON: () => (opts.content && typeof opts.content === 'object' ? opts.content : {}),
    getText: () => '',
    isActive: () => false,
    chain: () => ({ focus: () => ({ setLink: () => ({ run: () => {} }), toggleBold: () => ({ run: () => {} }) }) }),
  }),
  EditorContent: () => <div data-testid="editor" />,
}))

const IMG = 'b3f1c2d4-5e6f-7a8b-9c0d-1e2f3a4b5c6d'

describe('Étage 1 — contrat de lifting state', () => {
  it('rend la main (`ready = true`) à son démontage', async () => {
    const onLinkReadyChange = vi.fn()
    const { unmount } = render(
      <SoignerApercu tiptapCharCount={0} initialContent={null} onContentChange={vi.fn()} onLinkReadyChange={onLinkReadyChange} />
    )
    await act(async () => {})
    onLinkReadyChange.mockClear()

    unmount()
    // Sans le cleanup, un `false` émis pendant un upload restait la dernière valeur connue du
    // parent — définitivement, puisque plus personne n'était monté pour la corriger.
    expect(onLinkReadyChange).toHaveBeenCalledWith(true)
  })
})

describe('Étage 1 — l’état survit au repli parce qu’il est restauré depuis le tronc', () => {
  it('remonté avec un `_imgId` au meta, il sait que l’image est toujours dans le lien', async () => {
    render(
      <SoignerApercu
        tiptapCharCount={12}
        initialContent={{ type: 'doc', content: [], _imgId: IMG }}
        onContentChange={vi.fn()}
        onLinkReadyChange={vi.fn()}
      />
    )
    await act(async () => {})

    // Le sélecteur de fichier réapparaissait comme si aucune image n'existait — invitant à en
    // réuploader une, alors que le lien en portait déjà une.
    expect(screen.getByText(/image d’en-tête active/i)).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('remonté avec un `_imgId`, une frappe ne fait PAS sortir l’image du lien', async () => {
    const onContentChange = vi.fn()
    render(
      <SoignerApercu
        tiptapCharCount={12}
        initialContent={{ type: 'doc', content: [], _imgId: IMG }}
        onContentChange={onContentChange}
        onLinkReadyChange={vi.fn()}
      />
    )
    await act(async () => {})

    // L'effet de propagation du montage rejoue le contenu vers le tronc : il DOIT reconduire
    // `_imgId`. Avant le correctif, `imageId` repartait à `null` et ce même chemin retirait
    // l'image du lien en silence.
    expect(onContentChange).toHaveBeenCalled()
    const [content] = onContentChange.mock.calls[onContentChange.mock.calls.length - 1]
    expect((content as Record<string, unknown>)._imgId).toBe(IMG)
  })
})
