// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-0-transport` (BAS-0) — AIGUILLAGE de résolution (AC2).
 *
 * Ce que ces tests protègent, et qu'aucun type ne voit :
 *  - le chemin SANS preview doit rester le chemin d'aujourd'hui (cache PARTAGÉ). Le perdre
 *    ne casse rien de visible : ça ajoute une requête base à chaque page, pour tout le monde ;
 *  - le chemin AVEC preview doit lire la base EN LIVE. S'il lisait le cache, la configuration
 *    d'un visiteur serait servie **au visiteur suivant** — sans message d'erreur, et pour la
 *    durée du cache.
 *
 * ⚠️ Branche « preview présent » NON couvrable en E2E (serveur Playwright sans base ⇒ toujours
 * la branche défaut, AC9). Même précédent que le shim `share_menu`, `default_world` et
 * `layers_config` : la preuve est **unitaire**. Ne pas croire un E2E vert sur ce point.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'

// ⚠️ `theme` porte PLUSIEURS sous-clés exprès : avec un `theme` à un seul champ, un merge
// shallow et un deep merge rendent le MÊME résultat, et le grain réel du merge n'est prouvé
// par rien (relevé en revue adverse le 2026-09-03).
const CACHED = { theme: { primary_ramp: ['#cacaca'], accent_color: '#c0ffee' }, logo: { url: '/cache.png' } }
const LIVE = {
  theme: { primary_ramp: ['#11ee11'], accent_color: '#abcdef' },
  logo: { url: '/live.png' },
  site_access: { enabled: true, hash: 'x', version: 3 },
}

vi.mock('../adminConfig', () => ({
  getAdminConfigCached: vi.fn(async () => CACHED),
  getAdminConfig: vi.fn(async () => LIVE),
}))

const { getAdminConfig, getAdminConfigCached } = await import('../adminConfig')
const { getEffectiveAdminConfig } = await import('../adminConfigEffective')

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64')

beforeEach(() => {
  vi.mocked(getAdminConfig).mockClear()
  vi.mocked(getAdminConfigCached).mockClear()
})

describe('getEffectiveAdminConfig — header ABSENT ⇒ chemin actuel, cache partagé', () => {
  it.each([undefined, null, ''])('valeur %o ⇒ getAdminConfigCached, et LUI SEUL', async (v) => {
    const res = await getEffectiveAdminConfig(v)
    expect(res).toBe(CACHED)
    expect(getAdminConfigCached).toHaveBeenCalledTimes(1)
    // ⚠️ L'assertion qui compte : aucune requête live n'est ajoutée sur le chemin normal.
    expect(getAdminConfig).not.toHaveBeenCalled()
  })
})

describe('getEffectiveAdminConfig — header INVALIDE ⇒ repli sur le cache, jamais de throw', () => {
  it.each([
    ['alphabet hors base64', 'pas du base64 !'],
    ['base64 valide mais JSON illisible', Buffer.from('{{{').toString('base64')],
    ['clé inconnue refusée par Zod .strict()', b64({ cle_inexistante: 1 })],
    ['clé exclue volontairement (app_mode)', b64({ app_mode: 'espece' })],
    ['charge au-delà de la borne anti-DoS', 'A'.repeat(50_000)],
  ])('%s ⇒ cache, aucune lecture live', async (_cas, charge) => {
    const res = await getEffectiveAdminConfig(charge)
    expect(res).toBe(CACHED)
    expect(getAdminConfig).not.toHaveBeenCalled()
  })
})

describe('getEffectiveAdminConfig — charges valides mais SANS effet', () => {
  it('⛔ `{}` (`?preview=e30=`) reste sur le CACHE PARTAGÉ, pas de lecture live', async () => {
    // `{}` passe Zod `.strict()` et est TRUTHY : sans test de vacuité, un lien vide fait
    // payer une lecture base à CHAQUE navigation pour un rendu strictement identique.
    const res = await getEffectiveAdminConfig(b64({}))
    expect(res).toBe(CACHED)
    expect(getAdminConfig).not.toHaveBeenCalled()
  })
})

describe('getEffectiveAdminConfig — ⛔ `site_access` n’est JAMAIS prévisualisable', () => {
  it('un preview qui éteint la gate d’accès du site est IGNORÉ', async () => {
    // `site_access` est la gate mot de passe du site entier, lue par `RootLayout`. Elle
    // figure dans `previewAdminConfigSchema` depuis une époque où le preview ne servait
    // que deux pages territoire sans gate. Le premier consommateur prévu de cette
    // fonction est justement `layout.tsx` (BAS-1, priorité 1) : sans ce filtre, un lien
    // suffirait à ouvrir un observatoire protégé par mot de passe, sur toute instance.
    //
    // ⚠️ **Depuis le correctif de revue adverse du 2026-09-03, un preview ne portant QUE des
    // clés interdites retombe sur le chemin CACHÉ**, et c'est un renforcement, pas un
    // relâchement : le test de vacuité se fait désormais APRÈS le filtrage. Avant, ce lien-ci
    // n'était « pas vide », partait donc en branche DÉMO et payait une lecture base **non
    // cachée** pour produire un résultat identique à la version cachée — sur CHAQUE page, la
    // porte étant appelée par `RootLayout`, sur un pool `max: 5`.
    //
    // Ce qui compte reste vrai, et l'est deux fois plutôt qu'une : la gate servie est celle de
    // l'INSTANCE, jamais le `enabled: false` du visiteur.
    const res = await getEffectiveAdminConfig(b64({ site_access: { enabled: false, hash: '', version: 0 } }))
    expect(res).toBe(CACHED) // chemin caché : le lien est un no-op complet
    expect(getAdminConfig).not.toHaveBeenCalled() // …et il ne coûte AUCUNE lecture live
  })

  it('⛔ mêlée à une clé légitime, la clé interdite tombe et la GATE DE L’INSTANCE survit', async () => {
    // Le cas qui prouve vraiment le filtre : le lien n'est PAS un no-op (il porte un thème),
    // donc la branche DÉMO est prise, `LIVE` est le socle — et `site_access` doit en sortir
    // intacte, avec sa valeur d'instance, pas celle du visiteur.
    const res = await getEffectiveAdminConfig(
      b64({ site_access: { enabled: false, hash: '', version: 0 }, theme: { primary_ramp: ['#ff00ff'] } })
    )
    expect(getAdminConfig).toHaveBeenCalledTimes(1)
    expect(res.site_access).toBe(LIVE.site_access)
    expect(res.site_access.enabled).toBe(true) // le `false` du visiteur n'a PAS pris
    // le reste du preview passe (thème fusionné champ par champ sur le live, story backlog-admin-07)
    expect(res.theme).toEqual({ primary_ramp: ['#ff00ff'], accent_color: LIVE.theme.accent_color })
  })

  it('…et la clé interdite n’empêche pas les autres de passer', async () => {
    // Le filtre RETIRE la clé interdite, il ne rejette pas le lien : sinon un lien
    // légitime portant `site_access` par accident perdrait TOUS ses réglages d'un coup.
    const res = await getEffectiveAdminConfig(
      b64({ site_access: { enabled: false, hash: '', version: 0 }, region_ref: { cd_sig: ['INSEER32'] } })
    )
    expect(res.region_ref).toEqual({ cd_sig: ['INSEER32'] })
    expect(res.site_access).toBe(LIVE.site_access)
  })
})

describe('getEffectiveAdminConfig — header VALIDE ⇒ live + merge, HORS cache', () => {
  it('lit la base EN LIVE et ne touche pas le cache partagé', async () => {
    await getEffectiveAdminConfig(b64({ theme: { primary_ramp: ['#d000d0'] } }))
    expect(getAdminConfig).toHaveBeenCalledTimes(1)
    // ⛔ La faute que toute la story existe pour empêcher : servir la config d'un
    // visiteur à tous les autres via `unstable_cache`.
    expect(getAdminConfigCached).not.toHaveBeenCalled()
  })

  it('le réglage du visiteur GAGNE sur la valeur de la base', async () => {
    const res = await getEffectiveAdminConfig(b64({ theme: { primary_ramp: ['#d000d0'] } }))
    expect(res.theme?.primary_ramp).toEqual(['#d000d0'])
  })

  it('⚠️ le merge remplace la SECTION entière, SAUF `theme` (seule exception)', async () => {
    // Entre sections, le shallow : une section prévisualisée remplace la section live en bloc.
    // ⇒ Le producteur de liens (BAS-4) doit émettre la SECTION COMPLÈTE, jamais un champ seul…
    const res = await getEffectiveAdminConfig(b64({ logo: { data: '/logo.png', alt: 'x', href: '/' } }))
    expect(res.logo).toEqual({ data: '/logo.png', alt: 'x', href: '/' })
    expect(res.logo).not.toHaveProperty('url')
  })

  it('AC9 (backlog-admin-07) — un thème PARTIEL garde les autres champs du thème LIVE', async () => {
    // Avant la story : prévisualiser la seule couleur primaire effaçait `accent_color` et tous les
    // autres champs de thème de l'instance, et `{ theme: { accent_color } }` était REJETÉ en bloc.
    const res = await getEffectiveAdminConfig(b64({ theme: { primary_ramp: ['#d000d0'] } }))
    expect(res.theme).toEqual({ primary_ramp: ['#d000d0'], accent_color: '#abcdef' })
    const accentSeul = await getEffectiveAdminConfig(b64({ theme: { accent_color: '#ffe600' } }))
    expect(accentSeul.theme).toEqual({ primary_ramp: ['#11ee11'], accent_color: '#ffe600' })
    expect(accentSeul.logo).toBe(LIVE.logo) // les autres SECTIONS survivent toujours
  })

  it('AC-BAS-6 — chaque champ actuel du thème, SEUL, est accepté et appliqué', async () => {
    const SEUL: Record<string, unknown> = {
      primary_ramp: ['#111111'],
      background_ramp: ['#222222', '#333333'],
      chart_ramp: ['#000001', '#000002', '#000003', '#000004', '#000005', '#000006', '#000007'],
      background_auto: false,
      accent_color: '#ffe600',
      polygon_color_light: '#444444',
      polygon_color_dark: '#555555',
      icon_color: '#666666',
    }
    for (const [champ, valeur] of Object.entries(SEUL)) {
      vi.mocked(getAdminConfig).mockClear()
      const res = await getEffectiveAdminConfig(b64({ theme: { [champ]: valeur } }))
      expect(getAdminConfig, champ).toHaveBeenCalledTimes(1) // branche DÉMO : le lien n'est pas rejeté
      expect((res.theme as Record<string, unknown>)[champ], champ).toEqual(valeur)
      expect(res.theme?.primary_ramp, champ).toEqual(champ === 'primary_ramp' ? valeur : LIVE.theme.primary_ramp)
    }
  })

  it('⚠️ le merge se fait sur la config LIVE, pas sur les défauts', async () => {
    // Divergence ASSUMÉE avec les deux call-sites historiques (qui mergent sur
    // DEFAULT_ADMIN_CONFIG) : un visiteur du bac à sable doit voir l'instance de
    // démonstration TELLE QU'ELLE EST, avec ses seuls réglages à lui par-dessus.
    // Sinon changer une couleur ferait disparaître logo, territoire et textes de la démo.
    const res = await getEffectiveAdminConfig(b64({ theme: { primary_ramp: ['#d000d0'] } }))
    expect(res.logo).toBe(LIVE.logo)
  })

  it('ne mute jamais l’objet rendu par la base (un nouvel objet à chaque appel)', async () => {
    const res = await getEffectiveAdminConfig(b64({ theme: { primary_ramp: ['#d000d0'] } }))
    expect(res).not.toBe(LIVE)
    expect(LIVE.theme).toEqual({ primary_ramp: ['#11ee11'], accent_color: '#abcdef' })
  })
})
