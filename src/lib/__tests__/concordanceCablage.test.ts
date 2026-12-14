// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE STATIQUE DE DÉPÔT : L'ANNEAU 1 DE LA CONCORDANCE (story `backlog-concordance-1-garde-ci`).
 *
 * Toute route de `src/app/api/**` qui sert un chiffre doit avoir un contradicteur NOMMÉ, ou
 * quelqu'un qui s'est prononcé : une paire du répertoire `scripts/concordance/paires/`, une
 * valve `concordance-exempt: <raison>` au-dessus de son handler, ou une entrée de l'inventaire
 * épinglé `scripts/concordance/routesNonCouvertes.ts`.
 *
 * ⛔ CE QUE SON VERT NE PROUVE PAS (D-C1-7). Il ne dit JAMAIS que les compteurs du produit
 * concordent. Il dit que, pour chaque route servant un chiffre, quelqu'un s'est prononcé. La
 * justesse est l'affaire de la sonde (`npx tsx scripts/concordance/run.ts`), qui a besoin d'une
 * base et ne tourne pas en CI.
 *
 * ⛔ Elle ne lit AUCUNE surface servie : ni route appelée, ni connexion, ni variable
 * d'environnement (AC1, AC15 quater). Elle lit du code source et des scripts SQL. Elle n'a donc
 * aucune fenêtre de fraîcheur : elle voit l'arbre du commit, pas les chiffres de l'instance.
 *
 * ## Source retenue pour « servir un chiffre » (AC3)
 *
 * La famille des CLÉS de comptage est dérivée des scripts de création des vues matérialisées,
 * `scripts/create_web_mv*.sql` : toute colonne dont l'expression est un agrégat de comptage.
 * Raison : c'est la seule source que le projet désigne déjà comme origine de toute statistique
 * agrégée, et le renommage prévu au lot 4 (`nb_obs` vers `nb_obs_zone`) y passera d'abord. Deux
 * autres signes complètent (détail dans `scripts/concordance/anneau1.ts`) : un agrégat écrit dans
 * le SQL de la route ou de ses builders, sous n'importe quel alias, et l'appel d'un des deux
 * points de passage du comptage (`especeComptable.ts`, `comptageObsDistinctes.ts`).
 *
 * Le découpage de commentaires est le module PARTAGÉ `src/test/stripComments.ts` : le ré-inliner
 * a déjà rendu six gardiens aveugles.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  AGREGATS_DE_COMPTAGE,
  cheminDeRoute,
  cheminsCites,
  clesDeComptageSql,
  couverture,
  etatDesRoutes,
  familleDeCles,
  fichiersRoutes,
  handlers,
  manquements,
  MARCHE_A_SUIVRE,
  motifDesCles,
  raisonRecevable,
  valves,
  VALVE,
  type EtatRoute,
  type PaireLue,
} from '../../../scripts/concordance/anneau1'
import { chargerRegistre } from '../../../scripts/concordance/registre'
import { ROUTES_NON_COUVERTES } from '../../../scripts/concordance/routesNonCouvertes'

const RACINE = path.resolve(__dirname, '..', '..', '..')

let paires: PaireLue[]
let etats: EtatRoute[]

beforeAll(async () => {
  paires = (await chargerRegistre()) as unknown as PaireLue[]
  etats = etatDesRoutes(RACINE, motifDesCles(familleDeCles(RACINE)))
})

/** Un arbre de dépôt jetable, pour faire mordre la garde sur du code écrit exprès. */
function arbreJetable(fichiers: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anneau1-'))
  for (const [rel, contenu] of Object.entries(fichiers)) {
    const p = path.join(dir, rel)
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, contenu)
  }
  return dir
}

const DDL_MINIMALE = `CREATE MATERIALIZED VIEW web.observatoire_x AS
  SELECT code_zone, cd_ref, COUNT(*) AS nb_obs, COUNT(DISTINCT cd_ref_sp) AS nb_especes
  FROM gn_synthese.synthese GROUP BY 1, 2;`

// ── AC11 : le verdict sur l'arbre réel ────────────────────────────────────────────────────

describe('anneau 1, sur l’arbre réel', () => {
  it('toute route qui sert un chiffre a une paire, une valve ou une entrée d’inventaire', () => {
    const cov = couverture(paires, new Set(etats.map((e) => e.chemin)))
    const fautes = manquements(etats, cov, ROUTES_NON_COUVERTES)
    expect(
      fautes,
      'Anneau 1 de la concordance (docs/concordance/README.md) :\n  ' + fautes.join('\n  ') + '\n\n' + MARCHE_A_SUIVRE
    ).toEqual([])
  })

  it('elle voit des deux côtés : des routes qui comptent ET des routes qui ne comptent pas', () => {
    // Un détecteur qui répond « tout » ou « rien » rend la garde tautologique dans les deux sens.
    const comptent = etats.filter((e) => e.preuve).length
    expect(comptent).toBeGreaterThanOrEqual(30)
    expect(etats.length - comptent).toBeGreaterThanOrEqual(20)
  })

  it('les paires du lot 0 couvrent bien leurs routes, sans anomalie de nom', () => {
    const cov = couverture(paires, new Set(etats.map((e) => e.chemin)))
    expect(cov.anomalies).toEqual([])
    for (const chemin of [
      '/api/especes/catalogue',
      '/api/especes/[cd_ref]/stats',
      '/api/communes/stats',
      '/api/territoires/stats',
      '/api/taxons/[rang]/[cd_ref]/stats',
      '/api/taxons/[rang]/[cd_ref]/especes',
    ]) {
      expect(cov.routes.get(chemin), chemin).toBeDefined()
    }
  })

  it('verdicts de référence : ce que la garde doit voir, et ce qu’elle ne doit pas accuser', () => {
    const de = (c: string) => etats.find((e) => e.chemin === c)
    // Clé absente de toute vue : vue par l'AGRÉGAT, pas par la famille de clés.
    expect(de('/api/territoires/funnel')?.preuve?.signe).toBe('agregat')
    // Compteur servi par un builder de `src/lib`, deux sauts plus loin : le graphe d'appels suit.
    expect(de('/api/taxons/[rang]/[cd_ref]/structure')?.preuve?.fichier).toMatch(/^src\/lib\//)
    // Configuration pure : le registre des statistiques cite `nb_obs` sans rien compter.
    expect(de('/api/admin/config')?.preuve).toBeNull()
    expect(de('/api/site-info')?.preuve).toBeNull()
    expect(de('/api/auth/[...nextauth]')?.preuve).toBeNull()
    expect(de('/api/health')?.preuve).toBeNull()
  })
})

// ── AC2 : auto-découverte des routes ──────────────────────────────────────────────────────

describe('AC2 : les routes sont auto-découvertes, jamais listées', () => {
  it('voit au moins les 69 routes du commit de référence', () => {
    expect(fichiersRoutes(RACINE).length).toBeGreaterThanOrEqual(69)
  })

  it('voit une route posée dans un répertoire NEUF', () => {
    const dir = arbreJetable({ 'src/app/api/tout/neuf/[id]/route.ts': 'export async function GET() {}\n' })
    try {
      expect(fichiersRoutes(dir).map(cheminDeRoute)).toEqual(['/api/tout/neuf/[id]'])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

// ── AC3, AC4 : la famille des clés, dérivée ; le rideau d'avance ─────────────────────────

describe('AC3 : la famille des clés est dérivée des DDL des vues, jamais recopiée', () => {
  it('les sources lues sont les scripts `create_web_mv*.sql`', () => {
    const f = familleDeCles(RACINE)
    expect(f.sources.length).toBeGreaterThanOrEqual(10)
    expect(f.sources.every((s) => /^scripts\/create_web_mv.*\.sql$/.test(s))).toBe(true)
    // Constat, pas définition : si l'une disparaît des vues, la famille la perd AVEC elles.
    expect(f.cles).toEqual(expect.arrayContaining(['nb_obs', 'nb_especes', 'nb_esp', 'nb_obs_distinct', 'total_obs']))
  })

  it('la dérivation mord : une colonne de comptage ajoutée demain entre dans la famille', () => {
    const sql = `SELECT code, COALESCE(nom, '') AS nom, SUM(nb_obs)::bigint AS nb_obs_zone,
      COUNT(DISTINCT cd_ref_sp) FILTER (WHERE an_obs > 2000) AS nb_especes_recentes FROM v GROUP BY 1, 2`
    expect(clesDeComptageSql(sql).sort()).toEqual(['nb_especes_recentes', 'nb_obs_zone'])
  })

  it('⛔ un TYPE, un alias de TABLE ou le mot d’après un `;` n’entrent jamais dans la famille', () => {
    // Chacun ferait entrer un mot banal (`bigint`, `sub`, `select`) dans le motif des clés, et
    // la garde accuserait toutes les routes d'un coup, sans en nommer la cause.
    expect(clesDeComptageSql('SELECT CAST(COUNT(*) AS bigint) AS nb_obs FROM v')).toEqual(['nb_obs'])
    expect(clesDeComptageSql('SELECT a FROM (SELECT COUNT(*) AS n FROM t GROUP BY 1) AS sub')).toEqual(['n'])
    expect(clesDeComptageSql('SELECT COUNT(*) AS n FROM t GROUP BY a; CREATE MATERIALIZED VIEW y AS SELECT b FROM z')).toEqual([
      'n',
    ])
    // Le `FROM` d'un `EXTRACT` est entre parenthèses : l'alias reste une colonne.
    expect(clesDeComptageSql('SELECT COUNT(*) FILTER (WHERE EXTRACT(YEAR FROM d) > 2000) AS nb_x FROM v')).toEqual(['nb_x'])
  })

  it('la famille réelle ne porte que des alias écrits `AS <clé>` dans les DDL, aucun mot-clé ni type', () => {
    const f = familleDeCles(RACINE)
    const ddl = f.sources.map((s) => fs.readFileSync(path.join(RACINE, s), 'utf8')).join('\n')
    for (const c of f.cles) {
      expect(new RegExp(`\\bAS\\s+"?${c}"?\\b`, 'i').test(ddl), c).toBe(true)
      expect(/^(?:select|with|bigint|int|integer|numeric|text|real|double|float|date)$/.test(c), c).toBe(false)
    }
  })

  it('⛔ une famille VIDE arrête la garde au lieu d’accuser toutes les routes', () => {
    expect(() => motifDesCles({ cles: [], sources: [] })).toThrow(/DÉSARMÉ/)
  })
})

describe('AC4 : le rideau couvre des agrégats que le dépôt n’emploie pas encore', () => {
  it('`hll_cardinality` et `approx_count_distinct` sont dans la famille des agrégats…', () => {
    expect(AGREGATS_DE_COMPTAGE).toEqual(expect.arrayContaining(['hll_cardinality', 'approx_count_distinct']))
    expect(clesDeComptageSql('SELECT hll_cardinality(hll_union_agg(h)) AS nb_especes_approx FROM v')).toEqual([
      'nb_especes_approx',
    ])
  })

  it('…et aucun fichier de `src/**` ne les emploie aujourd’hui : ce rideau ne mord sur rien, c’est sa fonction', () => {
    // Le jour où un `COUNT(DISTINCT)` trop cher est remplacé par un comptage approché, ce test
    // rougit : il suffit alors de retirer cette assertion, le rideau, lui, reste.
    const emplois: string[] = []
    const parcourir = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (e.name !== '__tests__' && e.name !== 'node_modules') parcourir(p)
        } else if (/\.tsx?$/.test(e.name) && /\b(?:hll_cardinality|approx_count_distinct)\s*\(/.test(fs.readFileSync(p, 'utf8'))) {
          emplois.push(path.relative(RACINE, p))
        }
      }
    }
    parcourir(path.join(RACINE, 'src'))
    expect(emplois).toEqual([])
  })
})

// ── AC5 : le registre est le répertoire ───────────────────────────────────────────────────

describe('AC5 : la couverture se lit dans le répertoire des paires', () => {
  it('extrait les routes du nom des surfaces, requête et barre finale retirées', () => {
    expect(cheminsCites('page territoire (GET /api/territoires/stats/?type=com, nb_esp)')).toEqual(['/api/territoires/stats'])
    expect(cheminsCites('KPI (GET /api/taxons/[rang]/[cd_ref]/stats/, kpi.nb_especes)')).toEqual([
      '/api/taxons/[rang]/[cd_ref]/stats',
    ])
  })

  it('⛔ un côté « route » qui ne nomme aucune route existante est une anomalie, pas un trou muet', () => {
    const p: PaireLue = {
      id: 'PX',
      cotes: {
        A: { nature: 'route', surfaces: [{ nom: 'card (GET /api/especes/catalogeu/)' }] },
        B: { nature: 'sql', surfaces: [{ nom: 'lecture directe de la vue' }] },
      },
    }
    const cov = couverture([p], new Set(['/api/especes/catalogue']))
    expect(cov.routes.size).toBe(0)
    expect(cov.anomalies.join('\n')).toMatch(/catalogeu.*n’est pas une route/)
    expect(cov.anomalies.join('\n')).toMatch(/PX, côté A : de nature « route », mais aucune/)
  })
})

// ── AC6 : la valve, bornée à la ligne, raison obligatoire ────────────────────────────────

describe('AC6 : la valve `concordance-exempt:`', () => {
  it('vaut posée au-dessus d’un handler, raison prolongeable sur des lignes de commentaire', () => {
    const src = `// ${VALVE} export de fichier, aucune autre surface
// n'affiche ce total.
export async function GET() {}
`
    expect(valves(src)).toEqual([
      { ligne: 1, raison: "export de fichier, aucune autre surface n'affiche ce total.", attachee: true, verbes: ['GET'] },
    ])
  })

  it('vaut aussi en bloc JSDoc, et sa raison peut commencer à la ligne suivante', () => {
    const jsdoc = `/**\n * ${VALVE} export de fichier,\n * aucune autre surface ne le compte\n */\nexport async function GET() {}\n`
    expect(valves(jsdoc)).toEqual([
      { ligne: 2, raison: 'export de fichier, aucune autre surface ne le compte', attachee: true, verbes: ['GET'] },
    ])
    const suite = `// ${VALVE}\n// export de fichier, aucune autre surface\nexport async function GET() {}\n`
    expect(raisonRecevable(valves(suite)[0].raison)).toBe(true)
  })

  it('⛔ elle ne couvre QUE le handler qu’elle précède : une valve sur PUT n’exempte pas le GET qui compte', () => {
    const src = `export async function GET() {}\n\n// ${VALVE} écriture admin, aucun chiffre servi ici\nexport async function PUT() {}\n`
    expect(handlers(src)).toEqual(['GET', 'PUT'])
    const preuve = { fichier: 'src/app/api/x/route.ts', ligne: 1, signe: 'agregat' as const, extrait: 'COUNT(*)' }
    const e: EtatRoute = { chemin: '/api/x', fichier: 'src/app/api/x/route.ts', preuve, valves: valves(src), handlers: handlers(src) }
    expect(manquements([e], { routes: new Map(), anomalies: [] }, {}).join('\n')).toMatch(/sa valve ne couvre pas GET/)
  })

  it('posée ailleurs, elle est ÉGARÉE, et la garde le dit', () => {
    const src = `// ${VALVE} une raison tout à fait valable
const x = 1
export async function GET() {}
`
    expect(valves(src)[0].attachee).toBe(false)
    const e: EtatRoute = { chemin: '/api/x', fichier: 'src/app/api/x/route.ts', preuve: null, valves: valves(src), handlers: ['GET'] }
    expect(manquements([e], { routes: new Map(), anomalies: [] }, {}).join('\n')).toMatch(/valve égarée/)
  })

  it('⛔ sans raison, ou avec « RAS », elle rougit', () => {
    const preuve = { fichier: 'src/app/api/x/route.ts', ligne: 3, signe: 'agregat' as const, extrait: 'COUNT(*)' }
    for (const raison of ['', 'RAS', 'pas concerné', 'x y z', 'TODO TODO TODO', 'pas de contradicteur']) {
      const v = valves(`// ${VALVE} ${raison}\nexport async function GET() {}\n`)
      const e: EtatRoute = { chemin: '/api/x', fichier: 'src/app/api/x/route.ts', preuve, valves: v, handlers: ['GET'] }
      expect(manquements([e], { routes: new Map(), anomalies: [] }, {}).join('\n'), raison).toMatch(/valve sans raison/)
    }
    expect(raisonRecevable('le seul export du total, aucune autre surface')).toBe(true)
  })
})

// ── AC7, AC8, AC9 : l'inventaire épinglé ─────────────────────────────────────────────────

describe('AC7 à AC9 : l’inventaire est un ENSEMBLE NOMMÉ, et ses trois cas rougissent', () => {
  const preuve = { fichier: 'src/app/api/a/route.ts', ligne: 1, signe: 'cle-de-vue' as const, extrait: 'nb_obs' }
  const vide = { routes: new Map<string, string[]>(), anomalies: [] }
  const route = (chemin: string, compte: boolean): EtatRoute => ({
    chemin,
    fichier: `src/app${chemin}/route.ts`,
    preuve: compte ? preuve : null,
    valves: [],
    handlers: ['GET'],
  })

  it('c’est un ensemble de chemins, chacun avec sa raison, et non un compteur', () => {
    expect(typeof ROUTES_NON_COUVERTES).toBe('object')
    for (const [chemin, raison] of Object.entries(ROUTES_NON_COUVERTES)) {
      expect(chemin).toMatch(/^\/api\//)
      expect(raisonRecevable(raison), chemin).toBe(true)
    }
  })

  it('cas 1 : une route apparaît qui sert un chiffre, hors inventaire et hors paire', () => {
    expect(manquements([route('/api/neuve', true)], vide, {}).join('\n')).toMatch(/\/api\/neuve sert un chiffre/)
  })

  it('⛔ cas 1 bis : le cliquet numérique serait muet, l’ensemble ne l’est pas', () => {
    // Une route ancienne disparaît le jour où une neuve apparaît : le compte ne bouge pas.
    const inventaire = { '/api/ancienne': 'le total de la page, sans seconde surface' }
    const fautes = manquements([route('/api/neuve', true)], vide, inventaire).join('\n')
    expect(fautes).toMatch(/\/api\/neuve sert un chiffre/)
    expect(fautes).toMatch(/\/api\/ancienne figure à l’inventaire mais la route n’existe plus/)
  })

  it('cas 2 : une route de l’inventaire disparaît', () => {
    const fautes = manquements([], vide, { '/api/partie': 'le total de la page, sans seconde surface' })
    expect(fautes.join('\n')).toMatch(/n’existe plus : la retirer consciemment/)
  })

  it('cas 3 : une route de l’inventaire cesse de servir un chiffre', () => {
    const fautes = manquements([route('/api/muette', false)], vide, { '/api/muette': 'le total de la page, sans seconde surface' })
    expect(fautes.join('\n')).toMatch(/ne sert plus de chiffre : elle n’a plus à y figurer/)
  })

  it('une entrée drainée par une paire, ou doublée d’une valve, rougit aussi', () => {
    const inventaire = { '/api/a': 'le total de la page, sans seconde surface' }
    const couverte = { routes: new Map([['/api/a', ['P9']]]), anomalies: [] }
    expect(manquements([route('/api/a', true)], couverte, inventaire).join('\n')).toMatch(/drainée/)
    const sousValve: EtatRoute = {
      ...route('/api/a', true),
      valves: valves(`// ${VALVE} une raison tout à fait valable\nexport async function GET() {}\n`),
    }
    expect(manquements([sousValve], vide, inventaire).join('\n')).toMatch(/à la fois à l’inventaire et sous valve/)
  })

  it('⛔ une entrée sans raison recevable ne passe pas la garde qu’elle alimente', () => {
    expect(manquements([route('/api/a', true)], vide, { '/api/a': '  ' }).join('\n')).toMatch(/sans raison recevable/)
  })
})

// ── AC10 : la mutation de contrôle ───────────────────────────────────────────────────────

describe('AC10 : MUTATION DE CONTRÔLE, la garde est vue mordre sur un arbre construit exprès', () => {
  let dir: string
  beforeAll(() => {
    dir = arbreJetable({
      'scripts/create_web_mv_x.sql': DDL_MINIMALE,
      // Sert un compteur par un AGRÉGAT, via un builder à DEUX sauts de la route.
      'src/lib/factice/requete.ts': "export function sqlFactice() {\n  return `SELECT SUM(x) AS total FROM t`\n}\n",
      'src/lib/factice/service.ts':
        "import { sqlFactice } from './requete'\n\nexport async function servir() {\n  return sqlFactice()\n}\n",
      'src/app/api/factice/deux-sauts/route.ts':
        "import { servir } from '@/lib/factice/service'\n\nexport async function GET() {\n  return Response.json(await servir())\n}\n",
      // Sert un compteur sous un alias qu'aucune vue ne porte.
      'src/app/api/factice/alias-neuf/route.ts':
        'export async function GET() {\n  const sql = `SELECT COUNT(DISTINCT cd_ref) AS nb_bidules FROM v`\n  return Response.json(sql)\n}\n',
      // Lit une clé de vue dans le code.
      'src/app/api/factice/cle/route.ts':
        'export async function GET() {\n  const r = { nb_obs: 1 }\n  return Response.json(r.nb_obs)\n}\n',
      // Témoins : NE servent PAS de chiffre. Une clé dans un libellé, un nom de module importé
      // sans appel, une fonction de comptage jamais appelée.
      'src/lib/factice/libelles.ts':
        "export const COLONNES = ['label', 'nb_obs']\nexport function inutile() {\n  return `SELECT COUNT(*) FROM t`\n}\nexport function nom() {\n  return 'x'\n}\n",
      'src/app/api/factice/temoin/route.ts':
        "import { nom } from '@/lib/factice/libelles'\n\nexport async function GET() {\n  return Response.json({ message: 'nb_obs par année', n: nom() })\n}\n",
    })
  })
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('les trois routes factices sont détectées, et le témoin ne l’est pas', () => {
    const e = etatDesRoutes(dir, motifDesCles(familleDeCles(dir)))
    const verdict = Object.fromEntries(e.map((x) => [x.chemin, x.preuve?.signe ?? null]))
    expect(verdict).toEqual({
      '/api/factice/alias-neuf': 'agregat',
      '/api/factice/cle': 'cle-de-vue',
      '/api/factice/deux-sauts': 'agregat',
      '/api/factice/temoin': null,
    })
    expect(e.find((x) => x.chemin === '/api/factice/deux-sauts')?.preuve?.fichier).toBe('src/lib/factice/requete.ts')
  })

  it('⛔ et la garde ROUGIT sur chacune, sans paire ni valve ni inventaire', () => {
    const e = etatDesRoutes(dir, motifDesCles(familleDeCles(dir)))
    const fautes = manquements(e, { routes: new Map(), anomalies: [] }, {})
    expect(fautes).toHaveLength(3)
    for (const c of ['/api/factice/alias-neuf', '/api/factice/cle', '/api/factice/deux-sauts']) {
      expect(fautes.some((f) => f.startsWith(`${c} sert un chiffre`)), c).toBe(true)
    }
  })

  it('la même route, une fois valvée avec sa raison, redevient verte', () => {
    const f = path.join(dir, 'src/app/api/factice/cle/route.ts')
    const avant = fs.readFileSync(f, 'utf8')
    fs.writeFileSync(f, avant.replace('export async', `// ${VALVE} chiffre de démonstration, aucune seconde surface\nexport async`))
    try {
      const e = etatDesRoutes(dir, motifDesCles(familleDeCles(dir))).filter((x) => x.chemin === '/api/factice/cle')
      expect(manquements(e, { routes: new Map(), anomalies: [] }, {})).toEqual([])
    } finally {
      fs.writeFileSync(f, avant)
    }
  })

  // L'inventaire drainé par le lot 3 est la fin VOULUE : ce test se tait alors au lieu de planter.
  it.skipIf(Object.keys(ROUTES_NON_COUVERTES).length === 0)(
    'preuve directe sur une route réelle : retirer son entrée d’inventaire la fait rougir',
    () => {
      const [chemin] = Object.keys(ROUTES_NON_COUVERTES)
      const sansElle = Object.fromEntries(Object.entries(ROUTES_NON_COUVERTES).filter(([c]) => c !== chemin))
      const cov = couverture(paires, new Set(etats.map((e) => e.chemin)))
      const echappe = chemin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      expect(manquements(etats, cov, sansElle).join('\n')).toMatch(new RegExp(`^${echappe} sert un chiffre`, 'm'))
    }
  )
})

// ── AC15, AC15 quater : aucune connexion, aucune surface servie ──────────────────────────

describe('AC15 : la garde ne lit que des fichiers', () => {
  it('le module de l’anneau n’importe ni la base, ni le réseau, ni l’environnement', () => {
    const src = fs.readFileSync(path.join(RACINE, 'scripts/concordance/anneau1.ts'), 'utf8')
    const imports = [...src.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1])
    expect(imports.sort()).toEqual(['../../src/test/stripComments', 'fs', 'path'])
    expect(src).not.toMatch(/process\.env|\bfetch\(|from ['"]pg['"]|@\/lib\/db/)
  })
})
