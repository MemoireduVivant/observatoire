// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-24 : le site public reste lisible sous un thème hostile (AC8).
 *
 * Thème hostile : accent jaune `#ffe600` (1,2:1 sur le fond du `body`) et primaire vert pâle
 * `#cde8c0` (1,4:1), passés par `?preview=` comme le fait le lien d'aperçu de l'admin. Le layout pose
 * sur `<html>` les couleurs brutes ET les encres du site (`--color-*-ink-site`, fond du `body` à 3:1) :
 * le texte, les icônes et les dégradés de texte doivent lire les encres, jamais la couleur brute.
 *
 * ⚠️ Pourquoi pas axe : sa règle `color-contrast` mesure le petit texte à 4,5:1, et la cible retenue
 * au cadrage (2026-10-05) est 3:1 ; elle rougirait par construction, et elle ne mesure pas
 * les textes en dégradé (`background-clip: text`). Le scan ci-dessous lit, dans le navigateur, la
 * couleur CALCULÉE de chaque texte visible, de chaque icône (`stroke`) et de chaque dégradé de texte.
 *
 * ⚠️ Témoin d'abord : le même scan, sur la même page, relève un texte et une icône plantés en
 * couleur brute. Sans lui, un scan vert ne prouverait pas qu'il voit quelque chose.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockHomeAPIs, mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { DEFAULT_THEME, resolveTheme, resolveThemeVars } from '../../src/lib/themeResolve'

const THEME_JAUNE = {
  ...DEFAULT_THEME,
  accent_color: '#ffe600',
  primary_ramp: ['#cde8c0', ...(DEFAULT_THEME.primary_ramp ?? []).slice(1)],
}

const VARS = resolveThemeVars(resolveTheme(THEME_JAUNE))

/** Les couleurs brutes, telles que `getComputedStyle` les rend. */
const BRUTES = ['rgb(255, 230, 0)', 'rgb(205, 232, 192)']

/** Format historique du lien (`base64(encodeURIComponent(JSON))`), toujours lu. */
const PREVIEW = encodeURIComponent(
  Buffer.from(encodeURIComponent(JSON.stringify({ theme: THEME_JAUNE })), 'utf8').toString('base64'),
)

interface PagePublique {
  nom: string
  chemin: string
  monter: (page: Page) => Promise<void>
  prete: (page: Page) => Promise<void>
}

const PAGES: readonly PagePublique[] = [
  {
    nom: 'accueil',
    chemin: '/',
    monter: mockHomeAPIs,
    prete: (page) => page.locator('.text-gradient').first().waitFor({ timeout: 15_000 }),
  },
  {
    nom: 'territoire (ZNIEFF)',
    chemin: `/territoire/znieff/${MOCK_ZONE_CODE}`,
    monter: (page) => mockTerritoireAPIs(page, 'znieff', MOCK_ZONE_CODE),
    prete: (page) => page.getByText(MOCK_ZONE_NOM).first().waitFor({ timeout: 15_000 }),
  },
]

/** Ouvre la page sous le thème jaune et vérifie que les encres sont posées sur `<html>`. */
async function ouvrir(page: Page, p: PagePublique): Promise<void> {
  await p.monter(page)
  await page.goto(`${p.chemin}${p.chemin.includes('?') ? '&' : '?'}preview=${PREVIEW}`)
  await p.prete(page)
  const encre = await page.evaluate(() =>
    document.documentElement.style.getPropertyValue('--color-accent-ink-site').trim().toLowerCase(),
  )
  expect(encre, 'le preview doit poser l’encre du site').toBe(VARS['--color-accent-ink-site'])
  expect(encre).not.toBe('#ffe600')
  await page.waitForTimeout(500) // stabilité post-hydratation (patron de `axe-pages.spec.ts`)
}

/**
 * Éléments VISIBLES peints en couleur brute : texte (nœud texte non vide, `color` ; `fill` pour un
 * texte SVG), icône (`stroke` d'un `<svg>`), dégradé de texte (`background-clip: text`).
 */
async function peintsEnBrut(page: Page): Promise<string[]> {
  return page.evaluate((brutes) => {
    const estBrute = (v: string) => brutes.some((b) => v.includes(b))
    const decrire = (el: Element, quoi: string) =>
      `${quoi} <${el.tagName.toLowerCase()} class="${(el.getAttribute('class') ?? '').slice(0, 60)}"> ${(el.textContent ?? '').trim().slice(0, 40)}`
    const out: string[] = []
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      const cs = getComputedStyle(el)
      if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue
      const texte = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '')
      if (texte && estBrute(el instanceof SVGElement ? cs.fill : cs.color)) out.push(decrire(el, 'texte'))
      if (el instanceof SVGSVGElement && estBrute(cs.stroke)) out.push(decrire(el, 'icône'))
      const clip = cs.backgroundClip || cs.getPropertyValue('-webkit-background-clip')
      if (clip === 'text' && estBrute(cs.backgroundImage)) out.push(decrire(el, 'dégradé'))
    }
    return out
  }, BRUTES)
}

test('AC8 · témoin : le scan relève un texte et une icône plantés en couleur brute', async ({ page }) => {
  await ouvrir(page, PAGES[0])
  await page.evaluate(() => {
    const t = document.createElement('p')
    t.setAttribute('data-temoin', '')
    t.style.color = 'var(--color-accent)'
    t.textContent = 'témoin en couleur brute'
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('width', '20')
    svg.setAttribute('height', '20')
    svg.setAttribute('stroke', 'var(--color-primary)')
    // Dans une boîte de taille fixe, comme une icône dans son bouton : posé nu en tête du `body`, un
    // `<svg>` y prend une hauteur nulle, et le scan, qui ignore l'invisible, ne le verrait pas.
    const boite = document.createElement('div')
    boite.style.cssText = 'width: 20px; height: 20px'
    boite.append(svg)
    document.body.prepend(t, boite)
  })
  const releves = await peintsEnBrut(page)
  expect(releves.some((r) => r.includes('témoin en couleur brute')), releves.join('\n')).toBe(true)
  expect(releves.some((r) => r.startsWith('icône <svg')), releves.join('\n')).toBe(true)
})

for (const p of PAGES) {
  test(`AC8 · ${p.nom} (${p.chemin}) : aucun texte, icône ni dégradé de texte en couleur brute sous le thème jaune`, async ({ page }) => {
    await ouvrir(page, p)
    // Anti-vide : la page rend bien des textes et des dégradés de texte (sinon, un scan vide passe).
    expect(await page.locator('.text-gradient').count(), `${p.nom} : aucun .text-gradient rendu`).toBeGreaterThan(0)
    const releves = await peintsEnBrut(page)
    expect(releves, `${p.nom} : éléments peints en couleur brute`).toEqual([])
  })
}
