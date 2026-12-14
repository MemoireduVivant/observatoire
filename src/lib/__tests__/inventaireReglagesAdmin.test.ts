// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-14a (AC13) — **inventaire des réglages de l'admin** : chaque clé
 * `admin_config` écrivable et chaque chemin de `features` réglable a EXACTEMENT une page d'accueil.
 *
 * ⛔ Les deux fautes gardées sont muettes :
 *  - l'OUBLI : une clé que plus aucune page n'écrit après un déplacement (le réglage reste en base,
 *    l'admin ne peut plus le changer, rien ne rougit) ;
 *  - le DOUBLON : deux pages qui écrivent la même chose, chacune sur son état chargé, et la
 *    dernière qui enregistre efface l'autre (le piège de `sections_config`, rendu et écrit par les
 *    deux onglets de l'ancien écran Fonctionnalités ; clé retirée par `backlog-sommaire-11a`).
 *
 * Méthode : un INVENTAIRE déclaré (réglage → page), CONFRONTÉ au code. Pour chaque page, la
 * fermeture de ses imports sous `app/admin` et `components/admin` ; dans cette fermeture, les clés
 * réellement postées (`save('…'`, `handleSave('…'`, entrée de lot `{ key: '…', data`, constante
 * castée). Une déclaration sans écriture, ou une écriture sans déclaration, fait rougir.
 *
 * ⚠️ Découpage des commentaires par le module PARTAGÉ `@/test/stripComments`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import { ALLOWED_API_KEYS, CLES_LOGIQUES_ECRITURE } from '@/lib/adminConfigEcriture'
import { LAYOUT_CONFIG_MONDE_API_KEY } from '@/lib/layoutConfig'
import { territoireFeatureOverridesSchema } from '@/lib/adminSchemas'
import { CLES_FEATURES_BOUTONS } from '@/app/admin/territoires/boutons-et-filtres/BoutonsEtFiltresPanel'

const SRC = path.resolve(__dirname, '..', '..')
const ADMIN = path.join(SRC, 'app', 'admin')

// ─── L'inventaire déclaré (arbre final de la story) ─────────────────────────────

/**
 * Réglage → page, et la clé d'API par laquelle la page l'écrit. Un réglage partagé par deux pages
 * au niveau de la CLÉ (`layers_config`, `statuts_config`, `kpi_placement_surface`) y figure une
 * fois par MOITIÉ : la moitié est l'unité de rangement, la clé n'est que le transport.
 */
const INVENTAIRE: { reglage: string; page: string; cle: string }[] = [
  // Général
  { reglage: 'app_mode', page: '/admin/perimetre', cle: 'app_mode' },
  { reglage: 'default_world', page: '/admin/perimetre', cle: 'default_world' },
  { reglage: 'perimetre_regnes', page: '/admin/perimetre', cle: 'perimetre_regnes' },
  { reglage: 'features.default_year_start', page: '/admin/fiches', cle: 'features_annee_debut' },
  { reglage: 'features.show_incomplete_year', page: '/admin/fiches', cle: 'features_territoire' },
  { reglage: 'basemaps', page: '/admin/carte', cle: 'basemaps' },
  { reglage: 'map_constraints', page: '/admin/carte', cle: 'map_constraints' },
  { reglage: 'layers_config (panneau Couches)', page: '/admin/carte', cle: 'layers_config' },
  { reglage: 'share_config', page: '/admin/partage', cle: 'share_config' },
  { reglage: 'editorial', page: '/admin/textes', cle: 'editorial' },
  // Apparence
  { reglage: 'logo', page: '/admin/identite', cle: 'logo' },
  { reglage: 'favicon', page: '/admin/identite', cle: 'favicon' },
  { reglage: 'og_image', page: '/admin/identite', cle: 'og_image' },
  { reglage: 'seo', page: '/admin/identite', cle: 'seo' },
  { reglage: 'theme', page: '/admin/couleurs', cle: 'theme' },
  // Territoires
  { reglage: 'territories_config', page: '/admin/territoires', cle: 'territories_config' },
  { reglage: 'choropleth_style', page: '/admin/territoires/carte-accueil', cle: 'choropleth_style' },
  { reglage: 'choropleth_ui', page: '/admin/territoires/carte-accueil', cle: 'choropleth_ui' },
  { reglage: 'choropleth_default', page: '/admin/territoires/carte-accueil', cle: 'choropleth_default' },
  { reglage: 'layers_config.ramps', page: '/admin/territoires/carte-accueil', cle: 'layers_config' },
  { reglage: 'seuil_emprise', page: '/admin/territoires/carte-accueil', cle: 'seuil_emprise' },
  // Story `backlog-zones-vides-1-reglage` (AC4) : carte « Zones sans observation ».
  { reglage: 'zones_affichees', page: '/admin/territoires/carte-accueil', cle: 'zones_affichees' },
  { reglage: 'stats_config', page: '/admin/territoires/graphiques', cle: 'stats_config' },
  { reglage: 'kpi_placement.territoire', page: '/admin/territoires/graphiques', cle: 'kpi_placement_surface' },
  // Story `backlog-sommaire-14a` : l'ordre des graphiques, une moitié de `layout_config` par monde.
  { reglage: 'layout_config.territoire', page: '/admin/territoires/graphiques', cle: 'layout_config_monde' },
  { reglage: 'features.show_header_kpis', page: '/admin/territoires/graphiques', cle: 'features_territoire' },
  // Story `backlog-sensibilite-7` (Q3) : le signal des observations diffusées à une échelle plus large.
  { reglage: 'diffusion_affichage', page: '/admin/territoires/graphiques', cle: 'diffusion_affichage' },
  { reglage: 'features (actions des pages territoire)', page: '/admin/territoires/boutons-et-filtres', cle: 'features_territoire' },
  { reglage: 'filters_config', page: '/admin/territoires/boutons-et-filtres', cle: 'filters_config' },
  // Story `backlog-embed-sites-autorises` (D7) : sous l'option « Intégrer un graphique sur un autre site ».
  { reglage: 'embed_config', page: '/admin/territoires/boutons-et-filtres', cle: 'embed_config' },
  // Espèces
  { reglage: 'features.show_apropos_especes', page: '/admin/especes', cle: 'features_especes' },
  { reglage: 'filters_config_arbre', page: '/admin/especes', cle: 'filters_config_arbre' },
  { reglage: 'representations_config', page: '/admin/especes', cle: 'representations_config' },
  { reglage: 'statuts_config.carte', page: '/admin/especes', cle: 'statuts_config' },
  // Story `backlog-lr-regionale-noms-de-lieux` (lot B) : carte « Région de référence ».
  { reglage: 'region_ref', page: '/admin/especes', cle: 'region_ref' },
  { reglage: 'features.fiche', page: '/admin/especes/fiche', cle: 'features_fiche' },
  { reglage: 'filters_config_fiche', page: '/admin/especes/fiche', cle: 'filters_config_fiche' },
  { reglage: 'fiche_config', page: '/admin/especes/fiche', cle: 'fiche_config' },
  { reglage: 'statuts_config.fiche', page: '/admin/especes/fiche', cle: 'statuts_config' },
  { reglage: 'visu_config', page: '/admin/especes/graphiques', cle: 'visu_config' },
  { reglage: 'kpi_placement.fiche', page: '/admin/especes/graphiques', cle: 'kpi_placement_surface' },
  { reglage: 'layout_config.espece', page: '/admin/especes/graphiques', cle: 'layout_config_monde' },
  // Fonctions et suivi
  { reglage: 'beta_features', page: '/admin/fonctions-en-test', cle: 'beta_features' },
  { reglage: 'analytics_config', page: '/admin/analytics', cle: 'analytics_config' },
]

/**
 * Clés écrivables par l'API qu'AUCUNE page de l'admin n'écrit, chacune avec sa raison. Une clé
 * ajoutée à la whitelist demain doit rejoindre l'inventaire ou cette liste : sinon ce test rougit.
 */
const SANS_PAGE: Record<string, string> = {
  features: 'clé RÉELLE gardée dans la whitelist (Q-02) ; plus aucun écran ne la poste (garde featuresEcritureCheminCablage)',
  share_menu: 'legacy, jamais réécrite ni supprimée (shim de lecture de share_config)',
  kpi_placement: 'clé RÉELLE ; les écrans postent la clé logique kpi_placement_surface, path-scopée',
  // Story `backlog-sommaire-5-ecriture-layout-par-monde` (AC10).
  layout_config: 'clé RÉELLE ; les écrans postent la clé logique `layout_config_monde`, path-scopée',
}

/**
 * Un panneau PARTAGÉ par deux pages et paramétré par la surface : chacune de ses écritures relève
 * de la page qui l'appelle avec la bonne surface (prouvé par ses tests unitaires,
 * `_graphiques/__tests__`). Le contrôle de doublon les ignore ; celui d'oubli les compte.
 */
const PANNEAUX_PARAMETRES = new Set([path.join('app', 'admin', '_graphiques', 'StatistiquesPanel.tsx')])

/**
 * Clés écrites par une ACTION SERVEUR (formulaire), hors `useAdminConfig`, et les pages qui les
 * portent. ⚠️ `admin_auth` est le MOT DE PASSE, pas un réglage : trois portes légitimes, la
 * rotation obligatoire, le changement depuis Sécurité et la réinitialisation par l'opérateur.
 */
const ACTIONS_SERVEUR: Record<string, readonly string[]> = {
  admin_auth: ['/admin/securite', '/admin/change-password', '/admin/operator/reset-password'],
  site_access: ['/admin/securite'],
}

// ─── Le code ─────────────────────────────────────────────────────────────────

function lire(f: string): string {
  return stripComments(fs.readFileSync(f, 'utf8'))
}

/** Résout un import vers un fichier de `app/admin` ou `components/admin`, ou `null` (hors périmètre). */
function resoudre(depuis: string, spec: string): string | null {
  let base: string | null = null
  if (spec.startsWith('.')) base = path.resolve(path.dirname(depuis), spec)
  else if (spec.startsWith('@/app/admin') || spec.startsWith('@/components/admin')) base = path.join(SRC, spec.slice(2))
  if (!base) return null
  for (const cand of [base, `${base}.tsx`, `${base}.ts`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand
  }
  return null
}

/** La page `page.tsx` d'une route, et tous les fichiers qu'elle importe (transitivement) dans l'admin. */
function fermeture(route: string): string[] {
  const depart = path.join(ADMIN, route.replace(/^\/admin\/?/, ''), 'page.tsx')
  const vus = new Set<string>()
  const pile = [depart]
  while (pile.length) {
    const f = pile.pop()!
    if (vus.has(f)) continue
    vus.add(f)
    for (const m of lire(f).matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      const cible = resoudre(f, m[1])
      if (cible) pile.push(cible)
    }
  }
  return [...vus]
}

/** Les clés que ce source POSTE : littéral d'appel d'écriture, entrée de lot, constante castée. */
export function clesPostees(source: string): Set<string> {
  const out = new Set<string>()
  // `save(`, `handleSave(`… (le motif du rideau C), et `saveAdminSection(` des actions serveur ;
  // jamais un setter d'état (`setSaveStatus('saved')`) ni `isSaving(`.
  for (const m of source.matchAll(/\b[A-Za-z]*[Ss]ave(?:AdminSection)?\(\s*'([a-z_]+)'/g)) out.add(m[1])
  for (const m of source.matchAll(/\{\s*key:\s*'([a-z_]+)'(?:\s+as\s+AdminConfigKey)?\s*,\s*data\b/g)) out.add(m[1])
  // Story backlog-admin-10 : une clé chargée dans le BROUILLON (`useAdminDraft`) est postée sous ce
  // nom par la barre d'enregistrement. La clé du brouillon est toujours la clé postée.
  for (const m of source.matchAll(/\bcharger\(\s*'([a-z_]+)'/g)) out.add(m[1])
  // Constante castée (`const K = 'features_territoire' as AdminConfigKey`) puis postée par `save(K`.
  for (const m of source.matchAll(/const\s+(\w+)\s*=\s*'([a-z_]+)'\s+as\s+AdminConfigKey/g)) {
    if (new RegExp(`\\bsave\\(\\s*${m[1]}\\b`).test(source)) out.add(m[2])
  }
  // La constante exportée de `kpiPlacement.ts`, castée localement (patron de `StatistiquesPanel`).
  if (/=\s*KPI_PLACEMENT_SURFACE_API_KEY\s+as\s+AdminConfigKey/.test(source) && /\bsave\(\s*KPI_PLACEMENT_API_KEY\b/.test(source)) {
    out.add('kpi_placement_surface')
  }
  // Story `backlog-sommaire-14a` : la constante de `layoutConfig.ts`, castée localement, puis chargée
  // dans le brouillon sous ce nom (la barre la poste sous ce nom).
  const castLayout = /const\s+(\w+)\s*=\s*LAYOUT_CONFIG_MONDE_API_KEY\s+as\s+AdminConfigKey/.exec(source)
  if (castLayout && new RegExp(`\\bcharger\\(\\s*${castLayout[1]}\\b`).test(source)) out.add(LAYOUT_CONFIG_MONDE_API_KEY)
  return out
}

/** Les clés que la page écrit : sa fermeture, panneaux paramétrés compris ou non. */
function ecritesPar(route: string, avecPanneauxParametres: boolean): Set<string> {
  const out = new Set<string>()
  for (const f of fermeture(route)) {
    if (!avecPanneauxParametres && PANNEAUX_PARAMETRES.has(path.relative(SRC, f))) continue
    for (const k of clesPostees(lire(f))) out.add(k)
  }
  return out
}

/** Toutes les pages de l'admin (mêmes règles de découverte que `sandboxPagesAdmin.bas3.test.ts`). */
function pagesAdmin(dir = ADMIN, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__') continue
      pagesAdmin(p, out)
    } else if (e.name === 'page.tsx') {
      const rel = path.relative(ADMIN, path.dirname(p)).split(path.sep).filter(Boolean)
      out.push(['/admin', ...rel].join('/'))
    }
  }
  return out
}

// ─── Les contrôles ───────────────────────────────────────────────────────────

describe('backlog-admin-14a / AC13 — chaque réglage a exactement une page', () => {
  it('chaque réglage de l’inventaire est déclaré UNE fois', () => {
    const vus = INVENTAIRE.map((r) => r.reglage)
    expect(vus.filter((r, i) => vus.indexOf(r) !== i)).toEqual([])
  })

  it('⛔ OUBLI — toute clé écrivable par l’API a sa page, ou une raison de ne pas en avoir', () => {
    const couvertes = new Set([...INVENTAIRE.map((r) => r.cle), ...Object.keys(ACTIONS_SERVEUR)])
    const ecrivables = [...ALLOWED_API_KEYS, ...CLES_LOGIQUES_ECRITURE]
    const orphelines = ecrivables.filter((k) => !couvertes.has(k) && !(k in SANS_PAGE))
    expect(
      orphelines,
      'Ces clés sont écrivables par l’API mais aucune page de l’admin ne les règle :\n  ' +
        orphelines.join('\n  ') +
        '\n→ les ranger dans `INVENTAIRE` (avec leur page), ou les déclarer dans `SANS_PAGE` avec la raison.',
    ).toEqual([])
  })

  it('⛔ OUBLI — chaque page écrit RÉELLEMENT ce que l’inventaire lui attribue', () => {
    const manquants = INVENTAIRE.filter((r) => !ecritesPar(r.page, true).has(r.cle)).map(
      (r) => `${r.page} : ${r.reglage} (clé ${r.cle})`,
    )
    expect(manquants, 'Réglages déclarés mais jamais postés par leur page :\n  ' + manquants.join('\n  ')).toEqual([])
  })

  it('⛔ DOUBLON — aucune page n’écrit une clé que l’inventaire ne lui attribue pas', () => {
    const fautes: string[] = []
    for (const route of pagesAdmin()) {
      const declarees = new Set([
        ...INVENTAIRE.filter((r) => r.page === route).map((r) => r.cle),
        ...Object.entries(ACTIONS_SERVEUR).filter(([, pages]) => pages.includes(route)).map(([cle]) => cle),
      ])
      for (const k of ecritesPar(route, false)) {
        if (!declarees.has(k)) fautes.push(`${route} écrit ${k}`)
      }
    }
    expect(
      fautes,
      'Écritures hors inventaire (un second écrivain efface l’autre, toast vert) :\n  ' + fautes.join('\n  '),
    ).toEqual([])
  })

  it('les clés écrites par action serveur le sont bien depuis leur page', () => {
    // `site_access` : `saveAdminSection('site_access', …)`, dans `actions.ts` de Sécurité.
    const securite = fermeture('/admin/securite').map(lire).join('\n')
    expect(securite, '/admin/securite n’écrit plus site_access').toMatch(/saveAdminSection\(\s*'site_access'/)
    // `admin_auth` : les trois portes passent par le module d'écriture unique, qui révoque les
    // sessions à chaque changement. Une écriture directe laisserait les sessions en cours ouvertes.
    for (const route of ACTIONS_SERVEUR.admin_auth) {
      const code = fermeture(route).map(lire).join('\n')
      expect(code, `${route} n’écrit plus le mot de passe`).toMatch(/\becrireMotDePasseAdmin\(/)
      expect(code, `${route} écrit admin_auth hors du module unique`).not.toMatch(/saveAdminSection\(\s*'admin_auth'/)
    }
    expect(lire(path.join(SRC, 'lib', 'sessionAdminEcriture.ts'))).toMatch(/saveAdminSection\(\s*'admin_auth'/)
  })

  it('les pages de l’inventaire existent toutes', () => {
    const pages = new Set(pagesAdmin())
    expect([...new Set(INVENTAIRE.map((r) => r.page))].filter((p) => !pages.has(p))).toEqual([])
  })
})

describe('backlog-admin-14a / AC7 — les feuilles de `features_territoire`, partagées sans doublon', () => {
  /** Les feuilles que chaque page met dans son fragment `features_territoire`. */
  const PARTAGE: Record<string, readonly string[]> = {
    '/admin/territoires/boutons-et-filtres': CLES_FEATURES_BOUTONS,
    '/admin/fiches': ['show_incomplete_year'],
    '/admin/territoires/graphiques': ['show_header_kpis'],
  }

  it('les trois parts couvrent EXACTEMENT les clés du schéma strict du serveur, sans recouvrement', () => {
    const toutes = Object.values(PARTAGE).flat()
    expect(new Set(toutes).size, 'une feuille est réglée sur deux pages').toBe(toutes.length)
    expect([...toutes].sort()).toEqual(Object.keys(territoireFeatureOverridesSchema.shape).sort())
  })

  it('chaque page poste bien SA part (le fragment littéral la porte)', () => {
    const fichiers: Record<string, string> = {
      '/admin/fiches': path.join(ADMIN, 'fiches', 'PresentationFichesPanel.tsx'),
      '/admin/territoires/graphiques': path.join(ADMIN, '_graphiques', 'StatistiquesPanel.tsx'),
    }
    for (const [route, f] of Object.entries(fichiers)) {
      for (const feuille of PARTAGE[route]) {
        expect(lire(f), `${route} ne poste plus ${feuille}`).toMatch(new RegExp(`\\{\\s*${feuille}\\s*:`))
      }
    }
  })

  it('seuls les trois panneaux de ces pages postent `features_territoire`', () => {
    // Par FICHIER, pas par page : le panneau des graphiques est partagé avec « Espèces ›
    // Graphiques », où il ne poste jamais ce réglage (surface fiche, prouvé par ses tests).
    const tous = (dir: string, acc: string[] = []): string[] => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) { if (e.name !== '__tests__') tous(p, acc) } else if (/\.tsx?$/.test(e.name)) acc.push(p)
      }
      return acc
    }
    const ecrivains = [...tous(ADMIN), ...tous(path.join(SRC, 'components', 'admin'))]
      .filter((f) => clesPostees(lire(f)).has('features_territoire'))
      .map((f) => path.relative(SRC, f))
      .sort()
    expect(ecrivains).toEqual([
      path.join('app', 'admin', '_graphiques', 'StatistiquesPanel.tsx'),
      path.join('app', 'admin', 'fiches', 'PresentationFichesPanel.tsx'),
      path.join('app', 'admin', 'territoires', 'boutons-et-filtres', 'BoutonsEtFiltresPanel.tsx'),
    ].sort())
  })
})

describe('contrôles anti-tautologie', () => {
  it('la détection voit les quatre formes d’écriture, et pas `isSaving`', () => {
    expect([...clesPostees("await save('theme', t)")]).toEqual(['theme'])
    expect([...clesPostees("onClick={() => handleSave('logo', logo)}")]).toEqual(['logo'])
    expect([...clesPostees("await saveMany([{ key: 'filters_config', data: x }])")]).toEqual(['filters_config'])
    expect([...clesPostees("charger('share_config', valeur, version)")]).toEqual(['share_config'])
    expect([...clesPostees("const K = 'features_territoire' as AdminConfigKey\nawait save(K, f)")]).toEqual(['features_territoire'])
    expect([...clesPostees("disabled={isSaving('theme')}")]).toEqual([])
    expect([...clesPostees("setSaveStatus('saved')")]).toEqual([])
    expect([...clesPostees("await saveAdminSection('site_access', x)")]).toEqual(['site_access'])
    // Story backlog-sommaire-14a : la constante du layout, castée puis chargée au brouillon.
    expect([...clesPostees('const L = LAYOUT_CONFIG_MONDE_API_KEY as AdminConfigKey\ncharger(L, monde, jeton)')]).toEqual(['layout_config_monde'])
    expect([...clesPostees('const L = LAYOUT_CONFIG_MONDE_API_KEY as AdminConfigKey')]).toEqual([])
  })

  it('la fermeture d’une page suit ses imports jusqu’au panneau qui écrit', () => {
    const f = fermeture('/admin/especes').map((x) => path.relative(SRC, x))
    expect(f).toContain(path.join('app', 'admin', 'especes', 'PageEspecesPanel.tsx'))
    expect(f).toContain(path.join('app', 'admin', 'especes', 'ArbreVivantComposer.tsx'))
  })

  it('l’inventaire couvre bien des pages et des clés (anti-vide)', () => {
    expect(INVENTAIRE.length).toBeGreaterThanOrEqual(35)
    expect(pagesAdmin().length).toBeGreaterThanOrEqual(20)
  })
})
