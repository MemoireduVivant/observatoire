// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Outils de la suite de fumée du bac à sable (story `backlog-admin-01-bas-e2e-smoke`).
 *
 * ⚠️ Ce module importe `src/**` à dessein, et seulement des constantes : la liste des écrans fermés,
 * les défauts de configuration et le décodeur de la charge. Les recopier ferait diverger la suite du
 * produit au premier ajout, en silence (AC4 : « jamais recopiée à la main »).
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { CHEMINS_ADMIN_FERMES_EN_SANDBOX, MESSAGE_REFUS_SANDBOX } from '../../src/lib/sandboxAdmin'
import { DEFAULT_ADMIN_CONFIG } from '../../src/lib/adminConfig'

const RACINE = path.join(__dirname, '..', '..')
const RACINE_ADMIN = path.join(RACINE, 'src', 'app', 'admin')

/** Toutes les pages `src/app/admin/**\/page.tsx`, en chemins de route (même parcours que `sandboxPagesAdmin.bas3.test.ts`). */
function pagesAdmin(): string[] {
  const out: string[] = []
  const parcourir = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === '__tests__') continue
        parcourir(p)
      } else if (e.name === 'page.tsx') {
        const rel = path.relative(RACINE_ADMIN, path.dirname(p)).split(path.sep).filter(Boolean)
        out.push(['/admin', ...rel].join('/'))
      }
    }
  }
  parcourir(RACINE_ADMIN)
  return out.sort()
}

/**
 * Les chemins publics du middleware (`login`, `change-password`), lus dans `src/proxy.ts`.
 *
 * ⚠️ La constante n'y est pas exportée, et cette story ne touche pas `src/` (AC-BAS-3) : on la lit
 * donc dans le source. Si la forme change, la lecture LÈVE, elle ne rend jamais une liste vide.
 */
function cheminsAdminPublics(): string[] {
  const source = fs.readFileSync(path.join(RACINE, 'src', 'proxy.ts'), 'utf8')
  const m = source.match(/const PUBLIC_ADMIN_PATHS\s*=\s*\[([^\]]*)\]/)
  if (!m) throw new Error('PUBLIC_ADMIN_PATHS introuvable dans src/proxy.ts : mettre à jour basHelpers.ts')
  const chemins = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])
  if (chemins.length === 0) throw new Error('PUBLIC_ADMIN_PATHS lu vide dans src/proxy.ts')
  return chemins
}

/** Les écrans ouverts au visiteur anonyme : toutes les pages, moins les fermées, moins les publiques. */
export const PAGES_OUVERTES: string[] = (() => {
  const fermees = new Set<string>(CHEMINS_ADMIN_FERMES_EN_SANDBOX)
  const publiques = new Set(cheminsAdminPublics())
  return pagesAdmin().filter((r) => !fermees.has(r) && !publiques.has(r))
})()

export const PAGES_FERMEES: readonly string[] = CHEMINS_ADMIN_FERMES_EN_SANDBOX

export { MESSAGE_REFUS_SANDBOX }

/**
 * Ce que `getAdminConfig()` rend sur une base injoignable (branche `catch`, `src/lib/adminConfig.ts`).
 */
function configDeRepli(): Record<string, unknown> {
  const c = structuredClone(DEFAULT_ADMIN_CONFIG) as Record<string, unknown>
  delete c['admin_auth']
  delete c['share_config']
  delete c['choropleth_default']
  delete c['representations_config']
  delete c['choropleth_style']
  const { hash: _hash, ...siteAccess } = c['site_access'] as { hash?: string }
  c['site_access'] = siteAccess
  return c
}

/**
 * Simule les DEUX lectures admin qui partent en 500 sans base.
 *
 * - `GET /api/admin/config` : la route lit `updated_at` hors `try` (`route.ts:118`) et rend 500.
 *   Sans elle, 8 des 10 écrans restent vides. On sert le repli de `getAdminConfig()`.
 * - `GET /api/admin/stat-info` : 500 sans base (Statistiques) ; on sert `{}`, « aucune surcharge ».
 * - (`GET /api/admin/choropleth-config` n'est plus lue depuis la story backlog-admin-05 : l'écran
 *   Carte lit le style dans `config.choropleth_style`, et sinon sur la route PUBLIQUE
 *   `/api/choropleth-ui`, qui replie seule sur les défauts sans base.)
 *
 * ⛔ Seuls les GET sont simulés. Les écritures partent au vrai serveur : le 403
 * `sandbox_lecture_seule` du middleware est précisément ce que la suite observe.
 *
 * `surcharge` (story `backlog-bac-a-sable-admin-13`, S17) : une base qui stocke autre chose que le
 * repli, vue des seuls écrans admin. ⚠️ Le serveur, lui, n'a toujours pas de base : la page publique
 * fusionne le preview sur les défauts.
 */
export async function simulerLecturesAdmin(
  cible: Page | BrowserContext,
  surcharge: (config: Record<string, unknown>) => Record<string, unknown> = (c) => c,
): Promise<void> {
  const config = surcharge(configDeRepli())
  await cible.route('**/api/admin/config**', (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: { config, updatedAt: {} } }) : r.continue()
  )
  await cible.route('**/api/admin/stat-info**', (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: {} }) : r.continue()
  )
}

/** Le bandeau d'aveu du bac à sable (`SandboxBanner`). */
export function bandeau(page: Page): Locator {
  return page.getByRole('status').filter({ hasText: 'Bac à sable : vous manipulez' })
}

/** Le nombre de réglages que le lien emporte, lu dans le bandeau (0 tant qu'aucun lien n'existe). */
export async function compteurBandeau(page: Page): Promise<number> {
  const texte = await bandeau(page).innerText()
  const m = texte.match(/Ce lien emporte (\d+) réglage/)
  return m ? Number(m[1]) : 0
}

/** Attend que le bandeau ait fini son calcul : les deux boutons ne sont actifs qu'à ce moment. */
export async function attendreLienPret(page: Page): Promise<void> {
  await expect(bandeau(page).getByRole('button', { name: 'Voir le résultat' })).toBeEnabled()
}

/**
 * Le toast de refus est affiché SANS ton d'erreur : aucun ancêtre proche ne porte une classe rouge.
 * (`AdminToast` : `text-red-800` en erreur, `text-green-800` sinon ; les toasts propres de Carte et
 * Statistiques suivent la même convention.)
 */
export async function attendreRefusSansErreur(page: Page): Promise<void> {
  // ⚠️ Un écran peut en afficher DEUX (Carte : le toast du hook et celui de la section) : tous
  // doivent être sans ton d'erreur.
  const toasts = page.getByText(MESSAGE_REFUS_SANDBOX, { exact: true })
  await expect(toasts.first()).toBeVisible()
  for (const toast of await toasts.all()) {
    const classes = await toast.evaluate((el) => {
      const acc: string[] = []
      let n: Element | null = el
      for (let i = 0; i < 4 && n; i++, n = n.parentElement) acc.push(n.className?.toString() ?? '')
      return acc.join(' ')
    })
    expect(classes, 'le refus du bac à sable est affiché comme une erreur').not.toMatch(/\bred-/)
  }
}
