// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E de NON-RÉGRESSION du placement du bandeau KPI sur la surface TERRITOIRE — story
 * `backlog-kpi-placement-3-admin-et-territoire` (AC18).
 *
 * @story backlog-kpi-placement-3-admin-et-territoire
 * @depends-on src/lib/kpiPlacement.ts (territoireKpiEpingle)
 *             src/app/territoire/[type]/[code]/TerritoirePageClient.tsx
 *             src/components/ZoneDashboards.tsx
 *             src/components/TerritoireKpiBandeau.tsx
 * @invariant en mode `'flux'` (le défaut, donc tout le parc), le bandeau KPI est rendu UNE fois,
 *            SOUS la barre de filtres, et les 2 chiffres de l'en-tête restent gouvernés par
 *            `show_header_kpis` — exactement comme avant la story.
 *
 * ⛔ **Ce fichier ne prouve RIEN du mode `'entete'`, et ne le pourra jamais.** Le serveur
 * Playwright tourne SANS base de données : `adminConfig.kpi_placement` y est toujours vide, donc
 * `resolveKpiPlacement('territoire', …)` rend toujours `'flux'`. Même précédent que le shim
 * `share_menu`, `default_world` et `layers_config` : la branche configurée est prouvée par les
 * tests de RENDU (`TerritoirePageClient.kpiPlacement.test.tsx`,
 * `ZoneDashboards.kpiPlacement.test.tsx`) et la garde de câblage
 * (`kpiPlacementCablageTerritoire.test.ts`). Ne pas lire le vert de cet E2E comme un
 * acquittement du comportement épinglé.
 *
 * Servi SANS DB via `mockTerritoireAPIs` + `withCleanPreview` (cf. e2e/helpers/mock-api.ts),
 * comme `e2e/dashboards.spec.ts` et `e2e/badge-filtre-actif-19-14.spec.ts`.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM, withCleanPreview } from './helpers/mock-api'

/**
 * ⚠️ **Le gate `site_access` est évalué dans `layout.tsx`, AVANT que la page applique
 * `?preview=`** : sur un poste dont la base locale a `site_access.enabled = true`, toutes les
 * pages publiques redirigent vers `/acces` et AUCUN E2E territoire ne peut tourner (limitation
 * connue et documentée dans `e2e/helpers/mock-api.ts` ; la procédure pré-merge d'`e2e/README.md`
 * demande de désactiver le gate via `/admin/securite`). On SKIP explicitement plutôt que
 * d'échouer : un rouge dont la cause est l'environnement noie les vrais rouges. Patron repris de
 * `e2e/fiches-especes/kpi-placement-flux-non-regression.spec.ts` (story 2).
 */
function skipIfGated(page: Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return true
  }
  return false
}

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

const BANDEAU = '[data-testid="territoire-kpi-bandeau"]'
const EN_TETE = '[data-testid="territoire-header-kpis"]'

test.describe('territoire — sans DB, le bandeau KPI reste dans le flux (AC18)', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    await page.goto(URL)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return
    await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })
  })

  test('le bandeau est rendu UNE fois et une seule', async ({ page }) => {
    await expect(page.locator(BANDEAU)).toHaveCount(1, { timeout: 15_000 })
  })

  /**
   * ⚠️ L'ordre est lu dans le DOM, pas à l'écran : c'est l'ordre du DOM que la story engage
   * (AC14, « aucune remontée par CSS »), et c'est lui que suit un lecteur d'écran.
   */
  test('il vient APRÈS la barre de filtres — le statu quo du parc', async ({ page }) => {
    await expect(page.locator(BANDEAU)).toHaveCount(1, { timeout: 15_000 })
    const bandeauSuitLesFiltres = await page.evaluate(
      ([selBandeau, selFiltres]) => {
        const bandeau = document.querySelector(selBandeau)
        // ⚠️ **Ancrage sur `#filterbar-collapsible`, PAS sur `main [data-print-hide]`.** La carte
        // d'actions du header (Télécharger/Comparer/Partager) porte elle aussi `data-print-hide`
        // et vient AVANT dans le DOM : le sélecteur générique désignait donc cette carte, et la
        // comparaison rendait `false` dans LES DEUX modes — un test qui aurait été rouge pour la
        // bonne valeur et vert pour rien. Mesuré en revue navigateur (T8).
        const filtres = document.querySelector(selFiltres)
        if (!bandeau || !filtres) return null
        // DOCUMENT_POSITION_FOLLOWING = le bandeau suit les filtres dans l'ordre du document.
        return Boolean(
          filtres.compareDocumentPosition(bandeau) & Node.DOCUMENT_POSITION_FOLLOWING,
        )
      },
      [BANDEAU, '#filterbar-collapsible'] as const,
    )
    expect(bandeauSuitLesFiltres).toBe(true)
  })

  /**
   * ⚠️ AC15 — le doublon d'en-tête n'est ni supprimé ni neutralisé en mode `'flux'` : il reste
   * gouverné par `show_header_kpis`, dont le défaut (clé absente) est « affiché ». Le bloc est
   * masqué sous `sm:` — d'où la vérification de PRÉSENCE dans le DOM plutôt que de visibilité,
   * le viewport Playwright par défaut étant desktop mais la règle restant une règle de CSS.
   */
  test('les 2 chiffres de l’en-tête sont toujours là (flag au défaut)', async ({ page }) => {
    await expect(page.locator(EN_TETE)).toHaveCount(1, { timeout: 15_000 })
  })
})
