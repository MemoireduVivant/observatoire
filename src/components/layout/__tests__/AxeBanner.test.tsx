// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — src/components/layout/AxeBanner.tsx
 * Story backlog-toggle-monde-titre (AC7, AC13, AC15) · story 25-6 (AC3, AC5, AC6).
 *
 * Le bandeau était dupliqué ×4 : ces tests sont la garantie que les 4 sites
 * partagent bien UNE structure, et que les contrats a11y du switch de bascule
 * (position, mono-monde, parité de contrat) ne régressent pas.
 *
 * ⚠️ 25-6 a SUPPRIMÉ ~19 tests portant sur la machine à écrire (révélation au
 * survol, deux états survol/focus, coupure au clic, gating `prefers-reduced-motion`).
 * Ce n'est pas un dommage collatéral, c'est le livrable : l'effet n'existe plus, et
 * des tests qui décrivent un comportement disparu coûtent plus cher qu'un fichier
 * plus court. Le seul rescapé de ce lot est le grep `motion-reduce:` — il reste
 * vrai, gratuit, et la règle qu'il protège vaut pour tout ce qui sera ajouté ici.
 */
import React from 'react'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import AxeBanner from '../AxeBanner'
import { PreviewProvider } from '@/components/PreviewProvider'
import { publierPreviewCourant } from '@/lib/previewFetch'
import { expectNoA11yViolations } from '@/test/axe'
import { stripComments } from '@/test/stripComments'

let mockPathname = '/territoires'
vi.mock('next/navigation', () => ({ usePathname: () => mockPathname }))

// ⚠️ Le mock de `next/link` reste NÉCESSAIRE : c'est `AxeSwitch`, rendu à
// l'intérieur, qui monte le lien. Celui d'`usePrefersReducedMotion` est parti avec
// la machine à écrire — `AxeBanner` n'appelle plus aucun hook.
vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _p, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mockPathname = '/territoires'
})

const base = {
  title: 'Observatoire au territoire',
  subtitle: 'Données du tenant',
  otherTitle: 'Observatoire à l’espèce',
  showAxeToggle: true,
} as const

// ─────────────────────────────────────────────────────────────────────────────
// Story backlog-mobile-1-accueils-deux-cadres — le variant `mobile` EST l'en-tête étroit.
// Il remplace le bandeau à une ligne de 28-4.3a ET la rangée `AccueilKpiRow` (supprimée),
// dont les contrats sont repris ici : hauteur FIXE, `p-0`, pas d'`overflow-hidden`,
// `data-kpi-valeur`, asymétrie d'`aria-live` décidée dans les deux sens, aucun hook de seuil.
// ⚠️ jsdom n'applique aucun CSS : ces tests prouvent le CÂBLAGE ; la géométrie (deux cadres,
// hauteur d'en-tête, titre sur deux lignes au plus) est prouvée par
// `e2e/mobile/accueils-deux-cadres-backlog-mobile-1.spec.ts`.
// ─────────────────────────────────────────────────────────────────────────────

const CELLULES = [
  { valeur: '5 040 485', libelle: 'Observations' },
  { valeur: '9 555', libelle: 'Espèces' },
] as const

const DECLENCHEUR = (
  // Sans `aria-controls` : la cible (le tiroir) appartient à l'accueil, pas à ce composant.
  <button type="button" className="p-3 min-w-[60px] h-full">
    Menu
  </button>
)

function monterEtroit(extra: Partial<React.ComponentProps<typeof AxeBanner>> = {}) {
  return render(
    <AxeBanner variant="mobile" {...base} cellulesKpi={CELLULES} declencheur={DECLENCHEUR} {...extra} />,
  )
}

/** Les lignes de l'en-tête = enfants directs du conteneur intérieur de la card. */
const lignesEnTete = (container: HTMLElement) =>
  Array.from(container.querySelector('.modern-card')!.firstElementChild!.children) as HTMLElement[]

const jetons = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/)

describe('backlog-mobile-1 · l’en-tête étroit : une card, des lignes à hauteur FIXE', () => {
  it('une seule `.modern-card`, `p-0`, sans `overflow-hidden`', () => {
    const { container } = monterEtroit()
    const cartes = container.querySelectorAll('.modern-card')
    expect(cartes, 'D1 : titre et commandes dans UN cadre').toHaveLength(1)
    expect(jetons(cartes[0])).toContain('p-0')
    expect(
      jetons(cartes[0]),
      'un clip rognerait le panneau du sélecteur de représentation (378,6 px dans 40), le badge ' +
        'du déclencheur et les anneaux de focus, et rendrait muet un débordement réel',
    ).not.toContain('overflow-hidden')
  })

  it('deux lignes `h-11` sans ligne de contexte, une troisième `h-10` avec — jamais un `min-h-*`', () => {
    const { container, unmount } = monterEtroit()
    const deux = lignesEnTete(container)
    expect(deux.map(l => jetons(l).find(t => /^h-/.test(t)))).toEqual(['h-11', 'h-11'])
    unmount()

    const { container: c3 } = monterEtroit({ ligneContexte: <span>fil</span> })
    const trois = lignesEnTete(c3)
    expect(trois.map(l => jetons(l).find(t => /^h-/.test(t)))).toEqual(['h-11', 'h-11', 'h-10'])
    for (const l of trois) {
      expect(
        jetons(l).some(t => /^min-h-/.test(t)),
        'un plancher empêche la ligne de rétrécir, jamais de GRANDIR : 4 px de chrome annulent un ' +
          'zoom ×8 (26-11sexies)',
      ).toBe(false)
    }
  })

  it('le titre ENTIER est le nom du `<h1>` ; aucun sous-titre dans l’en-tête', () => {
    monterEtroit()
    expect(screen.getByRole('heading', { level: 1, name: 'Observatoire au territoire' })).toBeInTheDocument()
    expect(
      document.body.textContent,
      'le sous-titre est rendu en tête du tiroir de chaque accueil (28-4.3a, AC4bis), jamais ici',
    ).not.toContain('Données du tenant')
  })

  it('bascule, cellules KPI et déclencheur sur la ligne 2, dans cet ordre', () => {
    const { container } = monterEtroit()
    const ligne2 = lignesEnTete(container)[1]
    expect(within(ligne2).getByRole('navigation', { name: 'Changer de monde' })).toBeInTheDocument()
    expect(ligne2.querySelectorAll('[data-kpi-valeur]')).toHaveLength(2)
    expect(within(ligne2).getByRole('button', { name: 'Menu' })).toBeInTheDocument()
  })

  it('D4 — les cellules KPI sont `sr-only` en petit, jamais retirées du DOM, et la ligne porte sa valve', () => {
    const { container } = monterEtroit()
    const valeurs = container.querySelectorAll('[data-kpi-valeur]')
    expect(Array.from(valeurs).map(v => v.textContent)).toEqual(['5 040 485', '9 555'])
    const bloc = valeurs[0].parentElement!.parentElement!
    expect(jetons(bloc)).toContain('max-sm:sr-only')
    const src = readFileSync(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../AxeBanner.tsx'),
      'utf-8',
    )
    const ligne = src.split('\n').find(l => l.includes('max-sm:sr-only'))!
    expect(ligne, 'exception D6-bis : la valve nomme sa ligne de la liste fermée').toMatch(
      /d6-bis: compteurs-accueils/,
    )
  })

  it('`annonceValeurs` : `aria-live="polite"` SUR chaque valeur (espèce)', () => {
    const { container } = monterEtroit({ annonceValeurs: true })
    const vivants = container.querySelectorAll('[aria-live="polite"]')
    expect(vivants).toHaveLength(2)
    for (const v of vivants) expect(v.hasAttribute('data-kpi-valeur')).toBe(true)
  })

  it('TÉMOIN NÉGATIF — aucun `aria-live` par défaut (territoire : chiffres statiques)', () => {
    const { container } = monterEtroit()
    expect(container.querySelector('[aria-live]')).toBeNull()
  })

  it('AC7 — logo à `scale_mobile = 3` : plafonné AU RENDU au plafond résolu, donnée intacte', () => {
    const logo = { data: 'data:image/png;base64,AAAA', alt: 'Logo', scale_mobile: 3, scale_desktop: 3 }
    const { container, unmount } = monterEtroit({ logoConfig: logo as never })
    const img = container.querySelector('img')!
    // Story backlog-admin-32 (AC4) : sans `marge_min_mobile`, la marge par défaut (12) rend le
    // plafond d'avant, 44 px, et aucune marge négative.
    expect(img.style.maxHeight).toBe('44px')
    expect(img.style.getPropertyValue('margin-block')).toBe('0px')
    expect(jetons(img)).not.toContain('max-h-11')
    // La hauteur demandée reste 64 × 3 : le plafond est une contrainte de mise en page.
    expect(img.style.height).toBe('192px')
    unmount()

    // Témoin : en large, rien ne change (56 × 3, aucun plafond).
    const { container: large } = render(<AxeBanner variant="desktop" {...base} logoConfig={logo as never} />)
    const imgLarge = large.querySelector('img')!
    expect(imgLarge.style.height).toBe('168px')
    expect(imgLarge.style.maxHeight).toBe('')
  })

  it('backlog-admin-32 (AC4) — marge 4 : plafond 60 px, le logo mord 8 px en haut et en bas ; les lignes gardent leur hauteur', () => {
    const logo = { data: 'data:image/png;base64,AAAA', alt: 'Logo', scale_mobile: 3, marge_min_mobile: 4 }
    const { container } = monterEtroit({ logoConfig: logo as never, ligneContexte: <span>fil</span> })
    const img = container.querySelector('img')!
    expect(img.style.maxHeight).toBe('60px')
    expect(img.style.getPropertyValue('margin-block')).toBe('-8px')
    expect(img.style.height).toBe('192px')
    const lignes = lignesEnTete(container)
    expect(lignes.map((l) => jetons(l).find((j) => /^h-\d+$/.test(j)))).toEqual(['h-11', 'h-11', 'h-10'])
  })

  it('mono-monde : ni bascule, ni réserve ; la ligne 2 garde sa hauteur', () => {
    const { container } = monterEtroit({ showAxeToggle: false })
    expect(screen.queryByRole('navigation', { name: 'Changer de monde' })).toBeNull()
    expect(jetons(lignesEnTete(container)[1])).toContain('h-11')
  })

  it('TÉMOIN NÉGATIF — ni `AxeBanner` ni `TitreEtroit` n’importent de hook de seuil (G10)', () => {
    const here = path.dirname(fileURLToPath(import.meta.url))
    for (const f of ['../AxeBanner.tsx', '../TitreEtroit.tsx']) {
      const src = stripComments(readFileSync(path.resolve(here, f), 'utf-8'))
      expect(src, `${f} : la réponse à la largeur est CSS ; le titre mesure une BOÎTE`).not.toMatch(
        /useMediaQuery|useIsMobile|matchMedia|responsive\/breakpoints/,
      )
    }
  })

  it('a11y — aucune violation axe sur l’en-tête étroit complet', async () => {
    const { container } = monterEtroit({ annonceValeurs: true, ligneContexte: <span>fil</span> })
    await expectNoA11yViolations(container)
  })
})

describe('TÉMOIN NÉGATIF — le variant `desktop` n’est pas touché', () => {
  it('sous-titre, deux lignes de titre, aucun emplacement étroit', () => {
    const { container } = render(
      <AxeBanner variant="desktop" {...base} cellulesKpi={CELLULES} declencheur={DECLENCHEUR} />,
    )
    expect(container.textContent).toContain('Données du tenant')
    expect(container.querySelector('h1')!.querySelector('span')!.className).toContain('line-clamp-2')
    expect(container.querySelector('[data-kpi-valeur]'), 'les KPI larges sont des cards à part').toBeNull()
    expect(screen.queryByRole('button', { name: 'Menu' })).toBeNull()
  })
})

const navBascule = () => screen.getByRole('navigation', { name: 'Changer de monde' })
/** Le bloc titre = parent direct du `<h1>` ; la rangée flex = son parent. */
const blocTitre = () => screen.getByRole('heading', { level: 1 }).parentElement!

describe('AxeBanner — D1 : le <h1> porte TOUJOURS le titre du tenant', () => {
  it('rend le titre courant dans un <h1>, jamais un générique', () => {
    render(<AxeBanner variant="desktop" {...base} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Observatoire au territoire')
  })

  it('le <h1> n’est PAS cliquable (un lien dans un H1 pollue la nav par titres)', () => {
    render(<AxeBanner variant="desktop" {...base} />)
    expect(screen.getByRole('heading', { level: 1 }).querySelector('a')).toBeNull()
  })

  it('le switch SUIT le titre — position secondaire, jamais avant (ADR-25-01)', () => {
    // ⚠️ Test INVERSÉ par 25-6, pas supprimé : l'ordre du DOM reste contraint, c'est
    // son sens qui a changé. Le contrôle vivait auparavant à gauche, avant le `<h1>`.
    render(<AxeBanner variant="desktop" {...base} />)
    const nav = navBascule()
    const h1 = screen.getByRole('heading', { level: 1 })
    // DOCUMENT_POSITION_PRECEDING = le h1 vient AVANT le nav dans l'ordre du document.
    expect(nav.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  })

  it('le <nav> de bascule est FRÈRE du <h1>, jamais son enfant', () => {
    render(<AxeBanner variant="desktop" {...base} />)
    const h1 = screen.getByRole('heading', { level: 1 })
    const nav = navBascule()
    expect(h1.contains(nav)).toBe(false)
    expect(nav.contains(h1)).toBe(false)
  })

  it('le <h1> n’a plus AUCUNE classe d’opacité conditionnelle (AC5)', () => {
    // Vestige de l'empilement en grille : le titre s'effaçait sous la ligne frappée.
    render(<AxeBanner variant="desktop" {...base} />)
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(h1.className).not.toMatch(/opacity-/)
    expect(h1.className).not.toMatch(/col-start-1|row-start-1/)
    // …et le `line-clamp-2` du titre, lui, est CONSERVÉ.
    expect(h1.querySelector('span')!.className).toContain('line-clamp-2')
  })
})

describe('AxeBanner — AC15 / AC6 : mono-monde', () => {
  it('appMode ≠ dual : le <nav> n’est pas rendu DU TOUT (pas d’espace réservé)', () => {
    render(<AxeBanner variant="desktop" {...base} showAxeToggle={false} />)
    expect(screen.queryByRole('navigation', { name: 'Changer de monde' })).not.toBeInTheDocument()
    // Le titre du monde d'en face ne fuite nulle part.
    expect(screen.queryByText(/à l’espèce/)).not.toBeInTheDocument()
  })

  it('le titre reste rendu normalement en mono-monde', () => {
    render(<AxeBanner variant="desktop" {...base} showAxeToggle={false} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Observatoire au territoire')
  })

  it('AUCUN conteneur de réserve ne subsiste autour du bloc titre (ADR-25-05)', () => {
    // ⚠️ L'esprit d'ADR-25-05 : « recentrage flex, pas `display:none` sur une largeur
    // fixe ». Ce que ce test interdit, c'est le wrapper vide / la largeur
    // conditionnelle / le `invisible` qui tiendrait la place du switch absent.
    render(<AxeBanner variant="desktop" {...base} showAxeToggle={false} />)
    // ⚠️ Sélecteurs de CLASSE exacte, jamais `[class*="hidden"]` : la sous-chaîne
    // attrape `focus-visible:outline-hidden` (porté par chaque pastille du switch) et
    // n'importe quel `md:hidden` responsive. Le jour où quelqu'un étend ce contrôle au
    // mode dual — l'intitulé y invite — il rougirait en accusant un conteneur de
    // réserve inexistant.
    const rangee = blocTitre().parentElement!
    expect(rangee.children).toHaveLength(1)
    expect(rangee.querySelector('.invisible, .opacity-0, .hidden')).toBeNull()
  })

  it('le bloc titre est le MÊME nœud en dual et en mono (il n’a pas de variante)', () => {
    // C'est ce qui garantit qu'il reprend la place par simple résolution de `flex-1`,
    // sans branche de rendu à maintenir en double.
    const { unmount } = render(<AxeBanner variant="desktop" {...base} />)
    const dual = blocTitre().className
    unmount()

    render(<AxeBanner variant="desktop" {...base} showAxeToggle={false} />)
    expect(blocTitre().className).toBe(dual)
  })
})

describe('AxeBanner — le switch est IDENTIQUE dans les deux gabarits', () => {
  it('même contrat de bascule desktop/mobile (href, axes, libellés, un seul lien)', () => {
    // ⚠️ Ce qu'on verrouille depuis 25-6 est le CONTRAT, plus la position : le repli
    // du gabarit étroit est confié à `flex-wrap`, donc au CSS — et jsdom n'applique
    // aucun CSS. Ne pas essayer de tester le repli ici, il ne s'y observe pas
    // (contrôle visuel T6, sans autre preuve possible).
    mockPathname = '/territoires'
    const lire = () => {
      const nav = navBascule()
      const lien = within(nav).getByRole('link')
      return {
        href: lien.getAttribute('href'),
        axeLien: lien.getAttribute('data-axe'),
        nom: lien.getAttribute('aria-label'),
        courant: nav.querySelector('[aria-current="page"]')!.getAttribute('data-axe'),
        libelles: Array.from(nav.querySelectorAll('[data-axe]')).map(s => s.textContent),
        nbLiens: within(nav).getAllByRole('link').length,
      }
    }

    const { unmount } = render(<AxeBanner variant="desktop" {...base} />)
    const ref = lire()
    unmount()

    render(<AxeBanner variant="mobile" {...base} />)
    expect(lire()).toEqual(ref)
    expect(ref.nbLiens).toBe(1)
  })
})

describe('AxeBanner — a11y (AC7)', () => {
  it('aucune violation axe en mode DUAL', async () => {
    const { container } = render(<AxeBanner variant="desktop" {...base} />)
    await expectNoA11yViolations(container)
  })

  it('aucune violation axe en mode MONO', async () => {
    const { container } = render(<AxeBanner variant="desktop" {...base} showAxeToggle={false} />)
    await expectNoA11yViolations(container)
  })

  it('aucun aria-live : le <h1> reste la vérité, il change avec la navigation', () => {
    const { container } = render(<AxeBanner variant="desktop" {...base} />)
    expect(container.querySelector('[aria-live]')).toBeNull()
  })

  it('aucun `motion-reduce:` en override (issue dépendante de l’ordre Tailwind)', () => {
    // Seul rescapé du lot « machine à écrire » : la règle qu'il protège
    // (`motion-safe:` en préfixe plutôt que `motion-reduce:` en override, deux
    // utilitaires de même spécificité se départageant à l'ordre de génération
    // Tailwind) reste vraie pour tout ce qui sera ajouté ici.
    const here = path.dirname(fileURLToPath(import.meta.url))
    const src = readFileSync(path.resolve(here, '../AxeBanner.tsx'), 'utf-8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
    expect(src).not.toMatch(/motion-reduce:/)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story backlog-admin-32 — le logo mord dans la marge du cadre (AC3), et devient cliquable (AC9).
// ⚠️ jsdom n'applique aucun CSS : ces tests prouvent le CÂBLAGE (la marge résolue arrive dans le
// style, le lien arrive autour du logo). La géométrie est prouvée au navigateur (AC6).
// ─────────────────────────────────────────────────────────────────────────────

const LOGO = { data: 'data:image/png;base64,AAAA', alt: 'Site du Parc national', href: '' }

describe('backlog-admin-32 (AC3) — bureau : le logo mord dans la marge du cadre', () => {
  it('sans `marge_min_desktop`, la marge par défaut (12) est posée, hauteur demandée inchangée', () => {
    const { container } = render(<AxeBanner variant="desktop" {...base} logoConfig={LOGO as never} />)
    const img = container.querySelector('img')!
    expect(img.style.getPropertyValue('margin-block')).toBe(
      'min(0px, calc(12px - var(--spacing-marge-cadre) - 0.75rem))',
    )
    expect(img.style.height).toBe('56px')
  })

  it('la marge résolue arrive dans le style (8, puis une valeur hors bornes clampée à 36)', () => {
    const { container, unmount } = render(
      <AxeBanner variant="desktop" {...base} logoConfig={{ ...LOGO, marge_min_desktop: 8 } as never} />,
    )
    expect(container.querySelector('img')!.style.getPropertyValue('margin-block')).toBe(
      'min(0px, calc(8px - var(--spacing-marge-cadre) - 0.75rem))',
    )
    unmount()
    const { container: c2 } = render(
      <AxeBanner variant="desktop" {...base} logoConfig={{ ...LOGO, marge_min_desktop: 99 } as never} />,
    )
    expect(c2.querySelector('img')!.style.getPropertyValue('margin-block')).toBe(
      'min(0px, calc(36px - var(--spacing-marge-cadre) - 0.75rem))',
    )
  })

  it('aucun 24 recopié : la marge du cadre est lue par le jeton CSS', () => {
    const here = path.dirname(fileURLToPath(import.meta.url))
    const src = stripComments(readFileSync(path.resolve(here, '../AxeBanner.tsx'), 'utf-8'))
    expect(src).toContain('var(--spacing-marge-cadre)')
  })
})

describe('backlog-admin-32 (AC9) — le logo des accueils est cliquable quand l’admin pose un lien', () => {
  beforeEach(() => publierPreviewCourant(null))

  for (const variant of ['desktop', 'mobile'] as const) {
    const monter = (logo: Record<string, unknown>) =>
      variant === 'mobile'
        ? monterEtroit({ logoConfig: logo as never })
        : render(<AxeBanner variant="desktop" {...base} logoConfig={logo as never} />)

    it(`${variant} : sans lien, ou avec l’ancien défaut \`/\`, aucun <a> autour du logo`, () => {
      for (const href of ['', '/']) {
        const { container, unmount } = monter({ ...LOGO, href })
        expect(container.querySelector('img')!.closest('a')).toBeNull()
        unmount()
      }
    })

    it(`${variant} : un lien externe, de nom accessible égal au texte alternatif, sans \`target\``, () => {
      monter({ ...LOGO, href: 'https://exemple.fr' })
      const lien = screen.getByRole('link', { name: 'Site du Parc national' })
      expect(lien.getAttribute('href')).toBe('https://exemple.fr')
      expect(lien.hasAttribute('target')).toBe(false)
      expect(lien.querySelector('img')).not.toBeNull()
      // Le lien EST la boîte du logo : il porte la marge négative, l'anneau de focus entoure
      // donc le logo entier, pas sa boîte de mise en page réduite.
      expect(lien.style.getPropertyValue('margin-block')).not.toBe('')
      expect(lien.querySelector('img')!.style.getPropertyValue('margin-block')).toBe('')
      expect(jetons(lien)).toContain('shrink-0')
      expect(jetons(lien)).toContain('focus-visible:ring-2')
    })

    it(`${variant} : un lien refusé par le schéma ne fait pas de lien (défense en profondeur)`, () => {
      const { container } = monter({ ...LOGO, href: '//evil.com' })
      expect(container.querySelector('img')!.closest('a')).toBeNull()
    })

    it(`${variant} : un chemin interne sous aperçu porte \`?preview=\``, () => {
      const logo = { ...LOGO, href: '/mentions-legales' }
      const enfant =
        variant === 'mobile' ? (
          <AxeBanner variant="mobile" {...base} cellulesKpi={CELLULES} declencheur={DECLENCHEUR} logoConfig={logo as never} />
        ) : (
          <AxeBanner variant="desktop" {...base} logoConfig={logo as never} />
        )
      render(<PreviewProvider valeur="abc">{enfant}</PreviewProvider>)
      const lien = screen.getByRole('link', { name: 'Site du Parc national' })
      expect(lien.getAttribute('href')).toBe('/mentions-legales?preview=abc')
      publierPreviewCourant(null)
    })
  }

  it('a11y — aucune violation axe sur l’en-tête étroit avec un logo cliquable', async () => {
    const { container } = monterEtroit({
      logoConfig: { ...LOGO, href: 'https://exemple.fr' } as never,
      annonceValeurs: true,
      ligneContexte: <span>fil</span>,
    })
    await expectNoA11yViolations(container)
  })
})
