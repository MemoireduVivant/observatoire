// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.7 — les deux tables d'espèces que 28-3.6 ne couvre pas :
 * `ListePatrimoniale` (fiche territoire) et `TaxonEspecesTable` (fiche taxon supra).
 *
 * ## ⛔ Pourquoi le critère du cadrage ne pouvait PAS être repris tel quel
 *
 * L'Epic prescrivait « 0 coupable à 390 » via `collectOverflowers`. **Cette mesure était
 * DÉJÀ VERTE avant la story**, sur une table qui débordait de 101 px : l'exemption **E1**
 * de la fixture (`overflow.ts:160-185`) écarte tout descendant d'un ancêtre dont
 * `overflowX ∈ {auto, scroll}` ET `scrollWidth > clientWidth` — c'est-à-dire exactement la
 * forme de ces deux tables, et c'est son CONTRAT, pas son défaut (R6 : « les conteneurs à
 * défilement horizontal identifiés structurellement » sont exemptés).
 *
 * ⇒ Le critère POSITIF est ici le **scroller lui-même** (`scrollWidth <= clientWidth`), et
 * `collectOverflowers` est conservé comme **AC négatif** (AC8) : il prouve qu'on n'a pas
 * réparé un débordement de conteneur en créant un débordement de page. Les deux mesures
 * sont complémentaires, jamais redondantes — ⛔ retirer l'`overflow-x-auto` pour faire
 * passer la première ferait rougir la seconde, et c'est la preuve qu'elles se tiennent.
 *
 * ⛔ Ne PAS prendre `document.documentElement.scrollWidth` comme critère principal : il
 * valait déjà 390 sur le défaut (même famille de piège, raison écrite dans `overflow.ts:26-31`).
 *
 * ## Les chiffres de départ, mesurés le 2026-09-06 sur cette fixture exacte
 *
 * | Surface | 360 | 390 | 412 |
 * |---|---|---|---|
 * | `ListePatrimoniale`, scroller | **381 / 280** | **381 / 310** | **381 / 332** |
 *
 * Fiche taxon à 390 px, avant la story : **0** `<th>` visible, **0** contrôle de tri
 * atteignable, `<label>` « Patrimoniales seulement » haut de **20 px** (input 16 × 16).
 * Ces trois chiffres sont recopiés dans les messages d'échec : une garde s'écrit avec son
 * compteur, sinon personne ne sait de quoi elle est le cliquet.
 *
 * ## ⚠️ La cible est 280 px, pas 310
 *
 * Le viewport Android de référence du rituel de l'Epic est **360 px**, où le conteneur
 * mesure 280. Un remède calibré sur 390 laisserait le défaut entier sur l'appareil le plus
 * étroit du rituel — d'où les trois largeurs, jamais la seule 390.
 *
 * ## Le rideau qui empêche cette spec d'être verte et vide
 *
 * Les cartes de stats du territoire sont montées **paresseusement** (fait mesuré par la
 * spec jumelle 28-3.6 : au chargement, le seam contient un `div.relative` VIDE et zéro
 * `<th>`). Une mesure prise sans défilement lirait donc une carte vide : **0 coupable,
 * vert, et faux**. D'où le `scrollIntoViewIfNeeded` avant chaque relevé, et des rideaux qui
 * **échouent** — ils ne `skip` pas — quand le seam est absent, quand la table n'a pas ses
 * en-têtes, ou quand aucune ligne n'est rendue.
 *
 * ## Contraintes du harnais, apprises et non re-découvrables
 *
 * - ⛔ **`collectOverflowers` est appelé NU.** Le rideau R4 d'`overflowDetecteurCablage.test.ts`
 *   n'autorise un second argument qu'à `detecteur-debordement.spec.ts`, et il rougit dans
 *   `npm run test`. ⛔ Ne pas ajouter ce fichier à `APPELANTS_AVEC_OPTIONS`.
 * - ⚠️ **`mockTerritoireAPIs` est importé STATIQUEMENT et appelé en premier.**
 *   `mockTerritoireWithSpecies` en fait un `await import(...)` **dynamique**, qui échoue sous
 *   le loader Playwright (`SyntaxError: Unexpected token 'export'`) si le module n'a pas déjà
 *   été chargé. L'import statique est ce qui le charge ; l'appel explicite est ce qui le rend
 *   lisible. Les routes enregistrées EN DERNIER gagnent, donc l'ordre est sans effet de bord.
 * - ⚠️ **La protection ne passe PAS par `mockTerritoireWithSpecies`** : ce helper écrit
 *   `statuts: []` en dur, et sans un statut de regroupement `Protection` aucune ligne n'est
 *   protégée — l'AC2 serait alors vide de sens. On ré-enregistre donc `/api/territoires/statuts`
 *   APRÈS lui, plutôt que d'élargir une fixture partagée pour une story d'écran.
 * - ⚠️ **Un seul `goto` par surface**, puis `setViewportSize()` : le budget CI de l'étape
 *   mobile est un plafond DUR de 90 s pour tout le projet, et il sort le job en erreur sans
 *   qu'aucun test n'ait rougi.
 * - ⚠️ **`.modern-card` anime `all 0.4s` et la suite ne pose PAS le mouvement
 *   réduit** (item `28-1.1-D`). Toute géométrie lue juste après un `setViewportSize` est
 *   lue à mi-transition — et le pire est qu'elle est alors fausse ET stable d'un run à
 *   l'autre. D'où `attendreStabilite`, qui exige des relevés IDENTIQUES et **échoue** sur
 *   non-convergence (jamais un repli silencieux sur le dernier relevé).
 *
 * ## Ce qui ne ferait PAS cesser d'exécuter ce fichier
 *
 * Le `--grep-invert` de la CI n'est passé qu'à l'étape `--project=chromium` : l'étape mobile
 * lance `--project=mobile` sans aucun filtre de titre. Les titres restent sans accents par
 * convention du répertoire, ce qui est une raison suffisante en soi. Les deux portes réelles
 * sont le `testMatch` du projet (`e2e/mobile/`) et le budget de 90 s.
 */
import { test, expect, type Page, type Route } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'
// ⚠️ Import STATIQUE obligatoire — voir l'en-tête.
import { mockTerritoireAPIs } from '../helpers/mock-api'
import { memeChemin } from '../helpers/memeChemin'
import {
  withFicheBypass,
  mockTerritoireWithSpecies,
  mockTaxonClientAPIs,
  type SpeciesSeed,
} from '../fiches-especes/fixtures'

/**
 * ⚠️ Plafond calibré sur la SOMME des attentes, jamais sur la plus longue (précédent :
 * `routes-visiteur.spec.ts`). Le serveur E2E est un `npm run dev` : la première visite de
 * chacune de ces deux routes y paie la compilation webpack de tout son arbre. Ce plafond ne
 * rend rien plus lent, il ne s'applique qu'aux échecs.
 *
 * ⚠️ Porté de 150 s à 210 s en revue adverse : le timeout d'un test **englobe ses hooks**,
 * et le `beforeEach` de la fiche taxon peut à lui seul attendre 120 s (voir sa note). À
 * 150 s, le corps du test n'aurait plus eu que 30 s : l'échec aurait changé de place sans
 * changer de cause.
 */
test.describe.configure({ timeout: 210_000 })

/** Les trois largeurs du gabarit `petit`. 360 est celle du rituel Android, et la plus dure. */
const LARGEURS_PETIT = [360, 390, 412] as const

/** Le grand gabarit — repère de l'AC2 (aucune ligne perdue) et de l'AC6 (un seul état de tri). */
const LARGEUR_GRANDE = 1280

const TYPE = 'com'
const CODE = '80021'

/**
 * ⛔ **`data-stat-key`, jamais `data-section`.** Les deux vivent sur le même `<div>`
 * (`TerritoirePageClient.tsx`) et ne disent pas la même chose : `data-stat-key` est le seam
 * de test de la story 8-9, propre à CETTE stat ; `data-section` est l'ancre de sommaire
 * posée par 28-3.0, **partagée par toutes les cartes de sa section**. S'en servir ici
 * élargirait silencieusement le périmètre de la garde à des cartes voisines.
 */
const SEAM_PATRIMONIALE = '[data-stat-key="listePatrimoniale"]'

/** Ancre HTML de la section espèces de la fiche taxon (`backlog-statuts-s4`, AC10). */
const SEAM_TAXON = '#especes-du-taxon'

const TAXO_MAMMIFERE = {
  regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia',
  ordre: 'Carnivora', famille: 'Mustelidae', group1: 'Mammifères', group2: 'Mammifères',
} as const
const ANCETRES = { regne: 183716, phylum: 185694, classe: 186206, ordre: 186212, famille: 186215 }

/**
 * Trois espèces à noms RÉELS et longs — c'est le point (b) du fait mesuré par 28-3.6 : une
 * fixture à noms courts ne reproduit pas le débordement, et un AC calibré dessus figerait un
 * volume de données au lieu de mesurer une mise en page.
 *
 * ⚠️ **Le Rougequeue est le protégé, et ce n'est pas un détail** : le tri par défaut est la
 * sévérité UICN (`CR < EN < VU < NT`), donc c'est lui qui occupe la PREMIÈRE ligne — celle
 * sur laquelle porte l'AC2. Protéger la Loutre (VU, deuxième) rendrait l'assertion de
 * protection vraie ailleurs que là où l'AC la demande.
 */
const CD_REF_PROTEGE = 4040
const SEEDS: SpeciesSeed[] = [
  {
    cdRef: 4040, nomVern: 'Rougequeue à front blanc', nomScientifique: 'Phoenicurus phoenicurus',
    taxo: { ...TAXO_MAMMIFERE, classe: 'Aves', group1: 'Oiseaux', group2: 'Oiseaux' },
    cdRefAncetres: ANCETRES, nbObs: 512, anObs: 2024, lrCode: 'EN',
  },
  {
    cdRef: 60630, nomVern: "Loutre d'Europe", nomScientifique: 'Lutra lutra',
    taxo: TAXO_MAMMIFERE, cdRefAncetres: ANCETRES, nbObs: 1240, anObs: 2023, lrCode: 'VU',
  },
  {
    cdRef: 60295, nomVern: 'Grand Rhinolophe', nomScientifique: 'Rhinolophus ferrumequinum',
    taxo: { ...TAXO_MAMMIFERE, ordre: 'Chiroptera', famille: 'Rhinolophidae' },
    cdRefAncetres: ANCETRES, nbObs: 87, anObs: 2022, lrCode: 'NT',
  },
  /**
   * ⚠️ **La quatrième espèce n'est PAS décorative, et son absence rendait l'AC7 impossible à
   * satisfaire** (mesuré le 2026-09-06) : avec trois seeds toutes patrimoniales, le filtre
   * « Patrimoniales seulement » ne pouvait retirer AUCUNE carte, et l'assertion accusait le
   * contrôle d'être inerte alors qu'il basculait correctement. `LC` n'appartient ni à
   * `PATRIMONIAL_LR_CODES` (territoire) ni à `PATRIMONIAL_LR` (fiche taxon), et l'espèce
   * n'est pas protégée : elle est donc HORS de la liste patrimoniale du territoire (qui en
   * rend 3) et DANS la liste du taxon (qui en rend 4, dont 3 patrimoniales).
   */
  {
    cdRef: 4257, nomVern: 'Merle noir', nomScientifique: 'Turdus merula',
    taxo: { ...TAXO_MAMMIFERE, classe: 'Aves', group1: 'Oiseaux', group2: 'Oiseaux' },
    cdRefAncetres: ANCETRES, nbObs: 3100, anObs: 2024, lrCode: 'LC',
  },
]

/** Combien des `SEEDS` franchissent le membership patrimonial du TERRITOIRE (LR patrimoniale OU protégée). */
const NB_PATRIMONIALES = SEEDS.filter((s) => s.lrCode !== 'LC').length

interface Scroller {
  readonly scrollWidth: number
  readonly clientWidth: number
  readonly nbThs: number
  readonly nbLignes: number
}

/**
 * Géométrie du scroller de `ListePatrimoniale`, relevée sur **état STABLE**.
 *
 * ⛔ Relevés identiques, jamais un `waitForTimeout` calibré sur une durée : la
 * non-convergence est un ÉCHEC explicite. Voir l'en-tête (`.modern-card` / `reducedMotion`).
 */
async function scrollerStable(page: Page): Promise<Scroller> {
  const lire = () =>
    page.evaluate((seam) => {
      const carte = document.querySelector(seam)
      if (!carte) return null
      const sc = carte.querySelector('.overflow-x-auto')
      if (!sc) return null
      return {
        scrollWidth: sc.scrollWidth,
        clientWidth: sc.clientWidth,
        nbThs: carte.querySelectorAll('thead th').length,
        nbLignes: carte.querySelectorAll('tbody tr').length,
      }
    }, SEAM_PATRIMONIALE)

  // ⛔ `null` (table pas encore montée) n'est JAMAIS un relevé « stable » : le compter
  // ferait sortir la boucle après 300 ms sur une carte vide, et l'échec accuserait alors la
  // composition des stats alors que la cause est le montage paresseux. Mesuré le 2026-09-06 :
  // deux des trois tests territoire échouaient ainsi, de façon INTERMITTENTE.
  let precedent = JSON.stringify(await lire())
  let identiques = 1
  for (let i = 0; i < 60 && identiques < 3; i++) {
    await page.waitForTimeout(100)
    const courant = JSON.stringify(await lire())
    identiques = courant !== 'null' && courant === precedent ? identiques + 1 : 1
    precedent = courant
  }
  // ⛔ **L'ordre de ces deux `expect` est le diagnostic lui-même, et il était INVERSÉ.**
  // `'null'` (table pas encore montée) ne peut jamais incrémenter `identiques` — c'est voulu,
  // voir ci-dessus. Conséquence : quand le seam est réellement ABSENT, `identiques` reste à 1
  // et c'est le test de STABILITÉ qui échouait le premier, avec un message accusant
  // l'animation `.modern-card`. Le message ci-dessous, écrit précisément pour ce cas, était
  // donc INATTEIGNABLE : du code mort au pire endroit possible, celui qui doit expliquer un
  // échec. Relevé en revue adverse de 28-3.7. On teste donc la PRÉSENCE d'abord, la
  // convergence ensuite — une absence n'est pas une instabilité.
  const mesure = JSON.parse(precedent) as Scroller | null
  expect(
    mesure,
    `le seam ${SEAM_PATRIMONIALE} (ou son conteneur \`.overflow-x-auto\`) est ABSENT. ⛔ Ce n’est ` +
      'PAS une raison de skipper : une garde de largeur qui ne trouve pas sa table passe au vert ' +
      'sans rien avoir mesuré. Causes probables, dans l’ordre : la carte n’est pas entrée dans le ' +
      'viewport (les cartes de stats sont montées paresseusement — d’où le `scrollIntoViewIfNeeded`), ' +
      'ou la composition des stats servie par la base locale ne contient pas `listePatrimoniale` ' +
      '(d’où le `?stats=` de l’URL).',
  ).not.toBeNull()

  expect(
    identiques,
    'la géométrie du scroller ne s’est pas stabilisée en 6 s (60 relevés à 100 ms). ⛔ Ne PAS ' +
      'desserrer ce seuil pour faire taire l’échec : une mesure prise à mi-transition est FAUSSE ' +
      'ET STABLE d’un run à l’autre, donc gravable dans un AC sans que rien ne le dise. Chercher ' +
      'plutôt ce qui bouge encore (`.modern-card` anime `all 0.4s` et la suite ne pose pas le ' +
      'mouvement réduit, item `28-1.1-D`).',
  ).toBeGreaterThanOrEqual(3)

  return mesure!
}

/** Amène la carte dans le viewport (montage paresseux) puis relève sa géométrie stable. */
async function mesurerPatrimoniale(page: Page, largeur: number): Promise<Scroller> {
  await page.setViewportSize({ width: largeur, height: 844 })
  await page.locator(SEAM_PATRIMONIALE).first().scrollIntoViewIfNeeded()
  // Le seam existe AVANT sa table : `scrollIntoViewIfNeeded` rend la main dès que la carte
  // est visible, alors qu'elle ne contient encore qu'un `div.relative` vide.
  await page
    .locator(`${SEAM_PATRIMONIALE} .overflow-x-auto table tbody tr`)
    .first()
    .waitFor({ state: 'attached', timeout: 30_000 })
  return scrollerStable(page)
}

/** Les noms vernaculaires rendus, dans l'ordre du tableau — le témoin de tout re-tri. */
function nomsPatrimoniale(page: Page): Promise<string[]> {
  return page.evaluate((seam) =>
    Array.from(document.querySelectorAll(`${seam} tbody tr > td:first-child`)).map((td) =>
      (td.childNodes[0]?.textContent ?? '').trim(),
    ),
  SEAM_PATRIMONIALE)
}

// ─────────────────────────────────────────────────────────────────────────────
// ListePatrimoniale — fiche territoire
// ─────────────────────────────────────────────────────────────────────────────

test.describe('28-3.7 liste patrimoniale mobile', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    await mockTerritoireWithSpecies(page, TYPE, CODE, SEEDS)
    // ⚠️ APRÈS `mockTerritoireWithSpecies`, qui écrit `statuts: []` en dur (voir l'en-tête).
    const fulfill = (route: Route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          listesRouges: SEEDS.map((s) => ({
            'CD NOM (lists!rouges)': String(s.cdRef),
            'Code Statut': s.lrCode!, 'Label Statut': s.lrCode!,
            'Lb Adm Tr': 'France', 'Lb Type Statut': 'LR France',
          })),
          statuts: [{
            'CD NOM (statuts)': String(CD_REF_PROTEGE),
            'CD TYPE STATUT (statuts)': 'PN', 'CODE STATUT (statuts)': 'PN',
            'LABEL STATUT (statuts)': 'Protection nationale',
            'LB TYPE STATUT (statuts)': 'PN',
            // La seule définition correcte de « protégé » côté territoire (story 20-5) :
            // le regroupement `v_bdc_status`, jamais un préfixe de code.
            'REGROUPEMENT TYPE (statuts)': 'Protection',
          }],
        }),
      })
    // ⛔ B2 — `memeChemin` et non `===` : les call-sites portent leur barre finale depuis la
    // story, et un matcher strict cesserait d'intercepter SANS RIEN DIRE (la requête partirait
    // vers une API absente en E2E, et cette spec rougirait sur une table vide).
    await page.route((u) => memeChemin(u, '/api/territoires/statuts'), fulfill)

    // `?stats=` restaure explicitement la composition : sans lui, `visibleStats` est écrasé
    // par la configuration admin de la base locale, et la carte peut ne pas être rendue du tout.
    await page.goto(`/territoire/${TYPE}/${CODE}?stats=listePatrimoniale`)
    await page.waitForLoadState('domcontentloaded')
  })

  test('AC1 AC8 le tableau tient dans son conteneur a 360 390 et 412', async ({ page }) => {
    if (await skipIfAccessGateActive(page)) return

    for (const largeur of LARGEURS_PETIT) {
      const m = await mesurerPatrimoniale(page, largeur)

      expect(
        m.nbThs,
        `à ${largeur} px, le tableau patrimonial n’a rendu que ${m.nbThs} en-tête(s). ⛔ Une garde ` +
          'de largeur qui mesure une carte vide est verte et fausse : la carte est montée ' +
          'paresseusement, elle doit avoir été amenée dans le viewport.',
      ).toBeGreaterThanOrEqual(6)
      expect(m.nbLignes, `à ${largeur} px, aucune ligne patrimoniale rendue`).toBe(NB_PATRIMONIALES)

      // AC1 — le critère POSITIF. Point de départ mesuré le 2026-09-06 : 381 px de contenu
      // pour 280 (360 px), 310 (390 px) et 332 (412 px) disponibles.
      expect(
        m.scrollWidth,
        `à ${largeur} px, le conteneur \`.overflow-x-auto\` de la liste patrimoniale déborde : ` +
          `${m.scrollWidth} px de contenu pour ${m.clientWidth} px disponibles, soit ` +
          `${m.scrollWidth - m.clientWidth} px que le visiteur doit faire glisser pour voir la ` +
          'colonne suivante. Départ mesuré le 2026-09-06 : 381 / 280 à 360 px, 381 / 310 à 390, ' +
          '381 / 332 à 412. ⛔ Ne PAS retirer l’`overflow-x-auto` pour faire passer cette ' +
          'assertion : il est le filet de R4, et l’AC8 ci-dessous rougirait alors — c’est ' +
          'précisément ce qui prouve que les deux mesures ne sont pas redondantes.',
      ).toBeLessThanOrEqual(m.clientWidth)

      // AC8 — AC NÉGATIF : cette mesure était VERTE avant la story (exemption E1), elle doit
      // le rester. Elle ne prouve pas l'AC1 ; elle prouve qu'on ne l'a pas satisfait en
      // poussant le problème dans la page.
      const coupables = await collectOverflowers(page)
      expect(
        coupables.length,
        formaterCoupables(coupables, `liste patrimoniale à ${largeur} px (AC négatif)`),
      ).toBe(0)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `à ${largeur} px, la PAGE elle-même a pris de la largeur`,
      ).toBe(largeur)
    }
  })

  test('AC2 aucun contenu ne disparait sous 640', async ({ page }) => {
    if (await skipIfAccessGateActive(page)) return

    await mesurerPatrimoniale(page, 390)
    // ⛔ **`innerText`, JAMAIS `textContent`** — et c'est la ligne la plus importante de ce
    // fichier. `textContent` ignore le CSS : il RECOPIE les sous-arbres en `display: none`.
    // Or les colonnes masquées sont toujours en DOM (`hidden sm:table-cell`), donc deux des
    // cinq témoins ci-dessous (« Phoenicurus phoenicurus » et « Oiseaux ») étaient déjà dans
    // la chaîne AVANT que le repli n'existe : supprimer entièrement le bloc de repli de
    // `ListePatrimoniale` laissait cet AC **VERT**. Il ne prouvait donc rien de ce que la
    // story livre — exactement le mode d'échec que F1 nomme et que 28-3.6 avait déjà relevé
    // en revue adverse (« le locator compte les nœuds `display: none` »). Corrigé en revue
    // adverse de 28-3.7 ; mutation vérifiée : sans le repli, deux témoins rougissent.
    // `innerText` est le seul relevé de texte du DOM qui respecte le rendu.
    const premiereLigne = await page.evaluate((seam) => {
      const tr = document.querySelector(`${seam} tbody tr`)
      return tr ? ((tr as HTMLElement).innerText ?? '') : null
    }, SEAM_PATRIMONIALE)

    expect(premiereLigne, 'aucune ligne rendue à 390 px').not.toBeNull()
    const attendus: ReadonlyArray<readonly [string, string]> = [
      ['le nom vernaculaire', 'Rougequeue à front blanc'],
      ['le nom scientifique (colonne masquée sous `sm`, repliée dans la cellule du nom)', 'Phoenicurus phoenicurus'],
      ['le groupe (colonne masquée sous `sm`, repliée dans la cellule du nom)', 'Oiseaux'],
      ['le statut Liste rouge', 'EN'],
      ['l’indication de protection (colonne masquée sous `sm`, repliée dans la cellule du nom)', 'Protégée'],
    ]
    for (const [quoi, texte] of attendus) {
      expect(
        premiereLigne,
        `à 390 px, ${quoi} a disparu de la première ligne. ⛔ Masquer une colonne SANS replier ` +
          'son contenu est une composition dépendante du viewport (D6 de l’Epic 28) : le remède ' +
          'de largeur n’a pas le droit de coûter de l’information.',
      ).toContain(texte)
    }

    // AC négatif du même AC : le témoin ne doit pas être vrai partout par accident.
    const nbProtegees = await page.evaluate((seam) =>
      // `innerText` ici aussi : avec `textContent`, ce compteur verrait le mot dans une ligne
      // dont le repli serait masqué, et le témoin cesserait de discriminer.
      Array.from(document.querySelectorAll(`${seam} tbody tr`))
        .filter((tr) => ((tr as HTMLElement).innerText ?? '').includes('Protégée')).length,
    SEAM_PATRIMONIALE)
    expect(
      nbProtegees,
      'une seule des trois espèces de la fixture porte un statut de regroupement `Protection` : ' +
        'si l’indication apparaît ailleurs, elle ne dit plus rien.',
    ).toBe(1)

    // AC négatif — aucune ligne perdue entre les deux gabarits.
    // ⚠️ **Honnêteté sur ce que cette assertion peut attraper** : `ListePatrimoniale` n'a
    // AUCUNE branche JS dépendante de la largeur (`paginatedRows` est identique aux deux
    // gabarits), donc elle est vraie par construction tant que le remède reste 100 % CSS.
    // Elle est conservée comme cliquet du JOUR où quelqu'un rendra la composition dépendante
    // du viewport — ce que D6 interdit — et non comme preuve du correctif d'aujourd'hui.
    // Relevé en revue adverse : ne pas la relire comme une garde qui mord maintenant.
    const lignesPetit = (await scrollerStable(page)).nbLignes
    await page.setViewportSize({ width: LARGEUR_GRANDE, height: 900 })
    await page.locator(SEAM_PATRIMONIALE).first().scrollIntoViewIfNeeded()
    const lignesGrand = (await scrollerStable(page)).nbLignes
    expect(
      lignesPetit,
      `${lignesPetit} ligne(s) à 390 px contre ${lignesGrand} à ${LARGEUR_GRANDE} : le gabarit ` +
        'mobile a le droit de changer la PRÉSENTATION, jamais le nombre de lignes servies.',
    ).toBe(lignesGrand)
  })

  test('AC3 le tri reste operable au doigt', async ({ page }) => {
    if (await skipIfAccessGateActive(page)) return
    await mesurerPatrimoniale(page, 390)

    const thsTriables = page.locator(`${SEAM_PATRIMONIALE} thead th[aria-sort]:visible`)
    expect(
      await thsTriables.count(),
      'à 390 px, moins de deux en-têtes triables sont VISIBLES. Départ mesuré le 2026-09-06 : ' +
        '3 sur 5 triables (les colonnes Groupe et Dernière année restent masquées sous `sm`, ' +
        'c’est le prix du gabarit). ⚠️ Un inventaire par `grep` compterait les 5 : ces deux-là ' +
        'existent en DOM et sont hors de l’arbre d’accessibilité au téléphone.',
    ).toBeGreaterThanOrEqual(2)

    const entete = page.locator(`${SEAM_PATRIMONIALE} thead th[aria-sort]:visible`).first()
    expect(await entete.getAttribute('aria-sort')).toBe('none')

    const avant = await nomsPatrimoniale(page)
    await entete.tap()
    expect(await entete.getAttribute('aria-sort')).toBe('ascending')
    const croissant = await nomsPatrimoniale(page)

    await entete.tap()
    expect(
      await entete.getAttribute('aria-sort'),
      'un second tap doit inverser le sens — et `aria-sort` est ce qui le DIT : la flèche ' +
        'visuelle est `aria-hidden`.',
    ).toBe('descending')
    const decroissant = await nomsPatrimoniale(page)

    // ⚠️ **Ne PAS comparer `decroissant` à `avant`.** Le tri par défaut est la sévérité UICN
    // (`EN < VU < NT`), qui donne ici Rougequeue · Loutre · Grand Rhinolophe — c'est-à-dire,
    // par pure coïncidence de fixture, EXACTEMENT l'ordre alphabétique DÉCROISSANT. Une
    // assertion écrite ainsi rougissait sur un tri parfaitement fonctionnel (mesuré le
    // 2026-09-06). Le témoin robuste est la paire croissant/décroissant, qui ne peut pas
    // coïncider tant que les noms sont distincts.
    expect(croissant.length, 'des lignes ont disparu pendant le tri').toBe(avant.length)
    expect(
      croissant,
      'l’`aria-sort` est passé à `ascending` mais l’ordre des lignes n’a pas bougé : un attribut ' +
        'qui annonce un tri qui n’a pas lieu est pire que pas d’attribut du tout.',
    ).not.toEqual(avant)
    expect(
      decroissant,
      'le second tap a changé l’`aria-sort` sans inverser l’ordre réellement rendu.',
    ).toEqual([...croissant].reverse())
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// TaxonEspecesTable — fiche taxon supra
// ─────────────────────────────────────────────────────────────────────────────

/**
 * ⚠️ `withFicheBypass` **JETTE** quand `OBS_E2E_BYPASS_SECRET` est absent, il ne skippe pas.
 * Le secret est CI-only (secrets GitHub Actions + `.env.local` optionnel en dev) et ne doit
 * JAMAIS être posé en production. Sans cette porte, une passe locale sans secret ne rend pas
 * un skip lisible mais des échecs qui accusent les mocks.
 */
const RAISON_SKIP_BYPASS =
  'la garde SSR de la fiche taxon exige le cookie signé, et OBS_E2E_BYPASS_SECRET est absent ' +
  'de l’environnement. Le poser dans `.env.local` (dev) — il est fourni par les secrets ' +
  'GitHub Actions en CI, et ne doit JAMAIS être posé en production.'

test.describe('28-3.7 table especes du taxon mobile', () => {
  test.skip(() => !process.env.OBS_E2E_BYPASS_SECRET, RAISON_SKIP_BYPASS)

  test.beforeEach(async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, 'classe', 186206, {
      stats: { nbObs: 4200, nbEspeces: SEEDS.length },
      especes: SEEDS.map((s) => ({
        cdRef: s.cdRef, nomVern: s.nomVern, nomValide: s.nomScientifique,
        group2: s.taxo.group2, nbObs: s.nbObs!, lrCode: s.lrCode,
        protege: s.cdRef === CD_REF_PROTEGE,
      })),
    })
    await page.goto('/taxon/classe/186206')
    await page.waitForLoadState('domcontentloaded')
    // ⚠️ **120 s, et ce n'est PAS un desserrage de confort — c'est la mesure.** Relevé en revue
    // adverse de 28-3.7, trois passes consécutives du fichier entier : chacune a vu **un** test
    // de ce describe rougir ici, et **jamais le même** (AC4, puis AC4+AC7, puis AC6), toujours
    // sur ce `waitFor` à 60 s, pendant que le serveur `npm run dev` recompilait (`Fast Refresh
    // had to perform a full reload`, `TypeError: Cannot read properties of undefined (reading
    // 'call')`). Le test lancé SEUL passe à chaque fois. ⛔ Un plafond qui tombe une fois sur
    // trois, sur un test tiré au sort, est pire qu'un test absent : il apprend à relancer le
    // job au lieu de lire l'échec.
    // ⛔ **La cause n'est pas ici, elle est structurelle, et ce fichier la viole lui-même** :
    // l'en-tête édicte « un seul `goto` par surface » et ce `beforeEach` en fait **un par
    // test**, donc quatre chargements à froid de la même fiche. Le remède propre est une page
    // partagée en mode `serial` ; il n'est pas gratuit (l'état de tri survivrait alors d'un
    // test à l'autre, et AC4 comme AC6 tapent sur « Nom »), et une revue n'est pas le bon
    // moment pour redessiner une spec. Consigné en `28-3.7-F`, rattaché au budget `28-3.7-E`.
    await page.locator(SEAM_TAXON).waitFor({ state: 'attached', timeout: 120_000 })
  })

  test('AC4 AC5 le tri devient atteignable au doigt sans aria-sort hors columnheader', async ({ page }) => {
    if (await skipIfAccessGateActive(page)) return

    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator(SEAM_TAXON).scrollIntoViewIfNeeded()

    const cartes = page.locator(`${SEAM_TAXON} ul > li`)
    expect(
      await cartes.count(),
      'aucune carte d’espèce rendue à 390 px : la garde ne mesurerait rien.',
    ).toBe(SEEDS.length)  // les 4 seeds — la fiche taxon ne filtre pas le membership patrimonial

    const boutons = page.locator(`${SEAM_TAXON} [role="group"] button:visible`)
    expect(
      await boutons.count(),
      'à 390 px, aucun contrôle de tri atteignable au doigt. Départ mesuré le 2026-09-06 : ' +
        '**zéro**, parce que les six `<th>` vivent sous un ancêtre `hidden sm:block`. Le ' +
        'visiteur voyait une liste triée par nombre d’observations décroissant et ne pouvait ' +
        'pas la trier par nom.',
    ).toBeGreaterThanOrEqual(2)

    for (let i = 0; i < (await boutons.count()); i++) {
      const boite = await boutons.nth(i).boundingBox()
      expect(
        boite?.height ?? 0,
        `le contrôle de tri n° ${i + 1} mesure ${Math.round(boite?.height ?? 0)} px de haut. Le ` +
          'plancher de 44 px est celui que 28-1.6 applique déjà aux chevrons de carrousel.',
      ).toBeGreaterThanOrEqual(44)
    }

    // AC5 — AC NÉGATIF. ⛔ La question est posée au DOM RENDU, jamais au code source : un
    // inventaire par l'import ou par `grep` d'aujourd'hui est structurellement aveugle au
    // porteur de demain (leçon des rideaux R4/R5 du bac à sable).
    expect(
      await page.evaluate(() => document.querySelectorAll('[aria-sort]:not(th)').length),
      'un `aria-sort` a été posé hors d’un `columnheader`. C’est un misuse ARIA que le dépôt ' +
        'paye DÉJÀ une fois (`TaxoTreeTable`, avec son `eslint-disable` et sa dette consignée) ' +
        'et qu’au moins deux scans axe comptent comme violation. L’état se dit ici par ' +
        '`aria-pressed`, et le sens par l’`aria-label`.',
    ).toBe(0)

    const premierAvant = (await cartes.first().textContent()) ?? ''
    await page.locator(`${SEAM_TAXON} [role="group"] button`).first().tap()
    const premierApres = (await cartes.first().textContent()) ?? ''
    expect(
      premierApres,
      'un tap sur « Nom » n’a pas réordonné la liste de cartes : le contrôle existe mais ne ' +
        'pilote rien.',
    ).not.toBe(premierAvant)
  })

  test('AC6 un seul etat de tri entre le doigt et le grand gabarit', async ({ page }) => {
    if (await skipIfAccessGateActive(page)) return

    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator(SEAM_TAXON).scrollIntoViewIfNeeded()

    const boutonNom = page.locator(`${SEAM_TAXON} [role="group"] button`).first()
    await boutonNom.tap()
    expect(
      await boutonNom.getAttribute('aria-pressed'),
      'le bouton actif doit se déclarer `aria-pressed="true"` — c’est lui qui porte l’état, ' +
        'faute d’`aria-sort` (AC5).',
    ).toBe('true')

    await page.setViewportSize({ width: LARGEUR_GRANDE, height: 900 })
    await page.locator(SEAM_TAXON).scrollIntoViewIfNeeded()
    const thNom = page.locator(`${SEAM_TAXON} thead th[aria-sort]`).first()
    expect(
      await thNom.getAttribute('aria-sort'),
      'le `<th>` « Nom » de la table desktop n’exprime pas le tri demandé au doigt : le ' +
        'contrôle mobile a créé un SECOND état de tri, c’est-à-dire une composition dépendante ' +
        'du viewport.',
    ).toBe('ascending')
  })

  test('AC7 AC8 la case patrimoniales seulement est tapable et la page ne deborde pas', async ({ page }) => {
    if (await skipIfAccessGateActive(page)) return

    for (const largeur of LARGEURS_PETIT) {
      await page.setViewportSize({ width: largeur, height: 844 })
      await page.locator(SEAM_TAXON).scrollIntoViewIfNeeded()
      const coupables = await collectOverflowers(page)
      expect(
        coupables.length,
        formaterCoupables(coupables, `fiche taxon à ${largeur} px (AC négatif)`),
      ).toBe(0)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `à ${largeur} px, la PAGE elle-même a pris de la largeur`,
      ).toBe(largeur)
    }

    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator(SEAM_TAXON).scrollIntoViewIfNeeded()

    const label = page.locator(`${SEAM_TAXON} label`).first()
    const boite = await label.boundingBox()
    expect(
      boite?.height ?? 0,
      `la zone tapable du filtre « Patrimoniales seulement » mesure ${Math.round(boite?.height ?? 0)} ` +
        'px de haut. Départ mesuré le 2026-09-06 : **20 px** (input 16 × 16, label 201 × 20), ' +
        'soit moins de la moitié du plancher de 44. ⛔ Le plancher se pose sur le `<label>`, ' +
        'jamais sur l’`<input>` : agrandir la case à cocher changerait le dessin desktop pour rien.',
    ).toBeGreaterThanOrEqual(44)

    const cartes = page.locator(`${SEAM_TAXON} ul > li`)
    const avant = await cartes.count()
    await label.tap()
    expect(
      await cartes.count(),
      'un tap sur le label n’a pas basculé le filtre : la cible est assez grande mais elle ne ' +
        'commande rien.',
    ).toBeLessThan(avant)
  })
})
