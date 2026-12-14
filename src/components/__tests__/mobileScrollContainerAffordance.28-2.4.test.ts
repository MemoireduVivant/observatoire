// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-2.4 (AC6b) — GARDE STATIQUE de l'affordance de défilement.
 *
 * Deux rideaux, deux modes d'échec **muets**, aucun que le compilateur ne voie.
 *
 * **R1 — ⛔ jamais `role="region"` sur le scroller (D6/F9).** C'est le geste que produira le
 * prochain développeur qui lira « il faut nommer la zone » : `region` est le rôle « naturel »
 * pour une zone nommée, et il passerait `tsc`, les tests de rendu et l'œil. Or un `region`
 * NOMMÉ est un **landmark**, et une fiche monte jusqu'à **29** cartes : leur donner à toutes
 * `role="region" aria-label="Graphique défilable horizontalement"` fabriquerait 29 repères de
 * navigation de nom identique — le défaut exact que la story **28-3.8** (`ready-for-dev`)
 * existe pour interdire, avec sa garde d'unicité, dans la story d'à côté. Les landmarks
 * `region` sont d'ailleurs explicitement exclus de G9 parce que leur unicité n'a **jamais** été
 * mesurée (item différé **D22**). Un lecteur d'écran annoncerait 29 régions homonymes ; rien
 * ne rougirait.
 *
 * **R2 — le signalement d'état vide reste CÂBLÉ (D4).** `NoDataAnimation` doit appeler
 * `useSignalerEtatVide()`, et `MobileScrollContainer` doit monter le `EtatVideProvider`. C'est
 * une chaîne à deux maillons dont la rupture est **parfaitement silencieuse** : retirer l'un
 * ou l'autre laisse la page normale, tous les tests de rendu verts, et rend au message
 * « Aucune donnée » son `min-width` de 700 px dans une boîte de 310 — c'est-à-dire hors écran.
 * C'est aussi ce rideau qui rattache la sonde `MobileScrollContainerEtatVide.28-2.4.test.tsx`
 * (qui monte un FAUX état vide) au vrai composant : sans lui, la sonde prouverait le contexte
 * et non le produit.
 *
 * **R3 — les TROIS états de la mesure démarrent à `false` (AC4/F4).** ⚠️ Ce rideau-là est
 * textuel **faute de mieux, et il faut le dire** : les valeurs initiales sont indétectables
 * par le comportement, l'effet de mesure les recalculant avant qu'aucune assertion ne puisse
 * les lire (vérifié par mutation le 2026-09-06 : la suite reste verte). Ce que le rideau fige
 * n'est pas un symptôme, c'est une PRÉMISSE : « il y a du contenu de ce côté » avant toute
 * mesure est faux, et la barre de position en dépend désormais.
 *
 * ⛔ **`defile` est le troisième, et il manquait — alors que c'est LUI que l'en-tête d'origine
 * nommait comme le cas à conséquence** (« le jour où `defile` démarrerait à `true`, un gradient
 * serait peint sur une carte qui ne défile pas »). Le rideau gardait les deux variables sans
 * conséquence et laissait ouverte la seule qui en ait une : mutation exécutée le 2026-09-06,
 * `useState(false)` → `useState(true)` sur `defile` laissait **30 tests verts** sur les trois
 * fichiers de la story, tout en rendant `actif` vrai au premier rendu — donc un arrêt de
 * tabulation, un rôle ARIA et une barre de position sur une carte non mesurée. Un rideau qui
 * énonce sa propre raison d'être doit garder la variable qu'il nomme.
 *
 * ⛔ **Les trois rideaux lisent du CODE, jamais des commentaires** (`stripComments`, module
 * partagé de `src/test/`). Ce n'est pas cosmétique : la docstring de `MobileScrollContainer`
 * cite `role="region"` en toutes lettres pour dire pourquoi il ne s'écrit PAS. Sans le
 * découpage, R1 tirerait sur la mémoire qu'il est censé protéger — et le registre des
 * invariants documente sept découpages maison, tous aveugles au même endroit.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const RACINE_SRC = path.resolve(__dirname, '..', '..')

function lireCode(relatif: string): string {
  const chemin = path.join(RACINE_SRC, relatif)
  expect(fs.existsSync(chemin), `${relatif} doit exister`).toBe(true)
  return stripComments(fs.readFileSync(chemin, 'utf8'))
}

describe('28-2.4 · R1 — le conteneur ne fabrique pas 29 landmarks homonymes', () => {
  const code = lireCode('components/MobileScrollContainer.tsx')

  it('n’écrit `role="region"` sous AUCUNE de ses formes', () => {
    // Les QUATRE écritures atteignables. Le rideau vise la VALEUR, pas l'attribut :
    // `role="group"` est justement ce qu'on veut y trouver.
    //
    // ⛔ **La 4ᵉ forme est celle que le fichier utilise RÉELLEMENT, et elle manquait.**
    // Le rôle n'est pas écrit en attribut JSX mais en PROPRIÉTÉ D'OBJET, dans le spread
    // conditionnel qui le pose avec `tabIndex` et `aria-label` (`{ role: 'group', … }`) —
    // parce qu'il doit disparaître quand la carte ne défile pas. Les trois premières formes
    // ne visaient que la syntaxe d'attribut : mutation exécutée le 2026-09-06,
    // `role: 'group'` → `role: 'region'` laissait ce test **VERT** avec le mot en clair
    // dans le fichier. Seule l'assertion-témoin ci-dessous rougissait — et elle rougit pour
    // n'importe quelle valeur, son message ne nomme pas `region`, donc rien n'aurait
    // orienté le lecteur vers les 29 landmarks homonymes.
    //
    // ⚠️ C'est exactement le mode d'échec que `docs/invariants/README.md` décrit sous
    // « ancre-test tautologique » : un rideau qui rougit si on le casse, mais qui n'a
    // jamais pu rougir sur la vraie violation. Un rideau doit viser l'écriture que le
    // fichier utilise, pas celle qu'on imagine en l'écrivant.
    const formes = [
      /role\s*=\s*"region"/,
      /role\s*=\s*'region'/,
      /role\s*=\s*\{\s*['"]region['"]\s*\}/,
      /role\s*:\s*['"]region['"]/,
    ]
    for (const forme of formes) {
      expect(
        forme.test(code),
        `MobileScrollContainer.tsx écrit ${forme} : un \`region\` NOMMÉ est un landmark, et ` +
          'une fiche monte à 29 cartes ⇒ 29 repères de navigation de nom identique, ' +
          "c'est-à-dire le défaut que la story 28-3.8 existe pour interdire (G9 / item D22). " +
          'Le rôle attendu est `group`, qui porte le nom sans créer de repère.'
      ).toBe(false)
    }
  })

  it('porte bien un `role="group"` et le nom qui va avec (témoin)', () => {
    // ⚠️ Assertion-témoin : sans elle, R1 resterait vert si le rôle disparaissait
    // entièrement — et un `aria-label` posé sur un `div` générique est, par la spec ARIA,
    // ignorable par les technologies d'assistance.
    expect(code).toMatch(/role:\s*'group'|role\s*=\s*["']group["']/)
    expect(code).toContain('Graphique défilable horizontalement')
  })
})

describe("28-2.4 · R2 — la chaîne du signalement d'état vide n'est pas coupée", () => {
  it('`NoDataAnimation` appelle `useSignalerEtatVide()`', () => {
    const code = lireCode('components/NoDataAnimation.tsx')
    expect(
      code,
      "NoDataAnimation ne signale plus qu'il est un état vide : son message « Aucune " +
        'donnée » repart se centrer sur le `min-width` du palier (700 px dans une boîte de ' +
        '310), donc hors écran, sans que rien ne casse ni ne rougisse.'
    ).toContain('useSignalerEtatVide()')
  })

  it('`MobileScrollContainer` monte le `EtatVideProvider` autour de ses enfants', () => {
    const code = lireCode('components/MobileScrollContainer.tsx')
    expect(code).toContain('EtatVideProvider')
    expect(code).toMatch(/<EtatVideProvider[^>]*>\s*\{children\}/)
  })

  it('le monte DANS la piste, pas sur la racine', () => {
    // ⚠️ D4 ne demande pas seulement que le Provider EXISTE : il doit envelopper `{children}`
    // à l'intérieur de la piste, celle qui porte le `min-width`. Le remonter sur la racine
    // `relative h-full` — le geste « d'harmonisation » qui vient naturellement quand on veut
    // « donner le contexte à tout le composant » — laisserait l'assertion ci-dessus VERTE :
    // elle ne regarde que le voisinage immédiat de `{children}`, qui voyagerait avec lui.
    // L'ordre d'apparition est le seul repère textuel qui distingue les deux emplacements.
    const code = lireCode('components/MobileScrollContainer.tsx')
    const piste = code.indexOf('minWidth: `${minWidth}px`')
    const provider = code.indexOf('<EtatVideProvider')
    expect(piste, 'la piste qui porte le `min-width` doit exister').toBeGreaterThan(-1)
    expect(provider, 'le Provider doit exister').toBeGreaterThan(-1)
    expect(
      piste < provider,
      'Le `EtatVideProvider` est monté AVANT la piste : il a été remonté sur la racine. ' +
        "Le contexte couvrirait alors des enfants qui ne sont pas dans le scroller, et " +
        "l'assertion de voisinage de `{children}` ne peut pas le voir."
    ).toBe(true)
  })

  it("publie une référence STABLE, jamais un objet littéral", () => {
    // ⛔ `value={{ signaler }}` recréerait un objet à chaque rendu et ferait re-rendre les
    // 48 consommateurs de `NoDataAnimation` à CHAQUE frame de défilement — le défaut exact
    // que 28-2.3 vient de fermer sur `ChartRenderProvider` (dont la garde vise ce
    // provider-là NOMMÉMENT, et ne mordra donc pas ici).
    const code = lireCode('components/MobileScrollContainer.tsx')
    expect(
      /<EtatVideProvider\s+value=\{\{/.test(code),
      'La valeur du Provider est un objet littéral : recréée à chaque rendu, elle fait ' +
        're-rendre tous les consommateurs à chaque frame de défilement.'
    ).toBe(false)
    expect(code).toMatch(/<EtatVideProvider\s+value=\{signalerEtatVide\}/)
  })
})

describe('28-2.4 · R3 — les quatre états démarrent au neutre (AC4)', () => {
  const code = lireCode('components/MobileScrollContainer.tsx')

  it('initialise `gradientGauche`, `gradientDroite` ET `defile` à `false`', () => {
    // ⚠️ Rideau TEXTUEL par nécessité, pas par facilité : voir l'en-tête du fichier. Aucun
    // test de rendu ne peut voir ces valeurs, l'effet de mesure les recalculant avant la
    // première assertion.
    const consequences: Record<string, string> = {
      gradientGauche:
        'le composant AFFIRME, avant toute mesure, avoir laissé du contenu derrière lui.',
      gradientDroite:
        'le composant AFFIRME, avant toute mesure, avoir du contenu devant lui.',
      defile:
        "`actif` vaut alors VRAI au premier rendu : le scroller reçoit `tabIndex`, " +
        '`role` et `aria-label`, et la barre de position est peinte, sur une carte dont ' +
        "personne n'a encore mesuré la largeur.",
    }
    for (const [nom, consequence] of Object.entries(consequences)) {
      const setter = 'set' + nom[0].toUpperCase() + nom.slice(1)
      const motif = new RegExp(`const \\[${nom}, ${setter}\\] = useState\\(false\\)`)
      expect(motif.test(code), `${nom} ne démarre pas à \`false\` : ${consequence}`).toBe(true)
    }
  })
})
