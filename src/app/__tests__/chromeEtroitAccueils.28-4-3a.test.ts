// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.3a (D6/D7/D10) — CLIQUET DE CLASSES sur le chrome des deux accueils en
 * gabarits étroits. Analyse statique de source, pas de rendu.
 *
 * ── Pourquoi un cliquet STATIQUE alors qu'une spec E2E mesure déjà en Chromium ──
 * Parce que **deux des sondes de mutation de la story n'ont PAS rougi en E2E**, et que
 * l'honnêteté de cette liste vaut plus que sa longueur (mesuré le 2026-09-06) :
 *
 *   1. `min-h-11` retiré de la rangée KPI ⇒ **les deux tests E2E restent verts**. Le contenu
 *      naturel de la rangée mesure ~44 px de toute façon (le bouton du tiroir porte `p-3` et
 *      une icône de 20 px). La classe n'est donc pas ce qui produit la hauteur AUJOURD'HUI :
 *      elle est ce qui la GARANTIT quand le contenu changera — un libellé traduit, un
 *      placeholder `—` qui devient `12 345`, une icône de 24 px. C'est précisément le cas
 *      que `BreadcrumbTaxonomique.tsx:31-41` a mesuré : 4 px de variation ⇒ `usePanZoom`
 *      re-fitte ⇒ le zoom du visiteur passe de `scale(8)` à `scale(1)`.
 *   2. `h-10` retiré de la barre de sélection ⇒ **idem, deux tests verts**. Pour la même
 *      raison, doublée d'une seconde : ce que `h-10` protège est un cas que le harnais E2E
 *      ne peut PAS produire — `RepresentationSwitch` rend `null` quand le tenant n'expose
 *      qu'une représentation (`available.length < 2`), et le bouton « i » disparaît quand
 *      `showApropos` vaut `false`. Une barre dont la hauteur serait la somme de ses
 *      occupants changerait donc de hauteur **d'un tenant à l'autre**, et sur celui qui a
 *      les deux, **au premier réglage admin**. Aucun viewport ne rend ce cas visible.
 *
 * ⛔ Ne pas lire ces deux verts comme « la classe est inutile ». Une garde qui ne peut pas
 * rougir sur le produit d'aujourd'hui et qui protège le produit de demain est exactement ce
 * qu'un cliquet de classes est fait pour tenir — et c'est le seul endroit où la RAISON de
 * chaque classe est écrite à côté d'elle.
 *
 * ── Story backlog-mobile-1-accueils-deux-cadres (2026-09-30) — mise à jour CONSCIENTE ──
 * La rangée KPI (`AccueilKpiRow`) et la barre de sélection `h-10` de `/especes` ne sont plus des
 * cadres séparés : elles sont devenues les lignes 2 et 3 de l'en-tête étroit, porté par
 * `AxeBanner variant="mobile"` (décision M1 du porteur : deux cadres par accueil). Les sondes
 * n°1 et n°2 ci-dessous gardent donc leur RAISON, et changent de cible : la hauteur fixe est
 * vérifiée sur les lignes de l'en-tête. Le rideau `max-sm:` accepte désormais une valve NOMMÉE
 * par ligne, `d6-bis: <élément>`, pour les seules exceptions de la liste fermée D6-bis de
 * l'epic 28 ; tout autre `max-sm:` reste le piège F6.
 *
 * ⚠️ jsdom n'applique aucun CSS et ce fichier ne rend rien : il ne prouve QUE le câblage.
 * La preuve géométrique (ratios, invariance à la sélection, zéro débordement) vit dans
 * `e2e/mobile/budget-hauteur-accueils-28-4-3a.spec.ts`. Même partition que
 * `HomePageClient.rangeeKpi.28-1-1.test.tsx`, dont ce fichier reprend le rôle après la
 * disparition de la rangée à trois cartes.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { stripComments } from '@/test/stripComments'

const lire = (rel: string) =>
  stripComments(readFileSync(resolve(process.cwd(), rel), 'utf-8'))

const brut = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf-8')

const TERRITOIRE = lire('src/app/HomePageClient.tsx')
const ESPECE = lire('src/app/especes/EspecesPageClient.tsx')
const BANNIERE = lire('src/components/layout/AxeBanner.tsx')
const TITRE = lire('src/components/layout/TitreEtroit.tsx')

/** L'en-tête étroit = la fonction `EnTeteEtroit` d'`AxeBanner` (le variant `desktop` est avant). */
const EN_TETE_ETROIT = BANNIERE.slice(BANNIERE.indexOf('function EnTeteEtroit'))

/**
 * Story backlog-mobile-1 — la LISTE FERMÉE des valves `d6-bis:` (D6-bis, docs/conventions/variation-par-gabarit.md). Une valve
 * dont le nom n'est pas ici est refusée : c'est la condition 3 de D6-bis (« une nouvelle
 * exception ajoute une ligne, et cette ligne passe en revue ») rendue exécutable.
 */
const VALVES_D6_BIS = {
  'compteurs-accueils': 'Compteurs d’observations et d’espèces des accueils · petit · sr-only',
  'fil-ariane-accueil-espece': 'Fil d’Ariane de l’accueil Espèce · petit · replié en « ‹ parent »',
} as const

const M_VALVE = /d6-bis: ([\w-]+)/

/** Lignes de CODE (commentaires blanchis, numérotation conservée) qui portent un `max-sm:`. */
function lignesMaxSm(rel: string): { n: number; brute: string }[] {
  const brute = brut(rel).split('\n')
  return stripComments(brut(rel))
    .split('\n')
    .map((code, i) => ({ code, n: i + 1, brute: brute[i] }))
    .filter(l => /max-sm:/.test(l.code))
}

const ACCUEILS = [
  { nom: 'HomePageClient (/territoires)', source: TERRITOIRE },
  { nom: 'EspecesPageClient (/especes)', source: ESPECE },
] as const

describe('28-4.3a · le chrome des accueils étroits ne reprend pas ce qu’il a rendu', () => {
  it('les deux accueils montent le MÊME en-tête étroit, jamais une copie locale', () => {
    for (const { nom, source } of ACCUEILS) {
      expect(
        /<AxeBanner\s+variant="mobile"[\s\S]*?cellulesKpi=[\s\S]*?declencheur=/.test(source),
        `${nom} doit passer ses compteurs et le déclencheur de son tiroir à \`AxeBanner ` +
          'variant="mobile"`. L’en-tête est PARTAGÉ (backlog-mobile-1, D2) : deux copies ' +
          'divergeraient au premier correctif — c’est ce que 28-1.1 et 28-1.2 ont vécu, deux ' +
          'blocs de 30 lignes presque identiques, un `ml-auto` d’écart.',
      ).toBe(true)
      expect(
        source.includes('<AccueilKpiRow'),
        `${nom} monte encore \`AccueilKpiRow\` : la rangée KPI n’est plus un cadre séparé ` +
          '(décision M1 du porteur, deux cadres par accueil).',
      ).toBe(false)
      expect(
        /flex flex-wrap gap-4/.test(source),
        `${nom} porte encore la rangée à trois cartes de 28-1.1/28-1.2.`,
      ).toBe(false)
    }
  })

  it('sonde n°1 — chaque ligne de l’en-tête étroit porte sa hauteur FIXE (`h-11`, `h-11`, `h-10`)', () => {
    // ⛔ `h-*` FIXE, jamais `min-h-*` — corrigé en revue adverse le 2026-09-07 sur la rangée KPI :
    // un `min-height` empêche de RÉTRÉCIR, jamais de GRANDIR. ⚠️ Lookarounds et non `\b` : dans
    // `min-h-11`, le caractère avant `h` est un `-`.
    const lignes = EN_TETE_ETROIT.match(/className="(h-1[01]) flex items-center gap-[23]"/g) ?? []
    expect(
      lignes.map(l => l.match(/h-1[01]/)![0]),
      'sonde n°1 : sans ces classes, la hauteur de l’en-tête suit son CONTENU — `—` qui devient ' +
        '`12 345` à chaque tap côté espèce, un libellé traduit, un bouton qu’un tenant n’a pas. ' +
        '4 px de variation annulent un zoom ×8 sur les 7 représentations (26-11sexies).',
    ).toEqual(['h-11', 'h-11', 'h-10'])
    expect(/(?<![\w-])min-h-/.test(EN_TETE_ETROIT), 'un plancher ne borne que le sens sans danger').toBe(false)
  })

  it('sonde n°2 — la card de l’en-tête annule le padding de `.modern-card` et ne clippe RIEN', () => {
    expect(
      EN_TETE_ETROIT.includes('"modern-card shadow-xl p-0"'),
      '`.modern-card` porte DEUX paliers de padding (1rem sous 640, 1.5rem au-delà) : sans `p-0`, ' +
        'l’en-tête mesurerait 16 px de plus à 768 qu’à 390.',
    ).toBe(true)
    // ⛔ **RÉGRESSION MESURÉE, puis réparée — 2026-09-07.** La barre de sélection avait été livrée
    // avec un `overflow-hidden` : `RepresentationSwitch` ouvre son panneau en `absolute top-full
    // right-0 … w-64` depuis sa racine `relative`, qui vit désormais dans la ligne 3 de cet
    // en-tête. Mesuré à 390 px : panneau de **378,6 px** rogné par un ancêtre de **40 px**. RIEN
    // ne rougissait (`collectOverflowers` ne voit pas un clip). D'où cette garde, sur la CAUSE.
    expect(
      /overflow-hidden/.test(EN_TETE_ETROIT),
      'l’en-tête étroit a retrouvé un `overflow-hidden`. Il clippe le panneau du sélecteur de ' +
        'représentation (378,6 px dans 40), le badge du déclencheur et les anneaux de focus.',
    ).toBe(false)
  })

  it('`/especes` passe sa ligne de contexte à l’en-tête ; la barre `h-10` séparée n’existe plus', () => {
    expect(ESPECE.includes('ligneContexte={'), 'D9 : fil, « i », représentation et partage dans l’en-tête').toBe(true)
    expect(
      /modern-card[^"']*\bh-10\b/.test(ESPECE),
      'une `.modern-card` `h-10` est revenue dans le shell espèce : c’est la barre de sélection en ' +
        'cadre séparé, que M1 (deux cadres) a fondue dans l’en-tête.',
    ).toBe(false)
    expect(TERRITOIRE.includes('ligneContexte='), 'le territoire n’a pas de ligne 3').toBe(false)
  })

  it('AUCUNE variante `max-sm:` dans le chrome étroit, SAUF les exceptions D6-bis valvées (D7)', () => {
    // ⚠️ `AxeBanner` est dans le balayage depuis la revue adverse du 2026-09-07 : il est monté par
    // les DEUX branches étroites. `BreadcrumbTaxonomique` y entre avec backlog-mobile-1 : il n'est
    // monté que dans la ligne 3 de l'en-tête étroit de `/especes`, et il porte une exception.
    const FICHIERS = [
      'src/app/HomePageClient.tsx',
      'src/app/especes/EspecesPageClient.tsx',
      'src/components/layout/AxeBanner.tsx',
      'src/components/layout/TitreEtroit.tsx',
      'src/components/especes/BreadcrumbTaxonomique.tsx',
    ]
    const fautes: string[] = []
    for (const rel of FICHIERS) {
      for (const { n, brute } of lignesMaxSm(rel)) {
        const valve = brute.match(M_VALVE)?.[1]
        if (!valve || !(valve in VALVES_D6_BIS)) fautes.push(`${rel}:${n} → ${brute.trim()}`)
      }
    }
    expect(
      fautes,
      `${fautes.length} variante(s) \`max-sm:\` sans valve D6-bis valide :\n  ${fautes.join('\n  ')}\n` +
        '  La branche étroite (`flex lg:hidden`) couvre PETIT **ET** MOYEN, et `max-sm:` ne ' +
        's’applique plus au-dessus de 639 px, alors que l’AC de ratio est exigé à 768. C’est le ' +
        'piège F6 de 28-4.3a : une story verte à 390 et rouge à 768.\n' +
        '  ⚠️ Seules les exceptions de la LISTE FERMÉE D6-bis (docs/conventions/variation-par-gabarit.md) passent, chacune ' +
        'valvée sur sa ligne (`/* d6-bis: <élément> */`) avec un nom de `VALVES_D6_BIS`. Une ' +
        'nouvelle exception ajoute d’abord une ligne à cette liste, qui passe en revue.',
    ).toEqual([])
  })

  it('TÉMOIN — chaque valve D6-bis est EMPLOYÉE, et le rideau mord sur une ligne non valvée', () => {
    // Anti-tautologie, dans les deux sens : une valve de la liste que plus aucune ligne n'emploie
    // est une exception morte (à retirer de la liste de l'epic) ; et un rideau qui ne rougirait
    // pas sur une ligne fautive ne prouverait rien.
    const employees = new Set<string>()
    for (const rel of [
      'src/components/layout/AxeBanner.tsx',
      'src/components/especes/BreadcrumbTaxonomique.tsx',
    ]) {
      for (const { brute } of lignesMaxSm(rel)) {
        const v = brute.match(M_VALVE)?.[1]
        if (v) employees.add(v)
      }
    }
    expect([...employees].sort()).toEqual(Object.keys(VALVES_D6_BIS).sort())
    const fautive = '  <div className="p-3 max-sm:p-2">'
    expect(/max-sm:/.test(fautive) && !M_VALVE.test(fautive)).toBe(true)
    expect(M_VALVE.test(fautive + ' /* d6-bis: compteurs-accueils */')).toBe(true)
  })

  it('le titre étroit : deux lignes au plus, coupé AU MOT, titre entier pour les AT ; pas de sous-titre', () => {
    // backlog-mobile-1 (D5) remplace le `line-clamp-1` de 28-4.3a : à 390 il ne restait que
    // ~125 px au titre à côté du logo et du rail empilé, d'où « Observatoir… ». La coupure est
    // faite par `tronquerAuMot` (pure) ; `line-clamp-2` n'est qu'un filet avant hydratation.
    expect(EN_TETE_ETROIT.includes('<TitreEtroit title={title} />')).toBe(true)
    expect(TITRE.includes('tronquerAuMot(title, tient)'), 'la coupure passe par la règle pure').toBe(true)
    expect(
      /<span className="sr-only">\{title\}<\/span>/.test(TITRE),
      'le titre ENTIER reste dans le `<h1>` pour les technologies d’assistance (D1 d’`AxeBanner`)',
    ).toBe(true)
    expect(TITRE.includes('aria-hidden="true"'), 'le texte coupé est masqué aux AT').toBe(true)
    expect(/line-clamp-1/.test(EN_TETE_ETROIT + TITRE), 'le `line-clamp-1` de 28-4.3a est revenu').toBe(false)
    expect(
      /subtitle/.test(EN_TETE_ETROIT),
      'le sous-titre est rendu par le seul variant `desktop`. En petit et moyen gabarit, il ' +
        'n’est rendu nulle part : décision du porteur, story backlog-mobile-10 (D1), inscrite à ' +
        'la liste fermée D6-bis (docs/conventions/variation-par-gabarit.md).',
    ).toBe(false)
    // backlog-mobile-10 (D1, D2) — mise à jour CONSCIENTE. Cette garde prouvait que le
    // sous-titre et la ligne `provenance` étaient DÉPLACÉS dans le tiroir (28-4.3a, AC4bis ;
    // backlog-mobile-1, D10), puis repliés derrière un (i) (backlog-mobile-2, D5). Le gate visuel
    // a refusé le (i) : ils quittent le gabarit étroit, et l'exception est inscrite à la liste
    // fermée D6-bis. La preuve devient une preuve d'ABSENCE, sur la portion de source du tiroir
    // à partir de son `id` (celui-là même que porte l'`aria-controls` du hamburger) : un retour
    // du (i), ou un sous-titre recollé dans le tiroir, rouvrirait une décision tranchée.
    const TIROIRS = [
      {
        nom: 'HomePageClient (/territoires)',
        source: TERRITOIRE,
        ancre: 'id="mobile-menu-panel"',
        expression: 'sousTitreTerritoire',
      },
      {
        nom: 'EspecesPageClient (/especes)',
        source: ESPECE,
        ancre: 'id="especes-mobile-drawer"',
        expression: 'seoConfigEspece.subtitle',
      },
    ] as const
    for (const { nom, source, ancre, expression } of TIROIRS) {
      const debut = source.indexOf(ancre)
      // Sans ce garde-fou, un `id` renommé rendrait l'absence triviale : `slice(-1)` ne garde
      // que le dernier caractère, où rien n'est jamais trouvé.
      expect(
        debut,
        `${nom} : l'ancre \`${ancre}\` est introuvable. Le tiroir a changé d'identifiant, ` +
          "or c'est cet `id` que référence l'`aria-controls` du hamburger : le contrat du tiroir " +
          'a bougé avec lui. Cette garde ne mesure alors plus rien.',
      ).toBeGreaterThanOrEqual(0)
      const tiroir = source.slice(debut)
      expect(
        tiroir.includes(expression),
        `${nom} : le sous-titre du tenant (\`${expression}\`) est revenu dans le tiroir. ` +
          'backlog-mobile-10 (D1) l’en a retiré pour rendre sa place à la liste.',
      ).toBe(false)
      expect(tiroir.includes('<ProvenanceLigne'), `${nom} : la ligne \`provenance\` est revenue dans le tiroir (backlog-mobile-10, D2).`).toBe(false)
      expect(tiroir.includes('<InfosTiroir'), `${nom} : le (i) « À propos des données » est revenu.`).toBe(false)
    }
  })

  it('le bouton du tiroir garde `p-3` et `min-w-[60px]` sur les deux accueils (D6)', () => {
    for (const { nom, source } of ACCUEILS) {
      expect(
        source.includes('min-w-[60px]'),
        `${nom} : le \`min-w-[60px]\` du bouton a disparu. 28-1.1 a établi qu'il est INERTE ` +
          'aux largeurs visées (M15) — et qu’à `p-2` il DEVIENDRAIT contraignant. Le ' +
          'retirer, ou réduire le `p-3` qui le rend inerte, rend faux en silence un fait que ' +
          'le prochain lecteur croira encore vrai, pour 4 px.',
      ).toBe(true)
      expect(source.includes('p-3 min-w-[60px]')).toBe(true)
    }
  })
})
