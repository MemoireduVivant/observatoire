// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story B4 (`backlog-perf-catalogue-coupe-verticale`) — la **route** en forme compacte.
 *
 * Couvre AC02 (les TROIS chemins produisent la même forme), AC06-bis (⛔ l'encodage a lieu
 * DANS la fonction mise en cache, valeur sous 2 097 152 octets), AC06-ter (l'ordre des
 * espèces est intact) et AC07 (⛔ le filtre de périmètre lit la LIGNÉE — point d'arrêt).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
/**
 * ⛔ **L'instrument d'AC06-bis.** `unstable_cache` est stubé en passthrough — comme dans les
 * autres tests de cette route — MAIS il enregistre au passage la valeur que la fonction
 * enveloppée lui rend. **C'est exactement ce que Next pèse contre son plafond de 2 Mo**
 * (`incremental-cache/index.js:390`), pas ce que le `GET` sérialise ensuite.
 *
 * ⛔ Sans cet espion, un encodage placé APRÈS le cache satisferait tous les autres AC : les
 * octets baisseraient, G3 passerait, et 5 Mo resteraient dans le cache. C'est le défaut muet
 * R7-bis, et c'est la moitié de la story.
 */
const espion = vi.hoisted(() => ({ valeurs: [] as unknown[] }))
vi.mock('next/cache', () => ({
  unstable_cache:
    (fn: (...a: never[]) => Promise<unknown>) =>
    async (...a: never[]) => {
      const v = await fn(...a)
      espion.valeurs.push(v)
      return v
    },
}))
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn(async () => []) }))
vi.mock('@/lib/statutsConfigServer', () => ({ getListeLrPreferee: vi.fn(async () => null) }))
vi.mock('@/lib/perimetreRegnes', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/perimetreRegnes')>()
  return { ...reel, getPerimetreRegnes: vi.fn(async () => ({ regnes: [] as string[] })) }
})

import pool from '@/lib/db'
import { GET } from '../catalogue/route'
import { getPerimetreRegnes } from '@/lib/perimetreRegnes'
import { corpsCatalogue, introspectionCatalogue } from '@/test/catalogueReponse'
import { CATALOGUE_FORME_VERSION } from '@/lib/especes/catalogueCompact'

const mockQuery = vi.mocked(pool.query)
const mockPerimetre = vi.mocked(getPerimetreRegnes)

beforeEach(() => {
  mockQuery.mockReset()
  mockPerimetre.mockResolvedValue({ regnes: [] })
  espion.valeurs.length = 0
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

/** Ligne VM, avec sa lignée. `sansCdRefSp` reproduit le chemin live (colonne absente). */
function ligne(
  cd_ref: number,
  regne: string,
  famille: string,
  opts: { sansCdRefSp?: boolean } = {}
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    cd_ref,
    nom_valide: `Taxon ${cd_ref}`,
    nom_vern: null,
    group1_inpn: 'Vertébrés',
    group2_inpn: 'Mammifères',
    regne,
    phylum: 'Chordata',
    classe: 'Mammalia',
    ordre: 'Carnivora',
    famille,
    cd_ref_regne: 183,
    cd_ref_phylum: 184,
    cd_ref_classe: 185,
    cd_ref_ordre: 186,
    cd_ref_famille: 187,
    nb_obs: 10,
    nb_communes: 2,
    lr_statuts: null,
  }
  if (!opts.sansCdRefSp) base.cd_ref_sp = cd_ref
  return base
}

const pgError = (code: string) => Object.assign(new Error(code), { code })

describe('B4 / AC02 — les TROIS chemins de lecture produisent la MÊME forme', () => {
  it('chemin nominal (VM avec `lr_statuts`)', async () => {
    mockQuery.mockResolvedValue({ rows: [ligne(1, 'Animalia', 'Mustelidae')] } as never)
    const brut = await (await GET()).json()
    expect(brut.v).toBe(CATALOGUE_FORME_VERSION)
    expect(brut.sp).toBe(true)
    expect(brut.l).toHaveLength(1)
    expect(brut.e).toHaveLength(1)
  })

  it('chemin `NO_LR` (42703, VM sans la colonne) — introspection puis relecture de la VM', async () => {
    mockQuery
      .mockRejectedValueOnce(pgError('42703'))
      .mockResolvedValueOnce(introspectionCatalogue() as never)
      .mockResolvedValueOnce({ rows: [ligne(1, 'Animalia', 'Mustelidae')] } as never)
    const res = await GET()
    const brut = await res.clone().json()
    expect(brut.v).toBe(CATALOGUE_FORME_VERSION)
    expect(brut.l).toHaveLength(1)
    expect(await corpsCatalogue(res)).toHaveLength(1)
  })

  it('chemin live `GROUP BY` (42P01, tenant mdv) — ⛔ `sp: false`, la colonne est absente', async () => {
    mockQuery
      .mockRejectedValueOnce(pgError('42P01'))
      .mockResolvedValueOnce({ rows: [ligne(1, 'Animalia', 'Mustelidae', { sansCdRefSp: true })] } as never)
    const brut = await (await GET()).json()
    expect(brut.v).toBe(CATALOGUE_FORME_VERSION)
    // ⛔ INV-004 — `sp: false` est le SIGNAL « colonne absente ». Le confondre avec `null`
    // (« ce taxon n'est pas une espèce ») rendrait un catalogue à 0 espèce et un arbre vide.
    expect(brut.sp).toBe(false)
  })
})

describe('B4 / AC06-bis — ⛔ l’encodage a lieu DANS la fonction mise en cache (D10)', () => {
  /**
   * ⛔ **Le défaut que ce test existe pour attraper est MUET, et il passe tous les autres AC.**
   * Encoder dans le `GET`, après `getCatalogueCached`, se lit mieux, marche parfaitement, fait
   * baisser les octets transférés — et laisse **5 Mo dans le cache**, donc laisse mordre le
   * plafond de 2 Mo de `unstable_cache`, le `revalidate: 86_400` fictif et les 400 ms de TTFB
   * intacts. G3 passerait quand même, sur les octets, et personne ne verrait que la moitié de
   * la story n'a pas été livrée.
   *
   * ⇒ On mesure donc la valeur rendue par **`queryCatalogue`** — celle que `unstable_cache`
   * pèse —, pas celle que le `GET` sérialise.
   */
  const PLAFOND_NEXT = 2 * 1024 * 1024

  /**
   * ⚠️ Noms vernaculaires RÉELS et accentués (pas des gabarits ASCII) : `.length` compte des
   * unités UTF-16, le plafond de Next mord en OCTETS UTF-8 — un JSON purement ASCII rend les
   * deux mesures identiques et ne prouve rien de la marge réelle. Trouvé en revue
   * adversariale du 2026-09-20.
   */
  const NOMS_VERNACULAIRES_ACCENTUES = [
    "Loutre d'Europe",
    'Bécasse des bois',
    'Chouette effraie',
    'Œdicnème criard',
    'Écrevisse à pattes blanches',
    'Pipistrelle de Kühl',
  ]

  /** 11 340 espèces pour 912 lignées : le grain RÉEL d'une base en service, mesuré le 2026-09-19. */
  function catalogueAuGrainDeProduction(): Record<string, unknown>[] {
    const rows: Record<string, unknown>[] = []
    for (let i = 0; i < 11_340; i++) {
      const l = i % 912
      rows.push({
        cd_ref: 100_000 + i,
        cd_ref_sp: 100_000 + i,
        nom_valide: `Genus species ${i}`,
        nom_vern:
          i % 3 === 0
            ? `${NOMS_VERNACULAIRES_ACCENTUES[i % NOMS_VERNACULAIRES_ACCENTUES.length]} ${i}`
            : null,
        group1_inpn: `Groupe1 ${l % 13}`,
        group2_inpn: `Groupe2 ${l % 21}`,
        regne: `Regne ${l % 3}`,
        phylum: `Phylum ${l % 15}`,
        classe: `Classe ${l % 35}`,
        ordre: `Ordre ${l % 138}`,
        famille: `Famille ${l}`,
        cd_ref_regne: 1000 + (l % 3),
        cd_ref_phylum: 2000 + (l % 15),
        cd_ref_classe: 3000 + (l % 35),
        cd_ref_ordre: 4000 + (l % 138),
        cd_ref_famille: 5000 + l,
        nb_obs: i,
        nb_communes: i % 775,
        lr_statuts: null,
      })
    }
    return rows
  }

  it('la valeur REÇUE PAR `unstable_cache` pèse moins que son plafond de 2 Mo', async () => {
    mockQuery.mockResolvedValue({ rows: catalogueAuGrainDeProduction() } as never)
    await GET()
    expect(espion.valeurs).toHaveLength(1)
    const valeurMiseEnCache = espion.valeurs[0] as { v: number }
    // ⛔ Déjà COMPACTE au moment d'entrer dans le cache — pas seulement au moment de sortir.
    expect(valeurMiseEnCache.v).toBe(CATALOGUE_FORME_VERSION)
    // ⛔ OCTETS UTF-8 (`Buffer.byteLength`), PAS `.length` (unités UTF-16) : c'est ce que Next
    // pèse contre son plafond (`incremental-cache/index.js:390`), et les deux mesures divergent
    // dès qu'un caractère accentué pèse 2 octets pour 1 seule unité `.length`.
    expect(Buffer.byteLength(JSON.stringify(valeurMiseEnCache), 'utf8')).toBeLessThan(PLAFOND_NEXT)
  })

  it('⚠️ ANTI-TAUTOLOGIE — la MÊME donnée en forme PLATE dépasse le plafond', async () => {
    // Sans ce contrôle, le test ci-dessus serait vert sur une fixture trop petite pour rien
    // prouver. La forme d'avant la story doit, elle, franchir les 2 Mo.
    mockQuery.mockResolvedValue({ rows: catalogueAuGrainDeProduction() } as never)
    await GET()
    const { decoderCatalogue } = await import('@/lib/especes/catalogueCompact')
    const compact = espion.valeurs[0]
    const plat = Buffer.byteLength(JSON.stringify(decoderCatalogue(compact)), 'utf8')
    expect(plat).toBeGreaterThan(PLAFOND_NEXT)
    expect(Buffer.byteLength(JSON.stringify(compact), 'utf8')).toBeLessThan(plat * 0.3)
  })

  it('le dictionnaire compte bien une lignée par lignée distincte, pas une par espèce', async () => {
    mockQuery.mockResolvedValue({ rows: catalogueAuGrainDeProduction() } as never)
    await GET()
    const p = espion.valeurs[0] as { l: unknown[]; e: unknown[] }
    expect(p.l).toHaveLength(912)
    expect(p.e).toHaveLength(11_340)
  })
})

describe('B4 / AC06-ter — l’ordre des espèces servi est celui de la VM', () => {
  it('les `cd_ref` ressortent dans l’ordre des lignes SQL, sans tri ni regroupement', async () => {
    // Entrelacé exprès : un encodeur qui regrouperait par lignée réordonnerait les cartes.
    mockQuery.mockResolvedValue({
      rows: [
        ligne(10, 'Animalia', 'Mustelidae'),
        ligne(20, 'Plantae', 'Rosaceae'),
        ligne(30, 'Animalia', 'Mustelidae'),
        ligne(40, 'Plantae', 'Rosaceae'),
      ],
    } as never)
    const body = await corpsCatalogue(await GET())
    expect(body.map((e) => e.cd_ref)).toEqual([10, 20, 30, 40])
  })
})

describe('B4 / AC07 — ⛔ le filtre `perimetre_regnes` lit la LIGNÉE (POINT D’ARRÊT)', () => {
  const ROWS = [
    ligne(10, 'Animalia', 'Mustelidae'),
    ligne(20, 'Plantae', 'Rosaceae'),
    ligne(30, 'Animalia', 'Canidae'),
    ligne(40, 'Fungi', 'Agaricaceae'),
  ]

  it('périmètre LIBRE → le catalogue COMPLET est servi', async () => {
    mockPerimetre.mockResolvedValue({ regnes: [] })
    espion.valeurs.length = 0
    mockQuery.mockResolvedValue({ rows: ROWS } as never)
    const body = await corpsCatalogue(await GET())
    expect(body.map((e) => e.cd_ref)).toEqual([10, 20, 30, 40])
  })

  /**
   * ⛔ **LE mode de panne total de la story.** Le règne ne vit plus dans la ligne d'espèce
   * mais dans la lignée. Un filtre resté sur `e.regne` lit `undefined`, et
   * `estRegneInclus(undefined, …)` rend `false` ⇒ **catalogue entièrement VIDE**, page
   * `/especes` par ailleurs normale, aucune erreur, aucun log. ⚠️ Une instance en service **est** à périmètre
   * restreint : la faute s'y verrait ; sur un tenant non réglé, elle serait muette.
   */
  it('périmètre RESTREINT → seules les espèces du règne coché sortent, et elles SORTENT', async () => {
    mockPerimetre.mockResolvedValue({ regnes: ['Animalia'] })
    mockQuery.mockResolvedValue({ rows: ROWS } as never)
    const body = await corpsCatalogue(await GET())
    expect(body.map((e) => e.cd_ref)).toEqual([10, 30])
    expect(body.every((e) => e.regne === 'Animalia')).toBe(true)
    // ⛔ le catalogue n'est NI vide NI complet : c'est ce couple qui ferme le mode de panne.
    expect(body.length).toBeGreaterThan(0)
    expect(body.length).toBeLessThan(ROWS.length)
  })

  it('périmètre RESTREINT à deux règnes → les deux sortent, dans l’ordre d’origine', async () => {
    mockPerimetre.mockResolvedValue({ regnes: ['Plantae', 'Fungi'] })
    mockQuery.mockResolvedValue({ rows: ROWS } as never)
    const body = await corpsCatalogue(await GET())
    expect(body.map((e) => e.cd_ref)).toEqual([20, 40])
  })

  it('AC08 — le dictionnaire n’est PAS élagué : il garde ses lignées orphelines', async () => {
    mockPerimetre.mockResolvedValue({ regnes: ['Animalia'] })
    mockQuery.mockResolvedValue({ rows: ROWS } as never)
    const brut = await (await GET()).json()
    expect(brut.e).toHaveLength(2)
    expect(brut.l).toHaveLength(4) // 4 lignées distinctes, dont 2 désormais orphelines
  })

  it('le filtre traverse aussi le chemin LIVE (`sp: false` préservé)', async () => {
    mockPerimetre.mockResolvedValue({ regnes: ['Animalia'] })
    mockQuery
      .mockRejectedValueOnce(pgError('42P01'))
      .mockResolvedValueOnce({
        rows: [
          ligne(10, 'Animalia', 'Mustelidae', { sansCdRefSp: true }),
          ligne(20, 'Plantae', 'Rosaceae', { sansCdRefSp: true }),
        ],
      } as never)
    const brut = await (await GET()).json()
    expect(brut.sp).toBe(false)
    expect(brut.e).toHaveLength(1)
  })
})

describe('B4 / AC21 — non-régression du cache et des en-têtes', () => {
  it('les en-têtes de cache sont inchangés (max-age 1 h, `netlify-vary` intact)', async () => {
    mockQuery.mockResolvedValue({ rows: [ligne(1, 'Animalia', 'Mustelidae')] } as never)
    const res = await GET()
    expect(res.headers.get('cache-control')).toContain('max-age=3600')
    expect(res.headers.get('netlify-vary')).toBeTruthy()
  })

  it('une VM vide rend `e: []` (état légitime), jamais une erreur', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    const body = await corpsCatalogue(await GET())
    expect(body).toEqual([])
  })
})
