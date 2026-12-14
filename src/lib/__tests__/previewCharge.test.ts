// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-4-partage` (BAS-4) — **le noyau du producteur de liens.**
 *
 * Couvre AC3 (contrat d'encodage, dont le `%` littéral), AC4 (consommation de
 * `CLES_PREVISUALISABLES`), AC5 (les trois clés d'API logiques), AC6 (retrait + aveu) et
 * AC7 (budget de longueur, refus honnête).
 */
import { describe, it, expect } from 'vitest'
import {
  construireChargePreview,
  BUDGET_PARAM_URL,
  LIBELLE_SECTION,
  CLES_LOGIQUES_API,
} from '@/lib/previewCharge'
import { CLES_PREVISUALISABLES } from '@/lib/adminSchemas'
import { CLES_JAMAIS_PREVISUALISABLES } from '@/lib/previewClesInterdites'
import { parsePreviewParam } from '@/lib/parsePreviewParam'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'
import { imageEnLigneIncompressible } from '@/test/donneesIncompressibles'
import { DEFAUTS_HORS_ADMIN_CONFIG } from '@/test/entreesPrevisualisables'

const ORIGINE = 'https://demo.memoireduvivant.org'

const entrees = (o: Record<string, unknown>) => new Map(Object.entries(o))

/**
 * ⛔ **Une valeur RÉELLE, jamais `{}`.** Depuis le correctif de revue du 2026-09-04, le
 * producteur VALIDE chaque section contre `previewAdminConfigSchema.shape[cle]` — parce que sur
 * le bac à sable le 403 part du MIDDLEWARE, donc le payload capturé n'a JAMAIS vu Zod. Un `{}`
 * est refusé par 21 des 25 sections portables : le tester serait tester le refus, pas le
 * périmètre. Les défauts d'`AdminConfig` sont acceptés par les 25.
 */
const valeurValide = (cle: string): unknown =>
  // ⚠️ `app_mode` / `default_world` (portables depuis backlog-admin-04a) et `perimetre_regnes`
  // (depuis backlog-admin-04b) n'ont pas de défaut dans `AdminConfig`, et ne doivent pas en avoir :
  // on prend celui de leur résolveur.
  (DEFAULT_ADMIN_CONFIG as unknown as Record<string, unknown>)[cle] ?? DEFAUTS_HORS_ADMIN_CONFIG[cle]

describe('BAS-4 / AC3 — contrat d’encodage (format historique et, depuis BAS-6, format compressé)', () => {
  it('un aller-retour producteur → `parsePreviewParam` rend la charge à l’identique', async () => {
    const charge = await construireChargePreview(entrees({ theme: DEFAULT_ADMIN_CONFIG.theme }), ORIGINE)
    expect(charge.param).not.toBeNull()
    expect(parsePreviewParam(charge.param)).toEqual({ theme: DEFAULT_ADMIN_CONFIG.theme })
  })

  it('⛔ un `%` LITTÉRAL dans un texte éditorial survit — c’est la panne que la story ferme', async () => {
    // `parsePreviewParam` fait `decodeURIComponent(base64→utf8)`. Sans `encodeURIComponent` à
    // l'ÉMISSION, « 50 % des espèces » lève `URIError: URI malformed`, tombe dans le `catch`,
    // et le lien replie SILENCIEUSEMENT sur la configuration de la base.
    const editorial = { ...DEFAULT_ADMIN_CONFIG.editorial, footer: '50 % des espèces' }
    const charge = await construireChargePreview(entrees({ editorial }), ORIGINE)
    expect(parsePreviewParam(charge.param)).toEqual({ editorial })
  })

  it('le paramètre posé dans l’URL est percent-encodé (l’alphabet base64 contient `+`)', async () => {
    // `+` vaut ESPACE dans une query string : un base64 nu revient hors alphabet, donc refusé.
    const charge = await construireChargePreview(entrees({ theme: DEFAULT_ADMIN_CONFIG.theme }), ORIGINE)
    const url = new URL(charge.url as string)
    expect(url.pathname).toBe('/')
    expect(url.searchParams.get('preview')).toBe(charge.param)
    expect(url.search.slice('?preview='.length)).toBe(encodeURIComponent(charge.param as string))
  })

  it('la cible est la RACINE de l’origine du navigateur, jamais une autre', async () => {
    const charge = await construireChargePreview(entrees({ theme: DEFAULT_ADMIN_CONFIG.theme }), ORIGINE)
    expect(charge.url?.startsWith(`${ORIGINE}/?preview=`)).toBe(true)
  })
})

describe('BAS-4 / AC4 — le périmètre vient de `CLES_PREVISUALISABLES`, jamais d’une liste locale', () => {
  it('toute clé prévisualisable et non interdite est RETENUE', async () => {
    const portables = CLES_PREVISUALISABLES.filter(
      (k) => !(CLES_JAMAIS_PREVISUALISABLES as readonly string[]).includes(k)
    )
    const charge = await construireChargePreview(
      entrees(Object.fromEntries(portables.map((k) => [k, valeurValide(k)]))),
      ORIGINE
    )
    // ⚠️ Contrôle ANTI-VIDE : sans lui, vider `CLES_PREVISUALISABLES` laisserait ce test vert
    // (`[] === []`), c'est-à-dire au moment précis où le producteur n'emporterait plus rien.
    expect(portables.length).toBeGreaterThanOrEqual(20)
    expect([...charge.retenues].sort()).toEqual([...portables].sort())
    expect(charge.retirees).toEqual([])
  })

  it('⛔ `site_access` est ACCEPTÉE par le schéma et pourtant RETIRÉE (elle ouvrirait un site protégé)', async () => {
    const charge = await construireChargePreview(
      entrees({ site_access: { enabled: false, hash: '', version: 1 }, theme: valeurValide('theme') }),
      ORIGINE
    )
    expect(charge.retenues).toEqual(['theme'])
    expect(charge.retirees.map((r) => r.cle)).toEqual(['site_access'])
  })
})

describe('BAS-4 / AC5 — ⛔ les trois clés d’API LOGIQUES n’entrent JAMAIS dans la charge', () => {
  // Deux modes d'échec, tous deux MUETS :
  //  1. `features_fiche` / `features_especes` ne sont pas des clés d'`AdminConfig` ⇒
  //     `previewAdminConfigSchema` est `.strict()` et rejette le lien ENTIER, y compris la
  //     couleur réglée trois écrans plus tôt.
  //  2. `kpi_placement_surface` poste `{ fiche: 'entete' }` SEUL (l'écriture réelle est un
  //     `jsonb_set` path-scopé). Le merge du preview est shallow au niveau de la clé : il
  //     remplacerait `kpi_placement` en entier et EFFACERAIT `territoire`. Lien valide,
  //     démonstration fausse.
  it.each(CLES_LOGIQUES_API)('%s est retirée, et le reste du lien survit', async (logique) => {
    const charge = await construireChargePreview(
      entrees({ theme: DEFAULT_ADMIN_CONFIG.theme, [logique]: { fiche: 'entete' } }),
      ORIGINE
    )
    expect(charge.retenues).toEqual(['theme'])
    expect(charge.retirees.map((r) => r.cle)).toContain(logique)
    // Le lien reste VALIDE : le retrait ne le tue pas (AC6).
    expect(parsePreviewParam(charge.param)).toEqual({ theme: DEFAULT_ADMIN_CONFIG.theme })
  })

  it('aucune des trois n’est prévisualisable au sens du schéma (sinon ce test serait tautologique)', async () => {
    for (const k of CLES_LOGIQUES_API) {
      expect(CLES_PREVISUALISABLES as readonly string[]).not.toContain(k)
    }
  })
})

describe('BAS-4 / AC6 — les clés non portables sont RETIRÉES et NOMMÉES en langage produit', () => {
  it.each(['app_mode', 'default_world', 'perimetre_regnes', 'fiche_config'])(
    '%s est retirée avec un libellé lisible',
    async (cle) => {
      const charge = await construireChargePreview(entrees({ theme: valeurValide('theme'), [cle]: {} }), ORIGINE)
      const retiree = charge.retirees.find((r) => r.cle === cle)
      expect(retiree?.libelle).toBe(LIBELLE_SECTION[cle as keyof typeof LIBELLE_SECTION])
      expect(retiree?.libelle).not.toContain('_') // langage produit, pas un nom de clé
    }
  )

  it('une clé inconnue est retirée sans tuer le lien, et nommée par son identifiant en dernier recours', async () => {
    const theme = DEFAULT_ADMIN_CONFIG.theme
    const charge = await construireChargePreview(entrees({ theme, cle_de_demain: {} }), ORIGINE)
    expect(charge.retenues).toEqual(['theme'])
    expect(charge.retirees.map((r) => r.cle)).toContain('cle_de_demain')
    expect(parsePreviewParam(charge.param)).toEqual({ theme })
  })

  it('LIBELLE_SECTION couvre TOUTE clé connue au runtime (sinon un aveu muet)', async () => {
    const { ADMIN_SCHEMAS } = await import('@/lib/adminSchemas')
    const connues = [
      ...new Set([...Object.keys(DEFAULT_ADMIN_CONFIG), ...Object.keys(ADMIN_SCHEMAS)]),
    ].sort()
    expect(connues.filter((k) => !(k in LIBELLE_SECTION))).toEqual([])
  })
})

describe('BAS-4 / AC6bis — l’état vide est honnête', () => {
  it('rien d’enregistré ⇒ aucun lien, aucun paramètre', async () => {
    const charge = await construireChargePreview(new Map(), ORIGINE)
    expect(charge.param).toBeNull()
    expect(charge.url).toBeNull()
    expect(charge.retenues).toEqual([])
  })

  it('QUE des clés non portables ⇒ aucun lien, mais l’aveu est là', async () => {
    // ⚠️ `provenance`, et non plus `perimetre_regnes` : ce dernier est portable depuis
    // backlog-admin-04b (voir le test suivant, inversé). Il faut ici une clé hors périmètre PAR
    // DÉCISION, avec une valeur que son schéma d'écriture accepterait.
    const charge = await construireChargePreview(entrees({ provenance: { source: 'GBIF' } }), ORIGINE)
    expect(charge.param).toBeNull()
    expect(charge.url).toBeNull()
    expect(charge.retirees.map((r) => r.cle)).toEqual(['provenance'])
  })

  it('backlog-admin-04b — INVERSÉ : un périmètre de règnes seul fabrique un lien, qui le porte', async () => {
    // Avant la story, ce cas était « que des clés non portables ⇒ aucun lien ». Le décochage
    // d'un règne voyage désormais : le lien existe et porte la valeur réglée, `[]` compris.
    for (const regnes of [['Plantae'], []]) {
      const charge = await construireChargePreview(entrees({ perimetre_regnes: { regnes } }), ORIGINE)
      expect(charge.retenues).toEqual(['perimetre_regnes'])
      expect(charge.retirees).toEqual([])
      expect(parsePreviewParam(charge.param)).toEqual({ perimetre_regnes: { regnes } })
    }
  })
})

describe('BAS-4 / AC5bis — ⛔ une section REFUSÉE par le schéma ne tue pas le lien', () => {
  /**
   * ⛔ **Le défaut le plus grave trouvé en revue adverse de BAS-4 (2026-09-04).**
   *
   * D1 se fondait sur « le payload capturé a déjà été accepté par `ADMIN_SCHEMAS[key]` ». Cette
   * phrase est vraie sur une instance normale et **FAUSSE sur la seule instance où ce code
   * s'exécute** : sur le bac à sable, le 403 part du MIDDLEWARE, avant `req.json()`, donc avant
   * tout Zod ; et la seconde porte (`refusEcritureSandbox`) rend elle aussi son 403 avant
   * `saveAdminSection`, seul appelant de `schema.safeParse`. La branche qui alimente
   * l'accumulateur est exactement celle où AUCUNE validation n'a eu lieu.
   *
   * Conséquence sans ce correctif : `previewAdminConfigSchema` étant `.strict()`, une seule
   * section mal formée ne perdait pas sa clé — elle **tuait le lien ENTIER**, couleur réglée
   * trois écrans plus tôt comprise. Le prospect cliquait « Voir le résultat » et l'observatoire
   * était inchangé, sans un mot.
   */
  it('une section amputée est RETIRÉE et NOMMÉE — et le reste du lien survit', async () => {
    const theme = DEFAULT_ADMIN_CONFIG.theme
    // Forme réelle d'un payload partiel : `logoSchema` exige `href` et les trois `scale_*`.
    const charge = await construireChargePreview(entrees({ theme, logo: { data: 'x', alt: 'y' } }), ORIGINE)
    expect(charge.retenues).toEqual(['theme'])
    expect(charge.retirees.map((r) => r.cle)).toEqual(['logo'])
    expect(charge.retirees[0].libelle).toBe(LIBELLE_SECTION.logo)
    expect(parsePreviewParam(charge.param)).toEqual({ theme })
  })

  it('la CAUSE du retrait est distinguée : hors périmètre ≠ refusée par le schéma', async () => {
    // Les deux appellent une phrase différente dans le bandeau : « ne voyage jamais » est une
    // limite assumée, « n'a pas pu être emporté » est un refus sur une valeur particulière.
    const charge = await construireChargePreview(
      entrees({
        theme: DEFAULT_ADMIN_CONFIG.theme,
        // ⚠️ `provenance`, et non plus `app_mode` (portable depuis backlog-admin-04a) ni
        // `perimetre_regnes` (portable depuis backlog-admin-04b). Il faut ici une clé hors
        // périmètre PAR DÉCISION.
        provenance: { source: 'GBIF' },
        logo: { data: 'x' },
      }),
      ORIGINE
    )
    const par = Object.fromEntries(charge.retirees.map((r) => [r.cle, r.raison]))
    expect(par).toEqual({ provenance: 'hors-perimetre', logo: 'refusee-par-le-schema' })
  })

  it('⚠️ contrôle anti-tautologie : les défauts d’`AdminConfig` sont TOUS acceptés', async () => {
    // Sans ce contrôle, une validation trop stricte viderait la charge de toute instance et les
    // tests ci-dessus resteraient verts — le lot entier deviendrait un no-op silencieux.
    const portables = CLES_PREVISUALISABLES.filter(
      (k) => !(CLES_JAMAIS_PREVISUALISABLES as readonly string[]).includes(k)
    )
    const charge = await construireChargePreview(
      entrees(Object.fromEntries(portables.map((k) => [k, valeurValide(k)]))),
      ORIGINE
    )
    expect(charge.retirees).toEqual([])
  })

})

describe('BAS-4 / AC7 (réécrit par BAS-9) — au-dessus du budget : retrait HONNÊTE, jamais un lien tronqué', () => {
  // ⚠️ Depuis BAS-6 la charge est compressée : `'A'.repeat(20_000)` ne pèse plus rien et ce
  // test devenait vert sans rien prouver. Le helper fabrique des octets incompressibles, comme
  // une vraie image (un PNG est déjà compressé). Voir sa docstring.
  const imageEnLigne = imageEnLigneIncompressible()
  // ⚠️ Une section COMPLÈTE et VALIDE, seulement trop lourde : depuis le correctif de revue du
  // 2026-09-04 une section incomplète serait RETIRÉE (et donc jamais pesée), et le test aurait
  // mesuré le refus du schéma en croyant mesurer le budget.
  const logoLourd = { ...DEFAULT_ADMIN_CONFIG.logo, data: imageEnLigne }

  /**
   * ⚠️ **RÉÉCRITS le 2026-09-12 par BAS-9 (AC15), pas supprimés.** Ces trois cas asseyaient
   * l'ancien contrat — « au-dessus du budget, aucun lien » — que BAS-9 remplace par un refus
   * PARTIEL : l'image part, le reste voyage. Les laisser tels quels les rendait menteurs ; les
   * effacer aurait emporté leur couverture, qui est la seule qui atteste qu'aucun lien TRONQUÉ
   * n'est jamais produit. Ils asseyent donc la même promesse sur le nouveau contrat.
   *
   * ⛔ La branche terminale du refus total, elle, n'est pas morte — elle est couverte par
   * `previewChargeDegradee.bas9.test.ts`, qui l'atteint par une section non amputable.
   */
  it('la charge trop lourde produit un lien, SANS l’image, et le reste survit', async () => {
    const charge = await construireChargePreview(
      entrees({ theme: valeurValide('theme'), logo: logoLourd }),
      ORIGINE
    )
    expect(charge.url).not.toBeNull()
    expect(charge.retenues).toEqual(['theme'])
    expect(parsePreviewParam(charge.param)).toEqual({ theme: valeurValide('theme') })
    expect(charge.tropLourde, 'un lien EXISTE : ce n’est pas un refus').toBeNull()
  })

  it('elle NOMME la section retirée, pas une autre, et par la cause POIDS', async () => {
    const charge = await construireChargePreview(
      entrees({ theme: DEFAULT_ADMIN_CONFIG.theme, logo: logoLourd }),
      ORIGINE
    )
    expect(charge.retirees).toEqual([
      { cle: 'logo', libelle: LIBELLE_SECTION.logo, raison: 'trop-lourde' },
    ])
  })

  it('⛔ aucun lien TRONQUÉ n’est jamais produit : seule l’image lourde part', async () => {
    // Une charge qui ne porte QUE l'image lourde n'a plus rien à emporter après son retrait : le
    // lien n'existe pas, et il n'est SURTOUT pas fabriqué à partir d'une chaîne coupée.
    const charge = await construireChargePreview(entrees({ logo: logoLourd }), ORIGINE)
    expect(charge.param).toBeNull()
    expect(charge.url).toBeNull()
    expect(charge.retenues).toEqual([])
    expect(charge.retirees.map((r) => [r.cle, r.raison])).toEqual([['logo', 'trop-lourde']])
  })

  it('le budget laisse passer la démonstration d’AC13 avec une marge large (mesure T0 : 1 236)', async () => {
    const charge = await construireChargePreview(
      entrees({
        theme: DEFAULT_ADMIN_CONFIG.theme,
        layers_config: DEFAULT_ADMIN_CONFIG.layers_config,
      }),
      ORIGINE
    )
    expect(charge.tropLourde).toBeNull()
    expect(charge.longueur).toBeLessThan(BUDGET_PARAM_URL / 2)
  })

  it('le budget tient dans le `maxHeaderSize` de Node, charge comptée DEUX fois (URL + Referer)', async () => {
    // Mesuré le 2026-09-03 : 16 000 caractères de ligne de requête ⇒ 307 ; 17 000 ⇒ 431.
    // Depuis BAS-2 la charge voyage aussi dans le `Referer` de chaque appel décoré.
    expect(2 * BUDGET_PARAM_URL + 3_000).toBeLessThan(16_384)
  })
})

/**
 * Story `backlog-arbre-vivant-plancher-dezoom-admin`. **AC9, de bout en bout** : le recul réglé
 * dans l'écran admin part dans le lien, revient par `parsePreviewParam` (le chemin de
 * `getAdminConfigForRequest`) et atteint `readStoredMinZoom`, le lecteur de `page.tsx`.
 */
describe('AC9 : le recul maximal fait l’aller-retour du lien de preview', () => {
  it('⭐ `min_zoom: 0.5` part dans le lien et revient intact jusqu’à `readStoredMinZoom`', async () => {
    const { readStoredMinZoom } = await import('@/lib/especes/zoomLimits')
    const representations_config = { available: ['tree'], default: 'tree', min_zoom: 0.5 }
    const charge = await construireChargePreview(entrees({ representations_config }), ORIGINE)
    expect(charge.retenues).toEqual(['representations_config'])
    const relue = parsePreviewParam(charge.param)
    expect(readStoredMinZoom(relue?.representations_config)).toBe(0.5)
  })

  it('`min_zoom: 0.6` est retiré et nommé, comme une section refusée par le schéma', async () => {
    const representations_config = { available: ['tree'], default: 'tree', min_zoom: 0.6 }
    const charge = await construireChargePreview(entrees({ representations_config }), ORIGINE)
    expect(charge.retirees.map((r) => [r.cle, r.raison])).toEqual([
      ['representations_config', 'refusee-par-le-schema'],
    ])
  })
})
