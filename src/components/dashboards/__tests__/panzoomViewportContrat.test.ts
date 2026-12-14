// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-1.2 — GARDE STATIQUE de l'ÉMETTEUR UNIQUE de `data-panzoom-viewport` (D4/AC5).
 *
 * ── Le mode d'échec qu'elle existe pour attraper, et il est MUET ──────────────
 * Cet attribut n'est pas décoratif : le détecteur de débordement mobile
 * (`e2e/mobile/_fixtures/overflow.ts`, filtre E4) l'utilise pour **EXEMPTER** de la garde
 * G1 tout ce qui vit sous le nœud qui le porte. Il promet une chose précise et vérifiable
 * à l'œil : *« cette région est déplaçable par le visiteur, donc le contenu que son
 * `overflow-hidden` clippe reste ATTEIGNABLE »*.
 *
 * Un second émetteur — une card, un conteneur de graphique, un wrapper « qui clippe aussi »
 * — exempterait donc du détecteur une région que le visiteur **ne peut pas déplacer** : le
 * contenu y serait réellement PERDU, et la suite resterait verte. C'est très exactement le
 * fait M4 de l'Epic 28 (`overflow-hidden` qui fait perdre du contenu), c'est-à-dire le
 * défaut que toute la Phase 1 mesure, réintroduit par la porte de son propre gardien.
 *
 * ⛔ Ni le compilateur, ni Playwright, ni un test de rendu ne voient cet ajout : un attribut
 * `data-*` de plus ne casse rien, ne change aucun pixel, et ne rougit nulle part. C'est la
 * définition d'une garde statique.
 *
 * ── Pourquoi elle vit sous `src/`, et pas dans `e2e/` ────────────────────────
 * `vitest.config.ts` exclut les specs Playwright de `e2e`. Une garde posée là ne serait jamais
 * collectée, donc **verte à jamais** — le pire des deux mondes. Patron :
 * `src/lib/__tests__/overflowDetecteurCablage.test.ts`, qui lit lui aussi le disque
 * depuis `src/`.
 *
 * ── Elle lit du CODE, jamais des commentaires ────────────────────────────────
 * Le bloc de commentaire de `PanZoomViewport.tsx` NOMME l'attribut et explique ce qu'il
 * promet — c'est la mémoire que cette garde protège. Sans découpage, tout fichier qui
 * *parlerait* de l'attribut compterait comme émetteur, et l'égalité stricte à 1 serait
 * fausse pour la plus sotte des raisons. Découpage par le module partagé `@/test/stripComments`.
 *
 * Valve : `panzoom-viewport-exempt: <raison>` **sur la ligne**, jamais sur un fichier. En
 * poser une est une DÉCISION : elle rend une région entière invisible au détecteur.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const RACINE_DEPOT = path.join(__dirname, '..', '..', '..', '..')
const RACINE_SRC = path.join(RACINE_DEPOT, 'src')
const EMETTEUR_ATTENDU = 'src/components/dashboards/PanZoomViewport.tsx'
const VALVE = /panzoom-viewport-exempt:/

/**
 * ⚠️ Le motif s'ancre sur le NOM DE L'ATTRIBUT, la seule chose que le détecteur lit.
 * Il mord donc sur toutes ses formes d'écriture — l'attribut JSX (`data-panzoom-viewport=""`),
 * l'étalement d'un objet (`{...{ 'data-panzoom-viewport': '' }}`), et l'impératif
 * (`el.setAttribute('data-panzoom-viewport', '')`) — là où un motif ancré sur la syntaxe JSX
 * laisserait passer les deux dernières sans un mot.
 */
const MOTIF_EMETTEUR = /data-panzoom-viewport/

/** Tous les `.ts`/`.tsx` de `src/**`, HORS tests, découverts (jamais une liste écrite à la main). */
function fichiersSource(dossier = RACINE_SRC): string[] {
  return fs.readdirSync(dossier, { withFileTypes: true }).flatMap(e => {
    const complet = path.join(dossier, e.name)
    if (e.isDirectory()) {
      return e.name === '__tests__' || e.name === 'node_modules' ? [] : fichiersSource(complet)
    }
    if (!e.isFile()) return []
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [complet] : []
  })
}

interface Emission {
  fichier: string
  ligne: number
  texte: string
}

/** Les lignes de CODE qui émettent l'attribut, valve honorée, en chemins relatifs au dépôt. */
function emissions(): Emission[] {
  return fichiersSource().flatMap(chemin => {
    const brut = fs.readFileSync(chemin, 'utf8')
    if (!MOTIF_EMETTEUR.test(brut)) return []
    const brutes = brut.split('\n')
    return stripComments(brut)
      .split('\n')
      .map((texte, i) => ({ fichier: path.relative(RACINE_DEPOT, chemin), ligne: i + 1, texte }))
      .filter(l => MOTIF_EMETTEUR.test(l.texte) && !VALVE.test(brutes[l.ligne - 1] ?? ''))
  })
}

const nommer = (e: Emission[]): string[] => e.map(l => `${l.fichier}:${l.ligne} → ${l.texte.trim().slice(0, 100)}`)

const POURQUOI =
  "\n  ⛔ `data-panzoom-viewport` fait EXEMPTER du détecteur de débordement mobile (filtre E4) " +
  'tout ce qui vit sous le nœud qui le porte. Il ne se pose que sur une région que le VISITEUR ' +
  'PEUT DÉPLACER du doigt — sans quoi le contenu clippé est réellement perdu, et la garde G1 ' +
  'reste verte dessus pour toujours. Si ce nouveau nœud est un vrai viewport pan/zoom, il doit ' +
  'passer par `PanZoomViewport` ; sinon, retirer l’attribut. Valve (rare, motivée) : ' +
  '`panzoom-viewport-exempt: <raison>` en fin de la ligne concernée.'

describe('28-1.2 / D4 — `data-panzoom-viewport` n’a qu’UN émetteur', () => {
  it('AC5 · exactement un fichier de `src/**` émet l’attribut, et c’est PanZoomViewport', () => {
    const trouvees = emissions()
    expect(
      [...new Set(trouvees.map(e => e.fichier))],
      `Émetteurs trouvés :\n  ${nommer(trouvees).join('\n  ')}${POURQUOI}`,
    ).toEqual([EMETTEUR_ATTENDU])
  })

  it('AC5 · il ne l’émet qu’UNE fois : deux nœuds racines seraient deux promesses', () => {
    // ⚠️ L'égalité au FICHIER ne suffit pas : `PanZoomViewport` pourrait poser l'attribut sur
    // un second nœud (l'overlay, le calque transformé) et exempter alors un sous-arbre que le
    // visiteur ne déplace pas — dans le fichier même que la garde tient pour légitime.
    const trouvees = emissions()
    expect(trouvees, `Émissions :\n  ${nommer(trouvees).join('\n  ')}${POURQUOI}`).toHaveLength(1)
  })

  it('l’émetteur le pose bien sur le nœud RACINE, celui qui porte `overflow-hidden`', () => {
    // Sans ce cas, l'attribut pourrait glisser sur le calque transformé : le viewport
    // lui-même ne serait plus exempté-testable, et AC4 (« le porteur reste coupable »)
    // mesurerait un nœud qui n'est plus celui qui clippe.
    const code = stripComments(fs.readFileSync(path.join(RACINE_DEPOT, EMETTEUR_ATTENDU), 'utf8'))
    const idx = code.indexOf('data-panzoom-viewport')
    expect(idx, 'l’attribut a disparu de l’émetteur').toBeGreaterThan(-1)
    const voisinage = code.slice(idx, idx + 400)
    expect(
      voisinage,
      'l’attribut doit rester sur le div racine, celui dont le `overflow-hidden` clippe le ' +
        'contenu pan/zoom — c’est ce clip, et lui seul, que E4 tient pour légitime.',
    ).toContain('overflow-hidden')
    expect(voisinage).toContain('touch-none')
  })

  // ── Anti-tautologie : la garde mord-elle vraiment ? ─────────────────────────
  // Sans ce bloc, les cas ci-dessus resteraient verts si le motif était faux, si la marche
  // ne lisait aucun fichier, ou si `stripComments` blanchissait tout.

  it('le motif mord sur les TROIS formes d’émission, y compris non-JSX', () => {
    const lignes = (t: string) => t.split('\n').filter(l => MOTIF_EMETTEUR.test(stripComments(l)))
    expect(lignes('      data-panzoom-viewport=""\n')).toHaveLength(1)
    expect(lignes("      {...{ 'data-panzoom-viewport': '' }}\n")).toHaveLength(1)
    expect(lignes("      el.setAttribute('data-panzoom-viewport', '')\n")).toHaveLength(1)
    expect(lignes('      className="relative overflow-hidden"\n')).toHaveLength(0)
  })

  it('un attribut nommé dans un COMMENTAIRE n’est pas une émission', () => {
    // ⚠️ **C'est le cas RÉEL du dépôt, et il a failli ne pas l'être.** À la livraison de
    // 28-1.2, le bloc de doc de `PanZoomViewport` ne contenait AUCUNE occurrence du littéral
    // `data-panzoom-viewport` (il ne nommait que le fichier de garde et la valve) : ce chemin
    // n'était donc exercé QUE par les chaînes synthétiques ci-dessous, et cette phrase était
    // fausse. Relevé en revue adverse le 2026-09-05, et corrigé du bon côté — le littéral a
    // été écrit dans le commentaire, parce qu'un contrat que `grep data-panzoom-viewport` ne
    // fait pas remonter n'est pas un contrat lisible. Depuis, `PanZoomViewport.tsx` en porte
    // DEUX occurrences (une de commentaire, une de code) : sans découpage, le second cas
    // ci-dessus (`toHaveLength(1)`) rougirait pour la plus sotte des raisons.
    // ⛔ `overflow.ts` ne compte pas : il vit dans `e2e/`, hors de la marche.
    expect(stripComments('// pose data-panzoom-viewport ici\n')).not.toMatch(MOTIF_EMETTEUR)
    expect(stripComments('/*\n * data-panzoom-viewport : ce qu’il promet\n */\n')).not.toMatch(MOTIF_EMETTEUR)
  })

  it('la marche lit un `src/**` NON VIDE, et elle exclut bien les tests', () => {
    // Témoin : sans lui, « 1 émetteur » pourrait vouloir dire « la marche n’a rien lu ».
    const fichiers = fichiersSource().map(f => path.relative(RACINE_DEPOT, f))
    expect(fichiers.length).toBeGreaterThan(500)
    expect(fichiers).toContain(EMETTEUR_ATTENDU)
    expect(
      fichiers.filter(f => f.includes('__tests__')),
      'un fichier de test qui NOMME l’attribut (celui-ci, par exemple) ne doit jamais compter ' +
        'comme émetteur : la garde se déclarerait elle-même en violation.',
    ).toEqual([])
  })
})
