// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-0.2 — GARDE STATIQUE du repère de largeur du détecteur de débordement (D6).
 *
 * ── Le mode d'échec qu'elle existe pour attraper, et il est MUET ──────────────
 * Un détecteur qui lirait une largeur DANS la page au lieu de la largeur DEMANDÉE
 * resterait **vert partout**, et personne ne le verrait. Les trois repas empoisonnés,
 * mesurés en navigateur le 2026-09-04 (Chromium, 390×844, `isMobile: true`) :
 *
 *   - `document.documentElement.scrollWidth` a rendu **390 pendant qu'une card sortait
 *     de 22 px** — le `<main>` des deux accueils porte `overflow-hidden`, il CLIPPE au
 *     lieu de faire défiler (fait M4 de l'Epic 28). C'est la raison d'être de la règle R6.
 *   - `window.innerWidth` a rendu **399 sur un viewport de 390** (Chromium l'élargit au
 *     document sous `isMobile`) : le cas des 9 px de la fiche espèce disparaît.
 *   - `document.documentElement.clientWidth` a rendu **980** sur une page sans
 *     `<meta name="viewport">`.
 *
 * ── Pourquoi elle vit sous `src/`, et pas à côté du fichier qu'elle surveille ──
 * `vitest.config.ts` exclut `e2e/**`. Une garde posée dans `e2e/` ne serait **jamais
 * collectée**, c'est-à-dire **verte à jamais** — le pire des deux mondes. Patron :
 * `gabaritsCablage.test.ts`, qui lit lui aussi le disque depuis `src/lib/__tests__/`.
 *
 * ── Elle lit du CODE, jamais des commentaires (patron D9 de 28-1.4) ──────────
 * L'en-tête d'`overflow.ts` porte le TABLEAU DE MESURES qui nomme les trois repères
 * faux. Le réécrire pour faire taire une garde serait détruire la mémoire que la garde
 * est censée protéger. Découpage par le module partagé `src/test/stripComments`.
 *
 * Valve : `overflow-repere-exempt: <raison>` **sur la ligne**. Elle exempte UNE ligne,
 * jamais un fichier.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const RACINE_DEPOT = path.join(__dirname, '..', '..', '..')
const CHEMIN_DETECTEUR = path.join(RACINE_DEPOT, 'e2e', 'mobile', '_fixtures', 'overflow.ts')
const RACINE_E2E = path.join(RACINE_DEPOT, 'e2e')
const VALVE = /overflow-repere-exempt:/

/**
 * Les DEUX seuls fichiers autorisés à passer un second argument à `collectOverflowers`.
 *
 * ⛔ **`repereForce` et `filtres` n'existent que pour l'AUTO-TEST** (AC5 et AC3), et les
 * commentaires d'`overflow.ts` le disent déjà — mais un commentaire ne garde rien. Le
 * rideau R2 a été élargi à l'objet `documentElement` entier au motif exact qu'« un alias
 * d'une ligne rend la garde verte sur la faute qu'elle vise » : le même argument vaut un
 * cran plus loin, et il n'avait pas été suivi (relevé en revue adverse, 2026-09-04).
 *
 * La faille, sans ce rideau : la garde ne lit qu'`overflow.ts`, donc une story de Phase 1
 * pouvait écrire, **dans sa propre spec et sans rien faire rougir** :
 *
 *   collectOverflowers(page, { repereForce: await page.evaluate(() => innerWidth) })
 *   collectOverflowers(page, { filtres: { scroller: false } })
 *
 * — c'est-à-dire rétablir le repère MESURÉ FAUX que D6 interdit (0 coupable au lieu de 1 sur
 * la page B), ou fabriquer un faux positif permanent. Les deux sont **muets** : la suite
 * reste verte, et l'Epic 28 devient vert et faux, ce que toute la story existe pour empêcher.
 */
const APPELANTS_AVEC_OPTIONS = ['e2e/mobile/detecteur-debordement.spec.ts']

/**
 * ⚠️ Le motif s'ancre sur la **VIRGULE de second argument**, jamais sur les noms
 * `repereForce` / `filtres` : ces noms peuvent être renommés demain, la virgule non. Le
 * source est aplati avant le test, sinon un appel formaté sur trois lignes par Prettier —
 * le style majoritaire du dépôt — passerait à travers. C'est très exactement le trou qui a
 * rendu muette la garde de câblage de `backlog-statuts-s6` : elle comptait des virgules
 * ligne à ligne, et le style multi-ligne lui échappait.
 */
const APPEL_AVEC_OPTIONS = /collectOverflowers\(\s*[A-Za-z_$][\w$]*\s*,/

/** Tous les `.ts` de `e2e/**`, découverts (jamais une liste écrite à la main : elle vieillit). */
function fichiersE2E(dossier = RACINE_E2E): string[] {
  return fs.readdirSync(dossier, { withFileTypes: true }).flatMap(e => {
    const complet = path.join(dossier, e.name)
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : fichiersE2E(complet)
    return e.isFile() && e.name.endsWith('.ts') ? [complet] : []
  })
}

/** Les appelants qui passent des OPTIONS, en chemins relatifs au dépôt. */
function appelantsAvecOptions(): string[] {
  return fichiersE2E()
    .filter(f => f !== CHEMIN_DETECTEUR)
    .filter(f => APPEL_AVEC_OPTIONS.test(stripComments(fs.readFileSync(f, 'utf8')).replace(/\s+/g, ' ')))
    .map(f => path.relative(RACINE_DEPOT, f))
    .sort()
}

/**
 * Les trois rideaux, sous forme de prédicats PURS — testables sur une chaîne, ce qui
 * est ce qui rend le bloc anti-tautologie possible.
 */
const RIDEAUX = {
  /**
   * R1 — une largeur de FENÊTRE. `outerWidth` est repris avec `innerWidth` : c'est le
   * même mensonge par la porte voisine, et il ne coûte rien de le fermer maintenant.
   */
  R1: (t: string) => /\b(inner|outer)Width\b/.test(t),
  /**
   * R2 — `documentElement`, QUELLE QUE SOIT la propriété lue.
   *
   * ⚠️ **Plus large que la lettre de D6** (`documentElement.clientWidth` /
   * `documentElement.scrollWidth`), et délibérément : un rideau écrit sur le couple
   * `objet.propriété` est contourné par un alias d'une ligne
   * (`const de = document.documentElement` puis `de.scrollWidth`), qui compile, qui
   * s'exécute, et qui rend la garde verte sur la faute exacte qu'elle vise. Le détecteur
   * n'a aucun usage légitime de `documentElement` : interdire l'objet ferme la classe.
   */
  R2: (t: string) => /\bdocumentElement\b/.test(t),
  /**
   * R3 — la même largeur constatée, par la porte du `<body>`.
   *
   * ⛔ **Ancré sur `body`, jamais sur `scrollWidth` seul** : l'exemption E1 du détecteur
   * teste `p.scrollWidth > p.clientWidth` sur un ANCÊTRE QUELCONQUE, et c'est sa raison
   * d'être (« ce conteneur défile-t-il réellement ? »). Un rideau sur `scrollWidth` nu
   * rougirait sur E1, et le réflexe serait de poser la valve sur E1 — c'est-à-dire
   * d'apprendre au prochain lecteur que la valve sert à faire taire du code correct.
   *
   * ⚠️ Angle mort assumé et NOMMÉ : `const b = document.body` puis `b.scrollWidth` passe.
   * Fermer l'alias de `documentElement` (R2) était nécessaire parce que c'est le repère
   * MESURÉ faux ; poursuivre la traque des alias de `body` demanderait un parseur, pas une
   * regex. Le second rideau de cette classe est la revue adverse, pas la CI.
   */
  R3: (t: string) => /\bdocument\.body\.(scroll|client|offset)Width\b/.test(t),
} as const

type RideauId = keyof typeof RIDEAUX

interface Violation {
  ligne: number
  texte: string
}

function lireDetecteur(): string {
  expect(
    fs.existsSync(CHEMIN_DETECTEUR),
    `Le détecteur est introuvable à ${path.relative(RACINE_DEPOT, CHEMIN_DETECTEUR)}. ` +
      "S'il a été déplacé, mettre à jour CETTE garde : une garde qui ne trouve plus sa cible " +
      'ne surveille plus rien.',
  ).toBe(true)
  return fs.readFileSync(CHEMIN_DETECTEUR, 'utf8')
}

/**
 * Applique un rideau au CODE du détecteur.
 * ⚠️ Le motif est cherché dans le source **découpé** (commentaires blanchis), mais la valve
 * est lue sur la ligne **BRUTE** : elle s'écrit précisément dans un commentaire de fin de ligne.
 */
function violations(id: RideauId, source = lireDetecteur()): Violation[] {
  const brutes = source.split('\n')
  return stripComments(source)
    .split('\n')
    .map((texte, i) => ({ ligne: i + 1, texte }))
    .filter(l => RIDEAUX[id](l.texte) && !VALVE.test(brutes[l.ligne - 1] ?? ''))
}

function nommer(v: Violation[]): string[] {
  return v.map(l => `overflow.ts:${l.ligne} → ${l.texte.trim().slice(0, 120)}`)
}

describe('28-0.2 / D6 — le repère du détecteur est la largeur DEMANDÉE', () => {
  it('R1 · aucune largeur de fenêtre (`innerWidth` / `outerWidth`)', () => {
    const v = violations('R1')
    expect(
      nommer(v),
      'Sous `isMobile`, Chromium élargit `innerWidth` au document (mesuré 399 pour un ' +
        'viewport de 390) : le repère est `page.viewportSize()!.width`, calculé côté Node ' +
        `et passé en argument (D1).\n  ${nommer(v).join('\n  ')}`,
    ).toEqual([])
  })

  it('R2 · aucune lecture de `documentElement` (alias compris)', () => {
    const v = violations('R2')
    expect(
      nommer(v),
      '`documentElement.scrollWidth` a rendu 390 pendant qu’une card sortait de 22 px ' +
        `(le <main> des accueils clippe — fait M4).\n  ${nommer(v).join('\n  ')}`,
    ).toEqual([])
  })

  it('R3 · aucune largeur constatée lue sur `document.body`', () => {
    const v = violations('R3')
    expect(
      nommer(v),
      `Même mensonge que M4, autre porte.\n  ${nommer(v).join('\n  ')}`,
    ).toEqual([])
  })

  it('R4 · seul l’auto-test passe des OPTIONS à `collectOverflowers` (AC3 / AC5)', () => {
    expect(
      appelantsAvecOptions(),
      'Un consommateur de G1 appelle `collectOverflowers(page)`, un point c’est tout. Le ' +
        'second argument existe pour l’AUTO-TEST seul : `repereForce` rétablit le repère que ' +
        'D6 interdit (mesuré : 0 coupable au lieu de 1 sur la page B), et `filtres` coupe une ' +
        'exemption dont la story a mesuré qu’elle est nécessaire. Les deux échouent EN ' +
        'SILENCE — la suite reste verte pendant que l’écran ment. Si un nouveau site légitime ' +
        'apparaît, l’ajouter à `APPELANTS_AVEC_OPTIONS` est une DÉCISION, pas une formalité.',
    ).toEqual(APPELANTS_AVEC_OPTIONS)
  })

  // ── Anti-tautologie : la garde mord-elle vraiment ? ─────────────────────────
  // Sans ce bloc, les trois `it` ci-dessus resteraient verts si les motifs étaient faux,
  // si `stripComments` blanchissait tout le fichier, ou si la lecture disque rendait ''.

  it('les trois motifs mordent sur une chaîne fautive injectée en mémoire', () => {
    expect(violations('R1', 'const l = window.innerWidth\n')).toHaveLength(1)
    expect(violations('R1', 'const l = window.outerWidth\n')).toHaveLength(1)
    expect(violations('R2', 'const l = document.documentElement.scrollWidth\n')).toHaveLength(1)
    expect(violations('R2', 'const de = document.documentElement\n')).toHaveLength(1)
    expect(violations('R3', 'const l = document.body.scrollWidth\n')).toHaveLength(1)
  })

  it('R4 mord sur les DEUX formes, y compris l’appel formaté sur plusieurs lignes', () => {
    const aplati = (t: string) => stripComments(t).replace(/\s+/g, ' ')
    expect(APPEL_AVEC_OPTIONS.test(aplati('await collectOverflowers(page, { repereForce: 399 })'))).toBe(true)
    expect(APPEL_AVEC_OPTIONS.test(aplati('collectOverflowers(page, { filtres: { scroller: false } })'))).toBe(true)
    // ⚠️ Le cas qui a rendu muette la garde de `backlog-statuts-s6` : le style Prettier.
    expect(
      APPEL_AVEC_OPTIONS.test(aplati('collectOverflowers(\n  page,\n  { filtres: {} },\n)')),
      'un appel multi-ligne DOIT être vu : c’est le style majoritaire du dépôt',
    ).toBe(true)
    // …et l’appel légitime, à un seul argument, ne rougit jamais.
    expect(APPEL_AVEC_OPTIONS.test(aplati('const c = await collectOverflowers(page)'))).toBe(false)
    expect(APPEL_AVEC_OPTIONS.test(aplati('// collectOverflowers(page, { filtres: {} })'))).toBe(false)
  })

  it('la valve, sur la ligne, fait taire une ligne fautive — et elle seule', () => {
    const source =
      'const a = window.innerWidth // overflow-repere-exempt: sonde de l’auto-test AC5\n' +
      'const b = window.innerWidth\n'
    const v = violations('R1', source)
    expect(v).toHaveLength(1)
    expect(v[0].ligne, 'la valve doit exempter SA ligne, jamais le fichier').toBe(2)
  })

  it('le code écrit dans un COMMENTAIRE ne déclenche rien (D9 de 28-1.4)', () => {
    expect(violations('R1', '// mesuré : window.innerWidth vaut 399 ici\n')).toHaveLength(0)
    expect(violations('R2', '/*\n * | documentElement.scrollWidth | 390 |\n */\n')).toHaveLength(0)
  })

  it('le TABLEAU DE MESURES du vrai fichier est épargné — et il existe encore', () => {
    // ⚠️ Ce cas-ci n'est pas hypothétique : c'est la situation RÉELLE du dépôt. L'en-tête
    // d'`overflow.ts` nomme les trois repères faux avec leurs chiffres, et c'est la mémoire
    // que la garde est censée protéger. Si un jour ces assertions rougissent parce que
    // quelqu'un a effacé le tableau « pour faire taire la garde », la garde a gagné contre
    // son propre but.
    const brut = lireDetecteur()
    expect(brut, 'le tableau de mesures a disparu de l’en-tête').toContain('window.innerWidth')
    expect(brut).toContain('documentElement.scrollWidth')
    // …et pourtant, sur le fichier réel, les trois rideaux sont à zéro (les `it` ci-dessus).
    expect(violations('R1', brut)).toEqual([])
    expect(violations('R2', brut)).toEqual([])
  })

  it('E1 (`p.scrollWidth > p.clientWidth` sur un ancêtre) n’est PAS une violation', () => {
    // ⛔ Le jour où ce cas rougit, la réparation n'est PAS de poser la valve sur E1 :
    // c'est que R3 a été élargi à `scrollWidth` nu, et il faut le re-borner sur `body`.
    const e1 = "      if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth) return true\n"
    expect(violations('R1', e1)).toHaveLength(0)
    expect(violations('R2', e1)).toHaveLength(0)
    expect(violations('R3', e1)).toHaveLength(0)
  })

  it('la garde lit bien un fichier NON VIDE, et c’est bien le détecteur', () => {
    // Témoin : sans lui, « 0 violation » pourrait juste vouloir dire « la lecture rend '' ».
    const source = lireDetecteur()
    expect(source.length).toBeGreaterThan(2000)
    expect(source).toContain('export async function collectOverflowers')
    expect(source).toContain('export function formaterCoupables')
    // Le découpage ne doit pas blanchir le code : sans ça, tous les rideaux seraient inertes.
    expect(stripComments(source)).toContain('collectOverflowers')
  })

  it('le détecteur n’importe rien de `src/**` (AC1 / D2)', () => {
    // Il mesure ce que le NAVIGATEUR REND, jamais ce que le code prétend : importer une
    // constante de `src/` fabriquerait un test qui se prouve vrai à lui-même.
    const code = stripComments(lireDetecteur())
    const imports = [...code.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(m => m[1])
    expect(imports.filter(s => s.startsWith('@/') || s.includes('src/'))).toEqual([])
    expect(imports, 'le seul import attendu est le type `Page` de Playwright').toEqual([
      '@playwright/test',
    ])
  })
})
