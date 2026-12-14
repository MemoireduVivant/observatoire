// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-1-surfaces` (BAS-1) — **AC1bis, AC négatif de perf.**
 *
 * Ce test ne relit pas le code : il **compte les requêtes** réellement envoyées au pool par un
 * rendu, avec et sans preview, en laissant tourner le VRAI `adminConfig`.
 *
 * Ce qu'il attrape, et que rien d'autre ne voit : sans le `cache()` de React sur la porte,
 * une fiche espèce prévisualisée fait **4** `SELECT … FROM admin_config` (les deux
 * `generateMetadata` plus les deux corps) sur un pool à `max: 5` — et surtout **4 instantanés
 * distincts** de la base, donc un titre d'une version et un thème d'une autre pendant que
 * l'administrateur du bac à sable enregistre. La page reste parfaitement normale : aucune
 * erreur, aucun test de rendu rouge.
 *
 * ⚠️ `unstable_cache` est ici remplacé par une mémoïsation **réellement mémoïsante** (et non
 * par un passthrough) : c'est ce qui rend la mesure « sans preview » comparable à la
 * production. Un passthrough donnerait 4 requêtes des deux côtés et l'écart mesuré serait nul
 * par accident — le test serait vert en disant faux.
 *
 * ⚠️ Sous Vitest, `cache()` de React est un no-op : voir `src/test/reactRequestScope.ts`.
 */
import { describe, it, expect, beforeEach, vi, afterAll } from 'vitest'

// L'en-tête d'aperçu n'est lu que sur une instance de démonstration : ces requêtes en sont.
vi.stubEnv('SANDBOX_ADMIN_ENABLED', 'true')
afterAll(() => vi.unstubAllEnvs())

vi.mock('react', async () => (await import('../../test/reactRequestScope')).chargerBuildReactServer())

vi.mock('@/lib/db', () => ({ default: { query: vi.fn(async () => ({ rows: [] })) } }))

// Mémoïsation qui IMITE `unstable_cache` (cross-requête, partagée) — sans quoi la mesure de
// référence « sans preview » ne vaudrait rien.
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: () => Promise<unknown>) => {
    let memo: Promise<unknown> | null = null
    return () => (memo ??= fn())
  },
}))

const enTete = { valeur: null as string | null }
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers(enTete.valeur === null ? {} : { 'x-preview-config': enTete.valeur })),
}))

const pool = (await import('@/lib/db')).default
const { dansUnScopeDeRequete } = await import('../../test/reactRequestScope')
const { getAdminConfigForRequest } = await import('../adminConfigEffective')

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64')

/** Les lectures de la table de configuration, et elles seules. */
function lecturesAdminConfig(): number {
  return vi
    .mocked(pool.query)
    .mock.calls.filter((c) => String(c[0]).includes('admin_config')).length
}

/** Les 4 appels d'une fiche espèce : les deux `generateMetadata`, les deux corps. */
async function rendreUneFicheEspece(): Promise<void> {
  await dansUnScopeDeRequete(async () => {
    await getAdminConfigForRequest() // layout.generateMetadata
    await getAdminConfigForRequest() // RootLayout
    await getAdminConfigForRequest() // page.generateMetadata
    await getAdminConfigForRequest() // EspecePage
  })
}

beforeEach(() => {
  enTete.valeur = null
  vi.mocked(pool.query).mockClear()
})

describe('AC1bis — le coût base d’un rendu prévisualisé', () => {
  it('sans preview : un rendu ⇒ une seule lecture (cache partagé)', async () => {
    await rendreUneFicheEspece()
    expect(lecturesAdminConfig()).toBe(1)
  })

  it('avec preview : PAS PLUS D’UNE lecture de plus que sans preview', async () => {
    await rendreUneFicheEspece()
    const sansPreview = lecturesAdminConfig()

    vi.mocked(pool.query).mockClear()
    enTete.valeur = b64({ theme: { primary_ramp: ['#ff0000'] } })
    await rendreUneFicheEspece()
    const avecPreview = lecturesAdminConfig()

    expect(avecPreview).toBeLessThanOrEqual(sansPreview + 1)
    // Et la valeur exacte, pour que l'échec dise quel chiffre a bougé : 1, pas 4.
    expect(avecPreview).toBe(1)
  })
})
