// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-2.1 — `ficheStatMobileMinWidth(key)`, miroir de `ficheStatWidth`.
 *
 * Deux gardes, deux modes d'échec distincts, tous deux MUETS :
 *
 * **G6 — exhaustivité.** Un graphique de fiche sans plancher de largeur ne casse
 * rien : il se comprime, silencieusement, sur le téléphone de quelqu'un qui ne le
 * dira jamais. La garde refuse l'ABSENCE, pas la valeur — `'fluide'` est une
 * réponse recevable (« ce graphique reste lisible à 358 px »), l'oubli ne l'est pas.
 *
 * **G7 — contrat unique.** Deux vérités sur la même question, réglées à deux
 * endroits, divergent au premier ajustement territoire sans qu'aucun test ne
 * rougisse. R1 interdit une seconde DÉCLARATION du champ ; R2 interdit une seconde
 * VALEUR pour une même clé.
 *
 * ⚠️ Les deux rideaux sont testés SUR EUX-MÊMES (`describe` « anti-tautologie ») :
 * un rideau dont le motif ne compile sur rien est vert et faux le jour de sa
 * naissance. Rétro Epic 25, B2 : toute assertion d'absence exige une assertion-témoin.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  FICHE_MOBILE_MIN_WIDTH,
  FICHE_PLACEMENT,
  FICHE_VISU_REGISTRY,
  ficheStatMobileMinWidth,
} from '../registry'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { stripComments } from '@/test/stripComments'
// Story 28-2.2 (T5) — extracteur PARTAGÉ des `statKey` enveloppés. ⛔ Ne pas en réécrire un
// second ici : le rideau R3 de `mobileScrollContainerCablage.test.ts` lit le même, et deux
// parseurs de la même balise divergeraient au premier ajout — exactement la classe de
// divergence muette que tout cet Epic combat.
import { inventaireEnveloppe, type FichierSource } from '@/test/statKeysEnveloppes'

/**
 * ⚠️ **`src/**`, PAS `src/lib/**`** — l'AC5 bornait le rideau à `src/lib`, c'est-à-dire au seul
 * répertoire où personne n'a de raison d'écrire la faute. La seconde déclaration naîtra dans un
 * COMPOSANT : 28-2.2 câble la valeur dans `FichePromotedChartCard`, et le prop-drilling
 * (`mobileMinWidth?: number` sur des props) en est la forme naturelle. Élargissement mesuré
 * gratuit : une seule occurrence dans tout `src/**`, la home légitime.
 */
const RACINE_SRC = path.join(__dirname, '..', '..', '..')
/**
 * ⛔ **R1 lit du CODE, jamais des commentaires** (`stripComments`, module partagé de `src/test/`).
 * Sans lui, la signature citée dans une docstring — `mobileMinWidth?: MobilePalier`, qui figure
 * mot pour mot dans `statsRegistry/types.ts` et dans ce fichier — compte pour une déclaration.
 * ⛔ Ne pas ré-inliner un découpage local : le registre des invariants documente sept copies
 * maison, toutes aveugles au même endroit, dont le gardien d'INV-003 sur 89 lignes de code.
 *
 * **Le discriminant est pris par la NÉGATIVE, et c'est ce qui le rend juste** : est une
 * déclaration tout ce qui n'est pas une AFFECTATION de valeur, c'est-à-dire un littéral
 * numérique nu jusqu'au bout de la ligne. Les 23 réglages territoire ont TOUS cette forme
 * (vérifié : `mobileMinWidth: <n>,`).
 *
 * ⚠️ **La formulation POSITIVE a été essayée et elle échouait des DEUX côtés** (relevée en
 * revue adverse, 6 cas sur 10) : « le `?`, ou un premier caractère non chiffré » ratait
 * `mobileMinWidth: 450 | 500` — une déclaration **requise** à type littéral, or `MobilePalier`
 * est justement une union de littéraux numériques — et ratait la déclaration coupée par
 * Prettier (`mobileMinWidth?:` seul sur sa ligne, l'union en dessous), qui est *le* format que
 * le formateur produira le jour de la vraie violation.
 *
 * ⚠️ **ANGLE MORT ASSUMÉ, borné à une forme** : `mobileMinWidth: 700` en position de
 * déclaration (type littéral, sans `?`) est **textuellement identique** à une affectation
 * d'objet. Aucune garde par ligne ne peut les séparer ; il y faudrait `ts.createSourceFile`.
 * Consigné plutôt que masqué — c'est la doctrine des angles morts d'INV-003/INV-007.
 *
 * ⚠️ **Le sens de l'erreur est choisi** : une affectation non littérale (`mobileMinWidth: PALIER`)
 * serait signalée à tort. Pour un rideau, le faux positif est le bon côté — il est bruyant, il
 * se lit, et la valve `mobile-min-width-exempt: <raison>` le libère à la ligne (patron
 * `perimetre-regne-exempt:` / `espece-key-exempt:`).
 */
const MOTIF_CHAMP = /\b['"]?mobileMinWidth['"]?\s*[!?]?\s*:/
const MOTIF_AFFECTATION = /\b['"]?mobileMinWidth['"]?\s*:\s*\d+\s*(?:[,}]|$)/
/**
 * Re-déclaration **STRUCTURELLE**, sans jamais écrire le champ suivi d'un `:`. L'idiome est
 * vivant dans ce dépôt (`statutsNomenclature.ts`, `statutsConfig.ts`, `chartMargins.ts`), donc
 * la faute est atteignable : `interface FicheVisuEntry extends Pick<StatDefinition,'mobileMinWidth'>`
 * DONNE le champ à `FicheVisuEntry`, rend la cascade à trois étapes, et n'était vue par rien.
 * ⚠️ Couvre les idiomes NOMMÉS, pas la classe : un `mapped type` exotique passe encore. Une
 * garde textuelle ne prouvera jamais une propriété de FORME du type — il y faudrait
 * `ts.createSourceFile`. Angle mort borné et consigné, doctrine INV-003/INV-007.
 */
const MOTIF_STRUCTUREL = /(?:Pick|Omit)\s*<[^>]*['"]mobileMinWidth['"]/
const VALVE = /mobile-min-width-exempt:/
function estDeclaration(ligne: string): boolean {
  if (VALVE.test(ligne)) return false
  if (MOTIF_STRUCTUREL.test(ligne)) return true
  return MOTIF_CHAMP.test(ligne) && !MOTIF_AFFECTATION.test(ligne)
}

/** Unique home légitime de la déclaration (F6). Chemin relatif à `src`. */
const HOME_DECLARATION = 'lib/statsRegistry/types.ts'

/** Recopie de l'union `MobilePalier` (non énumérable au runtime), confrontée à `STATS_REGISTRY`
 *  par le test « inventaire réel » ci-dessous — sans quoi les deux dérivent en silence. */
const PALIERS: number[] = [450, 500, 550, 600, 700]

// ⛔ `test` EXCLU au même titre que `__tests__` — et ce n'est pas une commodité (relevé en
// revue adverse le 2026-09-06). `src/test/` porte l'OUTILLAGE des gardes, dont
// `statKeysEnveloppes.ts`, qui cite `<FichePromotedChartCard` en LITTÉRAL DE CHAÎNE. Sans cette
// exclusion, le parseur se lit lui-même et prend ses propres chaînes pour des sites de rendu :
// le marcheur nourrit la garde avec l'outil de la garde. La docstring de `statKeysEnveloppes`
// AFFIRMAIT déjà cette exclusion (« vit sous un répertoire que les marcheurs de gardes
// ignorent ») ; elle était fausse, et seule une coïncidence la rendait inoffensive.
function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'test' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

/** R1, forme PURE — la même fonction sert le disque et le témoin injecté en mémoire.
 *  `stripComments` préserve les sauts de ligne à l'identique : le numéro rapporté reste juste. */
function declarations(fichiers: { chemin: string; contenu: string }[]): string[] {
  const out: string[] = []
  for (const f of fichiers) {
    const lignesBrutes = f.contenu.split('\n')
    stripComments(f.contenu)
      .split('\n')
      .forEach((l, i) => {
        // La valve se lit sur la ligne BRUTE : elle vit dans un commentaire, que le
        // découpage vient précisément d'effacer.
        if (VALVE.test(lignesBrutes[i] ?? '')) return
        if (estDeclaration(l)) out.push(`${f.chemin}:${i + 1}`)
      })
  }
  return out
}

/** R2, forme PURE — clés de la table fiche qui portent DÉJÀ une valeur territoire. */
function intersection(
  table: Record<string, unknown>,
  registre: { key: string; mobileMinWidth?: number }[],
): string[] {
  const valuees = new Set(registre.filter((s) => s.mobileMinWidth !== undefined).map((s) => s.key))
  return Object.keys(table).filter((k) => valuees.has(k))
}

/** Les graphiques réellement enveloppables en fiche : promues `kind:'chart'` ∪ natifs `kind:'chart'`.
 *
 * ⚠️ Le filtre `kind === 'chart'` sur les promues ne change rien AUJOURD'HUI (les 26 le sont
 * toutes) : il protège la promotion future d'une `kind:'table'`, rendue hors grille comme
 * `fiche.especes`, qui ne sera jamais enveloppée et rendrait G6 rouge pour rien. */
function graphiquesDeFiche(): string[] {
  const parCle = new Map(STATS_REGISTRY.map((s) => [s.key, s]))
  const promues = Object.keys(FICHE_PLACEMENT).filter((k) => parCle.get(k)?.kind === 'chart')
  const natifs = FICHE_VISU_REGISTRY.filter((e) => e.kind === 'chart').map((e) => e.key)
  return [...new Set([...promues, ...natifs])]
}

describe('28-2.1 — AC3 : cascade de `ficheStatMobileMinWidth`', () => {
  it("clé de la table à palier ⇒ le palier (assertion de VALEUR, pas de vérité)", () => {
    // ⚠️ `decouvertesAnnuelles` a QUITTÉ ce cas le 2026-09-07 (28-2.5) : elle n'est plus dans la
    // table, donc son 550 vient de l'HÉRITAGE territoire. La laisser ici faisait exercer la
    // branche 2 sous un `it()` qui prétend prouver la branche 1 — vert, et faux. Elle est
    // désormais assertée dans le cas d'héritage ci-dessous, à sa vraie place.
    expect(ficheStatMobileMinWidth('phenologie')).toBe(450)
    expect(ficheStatMobileMinWidth('groupes')).toBe(500)
    expect(ficheStatMobileMinWidth('fiche.accumulationObs')).toBe(550)
    expect(ficheStatMobileMinWidth('statutsReglementaires')).toBe(500)
    for (const cle of ['phenologie', 'groupes', 'fiche.accumulationObs', 'statutsReglementaires']) {
      expect(Object.hasOwn(FICHE_MOBILE_MIN_WIDTH, cle), `${cle} doit vivre dans la TABLE`).toBe(true)
    }
  })

  it('28-2.5 — les 3 paliers mesurés valent EXACTEMENT ce que la mesure a tranché', () => {
    // ⛔ **La seule assertion du fichier qui rougisse si on intervertit les trois valeurs.**
    // Relevé en revue adverse le 2026-09-07 : 28-2.5 a introduit trois valeurs de rendu et n'a
    // ajusté que des CARDINALITÉS (23 valuées, 19 promues, 10 indécises). Permuter 500 / 450 /
    // 550 entre `pieGroupes`, `radarComparaison` et `decouvertesAnnuelles`, ou déplacer un
    // plancher sur une quatrième stat en en retirant un, laissait toute la suite VERTE.
    // Les trois chiffres sont ceux de §T0-g du dossier de mesure, chacun le plus petit palier
    // suffisant pour SON défaut (rayon saturé / texte rétabli / années séparées).
    const territoire = (k: string) => STATS_REGISTRY.find((s) => s.key === k)?.mobileMinWidth
    expect(territoire('pieGroupes'), 'pieGroupes : rayon saturé à 500').toBe(500)
    expect(territoire('radarComparaison'), 'radarComparaison : 3 libellés rétablis à 450').toBe(450)
    expect(territoire('decouvertesAnnuelles'), 'decouvertesAnnuelles : 27 années séparées à 550').toBe(550)
    // …et la fiche les hérite, puisque G7 leur interdit une seconde vérité.
    expect(ficheStatMobileMinWidth('pieGroupes')).toBe(500)
    expect(ficheStatMobileMinWidth('radarComparaison')).toBe(450)
    expect(ficheStatMobileMinWidth('decouvertesAnnuelles')).toBe(550)
    for (const cle of ['pieGroupes', 'radarComparaison', 'decouvertesAnnuelles']) {
      expect(Object.hasOwn(FICHE_MOBILE_MIN_WIDTH, cle), `${cle} ne doit PLUS être dans la table (G7)`).toBe(false)
    }
  })

  it("clé de la table à `'fluide'` ⇒ undefined, JAMAIS la chaîne", () => {
    // ⛔ Le `??` recopié de `ficheStatWidth` laisserait passer `'fluide'` (chaîne truthy) et
    // la poserait telle quelle en `min-width` inline dans 28-2.2. C'est la seule ligne de la
    // story qu'une relecture distraite peut « harmoniser » en cassant tout.
    // ⛔ **La population est DÉRIVÉE de la table, jamais recopiée à la main.** Elle l'était
    // jusqu'au 2026-09-07, et 28-2.5 a dû l'éditer pour en retirer `radarComparaison` et
    // `pieGroupes` (passées à un plancher CÔTÉ TERRITOIRE, donc retirées de la table par G7) :
    // une liste littérale qu'une story doit maintenir est une liste qu'une story oubliera, et
    // la prochaine clé `'fluide'` n'y entrerait que si quelqu'un y pense — sur le rideau que ce
    // fichier décrit lui-même comme « la seule ligne qu'une relecture distraite peut casser ».
    const fluides = Object.keys(FICHE_MOBILE_MIN_WIDTH).filter((k) => FICHE_MOBILE_MIN_WIDTH[k] === 'fluide')
    // ⛔ Garde anti-passage-à-vide : une table sans aucun `'fluide'` rendrait la boucle
    // triviale et ce test vert sans avoir rien exercé.
    expect(fluides.length, "la table doit porter au moins un `'fluide'` à exercer").toBeGreaterThan(0)
    for (const cle of fluides) {
      expect(ficheStatMobileMinWidth(cle), `${cle} doit résoudre undefined`).toBeUndefined()
    }
  })

  it('clé promue valuée côté territoire ⇒ la valeur TERRITOIRE (héritage)', () => {
    // Témoin de B2 : sans ces deux-là, « fluide rend undefined » ne prouve rien.
    expect(ficheStatMobileMinWidth('calendarObs')).toBe(700)
    expect(ficheStatMobileMinWidth('listesRouges')).toBe(450)
    // …et c'est bien le territoire qui pilote (preuve de la dérivation, patron `ficheStatWidth`).
    expect(STATS_REGISTRY.find((s) => s.key === 'calendarObs')?.mobileMinWidth).toBe(700)
    expect(STATS_REGISTRY.find((s) => s.key === 'listesRouges')?.mobileMinWidth).toBe(450)
  })

  it('héritage territoire vérifié sur TOUTES les promues hors table (pas seulement deux)', () => {
    // ⚠️ Ce test recopie l'étape 2 de l'implémentation : il ne prouve PAS la valeur (ce sont
    // les deux ancres chiffrées du test précédent qui le font), il prouve le CÂBLAGE — qu'aucune
    // promue ne se voit attribuer autre chose que sa valeur territoire. Deux garde-fous
    // l'empêchent de passer à vide, ce qu'il faisait avant la revue : le compte de clés
    // réellement traversées, et le compte de celles dont la valeur est DÉFINIE (une assertion
    // `undefined === undefined` validerait silencieusement l'état que G6 interdit).
    let vues = 0
    let definies = 0
    for (const key of Object.keys(FICHE_PLACEMENT)) {
      if (Object.hasOwn(FICHE_MOBILE_MIN_WIDTH, key)) continue
      vues++
      const territoire = STATS_REGISTRY.find((s) => s.key === key)?.mobileMinWidth
      if (territoire !== undefined) definies++
      expect(ficheStatMobileMinWidth(key), `plancher fiche de ${key}`).toBe(territoire)
    }
    expect(vues, 'la boucle doit traverser les 19 promues valuées').toBe(19)
    expect(definies, 'aucune ne doit valoir undefined des deux côtés').toBe(19)
  })

  it('clé inconnue ⇒ undefined', () => {
    expect(ficheStatMobileMinWidth('inconnu')).toBeUndefined()
  })

  it("une clé d'Object.prototype ⇒ undefined, jamais une FONCTION", () => {
    // `FICHE_MOBILE_MIN_WIDTH` est un littéral d'objet : sans `Object.hasOwn`, la branche
    // `declare !== undefined` renvoyait `Object.prototype.toString` — une fonction, depuis une
    // signature `number | undefined`. Aucune clé de registre ne s'appelle ainsi ; le contrat de
    // retour doit être vrai pour TOUTE chaîne, c'est ce que le type promet à 28-2.2.
    for (const cle of ['toString', 'valueOf', 'constructor', 'hasOwnProperty', '__proto__', '']) {
      expect(ficheStatMobileMinWidth(cle), `clé ${JSON.stringify(cle)}`).toBeUndefined()
    }
  })

  it('type de retour : `number | undefined`, jamais une chaîne', () => {
    for (const cle of [...graphiquesDeFiche(), 'inconnu']) {
      const v = ficheStatMobileMinWidth(cle)
      expect(v === undefined || typeof v === 'number', `${cle} rend ${JSON.stringify(v)}`).toBe(true)
    }
  })
})

describe('28-2.1 — AC2 : la table est complète et sans orphelin', () => {
  it('porte EXACTEMENT les 10 clés indécises (7 promues sans valeur territoire + 3 natifs)', () => {
    const parCle = new Map(STATS_REGISTRY.map((s) => [s.key, s]))
    const attendues = [
      ...Object.keys(FICHE_PLACEMENT).filter(
        (k) => parCle.get(k)?.kind === 'chart' && parCle.get(k)?.mobileMinWidth === undefined,
      ),
      ...FICHE_VISU_REGISTRY.filter((e) => e.kind === 'chart').map((e) => e.key),
    ]
    expect(Object.keys(FICHE_MOBILE_MIN_WIDTH).sort()).toEqual([...new Set(attendues)].sort())
    expect(Object.keys(FICHE_MOBILE_MIN_WIDTH)).toHaveLength(10)
  })

  it('zéro orphelin : toute clé de la table est un graphique de fiche réel', () => {
    const reels = new Set(graphiquesDeFiche())
    for (const cle of Object.keys(FICHE_MOBILE_MIN_WIDTH)) {
      expect(reels, `${cle} n'est pas un graphique de fiche`).toContain(cle)
    }
  })

  it("les 5 paliers sont l'INVENTAIRE RÉEL des réglages territoire, pas une échelle inventée", () => {
    // ⚠️ L'union `MobilePalier` n'est pas énumérable au runtime : `PALIERS` la recopie
    // forcément. Ce qui empêche la recopie de dériver n'est donc PAS un `satisfies`, c'est
    // cette confrontation à la source que l'union prétend décrire. Sans elle, l'affirmation
    // centrale de la story (« l'inventaire réel des réglages ») n'était testée nulle part.
    const reels = [...new Set(STATS_REGISTRY.map((s) => s.mobileMinWidth).filter((v) => v !== undefined))]
    expect(reels.sort((a, b) => a - b)).toEqual(PALIERS)
    expect(STATS_REGISTRY.filter((s) => s.mobileMinWidth !== undefined)).toHaveLength(23)
  })

  it("les valeurs de la table sont un palier de l'union ou le sentinel 'fluide' — pas de valeur libre", () => {
    for (const [cle, v] of Object.entries(FICHE_MOBILE_MIN_WIDTH)) {
      expect(v === 'fluide' || PALIERS.includes(v as number), `${cle} = ${v}`).toBe(true)
    }
  })
})

describe('28-2.1 — AC4 / G6 : aucune décision muette', () => {
  it('chaque graphique de fiche a un plancher OU un `fluide` explicite', () => {
    const muettes = graphiquesDeFiche().filter(
      (cle) => ficheStatMobileMinWidth(cle) === undefined && FICHE_MOBILE_MIN_WIDTH[cle] !== 'fluide',
    )
    expect(
      muettes,
      `Ces graphiques de fiche n'ont AUCUN plancher de largeur mobile :\n  ${muettes.join('\n  ')}\n` +
        `→ déclarer un palier ou \`'fluide'\` dans \`FICHE_MOBILE_MIN_WIDTH\` ` +
        `(src/lib/fiches/registry.ts). \`'fluide'\` est une affirmation testable ` +
        `(« ce graphique reste lisible à 358 px »), pas un aveu d'indécision.`,
    ).toEqual([])
  })

  it('la garde voit bien les 29 graphiques — compte EXACT, pas un plancher', () => {
    // ⚠️ Un `toBeGreaterThanOrEqual(29)` calibré sur le compte du jour est mort à la première
    // promotion : à 30 graphiques, la disparition d'une clé le ramène à 29 et le seuil l'absout
    // définitivement. Or c'était le SEUL détecteur de ce cas — voir le test suivant, qui en
    // ferme la cause plutôt que le symptôme.
    expect(
      graphiquesDeFiche().length,
      'si une story promeut ou retire un graphique de fiche, mettre ce nombre à jour SCIEMMENT',
    ).toBe(29)
  })

  it('aucune clé promue ne disparaît EN SILENCE du registre territoire', () => {
    // `graphiquesDeFiche` filtre sur `STATS_REGISTRY[key].kind === 'chart'` : une clé de
    // `FICHE_PLACEMENT` absente du registre territoire (renommage, retrait) rend `undefined`,
    // n'est donc pas 'chart', et sort du dénominateur SANS BRUIT — elle disparaît aussi des
    // clés attendues d'AC2 et de G6. Elle ne se voyait qu'au compte total, c'est-à-dire nulle
    // part. Ici la cause est nommée, et le message désigne la clé.
    const parCle = new Set(STATS_REGISTRY.map((s) => s.key))
    const fantomes = Object.keys(FICHE_PLACEMENT).filter((k) => !parCle.has(k))
    expect(
      fantomes,
      `Ces clés promues n'existent plus dans STATS_REGISTRY :\n  ${fantomes.join('\n  ')}\n` +
        `→ soit la clé a été renommée côté territoire et FICHE_PLACEMENT doit suivre, ` +
        `soit elle a été retirée et sa ligne de promotion aussi.`,
    ).toEqual([])
  })
})

describe('28-2.1 — AC5 / G7 : jamais deux vérités', () => {
  it("R1 — `mobileMinWidth?:` n'est déclaré qu'une fois dans src/lib/**", () => {
    const fichiers = fichiersTs(RACINE_SRC).map((f) => ({
      chemin: path.relative(RACINE_SRC, f),
      contenu: fs.readFileSync(f, 'utf8'),
    }))
    const hors = declarations(fichiers).filter((d) => !d.startsWith(`${HOME_DECLARATION}:`))
    expect(
      hors,
      `Le champ \`mobileMinWidth\` est déclaré ailleurs que dans ${HOME_DECLARATION} :\n  ${hors.join('\n  ')}\n` +
        `→ une seconde déclaration (par exemple sur \`FicheVisuEntry\`) crée deux vérités sur la ` +
        `même question ; la cascade de 28-2.1 a DEUX étapes, pas trois (D2/F2).`,
    ).toEqual([])
    // Témoin : le home réel est bien vu par le motif.
    expect(declarations(fichiers).some((d) => d.startsWith(`${HOME_DECLARATION}:`))).toBe(true)
  })

  it('R2 — intersection vide avec les clés déjà valuées côté territoire', () => {
    const doublons = intersection(FICHE_MOBILE_MIN_WIDTH, STATS_REGISTRY)
    expect(
      doublons,
      `Ces clés portent une valeur DANS LES DEUX registres :\n  ${doublons.join('\n  ')}\n` +
        `→ \`FICHE_MOBILE_MIN_WIDTH\` COMBLE une absence, elle n'ÉCRASE jamais une valeur ` +
        `territoire (D1). Retirer la ligne fiche, ou corriger la valeur territoire.`,
    ).toEqual([])
    // Témoin de CÂBLAGE, symétrique de celui de R1 : sur un `STATS_REGISTRY` vidé ou mocké,
    // l'intersection serait vide et le rideau vert à vide. R1 avait le sien, R2 pas.
    expect(
      STATS_REGISTRY.filter((s) => s.mobileMinWidth !== undefined).length,
      'R2 doit voir des clés valuées, sinon elle passe à vide',
    ).toBe(23)
  })
})

describe('28-2.1 — anti-tautologie : les deux rideaux mordent', () => {
  // ⚠️ Ces cas sont la TABLE DE VÉRITÉ COMPLÈTE du discriminant, pas un échantillon.
  // La version précédente en couvrait 3 sur 4 et omettait exactement celui qui échouait :
  // « sans `?` ET type littéral numérique ». Un témoin qui n'exerce que les cas gérés par
  // l'implémentation est un témoin de complaisance.
  it.each([
    ['  mobileMinWidth?: MobilePalier', true, 'optionnelle, type nommé'],
    ['  mobileMinWidth: MobilePalier', true, 'REQUISE, type nommé'],
    ['  mobileMinWidth?: 450 | 500', true, 'optionnelle, type littéral'],
    ['  mobileMinWidth: 450 | 500', true, 'REQUISE, type littéral ⇠ le cas qui échouait'],
    ['  mobileMinWidth?:', true, 'coupée par Prettier, union en dessous'],
    ['  mobileMinWidth ?: MobilePalier', true, 'espace avant le `?`'],
    ['    mobileMinWidth: 450,', false, 'affectation nue — les 23 réglages territoire'],
    ['    mobileMinWidth: 700', false, 'affectation nue sans virgule'],
    ['    return s?.mobileMinWidth', false, 'simple LECTURE du champ'],
    // Formes relevées en revue adverse — toutes vérifiées atteignables.
    ["  'mobileMinWidth'?: MobilePalier", true, 'clé de propriété QUOTÉE'],
    ['  "mobileMinWidth": number', true, 'clé quotée en guillemets doubles'],
    ['  mobileMinWidth!: number', true, "assertion d'affectation définie"],
    ["  extends Pick<StatDefinition, 'mobileMinWidth'> {", true, 'STRUCTURELLE, sans écrire le `:`'],
    ["  type E = Base & Omit<S, 'x'> & Pick<S, 'mobileMinWidth'>", true, 'structurelle par intersection'],
    ['    { key: k, mobileMinWidth: 450 }', false, 'affectation en fin dobjet sur une ligne'],
    ['    mobileMinWidth: 500, key: k,', false, 'affectation suivie dune autre clé'],
  ])('R1 — %s ⇒ déclaration=%s (%s)', (ligne, attendu) => {
    expect(declarations([{ chemin: 'x.ts', contenu: `${ligne}\n` }]).length > 0).toBe(attendu)
  })

  it('R1 — le numéro de ligne rapporté est juste (stripComments préserve les sauts)', () => {
    const src = '// entete\n// entete\n  mobileMinWidth?: MobilePalier\n'
    expect(declarations([{ chemin: 'fiches/types.ts', contenu: src }])).toEqual(['fiches/types.ts:3'])
  })

  it("R1 — une signature CITÉE EN COMMENTAIRE n'est pas une déclaration", () => {
    // Le contre-exemple existe pour de bon : la docstring de `statsRegistry/types.ts` cite la
    // signature mot pour mot. Sans `stripComments`, la garde accusait sa propre home.
    const doc = [
      // Docstring COMPLÈTE, avec son ouvrant : c'est la forme exacte de `statsRegistry/types.ts`.
      { chemin: 'a.ts', contenu: '/**\n * Le champ tel qu il se DÉCLARE (`mobileMinWidth?: MobilePalier`).\n */\n' },
      { chemin: 'b.ts', contenu: '// ⛔ ne jamais ajouter mobileMinWidth?: number ailleurs\n' },
      { chemin: 'c.ts', contenu: '/* mobileMinWidth: MobilePalier */\n' },
    ]
    expect(declarations(doc)).toEqual([])
  })

  it('R1 — la valve libère une ligne, et elle seule', () => {
    const avec = '  mobileMinWidth: PALIER_DEFAUT, // mobile-min-width-exempt: affectation calculée\n'
    expect(declarations([{ chemin: 'a.ts', contenu: avec }])).toEqual([])
    const sans = '  mobileMinWidth: PALIER_DEFAUT,\n'
    expect(declarations([{ chemin: 'a.ts', contenu: sans }])).toEqual(['a.ts:1'])
  })

  it('R2 signale une clé doublement valuée injectée en mémoire', () => {
    expect(
      intersection({ calendarObs: 550, phenologie: 450 }, [
        { key: 'calendarObs', mobileMinWidth: 700 },
        { key: 'phenologie' },
      ]),
    ).toEqual(['calendarObs'])
  })
})

/**
 * Story 28-2.2 (T5, D5) — **le dénominateur de G6 devient FACTUEL**, et l'item différé
 * **28-2.1-B** se ferme ici.
 *
 * G6 garde un ensemble **POSTULÉ** : les `kind:'chart'` des deux registres. C'est tout ce
 * qu'elle pouvait faire en 28-2.1 — le résolveur n'avait alors AUCUN consommateur. L'item
 * différé le dit mot pour mot : *« un rideau d'exhaustivité qui ne dérive pas du site de rendu
 * ne peut prouver que ce qu'il postule, et le site de rendu naît en 28-2.2 »*.
 *
 * Il naît sous la meilleure forme possible : les 29 `statKey=` passés à
 * `<FichePromotedChartCard>` sont TOUS des chaînes littérales, dans trois fichiers.
 * L'ensemble réellement enveloppé est donc **lisible sur disque** — 27 clés distinctes — et
 * l'inclusion `enveloppé ⊆ gardé` devient un fait vérifié, non une hypothèse.
 *
 * ⚠️ **Le sens de l'inclusion compte, et l'écart est ASSUMÉ.** G6 garde 29 clés, le rendu en
 * enveloppe 27. Les deux en écart sont `fiche.statutsDetail` et `fiche.repartitionLr` : elles
 * sont rendues par `BlocStatutsEspece` / `BlocRepartitionLr`, jamais par la card promue (F3 de
 * 28-2.1, `BlocRepartitionLr` la refuse nommément). ⛔ Ne PAS « corriger » l'asymétrie en
 * retirant ces deux lignes de la table : leur `'fluide'` est un **fait** aujourd'hui, et
 * redeviendra une **décision** le jour où une story les promeut dans la card.
 *
 * ⚠️ Le rideau symétrique — « aucune clé enveloppée n'échappe à G6 », celui qui MORD — vit dans
 * `src/components/__tests__/mobileScrollContainerCablage.test.ts` (R3), au plus près du
 * câblage. Ici, c'est le TÉMOIN : il nomme l'écart et sa raison, pour que la prochaine personne
 * ne le prenne ni pour un oubli ni pour un bug.
 */
describe('28-2.2 — le dénominateur FACTUEL de G6 (ferme 28-2.1-B)', () => {
  const RACINE_SRC = path.join(__dirname, '..', '..', '..')

  /** Les trois fichiers qui montent la card promue (F1). Lus, jamais postulés. */
  function sourcesDuRendu(): FichierSource[] {
    return fichiersTs(RACINE_SRC).map((f) => ({
      chemin: path.relative(RACINE_SRC, f).split(path.sep).join('/'),
      contenu: fs.readFileSync(f, 'utf8'),
    }))
  }

  const inventaire = inventaireEnveloppe(sourcesDuRendu())

  it("l'ensemble ENVELOPPÉ est un sous-ensemble de l'ensemble GARDÉ", () => {
    const garde = new Set(graphiquesDeFiche())
    const horsGarde = inventaire.cles.filter((k) => !garde.has(k))
    expect(
      horsGarde,
      'une clé enveloppée hors du périmètre de G6 est un graphique que la garde ne peut pas ' +
        'obliger à déclarer un plancher : son oubli serait muet.',
    ).toEqual([])
  })

  it("les 2 clés en ÉCART sont nommées, avec leur raison (jamais un silence)", () => {
    const enveloppees = new Set(inventaire.cles)
    const gardeesNonEnveloppees = graphiquesDeFiche()
      .filter((k) => !enveloppees.has(k))
      .sort()
    // ⚠️ Assertion d'ÉGALITÉ, pas de longueur : le jour où une story promeut l'une des deux
    // dans la card promue, ce test rougit et exige qu'on écrive la nouvelle vérité.
    expect(
      gardeesNonEnveloppees,
      "l'écart entre l'ensemble gardé (29) et l'ensemble enveloppé (27) doit rester CELUI-CI : " +
        'deux natifs rendus hors card promue (`BlocStatutsEspece`, `BlocRepartitionLr`). ' +
        'Tout autre écart est une clé qui a cessé — ou commencé — d’être enveloppée.',
    ).toEqual(['fiche.repartitionLr', 'fiche.statutsDetail'])
    // Et leur `'fluide'` est bien un FAIT (elles ne passent par aucun conteneur), pas une
    // préférence de rendu : c'est ce que dit la table, c'est ce que dit le disque.
    for (const cle of gardeesNonEnveloppees) {
      expect(FICHE_MOBILE_MIN_WIDTH[cle], `${cle} doit rester 'fluide'`).toBe('fluide')
    }
  })

  it('F1 — 29 sites de rendu, 27 clés distinctes, aucune expression dynamique', () => {
    expect(inventaire.sites.length, 'sites de rendu').toBe(29)
    expect(inventaire.cles.length, 'clés distinctes').toBe(27)
    expect(
      inventaire.dynamiques,
      'un `statKey` non littéral ferait DISPARAÎTRE son site du dénominateur, sans rien casser.',
    ).toEqual([])
  })
})
