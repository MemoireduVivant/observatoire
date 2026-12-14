// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de non-régression de la story `backlog-statuts-c3` — **l'observatoire n'affirme
 * jamais une absence de menace qu'il n'a pas constatée**.
 *
 * Ce que C3 a supprimé : la fiche taxon rendait, sous le seuil de masse statuts, une mention
 * sobre dont la forme `0` faisait dire « tout va bien » à une donnée qui dit « je ne sais
 * pas ». Mesuré sur une base réelle : **2 641 taxons observés sur 8 087 portent un statut** — les
 * deux tiers du territoire n'ont aucune ligne de Liste Rouge. Une absence de ligne recouvre
 * quatre situations (pas de menace / pas assez d'observations / Listes Rouges non seedées sur
 * ce tenant / espèces non évaluées), et la mention n'en distinguait aucune : elle penchait
 * systématiquement du côté « rien à protéger ici ».
 *
 * ⚠️ **Pourquoi un scan et pas un test comportemental.** Le libellé fautif n'était couvert que
 * par un test qui l'assertait *verbatim* — donc vert par construction, y compris le jour où la
 * phrase est devenue un contresens. La faute que cette garde doit attraper est une **renaissance
 * ailleurs** : un libellé de remplacement écrit de bonne foi dans un composant NEUF (une card
 * territoire, un KPI, une pilule), là où une liste de fichiers surveillés serait aveugle.
 * Auto-découvrante sur tout `src/**`, elle mord sur le site neuf.
 *
 * ⚠️ **Ce qu'elle NE garantit PAS**, et il faut le lire avant de se rassurer sur son vert.
 * C'est un grep LIGNE À LIGNE : elle couvre les formes littérales tenant sur une ligne, pas la
 * classe entière. Trois évasions connues, aucune théorique :
 *   1. le libellé **assemblé à l'exécution** (`` `${n} espèce${s} menacée${s}` `` avec `n === 0`)
 *      — c'est exactement pourquoi la story a exigé la SUPPRESSION du calcul, pas sa correction ;
 *   2. le libellé **coupé par Prettier** dès qu'il dépasse `printWidth` — `<span>Aucune espèce
 *      \n menacée</span>` en JSX, ou `'Aucune espèce ' + \n 'menacée'`. C'est la forme que
 *      prendra *mécaniquement* un libellé de remplacement un peu long, donc l'évasion la plus
 *      probable en pratique ;
 *   3. le compteur **rendu par valeur** (`value={nbMenacees}` avec un `label="Menacées"`) —
 *      la tuile KPI territoire consignée en `deferred-work.md` est précisément de cette forme.
 * Ne pas lire son vert comme « aucune affirmation d'absence ne peut renaître » : il dit
 * seulement qu'aucun *littéral mono-ligne* n'en porte une.
 *
 * Valve, bornée à la ligne : `menace-absence-exempt: <raison>`.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { stripComments } from '@/test/stripComments'

const SRC_ROOT = path.resolve(__dirname, '../../..')
/**
 * ⚠️ `e2e/` est scanné AUSSI, et ce n'est pas du zèle : le « piège de recherche » de la story
 * désigne l'E2E comme le vecteur le plus traître (un `expect(page.getByText('…'))` sur la
 * mention tombe en CI et pas en local). Une garde qui s'arrête à `src/**` laisserait
 * précisément la porte que la story dit redouter.
 */
const E2E_ROOT = path.resolve(SRC_ROOT, '../e2e')
const SCAN_ROOTS = [SRC_ROOT, E2E_ROOT].filter((p) => fs.existsSync(p))
/**
 * ⚠️ `.snap` inclus. Le « piège de recherche » de la story nomme TROIS vecteurs : l'E2E
 * (couvert par `E2E_ROOT`), le `data-testid` (hors portée d'un grep par nature) et le
 * **snapshot** — qui était le seul des trois à être à la fois nommé et laissé dehors. Un
 * snapshot est du JS (`module.exports`), donc `stripComments` s'y applique tel quel. Aucun
 * n'en contient aujourd'hui : la porte était ouverte, pas encore franchie.
 */
const SCAN_EXTENSIONS = ['.ts', '.tsx', '.snap']

/**
 * Ce fichier est exclu de son propre scan : il PARLE des motifs interdits (header, exemples,
 * messages d'erreur — tous des littéraux violants, c'est le prix d'un contrôle anti-tautologie
 * honnête). Un test qui se dénonce lui-même rougit à sa naissance, et la première réaction
 * serait de le supprimer — exactement le résultat qu'on veut éviter.
 *
 * ⚠️ Cette exclusion est donc PORTEUSE : déplacer ou renommer ce fichier sans mettre `SELF` à
 * jour le fait se dénoncer lui-même. Le nom est comparé au chemin relatif à `src/`.
 */
const SELF = 'lib/visu/__tests__/absenceDeMenaceInterdite.test.ts'

/** Valve consciente, bornée à la ligne (idiome projet : `espece-key-exempt`, `perimetre-regne-exempt`). */
const VALVE = ['menace', 'absence', 'exempt'].join('-') + ':'
/** …et reconnue seulement APRÈS un `//` : une valve doit être une décision écrite, pas une donnée. */
const VALVE_EN_COMMENTAIRE = new RegExp(`//[^\\n]*${VALVE}`)

/** Racine du champ lexical, accentuée ou non, tous genres/nombres : menac(e|é|ée|és|ées). */
const MENAC = 'menac'

/**
 * Fenêtre entre le quantificateur et la racine. Elle couvre la formule courte
 * (« aucune espèce menacée ») **et la phrase** — « Aucune des espèces observées ici n'est
 * menacée » fait 29 caractères d'écart et passait sous une fenêtre de 24, alors que c'est
 * précisément la tournure d'un libellé rédigé plutôt que d'une étiquette. 48 est un plafond
 * sûr ICI et nulle part ailleurs : c'est la classe positive qui le rend sûr (voir ci-dessous),
 * puisqu'elle ne peut de toute façon pas traverser une frontière de phrase ni de la
 * ponctuation de code.
 *
 * ⚠️ **Classe POSITIVE (lettres, blancs, apostrophes, trait d'union), pas la classe négative
 * `[^.!?\n]`** — c'est ce qui sépare une PHRASE d'une EXPRESSION. Le motif 3 s'était donné
 * beaucoup de mal pour ne pas mordre sur `pctMenacees: 0` ; ses voisins à classe négative
 * réintroduisaient exactement le risque en laissant passer la ponctuation de code. Relevé en
 * revue adverse, sur trois formes parfaitement innocentes que la garde signalait :
 *   `n === 0 ? 0 : menacees.length` · `if (nb === 0 && menaceLevel > 1)` · `{ nb: 0 } as MenaceStats`
 * Une garde qui crie au loup finit désactivée — et le vrai contresens repasse avec elle.
 * Exige le flag `u` (cf. `scanText`) : `\p{L}` est sans effet sans lui.
 */
const FENETRE = "[\\p{L}\\s'’-]{0,48}"

/**
 * Les formes d'affirmation d'absence. Chacune est une phrase qu'un lecteur non spécialiste
 * lit comme « ce territoire ne compte pas d'espèce menacée » — alors que la donnée dit
 * seulement « aucune ligne de Liste Rouge n'a été trouvée ici ».
 */
const MOTIFS: ReadonlyArray<{ id: string; source: string; exemple: string }> = [
  {
    id: 'aucun(e) … menacé(e)',
    source: `\\baucune?s?\\b${FENETRE}${MENAC}`,
    exemple: 'Aucune espèce menacée',
  },
  {
    /**
     * `d['’\s]` couvre l'élision (« pas d'espèce ») ; `de?s?` couvre les formes non élidées
     * (« pas de menace », « pas des espèces menacées ») — relevé en revue adverse, où
     * « Pas de menace identifiée » passait entre les mailles alors que c'est la tournure la
     * plus naturelle des deux.
     */
    id: "pas d(e/')… menacé(e)",
    source: `\\bpas\\s+d(?:e?s?\\b|['’])${FENETRE}${MENAC}`,
    exemple: "Pas d'espèce menacée",
  },
  {
    /**
     * ⚠️ Trois pièges, les deux premiers relevés par les contrôles ci-dessous (vrais positifs
     * pour (1), faux positifs pour (2)).
     * (1) `\w` ne matche PAS les accents en JS : `menac\w*` s'arrête net devant le `é` de
     *     « menacées ». D'où la classe négative, qui traverse la terminaison accentuée.
     * (2) L'ESPACE avant les deux-points n'est pas une coquetterie — c'est ce qui distingue
     *     le libellé français « Espèces menacées : 0 » d'une propriété d'objet
     *     (`pctMenacees: 0`, `taux_menacees: 0`), présente dans les fixtures de plusieurs
     *     tests. Sans elle, la garde crie au loup sur du code innocent et finit désactivée.
     * (3) Le `=` est VOLONTAIREMENT hors motif : `let nbMenacees = 0` est une initialisation
     *     de compteur, pas un libellé — trois occurrences légitimes mesurées dans `src/**`.
     *     Un libellé d'interface ne s'écrit pas « Espèces menacées = 0 ».
     */
    id: 'menacées : 0',
    source: `${MENAC}[^:\\n]{0,12}\\s:\\s*0\\b`,
    exemple: 'Espèces menacées : 0',
  },
  {
    /**
     * Jumeau du précédent SANS l'espace avant les deux-points — typographie courante en JSX
     * (« Espèces menacées: 0 »), et angle mort mesuré en revue. Ce qui rend le motif sûr ici,
     * c'est l'exigence de la terminaison ACCENTUÉE : un identifiant JS ne porte pas d'accent,
     * donc `pctMenacees: 0` reste innocenté sans avoir besoin de l'espace.
     */
    id: 'menacées: 0 (accentué, sans espace)',
    source: 'menacée?s?\\s*:\\s*0\\b',
    exemple: 'Espèces menacées: 0',
  },
  {
    /**
     * ⚠️ Le motif le plus glissant de la série : `0` est omniprésent en code. La classe
     * POSITIVE est ce qui le rend tenable — `if (nb === 0 && menaceLevel > 1)` et
     * `nb === 0 ? 0 : menacees.length` sont du code innocent, et ils vivent exactement dans le
     * voisinage de `KpiCards.tsx` où le correctif de la tuile « Menacées » sera écrit.
     */
    id: '0 … menacé(e)',
    source: `\\b0\\s${FENETRE}${MENAC}`,
    exemple: '0 espèce menacée',
  },
  {
    /** Même affirmation, autre quantificateur — la classe se ferme à coût nul. */
    id: 'zéro … menacé(e)',
    source: `\\bz[ée]ro\\b${FENETRE}${MENAC}`,
    exemple: 'Zéro espèce menacée',
  },
  {
    /**
     * Ordre inversé : le sujet d'abord, le quantificateur ensuite (« menacées : aucune »).
     * Seul motif dont la fenêtre admet `:` — c'est sa ponctuation naturelle, et le sens de
     * lecture (racine PUIS quantificateur) rend improbable la silhouette d'expression qui
     * piégeait son symétrique.
     */
    id: 'menacé(e) … aucun(e)',
    source: `${MENAC}[\\p{L}\\s'’:-]{0,48}\\baucune?s?\\b`,
    exemple: 'Espèces menacées : aucune',
  },
  {
    /**
     * ⚠️ Le champ lexical ne se réduit PAS à « menac ». « En danger » est le libellé UICN lui-même
     * (`EN`), donc la formulation qu'un rédacteur bien intentionné choisira le plus naturellement
     * pour éviter de répéter « menacé » — et elle échappait à tous les motifs ci-dessus. Relevé
     * en revue adverse.
     */
    id: 'aucun(e) … en danger',
    source: `\\b(?:aucune?s?|z[ée]ro|pas\\s+d(?:e?s?\\b|['’]))${FENETRE}en\\s+danger`,
    exemple: 'Aucune espèce en danger',
  },
  {
    id: 'territoire non concerné',
    source: '\\bterritoire\\s+non\\s+concern',
    exemple: 'Territoire non concerné',
  },
]

/**
 * ⚠️ **Découpage PARTAGÉ** (`src/test/stripComments.ts`) — ce fichier en portait une copie, et
 * la revue adverse a montré que la copie s'était refermée mal DEUX fois : d'abord le `/*` en
 * littéral, puis le même trou par la porte du template multi-lignes (un backtick ouvert ligne N
 * est inconnu de la ligne N+1). Sonde de mutation : **85 fichiers et plus de 1 000 lignes**
 * encore aveugles après la première réparation — dont `EspecesPageClient.tsx`,
 * `Zone5Especes.tsx`, `ChoroplethLegend.tsx`, c'est-à-dire des composants qui RENDENT des
 * libellés.
 *
 * Le dépôt portait **sept** découpages maison partageant cet angle mort, celui du gardien
 * d'INV-003 compris. Une garde de justesse éditoriale n'avait aucune raison d'avoir le sien :
 * `improve-once-benefit-both`.
 *
 * Ce que le module garantit et dont la garde dépend ici : les commentaires deviennent des
 * espaces, **les sauts de ligne sont préservés à l'identique** (sinon la valve, lue sur la
 * ligne brute, ne s'aligne plus et le rapport accuse un innocent), et le contenu des chaînes
 * est conservé (c'est la matière à scanner).
 */

interface Violation {
  file: string
  ligne: number
  motif: string
  extrait: string
}

function walk(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next') continue
      walk(full, acc)
    } else if (SCAN_EXTENSIONS.includes(path.extname(entry.name))) {
      acc.push(full)
    }
  }
  return acc
}

/**
 * Cœur du scanner, EXTRAIT exprès de `scan()` pour que les contrôles ci-dessous puissent le
 * traverser en entier — `stripComments` et la lecture de valve comprises.
 *
 * ⚠️ C'est la leçon de la revue adverse : des contrôles qui n'exerçaient que `new RegExp(…)`
 * laissaient passer toute régression de `stripComments`, de `walk` ou de la valve. `scan()`
 * rendait alors `[]`, les trois tests restaient verts, et la garde était décorative sans que
 * personne l'apprenne. Un témoin doit franchir le même chemin que le code réel.
 */
export function scanText(source: string, rel: string): Violation[] {
  const violations: Violation[] = []
  /**
   * ⚠️ Normalisation NFC AVANT tout matching. Les motifs qui exigent la terminaison accentuée
   * (« menacées: 0 ») comparent au codepoint précomposé `é` (U+00E9) ; en NFD — ce que produit
   * un copier-coller depuis macOS — c'est `e` + U+0301, et le motif ne voit rien. Deux chaînes
   * visuellement IDENTIQUES, l'une détectée et l'autre non : l'angle mort le plus indétectable
   * de la série, puisqu'il est invisible à la relecture. Mesuré en revue adverse.
   */
  const brutes = source.normalize('NFC').split('\n')
  const lignes = stripComments(brutes.join('\n')).split('\n')
  lignes.forEach((ligne, i) => {
    // ⚠️ La valve est lue sur la ligne BRUTE : elle s'écrit en commentaire de fin de ligne,
    // que `stripComments` vient précisément de retirer. Elle est bornée à SA ligne — un
    // `includes` sur le fichier entier la transformerait en interrupteur général. Et elle
    // n'est reconnue QU'EN COMMENTAIRE : un `includes` nu se laissait éteindre par une simple
    // donnée (`const doc = 'menace-absence-exempt: exemple' + 'Aucune espèce menacée'`), donc
    // par une doc ou un fixture qui se contente de CITER le nom de la valve.
    if (VALVE_EN_COMMENTAIRE.test(brutes[i] ?? '')) return
    for (const motif of MOTIFS) {
      if (new RegExp(motif.source, 'iu').test(ligne)) {
        violations.push({ file: rel, ligne: i + 1, motif: motif.id, extrait: ligne.trim().slice(0, 160) })
        return
      }
    }
  })
  return violations
}

function fichiersScannes(): string[] {
  return SCAN_ROOTS.flatMap((root) => walk(root))
}

function scan(): Violation[] {
  const violations: Violation[] = []
  for (const file of fichiersScannes()) {
    const rel = path.relative(SRC_ROOT, file).split(path.sep).join('/')
    if (rel === SELF) continue
    violations.push(...scanText(fs.readFileSync(file, 'utf8'), rel))
  }
  return violations
}

describe('AC3 — aucun libellé n’affirme une absence de menace (story backlog-statuts-c3)', () => {
  it('aucun fichier de `src/**` ne rend une affirmation d’absence de menace', () => {
    const violations = scan()
    expect(
      violations.map((v) => `${v.file}:${v.ligne} [${v.motif}] ${v.extrait}`).sort(),
      "un libellé affirme une absence de menace. La donnée ne dit pas « il n'y a pas " +
        "d'espèce menacée », elle dit « aucune ligne de Liste Rouge n'a été trouvée » — ce qui " +
        'recouvre aussi « pas assez d’observations », « Listes Rouges non seedées sur ce tenant » ' +
        'et « espèces non évaluées ». Décrire ce qu’on sait, ou ne rien rendre (doctrine projet : ' +
        'zéro contenu rendable ⇒ aucun encart).',
    ).toEqual([])
    // Délai explicite : ce scan lit tous les fichiers de `src/**` et `e2e/**`. Mesuré le
    // 2026-11-26 : sous vitest 3, 3,2 s seul et 4,6 s seul sous couverture (3 rouges sur 3 dans la
    // suite complète sous couverture) ; sous vitest 5, 2,8 s seul et 3,4 s seul sous couverture,
    // encore 1 rouge sur 3 dans la suite complète sous couverture quand la machine est chargée.
    // 15 s, soit environ 4 fois la mesure : un scan qui s'élargirait par erreur (`node_modules`)
    // finirait par rougir. Le délai ne change rien à ce qui est vérifié.
  }, 15_000)

  /**
   * Contrôle ANTI-TAUTOLOGIE : sans lui, une faute de frappe dans un motif rendrait la garde
   * verte pour toujours, et son vert serait un mensonge confortable. On rejoue chaque forme
   * interdite — dont le libellé exact supprimé par C3 — et on exige que le scanner la voie.
   *
   * ⚠️ Le témoin traverse `scanText`, PAS la regex seule : c'est tout le chemin réel
   * (`stripComments` → valve → motifs) qui doit le voir, sinon une régression du découpage
   * de commentaires resterait invisible.
   */
  it('le scanner détecte bien chaque forme interdite (anti-tautologie)', () => {
    /**
     * ⚠️ On exige que ce soit **CE motif-LÀ** qui morde, pas « un motif quelconque » —
     * `scanText` s'arrête au premier qui matche, donc un témoin capté par un voisin plus
     * large laisserait son propre motif devenir inerte (typo, classe cassée) en restant
     * VERT pour toujours. Le geste qui déclenche ça est banal : factoriser `0` et `zéro`
     * en une alternance, et le motif « zéro » n'est plus jamais exercé.
     */
    const nonDetectes = MOTIFS.filter(
      (m) => !scanText(`export const temoin = '${m.exemple}'`, 'temoin.ts').some((v) => v.motif === m.id),
    )
    expect(
      nonDetectes.map((m) => m.id),
      'le scanner ne voit plus une forme interdite PAR SON PROPRE MOTIF — la garde est devenue décorative',
    ).toEqual([])
  })

  /**
   * Contrôle de FAUX POSITIFS : une garde qui crie au loup sur du code innocent finit
   * désactivée — c'est le mode d'extinction le plus courant de ce genre de scan. On fige donc
   * la frontière : ce que l'AC4 AUTORISE (« décrire ce qu'on sait ») doit passer, y compris la
   * phrase réellement rendue par `EspeceIdentite`, et les identifiants de comptage.
   */
  it('les formulations honnêtes et les identifiants de comptage ne sont PAS détectés', () => {
    const autorises = [
      // AC4 verbatim — décrit ce qu'on sait, nomme son dénominateur.
      `const l = '34 espèces présentes, aucune évaluée en Liste Rouge sur cette portée'`,
      // Surface voisine réelle, laissée intacte par C3 (`EspeceIdentite.tsx`).
      `const l = 'Aucune espèce sous statut Liste rouge (5 espèces présentes)'`,
      // Phrase longue AUTORISÉE : la fenêtre élargie à 48 ne doit pas la ramasser au passage.
      `const l = 'Aucune évaluation Liste Rouge régionale disponible sur ce territoire'`,
      // Initialisations de compteur : 3 occurrences légitimes mesurées dans `src/**`.
      'let nbMenacees = 0',
      'const stats = { pctMenacees: 0, nbMenacees: 0 }',
    ]
    const faussementDetectes = autorises.filter((src) => scanText(src, 'faux.ts').length > 0)
    expect(
      faussementDetectes,
      'la garde mord sur une formulation autorisée : elle sera désactivée par lassitude, ' +
        'et le vrai contresens repassera avec elle',
    ).toEqual([])
  })

  /**
   * PLANCHER de couverture : si `walk` ou `SCAN_EXTENSIONS` se resserrait (ou si `SRC_ROOT`
   * pointait à côté), `scan()` rendrait `[]` et le test AC3 serait vert sur un scan vide.
   *
   * ⚠️ L'assertion porte sur `fichiersScannes()` — la liste RÉELLEMENT scannée — et surtout
   * pas sur `walk(E2E_ROOT)` en direct. Un plancher qui appelle `walk` lui-même court-circuite
   * `SCAN_ROOTS` : remettre `SCAN_ROOTS = [SRC_ROOT]` retirerait l'E2E du scan (le vecteur
   * que la story déclare le plus traître) en laissant les cinq tests verts, plancher compris.
   * C'est la faute exacte que la revue reprochait aux contrôles d'origine : exercer autre
   * chose que le chemin réel. Bonus : `walk(E2E_ROOT)` en dur jette `ENOENT` sur un checkout
   * sans `e2e/`, alors que `SCAN_ROOTS` tolère l'absence — deux vérités pour un même cas.
   */
  it('le scan voit réellement les arbres `src/**` et `e2e/**`', () => {
    const scannes = fichiersScannes().map((f) => path.relative(SRC_ROOT, f).split(path.sep).join('/'))
    expect(scannes.filter((f) => !f.startsWith('../')).length).toBeGreaterThan(500)
    expect(scannes.filter((f) => f.startsWith('../e2e/')).length).toBeGreaterThan(10)
  })

  /**
   * ⚠️ Angle mort AVÉRÉ en revue, corrigé ici et verrouillé : un `/*` (ou un `//`) DANS une
   * chaîne n'ouvre pas un commentaire. L'ancien découpage blanchissait tout jusqu'au prochain
   * `*​/` du fichier — 5 régions de `src/**` étaient déjà aveuglées ainsi, silencieusement.
   */
  it('un marqueur de commentaire en littéral n’aveugle pas la suite du fichier', () => {
    const piege = [
      `export const G = "un motif regex: /* ceci n'est pas un bloc"`,
      `export const H = 'Aucune espèce menacée'`,
      `export const I = 'et ici la fin */'`,
    ].join('\n')
    expect(scanText(piege, 'piege.ts').map((v) => v.ligne)).toEqual([2])
    // Cas symétrique : `//` en littéral n'ampute pas la fin de sa ligne.
    expect(scanText(`export const B = 'a // Aucune espèce menacée'`, 'piege.ts')).toHaveLength(1)
    // Contre-épreuve : un VRAI commentaire reste hors scan (on n'interdit pas d'écrire
    // l'histoire de la faute là où elle se relit).
    expect(scanText(`// on a supprimé « Aucune espèce menacée »`, 'ok.ts')).toEqual([])
    expect(scanText(`/*\n * « Aucune espèce menacée » : supprimé par C3.\n */`, 'ok.ts')).toEqual([])
  })

  /**
   * ⚠️ **Le trou du découpage de commentaires s'est refermé DEUX FOIS mal.** Les cas ci-dessous
   * sont ceux qui restaient ouverts après la première réparation, tous mesurés en revue adverse
   * sur du code réel du dépôt — pas des hypothèses. Le comptage de quotes par parité et par
   * ligne les laissait tous passer ; l'automate à état les ferme. Chacun vaut la peine d'être
   * rejoué : leur point commun est de rendre `scan()` VIDE sur des régions entières, donc de
   * rendre le test AC3 vert par aveuglement — jamais par propreté.
   */
  it('les silhouettes de code réel qui aveuglaient le scanner sont couvertes', () => {
    // (1) Quotes MÊLÉES — silhouette exacte de `lrSelectionSourceUnique.test.ts:133` : un
    //     backtick DANS une chaîne simple. La parité globale y voyait « hors chaîne » et
    //     ouvrait un bloc fantôme : 39 lignes de ce fichier n'étaient plus scannées.
    const quotesMelees = [
      "  it('ne trouve AUCUN `ORDER BY` sur la colonne du code UICN dans `scripts/**` ni `src/**`', () => {",
      "    const LABEL = 'Aucune espèce menacée'",
      '  })',
    ].join('\n')
    expect(scanText(quotesMelees, 'q.ts').map((v) => v.ligne)).toEqual([2])

    // (2) Apostrophe française dans une chaîne double : la parité basculait et faisait passer
    //     le `//` pour un vrai commentaire ⇒ fin de ligne jetée ⇒ le libellé disparaissait.
    expect(scanText(`const s = "aujourd'hui // Aucune espèce menacée"`, 'a.ts')).toHaveLength(1)

    // (3) Symétrique, sens faux positif : un commentaire d'histoire redevient innocent même
    //     quand sa ligne porte une apostrophe. Sans ça, la garde crie au loup — et finit
    //     désactivée, ce qui ramène le contresens avec elle.
    expect(scanText(`const s = "l'état" // aucune espèce menacée n'est comptée ici`, 'b.ts')).toEqual([])

    // (4) Template literal MULTI-LIGNES : un `/*` ou un `//` écrit dedans n'est pas un
    //     commentaire, et l'état de chaîne doit traverser le saut de ligne — c'est la porte
    //     par laquelle le trou « fermé » était resté grand ouvert.
    const tpl = ['const T = `', '  Barème /* provisoire', '`', "const L = 'Aucune espèce menacée'"].join('\n')
    expect(scanText(tpl, 't.ts').map((v) => v.ligne)).toEqual([4])
    expect(scanText(['const t = `', '  // Aucune espèce menacée', '`'].join('\n'), 't2.ts')).toHaveLength(1)
  })

  /**
   * ⚠️ Deux chaînes VISUELLEMENT identiques, une seule détectée : l'angle mort qu'aucune
   * relecture ne peut voir. Le motif accentué compare au `é` précomposé (NFC) ; un
   * copier-coller depuis macOS livre du NFD (`e` + U+0301).
   */
  it('la forme accentuée est détectée quelle que soit la normalisation Unicode', () => {
    const nfc = 'const l = \'Espèces menacées: 0\''.normalize('NFC')
    const nfd = nfc.normalize('NFD')
    expect(nfd).not.toBe(nfc) // le témoin doit vraiment différer, sinon le test ne prouve rien
    expect(scanText(nfc, 'n.ts')).toHaveLength(1)
    expect(scanText(nfd, 'n.ts')).toHaveLength(1)
  })

  /**
   * ⚠️ Contrôle de FAUX POSITIFS n°2 — les silhouettes d'EXPRESSION. Le motif `0 … menacé(e)`
   * est le plus glissant de la série, et il vit dans le voisinage exact (`KpiCards.tsx`) où
   * sera écrit le correctif de la tuile « Menacées » consigné en `deferred-work.md`. Le voir
   * rougir sur du code sans rapport est le scénario qui fait supprimer la garde.
   */
  it('les silhouettes de code (ternaire, garde booléenne, cast) ne sont PAS détectées', () => {
    // La forme non élidée doit être couverte par le motif ci-dessus, pas par un doublon : un
    // motif redondant est capté par son voisin et devient inerte sans jamais rougir (c'est le
    // contrôle anti-tautologie qui l'a attrapé, à la seconde où il a été ajouté).
    expect(scanText(`const l = 'Pas de menace identifiée'`, 'p.ts')).toHaveLength(1)
    const code = [
      'const n = liste.length === 0 ? 0 : menacees.length',
      'if (nb === 0 && menaceLevel > 1) return null',
      'const s = { nb: 0 } as MenaceStats',
      'if (totalEspeces > 0 && nbMenacees > 0) return null',
      'const pctMenacees = totalEspeces > 0 ? Math.round((nbMenacees / totalEspeces) * 100) : 0',
    ]
    expect(code.filter((src) => scanText(src, 'k.ts').length > 0)).toEqual([])
  })

  it('la valve `menace-absence-exempt:` neutralise sa ligne, et elle seule', () => {
    const fautif = `const l = 'Aucune espèce menacée'`
    // Sans valve : détecté. C'est la contre-épreuve qui donne son sens aux deux suivantes.
    expect(scanText(fautif, 'v.ts')).toHaveLength(1)
    // Avec valve sur SA ligne : neutralisé (et la valve est bien lue sur la ligne BRUTE —
    // `stripComments` vient précisément de retirer le commentaire qui la porte).
    expect(scanText(`${fautif} // ${VALVE} démo`, 'v.ts')).toEqual([])
    // « et elle seule » : une valve posée AILLEURS ne couvre pas la ligne fautive. Sans cette
    // assertion, transformer la valve en interrupteur fichier-entier resterait vert.
    expect(scanText(`// ${VALVE} démo\n${fautif}`, 'v.ts')).toHaveLength(1)
    // Un commentaire quelconque ne vaut pas valve.
    expect(scanText(`${fautif} // volontaire`, 'v.ts')).toHaveLength(1)
    // …et le jeton en DONNÉE ne vaut pas valve non plus : une doc, un fixture ou un message
    // d'aide qui CITE le nom de la valve éteignait sa ligne sans qu'aucune décision ne soit
    // écrite. La valve est un commentaire, donc une décision — pas une chaîne.
    expect(scanText(`const doc = '${VALVE} exemple' + 'Aucune espèce menacée'`, 'v.ts')).toHaveLength(1)
  })
})
