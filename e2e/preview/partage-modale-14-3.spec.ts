// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — la modale « Partager » refondue (Epic 14, story 14-3).
 *
 * Ce que ces tests prouvent et que l'unitaire ne peut pas : le PARCOURS. La promesse de la story
 * est « ouvre → voit un bouton Copier vert → clique → ✓ → ferme, en moins de 5 s et zéro
 * lecture ». Un test unitaire peut affirmer qu'un bouton existe ; seul un E2E peut affirmer qu'il
 * est atteignable EN UN GESTE depuis le header, dans le vrai arbre React, avec le vrai provider.
 *
 * Sans DB : mocks `page.route` [Source: e2e/README.md]. CI = source de vérité.
 *
 * ⚠️ Serveur BAC À SABLE (`playwright.preview.config.ts`) : la modale n'existe que si le partage
 * est activé, et `withCleanPreview` ne l'active que là. Le pendant fiche (AC7) vit dans la suite
 * principale, sur un tenant réel : `e2e/partage-modale-fiche-14-3.spec.ts`.
 *
 * ⚠️ Les `@depends-on` ci-dessous sont DOCUMENTAIRES, pas surveillés : la sentinelle
 * `e2e/__meta__/depends-on.guard.test.ts` ne scanne que `e2e/fiches-especes/`, et ce spec vit
 * dans `e2e/preview/`. Ne pas les lire comme un filet.
 *
 * @story 14-3-refonte-agencement-degraissage-modale-partager
 * @depends-on src/components/export/PartagerTab.tsx
 * @depends-on src/components/export/ShareExportModal.tsx
 * @depends-on src/components/share/ui/ShareCopyButton.tsx
 * @depends-on src/components/share/ui/ScopeSegmented.tsx
 * @depends-on src/components/share/shareWorld.ts (scopeLabels — AC7)
 * @depends-on src/components/export/partager/OptionsAvancees.tsx (interrupteurs, backlog-cliquables-2)
 * @invariant aucun onglet « Lien & Réseaux » ; bouton « Copier le lien » atteignable en 1 geste
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, withCleanPreview } from '../helpers/mock-api'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

/** Ouvre la modale sur l'onglet Partager (onglet par défaut). */
async function openPartager(page: Page) {
  await page.getByTitle(/Partager/i).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible({ timeout: 10_000 })
  return dialog
}

test.describe('14-3 — modale Partager (territoire)', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    await page.goto(TERRITOIRE_URL)
    await expect(page.getByText('Turdus merula').first()).toBeVisible({ timeout: 15_000 })
  })

  test('AC1 — aucun onglet « Lien & Réseaux », jamais', async ({ page }) => {
    const dialog = await openPartager(page)
    await expect(dialog.getByRole('button', { name: 'Lien & Réseaux' })).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: 'Partage rapide' })).toHaveCount(0)
    // REQUALIFIÉ par 14-4, comme ce test l'annonçait lui-même (« le "jamais 3" du §4 est scellé
    // par 14-4 ») : il listait 4 onglets parce que 14-3 livrait l'état « beta ON » assumé. Le gate
    // beta est désormais posé, et ce serveur E2E tourne SANS DB ⇒ la cascade `getShareConfig`
    // tombe sur son étape 3, les défauts tout-activés (fail-OPEN), MAIS beta retombe sur OFF
    // (fail-SAFE) ⇒ 2 onglets. Les deux fallbacks divergent EXPRÈS (14-4 D7 / 14-5).
    // ⚠️ Sans DB, aucun E2E n'atteint le SHIM de compat `share_menu` (étape 2) — la branche qui
    // protège les instances en prod n'est prouvée QU'EN UNITAIRE (`shareConfig.test.ts`).
    // L'invariant de 14-3 (la fusion) est INCHANGÉ et reste vérifié par les 2 assertions ci-dessus.
    // `exact: true` obligatoire : sans lui, « Partager » matche aussi le tiroir « Autres façons
    // de partager » (strict mode violation).
    for (const onglet of ['Partager', 'Données']) {
      await expect(dialog.getByRole('button', { name: onglet, exact: true })).toBeVisible()
    }
    // ⚠️ Préfixe et non `exact` : un onglet beta rendu s'appelle « PDF Bêta » (badge DANS le
    // bouton) ⇒ `exact: true` ne pourrait jamais le voir, et l'assertion passerait au vert même
    // gate supprimé. Cf. la note jumelle dans `beta-features-14-4.spec.ts`.
    for (const beta of [/^PDF/, /^Fiche synthèse/]) {
      await expect(dialog.getByRole('button', { name: beta })).toHaveCount(0)
    }
  })

  test('AC2 — le parcours 90 % : ouvrir → copier, en UN geste', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const dialog = await openPartager(page)

    // Le CTA est là, sans dérouler quoi que ce soit. C'est TOUTE la story.
    const copier = dialog.getByRole('button', { name: /copier le lien/i })
    await expect(copier).toBeVisible()

    // Sentinelle : sans elle, un clic no-op (handler absent, exception avalée) laisserait le
    // presse-papier inchangé et l'assertion passerait au vert en ne prouvant rien.
    await page.evaluate(() => navigator.clipboard.writeText('SENTINELLE_RIEN_COPIE'))
    await copier.click()

    const lien = await page.evaluate(() => navigator.clipboard.readText())
    expect(lien).not.toBe('SENTINELLE_RIEN_COPIE')
    expect(lien).toContain(`/territoire/${TYPE}/${CODE}`)
    await expect(dialog.getByRole('button', { name: /^copié$/i })).toBeVisible()
  })

  test('AC2 — les contrôles fins sont REPLIÉS à l’ouverture', async ({ page }) => {
    const dialog = await openPartager(page)

    // Les 3 tiroirs existent…
    for (const tiroir of [/soigner l’aperçu/i, /options avancées/i, /autres façons de partager/i]) {
      await expect(dialog.getByRole('button', { name: tiroir })).toHaveAttribute('aria-expanded', 'false')
    }
    // …et leur contenu n'est pas dans le DOM (démonté, pas masqué).
    await expect(dialog.getByText(/Citation académique/i)).toHaveCount(0)
    await expect(dialog.getByPlaceholder(/PIN à 4 chiffres/i)).toHaveCount(0)
    await expect(dialog.locator('pre')).toHaveCount(0)
  })

  test('AC10 — les contrôles morts sont absents, tiroirs OUVERTS compris', async ({ page }) => {
    const dialog = await openPartager(page)
    // 14-9bis — « Plus d'options » (réseaux) est absorbé par le tiroir « QR code et réseaux sociaux ».
    for (const tiroir of [/qr code et réseaux/i, /soigner l’aperçu/i, /options avancées/i, /autres façons de partager/i]) {
      await dialog.getByRole('button', { name: tiroir }).click()
    }
    await expect(dialog.getByText(/Action directe/i)).toHaveCount(0)
    await expect(dialog.getByText(/Email de contact/i)).toHaveCount(0)
    await expect(dialog.getByText(/Envoyer par email/i)).toHaveCount(0)
    await expect(dialog.getByText(/Copier le lien de présentation/i)).toHaveCount(0)
  })

  test('AC4 — modifier une option repasse le bouton en « recopier »', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const dialog = await openPartager(page)

    await dialog.getByRole('button', { name: /copier le lien/i }).click()
    await expect(dialog.getByRole('button', { name: /^copié$/i })).toBeVisible()

    // Muter une option depuis l'Étage 2 : le lien change ⇒ le lien copié est périmé.
    //
    // ⚠️ REQUALIFIÉ par 14-4 : le levier était « Mode présentation », désormais gaté beta (AC9)
    // et donc ABSENT sur ce serveur sans DB (défaut OFF). L'objet du test — « une option mutée
    // repasse le bouton en recopier, et la re-copie prend la valeur à jour » — est INTACT : il
    // ne porte pas sur le mode présentation, qui n'était que le levier le plus proche. On prend
    // « Vue figée », option NON beta, donc toujours rendue. Le pendant beta du toggle est
    // couvert par `e2e/beta-on/`.
    await dialog.getByRole('button', { name: /options avancées/i }).click()
    await dialog.getByText('Vue figée (filtres désactivés)').click()

    const recopier = dialog.getByRole('button', { name: /lien modifié — recopier/i })
    await expect(recopier).toBeVisible()

    // AC3 — la re-copie prend la valeur À JOUR (lue au clic), pas celle mémorisée.
    await recopier.click()
    await expect(dialog.getByRole('button', { name: /^copié$/i })).toBeVisible()
    const lien = await page.evaluate(() => navigator.clipboard.readText())
    expect(lien).toContain('lock=1')
  })

  // Story backlog-cliquables-2 (AC2) : l'interrupteur était un `<label onClick>` sans input, ni
  // focalisable ni annoncé. jsdom ne simule pas l'activation clavier d'un `<button>` : seul le
  // vrai navigateur prouve qu'Espace et Entrée basculent.
  test('cliquables-2 : « Vue figée » se bascule au clavier, Espace puis Entrée', async ({ page }) => {
    const dialog = await openPartager(page)
    await dialog.getByRole('button', { name: /options avancées/i }).click()
    const figee = dialog.getByRole('switch', { name: 'Vue figée (filtres désactivés)' })
    await expect(figee).toHaveAttribute('aria-checked', 'false')
    await figee.focus()
    await page.keyboard.press('Space')
    await expect(figee).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Enter')
    await expect(figee).toHaveAttribute('aria-checked', 'false')
  })

  test('AC7 — sur un territoire, le segmented dit « Territoire entier »', async ({ page }) => {
    const dialog = await openPartager(page)
    await expect(dialog.getByRole('radio', { name: /territoire entier/i })).toBeVisible()
  })

  // ─── Story 14-12 ───────────────────────────────────────────────────────────
  test('14-12 AC1 — « Fiche officielle » a disparu du tiroir « Autres façons »', async ({ page }) => {
    const dialog = await openPartager(page)
    await dialog.getByRole('button', { name: /autres façons de partager/i }).click()
    await expect(dialog.getByRole('button', { name: /copier le lien fiche/i })).toHaveCount(0)
    await expect(dialog.getByText(/Fiche officielle/i)).toHaveCount(0)
    // Le bloc « Intégrer » reste.
    await expect(dialog.getByText(/Intégrer sur un site web/i)).toBeVisible()
  })

  test('14-12 AC2 — « Copier le code HTML » copie le snippet en un clic', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const dialog = await openPartager(page)
    await dialog.getByRole('button', { name: /autres façons de partager/i }).click()

    const copier = dialog.getByRole('button', { name: /copier le code html/i })
    await expect(copier).toBeVisible()
    await page.evaluate(() => navigator.clipboard.writeText('SENTINELLE_RIEN_COPIE'))
    await copier.click()

    const snippet = await page.evaluate(() => navigator.clipboard.readText())
    expect(snippet).not.toBe('SENTINELLE_RIEN_COPIE')
    expect(snippet).toContain('<a href=')
    await expect(dialog.getByRole('button', { name: /code copié !/i })).toBeVisible()
  })

  test('14-12 AC3/AC4 — onglet Données : toggle sous le récap, libellé honnête au basculement', async ({ page }) => {
    const dialog = await openPartager(page)
    await dialog.getByRole('button', { name: 'Données', exact: true }).click()

    // Le toggle est rendu dans le corps de l'onglet (plus dans le header).
    const segmented = dialog.getByRole('radiogroup')
    await expect(segmented).toBeVisible()

    // Bascule « Territoire entier » ⇒ libellé honnête, sans « filtres appliqués ».
    await dialog.getByRole('radio', { name: /territoire entier/i }).click()
    await expect(dialog.getByRole('heading', { name: 'Export du territoire entier' })).toBeVisible()
    await expect(dialog.getByText(/filtres appliqués/i)).toHaveCount(0)
  })
})
