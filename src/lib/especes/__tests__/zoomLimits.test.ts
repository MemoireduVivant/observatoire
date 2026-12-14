// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-14 — noyau du plafond de zoom relatif au fit.
 *
 * ⚠️⚠️ **CE FICHIER VERROUILLE LA FORME, JAMAIS LES VALEURS** (D4). Qu'un plafond existe, qu'il soit
 * unique et centralisé, qu'il soit indexé par représentation, que `resolveMaxZoom` réponde comme au
 * contrat, et que deux RELATIONS de non-régression tiennent. Figer « ×8 » dans une assertion
 * transformerait un arbitrage visuel — qui se tranche devant l'écran, AC-10 — en contrat de code, et
 * la prochaine revue navigateur du porteur se solderait par un test rouge sans défaut.
 *
 * Les seules valeurs assertées ici sont les **bornes dures** (`MAX_ZOOM_FLOOR`/`CEILING`) et
 * `DEFAULT_MAX_SCALE`, qui ne sont pas des réglages de goût mais des contrats de repli.
 */
import { describe, it, expect } from 'vitest'
import {
  DEFAULT_MAX_ZOOM_BY_REPR,
  DEFAULT_MIN_ZOOM,
  DENSEST_FIT_SCALE,
  MAX_ZOOM_CEILING,
  MAX_ZOOM_FALLBACK,
  MAX_ZOOM_FLOOR,
  maxScaleFor,
  minScaleFor,
  resolveMaxZoom,
} from '../zoomLimits'
import { DEFAULT_MAX_SCALE, DEFAULT_MIN_SCALE } from '@/lib/panZoomMath'
import { DEFAULT_FOCUS_SCALE } from '@/hooks/usePanZoom'
import { REPRESENTATION_IDS, type RepresentationId } from '@/lib/representationsCatalog'

/** Les 5 représentations qui montent un `PanZoomViewport` (cf. AC-5, garde statique). */
const REPRS_ZOOMABLES: RepresentationId[] = ['tree', 'icicle', 'sunburst', 'treemap', 'radial']

/**
 * Échelle FIXE du cadrage focus — **LUE à sa source**, `usePanZoom.DEFAULT_FOCUS_SCALE`.
 *
 * ⚠️⚠️ **Deux défauts corrigés ici en code review (2026-07-30), et le second est le grave.**
 *  1. Elle était déclarée *à l'intérieur* du seul test qui l'utilisait, si bien que le test frère —
 *     dont le titre promet la même relation « pour TOUTE repr zoomable » — comparait, lui, à
 *     `DEFAULT_MIN_SCALE` et ne pouvait pas rougir.
 *  2. Surtout, elle **recopiait** le littéral `1.1`. Mutation exécutée par la revue : passer le défaut
 *     de `usePanZoom` à `1.5` laissait **39 tests sur 39 au vert**, alors que le plafond au fit
 *     plancher (`0,15 × 8 = 1,2`) rabat alors le cadrage focus. Le verrou ne verrouillait pas la
 *     relation : il figeait une opinion sur la valeur de l'autre. Importée, la relation devient vraie
 *     dans les DEUX sens — baisser un plafond OU relever `focusScale` la fait rougir.
 */
const FOCUS_SCALE = DEFAULT_FOCUS_SCALE

// ─────────────────────────────────────────────────────────────────────────────
// AC-2 — par représentation, et couverture complète de l'union
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-2 — le plafond est indexé sur `RepresentationId`', () => {
  it('chaque id connu a une entrée, et elle est un nombre fini dans les bornes dures', () => {
    for (const id of REPRESENTATION_IDS) {
      const v = DEFAULT_MAX_ZOOM_BY_REPR[id]
      expect(Number.isFinite(v), `${id} : entrée absente ou non finie`).toBe(true)
      expect(v, `${id} sous le plancher`).toBeGreaterThanOrEqual(MAX_ZOOM_FLOOR)
      expect(v, `${id} au-dessus du plafond dur`).toBeLessThanOrEqual(MAX_ZOOM_CEILING)
    }
  })

  it('la table ne porte AUCUN id étranger à l’union (pas de clé orpheline)', () => {
    // Un id retiré du catalogue mais laissé ici serait un réglage mort que personne ne voit —
    // et l'inverse (`Record` complet) est déjà garanti à la COMPILE.
    expect(Object.keys(DEFAULT_MAX_ZOOM_BY_REPR).sort()).toEqual([...REPRESENTATION_IDS].sort())
  })

  /**
   * ⚠️⚠️ **Ce test N'EXIGE PAS que les défauts diffèrent — et c'est délibéré.** D4 est explicite : « le
   * défaut doit rester par représentation même si les 4 valeurs finissent identiques ». Après
   * l'arbitrage porteur du 2026-07-30, les 5 surfaces valent `×8` : un test qui aurait exigé deux
   * valeurs distinctes rougirait aujourd'hui **sans qu'aucun défaut n'existe**, et la pression serait
   * de désaccorder une valeur pour le faire taire. Ce qui doit être verrouillé est la **mécanique
   * par-repr** : deux plafonds distincts SONT séparés par la conversion, et régler une repr ne déplace
   * pas sa voisine — c'est exactement ce dont 26-15 a besoin.
   */
  it('la mécanique par-repr est réelle : deux plafonds distincts butent à des `z` distincts', () => {
    const fit = 0.94
    expect(maxScaleFor(fit, 4)).not.toBe(maxScaleFor(fit, 16))
    expect(maxScaleFor(fit, 4) / fit).toBeCloseTo(4, 10)
    expect(maxScaleFor(fit, 16) / fit).toBeCloseTo(16, 10)
  })

  it('régler UNE représentation ne déplace pas les autres (indépendance, prérequis de 26-15)', () => {
    expect(resolveMaxZoom('treemap', 12)).toBe(12)
    for (const autre of REPRS_ZOOMABLES.filter((r) => r !== 'treemap')) {
      expect(resolveMaxZoom(autre), autre).toBe(DEFAULT_MAX_ZOOM_BY_REPR[autre])
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC-1 — l'unité : le nombre posé est le nombre affiché
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-1 — `maxScaleFor` convertit un multiple du fit en plafond absolu', () => {
  it('à `fitScale = 0,94` et `maxZoom = 8`, le plafond absolu vaut 7,52', () => {
    expect(maxScaleFor(0.94, 8)).toBeCloseTo(7.52, 10)
  })

  it('le zoom relatif atteint au plafond vaut EXACTEMENT le `maxZoom` posé (c’est tout le contrat)', () => {
    // C'est le badge de `RepresentationZoomCluster` : `z = scale / fitScale`. Si cette égalité
    // cassait, le nombre réglé et le nombre lu divergeraient — et plus personne ne pourrait vérifier.
    for (const fit of [0.15, 0.47, 0.94, 1, 2.5]) {
      for (const maxZoom of [MAX_ZOOM_FLOOR, 8, 16, MAX_ZOOM_CEILING]) {
        expect(maxScaleFor(fit, maxZoom) / fit).toBeCloseTo(maxZoom, 10)
      }
    }
  })

  it('le plafond SUIT le fit — c’est ce qui rend le comportement indépendant de la taille d’écran', () => {
    // Deux viewports ⇒ deux fits ⇒ deux plafonds absolus, mais le MÊME plafond relatif.
    const petit = maxScaleFor(0.5, 8)
    const grand = maxScaleFor(1.5, 8)
    expect(grand).toBeGreaterThan(petit)
    expect(grand / 1.5).toBeCloseTo(petit / 0.5, 10)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC-6 — AC négatif : entrées dégénérées
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-6 — `resolveMaxZoom` : entrée douteuse ⇒ défaut de la repr, jamais un clamp', () => {
  const repr: RepresentationId = 'sunburst'
  const defaut = DEFAULT_MAX_ZOOM_BY_REPR[repr]

  it('absence (`undefined` / `null` / argument omis) ⇒ défaut', () => {
    expect(resolveMaxZoom(repr)).toBe(defaut)
    expect(resolveMaxZoom(repr, undefined)).toBe(defaut)
    expect(resolveMaxZoom(repr, null)).toBe(defaut)
  })

  it('⭐ `NaN` ⇒ défaut — la garde est un test de finitude, pas une inégalité', () => {
    // `NaN < 2` vaut `false` ET `NaN > 40` vaut `false` : sans le test explicite de finitude, un
    // `NaN` traverse et devient un `maxScale` `NaN`, donc un pan inerte et muet.
    expect(resolveMaxZoom(repr, NaN)).toBe(defaut)
  })

  it('`±Infinity` ⇒ défaut', () => {
    expect(resolveMaxZoom(repr, Infinity)).toBe(defaut)
    expect(resolveMaxZoom(repr, -Infinity)).toBe(defaut)
  })

  it('valeurs hors bornes (`-1`, `0`, `1`, au-delà du plafond dur) ⇒ défaut, PAS la borne', () => {
    // ⚠️ La seconde assertion est celle qui distingue « rejet » de « clamp » : un clamp rendrait la
    // BORNE la plus proche (`MAX_ZOOM_FLOOR` par le bas, `MAX_ZOOM_CEILING` par le haut). Elle n'a de
    // sens que parce que le défaut de cette repr n'est égal à aucune des deux bornes.
    expect(defaut).not.toBe(MAX_ZOOM_FLOOR)
    expect(defaut).not.toBe(MAX_ZOOM_CEILING)
    for (const mauvais of [-1, 0, 1, MAX_ZOOM_CEILING + 1, 4000]) {
      expect(resolveMaxZoom(repr, mauvais), `${mauvais} a été clampé au lieu d’être rejeté`).toBe(defaut)
    }
  })

  it('non-nombres (chaîne, objet, booléen, tableau) ⇒ défaut', () => {
    for (const mauvais of ['8', {}, [], true, () => 8]) {
      expect(resolveMaxZoom(repr, mauvais)).toBe(defaut)
    }
  })

  it('⭐ frontières EXACTES, de part et d’autre (style AC-3c de 26-3)', () => {
    // Les bornes sont INCLUSES ; leurs voisins immédiats sont rejetés. C'est la seule façon de
    // distinguer un `>=` d'un `>` — la classe de faute la plus banale et la plus silencieuse.
    expect(resolveMaxZoom(repr, MAX_ZOOM_FLOOR)).toBe(MAX_ZOOM_FLOOR)
    expect(resolveMaxZoom(repr, MAX_ZOOM_CEILING)).toBe(MAX_ZOOM_CEILING)
    expect(resolveMaxZoom(repr, MAX_ZOOM_FLOOR - Number.EPSILON * MAX_ZOOM_FLOOR)).toBe(defaut)
    expect(resolveMaxZoom(repr, MAX_ZOOM_CEILING + Number.EPSILON * MAX_ZOOM_CEILING)).toBe(defaut)
  })

  it('une valeur LÉGALE est rendue telle quelle (le résolveur n’est pas un mur)', () => {
    expect(resolveMaxZoom(repr, 12)).toBe(12)
    expect(resolveMaxZoom(repr, 3.5)).toBe(3.5)
  })

  it('repr inconnue au runtime ⇒ repli documenté, jamais `undefined` ni le plancher', () => {
    const r = resolveMaxZoom('trapèze' as RepresentationId)
    expect(r).toBe(MAX_ZOOM_FALLBACK)
    expect(Number.isFinite(r)).toBe(true)
  })
})

describe('AC-6 — `maxScaleFor` : fit dégénéré ⇒ `DEFAULT_MAX_SCALE`, JAMAIS `NaN`', () => {
  it('fit non mesuré / nul / négatif / non fini ⇒ l’ancien plafond absolu', () => {
    for (const mauvais of [null, undefined, NaN, 0, -1, Infinity, -Infinity]) {
      const r = maxScaleFor(mauvais as number | null | undefined, 8)
      expect(r, `fit=${String(mauvais)}`).toBe(DEFAULT_MAX_SCALE)
      expect(Number.isNaN(r)).toBe(false)
    }
  })

  it('un `maxZoom` dégénéré ne produit pas de `NaN` non plus (la fonction ne fait pas confiance)', () => {
    // ⚠️ **`maxZoom` OMIS est ajouté ici en code review (2026-07-30)** — c'est le chemin du hook
    // réutilisé hors `/especes` (future page `/arbre`), donc le plus banal des chemins dégénérés, et il
    // n'était couvert par rien. Comme le fit vaut `0,94 < 4`, le repli reste `DEFAULT_MAX_SCALE`.
    for (const mauvais of [NaN, 0, -3, Infinity, undefined]) {
      expect(maxScaleFor(0.94, mauvais)).toBe(DEFAULT_MAX_SCALE)
    }
  })

  it('⛔ `0 < maxZoom < 1` ⇒ repli — sinon le scale peint passe SOUS le plancher (AC-7)', () => {
    // ⚠️ **Trou trouvé en code review (2026-07-30), mesuré à la sonde jsdom** : la garde ne testait que
    // `<= 0`, donc `0,1` traversait. `clampScale` donne la priorité au `max`
    // (`Math.min(max, Math.max(min, s))`) : à fit `0,5` et `maxZoom = 0,1`, le plafond valait `0,05` et
    // le scale peint tombait à `0,05` — le plancher `DEFAULT_MIN_SCALE = 0,15` PERD, alors qu'AC-7
    // déclare le zoom minimal inchangé. Rien ne cassait, rien ne rougissait.
    for (const sousUn of [0.1, 0.5, 0.999]) {
      expect(maxScaleFor(0.5, sousUn), `maxZoom=${sousUn}`).toBe(DEFAULT_MAX_SCALE)
    }
    // `×1` est la frontière EXACTE et elle est légale : le plafond vaut alors le fit (zoom nul mais
    // vue d'ensemble intacte). Testée de part et d'autre, style AC-3c de 26-3.
    expect(maxScaleFor(0.5, 1)).toBeCloseTo(0.5, 10)
  })

  it('⛔⭐ POST-CONDITION : le plafond n’est JAMAIS sous le fit — sur les trois branches', () => {
    // ⚠️⚠️ **C'est l'assertion la plus importante du fichier, et elle manquait.** Le repli était
    // `DEFAULT_MAX_SCALE = 4`, une valeur ABSOLUE dans un monde devenu relatif : il ne majore `fitScale`
    // que par chance, et cette même story a retiré la borne haute du fit. Mesuré en revue : contenu
    // `100×100` dans un cadre `1000×600` ⇒ fit `5,64`, repli `4` ⇒ cadrage d'ouverture rogné, badge
    // « ×0,7 » au repos, « Recadrer » inopérant, molette déjà au plafond. C'est-à-dire le fait n°1 de la
    // story — « le plafond pouvait tomber SOUS le fit » — reparu dans sa propre branche de repli, et
    // atteint par le chemin le plus banal qui soit : `maxZoom` absent.
    //
    // ⚠️ La post-condition est verrouillée, PAS les valeurs de repli : celles-ci peuvent bouger
    // (D4/AC-10, les chiffres se tranchent devant l'écran), la relation non.
    const fits = [0.15, 0.5, 0.94, 1, 4, 5.64, 12, 1e3]
    const zooms = [undefined, NaN, -1, 0, 0.1, 1, MAX_ZOOM_FLOOR, 8, MAX_ZOOM_CEILING, Infinity]
    for (const f of fits) {
      for (const z of zooms) {
        const r = maxScaleFor(f, z)
        expect(r, `fit=${f} zoom=${String(z)}`).toBeGreaterThanOrEqual(f)
      }
    }
  })

  it('⛔ aucune combinaison d’entrées ne rend un non-fini (le pan deviendrait inerte, en silence)', () => {
    const fits = [null, undefined, NaN, 0, -1, 0.15, 0.94, 1, 1e6, Infinity]
    const zooms = [NaN, -1, 0, 0.1, MAX_ZOOM_FLOOR, 8, MAX_ZOOM_CEILING, Infinity]
    for (const f of fits) {
      for (const z of zooms) {
        const r = maxScaleFor(f as number | null | undefined, z)
        expect(Number.isFinite(r), `fit=${String(f)} zoom=${z}`).toBe(true)
        expect(r).toBeGreaterThan(0)
      }
    }
    // …y compris `maxZoom` omis, sur toute la gamme de fits.
    for (const f of fits) {
      const r = maxScaleFor(f as number | null | undefined)
      expect(Number.isFinite(r), `fit=${String(f)} zoom=omis`).toBe(true)
      expect(r).toBeGreaterThan(0)
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC-7 / AC-8 — les deux relations de NON-RÉGRESSION
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-7 — le zoom MINIMAL ne bouge pas : cette story ne touche que le plafond', () => {
  it('`DEFAULT_MIN_SCALE` vaut toujours 0,15', () => {
    // Valeur assertée EXPRÈS ici (contrairement aux plafonds) : AC-7 est un AC négatif dont l'objet
    // est précisément qu'elle n'ait pas bougé.
    expect(DEFAULT_MIN_SCALE).toBe(0.15)
  })

  it('le module de plafond n’expose rien qui puisse servir de plancher', () => {
    // `DENSEST_FIT_SCALE` est le pire cas du fit, pas un réglage : il DOIT rester égal au plancher
    // du noyau. S'il en divergeait, les deux relations ci-dessous mesureraient un pire cas faux.
    expect(DENSEST_FIT_SCALE).toBe(DEFAULT_MIN_SCALE)
  })
})

describe('AC-8 — l’Arbre : ce qui a été CÉDÉ, et ce qui ne se cède pas', () => {
  /**
   * ⚠️⚠️ **Constat, pas garde : l'Arbre PERD de la profondeur absolue en régime dense, et c'est
   * l'arbitrage tranché par le porteur le 2026-07-30, mesures en main.**
   *
   * Le premier jet posait `tree: 32` pour que l'ancien plafond absolu `4` reste atteignable au fit
   * plancher. La mesure l'a tué : au fit nominal (`0,72`), `×32` donne un scale de 23, et l'Arbre porte
   * 50 traits **sans** `vector-effect: non-scaling-stroke` — la capture ne montrait plus qu'un lien
   * épaissi ×23 en plein écran. Ce test **écrit la concession** pour qu'elle ne se redécouvre pas comme
   * un bug : oui, `0,15 × 8 < 4`. Il n'y a rien à réparer ici ; ce qui suit est ce qui, en revanche, ne
   * se négocie pas.
   */
  it('constat assumé : en régime dense, le scale absolu atteignable est INFÉRIEUR à l’ancien plafond', () => {
    expect(maxScaleFor(DENSEST_FIT_SCALE, DEFAULT_MAX_ZOOM_BY_REPR.tree)).toBeLessThan(DEFAULT_MAX_SCALE)
    // … et au fit NOMINAL mesuré (0,72), on atteint au contraire PLUS qu'avant — c'est la contrepartie.
    expect(maxScaleFor(0.7193, DEFAULT_MAX_ZOOM_BY_REPR.tree)).toBeGreaterThan(DEFAULT_MAX_SCALE)
  })

  /**
   * ⭐⭐ **Le cadrage focus de l'Arbre est à échelle FIXE `1,1`** (`usePanZoom.focusScale`, décision
   * porteur du 2026-06-05 : « même zoom pour tous les taxons »), et il passe par
   * `clampScale(focusScale, minScale, maxScale)`. Un plafond absolu tombé sous `1,1` **rabattrait
   * silencieusement le cadrage focus** : le clic sur un taxon ne zoomerait plus, la lignée resterait
   * illisible, et rien ne signalerait la cause.
   */
  it('le cadrage focus à échelle fixe (1,1) reste atteignable, au fit le plus dense', () => {
    expect(maxScaleFor(DENSEST_FIT_SCALE, DEFAULT_MAX_ZOOM_BY_REPR.tree)).toBeGreaterThanOrEqual(FOCUS_SCALE)
  })

  it('… et la relation tient pour TOUTE repr zoomable dont le fit peut atteindre le plancher', () => {
    // Les surfaces à cadre fixe ont un fit ≈ 0,94 par construction, mais rien ne l'impose au type :
    // un cadre dégénéré (sidebar repliée, impression) peut faire chuter le fit. Le cadrage focus doit
    // rester atteignable partout où le hook l'applique.
    //
    // ⚠️⚠️ **CORRECTION 2026-07-30 (code review) — ce test ne pouvait pas rougir.** Il comparait à
    // `DEFAULT_MIN_SCALE` (`0,15 × maxZoom > 0,15`), ce qui est vrai pour **tout** `maxZoom > 1`, donc
    // pour tout ce que `MAX_ZOOM_FLOOR = 2` autorise. Il mesurait donc une grandeur que son propre
    // titre ne mentionne pas : la borne qui compte est `focusScale`, pas le plancher de zoom. Un défaut
    // réel — une repr descendue à `×3`, légale au regard des bornes dures — le laissait vert alors que
    // le clic sur un taxon avait cessé de zoomer. La bonne borne était déjà écrite dans le test frère
    // juste au-dessus, appliquée au seul `tree` : c'est celle-là, pour les cinq.
    for (const r of REPRS_ZOOMABLES) {
      expect(maxScaleFor(DENSEST_FIT_SCALE, DEFAULT_MAX_ZOOM_BY_REPR[r]), r).toBeGreaterThanOrEqual(FOCUS_SCALE)
    }
  })

  /**
   * ⛔ **La bande dure `[MAX_ZOOM_FLOOR, MAX_ZOOM_CEILING]` n'entraîne PAS la relation ci-dessus, et ce
   * test existe pour que ce trou soit écrit plutôt que découvert par 26-15.**
   *
   * `resolveMaxZoom` accepte tout `raw` dans `[2, 40]`. Or `maxScaleFor(0,15, 2) = 0,3 < 1,1` : une
   * valeur parfaitement légale rabat le cadrage focus, exactement la panne muette que `zoomLimits.ts`
   * décrit comme « ce qui ne se négocie pas ». Seuls les **défauts** sont couverts par le test
   * précédent ; la **plage acceptée**, elle, ne l'est pas — et 26-15 est précisément la story qui
   * branche une source de valeurs arbitraires sur ce résolveur.
   *
   * Le remède n'est pas de relever `MAX_ZOOM_FLOOR` à `8` : ce serait interdire `×2`–`×7` aux quatre
   * surfaces à cadre fixe, pour qui ces valeurs sont légitimes (leur fit ne descend pas au plancher).
   * Il faut un **plancher par représentation**, dérivé de `focusScale` là où le cadrage focus existe.
   * C'est du ressort de 26-15 ; consigné en `deferred-work.md`.
   */
  it('⚠️ trou CONNU : une valeur légale de la bande dure peut rabattre le cadrage focus', () => {
    expect(resolveMaxZoom('tree', MAX_ZOOM_FLOOR)).toBe(MAX_ZOOM_FLOOR)
    expect(maxScaleFor(DENSEST_FIT_SCALE, MAX_ZOOM_FLOOR)).toBeLessThan(FOCUS_SCALE)
  })
})

/**
 * Story `backlog-arbre-vivant-plancher-dezoom` — le **plancher de recul relatif au fit**, miroir du
 * plafond de 26-14.
 *
 * ⚠️ Même discipline que le reste du fichier : les valeurs assertées sont des **contrats de repli**
 * (`DEFAULT_MIN_SCALE`) et des cas de calcul écrits à la main ; le réglage de goût
 * (`DEFAULT_MIN_ZOOM`) se lit à sa source et n'est verrouillé que par ses bornes (AC2).
 */
describe('AC1 — `minScaleFor` : multiple du fit ⇒ plancher absolu, jamais `NaN`', () => {
  it('cas nominaux : le plancher vaut `fit × minZoom`', () => {
    expect(minScaleFor(1, 0.75)).toBe(0.75)
    expect(minScaleFor(0.94, 0.75)).toBeCloseTo(0.705, 10)
    expect(minScaleFor(0.72, 0.75)).toBeCloseTo(0.54, 10)
  })

  it('le `Math.max` avec `DEFAULT_MIN_SCALE` mord : jamais sous le plancher d’aujourd’hui', () => {
    expect(minScaleFor(0.18, 0.75)).toBe(DEFAULT_MIN_SCALE)
    expect(minScaleFor(0.15, 0.75)).toBe(DEFAULT_MIN_SCALE)
  })

  it('⭐ fit non mesurable ⇒ `DEFAULT_MIN_SCALE` (la garde est un test de finitude)', () => {
    for (const fit of [null, undefined, Number.NaN, Infinity, -Infinity, 0, -1]) {
      expect(minScaleFor(fit, 0.75), String(fit)).toBe(DEFAULT_MIN_SCALE)
    }
  })

  it('⭐ `minZoom` absent, non fini, `<= 0` ou `> 1` ⇒ `DEFAULT_MIN_SCALE`', () => {
    for (const z of [undefined, Number.NaN, Infinity, 0, -0.5, 1.01]) {
      expect(minScaleFor(1, z), String(z)).toBe(DEFAULT_MIN_SCALE)
    }
  })

  it('`minZoom = 1` ⇒ le plancher EST le fit (aucun recul)', () => {
    expect(minScaleFor(0.72, 1)).toBe(0.72)
    expect(minScaleFor(2.5, 1)).toBe(2.5)
  })

  it('⛔ aucune combinaison d’entrées ne rend un non-fini ou un `<= 0`', () => {
    const fits = [null, undefined, Number.NaN, Infinity, -Infinity, -1, 0, 1e-9, 0.15, 0.72, 1, 5.64, 1e9]
    const zooms = [undefined, Number.NaN, Infinity, -Infinity, -1, 0, 1e-9, 0.5, 0.75, 1, 1.01, 40]
    for (const f of fits) {
      for (const z of zooms) {
        const v = minScaleFor(f, z)
        expect(Number.isFinite(v), `${f} × ${z}`).toBe(true)
        expect(v, `${f} × ${z}`).toBeGreaterThan(0)
      }
    }
  })
})

describe('AC2 — relations, pas valeurs : le fit reste toujours atteignable', () => {
  /** Balayage de fits mesurables, du plus dense au contenu minuscule dans un grand cadre. */
  const FITS = Array.from({ length: 200 }, (_, i) => DEFAULT_MIN_SCALE + (i * (10 - DEFAULT_MIN_SCALE)) / 199)

  it('`0 < DEFAULT_MIN_ZOOM <= 1` (lu à sa source, jamais recopié)', () => {
    expect(DEFAULT_MIN_ZOOM).toBeGreaterThan(0)
    expect(DEFAULT_MIN_ZOOM).toBeLessThanOrEqual(1)
  })

  it('⭐ `DEFAULT_MIN_SCALE <= plancher <= fit` sur tout le balayage', () => {
    for (const f of FITS) {
      const plancher = minScaleFor(f, DEFAULT_MIN_ZOOM)
      expect(plancher, `fit ${f}`).toBeGreaterThanOrEqual(DEFAULT_MIN_SCALE)
      expect(plancher, `fit ${f}`).toBeLessThanOrEqual(f)
    }
  })

  it('⭐ le plancher ne dépasse jamais le plafond, pour tout plafond légal', () => {
    const plafonds = [
      MAX_ZOOM_FLOOR,
      ...REPRS_ZOOMABLES.map((r) => DEFAULT_MAX_ZOOM_BY_REPR[r]),
      MAX_ZOOM_CEILING,
    ]
    for (const f of FITS) {
      for (const m of plafonds) {
        expect(minScaleFor(f, DEFAULT_MIN_ZOOM), `fit ${f}, ×${m}`).toBeLessThanOrEqual(maxScaleFor(f, m))
      }
    }
  })
})
