// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-6-compression` (BAS-6) — **le contrat d'encodage compressé.**
 *
 * ⛔ **Origine : un retour terrain, pas une intuition.** Sur l'instance de démonstration, régler
 * les statistiques produisait « 12756 caractères sur 6000 au maximum » et **aucun lien**. Le budget
 * est juste (il mesure le `maxHeaderSize` de Node) ; c'est la charge qui est deux fois trop grosse,
 * et **83 % de son poids est de la répétition** — 35 objets de forme identique.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import zlib from 'node:zlib'
import { construireChargePreview, BUDGET_PARAM_URL } from '@/lib/previewCharge'
import { parsePreviewParam } from '@/lib/parsePreviewParam'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { imageEnLigneIncompressible, texteIncompressible } from '@/test/donneesIncompressibles'

const ORIGINE = 'https://demo.memoireduvivant.org'
const entrees = (o: Record<string, unknown>) => new Map(Object.entries(o))
const octets = (param: string) => new Uint8Array(Buffer.from(param, 'base64'))

/** Le format d'AVANT BAS-6, construit à la main : c'est lui qui ne doit jamais cesser de marcher. */
const formatHistorique = (charge: unknown) =>
  Buffer.from(encodeURIComponent(JSON.stringify(charge)), 'utf-8').toString('base64')

/**
 * Les 35 statistiques telles que `/admin/statistiques` les poste : la liste **MATÉRIALISÉE** du
 * registre, une entrée par statistique, `label` et `titre_alt` compris — c'est ce volume-là qui a
 * produit le refus signalé, et il doit passer le schéma pour que le test mesure la bonne chose.
 */
const statsConfigComplet = () =>
  (STATS_REGISTRY as unknown as { key: string; title?: string; defaultVisible?: boolean }[]).map(
    (s, i) => ({
      key: s.key,
      label: s.title ?? s.key,
      enabled: true,
      visible_by_default: s.defaultVisible ?? true,
      order: i,
      titre_alt: s.title ?? s.key,
    })
  )

beforeEach(() => { vi.unstubAllGlobals() })
afterEach(() => { vi.unstubAllGlobals() })

describe('BAS-6 / AC1 — la charge émise est COMPRESSÉE et relue à l’identique', () => {
  it('le premier octet vaut 0x01 (le marqueur de format)', async () => {
    const c = await construireChargePreview(entrees({ theme: DEFAULT_ADMIN_CONFIG.theme }), ORIGINE)
    expect(c.param).not.toBeNull()
    expect(octets(c.param as string)[0]).toBe(0x01)
  })

  it('l’aller-retour producteur → `parsePreviewParam` ne perd rien', async () => {
    const theme = DEFAULT_ADMIN_CONFIG.theme
    const c = await construireChargePreview(entrees({ theme }), ORIGINE)
    expect(parsePreviewParam(c.param)).toEqual({ theme })
  })

  it('le corps après le marqueur est bien du `deflate-raw`', async () => {
    const c = await construireChargePreview(entrees({ theme: DEFAULT_ADMIN_CONFIG.theme }), ORIGINE)
    const brut = Buffer.from(octets(c.param as string).slice(1))
    expect(JSON.parse(zlib.inflateRawSync(brut).toString('utf-8'))).toHaveProperty('theme')
  })
})

describe('BAS-6 / AC2 — ⛔ les liens HISTORIQUES continuent de fonctionner', () => {
  it('une charge au format d’avant BAS-6 est toujours acceptée', () => {
    const theme = DEFAULT_ADMIN_CONFIG.theme
    expect(parsePreviewParam(formatHistorique({ theme }))).toEqual({ theme })
  })

  it('…y compris avec un `%` littéral, la panne fermée par BAS-4', () => {
    const editorial = { ...DEFAULT_ADMIN_CONFIG.editorial, footer: '50 % des espèces' }
    expect(parsePreviewParam(formatHistorique({ editorial }))).toEqual({ editorial })
  })

  it('le format historique ne commence JAMAIS par 0x01 (c’est ce qui rend la discrimination sûre)', () => {
    // Le JSON commence par `{`, qu'`encodeURIComponent` rend `%7B` ⇒ premier octet `%` = 0x25.
    expect(octets(formatHistorique({ theme: DEFAULT_ADMIN_CONFIG.theme }))[0]).toBe(0x25)
  })
})

describe('BAS-6 / AC3 — ⛔ le cas du retour terrain : `stats_config` COMPLET passe', () => {
  it('les 35 statistiques produisent un lien VALIDE, sous le budget', async () => {
    const stats = statsConfigComplet()
    const c = await construireChargePreview(entrees({ stats_config: stats }), ORIGINE)
    expect(c.tropLourde, 'le refus qui a motivé la story ne doit plus se produire').toBeNull()
    expect(c.param).not.toBeNull()
    expect(c.longueur).toBeLessThan(BUDGET_PARAM_URL)
    expect(parsePreviewParam(c.param)).toEqual({ stats_config: stats })
  })

  it('et le gain est RÉEL, pas marginal : au moins 60 % sous le format historique', async () => {
    const stats = statsConfigComplet()
    const c = await construireChargePreview(entrees({ stats_config: stats }), ORIGINE)
    const avant = encodeURIComponent(formatHistorique({ stats_config: stats })).length
    expect(avant).toBeGreaterThan(BUDGET_PARAM_URL) // le refus d'avant, reproduit
    expect(c.longueur).toBeLessThan(avant * 0.4)
  })

  it('theme + stats_config + editorial tiennent ensemble dans un seul lien', async () => {
    const c = await construireChargePreview(
      entrees({
        theme: DEFAULT_ADMIN_CONFIG.theme,
        stats_config: statsConfigComplet(),
        editorial: DEFAULT_ADMIN_CONFIG.editorial,
      }),
      ORIGINE
    )
    expect(c.tropLourde).toBeNull()
    expect(c.retenues).toHaveLength(3)
  })
})

describe('BAS-6 / AC4 — le `%` littéral survit AUSSI au format compressé', () => {
  it('« 50 % des espèces » fait l’aller-retour sans perte', async () => {
    const editorial = { ...DEFAULT_ADMIN_CONFIG.editorial, footer: '50 % des espèces' }
    const c = await construireChargePreview(entrees({ editorial }), ORIGINE)
    expect(octets(c.param as string)[0]).toBe(0x01)
    expect(parsePreviewParam(c.param)).toEqual({ editorial })
  })

  it('les accents et les apostrophes typographiques aussi (UTF-8 multi-octets)', async () => {
    const editorial = { ...DEFAULT_ADMIN_CONFIG.editorial, footer: 'Observatoire — l’été, 100 % à jour' }
    const c = await construireChargePreview(entrees({ editorial }), ORIGINE)
    expect(parsePreviewParam(c.param)).toEqual({ editorial })
  })
})

describe('BAS-6 / AC5 — ⛔ sans `CompressionStream`, repli GRACIEUX', () => {
  it('le producteur émet le format historique et ne lève jamais', async () => {
    vi.stubGlobal('CompressionStream', undefined)
    const theme = DEFAULT_ADMIN_CONFIG.theme
    const c = await construireChargePreview(entrees({ theme }), ORIGINE)
    expect(c.param).not.toBeNull()
    expect(octets(c.param as string)[0]).not.toBe(0x01) // pas compressé
    expect(parsePreviewParam(c.param)).toEqual({ theme }) // et toujours lisible
  })
})

describe('BAS-6 / AC6 — ⛔ une charge cassée rend toujours `null`, sur les deux formats', () => {
  it.each([
    ['aléatoire', 'AAAA'],
    ['vide', ''],
    ['hors alphabet base64', 'ab@cd'],
  ])('%s', (_nom, param) => {
    expect(parsePreviewParam(param)).toBeNull()
  })

  it('un compressé TRONQUÉ rend `null` (inflate échoue), il ne lève pas', async () => {
    const c = await construireChargePreview(entrees({ theme: DEFAULT_ADMIN_CONFIG.theme }), ORIGINE)
    const tronque = (c.param as string).slice(0, Math.floor((c.param as string).length / 2))
    expect(parsePreviewParam(tronque)).toBeNull()
  })

  it('un marqueur 0x01 suivi de n’importe quoi rend `null`', () => {
    const faux = Buffer.concat([Buffer.from([0x01]), Buffer.from('pas du deflate')]).toString('base64')
    expect(parsePreviewParam(faux)).toBeNull()
  })

  it('une clé inconnue reste rejetée EN BLOC, même compressée', async () => {
    const c = await construireChargePreview(entrees({ theme: DEFAULT_ADMIN_CONFIG.theme }), ORIGINE)
    // On fabrique un compressé portant une clé hors schéma.
    const brut = JSON.stringify({ theme: DEFAULT_ADMIN_CONFIG.theme, cle_inconnue: 1 })
    const faux = Buffer.concat([
      Buffer.from([0x01]),
      zlib.deflateRawSync(Buffer.from(brut, 'utf-8')),
    ]).toString('base64')
    expect(parsePreviewParam(faux)).toBeNull()
    expect(parsePreviewParam(c.param)).not.toBeNull() // témoin
  })
})

describe('BAS-6 / AC8 — le budget ne bouge pas, et le refus nomme la bonne section', () => {
  it('`BUDGET_PARAM_URL` vaut toujours 6 000', () => {
    expect(BUDGET_PARAM_URL).toBe(6_000)
  })

  /**
   * ⚠️ **RÉÉCRIT le 2026-09-12 par BAS-9 (AC15).** L'assertion d'origine (`tropLourde.cle ===
   * 'logo'` et `param === null`) mesurait le REFUS ; depuis BAS-9 l'image est retirée et le lien
   * est produit. Ce que le cas prouve n'a pas changé d'un iota — **c'est bien le `logo` qui est
   * désigné, pas `stats_config`** — et c'est toujours la mesure APRÈS compression qui le décide.
   * Seule la conséquence a changé : on retire au lieu de refuser.
   */
  it('⛔ la section retirée est la plus lourde UNE FOIS COMPRESSÉE, pas avant', async () => {
    // Le piège de D6 : `stats_config` est gros mais très répétitif (il fond de 83 %), une image en
    // ligne est plus petite en JSON mais INCOMPRESSIBLE. Mesurer avant compression accuserait
    // `stats_config` — c'est-à-dire la mauvaise section, celle que le visiteur peut le moins
    // retirer.
    const imageAleatoire = imageEnLigneIncompressible(12_000)
    const c = await construireChargePreview(
      entrees({
        stats_config: statsConfigComplet(),
        // ⚠️ Section COMPLÈTE : depuis la revue de BAS-4, une section refusée par le schéma est
        // retirée de la charge — un `logo` incomplet ne pèserait donc rien et le test mesurerait
        // le contraire de ce qu'il croit.
        logo: {
          data: imageAleatoire,
          alt: 'x',
          href: '',
          scale_desktop: 1,
          scale_mobile: 1,
          scale_header: 1,
        },
      }),
      ORIGINE
    )
    // ⛔ Le `logo` part, `stats_config` reste : l'inverse aurait retiré la section que le visiteur
    // peut le moins retirer, et c'est ce que mesurer avant compression aurait produit.
    expect(c.retirees.map((r) => [r.cle, r.raison])).toEqual([['logo', 'trop-lourde']])
    expect(c.retenues).toEqual(['stats_config'])
    expect(c.param, 'BAS-9 : on retire, on ne refuse plus').not.toBeNull()
  })

  /**
   * ⛔ **AJOUTÉ le 2026-09-12 par la revue adverse, parce que le cas ci-dessus avait perdu
   * 100 % de sa couverture sans changer de titre.**
   *
   * Sous le contrat de BAS-9, le `logo` du cas précédent part à l'**étape 2** (il porte une image
   * en ligne) : `peserLaPlusLourde` — la fonction qui porte la propriété « mesurée une fois
   * compressée » — n'y est **jamais appelée**. Sonde de mutation exécutée : remplacer la pesée
   * par `JSON.stringify(...).length` laissait **112 tests verts** sur les cinq fichiers preview.
   * La réécriture avait donc transformé le seul gardien de D6 en ancre tautologique, ce
   * qu'AC15 existe précisément pour empêcher.
   *
   * ⇒ Ce cas atteint la pesée par la seule porte qui y mène : **trois sections SANS image**, dont
   * l'une est grosse et répétitive (`stats_config`, qui fond de 83 %) et deux plus petites en
   * JSON mais **incompressibles**. Mesurer avant compression désignerait `stats_config` — la
   * section que le visiteur peut le moins retirer — au lieu d'un libellé de filtre.
   */
  it('⛔ la pesée de la BOUCLE est compressée elle aussi : `stats_config` survit à deux filtres plus légers en JSON', async () => {
    // Graines DISTINCTES : à graine égale les deux libellés sont préfixes l'un de l'autre et
    // `deflate` les déduplique — le fixture ne pèserait alors plus rien (piège mesuré en BAS-9).
    const filtre = (caracteres: number, graine: number) => [
      { key: 'k', label: texteIncompressible(caracteres, graine), enabled: true, order: 1 },
    ]
    const c = await construireChargePreview(
      entrees({
        stats_config: statsConfigComplet(),
        filters_config: filtre(2_800, 11),
        filters_config_arbre: filtre(2_800, 12),
      }),
      ORIGINE
    )
    expect(c.param, 'un lien est produit : la boucle a retiré ce qu’il fallait').not.toBeNull()
    // ⛔ Le cœur du cas : `stats_config` est le PLUS GROS en JSON et le PLUS LÉGER compressé.
    // Une pesée d'avant compression le retirerait, et ce test est le seul du dépôt à le voir.
    expect(c.retenues, 'la section la plus grosse en JSON est la plus légère compressée').toContain(
      'stats_config'
    )
    expect(c.retirees.map((r) => r.cle)).toContain('filters_config')
    expect(c.retirees.every((r) => r.raison === 'trop-lourde')).toBe(true)
  })
})
