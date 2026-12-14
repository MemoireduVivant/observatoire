// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — modale de partage complète sur une fiche (Epic 14, story 14-2b).
 *
 * Sans DB : `withFicheBypass` (garde SSR signée) + mocks `page.route`. Vérifie de bout en bout
 * ce que les tests unitaires ne peuvent pas prouver — que le bouton « Partager » du header ouvre
 * bien LA modale, sous SON provider :
 *   - la modale s'ouvre avec UN SEUL onglet (tabsPolicy fiche v1, AC5) ;
 *   - depuis une URL porteuse d'état, le lien de la modale === celui du bouton « Lien » (AC4).
 *
 * Le second test est le filet le plus important de la story : les deux chemins de partage d'une
 * fiche (bouton « Lien » → `generateFicheShareLink`, modale → `world.serializeLink`) doivent
 * rester byte-identiques. L'unitaire le prouve sur le builder ; ici on le prouve sur le RENDU
 * réel, provider compris — donc aussi contre l'auto-enveloppe silencieuse en monde territoire.
 *
 * CI = source de vérité. `withFicheBypass` TOUJOURS avant `goto`.
 *
 * @story 14-2b-brancher-ficheshareprovider
 * @depends-on src/components/share/FicheShareContext.tsx
 * @depends-on src/lib/fiches/ficheShareWorld.ts
 * @depends-on src/components/fiche-taxon/FicheActionsBar.tsx (onShare → modale)
 * @invariant aria-label="Partager cette fiche" + aria-label="Copier le lien de la fiche"
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_ESPECES, withFicheBypass, mockEspeceClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS, PHENO_CROSS, KPI_NB_OBS_CROSS } from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes

/** Navigue ; skip propre si le gate `site_access` redirige vers /acces. */
async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

async function setupFiche(page: Page) {
  await withFicheBypass(page)
  await mockEspeceClientAPIs(page, ESP.cdRef, {
    stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS },
    espece: ESP,
  })
  await mockFicheTerritoires(page, TERRITOIRES_CROSS)
}

test.describe('14-2b — modale de partage sur la fiche', () => {
  test('« Partager » ouvre la modale avec un seul onglet (AC5)', async ({ page }) => {
    await setupFiche(page)
    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return
    await expect(page.getByText('Vulpes vulpes').first()).toBeVisible({ timeout: 15_000 })

    await page.getByRole('button', { name: 'Partager cette fiche' }).click()

    const modale = page.getByRole('dialog')
    await expect(modale).toBeVisible({ timeout: 10_000 })
    await expect(modale.getByRole('button', { name: 'Partager' })).toBeVisible()

    // 14-8 — « Données » est désormais dans la composition fiche par défaut (pas de flag beta) ⇒
    // l'onglet est rendu dans la modale (Partager · Données).
    await expect(modale.getByRole('button', { name: 'Données' })).toBeVisible()

    // Les onglets territoire-only / beta ne sont pas rendus (D3). « Lien & Réseaux » et
    // « Partage rapide » n'existent plus du tout depuis la fusion 14-3 (AC1). PDF / Fiche synthèse
    // restent gatés beta OFF.
    for (const absent of ['Lien & Réseaux', 'Partage rapide', 'PDF', 'Fiche synthèse']) {
      await expect(modale.getByRole('button', { name: absent })).toHaveCount(0)
    }
    // Aucun bloc « Autres façons de partager » (fiche officielle / intégrer).
    await expect(modale.getByText(/Fiche officielle/i)).toHaveCount(0)
    await expect(modale.getByText(/Intégrer/i)).toHaveCount(0)

    // 14-8 — le bouton « Télécharger » de la barre d'actions APPARAÎT (donnees ∈ défauts fiche ⇒
    // `ficheDonneesTabEnabled` → true) et ouvre la modale sur l'onglet « Données ».
    await page.keyboard.press('Escape')
    await expect(modale).toBeHidden()
    const telecharger = page.getByRole('button', { name: /Télécharger/i })
    await expect(telecharger).toBeVisible()
    await telecharger.click()
    const modaleDonnees = page.getByRole('dialog')
    await expect(modaleDonnees).toBeVisible({ timeout: 10_000 })
    await expect(modaleDonnees.getByText(/CSV agrégé \(répartition par territoire\)/i)).toBeVisible()
  })

  // ⚠️ Le test « DETTE D7 — les libellés « Territoire » restent visibles sur la fiche en v1 » a
  // été SUPPRIMÉ par 14-3 (AC7). Il portait la consigne de sa propre suppression : « 14-3 DOIT
  // faire tomber ce test — c'est son critère de réussite, pas une régression. Le supprimer alors,
  // ne pas l'assouplir. » C'est fait : `scopeLabels` (D3) rend le libellé par surface, et
  // `e2e/partage-modale-fiche-14-3.spec.ts` prouve désormais le contraire de ce qu'il fossilisait —
  // sur une fiche, la modale ne prononce plus le mot « Territoire ».

  test('le lien copié DEPUIS la modale === celui du bouton « Lien » (AC4)', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await setupFiche(page)

    // URL porteuse d'état : mois 5 + territoire Abbeville + ordre des stats (même cas que 17-7).
    const stateUrl = `/espece/${ESP.cdRef}?mois=5&lieu=80004&stats=phenologie,fiche.kpi`
    if (!(await gotoOrSkip(page, stateUrl))) return
    await expect(page.getByText('Vulpes vulpes').first()).toBeVisible({ timeout: 15_000 })

    // Oracle : le lien du bouton « Lien », inchangé par cette story.
    await page.getByRole('button', { name: 'Copier le lien de la fiche' }).click()
    const lienBouton = await page.evaluate(() => navigator.clipboard.readText())
    expect(lienBouton).toContain('mois=5')

    // Le lien de la modale doit être le MÊME (même état, même foyer de sérialisation).
    await page.getByRole('button', { name: 'Partager cette fiche' }).click()
    const modale = page.getByRole('dialog')
    await expect(modale).toBeVisible({ timeout: 10_000 })

    // ⚠️ SENTINELLE OBLIGATOIRE : sans elle, l'oracle de ce test est RÉFLEXIF. `readText()`
    // renverrait la valeur écrite par le clic PRÉCÉDENT si le clic modale était un no-op (handler
    // absent, exception avalée) — et `expect(lienModale).toBe(lienBouton)` passerait au vert en
    // prouvant seulement que le presse-papier n'a pas changé. On écrase donc le presse-papier
    // entre les deux lectures : si la modale ne copie rien, l'assertion voit la sentinelle.
    await page.evaluate(() => navigator.clipboard.writeText('SENTINELLE_MODALE_NA_RIEN_COPIE'))

    // ⚠️ 14-3 — locator RÉÉCRIT. Le regex précédent avait été « élargi aux futurs libellés »
    // (`Vue filtrée`/`Fiche complète`) en pariant que le bouton COPIE continuerait de porter le
    // périmètre. 14-3 a tranché l'inverse (§4bis) : le CTA s'appelle « Copier le lien » et ne
    // nomme plus le périmètre — c'est le SEGMENTED qui le porte. Élargi tel quel, ce regex aurait
    // ciblé un `role="radio"` du segmented, qui ne copie RIEN : la sentinelle ci-dessus aurait
    // fait rougir le test, correctement. La parité testée ici ne dépend pas du libellé ; seul le
    // chemin d'accès au bouton change.
    await modale.getByRole('button', { name: /copier le lien/i }).click()
    const lienModale = await page.evaluate(() => navigator.clipboard.readText())

    expect(lienModale).not.toBe('SENTINELLE_MODALE_NA_RIEN_COPIE')
    expect(lienModale).toBe(lienBouton)
    // Et surtout : jamais une URL du monde territoire (auto-enveloppe silencieuse).
    expect(lienModale).toContain(`/espece/${ESP.cdRef}`)
    expect(lienModale).not.toContain('/territoire/')
  })
})
