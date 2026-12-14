// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `PiluleStatutCarte` (story `backlog-statuts-s5`).
 *
 * Ce que ces tests tiennent, et que rien d'autre ne tient :
 *  - la pilule est une PORTE (lien), ancrée sur le bloc statuts de la fiche (AC3) ;
 *  - le marqueur compte les AUTRES lignes, est NON coloré, et n'existe jamais seul (AC2, D2) ;
 *  - le libellé dit « Liste rouge » et jamais « statuts de conservation » (F2) ;
 *  - la cible tactile fait 44 × 24 et pas 44 × 44 (D3) ;
 *  - aucune couleur hors échelle UICN (AC1).
 */
import React from 'react'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PiluleStatutCarte, libellePilule } from '../PiluleStatutCarte'
import { ANCRE_STATUTS_ESPECE, especeFicheHref } from '@/lib/ficheRoutes'
import { IUCN_OFFICIAL } from '@/lib/iucnColors'
import { stripComments } from '@/test/stripComments'

const HREF = especeFicheHref(2938, '/especes', ANCRE_STATUTS_ESPECE)

const base = {
  titre: 'Faucon pèlerin',
  href: HREF,
}

describe('PiluleStatutCarte — une porte, pas un ornement (AC3)', () => {
  it('rend un LIEN vers la fiche, ancré sur le bloc statuts', () => {
    render(<PiluleStatutCarte {...base} code="VU" portee="Nationale" nbStatuts={1} />)
    const lien = screen.getByRole('link')
    expect(lien.getAttribute('href')).toBe('/espece/2938?from=%2Fespeces#statuts-espece')
    expect(lien.getAttribute('href')).toContain(`#${ANCRE_STATUTS_ESPECE}`)
  })

  it("l'aria-label nomme la catégorie, la portée ET l'espèce", () => {
    render(<PiluleStatutCarte {...base} code="VU" portee="Nationale" nbStatuts={1} />)
    const lien = screen.getByRole('link')
    const label = lien.getAttribute('aria-label') ?? ''
    expect(label).toContain('Vulnérable')
    expect(label).toContain('Liste rouge nationale')
    // ⚠️ Sans le nom, c'est le seul contrôle de la card qu'un lecteur d'écran annonce sans dire
    // DE QUOI il s'agit — le piège a11y déjà corrigé sur l'overlay de sélection.
    expect(label).toContain('Faucon pèlerin')
  })

  it('le `title` est un COMPLÉMENT : tout ce qu\'il dit est dans l\'aria-label (AC4)', () => {
    render(<PiluleStatutCarte {...base} code="EN" portee="Européenne" nbStatuts={3} />)
    const lien = screen.getByRole('link')
    const title = lien.getAttribute('title') ?? ''
    const label = lien.getAttribute('aria-label') ?? ''
    for (const fragment of ['En danger', 'Liste rouge européenne', '3 statuts Liste rouge']) {
      expect(title).toContain(fragment)
      expect(label).toContain(fragment)
    }
  })

  it('portée absente ⇒ « Liste rouge » nu, jamais une portée inventée', () => {
    render(<PiluleStatutCarte {...base} code="VU" portee={null} nbStatuts={1} />)
    const label = screen.getByRole('link').getAttribute('aria-label') ?? ''
    expect(label).toContain('Liste rouge')
    expect(label).not.toMatch(/nationale|régionale|européenne|mondiale/i)
  })
})

describe('PiluleStatutCarte — le marqueur (AC2)', () => {
  it('plusieurs lignes ⇒ marqueur `+N` comptant les AUTRES', () => {
    render(<PiluleStatutCarte {...base} code="LC" portee="Nationale" nbStatuts={4} />)
    expect(screen.getByText('+3')).toBeInTheDocument()
  })

  it('une seule ligne ⇒ AUCUN marqueur', () => {
    const { container } = render(
      <PiluleStatutCarte {...base} code="LC" portee="Nationale" nbStatuts={1} />
    )
    expect(container.textContent).toBe('LC')
  })

  it('nombre absent ou incohérent ⇒ aucun marqueur (jamais un `+NaN`)', () => {
    for (const n of [undefined, null, 0, Number.NaN]) {
      const { container, unmount } = render(
        <PiluleStatutCarte {...base} code="LC" nbStatuts={n as number | null | undefined} />
      )
      expect(container.textContent).toBe('LC')
      unmount()
    }
  })

  it('⛔ le marqueur n\'est JAMAIS coloré — il ne concurrence pas la pastille', () => {
    render(<PiluleStatutCarte {...base} code="VU" portee="Nationale" nbStatuts={4} />)
    const marqueur = screen.getByText('+3')
    // Ni fond, ni couleur inline : la seule teinte de ce contrôle est celle de l'échelle UICN.
    expect(marqueur.getAttribute('style')).toBeFalsy()
    expect(marqueur.className).not.toMatch(/bg-/)
  })

  it('le marqueur est `aria-hidden` : l\'aria-label porte déjà le nombre', () => {
    render(<PiluleStatutCarte {...base} code="VU" portee="Nationale" nbStatuts={4} />)
    expect(screen.getByText('+3').getAttribute('aria-hidden')).toBe('true')
  })
})

describe('PiluleStatutCarte — jamais de porte vide (D2)', () => {
  it.each([null, undefined, '', 'NA', 'NE', 'ZZZ'])(
    'code %s ⇒ ni pastille ni lien (pas de contrôle focusable invisible)',
    (code) => {
      const { container } = render(
        <PiluleStatutCarte {...base} code={code as string | null} nbStatuts={5} />
      )
      expect(container.firstChild).toBeNull()
    }
  )

  it('⛔ aucun marqueur ORPHELIN : 4 statuts sans pastille affichable ⇒ rien', () => {
    // 170 espèces d'une base réelle sont dans ce cas (code retenu `NA`/`NE`). Un « +4 » seul ne dirait
    // ni de quoi il parle ni quelle en est la gravité. Le remède est un correctif de SÉLECTION,
    // pas de rendu — décision D2 du cadrage.
    const { container } = render(<PiluleStatutCarte {...base} code="NA" nbStatuts={4} />)
    expect(container.firstChild).toBeNull()
    expect(container.textContent).toBe('')
  })
})

describe('PiluleStatutCarte — couleurs et cible tactile', () => {
  it('AC1 — la pastille porte la couleur UICN officielle, y compris les codes « disparu »', () => {
    for (const code of ['RE', 'EX', 'EW', 'CR*', 'CR', 'VU']) {
      const { unmount } = render(<PiluleStatutCarte {...base} code={code} nbStatuts={1} />)
      const style = screen.getByText(code).getAttribute('style') ?? ''
      // La couleur vient de la palette pivot, pas d'un `default` silencieux (AC6) — et
      // surtout pas de `IUCN_OFFICIAL_FALLBACK`, la teinte des non-évaluées.
      expect(style).toContain(hexToRgbFragment(IUCN_OFFICIAL[code]))
      unmount()
    }
  })

  it('D3 — cible 44 px de LARGE × 24 px de HAUT (jamais 44 de haut)', () => {
    render(<PiluleStatutCarte {...base} code="VU" nbStatuts={1} />)
    const lien = screen.getByRole('link')
    expect(lien.className).toContain('min-w-11')
    expect(lien.className).toContain('min-h-6')
    // ⚠️ 44 px de HAUT couvrirait la card entière (68 px, 3 lignes) et volerait au bouton de
    // sélection les clics du titre : « je sélectionne » deviendrait « je quitte la page ».
    expect(lien.className).not.toContain('min-h-11')
    expect(lien.className).not.toContain('h-11')
  })

  it('⛔ le rembourrage est EN FLUX, jamais un calque absolu débordant sur le titre', () => {
    render(<PiluleStatutCarte {...base} code="VU" nbStatuts={1} />)
    expect(screen.getByRole('link').className).not.toMatch(/\babsolute\b/)
  })

  it('le lien réactive `pointer-events` (le contenu de la card est inerte)', () => {
    render(<PiluleStatutCarte {...base} code="VU" nbStatuts={1} />)
    expect(screen.getByRole('link').className).toContain('pointer-events-auto')
  })
})

describe('libellePilule — « Liste rouge », jamais « statuts de conservation » (F2)', () => {
  it('le compte porte sur les lignes LR et le libellé le dit', () => {
    // 712 espèces sur 2 415 portent PLUS de statuts de conservation que de lignes LR
    // (Sonneur à ventre jaune : 4 lignes LR, 14 statuts). Annoncer « statuts de conservation »
    // sur un compte de lignes LR mentirait sur elles.
    expect(libellePilule('VU', 'Nationale', 4)).toContain('4 statuts Liste rouge')
    expect(libellePilule('VU', 'Nationale', 4)).not.toContain('conservation')
  })

  it('un seul statut ⇒ pas de décompte dans la phrase', () => {
    expect(libellePilule('VU', 'Nationale', 1)).toBe('VU — Vulnérable, Liste rouge nationale')
  })

  /**
   * WCAG 2.5.3 « Label in Name », **niveau A** : le seul texte VISIBLE de ce contrôle est le code
   * (`VU`). S'il n'ouvre pas le nom accessible, « cliquer VU » en commande vocale ne matche rien
   * et la pilule devient inatteignable à la voix. La story argumente longuement sur un critère AA
   * (2.5.8, cible tactile) et manquait celui-ci, qui coûtait une concaténation.
   */
  it('le nom accessible commence par le code VISIBLE (WCAG 2.5.3, niveau A)', () => {
    expect(libellePilule('VU', 'Nationale', 1).startsWith('VU')).toBe(true)
    expect(libellePilule('lc', null, 1).startsWith('LC')).toBe(true)
    // `CR*` n'a volontairement pas de libellé court (décision C1) : le code ne se répète pas.
    expect(libellePilule('CR*', 'Nationale', 1)).toBe('CR*, Liste rouge nationale')
  })

  it("⛔ aucun composant du dossier n'écrit « statuts de conservation » sur ce compte", () => {
    const ici = path.dirname(fileURLToPath(import.meta.url))
    const src = readFileSync(path.join(ici, '..', 'PiluleStatutCarte.tsx'), 'utf8')
    // ⚠️ **Le code ENTIER, découpé de ses commentaires** — l'ancienne version ne balayait que les
    // gabarits PORTANT une interpolation (`/`[^`]*\$\{[^`]*`/g`) : une chaîne simple
    // `', 3 statuts de conservation'`, ou une concaténation, passait à travers et l'`aria-label`
    // mentait sur les 712 espèces mesurées. Le découpage est le module PARTAGÉ de `src/test/`,
    // celui-là même qu'INV-003 et INV-007 ont adopté après avoir été aveugles sur 89 et 21 lignes.
    expect(stripComments(src)).not.toContain('statuts de conservation')
  })
})

/** `style` sérialisé par jsdom : les hex courts sortent en `rgb(...)`. */
function hexToRgbFragment(hex: string): string {
  const n = hex.replace('#', '')
  const r = parseInt(n.slice(0, 2), 16)
  const g = parseInt(n.slice(2, 4), 16)
  const b = parseInt(n.slice(4, 6), 16)
  return `rgb(${r}, ${g}, ${b})`
}
