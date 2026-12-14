// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-09 (AC2) : le menu et le h1 de chaque page lisent la MÊME icône, dans le
 * registre `adminNav.ts`.
 *
 * Avant le registre, quatre pages portaient une icône de h1 différente de leur entrée de menu
 * (Identité, Couleurs, Territoires, Fonctionnalités) : deux listes divergent au premier écran
 * ajouté. La story 14a réorganise le menu dans ce seul registre.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { render } from '@testing-library/react'
import { AdminSidebar } from '../AdminSidebar'
import { AdminPage } from '../kit/AdminPage'
import {
  NAV_ITEMS,
  OPERATOR_NAV_ITEMS,
  GROUPES_NAV,
  cheminDePage,
  groupesVisibles,
  hrefDepuisChemin,
  mondeDePage,
} from '../adminNav'
import { stripComments } from '@/test/stripComments'

vi.mock('next/navigation', () => ({ usePathname: () => '/admin' }))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

function nomIcone(svg: Element | null | undefined): string | undefined {
  return svg ? [...svg.classList].find((c) => c.startsWith('lucide-')) : undefined
}

describe('registre de navigation admin', () => {
  it('chaque entrée a une icône distincte', () => {
    const icones = [...NAV_ITEMS, ...OPERATOR_NAV_ITEMS].map((i) => i.icon)
    expect(new Set(icones).size).toBe(icones.length)
  })

  it('AdminSidebar et AdminPage rendent la même icône pour chaque href', () => {
    const { container } = render(<AdminSidebar isOperator />)
    for (const { href, label } of [...NAV_ITEMS, ...OPERATOR_NAV_ITEMS]) {
      const lien = container.querySelector(`nav a[href="${href}"]`)
      const iconeMenu = nomIcone(lien?.querySelector('svg'))
      expect(iconeMenu, `entrée de menu ${href}`).toBeDefined()

      const page = render(
        <AdminPage titre={label} description="Phrase." href={href}>
          <p>contenu</p>
        </AdminPage>,
      )
      const iconePage = nomIcone(page.container.querySelector('h1 svg'))
      expect(iconePage, `h1 de ${href}`).toBe(iconeMenu)
      page.unmount()
    }
  })

  it("AdminSidebar ne déclare plus sa propre liste : il lit le registre", () => {
    const src = stripComments(
      fs.readFileSync(path.resolve(__dirname, '..', 'AdminSidebar.tsx'), 'utf8'),
    )
    expect(src).not.toMatch(/\bconst\s+(?:OPERATOR_)?NAV_ITEMS\s*=/)
    expect(src).toMatch(/from\s+['"]\.\/adminNav['"]/)
  })
})

describe('registre de navigation admin — groupes par monde (story backlog-admin-14a)', () => {
  it('six groupes, dans l’ordre de l’arbre final', () => {
    expect(GROUPES_NAV.map((g) => g.label)).toEqual(['Général', 'Apparence', 'Territoires', 'Espèces', 'Fonctions et suivi', 'Sécurité'])
  })

  it('aucune page n’est dans deux groupes, et chaque href est unique', () => {
    const hrefs = [...NAV_ITEMS, ...OPERATOR_NAV_ITEMS].map((e) => e.href)
    expect(new Set(hrefs).size).toBe(hrefs.length)
  })

  it('chaque entrée du registre a sa page `page.tsx` (le menu ne mène nulle part de mort)', () => {
    const racine = path.resolve(__dirname, '..', '..', '..', 'app')
    for (const { href } of [...NAV_ITEMS, ...OPERATOR_NAV_ITEMS]) {
      expect(fs.existsSync(path.join(racine, href, 'page.tsx')), href).toBe(true)
    }
  })

  it('cheminDePage : « Groupe › Page », sans répéter un groupe homonyme de sa page', () => {
    expect(cheminDePage('/admin/territoires/graphiques')).toEqual(['Territoires', 'Graphiques'])
    expect(cheminDePage('/admin/especes/graphiques')).toEqual(['Espèces', 'Graphiques'])
    expect(cheminDePage('/admin')).toEqual(['Accueil'])
    expect(cheminDePage('/admin/securite')).toEqual(['Sécurité'])
    expect(cheminDePage('/admin/login')).toBeNull()
  })

  it('hrefDepuisChemin tolère la barre finale (`trailingSlash: true`) et refuse l’inconnu', () => {
    expect(hrefDepuisChemin('/admin/fiches/')).toBe('/admin/fiches')
    expect(hrefDepuisChemin('/admin/fiches')).toBe('/admin/fiches')
    expect(hrefDepuisChemin('/admin/login/')).toBeNull()
    expect(hrefDepuisChemin(null)).toBeNull()
  })

  it('mondeDePage : les groupes Territoires et Espèces portent leur monde, Général n’en porte pas', () => {
    expect(mondeDePage('/admin/territoires/carte-accueil')).toBe('territoire')
    expect(mondeDePage('/admin/especes/fiche')).toBe('espece')
    expect(mondeDePage('/admin/partage')).toBeUndefined()
  })

  it('groupesVisibles : le groupe du monde non publié disparaît, les autres restent', () => {
    expect(groupesVisibles('dual').map((g) => g.id)).toEqual(GROUPES_NAV.map((g) => g.id))
    expect(groupesVisibles('territoire').map((g) => g.id)).not.toContain('especes')
    expect(groupesVisibles('espece').map((g) => g.id)).not.toContain('territoires')
    expect(groupesVisibles('territoire').map((g) => g.id)).toContain('general')
  })
})
