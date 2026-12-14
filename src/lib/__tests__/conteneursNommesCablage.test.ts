// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-8` (AC1, AC11) : GARDE STATIQUE des requêtes de conteneur et de la forme
 * compacte des chiffres clés du bandeau latéral.
 *
 * ⚠️ **Le mode d'échec est muet.** Une requête de conteneur ANONYME (`@container`, lue par `@md:`)
 * vise l'ancêtre conteneur le plus proche : posée demain sur une carte du bandeau latéral, elle
 * capterait en silence les variantes de ses descendants, et une variante `@md:` écrite dans la tête
 * se mettrait à lire la carte au lieu du bandeau latéral. La règle du dépôt : un conteneur qui sert
 * à une mise en page de page est NOMMÉ (`@container/bandeau`), et ses variantes le nomment
 * (`@max-md/bandeau:`). jsdom ne lit aucune classe : seule une garde de source le voit.
 *
 * ⚠️ Même raison pour la prop `dansLeBandeauLateral` : un site du flux ou de la comparaison qui la
 * passerait mettrait la grille compacte dans le DOM de toutes les pages, sans rien casser de
 * visible à 1280 px (aucun conteneur `bandeau` hors du bandeau latéral), mais en doublant les
 * textes pour les lecteurs d'écran.
 *
 * Story `backlog-bandeau-9` (AC1, AC9, D9-7) : le nom `colonne`, posé sur la colonne des graphiques
 * du bandeau latéral et lu par la règle `@container colonne` de `globals.css`, jamais par une
 * variante. Ce conteneur est le premier posé autour de TOUS les graphiques de la page : une variante
 * anonyme (`@md:`, `@2xl:`, `@max-5xl:`…) ajoutée demain dans une carte sans son propre `@container`
 * se mesurerait en silence sur la colonne. D'où (f) : tout fichier qui porte une variante anonyme
 * pose aussi son `@container` anonyme, sauf la liste nommée et motivée.
 *
 * Un quatrième `@container` anonyme demande d'amender (c) avec son motif écrit.
 *
 * Les commentaires sont retirés par le découpage partagé (`src/test/stripComments`) : une docstring
 * qui cite `@md:` pour l'interdire ne compte pas.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import { KPI_VARIANT } from '@/components/kpi/KpiCard'

const RACINE = path.resolve(__dirname, '../../..')
const SRC = path.join(RACINE, 'src')

function fichiers(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiers(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

const relatif = (p: string) => path.relative(RACINE, p).split(path.sep).join('/')
const CODE = new Map(fichiers(SRC).map((p) => [relatif(p), stripComments(fs.readFileSync(p, 'utf8'))]))
const lire = (rel: string) => {
  const code = CODE.get(rel)
  if (code === undefined) throw new Error(`fichier introuvable : ${rel}`)
  return code
}

/** Les fichiers où une variante `/bandeau` est admise (liste fermée d'AC11). */
const VARIANTES_BANDEAU_ADMISES = [
  'src/components/kpi/ChiffresCompacts.tsx',
  'src/components/dashboards/KpiCards.tsx',
  'src/components/fiche-taxon/sections/EspeceKpiCards.tsx',
  'src/components/TerritoireKpiBandeau.tsx',
  'src/components/share/ui/ScopeSegmented.tsx',
  'src/components/navigation/MiseEnPageLaterale.tsx',
]

/** Les trois `@container` anonymes d'avant la story, chacun consommé par ses descendants proches. */
const CONTENEURS_ANONYMES = [
  'src/components/ListePatrimoniale.tsx',
  'src/components/choropleth/AnalyseActionsRow.tsx',
  'src/components/especes/CadreTaxonInline.tsx',
]

/** Les fichiers de la tête du bandeau latéral touchés par la story : aucune variante anonyme. */
const TETE_DU_BANDEAU = [
  'src/components/kpi/ChiffresCompacts.tsx',
  'src/components/dashboards/KpiCards.tsx',
  'src/components/fiche-taxon/sections/EspeceKpiCards.tsx',
  'src/components/fiche-taxon/FicheKpiSurface.tsx',
  'src/components/TerritoireKpiBandeau.tsx',
  'src/components/EncartDiffusionTerritoire.tsx',
  'src/components/share/ui/ScopeSegmented.tsx',
  'src/components/navigation/MiseEnPageLaterale.tsx',
]

/**
 * Les fichiers qui portent une variante anonyme SANS poser leur `@container` : le conteneur est posé
 * par un ancêtre connu, hors de la colonne des graphiques. Chaque entrée dit lequel.
 */
const VARIANTES_ANONYMES_SANS_CONTENEUR: Record<string, string> = {
  // Le `@2xl:` du variant `'cadre'` lit le `@container` de `CadreTaxonInline` (accueil Espèces) ;
  // le variant `'fiche'`, monté dans les pages, n'en porte aucune (garde (d)).
  'src/components/kpi/KpiCard.tsx': 'src/components/especes/CadreTaxonInline.tsx',
}

const DECLARATION_BANDEAU = /@container\/bandeau\b/g
const DECLARATION_COLONNE = /@container\/colonne\b/g
const VARIANTE_COLONNE = /@(?:max-|min-)?(?:[a-z0-9]+|\[[^\]]+\])\/colonne:/
const VARIANTE_BANDEAU = /@(?:max-|min-)?[a-z0-9]+\/bandeau:/
/** `@container` sans nom : ni `/nom`, ni un autre caractère d'identifiant derrière. */
const CONTENEUR_ANONYME = /(?<![\w-])@container(?![\w/-])/
/** Une variante de conteneur sans nom : `@md:`, `@max-5xl:`, `@min-[20rem]:`… */
const VARIANTE_ANONYME = /(?<![\w/-])@(?:max-|min-)?(?:[a-z0-9]+|\[[^\]]+\]):/

/** Les fichiers qui portent une variante anonyme sans poser de `@container` anonyme, triés. */
function variantesOrphelines(code: ReadonlyMap<string, string>): string[] {
  return [...code].filter(([, c]) => VARIANTE_ANONYME.test(c) && !CONTENEUR_ANONYME.test(c)).map(([f]) => f).sort()
}

describe('Conteneurs nommés (backlog-bandeau-8, AC11 ; backlog-bandeau-9, AC1, AC9)', () => {
  it('(a) `@container/bandeau` est déclaré une seule fois, sur le défileur, préfixé `lg:`', () => {
    const sites = [...CODE].flatMap(([f, code]) => [...code.matchAll(DECLARATION_BANDEAU)].map((m) => ({ f, avant: code.slice(Math.max(0, m.index! - 3), m.index) })))
    expect(sites).toEqual([{ f: 'src/components/navigation/MiseEnPageLaterale.tsx', avant: 'lg:' }])
    const defileur = lire('src/components/navigation/MiseEnPageLaterale.tsx').match(/data-bandeau-lateral-defilement[\s\S]*?className="([^"]+)"/)
    expect(defileur?.[1].split(' ')).toContain('lg:@container/bandeau')
  })

  it('(b) les variantes `/bandeau` ne vivent que dans la liste fermée', () => {
    const hors = [...CODE].filter(([f, code]) => VARIANTE_BANDEAU.test(code) && !VARIANTES_BANDEAU_ADMISES.includes(f)).map(([f]) => f)
    expect(hors).toEqual([])
  })

  it('(c) les `@container` anonymes sont exactement les trois d’avant la story', () => {
    const anonymes = [...CODE].filter(([, code]) => CONTENEUR_ANONYME.test(code)).map(([f]) => f).sort()
    expect(anonymes).toEqual([...CONTENEURS_ANONYMES].sort())
  })

  it('(d) aucune variante de conteneur anonyme dans les fichiers de la tête du bandeau latéral', () => {
    const fautifs = TETE_DU_BANDEAU.filter((f) => VARIANTE_ANONYME.test(lire(f)))
    expect(fautifs).toEqual([])
    // La carte de chiffre clé est montée dans le bandeau latéral sous le variant `'fiche'` : son
    // `@2xl:` est celui du variant `'cadre'` (`CadreTaxonInline`), jamais du `'fiche'`.
    expect(Object.values(KPI_VARIANT.fiche).filter((v) => typeof v === 'string' && v.includes('@'))).toEqual([])
  })

  it('(e) `@container/colonne` est déclaré une seule fois, sur la colonne des graphiques, préfixé `lg:` (backlog-bandeau-9, AC1)', () => {
    const sites = [...CODE].flatMap(([f, code]) => [...code.matchAll(DECLARATION_COLONNE)].map((m) => ({ f, avant: code.slice(Math.max(0, m.index! - 3), m.index) })))
    expect(sites).toEqual([{ f: 'src/components/navigation/MiseEnPageLaterale.tsx', avant: 'lg:' }])
    const colonne = lire('src/components/navigation/MiseEnPageLaterale.tsx').match(/data-une-colonne[\s\S]*?className="([^"]+)"/)
    expect(colonne?.[1].split(' ')).toContain('lg:@container/colonne')
    // Lu par la règle de `globals.css`, jamais par une variante.
    expect([...CODE].filter(([, code]) => VARIANTE_COLONNE.test(code)).map(([f]) => f)).toEqual([])
  })

  it('(f) toute variante anonyme a son `@container` dans le même fichier, sauf la liste nommée (backlog-bandeau-9, AC9)', () => {
    expect(variantesOrphelines(CODE)).toEqual(Object.keys(VARIANTES_ANONYMES_SANS_CONTENEUR).sort())
    for (const [f, conteneur] of Object.entries(VARIANTES_ANONYMES_SANS_CONTENEUR)) {
      expect(VARIANTE_ANONYME.test(lire(f)), `${f} n'a plus de variante anonyme : le retirer de la liste`).toBe(true)
      expect(CONTENEUR_ANONYME.test(lire(conteneur)), `${conteneur} ne pose plus le conteneur de ${f}`).toBe(true)
    }
  })

  it('(f) la garde mord et épargne (témoins)', () => {
    const cas = (code: string) => variantesOrphelines(new Map([['src/X.tsx', stripComments(code)]]))
    expect(cas('<div className="@md:flex-row">')).toEqual(['src/X.tsx'])
    expect(cas('<div className="@max-5xl:sticky">')).toEqual(['src/X.tsx'])
    expect(cas('<div className="@container"><p className="@md:flex-row" /></div>')).toEqual([])
    expect(cas('<div className="@md/colonne:flex-row">')).toEqual([])
    expect(cas('// une variante `@md:` citée en commentaire\nconst a = 1')).toEqual([])
    expect(VARIANTE_COLONNE.test("'@md/colonne:flex'")).toBe(true)
    expect(VARIANTE_COLONNE.test("'lg:@container/colonne'")).toBe(false)
  })

  it('les motifs mordent (témoins)', () => {
    expect(VARIANTE_ANONYME.test("className='@md:flex'")).toBe(true)
    expect(VARIANTE_ANONYME.test("className='@max-5xl:hidden'")).toBe(true)
    expect(VARIANTE_ANONYME.test("className='@max-md/bandeau:hidden'")).toBe(false)
    expect(CONTENEUR_ANONYME.test("className='@container flex'")).toBe(true)
    expect(CONTENEUR_ANONYME.test("className='lg:@container/bandeau'")).toBe(false)
    expect(VARIANTE_BANDEAU.test("'hidden @max-md/bandeau:grid'")).toBe(true)
  })
})

describe('La prop `dansLeBandeauLateral` : trois sites, et eux seuls (AC1)', () => {
  const occurrences = (code: string, motif: string) => code.split(motif).length - 1

  it('la page territoire la passe une fois, dans `sousLaTete`', () => {
    const code = lire('src/app/territoire/[type]/[code]/TerritoirePageClient.tsx')
    expect(occurrences(code, 'dansLeBandeauLateral')).toBe(1)
    const sousLaTete = code.slice(code.indexOf('sousLaTete={'), code.indexOf('outils={'))
    expect(sousLaTete).toContain('<TerritoireKpiBandeau codeZone={code} dansLeBandeauLateral />')
  })

  it.each([
    'src/components/fiche-taxon/FicheEspeceExplorable.tsx',
    'src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx',
  ])('%s la tire de `bandeauLateral`, dans `renderKpiEpingle` seulement', (f) => {
    const code = lire(f)
    expect(occurrences(code, 'dansLeBandeauLateral')).toBe(1)
    const rendu = code.slice(code.indexOf('function renderKpiEpingle'), code.indexOf('function renderKpiEpingle') + 600)
    expect(rendu).toContain('dansLeBandeauLateral={!!bandeauLateral}')
  })

  it.each([
    'src/components/ZoneDashboards.tsx',
    'src/app/territoire/[type]/[code]/comparaison/ComparisonStatsGrid.tsx',
    'src/components/fiche-taxon/FicheCrossFilterBinding.tsx',
    'src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx',
    'src/components/especes/CadreTaxonInline.tsx',
  ])('%s ne la passe jamais (flux, comparaison, cadre de /especes)', (f) => {
    expect(lire(f)).not.toContain('dansLeBandeauLateral')
  })

  it.each([
    'src/components/kpi/ChiffresCompacts.tsx',
    'src/components/dashboards/KpiCards.tsx',
    'src/components/fiche-taxon/sections/EspeceKpiCards.tsx',
    'src/components/fiche-taxon/FicheKpiSurface.tsx',
    'src/components/TerritoireKpiBandeau.tsx',
  ])('%s ne lit pas la disposition (AC4 de bandeau-5)', (f) => {
    expect(lire(f)).not.toMatch(/disposition|useGabarit|useLayout/)
  })
})
