// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde d'EXHAUSTIVITÉ du module de sections (story 28-3.0, AC1–AC4, AC8).
 *
 * ⚠️ **Pourquoi une garde runtime sur l'union, et pas un `satisfies`.** Un
 * `satisfies Record<string, SectionId>` ne narrow pas et ne prouve **rien** sur une clé
 * absente : il accepterait une table vide. La garde importe donc les trois ensembles réels
 * (`STATS_REGISTRY`, `FICHE_VISU_REGISTRY`, `FICHE_PROMOTED_KEYS`), en fait l'union, et
 * vérifie clé par clé. C'est **le seul fichier** de la story autorisé à importer les deux
 * registres fiche : son travail est justement de les confronter (D1).
 *
 * ⚠️ **L'assertion est une ÉQUIVALENCE, pas un « jamais `undefined` ».** `sectionOf` rend
 * `null` aussi bien pour une clé exclue que pour une clé inconnue ; un test qui se
 * contenterait de « la valeur n'est pas `undefined` » serait vert sur une table de natifs
 * VIDE — c'est-à-dire au moment précis où la moitié fiche du sommaire disparaîtrait.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { FICHE_VISU_REGISTRY, FICHE_PROMOTED_KEYS } from '@/lib/fiches/registry'
import { stripComments } from '@/test/stripComments'
import {
  SECTION_ORDER,
  SECTION_LABELS,
  CLES_HORS_SOMMAIRE,
  sectionOf,
  type SectionId,
} from '../sections'

const CLES_TERRITOIRE = STATS_REGISTRY.map((s) => s.key)
const CLES_NATIVES = FICHE_VISU_REGISTRY.map((e) => e.key)
const CLES_CATALOGUE_FICHE = Array.from(new Set<string>([...CLES_NATIVES, ...FICHE_PROMOTED_KEYS]))
const UNION = Array.from(new Set<string>([...CLES_TERRITOIRE, ...CLES_NATIVES, ...FICHE_PROMOTED_KEYS]))

const SOURCE_MODULE = stripComments(
  readFileSync(join(process.cwd(), 'src/lib/charts/sections.ts'), 'utf8'),
)

describe('AC1 — le module est pur, feuille, et seul', () => {
  it("n'importe que `@/lib/statsRegistry` et sa rangée de tête côté applicatif", () => {
    // Story `backlog-sommaire-11a` (AC5) : la rangée de tête (`CLES_HORS_SOMMAIRE`) a migré dans
    // `rangeeDeTete.ts`, un module feuille sans import, que le chipset lit sans lire celui-ci.
    const imports = Array.from(SOURCE_MODULE.matchAll(/from\s+['"]([^'"]+)['"]/g)).map((m) => m[1])
    expect(imports).toEqual(['@/lib/statsRegistry', './rangeeDeTete'])
  })

  it("n'importe ni le registre fiche, ni le moteur de visibilité, ni React, ni le pool", () => {
    expect(SOURCE_MODULE).not.toMatch(/@\/lib\/fiches\/registry/)
    expect(SOURCE_MODULE).not.toMatch(/@\/lib\/visu\//)
    expect(SOURCE_MODULE).not.toMatch(/from\s+['"]react['"]/)
    expect(SOURCE_MODULE).not.toMatch(/@\/lib\/db/)
    // Pas un composant : un `'use client'` ferait entrer le module dans le bundle client de
    // toute page qui l'importe, alors qu'il est consommé aussi côté rendu serveur.
    expect(SOURCE_MODULE).not.toMatch(/['"]use client['"]/)
  })
})

describe('AC2 — `sectionOf` est total sur les 46 clés, et son `null` est nommé', () => {
  it('anti-tautologie — l’union des trois registres est réelle', () => {
    // Le chiffre exact mesuré le 2026-09-04 (F1). Le plancher souple est l'assertion qui
    // survit à l'ajout d'une visu ; l'égalité stricte est là pour que le chiffre annoncé
    // dans la story reste vérifiable tant qu'il tient.
    expect(UNION.length).toBeGreaterThanOrEqual(40)
    expect(CLES_TERRITOIRE).toHaveLength(35)
    expect(CLES_NATIVES).toHaveLength(11)
    expect(FICHE_PROMOTED_KEYS).toHaveLength(26)
    expect(UNION).toHaveLength(46)
    // Les 26 promues sont des entrées de `STATS_REGISTRY` : aucune orpheline.
    expect(FICHE_PROMOTED_KEYS.filter((k) => !CLES_TERRITOIRE.includes(k))).toEqual([])
  })

  it('anti-tautologie — un témoin en dur par SECTION, pas seulement par famille', () => {
    // Une table VIDE rendrait tous les tests d'équivalence verts (tout serait `null` … et
    // tout serait attendu `null` seulement si `CLES_HORS_SOMMAIRE` grossissait). Ces quatre
    // valeurs sont écrites en dur pour que la table doive réellement contenir quelque chose.
    expect(sectionOf('listePatrimoniale')).toBe('conservation') // territoire, `kind:'table'`
    expect(sectionOf('cartePointages')).toBe('cartographie') // territoire, seule carte
    expect(sectionOf('fiche.galeriePhotos')).toBe('presentation') // natif éditorial
    expect(sectionOf('fiche.map')).toBe('cartographie') // natif carte

    // ⛔ **Le trou que ces six lignes ferment, et il était RÉEL au merge** (revue adverse du
    // 2026-09-08, prouvé par mutation) : les quatre témoins ci-dessus n'ancrent que trois des
    // sept sections. `CATEGORY_SECTION` pouvait voir `phenologie` et `temporel` PERMUTÉS —
    // 13 fichiers, 193 tests, tous VERTS. Le symptôme n'est pas un crash : les graphiques de
    // saisonnalité passent sous « Dans le temps » et les graphiques annuels sous « Saisons »,
    // le sommaire (28-3.2) et le chipset groupé (28-3.4) mentent DE CONCERT, chacun restant
    // cohérent avec l'autre. C'est exactement le mode d'échec que la garde de câblage déclare
    // exister pour tuer, atteint par la porte qu'elle ne surveille pas : la table elle-même.
    // ⚠️ L'équivalence de nullité ne peut PAS attraper ça — une permutation ne rend rien `null`.
    // Un témoin par section, et le nom de la clé dit à quoi on l'attache.
    expect(sectionOf('phenologie')).toBe('phenologie') // territoire, catégorie `phenologie`
    expect(sectionOf('calendarObs')).toBe('phenologie') // idem, seconde clé de la catégorie
    expect(sectionOf('observationsAnnuelles')).toBe('temporel') // territoire, catégorie `temporel`
    expect(sectionOf('groupes')).toBe('taxonomie') // territoire, catégorie `taxonomie`
    expect(sectionOf('listeEspeces')).toBe('liste') // territoire, catégorie `liste`

    // ⛔ Les trois natifs `fiche.*` ANALYTIQUES étaient eux aussi sans témoin (même revue, même
    // preuve) : `statutsDetail`/`repartitionLr → 'taxonomie'` et `accumulationObs → 'liste'`
    // laissaient la suite verte. Aucun n'est couvert par un rendu — `statutsDetail` est monté
    // avec `statuts: []` (donc `null`), les deux autres sont `defaultVisible:false` ou
    // taxon-only. Or `fiche.statutsDetail` est le SEUL membre de `conservation` sur la fiche
    // espèce : le déplacer fait disparaître la section entière du sommaire.
    expect(sectionOf('fiche.statutsDetail')).toBe('conservation')
    expect(sectionOf('fiche.repartitionLr')).toBe('conservation')
    expect(sectionOf('fiche.accumulationObs')).toBe('temporel')
    expect(sectionOf('fiche.especes')).toBe('liste')
  })

  it('`CLES_HORS_SOMMAIRE` vaut EXACTEMENT {kpiCards, fiche.kpi}', () => {
    expect(Array.from(CLES_HORS_SOMMAIRE).sort()).toEqual(['fiche.kpi', 'kpiCards'])
  })

  it('pour les 46 clés connues, `sectionOf(k) === null` ⇔ `CLES_HORS_SOMMAIRE.has(k)`', () => {
    const divergences = UNION.filter(
      (key) => (sectionOf(key) === null) !== CLES_HORS_SOMMAIRE.has(key),
    )
    // Le message d'échec NOMME les clés fautives : une clé retirée de la table des natifs
    // tomberait sinon en « hors sommaire » sans que personne ne sache laquelle.
    expect(divergences, `clés sans section (ou exclues à tort) : ${divergences.join(', ')}`).toEqual(
      [],
    )
  })

  it('toute section rendue appartient à `SECTION_ORDER`', () => {
    const horsOrdre = UNION.map(sectionOf).filter(
      (s): s is SectionId => s !== null && !SECTION_ORDER.includes(s),
    )
    expect(horsOrdre).toEqual([])
  })

  it('une clé inconnue rend `null` (et ne jette pas)', () => {
    expect(sectionOf('cléQuiNExistePas')).toBeNull()
    expect(sectionOf('')).toBeNull()
  })

  it('une clé héritée d’`Object.prototype` rend `null`, jamais une FONCTION', () => {
    // ⛔ Défaut réel au merge : `NATIF_FICHE_SECTION[key]` sur un objet littéral traverse
    // `Object.prototype`, donc `sectionOf('constructor')` rendait la fonction `Object` —
    // valeur truthy, retournée telle quelle, en violation de la signature `SectionId | null`.
    // La signature accepte `string` : rien n'empêche une clé d'URL ou de configuration d'y
    // transiter, et le symptôme aval aurait été un `data-section="function Object() {…}"`,
    // sélectionné par `[data-section]` et sans entrée dans `SECTION_LABELS`.
    for (const cle of ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__']) {
      const v = sectionOf(cle)
      expect(v, `sectionOf('${cle}') doit rendre null`).toBeNull()
      expect(typeof v).not.toBe('function')
    }
  })
})

describe('AC3 — les sept sections sont ordonnées, complètes et étiquetées', () => {
  it('`SECTION_ORDER` est complet, sans doublon, dans l’ordre canonique', () => {
    expect(SECTION_ORDER).toEqual([
      'taxonomie',
      'phenologie',
      'conservation',
      'temporel',
      'cartographie',
      'liste',
      'presentation',
    ])
    expect(new Set(SECTION_ORDER).size).toBe(SECTION_ORDER.length)
    // Complétude prouvée face à l'union des `SectionId` — `SECTION_LABELS` est déclaré avec
    // `satisfies Record<SectionId, string>`, ses clés SONT donc l'union exhaustive.
    expect([...SECTION_ORDER].sort()).toEqual(Object.keys(SECTION_LABELS).sort())
  })

  it('aucun libellé n’est vide', () => {
    for (const section of SECTION_ORDER) {
      expect(SECTION_LABELS[section].trim().length).toBeGreaterThan(0)
    }
  })

  it('`SECTION_ORDER` n’est dérivé d’aucun ordre d’affichage (assertion de source)', () => {
    // D3 : l'ordre est un littéral. Le dériver de l'ordre de clic donnerait deux sommaires
    // différents à deux visiteurs de même composition.
    expect(SOURCE_MODULE).not.toMatch(/statsOrder/)
    expect(SOURCE_MODULE).not.toMatch(/\.sort\s*\(/)
  })
})

// Story `backlog-sommaire-11a` (AC5) : `sectionsDuCatalogue` est retiré avec son seul lecteur
// (`SectionTOC`, qui lit désormais les sections du layout). Sa règle (une section sans membre au
// catalogue n'a pas d'entrée) vit dans `segmentsDeLaSurface` (`composerAffichage.ts`), testée par
// `sortieSommaire.test.ts`.
