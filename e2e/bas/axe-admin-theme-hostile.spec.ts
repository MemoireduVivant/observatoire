// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-21 : l'administration reste lisible sous un thème hostile (preuve, couche 3).
 *
 * Thème hostile : accent jaune `#ffe600` (1,1:1 sur le fond des cards) et primaire vert pâle
 * `#cde8c0` (1,2:1). La règle axe `color-contrast` seule est lancée, en navigateur réel, sur
 * six pages du bac à sable : l'accueil de l'admin, Territoires › Graphiques, Couleurs, Fonctions en
 * test, Page Espèces (story backlog-admin-13c) et la connexion, rendue hors `.admin-content` (le piège
 * des pages nues, story 08).
 *
 * ⚠️ AC7, injection : le `?preview=` n'atteint pas `/admin` (`src/proxy.ts` efface l'en-tête
 * sur toute route admin, décision BAS-0 AC1), et sans base le bac à sable sert le thème par défaut.
 * Le spec pose donc sur `<html>` la sortie de `resolveThemeVars(resolveTheme(themeJaune))`,
 * importée du noyau pur : c'est exactement ce que fait le layout. Un test à part prouve le
 * transport en passant le même thème par `?preview=` sur une page publique.
 *
 * ⚠️ AC8, témoin négatif d'abord : avec les encres de l'admin d'avant la story 08 (encres égales
 * aux couleurs brutes, texte posé sur un aplat en blanc, le `text-white` d'alors), le même audit
 * DOIT relever des violations, et sur une page où le thème jaune encré n'en relève aucune. Sans
 * lui, un audit vert ne prouverait pas qu'axe mesure quelque chose. Mesuré le 2026-10-04 : axe ne
 * mesure pas le titre de la connexion (fond en dégradé de `.modern-card`, résultat « incomplet »)
 * ni les `.text-gradient` (texte découpé) ; il mesure les boutons à aplat, d'où le texte « on ».
 *
 * ⚠️ Le bandeau du bac à sable est retiré de l'audit (`HORS_AUDIT`) : blanc sur ambre 500, il
 * échoue à `color-contrast` sous TOUS les thèmes, défaut produit sans lien avec le thème du
 * tenant, consigné dans `deferred-work.md` (story 21). Le restyler est un choix visuel à part.
 *
 * `/admin/change-password` n'est pas audité : l'anonyme y est renvoyé vers `/admin/login`, même
 * en bac à sable (`page.tsx`, `redirect('/admin/login')`). Sa portée des encres est tenue par le
 * test unitaire de la story 08 (`themeEncreCablage.test.ts`).
 */
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { auditerAxe } from '../helpers/axe'
import { mockHomeAPIs } from '../helpers/mock-api'
import { bandeau, simulerLecturesAdmin } from './basHelpers'
import { parsePreviewParam } from '../../src/lib/parsePreviewParam'
import { DEFAULT_THEME, VARIABLES_ENCRES, resolveTheme, resolveThemeVars } from '../../src/lib/themeResolve'

const THEME_JAUNE = {
  ...DEFAULT_THEME,
  accent_color: '#ffe600',
  primary_ramp: ['#cde8c0', ...(DEFAULT_THEME.primary_ramp ?? []).slice(1)],
}

/** Ce que le layout pose sur `<html>` pour ce thème : couleurs brutes, encres et texte « on ». */
const VARS_JAUNES: Record<string, string> = { ...resolveThemeVars(resolveTheme(THEME_JAUNE)) }

/** Témoin négatif (AC8) : l'admin d'avant la story 08, encres brutes et texte « on » blanc. */
const VARS_SANS_ENCRES: Record<string, string> = {
  ...VARS_JAUNES,
  '--color-accent-ink': THEME_JAUNE.accent_color,
  '--color-primary-ink': THEME_JAUNE.primary_ramp[0],
  '--color-on-accent': '#ffffff',
  '--color-on-primary': '#ffffff',
}

/** Marque posée par le spec sur le bandeau du bac à sable, retiré de l'audit (voir l'en-tête). */
const HORS_AUDIT = '[data-hors-audit]'

interface PageAuditee {
  nom: string
  chemin: string
  /** Un élément qui n'existe qu'une fois la page chargée (config lue, cartes rendues). */
  prete: (page: Page) => Promise<void>
}

const titre = (page: Page) => page.getByRole('heading', { level: 1 }).first().waitFor()

const PAGES: readonly PageAuditee[] = [
  { nom: 'accueil de l’admin', chemin: '/admin', prete: titre },
  {
    nom: 'Territoires › Graphiques',
    chemin: '/admin/territoires/graphiques',
    prete: async (page) => {
      await titre(page)
      // Story backlog-admin-13b : plus de bouton « Enregistrer » sans modification (la barre
      // n'apparaît qu'après un geste). L'interrupteur de la carte n'existe qu'une fois la config lue.
      await page.getByRole('switch', { name: 'KPI dans l’en-tête territoire' }).waitFor()
    },
  },
  { nom: 'Couleurs', chemin: '/admin/couleurs', prete: (page) => page.getByTestId('apercu-admin').waitFor() },
  // Story backlog-admin-17 : depuis 13b, Graphiques n'a plus d'aplat d'accent visible sans geste
  // (la barre d'enregistrement, aplat d'accent depuis le 2026-10-20, n'apparaît qu'après une
  // modification, que cet audit ne fait pas). Story backlog-admin-13c : Fonctions en test non
  // plus (son `BoutonEnregistrer` a rejoint la barre) ; elle reste auditée, prête sur son
  // interrupteur. L'aplat que le témoin négatif (AC8) doit voir rougir est désormais « Voir en
  // direct » de Page Espèces, posé sur `--color-accent`, visible sans aucun geste.
  {
    nom: 'Fonctions en test',
    chemin: '/admin/fonctions-en-test',
    prete: (page) => page.getByRole('switch', { name: 'PDF' }).waitFor(),
  },
  {
    nom: 'Page Espèces',
    chemin: '/admin/especes',
    prete: (page) => page.getByTestId('voir-en-direct').waitFor(),
  },
  { nom: 'connexion (hors `.admin-content`)', chemin: '/admin/login', prete: titre },
]

const REGLES = ['color-contrast']

/** Pose les variables sur `<html>`, comme le layout, et vérifie qu'elles y sont lues. */
async function poserTheme(page: Page, vars: Record<string, string>): Promise<void> {
  await page.evaluate((v) => {
    for (const [nom, valeur] of Object.entries(v)) document.documentElement.style.setProperty(nom, valeur)
  }, vars)
  const lu = await page.evaluate(
    () => getComputedStyle(document.documentElement).getPropertyValue('--color-primary-ink').trim().toLowerCase(),
  )
  expect(lu).toBe(vars['--color-primary-ink'])
}

async function ouvrir(page: Page, p: PageAuditee, vars: Record<string, string>): Promise<void> {
  await page.goto(p.chemin)
  await p.prete(page)
  await poserTheme(page, vars)
  // La connexion est servie sans bandeau, même en bac à sable : on laisse au bandeau le temps de se monter ailleurs.
  if (p.chemin !== '/admin/login') await bandeau(page).first().waitFor({ timeout: 3000 }).catch(() => {})
  if ((await bandeau(page).count()) > 0) {
    await bandeau(page).evaluate((e) => e.setAttribute('data-hors-audit', 'bandeau du bac à sable'))
  }
}

const audit = (page: Page, contexte: string) => auditerAxe(page, contexte, { regles: REGLES, exclure: HORS_AUDIT })

test.beforeEach(async ({ page }) => {
  await simulerLecturesAdmin(page)
})

// ─── AC8 : le témoin négatif, d'abord ────────────────────────────────────────

test('AC8 · témoin négatif : sans les encres de la story 08, axe relève des violations `color-contrast`', async ({ page }) => {
  const parPage: Record<string, number> = {}
  for (const p of PAGES) {
    await ouvrir(page, p, VARS_SANS_ENCRES)
    parPage[p.nom] = (await audit(page, `témoin ${p.nom}`)).length
  }
  console.log('témoin négatif, violations graves par page :', JSON.stringify(parPage))
  // « Connexion » écrit en blanc sur l'accent jaune (aplat d'accent depuis le 2026-10-20, il était
  // sur le primaire vert pâle) : environ 1,2:1. La même page, encrée, passe (AC6).
  expect(parPage['connexion (hors `.admin-content`)'], 'la connexion doit rougir sans encre').toBeGreaterThan(0)
  // Page Espèces : « Voir en direct » en blanc sur l'accent jaune (story backlog-admin-13c : le
  // « Enregistrer » de Fonctions en test, témoin d'origine, a rejoint la barre).
  expect(parPage['Page Espèces'], 'Page Espèces doit rougir sans encre').toBeGreaterThan(0)
})

// ─── AC6 : sous le thème hostile, encres comprises ───────────────────────────

for (const p of PAGES) {
  test(`AC6 · ${p.nom} (${p.chemin}) : 0 violation \`color-contrast\` grave sous le thème jaune`, async ({ page }) => {
    await ouvrir(page, p, VARS_JAUNES)
    const violations = await audit(page, `thème jaune ${p.nom}`)
    expect(violations, `${p.nom} : 0 violation color-contrast critical/serious`).toEqual([])
  })
}

// ─── AC9 : le survol du seul bouton à aplat aux couleurs du tenant ───────────

test('AC9 · « Connexion » survolé, sous le thème jaune : 0 violation `color-contrast`', async ({ page }) => {
  const connexion = PAGES.find((p) => p.chemin === '/admin/login')!
  await ouvrir(page, connexion, VARS_JAUNES)
  const bouton = page.getByRole('button', { name: 'Connexion' })
  await bouton.hover()
  await bouton.evaluate((e) => e.setAttribute('data-survole', ''))
  // Le survol est bien actif quand axe mesure.
  expect(await bouton.evaluate((e) => e.matches(':hover'))).toBe(true)
  const violations = await auditerAxe(page, 'Connexion survolé', { regles: REGLES, inclure: '[data-survole]' })
  // L'inclusion n'est pas vide : axe a bien mesuré le bouton (passé, pas « incomplet »).
  const mesure = await new AxeBuilder({ page }).withRules(REGLES).include('[data-survole]').analyze()
  expect(mesure.passes.flatMap((r) => r.nodes).length, 'axe doit mesurer « Connexion »').toBe(1)
  expect(violations, '« Connexion » survolé : 0 violation color-contrast').toEqual([])
})

// ─── AC7 : le transport, sur une page publique ───────────────────────────────

test('AC7 · le même thème passé par `?preview=` pose les mêmes variables sur `<html>`, encres comprises', async ({ page }) => {
  await mockHomeAPIs(page)
  // Format historique du lien (`base64(encodeURIComponent(JSON))`), toujours lu (BAS-6, D2).
  const preview = Buffer.from(encodeURIComponent(JSON.stringify({ theme: THEME_JAUNE })), 'utf8').toString('base64')
  expect(parsePreviewParam(preview)?.theme?.accent_color, 'la charge doit passer le schéma du preview').toBe('#ffe600')

  await page.goto(`/?preview=${encodeURIComponent(preview)}`)
  await page.waitForLoadState('domcontentloaded')
  const surHtml = await page.evaluate((noms) => {
    const style = document.documentElement.style
    return Object.fromEntries(noms.map((n) => [n, style.getPropertyValue(n).trim().toLowerCase()]))
  }, Object.keys(VARS_JAUNES))
  expect(surHtml).toEqual(Object.fromEntries(Object.entries(VARS_JAUNES).map(([n, v]) => [n, v.toLowerCase()])))
  for (const encre of VARIABLES_ENCRES) expect(surHtml[encre], encre).toBeTruthy()
})
