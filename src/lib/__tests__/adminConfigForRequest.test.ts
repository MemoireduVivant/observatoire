// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-1-surfaces` (BAS-1) — LA PORTE UNIQUE (AC1, AC9).
 *
 * `getAdminConfigForRequest()` est le seul point de `src/**` qui lit le header
 * `x-preview-config`. Ce que ces tests protègent, et qu'aucun type ne voit :
 *
 *  - **le chemin SANS preview doit rester byte-identique à celui d'aujourd'hui.** Le perdre
 *    n'affiche aucune erreur : ça ajoute une requête base à chaque page, pour TOUS les
 *    visiteurs de TOUTES les instances. L'assertion qui compte est donc négative
 *    (`getAdminConfig` **non appelé**) ;
 *  - **la mémoïsation est par REQUÊTE.** Deux appels dans un même rendu ⇒ une lecture base ;
 *    deux rendus ⇒ deux lectures. La seconde moitié est ce qui distingue `cache()` de React
 *    d'`unstable_cache` : elle prouve qu'un preview ne peut pas fuiter d'un visiteur à
 *    l'autre (AC5ter).
 *
 * ⚠️ Sous Vitest, `cache()` de React est un **no-op** : le build résolu par Node définit
 * `cache = fn => (...a) => fn(...a)`. Un test de déduplication écrit naïvement serait donc
 * vert **même sans le `cache()` en production**. D'où le mock vers le build `react-server` et
 * le scope de requête simulé — voir `src/test/reactRequestScope.ts`.
 *
 * ⚠️ Branche « preview présent » NON couvrable en E2E (serveur Playwright sans base ⇒ toujours
 * la branche défaut, AC11). La preuve est unitaire.
 */
import { describe, it, expect, beforeEach, vi, afterAll } from 'vitest'

// L'en-tête d'aperçu n'est lu que sur une instance de démonstration : ces requêtes en sont.
vi.stubEnv('SANDBOX_ADMIN_ENABLED', 'true')
afterAll(() => vi.unstubAllEnvs())

vi.mock('react', async () => (await import('../../test/reactRequestScope')).chargerBuildReactServer())

// ⚠️ **`site_access` est PRÉSENTE dans les deux fixtures, et ce n'est pas décoratif.**
// Correctif de revue adverse du 2026-09-03 : sans elle, le test de filtrage ci-dessous
// (`not.toHaveProperty`) passait à vide et encodait une attente FAUSSE en production —
// `getAdminConfig()` rend bien cette clé, et `layout.tsx` en dépend pour décider de la gate.
const GATE = { enabled: true, hash: 'vrai-hash', version: 9 }
const CACHED = { theme: { primary_ramp: ['#cacaca'], accent_color: '#c0ffee' }, logo: { url: '/cache.png' }, site_access: GATE }
const LIVE = { theme: { primary_ramp: ['#11ee11'], accent_color: '#abcdef' }, logo: { url: '/live.png' }, site_access: GATE }

vi.mock('../adminConfig', () => ({
  getAdminConfigCached: vi.fn(async () => CACHED),
  getAdminConfig: vi.fn(async () => LIVE),
}))

const enTete = { valeur: null as string | null }
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers(enTete.valeur === null ? {} : { 'x-preview-config': enTete.valeur })),
}))

const { dansUnScopeDeRequete } = await import('../../test/reactRequestScope')
const { getAdminConfig, getAdminConfigCached } = await import('../adminConfig')
const { getAdminConfigForRequest } = await import('../adminConfigEffective')

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64')

beforeEach(() => {
  enTete.valeur = null
  vi.mocked(getAdminConfig).mockClear()
  vi.mocked(getAdminConfigCached).mockClear()
})

describe('getAdminConfigForRequest — header ABSENT ⇒ chemin d’aujourd’hui (AC9)', () => {
  it('rend la config CACHÉE, et ne lit JAMAIS la base en live', async () => {
    const res = await dansUnScopeDeRequete(() => getAdminConfigForRequest())
    expect(res).toBe(CACHED)
    // L'assertion qui compte : aucune requête base de plus sur le chemin normal.
    expect(getAdminConfig).not.toHaveBeenCalled()
    expect(getAdminConfigCached).toHaveBeenCalledTimes(1)
  })
})

describe('getAdminConfigForRequest — header PRÉSENT ⇒ live + overrides', () => {
  it('lit la base en live et applique les overrides du visiteur', async () => {
    enTete.valeur = b64({ theme: { primary_ramp: ['#ff0000'], accent_color: '#ff0000' } })
    const res = await dansUnScopeDeRequete(() => getAdminConfigForRequest())
    expect(getAdminConfig).toHaveBeenCalledTimes(1)
    expect(getAdminConfigCached).not.toHaveBeenCalled()
    // Merge SHALLOW sur la config LIVE (et non sur les défauts d'usine) : c'est ce qui fait
    // qu'un preview de couleur ne fait pas disparaître le logo de l'instance de démonstration.
    expect(res.theme).toEqual({ primary_ramp: ['#ff0000'], accent_color: '#ff0000' })
    expect(res.logo).toEqual({ url: '/live.png' })
  })

  it('un header ILLISIBLE retombe sur le cache, sans throw', async () => {
    enTete.valeur = 'pas du base64 !'
    const res = await dansUnScopeDeRequete(() => getAdminConfigForRequest())
    expect(res).toBe(CACHED)
    expect(getAdminConfig).not.toHaveBeenCalled()
  })

  it('`site_access` du VISITEUR est ignorée ; celle de l’INSTANCE survit intacte', async () => {
    // Sans ce filtre, un `?preview=` ouvrirait un observatoire protégé par mot de passe —
    // `layout.tsx` lit `config.site_access?.enabled` et il est le premier consommateur de
    // cette porte. Le filtre vit dans l'aiguillage ; ce test le prouve DEPUIS la porte.
    //
    // ⛔ **L'assertion porte sur la VALEUR SERVIE, jamais sur l'absence de la clé.** Correctif
    // de revue adverse du 2026-09-03 : la version d'origine écrivait
    // `expect(res).not.toHaveProperty('site_access')`, ce qui est **faux en production** — la
    // clé DOIT être là, `getAdminConfig()` la rend et la gate en dépend. Elle ne passait que
    // parce que le fixture `LIVE` ne la portait pas. Le danger n'était pas le vert : c'est
    // qu'un contributeur constatant le mensonge « corrige » l'aiguillage pour supprimer la clé
    // de la SORTIE — et le test devient vert **à l'instant exact où la gate s'ouvre**.
    enTete.valeur = b64({ site_access: { enabled: false, hash: '', version: 1 }, theme: { primary_ramp: ['#00ff00'] } })
    const res = await dansUnScopeDeRequete(() => getAdminConfigForRequest())
    expect(res.site_access).toEqual(GATE)
    expect(res.site_access?.enabled).toBe(true) // le `false` du visiteur n'a PAS pris
    // le reste du preview, lui, passe (thème fusionné champ par champ sur le live, backlog-admin-07)
    expect(res.theme).toEqual({ primary_ramp: ['#00ff00'], accent_color: '#abcdef' })
  })

  it('⛔ un preview ne portant QUE des clés interdites ne coûte AUCUNE lecture live', async () => {
    // Correctif de revue adverse du 2026-09-03. Le test de vacuité se faisait AVANT le
    // filtrage : `{site_access:…}` n'est pas vide, donc la branche DÉMO partait lire la base
    // **hors cache** pour produire un résultat identique à la version cachée. Comme la porte
    // est appelée par `RootLayout`, c'était une requête de plus sur CHAQUE page, sur un pool
    // `max: 5` — invisible à l'écran, mesurable seulement en base.
    enTete.valeur = b64({ site_access: { enabled: false, hash: '', version: 1 } })
    const res = await dansUnScopeDeRequete(() => getAdminConfigForRequest())
    expect(res).toBe(CACHED)
    expect(getAdminConfig).not.toHaveBeenCalled()
  })
})

describe('getAdminConfigForRequest — mémoïsation PAR REQUÊTE (AC1bis, AC5ter)', () => {
  it('quatre appels dans le MÊME rendu ⇒ une seule lecture base', async () => {
    // Les 4 appels d'une fiche espèce prévisualisée : `layout.generateMetadata`, `RootLayout`,
    // `page.generateMetadata`, `EspecePage`. Sans le `cache()`, ce sont 4 lectures LIVE sur un
    // pool à `max: 5` — et surtout 4 instantanés distincts de la base, donc un titre et un
    // thème qui peuvent venir de deux versions différentes pendant que l'admin enregistre.
    enTete.valeur = b64({ theme: { primary_ramp: ['#ff0000'], accent_color: '#ff0000' } })
    await dansUnScopeDeRequete(async () => {
      await getAdminConfigForRequest()
      await getAdminConfigForRequest()
      await getAdminConfigForRequest()
      await getAdminConfigForRequest()
    })
    expect(getAdminConfig).toHaveBeenCalledTimes(1)
  })

  it('deux rendus DISTINCTS ⇒ deux lectures : le preview ne fuit pas d’un visiteur à l’autre', async () => {
    enTete.valeur = b64({ theme: { primary_ramp: ['#ff0000'], accent_color: '#ff0000' } })
    await dansUnScopeDeRequete(() => getAdminConfigForRequest())
    await dansUnScopeDeRequete(() => getAdminConfigForRequest())
    expect(getAdminConfig).toHaveBeenCalledTimes(2)
  })
})
