// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE UNIQUE — portée de CHAQUE clé `admin_config`, présente et future.
 *
 * Le dépôt porte **trois** portes dont l'oubli n'a pas le même prix :
 *   · `ALLOWED_API_KEYS` (api/admin/config/route.ts) gouverne l'ÉCRITURE, échec BRUYANT (400).
 *   · `PUBLIC_CONFIG_KEYS` (lib/adminConfig.ts)      gouverne la LECTURE, échec MUET : le POST
 *     réussit, le toast est vert, `updated_at` avance, et la surface publique sert le défaut
 *     pour toujours. Personne ne le voit, sauf le tenant qui a réglé et à qui rien n'arrive.
 *   · `previewAdminConfigSchema` + `CLES_JAMAIS_PREVISUALISABLES` gouvernent le PREVIEW du bac
 *     à sable (`?preview=`, story `backlog-bac-a-sable-admin-5-schema`), échec MUET **ET EN
 *     BLOC** : le schéma est `.strict()`, donc une charge portant UNE seule clé non listée ne
 *     perd pas cette clé, elle **perd tout** — `parsePreviewParam` rend `null`, l'appelant
 *     retombe sur la base, et le visiteur voit l'instance de démonstration inchangée. Aucune
 *     exception, aucun log, suite verte, curseur mort au milieu d'une démonstration
 *     commerciale. Le compilateur ne peut rien voir : le schéma est une valeur d'exécution.
 *
 * Jusqu'ici la preuve était écrite CLÉ PAR CLÉ, dans la story qui ajoutait la clé. Ce patron a
 * un trou par construction : la clé qu'on OUBLIE d'inscrire n'a, par définition, aucun test qui
 * la nomme. Ce fichier ferme ce trou une fois : il itère sur toutes les clés connues au runtime
 * et vérifie le COMPORTEMENT réel des trois portes, jamais un littéral dans un fichier source.
 *
 * ⚠️ Ce n'est PAS un test d'égalité de listes (interdit, `docs/admin-config/share-config.md`) : elles divergent
 * légitimement dans tous les sens, et `PORTEES` ci-dessous DÉCLARE cette divergence clé par clé.
 * Un `lecture: false` (ou un `preview: false`) n'est pas une exemption, c'est une assertion : on
 * prouve que la clé ne FUIT PAS. Les exceptions sont donc gardées, pas contournées.
 *
 * ⚠️ `PORTEES` n'est pas une quatrième liste qu'on peut oublier : `satisfies Record<AdminConfigKey, …>`
 * empêche la compilation si une clé du type n'y figure pas, et le test de complétude ci-dessous
 * rougit au runtime dès qu'une clé apparaît dans `ADMIN_SCHEMAS` ou `DEFAULT_ADMIN_CONFIG`.
 * Ajouter une clé sans se prononcer sur ses trois portées est donc impossible en silence.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('@/auth', () => ({ auth: vi.fn(async () => ({ user: { name: 'admin' } })) }))
vi.mock('@/lib/csrf', () => ({ requireCsrfHeader: vi.fn(() => null) }))
vi.mock('@/lib/betaFeatures', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  invalidateBetaFeaturesCache: vi.fn(),
}))
vi.mock('@/lib/appMode', () => ({
  invalidateAppModeCache: vi.fn(),
  invalidateDefaultWorldCache: vi.fn(),
}))

import pool from '@/lib/db'
import { POST } from '../admin/config/route'
import type { AdminConfigKey } from '@/lib/adminConfig'

const mockQuery = vi.mocked(pool.query)

type Portee = { ecriture: boolean; lecture: boolean; preview: boolean }

/**
 * Une ligne par clé. `ecriture` = réglable depuis /admin ; `lecture` = servie au visiteur par
 * `getAdminConfig()` ; `preview` = un `?preview=` du bac à sable peut la REMPLACER, telle que
 * la voit un visiteur (donc APRÈS les deux gates : Zod `.strict()` puis `retirerClesInterdites`).
 * Toute divergence entre les trois est INTENTIONNELLE et se lit ici.
 */
const PORTEES = {
  // Clés publiques ordinaires : réglables en admin, servies au visiteur, prévisualisables.
  theme:                  { ecriture: true,  lecture: true,  preview: true },
  stats_config:           { ecriture: true,  lecture: true,  preview: true },
  territories_config:     { ecriture: true,  lecture: true,  preview: true },
  basemaps:               { ecriture: true,  lecture: true,  preview: true },
  features:               { ecriture: true,  lecture: true,  preview: true },
  filters_config:         { ecriture: true,  lecture: true,  preview: true },
  filters_config_arbre:   { ecriture: true,  lecture: true,  preview: true },
  filters_config_fiche:   { ecriture: true,  lecture: true,  preview: true },
  editorial:              { ecriture: true,  lecture: true,  preview: true },
  logo:                   { ecriture: true,  lecture: true,  preview: true },
  favicon:                { ecriture: true,  lecture: true,  preview: true },
  og_image:               { ecriture: true,  lecture: true,  preview: true },
  seo:                    { ecriture: true,  lecture: true,  preview: true },
  share_config:           { ecriture: true,  lecture: true,  preview: true },
  share_menu:             { ecriture: true,  lecture: true,  preview: true },
  choropleth_ui:          { ecriture: true,  lecture: true,  preview: true },
  map_constraints:        { ecriture: true,  lecture: true,  preview: true },
  visu_config:            { ecriture: true,  lecture: true,  preview: true },
  beta_features:          { ecriture: true,  lecture: true,  preview: true },

  // Les 5 SUBSTITUTS DE DÉMONSTRATION ouverts par BAS-5 (décision 6 de BAS-0). Trois ont un
  // effet SSR immédiat (`statuts_config`, `representations_config`, `kpi_placement`) ; deux
  // n'en auront un qu'après BAS-2 (`layers_config`, `choropleth_default` ne sont lues que par
  // `/api/choropleth-ui`, atteinte par un `fetch()` client qui ne porte pas encore le
  // paramètre). ⚠️ Leur `preview: true` est donc VRAI ici — la charge remplace bien la valeur
  // servie — sans être encore VISIBLE sur le panneau Couches. Ne pas « réparer » en lisant le
  // header dans la route : ce qui manque est en amont, dans le `fetch()`.
  choropleth_default:     { ecriture: true,  lecture: true,  preview: true },
  layers_config:          { ecriture: true,  lecture: true,  preview: true },
  statuts_config:         { ecriture: true,  lecture: true,  preview: true },
  kpi_placement:          { ecriture: true,  lecture: true,  preview: true },
  representations_config: { ecriture: true,  lecture: true,  preview: true },

  // Story `backlog-sommaire-4-contrat-layout-config` : le contrat (type, défaut, schéma). Ouverte
  // partout par `backlog-sommaire-5-ecriture-layout-par-monde` : écriture entière (opérateur, seed ;
  // les écrans postent la clé logique `layout_config_monde`), lecture publique, preview (la clé
  // logique y est recomposée en clé entière au point de capture). Aucun lecteur ne la consomme encore.
  layout_config:          { ecriture: true,  lecture: true,  preview: true },

  // Story `backlog-sensibilite-7` : le signal des observations diffusées à une échelle plus large.
  // Résolue par le rendu de la page territoire (`force-dynamic`), aucune route ne la lit.
  diffusion_affichage:    { ecriture: true,  lecture: true,  preview: true },

  // Story `backlog-admin-05-bas-choropleth-style-cle` : le style de la carte choroplèthe, qui
  // vivait dans la table `choropleth_config`, lue par une route `/api/admin` (401 pour un
  // visiteur anonyme, jamais prévisualisable). Prévisualisable dès sa création (AC-BAS-6) ;
  // servie RÉSOLUE au visiteur par `/api/choropleth-ui`, comme `layers_config`.
  choropleth_style:       { ecriture: true,  lecture: true,  preview: true },

  // ⛔ REFUSÉE (BAS-5, D2) — deux raisons INDÉPENDANTES, chacune suffisante. (1) Un lien ne doit
  // pas pouvoir allumer la mesure d'audience : `analytics_events` n'a AUCUNE purge et
  // `POST /api/track` AUCUNE limite de débit, combinaison que `docs/runbooks/12-prerequis-sql-par-objet.md` qualifie de « seul mode
  // de panne du lot qui soit IRRÉVERSIBLE sans intervention manuelle en base » — ce qui la rend
  // tenable est EXACTEMENT que l'admin doit l'avoir activée. (2) Elle serait prévisualisable ET
  // SANS EFFET : le gate autoritatif des écritures est SERVEUR (`getAnalyticsEnabled`, SQL
  // propre), donc un preview ne ferait qu'émettre des beacons tous jetés en 204 — ce que l'AC12
  // de BAS-1 interdit. ⛔ Ne pas « réparer » en câblant `getAnalyticsEnabled` sur le preview :
  // ce serait résoudre la raison 2 en réalisant la raison 1.
  analytics_config:       { ecriture: true,  lecture: true,  preview: false },

  // ⛔ REFUSÉE (BAS-5, D2) — la clé est COUPÉE EN DEUX : `optin_interactivite_masque` passe par
  // la porte mais ne fait que masquer un bouton ; `donnees_volumineuses_threshold` est lu par
  // `getDonneesVolumineusesThreshold()`, son PROPRE SQL, depuis 3 call-sites API. L'ajouter
  // livrerait une clé à moitié morte pour une valeur de démonstration nulle (un nombre et un
  // bouton caché). Classée `hors-schema` dans `previewCablage.test.ts`.
  fiche_config:           { ecriture: true,  lecture: true,  preview: false },

  // ⛔ ÉCRITE PAR L'OPÉRATEUR EN SQL, JAMAIS PAR CETTE ROUTE (story A5a, D-5a-4) — ce sont des
  // FAITS D'IMPORT (source, date d'extraction, taxons non rattachés à TaxRef), pas des
  // préférences de tenant : un écran de saisie inviterait à « arrondir » un chiffre que le
  // cadrage (D8) interdit de retoucher. `ecriture: false` : ouvrir l'écriture sans écran créerait
  // une route que personne n'éprouve en usage. `lecture: true` : ⛔ OBLIGATOIRE, et son oubli est
  // le plus muet du dépôt (il n'y a même pas de POST pour le trahir). `preview: false` : REFUS,
  // pas report (patron `analytics_config`) — un lien ne doit pas pouvoir afficher une fausse
  // provenance sur une instance réelle et la faire circuler.
  provenance:             { ecriture: false, lecture: true,  preview: false },

  // SERVER-ONLY : réglables en admin, JAMAIS servies au visiteur. Lues exclusivement par leur
  // helper unique (getAppMode / getDefaultWorld / getPerimetreRegnes). Leur absence de la
  // lecture publique est un CHOIX (D7), et le test le prouve dans ce sens-là.
  // ✅ `app_mode` et `default_world` sont PRÉVISUALISABLES depuis le 2026-10-02 (story
  // `backlog-admin-04a`, inversion de l'ancien `preview: false`) : la porte
  // les extrait (`getMondesPrevisualises`) et les passe EN ARGUMENT aux deux résolveurs.
  // ✅ `perimetre_regnes` l'est depuis la story `backlog-admin-04b` (même décision) : la porte
  // l'extrait (`getPerimetrePrevisualise`) et chaque route qui filtre le passe EN ARGUMENT à
  // `getPerimetreRegnes`.
  app_mode:               { ecriture: true,  lecture: false, preview: true  },
  default_world:          { ecriture: true,  lecture: false, preview: true  },
  perimetre_regnes:       { ecriture: true,  lecture: false, preview: true  },
  // ✅ `seuil_emprise` (story `backlog-territoires-6`) : server-only, prévisualisable dès sa création ;
  // la porte l'extrait (`getSeuilEmprisePrevisualise`) et la page d'accueil comme les routes de
  // l'accueil la passent EN ARGUMENT à `getSeuilEmprise`.
  seuil_emprise:          { ecriture: true,  lecture: false, preview: true  },
  // ⛔ REFUSÉE AU PREVIEW (story `backlog-embed-sites-autorises`, D5) : un lien ne doit jamais
  // pouvoir élargir le cadrage des pages `/embed/*` (clickjacking). Rien à prévisualiser de
  // toute façon : le cadrage se joue chez le site parent. Server-only, lue par le middleware.
  embed_config:           { ecriture: true,  lecture: false, preview: false },
  // ⛔ REFUSÉE AU PREVIEW, pour l'instant (story `backlog-zones-vides-1-reglage`, AC3) : server-only,
  // lue par `getZonesAffichees()`, et aucune surface ne la lit avant la story
  // `backlog-zones-vides-2-communes`. Celle-ci tranchera si elle l'ouvre : il faudra alors séparer
  // le cache des géométries de l'accueil, que deux réglages ne doivent jamais partager.
  zones_affichees:        { ecriture: true,  lecture: false, preview: false },

  // LUES, JAMAIS ÉCRITES par cette route (elles ont leur propre chemin d'écriture).
  // ⛔ `site_access` est le cas qui EXIGE que cette portée soit comportementale : la clé EST
  // dans `previewAdminConfigSchema` et n'en sort JAMAIS — `retirerClesInterdites` la retire à
  // l'aiguillage. Un test écrit sur `previewAdminConfigSchema.shape` la déclarerait passante,
  // et faux dans le sens dangereux : c'est la gate mot de passe du SITE ENTIER. ⛔ Ne pas
  // « harmoniser » en la retirant du schéma : il est `.strict()`, donc l'en retirer ferait
  // rejeter EN BLOC tout lien la portant. Deux portes, deux périmètres, la seconde est plus
  // étroite — et c'est celle-ci qu'on mesure.
  site_access:            { ecriture: false, lecture: true,  preview: false },
  // Story `backlog-lr-regionale-noms-de-lieux` (lot B, AC9) : écrite par la carte « Région de
  // référence » de la page admin Espèces. Avant, seul un `psql` la posait.
  region_ref:             { ecriture: true,  lecture: true,  preview: true },

  // Secret d'authentification : ni réglable par cette route, ni servi au public, ni
  // prévisualisable — un `?preview=` ne doit jamais toucher au hash du mot de passe admin.
  admin_auth:             { ecriture: false, lecture: false, preview: false },
} as const satisfies Record<AdminConfigKey, Portee>

const ENTREES = Object.entries(PORTEES) as [AdminConfigKey, Portee][]

function postReq(key: string, data: unknown): Request {
  return new Request('http://localhost/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ key, data }),
  })
}

beforeEach(() => {
  mockQuery.mockReset()
})

describe('complétude — aucune clé ne peut apparaître sans déclarer ses portées', () => {
  it('toute clé connue au runtime figure dans PORTEES', async () => {
    const { DEFAULT_ADMIN_CONFIG } = await import('@/lib/adminConfig')
    const { ADMIN_SCHEMAS } = await import('@/lib/adminSchemas')
    const connues = [
      ...new Set([...Object.keys(DEFAULT_ADMIN_CONFIG), ...Object.keys(ADMIN_SCHEMAS)]),
    ].sort()
    // Échec typique : une story ajoute `ma_cle` au type + au schéma et oublie une whitelist.
    // Ce test rougit AVANT que la panne muette n'atteigne un tenant.
    expect(connues).toEqual(Object.keys(PORTEES).sort())
  })
})

describe('ÉCRITURE — la porte bruyante (ALLOWED_API_KEYS)', () => {
  // Sonde : on POSTe une valeur invalide pour TOUS les schémas (`null`). Le code de retour
  // distingue alors les deux portes sans avoir à inventer un payload valide par clé :
  //   · 422 = clé acceptée par la whitelist, rejetée par son schéma Zod  ⇒ ÉCRIVABLE
  //   · 400 = « Clé invalide », la whitelist a refusé la clé            ⇒ NON écrivable
  it.each(ENTREES)('%s', async (key, portee) => {
    mockQuery.mockResolvedValue({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq(key, null))
    expect(res.status).toBe(portee.ecriture ? 422 : 400)
  })
})

describe('LECTURE — la porte MUETTE (PUBLIC_CONFIG_KEYS)', () => {
  // Sonde : une ligne DB portant un marqueur reconnaissable. S'il ressort, la clé traverse le
  // filtre ; s'il disparaît, elle est filtrée. Le marqueur survit aux 4 merges superficiels
  // (features / fiche_config / beta_features / analytics_config) comme aux retouches de
  // `logo.data` et `site_access.hash`, donc l'assertion est la même pour toutes les clés.
  const MARQUEUR = '__sonde_portee__'
  it.each(ENTREES)('%s', async (key, portee) => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ key, value: { [MARQUEUR]: 'present' } }],
      rowCount: 1,
    } as never)
    const { getAdminConfig } = await import('@/lib/adminConfig')
    const config = (await getAdminConfig()) as unknown as Record<string, Record<string, unknown>>
    expect(config[key]?.[MARQUEUR]).toBe(portee.lecture ? 'present' : undefined)
  })
})

describe('PREVIEW — la porte du bac à sable (schéma `.strict()` + retrait à l’aiguillage)', () => {
  /**
   * Sonde : on fabrique une charge `?preview=` **valide** pour la clé visée, et on compare la
   * configuration servie AVEC et SANS elle. Générique, aucune table d'exception par clé.
   *
   * ⛔ **La sonde passe par `getEffectiveAdminConfig`, jamais par
   * `previewAdminConfigSchema.shape`** (AC2). Le chemin porte DEUX gates, et lire le `shape`
   * n'en voit qu'un : `site_access` y figure et est pourtant retirée juste après, par
   * `retirerClesInterdites`. Un test écrit sur le `shape` la déclarerait prévisualisable — faux,
   * et faux dans le sens dangereux. La seule fonction qui voit les deux gates est celle-ci.
   * C'est aussi la doctrine du fichier (et de `docs/admin-config/share-config.md`) : on mesure un COMPORTEMENT, jamais un
   * littéral dans un fichier source.
   *
   * ⚠️ La charge utile est le DÉFAUT de la clé, **sérialisé puis reparsé**. Ne pas « optimiser »
   * en passant l'objet directement : `DEFAULT_ADMIN_CONFIG.kpi_placement` est une référence
   * PARTAGÉE (cf. sa docstring), et la faire entrer dans un merge y ferait circuler l'objet gelé.
   *
   * ⚠️ Le `??` couvre les clés absentes de `DEFAULT_ADMIN_CONFIG`, les server-only (`app_mode`,
   * `default_world`, `perimetre_regnes`, `embed_config`, `seuil_emprise`, `zones_affichees` : 33 défauts
   * pour 39 clés, recompté le 2026-10-20 par `Object.keys`). Sans lui,
   * `JSON.stringify({ app_mode: undefined })` rend `"{}"` — une charge VALIDE et VIDE, qui prend
   * la branche « pas de preview » et ferait conclure `preview: false` **par accident**. Un test
   * qui a raison pour la mauvaise raison ne mord plus quand la raison change.
   *
   * ⚠️ Depuis `backlog-admin-04a` et `04b`, ces trois clés sont prévisualisables : leur sonde est
   * une valeur VALIDE de leur schéma (`CHARGE_SANS_DEFAUT`), sinon le marqueur serait rejeté et
   * le cas conclurait « non prévisualisable » à tort.
   */
  const MARQUEUR = '__sonde_preview__'
  const CHARGE_SANS_DEFAUT: Record<string, unknown> = {
    app_mode: { mode: 'espece' },
    default_world: { world: 'espece' },
    perimetre_regnes: { regnes: ['Plantae'] },
    seuil_emprise: { seuil_pct: 10, toujours: [], jamais: [] },
    // Charge VALIDE pour son schéma d'écriture : le refus mesuré doit être celui de la porte
    // preview (D5), jamais celui d'une charge mal formée.
    embed_config: { frame_ancestors: ['https://www.gon.fr'] },
    zones_affichees: { mode: 'referentiel' },
  }

  it.each(ENTREES)('%s', async (key, portee) => {
    // Une ligne DB reconnaissable pour la clé visée : c'est ce que le visiteur voit SANS lien.
    mockQuery.mockResolvedValue({
      rows: [{ key, value: { [MARQUEUR]: 'base' } }],
      rowCount: 1,
    } as never)

    const { DEFAULT_ADMIN_CONFIG } = await import('@/lib/adminConfig')
    const { getEffectiveAdminConfig } = await import('@/lib/adminConfigEffective')

    const defauts = DEFAULT_ADMIN_CONFIG as unknown as Record<string, unknown>
    const charge = { [key]: defauts[key] ?? CHARGE_SANS_DEFAUT[key] ?? { [MARQUEUR]: 'absent-des-defauts' } }
    const b64 = Buffer.from(JSON.stringify(charge)).toString('base64')

    const sans = (await getEffectiveAdminConfig(null)) as unknown as Record<string, unknown>
    const avec = (await getEffectiveAdminConfig(b64)) as unknown as Record<string, unknown>

    // ⛔ **AUTO-VÉRIFICATION DE LA SONDE — relevé en revue adverse de BAS-5.** Sans elle, tout
    // le pouvoir discriminant du cas repose sur un invariant invisible depuis ce fichier : que
    // la valeur de BASE (la ligne DB mockée) soit distinguable de la CHARGE. Le jour où elles
    // coïncident (sanitisation du chemin de lecture qui mange le marqueur, cache qui rejoue la
    // config du cas précédent), `avec[key] === sans[key] === charge[key]` et l'assertion
    // ci-dessous est verte SANS QU'AUCUN PREVIEW N'AIT ÉTÉ APPLIQUÉ. La « 3ᵉ portée prouvée par
    // comportement » deviendrait alors intégralement tautologique, en silence.
    expect(
      charge[key],
      `La charge de sonde de \`${key}\` est vide : \`JSON.stringify\` l'aurait réduite à ` +
        '`{}`, une charge VALIDE et SANS EFFET qui prend la branche « pas de preview » et ' +
        'ferait conclure `preview: false` par accident. C’est le trou que le `??` ferme.'
    ).toBeDefined()

    // ⚠️ `theme` est la SEULE section fusionnée CHAMP PAR CHAMP sur la valeur live (story
    // backlog-admin-07, AC9) : la charge s'applique par-dessus la base, elle ne la remplace pas.
    const attendu =
      key === 'theme' ? { ...(sans[key] as object), ...(charge[key] as object) } : charge[key]

    if (portee.preview) {
      expect(
        sans[key],
        `La sonde ne peut pas distinguer la base de la charge sur \`${key}\` : les deux ` +
          'valeurs sont égales, donc l’assertion suivante serait verte même si le preview ' +
          'n’était pas appliqué du tout. Le cas ne prouve plus rien.'
      ).not.toEqual(charge[key])

      expect(
        avec[key],
        `\`${key}\` est déclarée prévisualisable, mais la charge \`?preview=\` n'a PAS remplacé ` +
          'la valeur servie. Cause n°1 : la clé manque à `previewAdminConfigSchema` — le schéma ' +
          'est `.strict()`, donc elle ne se contente pas d’être ignorée, elle fait rejeter TOUT ' +
          'le payload. Aucune exception, aucun log, curseur mort dans la démonstration.'
      ).toEqual(attendu)
    } else {
      // ⛔ **AC3 — l'assertion porte sur la config ENTIÈRE, jamais sur `avec[key]` seule.**
      // C'est ce qui attrape le rejet EN BLOC : une clé refusée par `.strict()` n'annule pas
      // seulement son propre effet, elle TUE tout le preview. Une assertion sur la seule clé
      // serait verte dans les deux cas — donc incapable de distinguer « correctement refusée »
      // de « a fait sauter le lien entier ».
      expect(
        avec,
        `\`${key}\` est déclarée NON prévisualisable : porter cette clé dans un \`?preview=\` ne ` +
          'doit RIEN changer, nulle part. Si ce test rougit, soit la clé est devenue ' +
          'prévisualisable (mettre à jour PORTEES en connaissance de cause), soit elle fait ' +
          'désormais rejeter en bloc une charge qui passait — deux pannes muettes distinctes.'
      ).toEqual(sans)
    }
  })

  /**
   * ⛔ **LE FAIT LE PLUS COÛTEUX DE LA CHAÎNE, ET IL N'ÉTAIT EXERCÉ PAR AUCUN TEST DU DÉPÔT**
   * jusqu'à la revue adverse de BAS-5 : `.strict()` rejette **EN BLOC**. Une charge portant une
   * clé refusée ne perd pas cette clé, elle perd TOUT, y compris les sections parfaitement
   * valides qui l'accompagnent.
   *
   * ⚠️ La sonde `it.each` ci-dessus ne peut PAS le prouver : sa charge est **mono-clé**, donc
   * `expect(avec).toEqual(sans)` et `expect(avec[key]).toEqual(sans[key])` y sont équivalents
   * (mesuré). C'est ce couple de cas MIXTES qui achète la propriété, et c'est lui qui justifie
   * `CLES_PREVISUALISABLES` : un producteur de liens qui sérialise la configuration entière
   * fabrique un lien inerte, sans erreur, sans log.
   */
  it('⛔ une clé REFUSÉE tue la clé ACCEPTÉE qui voyage avec elle (rejet en bloc)', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ key: 'theme', value: { [MARQUEUR]: 'base' } }],
      rowCount: 1,
    } as never)

    const { DEFAULT_ADMIN_CONFIG } = await import('@/lib/adminConfig')
    const { getEffectiveAdminConfig } = await import('@/lib/adminConfigEffective')
    const defauts = DEFAULT_ADMIN_CONFIG as unknown as Record<string, unknown>

    // Les DEUX sections sont valides au regard de leur propre schéma. Seule `analytics_config`
    // est absente de `previewAdminConfigSchema` : c'est elle qui fait tomber l'autre.
    const mixte = { theme: defauts.theme, analytics_config: defauts.analytics_config }
    const b64 = Buffer.from(JSON.stringify(mixte)).toString('base64')

    const sans = (await getEffectiveAdminConfig(null)) as unknown as Record<string, unknown>
    const avec = (await getEffectiveAdminConfig(b64)) as unknown as Record<string, unknown>

    expect(
      avec,
      'Une charge mixte `{ theme (acceptée), analytics_config (refusée) }` doit être rejetée ' +
        'EN BLOC : `theme` ne doit PAS être appliquée. Si ce test rougit, `.strict()` a été ' +
        'relâché et n’importe quelle clé passe désormais en silence.'
    ).toEqual(sans)
  })

  it('⛔ `site_access` est retirée SANS invalider le reste du lien (2ᵉ gate, pas le 1er)', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ key: 'theme', value: { [MARQUEUR]: 'base' } }],
      rowCount: 1,
    } as never)

    const { DEFAULT_ADMIN_CONFIG } = await import('@/lib/adminConfig')
    const { getEffectiveAdminConfig } = await import('@/lib/adminConfigEffective')
    const defauts = DEFAULT_ADMIN_CONFIG as unknown as Record<string, unknown>

    // ⚠️ La DIFFÉRENCE avec le cas précédent est tout le contrat : `site_access` est DANS le
    // schéma (donc le lien n'est pas rejeté) et retirée à l'AIGUILLAGE (donc elle n'a aucun
    // effet). Deux portes, deux périmètres. C'est pour cela qu'il ne faut pas « harmoniser »
    // en la retirant du schéma : les liens historiques la portant sauteraient en bloc, et
    // avec eux la couleur, le logo et les textes de la démonstration.
    const mixte = { theme: defauts.theme, site_access: defauts.site_access }
    const b64 = Buffer.from(JSON.stringify(mixte)).toString('base64')

    const sans = (await getEffectiveAdminConfig(null)) as unknown as Record<string, unknown>
    const avec = (await getEffectiveAdminConfig(b64)) as unknown as Record<string, unknown>

    expect(avec.theme, 'La clé acceptée du lien mixte doit être appliquée.').toMatchObject(defauts.theme as object)
    expect(
      avec.site_access,
      '`site_access` a traversé l’aiguillage : un `?preview=` peut désormais OUVRIR un ' +
        'observatoire protégé par mot de passe.'
    ).toEqual(sans.site_access)
  })

  it('AC9 (backlog-admin-07) — un thème PARTIEL est appliqué champ par champ, la base garde le reste', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ key: 'theme', value: { primary_ramp: ['#11ee11'], icon_color: '#123456', [MARQUEUR]: 'base' } }],
      rowCount: 1,
    } as never)
    const { getEffectiveAdminConfig } = await import('@/lib/adminConfigEffective')
    const b64 = Buffer.from(JSON.stringify({ theme: { accent_color: '#ffe600' } })).toString('base64')
    const avec = (await getEffectiveAdminConfig(b64)) as unknown as Record<string, Record<string, unknown>>
    expect(avec.theme).toEqual({
      primary_ramp: ['#11ee11'],
      icon_color: '#123456',
      [MARQUEUR]: 'base',
      accent_color: '#ffe600',
    })
  })

  it('…et `theme` reste la SEULE exception : une autre section partielle est rejetée en bloc', async () => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 } as never)
    const { getEffectiveAdminConfig } = await import('@/lib/adminConfigEffective')
    const b64 = Buffer.from(JSON.stringify({ editorial: { footer: 'x' } })).toString('base64')
    const sans = await getEffectiveAdminConfig(null)
    const avec = await getEffectiveAdminConfig(b64)
    expect(avec).toEqual(sans)
  })

  it('⚠️ contrôle anti-vide : la sonde voit bien des clés dans les deux camps', () => {
    // Une sonde dont tous les cas tomberaient du même côté serait verte sans rien prouver.
    const prevues = ENTREES.filter(([, p]) => p.preview)
    const refusees = ENTREES.filter(([, p]) => !p.preview)
    expect(prevues.length).toBeGreaterThanOrEqual(20)
    expect(refusees.map(([k]) => k).sort()).toEqual(
      [
        'admin_auth', 'analytics_config', 'embed_config', 'fiche_config', 'provenance', 'site_access', 'zones_affichees',
      ].sort()
    )
  })
})
