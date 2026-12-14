// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-1-surfaces` (BAS-1) — **AC12 : `beta_features` prévisualisable
 * ne doit pas rester MORTE.**
 *
 * La clé est dans `previewAdminConfigSchema`, donc un lien la portant est accepté par Zod et
 * mergé par l'aiguillage. Mais les **quatre pages** que cette story câble ne lisent jamais
 * `adminConfig.beta_features` : elles appellent `resolveBetaFeatures()`, qui va chercher la
 * valeur par son PROPRE SQL. Sans le court-circuit prouvé ici, le curseur « Mode présentation »
 * et l'onglet PDF seraient morts dans la démonstration commerciale — Zod vert, page normale,
 * suite verte. C'est exactement la panne que le lot entier existe pour empêcher.
 *
 * ⛔ **Pourquoi un ARGUMENT et pas une lecture du header dans le résolveur** (D6, AC5ter) :
 * `resolveBetaFeatures` porte un cache **module-level à TTL 30 s**, partagé par tous les
 * visiteurs du process — un `unstable_cache` sans le nom, que la garde AC3 de BAS-0 ne voit
 * pas (elle n'inspecte que les `unstable_cache` littéraux). Injecter le preview DEDANS
 * servirait la configuration d'un visiteur à tous les autres pendant 30 secondes, garde au
 * vert. L'argument, lui, court-circuite ce cache : il n'y entre jamais.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

const pool = (await import('@/lib/db')).default
const { resolveBetaFeatures, invalidateBetaFeaturesCache } = await import('../betaFeatures')

/** La base dit : PDF activé. */
function baseDitPdfOn() {
  vi.mocked(pool.query).mockResolvedValue({ rows: [{ value: { pdf: true } }] } as never)
}

beforeEach(() => {
  invalidateBetaFeaturesCache()
  vi.mocked(pool.query).mockReset()
  baseDitPdfOn()
  delete process.env.BETA_PDF
  delete process.env.BETA_PRESENTATION
})
afterEach(() => {
  invalidateBetaFeaturesCache()
})

describe('AC12 — sans argument, le comportement d’aujourd’hui est INCHANGÉ', () => {
  it('lit la base et rend sa valeur', async () => {
    expect(await resolveBetaFeatures()).toEqual({ pdf: true, fiche_synthese: false, presentation: false })
    expect(pool.query).toHaveBeenCalledTimes(1)
  })
})

describe('AC12 — avec argument, la valeur du visiteur gagne SANS toucher la base', () => {
  it('court-circuite la lecture DB', async () => {
    const res = await resolveBetaFeatures({ presentation: true })
    expect(res).toEqual({ pdf: false, fiche_synthese: false, presentation: true })
    // ⚠️ L'assertion qui compte : le court-circuit est bien un court-circuit, pas un merge
    // en aval d'une lecture. Sinon le chemin preview paierait une requête de plus par page.
    expect(pool.query).not.toHaveBeenCalled()
  })

  it('deep-merge sur les défauts OFF, comme la lecture DB', async () => {
    // Un preview partiel ne doit pas rendre les autres flags `undefined` : même contrat
    // que le deep-merge de la lecture base (14-4, AC4).
    expect(await resolveBetaFeatures({ pdf: true })).toEqual({
      pdf: true, fiche_synthese: false, presentation: false,
    })
  })

  it.each([
    ['valeur non booléenne', { pdf: 'true' }],
    ['flag inconnu', { inexistant: true }],
    ['non-objet', 'pdf'],
    ['tableau', [1, 2]],
    ['null', null],
  ])('%s ⇒ ignoré, repli OFF (fail-open = OFF, INV-001 inchangé)', async (_cas, charge) => {
    expect(await resolveBetaFeatures(charge)).toEqual({
      pdf: false, fiche_synthese: false, presentation: false,
    })
  })
})

describe('AC12 — ⛔ l’override N’ENTRE PAS dans le cache module-level (AC5ter)', () => {
  it('après un appel avec override, un appel sans argument rend toujours la valeur de la BASE', async () => {
    // Le mode d'échec : la configuration d'un visiteur servie à tous les autres pendant 30 s,
    // sans qu'aucune garde ne rougisse.
    await resolveBetaFeatures({ presentation: true, pdf: false })
    const suivant = await resolveBetaFeatures()
    expect(suivant).toEqual({ pdf: true, fiche_synthese: false, presentation: false })
  })

  it('et l’inverse : un cache DB déjà chaud ne masque pas l’override', async () => {
    await resolveBetaFeatures()
    vi.mocked(pool.query).mockClear()
    const res = await resolveBetaFeatures({ presentation: true })
    expect(res.presentation).toBe(true)
    expect(res.pdf).toBe(false) // la valeur DB `pdf: true` ne survit pas au court-circuit
    expect(pool.query).not.toHaveBeenCalled()
  })
})

describe('AC12 — la cascade `BETA_*` reste appliquée PAR-DESSUS l’override', () => {
  it('un `BETA_PDF=1` gagne sur un override qui dit `false`', async () => {
    // C'est la raison même pour laquelle les pages ne lisent PAS `adminConfig.beta_features`
    // en direct (cf. le commentaire de `territoire/[type]/[code]/page.tsx`) : la valeur brute
    // ne porte pas la cascade env. Le court-circuit doit donc entrer AVANT elle, pas après.
    process.env.BETA_PDF = '1'
    expect((await resolveBetaFeatures({ pdf: false })).pdf).toBe(true)
  })

  it('un `BETA_PRESENTATION=0` éteint un override qui dit `true`', async () => {
    process.env.BETA_PRESENTATION = '0'
    expect((await resolveBetaFeatures({ presentation: true })).presentation).toBe(false)
  })
})
