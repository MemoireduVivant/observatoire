// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-11-capture-par-geste` (BAS-11) — **T4/T8 : le marqueur est
 * posé au POINT DE REFUS, et seulement là.**
 *
 * ## Ce que ce fichier prouve, et pourquoi le prouver au niveau de la couche de données
 *
 * Le défaut réparé n'est pas un silence mais une **vérité partielle** : le bouton « Enregistrer »
 * de « Style de la carte » lançait trois écritures, deux entraient dans le lien, la troisième
 * allait dans la table `choropleth_config` — et le bandeau annonçait « Ce lien emporte 2
 * réglages » sans nommer la rampe que le visiteur venait précisément de régler.
 *
 * ✅ Ce cas d'origine a été RÉSOLU par la story `backlog-admin-05` (le style est devenu la clé
 * `choropleth_style`, qui voyage) : `saveChoroplethAdminConfig` a quitté la couche de données, et
 * `saveStatInfo` reste la seule écriture non portable. Les propriétés ci-dessous tiennent pour elle.
 *
 * ⇒ Le point d'accrochage est la couche de données, là où le refus est **détecté et typé**, et
 * pas l'écran (BAS-4 / rideau D : les écrans ne touchent jamais l'accumulateur). C'est donc ici
 * que la propriété se teste, sans monter un seul composant.
 *
 * ⚠️ **Les deux AC les plus importants du fichier sont NÉGATIFS** : hors bac à sable aucun
 * marqueur n'est posé (AC6), et `resetAdminConfig` — dont l'écran est fermé — n'en pose aucun
 * non plus (D7). Une déclaration trop large nommerait au visiteur un réglage qu'il n'a aucun
 * moyen d'écrire, ce qui est le même mensonge dans l'autre sens.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveStatInfo, resetAdminConfig } from '../admin'
import { SANDBOX_LECTURE_SEULE, estRefusSandbox } from '@/lib/sandboxAdmin'
import { publierCollecteNonPortable, MARQUEURS_NON_PORTABLES } from '@/lib/sandboxNonPortable'

const reponse = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(JSON.stringify(body)),
})

/** Le point de collecte, remplacé par un espion — c'est exactement ce que publie le provider. */
let collecte: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.unstubAllGlobals()
  collecte = vi.fn()
  publierCollecteNonPortable(collecte as unknown as (cle: string, valeur: unknown) => void)
})

/** Les écritures non portables ATTEIGNABLES en bac à sable, et le marqueur que chacune nomme. */
const ATTEIGNABLES = [
  ['saveStatInfo', () => saveStatInfo('x', {}), 'stat_info_overrides'],
] as const

describe('BAS-11 / AC1, AC2 — le refus d’une écriture non portable DÉCLARE son marqueur', () => {
  it.each(ATTEIGNABLES)('%s ⇒ déclare son marqueur', async (_nom, appel, marqueur) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
    await expect(appel()).rejects.toSatisfy((e: unknown) => estRefusSandbox(e))
    expect(collecte).toHaveBeenCalledWith(marqueur, null)
  })

  it('⚠️ N refus de la même écriture ne déclarent QU’UN réglage à nommer (l’accumulateur est une Map)', async () => {
    // L'ex-`saveChoroplethAdminConfig` faisait un `PUT` par ligne : N refus posaient N fois le MÊME
    // marqueur. Le cas reste possible (deux enregistrements successifs) et sans conséquence par
    // construction, sinon le bandeau dirait « Ne voyage pas : les textes, les textes ».
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
    await Promise.all([saveStatInfo('a', {}).catch(() => {}), saveStatInfo('b', {}).catch(() => {})])
    const cles = new Set(collecte.mock.calls.map((c) => c[0]))
    expect(cles).toEqual(new Set(['stat_info_overrides']))
  })

  it('⛔ la VALEUR déclarée est `null` : un marqueur est un aveu, il n’a rien à emporter', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
    await expect(saveStatInfo('x', { info: 'texte du visiteur' } as never)).rejects.toThrow()
    // ⛔ Le payload du visiteur ne doit PAS entrer dans l'accumulateur : il n'est pas portable,
    // donc il ne sert qu'à peser (`construireChargePreview` le pèserait avant de l'écarter sur
    // sa clé) et surtout à laisser croire qu'il pourrait voyager.
    expect(collecte).toHaveBeenCalledWith('stat_info_overrides', null)
    for (const [, valeur] of collecte.mock.calls) expect(valeur).toBeNull()
  })
})

describe('BAS-11 / AC2 — le marqueur survit au `capterEchecInfo` de `/admin/statistiques`', () => {
  it('⛔ un appelant qui AVALE le rejet ne peut pas dé-poser le marqueur', async () => {
    // ⚠️ `StatistiquesPanel` enveloppe `saveStatInfo` dans `capterEchecInfo`, qui **catche** le
    // rejet et le rend comme valeur — pour que le `Promise.all` n'emporte pas le verdict de
    // `signalerResultat` (revue adverse de `backlog-kpi-placement`, 2026-09-03). C'est
    // exactement la forme d'enveloppe qui pourrait faire disparaître un effet de bord.
    // ⇒ Elle ne peut pas : le marqueur est posé AVANT le `throw`, dans la couche de données.
    // C'est aussi la raison pour laquelle le point d'accrochage est là et pas dans l'écran.
    const capterEchecInfo = (p: Promise<unknown>): Promise<unknown> =>
      p.then(() => null).catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))))

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
    const issue = await capterEchecInfo(saveStatInfo('nb_obs', {}, 'fiche'))

    expect(issue).toBeInstanceOf(Error)
    expect(estRefusSandbox(issue)).toBe(true)
    expect(collecte).toHaveBeenCalledWith('stat_info_overrides', null)
  })
})

describe('BAS-11 / AC6 — ⛔ AC NÉGATIF : hors bac à sable, AUCUN marqueur n’est posé', () => {
  const NON_REFUS = [
    ['succès (200)', reponse(200, { ok: true })],
    ['panne serveur (500)', reponse(500, { error: 'boom' })],
    ['403 CSRF — même statut, autre cause (G5 de BAS-3)', reponse(403, { error: 'CSRF check failed' })],
    ['403 sans corps lisible', { ok: false, status: 403, json: () => Promise.reject(new Error('x')), text: () => Promise.resolve('') }],
  ] as const

  it.each(NON_REFUS)('%s ⇒ rien n’est déclaré', async (_cas, rep) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(rep))
    await saveStatInfo('x', {}).catch(() => {})
    expect(
      collecte,
      'Sur une instance NORMALE l’écriture réussit et le refus n’a jamais lieu : l’accumulateur ' +
        'doit rester vide par construction (pendant de l’AC11 de BAS-4). Un marqueur posé hors ' +
        'bac à sable ferait apparaître un aveu sur un back-office qui vient d’enregistrer.'
    ).not.toHaveBeenCalled()
  })
})

describe('BAS-11 / D7 — `resetAdminConfig` est CLASSÉE, pas oubliée', () => {
  it('son refus ne déclare AUCUN marqueur : son écran est fermé en bac à sable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
    await expect(resetAdminConfig()).rejects.toSatisfy((e: unknown) => estRefusSandbox(e))
    expect(
      collecte,
      '`/admin/securite` est fermé en bac à sable (`CHEMINS_ADMIN_FERMES_EN_SANDBOX`) : nommer ' +
        'un réglage que le visiteur n’a aucun moyen d’écrire est le même mensonge que de taire ' +
        'celui qu’il vient de régler.'
    ).not.toHaveBeenCalled()
  })
})

describe('BAS-11 / AC7 — ⛔ AC NÉGATIF : hors provider, la déclaration est un NO-OP silencieux', () => {
  it('aucune exception, aucun avertissement, et le rejet reste celui du refus', async () => {
    // Treize écrans et plus mockent `useAdminConfig` ; la couche de données est par ailleurs
    // appelée depuis l'accueil PUBLIC. Une exception ferait rougir des suites qui n'ont rien à
    // voir avec le bac à sable.
    publierCollecteNonPortable(null)
    const avertir = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const rougir = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))

    await expect(saveStatInfo('x', {})).rejects.toSatisfy((e: unknown) =>
      estRefusSandbox(e)
    )
    expect(avertir).not.toHaveBeenCalled()
    expect(rougir).not.toHaveBeenCalled()
    avertir.mockRestore()
    rougir.mockRestore()
  })
})

describe('BAS-11 — contrôle anti-vide : les marqueurs du dépôt sont bien EXERCÉS', () => {
  it('chaque marqueur déclaré a au moins une écriture qui le pose', async () => {
    // ⛔ Sans ce contrôle, un marqueur ajouté à `MARQUEURS_NON_PORTABLES` sans route ni
    // appelant serait un aveu MORT : déclaré, nommé au bandeau, et jamais atteint.
    const poses = new Set<string>()
    for (const [, appel] of ATTEIGNABLES) {
      collecte = vi.fn()
      publierCollecteNonPortable(collecte as unknown as (cle: string, valeur: unknown) => void)
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
      await appel().catch(() => {})
      for (const [cle] of collecte.mock.calls) poses.add(cle as string)
    }
    expect([...poses].sort()).toEqual([...MARQUEURS_NON_PORTABLES].sort())
  })
})
