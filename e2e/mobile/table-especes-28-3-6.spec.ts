// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.6 — **CLIQUET** de la table des espèces (`SpeciesTable`) sur la fiche territoire.
 *
 * ## ⛔ Ce que cette spec N'EST PAS : la preuve d'un correctif
 *
 * Le cadrage annonçait un débordement horizontal à corriger. **Il n'y en a pas** : mesuré le
 * 2026-09-05/06 en navigateur, sur l'instance `biodivhdf` comme sur le code de la branche,
 * le sous-arbre `[data-stat-key="listeEspeces"]` rend **0 coupable** à 360 / 390 / 412 / 768
 * (fait F4 de la story). Ce fichier ne répare donc rien : il **empêche le défaut de naître**,
 * ce que la ligne G1 du tableau des gardes de l'Epic prescrit exactement (« écrite par écran,
 * à la fin de la correction de cet écran »).
 *
 * ## Pourquoi elle ne réutilise PAS `collectOverflowers`
 *
 * Le périmètre du cliquet est le **sous-arbre de la table**, jamais la page (D5) : la fiche
 * territoire porte 26 graphiques dont la Phase 2 n'a pas fini le travail, et un compte global
 * démarrerait rouge, serait annoté, puis passerait en `skip` — le mode d'échec que la doctrine
 * de garde de l'Epic nomme. Or `collectOverflowers` rend des coupables **sérialisables** (balise,
 * classes, rectangle, chemin annoté) et **aucune identité de nœud** : on ne peut pas filtrer sa
 * sortie par sous-arbre de façon fiable. La spec fait donc son propre balayage, avec les **trois
 * mêmes règles** que la fixture :
 *
 *   1. le repère est la largeur **DEMANDÉE** (`page.viewportSize()!.width`), passée en ARGUMENT
 *      depuis Node — jamais `innerWidth`, jamais `scrollWidth` (faits M4 et D1 de la fixture) ;
 *   2. la tolérance est **importée** (`TOLERANCE_PX`), jamais recopiée en littéral ;
 *   3. les exemptions sont reconnues **structurellement**, jamais par nom de classe : **E1**
 *      (descendant d'un scroller réel : `overflowX ∈ {auto, scroll}` ET `scrollWidth >
 *      clientWidth`), **E2** (ancêtre invisible) et **E3** (le porteur de `.container-hover-safe`,
 *      qui est le fils DIRECT du seam et déborde de 16 px par construction — voir son
 *      commentaire). ⚠️ **E4 (viewport pan/zoom) n'est PAS implémentée, et c'est écrit plutôt
 *      que tu** : aucun `data-panzoom-viewport` ne vit sous ce seam (la table n'est pas une
 *      représentation zoomable). Si l'un y apparaissait, ce balayage-ci le compterait coupable
 *      là où G1 l'exempte — la divergence serait alors à fermer, pas à découvrir.
 *
 * ⛔ **`_fixtures/overflow.ts` n'est PAS modifié** : la story 28-0.2 est en revue, et élargir
 * son API pendant sa revue est le meilleur moyen de faire diverger la garde de son auto-test.
 *
 * ## Le rideau qui empêche cette spec d'être verte et vide
 *
 * `listeEspeces` porte `defaultVisible: true` au registre, mais `visibleStats` est **écrasé par
 * la configuration admin** (`adminSlice.ts`), et `routes.ts` n'utilise **pas** `withCleanPreview`
 * (son fait F4 : « la composition des stats servie en local dépend de la base de dev »). Constaté
 * le 2026-09-05 sur la base de dev : **aucune** stat rendue sur cette route. En CI, sans base, les
 * défauts du registre s'appliquent et le seam est là.
 *
 * ⇒ La spec **échoue** — elle ne `skip` pas — quand le seam est absent ou quand le balayage n'a
 * visité aucun nœud, avec un message qui **nomme cette cause**. Une spec de cliquet qui ne trouve
 * rien et passe est le mode d'échec que 28-1.6 documente en toutes lettres.
 *
 * ## ⚠️ Deux faits MESURÉS dans le harnais, que la story n'avait pas
 *
 * **(a) Les cartes de stats sont montées PARESSEUSEMENT.** Mesuré le 2026-09-06 à 360 px : au
 * chargement, `[data-stat-key="listeEspeces"]` contient **3 nœuds** — un `div.relative` VIDE —
 * et zéro `<th>`. Le tableau n'existe qu'après que la carte est entrée dans le viewport. ⛔ Un
 * cliquet écrit sans défilement mesurerait donc une carte vide : **0 coupable, vert, et faux**,
 * le mode d'échec exact que cette spec existe pour ne pas rejouer. D'où le `scrollIntoViewIfNeeded`
 * avant CHAQUE mesure, et un rideau qui exige les **cinq en-têtes** de la table (4 triables +
 * « Fiche »), jamais « au moins un nœud » (3 nœuds vides auraient suffi à le franchir). ⛔ Le
 * seuil est bien 5 et non 4 : à 4, la disparition d'une colonne triable franchissait le rideau
 * sans un mot. L'en-tête a porté la formulation « quatre » jusqu'au 2026-09-07, c'est-à-dire la
 * doctrine que le corps du fichier avait déjà corrigée.
 *
 * **(b) Le défilement horizontal de la table n'existe PAS avec les données du harnais.** Mesuré à
 * 360 px : le conteneur rend `scrollWidth 280 === clientWidth 280`. Le fait F5 de la story
 * (284 > 280, soit 4 px franchis au doigt) a été relevé sur la **base réelle**, avec 50 lignes et
 * des noms longs (« Lutra lutra (Linnaeus, 1758) ») ; `MOCK_TAXONOMIE` en sert **2**, aux noms
 * courts (« Turdus merula L. »). ⇒ L'AC7 ne peut pas être écrit « le conteneur défile » : il
 * serait rouge ici pour une raison de FIXTURE, et le corriger reviendrait à figer un volume de
 * données. Le témoin porte donc sur ce qui est vrai aux deux endroits et suffit à attraper la
 * mutation redoutée : **le conteneur DÉCLARE un défilement horizontal**. Tronquer la table ou
 * remplacer `overflow-x-auto` par `hidden` pour rendre l'AC5 vert rougit ici.
 *
 * ## Angle mort nommé
 *
 * Le balayage mesure les **DESCENDANTS** du seam, pas le seam lui-même — périmètre exact de l'AC5
 * et de la mesure F4 qui lui sert de référence. Un jour où la carte entière sortirait du viewport
 * sans qu'aucun de ses enfants ne dépasse, ce cliquet resterait vert ; ce cas-là relève de la garde
 * G1 de page (`collectOverflowers`), qui mesure `<main>` en entier.
 *
 * ## Ce qui pourrait faire cesser d'exécuter ce fichier en CI — et ce qui ne le peut pas
 *
 * ⚠️ **Le `--grep-invert` de la CI ne s'applique PAS à ce fichier**, contrairement à ce qui était
 * écrit ici jusqu'au 2026-09-06 : il n'est passé qu'à l'étape `--project=chromium`
 * (`.github/workflows/e2e.yml`), tandis que l'étape mobile lance `--project=mobile` **sans aucun
 * filtre de titre**. La discipline de titre est donc sans effet ici, et une justification qui
 * raisonne sur une contrainte inexistante vieillit mal. Les titres restent **sans accents** par
 * convention du répertoire, ce qui est une raison suffisante en soi.
 *
 * ⛔ Les deux portes réelles sont ailleurs, et aucune n'est un motif de titre : le `testMatch` du
 * projet `mobile` (tout ce qui vit sous `e2e/mobile/`, segment de chemin), et le **budget CI de
 * 90 s** de l'étape (`MOBILE_BUDGET_SECONDS`, `.github/workflows/e2e.yml`).
 *
 * ⚠️ **Ce budget n'INTERROMPT rien, contrairement à ce qui était écrit ici jusqu'au 2026-09-07**
 * (« budget dur […] fait sortir le job en erreur sans qu'aucun test n'ait rougi »). L'étape lance
 * la suite entière, MESURE ensuite sa durée, et annonce les deux causes séparément — celle des
 * tests l'emportant sur le dépassement. ⇒ Le message du RIDEAU ci-dessous est bien émis avant que
 * le budget ne se prononce ; ce que le dépassement coûte est un job rouge de plus, jamais un
 * diagnostic perdu. Une justification qui raisonne sur une coupure inexistante vieillit mal.
 */
import { test, expect, type Page } from '@playwright/test'
import { TOLERANCE_PX } from './_fixtures/overflow'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'

/**
 * ⚠️ Plafond calibré sur le CHEMIN RÉALISTE (précédent : `routes-visiteur.spec.ts`) : la
 * PREMIÈRE visite de la fiche territoire paie la compilation webpack de tout son arbre (le
 * serveur E2E est un `npm run dev`), plus UNE attente de montage qui expire (60 s au pire).
 *
 * ⛔ **Ce n'est PAS la somme des cinq appels à `amenerLaTable`** (5 × 60 s = 300 s), et l'écrire
 * ainsi jusqu'au 2026-09-07 laissait croire à un plafond qui ne tient pas. Cette somme n'est pas
 * atteignable sans qu'un rideau ait déjà rougi : le premier appel qui expire est suivi d'un
 * `expect(seamPresent)` / `expect(nbEnTetes)` immédiat, et les appels suivants ne coûtent leur
 * plafond que si l'élément est absent — auquel cas le test est déjà rouge, avec le bon message.
 * Ce plafond ne rend rien plus lent, il ne s'applique qu'aux échecs.
 */
test.describe.configure({ timeout: 150_000 })

const FICHE_TERRITOIRE = ROUTES_VISITEUR.find(r => r.id === 'fiche-territoire')!

/**
 * ⛔ **`data-stat-key`, jamais `data-section`.** Les deux vivent sur le même `<div>`
 * (`TerritoirePageClient.tsx:686`) et ne disent pas la même chose : `data-stat-key` est le seam
 * de test de la story 8-9, propre à CETTE stat ; `data-section="liste"` est l'ancre de sommaire
 * posée par 28-3.0, **partagée par toutes les cartes de sa section**. S'en servir ici élargirait
 * silencieusement le périmètre du cliquet à des cartes voisines.
 */
const SEAM = '[data-stat-key="listeEspeces"]'

/** Les trois largeurs du gabarit `petit` (AC5). */
const LARGEURS_PETIT = [360, 390, 412] as const

/** AC6 — le grand gabarit, pour prouver qu'il n'y a qu'UN arbre DOM. */
const LARGEUR_GRANDE = 1280

interface CoupableLocal {
  readonly balise: string
  readonly classes: string
  readonly depassement: number
  readonly rect: { left: number; right: number; width: number }
}

interface Releve {
  readonly seamPresent: boolean
  /**
   * Le NOMBRE de seams dans le document. ⛔ Ajouté en revue de code le 2026-09-07, et il ferme un
   * trou que l'AC6 revendiquait sans le couvrir : tout le reste du relevé part de
   * `document.querySelector(seam)`, donc du PREMIER seam. Un fork fait un cran AU-DESSUS de la
   * table (deux cartes `[data-stat-key="listeEspeces"]`, l'une `sm:hidden`, l'autre
   * `hidden sm:block`) laissait chaque témoin intact — 5 en-têtes, 4 `aria-sort`, mêmes valeurs
   * aux deux largeurs — parce que le second arbre n'était JAMAIS mesuré. « Un seul arbre DOM » se
   * prouve d'abord ici.
   */
  readonly nbSeams: number
  readonly visites: number
  /** Les `<th>` du sous-arbre : la seule preuve que la table est MONTÉE (fait (a) de l'en-tête). */
  readonly nbEnTetes: number
  /**
   * Les valeurs d'`aria-sort` NON VIDES du sous-arbre. ⚠️ Champ SÉPARÉ de `nbEnTetes`, et il le
   * reste : le premier répond « la table est-elle montée ? », le second « annonce-t-elle son
   * tri ? ». Les fondre en un compteur unique donnerait un rideau de MONTAGE qui rougit en
   * accusant la composition des stats à l'instant où c'est l'ATTRIBUT qui manque.
   */
  readonly valeursAriaSort: readonly string[]
  /**
   * La `<table>` a-t-elle un ancêtre (jusqu'au seam inclus) qui DÉCLARE `overflow-x: auto|scroll` ?
   * ⛔ Témoin d'AC7, et il vise le conteneur de LA TABLE, jamais un compte global de scrollers :
   * `overflow-x` CALCULÉ vaut `auto` dès qu'un élément déclare `overflow-y: auto` — l'overlay
   * d'info de la carte (`TerritoirePageClient.tsx:690`) et le menu d'export en portent un. Un
   * compteur global resterait donc vert alors qu'`overflow-x-auto` a disparu de la table,
   * c'est-à-dire sur la mutation exacte que ce témoin existe pour attraper.
   *
   * ⚠️ **Angle mort résiduel, nommé plutôt que tu** (revue de code du 2026-09-07) : viser les
   * ANCÊTRES réduit la surface du piège, il ne l'annule pas. `getComputedStyle` ne permet PAS de
   * distinguer les deux causes — CSS Overflow 3 fait calculer `visible` en `auto` dès que l'autre
   * axe ne l'est pas, donc `overflow-x: auto` comme `overflow-y: auto` rendent les DEUX axes à
   * `auto`. Aujourd'hui la chaîne `<table>` → seam ne contient que `div.min-w-full` et le
   * `div.overflow-x-auto` de `SpeciesTable.tsx:144` : le témoin est exact. Le jour où un ancêtre à
   * hauteur bornée (`max-h-… overflow-y-auto`) s'y intercale, il resterait vert sans le conteneur
   * de la table. ⛔ Ne PAS « fermer » cela en exigeant un défilement CONSTATÉ : ce serait figer un
   * volume de fixture (voir le commentaire d'AC7).
   */
  readonly tableSousScrollerDeclare: boolean
  /**
   * `window.scrollX` au moment de la mesure. ⚠️ `getBoundingClientRect` est relatif au
   * DÉFILEMENT COURANT : une page défilée LATÉRALEMENT décalerait `left`/`right` et rendrait le
   * relevé faux sans rien casser. On ne défile que verticalement — ce champ le PROUVE.
   */
  readonly scrollX: number
  /** Les éléments du sous-arbre qui déclarent un défilement horizontal RÉEL (E1). */
  readonly scrollersActifs: number
  readonly coupables: readonly CoupableLocal[]
}

/**
 * Le corps évalué DANS la page. **Auto-suffisant : aucune fermeture, aucun import.**
 * Playwright le sérialise en chaîne ; toute référence à une variable de portée supérieure lève
 * un `ReferenceError` À L'EXÉCUTION, jamais à la compilation (même règle que `overflow.ts`).
 */
function releverDansLaPage(a: { largeur: number; tolerance: number; seam: string }): Releve {
  const nbSeams = document.querySelectorAll(a.seam).length
  const racine = document.querySelector(a.seam)
  if (racine === null) {
    return {
      seamPresent: false, nbSeams, visites: 0, nbEnTetes: 0, valeursAriaSort: [],
      tableSousScrollerDeclare: false, scrollX: window.scrollX,
      scrollersActifs: 0, coupables: [],
    }
  }

  const depassementDe = (r: DOMRect): number => Math.max(r.right - a.largeur, -r.left, 0)

  /**
   * E1 — remontée jusqu'à la RACINE DU SEAM incluse, et pas plus haut : le cliquet ne mesure
   * que ce sous-arbre, exempter sur un scroller extérieur reviendrait à laisser une décision
   * prise ailleurs éteindre cette garde-ci.
   * ⚠️ Exempte les DESCENDANTS d'un scroller, jamais le scroller lui-même : un conteneur à
   * défilement qui sort du viewport est un vrai défaut ; c'est son CONTENU qui a le droit
   * d'être plus large que lui.
   */
  const sousUnScrollerReel = (el: Element): boolean => {
    let p = el.parentElement
    while (p) {
      const ox = getComputedStyle(p).overflowX
      if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth) return true
      if (p === racine) return false
      p = p.parentElement
    }
    return false
  }

  /**
   * E3 — l'élément qui PORTE `.container-hover-safe`. ⛔ Ce n'est PAS un raffinement optionnel
   * ici : ce nœud est le fils DIRECT du seam (`TerritoirePageClient.tsx:687`), et sa règle
   * (`padding: 16px; margin: -16px`, `globals.css`) le fait mesurer 16 px de trop DE CHAQUE CÔTÉ.
   * Il est inerte aujourd'hui parce que le `<main>` réserve `px-6` (24 px) ⇒ `left = 8` ; le jour
   * où une story de Phase 2 passe cette réserve à `px-3`, la spec rougirait de 4 px sur un nœud
   * qui n'appartient pas à la table, avec un message accusant la table.
   * ⚠️ Exempte le PORTEUR de la classe, jamais ses descendants (patron de la fixture) : la marge
   * négative est une propriété de ce nœud, pas de son contenu.
   */
  const estHoverSafe = (el: Element): boolean => el.classList.contains('container-hover-safe')

  const masqueParUnAncetre = (el: Element): boolean => {
    let p: Element | null = el
    while (p) {
      const s = getComputedStyle(p)
      if (s.opacity === '0' || s.visibility === 'hidden' || s.display === 'none') return true
      p = p.parentElement
    }
    return false
  }

  let visites = 0
  let scrollersActifs = 0
  const bruts: Element[] = []

  for (const el of Array.from(racine.querySelectorAll('*'))) {
    const ox = getComputedStyle(el).overflowX
    if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth) scrollersActifs++
    const r = el.getBoundingClientRect()
    // Un nœud de dimension nulle ne déborde de rien.
    if (r.width === 0 && r.height === 0) continue
    visites++
    if (depassementDe(r) <= a.tolerance) continue
    if (sousUnScrollerReel(el)) continue
    if (estHoverSafe(el)) continue
    if (masqueParUnAncetre(el)) continue
    bruts.push(el)
  }

  // Filtre feuille : ne garder que le nœud le plus profond de chaque branche.
  const feuilles = bruts.filter(e => !bruts.some(o => o !== e && e.contains(o)))

  return {
    seamPresent: true,
    nbSeams,
    visites,
    nbEnTetes: racine.querySelectorAll('th').length,
    valeursAriaSort: Array.from(racine.querySelectorAll('th[aria-sort]'))
      .map(th => th.getAttribute('aria-sort') ?? '')
      .filter(v => v !== ''),
    tableSousScrollerDeclare: (() => {
      const table = racine.querySelector('table')
      if (table === null) return false
      let p = table.parentElement
      while (p) {
        const ox = getComputedStyle(p).overflowX
        if (ox === 'auto' || ox === 'scroll') return true
        if (p === racine) return false
        p = p.parentElement
      }
      return false
    })(),
    scrollX: window.scrollX,
    scrollersActifs,
    coupables: feuilles.map(el => {
      const r = el.getBoundingClientRect()
      return {
        balise: el.tagName.toLowerCase(),
        classes: Array.from(el.classList).join('.'),
        depassement: Math.round(depassementDe(r) * 100) / 100,
        rect: {
          left: Math.round(r.left * 100) / 100,
          right: Math.round(r.right * 100) / 100,
          width: Math.round(r.width * 100) / 100,
        },
      }
    }),
  }
}

async function relever(page: Page): Promise<Releve> {
  const largeur = page.viewportSize()?.width
  if (largeur === undefined) {
    throw new Error(
      '[28-3.6] viewport non défini : le repère est la largeur DEMANDÉE (`page.viewportSize()`). ' +
        'Exécuter dans le projet `mobile`.',
    )
  }
  return page.evaluate(releverDansLaPage, { largeur, tolerance: TOLERANCE_PX, seam: SEAM })
}

function formater(coupables: readonly CoupableLocal[]): string {
  return coupables
    .map(
      c =>
        `  • ${c.balise}${c.classes ? `.${c.classes}` : ''} déborde de ${c.depassement.toFixed(2)} px ` +
        `(left ${c.rect.left}, right ${c.rect.right}, width ${c.rect.width})`,
    )
    .join('\n')
}

/**
 * Le message du rideau : il NOMME les deux causes possibles, au lieu d'accuser la table.
 *
 * ⛔ **Le seuil porte sur les EN-TÊTES, pas sur « au moins un noeud »** : au chargement, la carte
 * paresseuse rend 3 noeuds vides (fait (a) de l'en-tete), ce qu'un rideau `visites > 0` franchit
 * sans broncher — en mesurant du vide.
 */
const RIDEAU = (largeur: number, releve: { seamPresent: boolean; visites: number; nbEnTetes: number }) =>
  `la table des especes n'est pas MONTEE a ${largeur} px ` +
  `(seam ${releve.seamPresent ? 'present' : 'ABSENT'}, ${releve.visites} noeuds, ${releve.nbEnTetes} en-tetes). ` +
  `Deux causes possibles, et aucune n'est un defaut de la table : ` +
  `(1) la carte est montee PARESSEUSEMENT et le defilement jusqu'a elle n'a pas suffi ; ` +
  `(2) la composition des stats servie en local vient de la BASE DE DEV ` +
  `(routes.ts n'utilise pas withCleanPreview), et cette instance masque \`listeEspeces\`. ` +
  `⛔ Ne PAS neutraliser ce cas par un skip : une spec de cliquet qui ne trouve rien est VERTE ` +
  `et FAUSSE. Verifier en CI (sans base, les defauts du registre s'appliquent).`

/**
 * AC6 · le message d'unicité du seam. ⛔ **Nommé UNE seule fois** et lu par ses trois sites (les
 * trois largeurs du petit gabarit, puis 1280) : trois formulations recopiées auraient divergé.
 *
 * Ce que ce témoin attrape et qu'aucun autre ne pouvait voir : un fork fait au niveau de la CARTE
 * plutôt que de la table. Tous les autres relevés partent du PREMIER seam, donc un second seam
 * n'est jamais mesuré — 5 en-têtes, 4 `aria-sort`, valeurs identiques aux deux largeurs, et vert.
 */
const SEAM_UNIQUE = (largeur: number, n: number) =>
  `a ${largeur} px, ${n} noeud(s) portent ${SEAM} dans le document, attendu 1. ` +
  `Un SECOND ARBRE DOM « pour mobile » a ete introduit un cran AU-DESSUS de la table : le reste ` +
  `de ce cliquet ne mesure que le PREMIER seam, il serait donc reste vert en ne regardant jamais ` +
  `le second. La table des especes n'a qu'un arbre, les colonnes que le petit gabarit masque le ` +
  `sont par CSS sur le MEME noeud.`

/**
 * Amène la carte dans le viewport et attend que la table y soit montée.
 *
 * ⚠️ Rappelé à CHAQUE largeur : un `setViewportSize` rebat toute la mise en page de la fiche
 * (26 graphiques au-dessus), donc la carte quitte le viewport entre deux mesures.
 * ⚠️ Le défilement est VERTICAL par construction (la carte occupe la largeur du flux) ; le champ
 * `scrollX` du relevé le vérifie plutôt que de le supposer.
 */
async function amenerLaTable(page: Page): Promise<void> {
  const seam = page.locator(SEAM).first()
  await seam.waitFor({ state: 'attached', timeout: 25_000 }).catch(() => {})
  // ⚠️ **Timeout EXPLICITE, comme ses deux voisins.** Sans lui, l'appel hérite du timeout du
  // TEST (150 s) : un seam attaché mais non actionnable (placeholder paresseux de hauteur nulle)
  // bloquerait jusqu'à « Test timeout exceeded », c'est-à-dire sans jamais afficher le message du
  // RIDEAU — le seul diagnostic que cette spec ait construit. `amenerLaTable` est appelé 5 fois.
  await seam.scrollIntoViewIfNeeded({ timeout: 15_000 }).catch(() => {})
  await page.locator(`${SEAM} th`).first().waitFor({ state: 'attached', timeout: 20_000 }).catch(() => {})
}

test.describe('28-3.6 · la table des especes reste dans son cadre et annonce son tri', () => {
  /**
   * ⚠️ **UN SEUL `goto`, puis `setViewportSize`** (fait F15 : le projet `mobile` a un budget CI de
   * 90 s, et un dépassement rend le job rouge sans nommer la spec responsable — l'étape mesure la
   * SUITE, pas chaque fichier). ⛔ Ce budget n'interrompt rien : voir l'en-tête, où la formulation
   * « dur » a été corrigée le 2026-09-07.
   * `preparer` ne dépend d'aucune largeur, et le relevé relit `page.viewportSize()` à chaque appel.
   */
  test('aucun debordement aux trois largeurs du petit gabarit, et un seul arbre DOM', async ({ page }) => {
    const raison = raisonDeSkip(FICHE_TERRITOIRE)
    test.skip(raison !== null, raison ?? '')

    await page.setViewportSize({ width: LARGEURS_PETIT[1], height: 844 })
    await FICHE_TERRITOIRE.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    // ── AC5 · le cliquet, aux trois largeurs ────────────────────────────────
    let scrollersActifsA360 = 0
    let tableSousScrollerA360 = false
    for (const largeur of LARGEURS_PETIT) {
      await page.setViewportSize({ width: largeur, height: 844 })
      await amenerLaTable(page)
      const releve = await relever(page)

      // Le rideau : la table est-elle seulement là ? (Les 4 en-têtes triables + « Fiche ».)
      expect(releve.seamPresent, RIDEAU(largeur, releve)).toBe(true)
      expect(releve.nbSeams, SEAM_UNIQUE(largeur, releve.nbSeams)).toBe(1)
      // ⛔ **Le seuil est 5, le nombre RÉEL de colonnes** (4 triables + « Fiche »), et non 4 :
      // avec un seuil à 4, la disparition d'une colonne triable franchissait le rideau sans un
      // mot — le commentaire disait « les 4 en-têtes triables + Fiche » pendant que le code
      // acceptait qu'il en manque une.
      expect(releve.nbEnTetes, RIDEAU(largeur, releve)).toBeGreaterThanOrEqual(5)
      // La promesse de l'en-tête (« la spec échoue si le balayage n'a visité aucun nœud »),
      // câblée plutôt que seulement écrite. Subsumée par le rideau ci-dessus, elle reste posée :
      // c'est elle qui vaudra encore si le seuil d'en-têtes évolue un jour.
      expect(releve.visites, RIDEAU(largeur, releve)).toBeGreaterThan(0)
      /**
       * ⚠️ **Les quatre colonnes triables annoncent leur tri, et avec une valeur LÉGALE.** Sans
       * cette assertion, l'E2E ne vérifiait jamais qu'une VALEUR : `aria-sort="banana"` passait
       * l'AC6 (qui ne teste que « non vide » puis « identique aux deux largeurs »), et un lecteur
       * d'écran n'aurait rien annoncé du tout.
       *
       * ⚠️ **L'énumération est plus étroite que WAI-ARIA 1.2, DÉLIBÉRÉMENT.** La spécification
       * admet une quatrième valeur, `other` (« trié sur un critère autre que croissant ou
       * décroissant ») : elle est légale en ARIA et serait un DÉFAUT ici, `handleSort` n'ayant que
       * deux sens (`asc` / `desc`) et n'en produisant aucun troisième. L'accepter laisserait passer
       * une annonce que le tri réel ne peut pas honorer. Le commentaire disait « les valeurs
       * légales sont celles de WAI-ARIA 1.2 » jusqu'au 2026-09-07 : la bonne liste sous une
       * mauvaise justification, donc une liste qu'on aurait « corrigée » en l'élargissant.
       */
      const LEGALES = ['none', 'ascending', 'descending']
      expect(
        releve.valeursAriaSort.length,
        `a ${largeur} px, ${releve.valeursAriaSort.length} en-tete(s) portent un aria-sort, ` +
          `attendu 4 (les colonnes triables), sur ${releve.nbEnTetes} en-tetes au total. ` +
          `La table est MONTEE : la composition des stats est donc hors de cause. ` +
          `Moins de 4 ⇒ une colonne triable n'annonce plus son tri. ` +
          `Plus de 4 ⇒ un SECOND ARBRE DOM « pour mobile » a ete introduit : la table n'en a ` +
          `qu'un, les colonnes que le petit gabarit masque le sont par CSS sur le MEME noeud.`,
      ).toBe(4)
      expect(
        releve.valeursAriaSort.filter(v => !LEGALES.includes(v)),
        `a ${largeur} px, un aria-sort porte une valeur HORS WAI-ARIA 1.2 ` +
          `(lu : ${JSON.stringify(releve.valeursAriaSort)}). Une valeur invalide n'est pas ` +
          `annoncee : le lecteur d'ecran se tait, et rien d'autre ne casse.`,
      ).toEqual([])

      expect(
        releve.scrollX,
        `a ${largeur} px, la page est defilee LATERALEMENT de ${releve.scrollX} px : les rectangles ` +
          `mesures sont decales et le releve est faux. Le cliquet ne defile que verticalement.`,
      ).toBe(0)

      expect(
        releve.coupables.length,
        `${FICHE_TERRITOIRE.libelle} a ${largeur} px : ${releve.coupables.length} debordement(s) ` +
          `dans le sous-arbre ${SEAM} (tolerance ${TOLERANCE_PX} px, ` +
          `${releve.visites} noeuds mesures).\n${formater(releve.coupables)}\n` +
          `  ⚠️ Le contenu d'un conteneur a defilement horizontal REEL est exempte (E1) : ce qui ` +
          `est nomme ici sort du viewport pour de bon.`,
      ).toBe(0)

      // ⛔ `LARGEURS_PETIT[0]`, jamais le littéral `360` : ce fichier prescrit d'importer la
      // tolérance plutôt que de la recopier, la même règle vaut pour ses propres constantes.
      // Avec un littéral, changer `LARGEURS_PETIT` laissait le témoin d'AC7 à `false` et faisait
      // rougir la spec sur « le conteneur a disparu » — une accusation fausse contre du code intact.
      if (largeur === LARGEURS_PETIT[0]) {
        scrollersActifsA360 = releve.scrollersActifs
        tableSousScrollerA360 = releve.tableSousScrollerDeclare
      }
    }

    /**
     * AC7 · **TÉMOIN du défilement intentionnel.** `SpeciesTable.tsx:134` porte `overflow-x-auto` :
     * c'est la situation que la règle R4 décrit (largeur naturelle + conteneur explicite) et que
     * l'exemption E1 reconnaît. ⛔ Sans ce témoin, une « correction » future qui supprimerait le
     * défilement en tronquant la table rendrait l'AC5 vert sur un produit cassé.
     *
     * ⚠️ **Le témoin porte sur le conteneur DÉCLARÉ, jamais sur un défilement CONSTATÉ**, et ce
     * n'est pas un assouplissement : mesuré le 2026-09-06, la table du harnais rend
     * `scrollWidth 280 === clientWidth 280` à 360 px — 2 lignes aux noms courts, là où la base
     * réelle en sert 50 et déborde de 4 px (fait F5). Exiger le défilement ferait dépendre l'AC
     * d'un VOLUME DE FIXTURE ; exiger le conteneur attrape la même mutation (retirer
     * `overflow-x-auto`, ou le remplacer par `hidden`) et reste vrai aux deux endroits.
     *
     * ⛔ **Il porte sur le conteneur DE LA TABLE, jamais sur un COMPTE de scrollers du sous-arbre**
     * — relevé en revue adverse le 2026-09-06, et la nuance est la différence entre un témoin et
     * un figurant. `overflow-x` CALCULÉ vaut `auto` dès qu'un élément déclare `overflow-y: auto`
     * en laissant `overflow-x: visible` : l'overlay d'info de la carte
     * (`TerritoirePageClient.tsx:690`) et le menu d'export en portent un. Un compteur global
     * restait donc **vert** avec `overflow-x-auto` retiré de la table, dès lors que l'un des deux
     * était monté — c'est-à-dire précisément sur la mutation redoutée.
     */
    expect(
      tableSousScrollerA360,
      `a ${LARGEURS_PETIT[0]} px, la <table> de ${SEAM} n'a AUCUN ancetre declarant ` +
        `overflow-x: auto|scroll jusqu'au seam. Le conteneur \`overflow-x-auto\` de SpeciesTable ` +
        `a disparu : la table ne peut plus etre parcourue au doigt quand son contenu depasse, et ` +
        `l'AC5 devient vert pour la mauvaise raison. ` +
        `(Informatif, dependant du VOLUME de la fixture et d'aucun code : ${scrollersActifsA360} ` +
        `conteneur(s) defilent reellement a cette largeur — aucun AC ne doit s'y appuyer.)`,
    ).toBe(true)

    // ── AC6 · aucun fork de gabarit ─────────────────────────────────────────
    const enTeteObs = page.locator(`${SEAM} th`).filter({ hasText: 'Obs' })
    const lire = async (): Promise<readonly (string | null)[]> => {
      const n = await enTeteObs.count()
      const sorts: (string | null)[] = []
      for (let i = 0; i < n; i++) sorts.push(await enTeteObs.nth(i).getAttribute('aria-sort'))
      return sorts
    }

    await page.setViewportSize({ width: LARGEURS_PETIT[1], height: 844 })
    await amenerLaTable(page)
    const petit = await lire()
    /**
     * ⛔ **Le rideau de montage est rejoué ICI AUSSI, et pas seulement à 1280.** Le retour de 412
     * à 390 est un `setViewportSize` comme les autres : il rebat 26 graphiques, et la carte
     * paresseuse peut n'être remontée qu'en partie. Sans ce rideau, `nbEnTetesPetit` valait 3, et
     * l'assertion finale rougissait sous le message « un second gabarit « pour mobile » se voit
     * ici » — une accusation FAUSSE contre du code intact, exactement le grief qui avait fait
     * poser le rideau à 1280. La correction n'avait été appliquée qu'à une des deux largeurs.
     */
    const relevePetit = await relever(page)
    expect(relevePetit.seamPresent, RIDEAU(LARGEURS_PETIT[1], relevePetit)).toBe(true)
    expect(relevePetit.nbEnTetes, RIDEAU(LARGEURS_PETIT[1], relevePetit)).toBeGreaterThanOrEqual(5)
    const nbEnTetesPetit = relevePetit.nbEnTetes
    await page.setViewportSize({ width: LARGEUR_GRANDE, height: 844 })
    await amenerLaTable(page)
    const grand = await lire()
    const releveGrand = await relever(page)

    /**
     * ⛔ **Le rideau de montage est REJOUÉ à 1280, et ce n'est pas une précaution de style.**
     * Il n'était posé que dans la boucle du petit gabarit : après un `setViewportSize` qui rebat
     * 26 graphiques, la carte paresseuse peut ne pas être remontée à temps ⇒ `grand = []`, et
     * l'échec sortait avec le message « SECOND ARBRE DOM » — le diagnostic exactement inverse de
     * la cause. C'est le fait (a) de l'en-tête, appliqué à la largeur où on l'avait oublié.
     */
    expect(releveGrand.seamPresent, RIDEAU(LARGEUR_GRANDE, releveGrand)).toBe(true)
    expect(releveGrand.nbEnTetes, RIDEAU(LARGEUR_GRANDE, releveGrand)).toBeGreaterThanOrEqual(5)
    expect(releveGrand.nbSeams, SEAM_UNIQUE(LARGEUR_GRANDE, releveGrand.nbSeams)).toBe(1)

    expect(
      petit.length,
      `aucun en-tete « Obs. » trouve a ${LARGEURS_PETIT[1]} px dans ${SEAM} : la table n'est pas montee ` +
        `(voir le rideau ci-dessus), ou l'en-tete a ete renomme.`,
    ).toBeGreaterThan(0)
    expect(
      petit.filter(s => s !== null && s !== '').length,
      `a ${LARGEURS_PETIT[1]} px, l'en-tete de tri par observations n'expose pas d'aria-sort ` +
        `(lu : ${JSON.stringify(petit)}).`,
    ).toBeGreaterThan(0)
    /**
     * ⚠️ **Ce que cette égalité établit, et ce qu'elle N'ÉTABLIT PAS** — relevé en revue adverse
     * le 2026-09-06, parce que le message d'origine promettait un diagnostic hors de sa portée.
     * Elle prouve que l'attribut **ne dépend pas de la largeur**. Elle ne peut PAS prouver
     * l'absence d'un second arbre DOM : un fork masqué en CSS resterait compté par le locator
     * (Playwright matche les nœuds `display: none`) et lirait le **même** état React aux deux
     * largeurs ⇒ vert. Le vrai gardien de « un seul arbre » est le nombre d'en-têtes, constant
     * aux deux largeurs et vérifié par les deux rideaux ci-dessus.
     */
    expect(
      grand,
      `l'aria-sort de l'en-tete de tri differe entre ${LARGEURS_PETIT[1]} px ` +
        `(${JSON.stringify(petit)}) et ${LARGEUR_GRANDE} px (${JSON.stringify(grand)}) : ` +
        `l'attribut DEPEND de la largeur, ce qu'il ne doit jamais faire. Les colonnes que le petit ` +
        `gabarit masque le sont par CSS sur le MEME noeud, et un noeud en display:none est deja ` +
        `hors de l'arbre d'accessibilite.`,
    ).toEqual(petit)
    expect(
      releveGrand.nbEnTetes,
      `le nombre d'en-tetes change entre ${LARGEURS_PETIT[1]} px (${nbEnTetesPetit}) et ` +
        `${LARGEUR_GRANDE} px (${releveGrand.nbEnTetes}). Un arbre DOM unique en rend AUTANT aux ` +
        `deux largeurs : c'est ici qu'un second gabarit « pour mobile » se voit, pas dans la ` +
        `VALEUR de l'attribut, que les deux arbres liraient identique (meme etat React).`,
    ).toBe(nbEnTetesPetit)
  })
})
