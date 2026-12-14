// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import RepresentationTooltip from '../RepresentationTooltip'
import { EXPORT_EXCLUDE_ATTR, isExcludedFromExportCapture } from '@/utils/exportCaptureFilter'

/**
 * Story backlog-especes-repr-polish (Commit 4) — tooltip partagé, surface OPAQUE.
 * ⚠️ Honnêteté : l'opacité RÉELLE ne se teste pas en jsdom (pas de layout/paint) → on assert sur la
 * CLASSE `.modern-card-solid` (fond opaque `#f3f4f6`, globals.css) + le marqueur `.repr-tooltip`, plus
 * le contenu (nom + « X espèces observées », jamais « biodiversité »). Vérif visuelle en complément.
 */
describe('RepresentationTooltip — surface opaque partagée', () => {
  it("porte le marqueur d'exclusion d'export sur sa RACINE (spec-export-png-sans-infobulle)", () => {
    // Les 5 représentations `/especes` posent cette infobulle dans un overlay maison en
    // `z-index:30` — HORS de la signature du `TooltipWrapper` Nivo. Le marqueur est donc le SEUL
    // mécanisme qui la tient hors des PNG : sans lui, le filet générique ne la voit pas.
    const { container } = render(
      <RepresentationTooltip name="Aves" rang="classe" count={1234} color="#1f8fb0" />
    )
    const root = container.firstElementChild as HTMLElement
    expect(root.hasAttribute(EXPORT_EXCLUDE_ATTR)).toBe(true)
    expect(isExcludedFromExportCapture(root)).toBe(true)
  })

  it('applique la surface OPAQUE (.modern-card-solid + .repr-tooltip)', () => {
    const { container } = render(
      <RepresentationTooltip name="Aves" rang="classe" count={1234} color="#1f8fb0" />
    )
    const card = container.querySelector('.repr-tooltip')
    expect(card).not.toBeNull()
    expect(card!.classList.contains('modern-card-solid')).toBe(true)
  })

  it('affiche le libellé, le rang et « X espèces observées » (jamais « biodiversité »/« observations »)', () => {
    const { container } = render(
      <RepresentationTooltip name="Aves" rang="classe" count={1234} color="#1f8fb0" />
    )
    const text = container.textContent ?? ''
    expect(text).toMatch(/espèces observées/)
    expect(text).toContain('Classe')
    expect(text).not.toMatch(/biodiversité/i)
    // Nombre formaté (formatNumberFull) — au moins les chiffres présents.
    expect(text).toMatch(/1[\s  ]?234/)
  })

  it('nom vernaculaire présent → titre FR + surtitre scientifique ; absent → scientifique seul', () => {
    // "Aves" est traduit en FR par translateTaxonLabel → surtitre scientifique "Aves" visible.
    const withVern = render(
      <RepresentationTooltip name="Aves" rang="classe" count={2} color="#111111" />
    )
    expect(withVern.container.textContent).toContain('Aves')

    // Un nom sans traduction FR (identité) → pas de surtitre dupliqué, juste le scientifique.
    const noVern = render(
      <RepresentationTooltip name="Zzztaxoninconnu" rang="famille" count={1} color="#111111" />
    )
    const occurrences = (noVern.container.textContent?.match(/Zzztaxoninconnu/g) ?? []).length
    expect(occurrences).toBe(1)
  })

  it('accorde le pluriel (1 espèce observée)', () => {
    const { container } = render(
      <RepresentationTooltip name="Turdidae" rang="famille" count={1} color="#111111" />
    )
    expect(container.textContent).toMatch(/1\s?espèce observée/)
    expect(container.textContent).not.toMatch(/espèces observées/)
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D4-5, D-N10) : le latin d'un rang supra est en ROMAIN dans le
 * surtitre ; l'italique ne vaut que du genre vers le bas. Le titre d'un bucket est son libellé de
 * rang, jamais le jeton d'identité « Inconnu » (régression de `backlog-arbre-inconnu-libelle-honnete`).
 */
describe('RepresentationTooltip — nom français, latin en second (D-N1, D-N10)', () => {
  it('Aves : « Oiseaux » en titre, « Aves » en surtitre ROMAIN', () => {
    const { getByTestId } = render(<RepresentationTooltip name="Aves" rang="classe" count={2} color="#111" />)
    expect(getByTestId('repr-tooltip-titre').textContent).toBe('Oiseaux')
    const surtitre = getByTestId('repr-tooltip-surtitre')
    expect(surtitre.textContent).toBe('Aves')
    expect(surtitre.style.fontStyle).toBe('normal')
  })

  it('famille absente du fichier : le latin seul, une fois, en romain, sans surtitre', () => {
    const { container, queryByTestId, getByTestId } = render(
      <RepresentationTooltip name="Succineidae" rang="famille" count={3} color="#111" />
    )
    expect(queryByTestId('repr-tooltip-surtitre')).toBeNull()
    expect(getByTestId('repr-tooltip-titre').style.fontStyle).toBe('')
    expect((container.textContent?.match(/Succineidae/g) ?? []).length).toBe(1)
  })

  it('espèce sans nom français : le latin seul, une fois, en ITALIQUE', () => {
    const { container, getByTestId, queryByTestId } = render(
      <RepresentationTooltip name="Xus yus" rang="espece" count={1} color="#111" />
    )
    expect(queryByTestId('repr-tooltip-surtitre')).toBeNull()
    expect(getByTestId('repr-tooltip-titre').style.fontStyle).toBe('italic')
    expect((container.textContent?.match(/Xus yus/g) ?? []).length).toBe(1)
  })

  it('bucket « rang non renseigné » : le libellé du rang en titre, jamais le jeton « Inconnu »', () => {
    const { container, getByTestId, queryByTestId } = render(
      <RepresentationTooltip name="Inconnu" rang="classe" isUnknown count={7} color="#111" />
    )
    expect(getByTestId('repr-tooltip-titre').textContent).toBe('Classe non renseignée')
    expect(queryByTestId('repr-tooltip-surtitre')).toBeNull()
    expect(container.textContent).not.toMatch(/Inconnu/)
  })
})
