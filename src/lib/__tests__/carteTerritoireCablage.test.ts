// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-carte-mailles-territoire` (B12b) — **GARDE STATIQUE de la chaîne `?map=`**
 * et du câblage de la carte de mailles du territoire.
 *
 * ## ⛔ Pourquoi une garde STATIQUE, et pas des tests de rendu
 *
 * La chaîne fait **cinq maillons** : la page serveur lit `?map=`, le passe au loader, qui le
 * passe au client, qui le passe à `ZoneDashboards`, qui le passe à `MapChartCard`, qui le passe à
 * `ObsMap`. **Chacun se coupe sans un bruit** : la carte retombe alors sur le défaut de son type
 * de territoire, c'est-à-dire sur le comportement normal de **100 % des visites sans paramètre**.
 * Rien ne casse, rien ne rougit, et `?map=` devient simplement inerte.
 *
 * ⚠️ C'est exactement le mode d'échec que `sectionsConfigCablage` (remplacée par
 * `sommaireActifCablage`, story backlog-sommaire-11a) a été écrite pour couvrir — et
 * celui que la revue adverse de S6 a mesuré : retirer un binding laissait **674 tests verts sur
 * 49 fichiers** et rendait trois réglages inertes.
 *
 * ## Ce qu'elle NE prouve pas
 *
 * ⛔ Elle ne prouve pas que la carte RÉAGIT : c'est le rôle de `ObsMap.mode.test.tsx`. Les deux
 * dispositifs sont complémentaires — celui-ci voit un maillon coupé, l'autre voit un
 * comportement faux, et **aucun des deux ne voit ce que l'autre voit**.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')

function lire(...segments: string[]): string {
  return stripComments(fs.readFileSync(path.join(SRC, ...segments), 'utf8'))
}

const PAGE = ['app', 'territoire', '[type]', '[code]', 'page.tsx']
const CLIENT = ['app', 'territoire', '[type]', '[code]', 'TerritoirePageClient.tsx']
const ZONE = ['components', 'ZoneDashboards.tsx']
const CARTE = ['components', 'ObsMap.tsx']

describe('Maillon 1 — la page SERVEUR lit `?map=`', () => {
  const src = lire(...PAGE)

  it('déclare `searchParams` (elle n’en avait AUCUN avant cette story)', () => {
    expect(src).toMatch(/searchParams/)
  })

  it('⛔ passe par la WHITELIST, jamais par une coercition', () => {
    // Un lien forgé ne doit pas pouvoir rapprocher sa valeur d'un mode : une valeur inconnue
    // retombe sur le défaut du produit.
    expect(src).toMatch(/parseUrlMapTerritoire\(/)
  })

  it('⛔ lit le paramètre côté SERVEUR, jamais par `useSearchParams`', () => {
    // ⚠️ Patron de la fiche : lire l'URL côté client ferait basculer l'arbre de cette page en
    // rendu client pour un paramètre que le serveur connaît déjà.
    expect(src).not.toMatch(/useSearchParams/)
  })

  it('transmet le résultat', () => {
    expect(src).toMatch(/urlMap=\{urlMap\}/)
  })
})

describe('Maillons 2 à 4 — la prop traverse sans se perdre', () => {
  it('le client la reçoit et la transmet à `ZoneDashboards`', () => {
    const src = lire(...CLIENT)
    expect(src).toMatch(/urlMap/)
    expect(src).toMatch(/<ZoneDashboards[^>]*urlMap=\{urlMap\}/s)
  })

  it('`ZoneDashboards` la reçoit et la transmet jusqu’à `ObsMap`', () => {
    const src = lire(...ZONE)
    expect(src).toMatch(/urlMap/)
    expect(src).toMatch(/<MapChartCard[^>]*urlMap=\{urlMap\}/s)
    expect(src).toMatch(/<ObsMap[^>]*urlMap=\{urlMap\}/s)
  })
})

describe('Maillon 5 — `ObsMap` honore le paramètre ET le défaut', () => {
  const src = lire(...CARTE)

  it('initialise son mode par `urlMap ?? carteTerritoireDefaut(type)`', () => {
    // ⛔ L'ordre compte : le VISITEUR passe devant le produit. L'inverse rendrait `?map=` inerte
    // sur les trois types servis en répartition, c'est-à-dire là où il sert de levier de
    // démonstration.
    expect(src).toMatch(/urlMap \?\? carteTerritoireDefaut\(type\)/)
  })

  it('⛔ ne déclare AUCUN défaut en littéral — il vient du module dédié', () => {
    // La garde `carteFicheDefautCablage.test.ts` l'interdit déjà pour tout `src/**` ; on le
    // constate ici aussi, parce que c'est dans CE fichier que la tentation est la plus forte.
    expect(src).toMatch(/carteTerritoireDefaut/)
  })

  it('re-synchronise quand l’URL change sous ses pieds (plein écran, retour arrière)', () => {
    // ⚠️ L'ADRESSE, jamais la prop : la prop servie ne bouge plus après une bascule (2026-10-16).
    expect(src).toMatch(/const actuelle = mapDeLAdresse\(\)\s+if \(actuelle && actuelle !== mode\) setMode\(actuelle\)/)
    expect(src).not.toMatch(/if \(urlMap && urlMap !== mode\) setMode\(urlMap\)/)
  })

  it('ÉCRIT l’URL, y compris quand le mode est le défaut', () => {
    // ⚠️ Taire le défaut dans l'URL recréerait l'ambiguïté que B10 a retirée côté fiche (AC08),
    // à l'envers : une URL sans paramètre serait indiscernable d'une URL tapée à la main.
    expect(src).toMatch(/params\.set\('map', mode\)/)
    expect(src).toMatch(/window\.history\.replaceState\(null, /)
  })

  it('⛔ n’écrit JAMAIS par le routeur : il ramenait la page en haut à chaque bascule', () => {
    // Next 15.5 sert une navigation qui ne change que la recherche par sa branche de prefetch
    // « aliasé », qui perd `scroll: false` (reproduit en prod le 2026-10-16). jsdom ne défile
    // pas : cette garde est le seul verrou contre le retour du défaut.
    expect(src).not.toMatch(/router\.(replace|push)\(/)
    expect(src).not.toMatch(/useRouter/)
    // `window.history.state` porte `__NA`, que Next laisse passer sans mettre son URL à jour.
    expect(src).not.toMatch(/replaceState\(window\.history\.state/)
  })
})

describe('AC05 — le gate de CHARGEMENT, qui est la raison d’être de la story', () => {
  const src = lire(...CARTE)

  it('`useObsMapData` est appelé avec un gate sur le mode', () => {
    // ⛔ Sans ce troisième argument, la route `points` serait appelée même en répartition : la
    // story n'aurait alors rien accéléré, et **rien ne le dirait** — la carte serait juste, les
    // octets seraient les mêmes, et la campagne rendrait 0 %.
    expect(src).toMatch(/useObsMapData\(type, code, mode === 'points'\)/)
  })

  it('le chargement des mailles est gaté SYMÉTRIQUEMENT', () => {
    expect(src).toMatch(/enabled: mode === 'mailles'/)
  })

  it('les deux gates portent sur le MÊME état, jamais sur deux conditions recopiées', () => {
    // ⚠️ Deux conditions recopiées ne donnent pas « presque le même rendu » : elles donnent deux
    // requêtes, ou zéro. Précédent mesuré : `kpiBandeauEpingle` (« trois bandeaux, ou zéro »).
    const gates = src.match(/mode === '(points|mailles)'/g) ?? []
    expect(gates.length).toBeGreaterThanOrEqual(2)
    expect(src).not.toMatch(/useObsMapData\([^)]*!== 'mailles'/)
  })
})

describe('Le SQL de la carte n’est PAS dans la route (il est mesurable)', () => {
  it('la route délègue au builder partagé avec le script de mesure', () => {
    // ⛔ « Une requête recopiée à la main dans un script de mesure mesure le script, pas le
    // produit. » La route délègue à un builder que la mesure importe aussi : les chiffres du
    // relevé portent sur ce qui est servi.
    const route = lire('app', 'api', 'territoires', 'mailles', 'route.ts')
    expect(route).toMatch(/buildTerritoireMaillesSql\(/)
    expect(route).not.toMatch(/SELECT mz\.area_code/)
  })
})

describe('AC16 — la légende et l’échelle sont PARTAGÉES, pas recopiées', () => {
  it('les deux cartes importent le même module d’échelle', () => {
    expect(lire(...CARTE)).toMatch(/from '\.\.\/lib\/carteMaillesEchelle'/)
    expect(lire('components', 'fiche-taxon', 'sections', 'EspeceMap.tsx')).toMatch(
      /from '@\/lib\/carteMaillesEchelle'/,
    )
  })

  it('les deux cartes montent le même composant de légende', () => {
    expect(lire(...CARTE)).toMatch(/<MaillesLegende/)
    expect(lire('components', 'fiche-taxon', 'sections', 'EspeceMap.tsx')).toMatch(/<MaillesLegende/)
  })

  it('⛔ aucune des deux ne garde une copie du calcul d’échelle', () => {
    // C'est le défork du 2026-06-30 appliqué d'avance : deux exemplaires divergeraient au premier
    // correctif, et la revue adverse de B10 en a laissé quatre dans ce calcul.
    for (const f of [
      path.join(SRC, ...CARTE),
      path.join(SRC, 'components', 'fiche-taxon', 'sections', 'EspeceMap.tsx'),
    ]) {
      const src = stripComments(fs.readFileSync(f, 'utf8'))
      expect(src, `${f} redéclare le calcul d'échelle`).not.toMatch(/function computeChoroplethScale/)
      expect(src, `${f} redéclare l'expression de couleur`).not.toMatch(
        /function buildFillColorExpression/,
      )
    }
  })

  it('⛔ la taille de grille n’est plus un littéral dans le panneau au clic (AC17)', () => {
    const tooltip = stripComments(
      fs.readFileSync(path.join(SRC, 'components', 'carte', 'ObsPointTooltip.tsx'), 'utf8'),
    )
    // ⚠️ La garde de B13' cherche les CODES (`'M10'`), pas la prose « 10 km » : elle ne pouvait
    // pas voir ce littéral, et une bascule de grille aurait laissé ce panneau annoncer une taille
    // qui n'est plus celle qu'on sert.
    expect(tooltip).not.toMatch(/Maille 10 km/)
    expect(tooltip).toMatch(/LIBELLE_MAILLE_SERVIE/)
  })
})
