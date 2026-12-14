// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-13 — **tests d'acceptation du retrait du LOD par rang** sur les 4 SVG maison de
 * `/especes`.
 *
 * ⚠️ **Ce fichier ne remplace PAS le contrat de parité des labels : il n'y en a plus** (D8). Après
 * suppression, il ne reste que la garde géométrique, déjà partagée par les 4 surfaces et testée
 * unitairement dans `labelFit.test.ts`. Ce qui est vérifié ici est ce qu'un test unitaire ne peut
 * pas voir : ce que les composants RENDENT sur un arbre de taille réaliste.
 *
 * ⚠️ **Les mesures portent sur une fixture SYNTHÉTIQUE**, la base réelle n'étant joignable que par
 * tunnel SSH (fermé au moment de la story). Elle reproduit les trois seules grandeurs dont dépend la
 * décision d'étiquetage — distribution des richesses, longueur des noms rendus, profondeur — et rien
 * d'autre. La garde qui tranche pour de bon reste AC-10, la revue navigateur du porteur.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { vi } from 'vitest'
import React from 'react'
import TreemapChart from '../TreemapChart'
import PartitionChart from '../PartitionChart'
import { PanZoomScaleContext, PanZoomZoomContext } from '@/components/dashboards/PanZoomViewport'
import {
  CHAR_RATIO,
  LABEL_PAD,
  MIN_FONT_SCREEN,
  MIN_LABEL_CHARS,
  MIN_LABEL_CHARS_VERTICAL,
  VERTICAL_RATIO,
  fitOrientedLabel,
} from '@/lib/especes/labelFit'
import { SEGMENT_PAD } from '@/lib/especes/segmentPaint'
import { translateTaxonLabel } from '@/utils/formatters'
import { TREEMAP_HEADER_PX } from '@/lib/especes/treemapLayout'
import RadialTreeChart, { LABEL_RUN } from '../RadialTreeChart'
import type { TreemapRect } from '@/lib/especes/treemapLayout'
import type { PartitionNode } from '@/lib/especes/partitionLayout'
import {
  monter,
  textesRendus,
  textesLibelles,
  violationsParente,
  nbLabelsApparies,
  largeurTexte,
  epaisseurAnneau,
  boitesTexteCouronne,
  cheminsRendus,
  seChevauchent,
  LAYOUTS,
  FIT_SCALE,
} from './fixtures/mesureLabels'
import type { LabelStatsRepr } from '../labelStatsProbe'
import { DEFAULT_MAX_ZOOM_BY_REPR } from '@/lib/especes/zoomLimits'
import { CADRE_COURONNE, HERPETO, MARGES_COURONNE, layoutCouronne } from './fixtures/couronneHerpeto'

const REPRS: LabelStatsRepr[] = ['treemap', 'icicle', 'sunburst', 'radial']
const RAMP = ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f', '#daa520', '#228b22', '#8b4513']

/**
 * ⭐⭐ **Story 26-14 — « au zoom maximal » est désormais DÉRIVÉ, plus jamais écrit à la main.**
 *
 * Ces AC disaient « au fit ET au zoom maximal » avec un littéral `4.25` — la valeur qu'affichait le
 * badge sous l'ancien plafond ABSOLU `DEFAULT_MAX_SCALE = 4` sur une surface au fit `0,94`. Depuis que
 * le plafond est relatif et **réglable par représentation** (`DEFAULT_MAX_ZOOM_BY_REPR`), ce littéral
 * aurait fait exactement la pire chose : rester **vert** en n'éprouvant plus le régime extrême, tout
 * en continuant d'affirmer dans son intitulé qu'il l'éprouve. C'est AC-4 de 26-14 : le même AC rejoué
 * au nouveau plafond, et arrimé à sa source pour ne plus jamais dériver.
 *
 * ⚠️ **La valeur n'est pas assertée ici** (D4 : les tests verrouillent la forme, pas les chiffres) :
 * elle est LUE. Un arbitrage du porteur qui la déplace re-tend ces mesures sans toucher une ligne.
 *
 * ⚠️ **Limite honnête, à ne pas oublier** : sous jsdom, la largeur d'un label est calculée par la
 * métrique déterministe `CHAR_RATIO` — la même arithmétique qui a décidé du rendu. Ce fichier prouve
 * donc la **cohérence** de la garde à fort zoom, jamais que le moteur de rendu réel écrit dans la même
 * boîte (D6 : à `scale = 12`, `fontSize` tombe sous 0,6 unité utilisateur, régime où les moteurs
 * arrondissent la métrique de police). Cette seconde question est la revue navigateur, AC-10.
 */
const PALIER_HAUT: Record<LabelStatsRepr, number> = {
  treemap: DEFAULT_MAX_ZOOM_BY_REPR.treemap,
  icicle: DEFAULT_MAX_ZOOM_BY_REPR.icicle,
  sunburst: DEFAULT_MAX_ZOOM_BY_REPR.sunburst,
  radial: DEFAULT_MAX_ZOOM_BY_REPR.radial,
}

// ─────────────────────────────────────────────────────────────────────────────
// AC-2 — suppression COMPLÈTE, pas neutralisation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Les 10 symboles retirés par D4. ⚠️ **La liste est écrite en dur, et c'est le point** : un test qui
 * la dériverait des exports de `labelFit` serait tautologique (il vérifierait que ce qui existe
 * existe). Écrite ici, elle rougit si l'un d'eux revient — y compris sous un autre fichier.
 */
const SYMBOLES_RETIRES = [
  'labelAllowedAtDepth',
  'nextVisibleDepth',
  'visibleDepth',
  'ZOOM_DEPTH_STEPS',
  'ZOOM_DEPTH_HYSTERESIS',
  'BASE_VISIBLE_DEPTH',
  'MAX_VISIBLE_DEPTH',
  'stepForDepth',
  'verticalAllowedAtDepth',
  'VERTICAL_MIN_DEPTH',
] as const

const RACINE = path.resolve(__dirname, '../../../..') // → src/

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) fichiersTs(p, acc)
    else if (/\.(ts|tsx)$/.test(e.name)) acc.push(p)
  }
  return acc
}

describe('AC-2 — les symboles du LOD par rang n’existent plus, et personne ne les importe', () => {
  const source = fs.readFileSync(path.join(RACINE, 'lib/especes/labelFit.ts'), 'utf8')

  /**
   * ⚠️ **Le scan de DÉCLARATION porte sur tout `src/`, pas sur le seul `labelFit.ts`.** La promesse
   * de D4 est « ces symboles n'existent plus », pas « ils ne sont plus à cet endroit-là » : borner
   * la recherche au fichier d'origine laissait passer exactement la résurrection qu'elle redoute —
   * un `src/lib/especes/labelLod.ts` neuf qui redéclare `visibleDepth`, consommé depuis `src/lib/`
   * ou `src/hooks/`, et les deux assertions restaient vertes. Trouvé en revue adverse (26-13).
   *
   * ⛔ Ne pas restreindre à nouveau la portée « pour aller plus vite » : le coût est une lecture de
   * fichiers déjà en cache, le bénéfice est la seule chose que cet AC promet.
   */
  const TOUS_LES_TS = fichiersTs(RACINE).filter((f) => !/__tests__/.test(f))

  it('aucun des 10 symboles n’est DÉCLARÉ nulle part dans `src/`', () => {
    const fautifs: string[] = []
    for (const f of TOUS_LES_TS) {
      const contenu = fs.readFileSync(f, 'utf8')
      for (const s of SYMBOLES_RETIRES) {
        const declaration = new RegExp(`(export\\s+)?(const|function|let|class)\\s+${s}\\b`)
        if (declaration.test(contenu)) fautifs.push(`${path.relative(RACINE, f)} → ${s}`)
      }
    }
    expect(fautifs).toEqual([])
  })

  it('aucun des 10 symboles n’est déclaré dans `labelFit.ts` (le foyer d’origine)', () => {
    for (const s of SYMBOLES_RETIRES) {
      const declaration = new RegExp(`(export\\s+)?(const|function)\\s+${s}\\b`)
      expect(declaration.test(source), `${s} est encore déclaré`).toBe(false)
    }
  })

  /**
   * ⭐ **La garde qui mord vraiment.** D4 : « un export mort dans un module pur partagé n'est pas
   * neutre — il est découvrable, il est testé, donc il a l'air sain, et le prochain qui pave une
   * surface l'importera parce qu'il est là ». Ce test empêche exactement ce retour, y compris si
   * quelqu'un réintroduisait le mécanisme dans un AUTRE module.
   *
   * ⚠️ **Tout `src/`, pas le seul `src/components/`** : un hook (`src/hooks/`) ou un module de
   * layout (`src/lib/especes/partitionLayout.ts`) est un site de réintroduction aussi plausible
   * qu'un composant, et il était hors du filet.
   */
  it('aucun fichier de `src/` n’importe un symbole de LOD par rang', () => {
    const fautifs: string[] = []
    for (const f of TOUS_LES_TS) {
      const contenu = fs.readFileSync(f, 'utf8')
      // Les imports seuls : une mention en COMMENTAIRE (« supprimé en 26-13 ») est légitime et
      // documentaire — c'est même ce que D6 demande de conserver.
      for (const ligne of contenu.split('\n')) {
        if (!/^\s*import\b/.test(ligne)) continue
        for (const s of SYMBOLES_RETIRES) {
          if (new RegExp(`\\b${s}\\b`).test(ligne)) fautifs.push(`${path.relative(RACINE, f)} → ${s}`)
        }
      }
    }
    expect(fautifs).toEqual([])
  })

  it('le barème de l’ARBRE est INTACT — il n’était pas visé (surface où le rang prédit la place)', () => {
    expect(source).toMatch(/const LEVEL_MIN_ZOOM/)
    expect(source).toMatch(/export function labelVisibleAtRelativeZoom/)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC-3 — le vertical survit (D3, piège n°1)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * ⚠️⚠️ **C'est le seul AC dont l'échec est TOTALEMENT muet.** `verticalAllowedAtDepth(null)` valait
 * `false` ; en retirant le LOD, `depth` disparaît. Un retrait naïf aurait donc supprimé tous les
 * labels couchés de la Mosaïque et de l'Empilement — aucune erreur, aucun type, aucun autre test.
 */
describe('AC-3 — un couloir `w=40, h=400` écrit COUCHÉ, sur la Mosaïque comme sur l’Empilement', () => {
  const NOM = 'Rhyparochromidae'

  it('Mosaïque (feuille : la boîte est le carreau entier)', () => {
    const carreau = {
      coord: { kind: 'supra', rang: 'famille', lbNom: NOM },
      name: NOM,
      level: 5,
      depth: 5,
      value: 10,
      isLeaf: true,
      isUnknown: false,
      classeIndex: 0,
      siblingIndex: 0,
      headerH: 0,
      x: 0,
      y: 0,
      w: 40,
      h: 400,
    } as TreemapRect
    const { container } = render(
      <PanZoomScaleContext.Provider value={1}>
        <PanZoomZoomContext.Provider value={null}>
          <TreemapChart
            nodes={[carreau]}
            width={40}
            height={400}
            activeSelection={null}
            onFilterNode={vi.fn()}
            reducedMotion
            ramp={RAMP}
          />
        </PanZoomZoomContext.Provider>
      </PanZoomScaleContext.Provider>
    )
    const t = container.querySelector('text')!
    expect(t).not.toBeNull()
    expect(t.getAttribute('transform')).toMatch(/^rotate\(-90, /)
  })

  it('Empilement (lamelle)', () => {
    const lamelle = {
      coord: { kind: 'supra', rang: 'famille', lbNom: NOM },
      name: NOM,
      level: 5,
      depth: 5,
      value: 10,
      isUnknown: false,
      classeIndex: 0,
      siblingIndex: 0,
      x0: 0,
      x1: 1,
      y0: 0,
      y1: 1,
    } as PartitionNode
    const { container } = render(
      <PanZoomScaleContext.Provider value={1}>
        <PanZoomZoomContext.Provider value={null}>
          <PartitionChart
            nodes={[lamelle]}
            width={40}
            height={400}
            activeSelection={null}
            onFilterNode={vi.fn()}
            reducedMotion
            ramp={RAMP}
          />
        </PanZoomZoomContext.Provider>
      </PanZoomScaleContext.Provider>
    )
    const t = container.querySelector('text')!
    expect(t).not.toBeNull()
    expect(t.getAttribute('transform')).toMatch(/^rotate\(-90, /)
  })

  it('⛔ un BANDEAU ne se couche jamais — le `bandeau ? false :` a survécu au retrait', () => {
    // Un bandeau de 18 px dans un carreau haut : sans le `false`, la boîte `40 × 18` refuserait de
    // toute façon, mais le jour où le bandeau grossirait, l'intention doit rester écrite.
    const parent = {
      coord: { kind: 'supra', rang: 'ordre', lbNom: 'Diptera' },
      name: 'Diptera',
      level: 4,
      depth: 4,
      value: 10,
      isLeaf: false,
      isUnknown: false,
      classeIndex: 0,
      siblingIndex: 0,
      headerH: TREEMAP_HEADER_PX,
      x: 0,
      y: 0,
      w: 300,
      h: 400,
    } as TreemapRect
    const { container } = render(
      <PanZoomScaleContext.Provider value={1}>
        <PanZoomZoomContext.Provider value={null}>
          <TreemapChart
            nodes={[parent]}
            width={300}
            height={400}
            activeSelection={null}
            onFilterNode={vi.fn()}
            reducedMotion
            ramp={RAMP}
          />
        </PanZoomZoomContext.Provider>
      </PanZoomScaleContext.Provider>
    )
    expect(container.querySelector('text')!.getAttribute('transform')).toBeNull()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC-4 — non-débordement, MESURÉ (promesse littérale du porteur)
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-4 — aucun label ne dépasse de sa case, au fit ET au zoom maximal', () => {
  for (const palier of ['fit', 'plafond'] as const) {
    it(`Mosaïque et Empilement — comparaison au rect FRÈRE (${palier})`, () => {
      for (const repr of ['treemap', 'icicle'] as const) {
        const z = palier === 'fit' ? 1 : PALIER_HAUT[repr]
        const { container, unmount } = monter(repr, z)
        let mesures = 0
        for (const g of container.querySelectorAll('g[data-node-key]')) {
          const text = g.querySelector('text')
          const rect = g.querySelector('rect')
          if (!text || !rect || !text.textContent) continue
          mesures += 1
          const couche = (text.getAttribute('transform') ?? '').includes('rotate')
          const axe = Number(rect.getAttribute(couche ? 'height' : 'width')) - LABEL_PAD
          // Tolérance d'un demi-pixel : le rendu arrondit `font-size` à l'écriture de l'attribut.
          expect(largeurTexte(text), `${repr} · ${text.textContent}`).toBeLessThanOrEqual(axe + 0.5)
        }
        expect(mesures, `${repr} : aucun label mesuré, l’AC serait vacu`).toBeGreaterThan(0)
        unmount()
      }
    })
  }

  // ⚠️ **Les deux surfaces radiales sont mesurées aux DEUX paliers, comme les deux autres.** L'AC dit
  // « au fit ET au zoom maximal » ; ne les éprouver qu'au fit laissait la moitié de la promesse hors
  // du filet, sur les deux surfaces où le retrait du LOD tombe « en falaise » (D7). Relevé en revue
  // adverse (26-13) — le fait tenait déjà, c'est la couverture qui manquait.
  for (const palier of ['fit', 'plafond'] as const) {
    it(`Rayonnement — le texte court le long du RAYON, jamais de l’arc (${palier})`, () => {
      const z = palier === 'fit' ? 1 : PALIER_HAUT.sunburst
      const { container, unmount } = monter('sunburst', z)
      const parCle = new Map<string, Element>()
      container.querySelectorAll('g[data-node-key]').forEach((g) => {
        const t = g.querySelector('text')
        if (t) parCle.set(g.getAttribute('data-node-key')!, t)
      })
      let mesures = 0
      LAYOUTS.sunburst.forEach((n, i) => {
        const t = parCle.get(`${n.coord.rang}:${n.name}`)
        if (!t) return
        mesures += 1
        expect(largeurTexte(t), n.name).toBeLessThanOrEqual(epaisseurAnneau(i) + 0.5)
      })
      expect(mesures, 'aucun label mesuré, l’AC serait vacu').toBeGreaterThan(0)
      unmount()
    })

    it(`Couronne — le texte tient dans sa course radiale \`LABEL_RUN\` (${palier})`, () => {
      const z = palier === 'fit' ? 1 : PALIER_HAUT.radial
      const { container, unmount } = monter('radial', z)
      const textes = textesLibelles(container)
      expect(textes.length).toBeGreaterThan(0)
      for (const t of textes) expect(largeurTexte(t), t.textContent!).toBeLessThanOrEqual(LABEL_RUN + 0.5)
      unmount()
    })
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// AC-5 — non-chevauchement sur la Couronne (D7, le risque asymétrique)
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-5 — sur la Couronne, deux labels ne se recouvrent pas', () => {
  /**
   * ⚠️ **La vue ZOOMÉE est ce qui rend l'AC non vacu.** Au repos, la Couronne ne monte que son
   * squelette Règne→Classe (27 nœuds) : elle est déjà bornée par `representations_config.radial
   * .default_depth` (26-11), et le LOD y était de fait INERTE — mesuré 27/27 avant comme après. Le
   * risque que D7 nomme n'existe qu'où la densité angulaire monte.
   */
  // `vue zoomée` (ex-« branche dépliée ») : la fixture est reconstruite au format du re-root
  // (`backlog-especes-vue-derivee-du-filtre-2`), même rôle, même plancher.
  for (const [nom, deplie, plancher] of [['au repos', false, 20], ['vue zoomée', true, 30]] as const) {
    it(`${nom} — aucune collision entre labels SANS lien d’ascendance`, () => {
      const { container, unmount } = monter('radial', 1, deplie)
      const boites = boitesTexteCouronne(container)
      // Non vacu : il faut assez de labels pour que la question se pose.
      expect(boites.length, 'trop peu de labels, l’AC serait vacu').toBeGreaterThan(plancher)
      const textes = textesRendus(container)
      const chemins = cheminsRendus(deplie, textes)
      const apparentes = (a: string, b: string) => b.startsWith(a + '/') || a.startsWith(b + '/')
      const collisions: string[] = []
      for (let i = 0; i < boites.length; i++) {
        for (let j = i + 1; j < boites.length; j++) {
          if (apparentes(chemins[i], chemins[j])) continue // hors périmètre, cf. ci-dessous
          if (seChevauchent(boites[i], boites[j])) collisions.push(`${textes[i]} ∩ ${textes[j]}`)
        }
      }
      expect(collisions).toEqual([])
      unmount()
    })
  }

  /**
   * ⚠️⚠️ **Constat INVERSÉ par la story `backlog-couronne-labels-2` (AC4).** Ce test figeait que le
   * recouvrement ANCÊTRE↔DESCENDANT sur une même radiale SUBSISTAIT (`LABEL_RUN` 84 > écart
   * d'anneau ~65), écrit pour rougir le jour de la réparation. La réparation est venue en deux
   * temps : la story 1 replie les chaînes d'enfants uniques, la story 2 borne la course d'un
   * libellé INTÉRIEUR à l'espace entre son anneau et le suivant (`pasAnneau − 2 × LABEL_GAP`).
   * Le recouvrement est désormais géométriquement impossible : aucune paire de libellés rendus ne
   * se chevauche, paires apparentées COMPRISES, à tout zoom.
   *
   * ⚠️ L'exemption des paires apparentées de `rejeterCollisions` RESTE : sans objet géométrique,
   * elle empêche de réarmer la cascade par la parenté (45 labels → 9) si une course redevenait trop
   * longue. C'est ce test, et non le rejet, qui garde la propriété.
   */
  const VUES_2613 = [['au repos', false], ['vue zoomée', true]] as const
  for (const echelle of [1, 2, 8]) {
    for (const [nom, deplie] of VUES_2613) {
      it(`aucun recouvrement, paires apparentées comprises — fixture 26-13 ${nom}, scale ${echelle}`, () => {
        const { container, unmount } = monter('radial', echelle / FIT_SCALE, deplie)
        const boites = boitesTexteCouronne(container)
        expect(boites.length, 'aucun label, l’AC serait vacu').toBeGreaterThan(0)
        const textes = textesRendus(container)
        const recouvrements: string[] = []
        for (let i = 0; i < boites.length; i++) {
          for (let j = i + 1; j < boites.length; j++) {
            if (seChevauchent(boites[i], boites[j])) recouvrements.push(`${textes[i]} ∩ ${textes[j]}`)
          }
        }
        expect(recouvrements).toEqual([])
        unmount()
      })
    }

    it(`aucun recouvrement, paires apparentées comprises — fixture herpéto, scale ${echelle}`, () => {
      const layout = layoutCouronne(HERPETO)
      const { container, unmount } = render(
        <PanZoomScaleContext.Provider value={echelle}>
          <PanZoomZoomContext.Provider value={echelle}>
            <RadialTreeChart
              layout={layout}
              width={CADRE_COURONNE.width}
              height={CADRE_COURONNE.height}
              margin={MARGES_COURONNE}
              activeSelection={null}
              onFilterNode={vi.fn()}
              reducedMotion
              ramp={RAMP}
            />
          </PanZoomZoomContext.Provider>
        </PanZoomScaleContext.Provider>
      )
      // Le titre central n'est pas un libellé radial : hors du périmètre de cet AC.
      const radiaux = (t: Element) => !t.closest('[data-titre-centre]')
      const boites = boitesTexteCouronne(container).filter((_, k) => radiaux(textesLibelles(container)[k]))
      const textes = textesLibelles(container).filter(radiaux).map((t) => t.textContent)
      expect(boites.length, 'aucun label, l’AC serait vacu').toBeGreaterThan(0)
      const recouvrements: string[] = []
      for (let i = 0; i < boites.length; i++) {
        for (let j = i + 1; j < boites.length; j++) {
          if (seChevauchent(boites[i], boites[j])) recouvrements.push(`${textes[i]} ∩ ${textes[j]}`)
        }
      }
      expect(recouvrements).toEqual([])
      unmount()
    })
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// AC-6 — inclusion sur les surfaces où le proxy de rang était SAIN
// ─────────────────────────────────────────────────────────────────────────────

/**
 * ⭐⭐ **Golden capturé AVANT le retrait, sur la même fixture** (harnais S1, exécution du
 * 2026-07-30). C'est le test que la revue navigateur ne sait PAS faire : l'œil voit ce qu'on a
 * gagné, jamais ce qu'on a perdu.
 */
const GOLDEN_SUNBURST_AVANT = [
  'Actinoptéryg…', 'Agaricomycèt…', 'Animaux', 'Arachnides', 'Arthropodes', 'Basidiomycèt…',
  'Bryophytes', 'Bryopsides', 'Champignons', 'Chordés', 'Gastéropodes', 'Insectes', 'Liliopsides',
  'Lécanoromycè…', 'Magnoliopsid…', 'Malacostracés', 'Mammifères', 'Mollusques', 'Oiseaux',
  'Plantes', 'Trachéophytes',
]

/**
 * ⚠️⚠️ **L'UNIQUE exception, mesurée et NOMMÉE** — arbitrage du porteur, 2026-07-30 : AC-7 prime
 * sur AC-6 quand les deux s'excluent.
 *
 * `Lecanoromycetes` est une classe dont le phylum parent `Ascomycota` n'était **déjà pas** écrit
 * avant le retrait. Sur un sunburst, un parent à enfant unique occupe le MÊME secteur angulaire que
 * son enfant mais à un rayon PLUS COURT : son arc est donc plus petit, et il peut se taire là où
 * son enfant écrit. La violation de parenté PRÉEXISTAIT ; la garde d'AC-7 la corrige, et ce label
 * disparaît. Il ne s'agit donc pas d'une perte d'information mais du retrait d'un nom qui flottait
 * sans repère — exactement le défaut qu'AC-7 vise.
 *
 * ⛔ Si cette liste s'allonge, ce n'est plus une exception : c'est que la garde de parenté coûte
 * plus que prévu, et la question se rouvre devant l'écran.
 */
const EXCEPTIONS_PARENTE = ['Lécanoromycè…']

describe('AC-6 — sur le Rayonnement, le jeu de labels au fit ne PERD rien (hors parenté)', () => {
  it('tout label présent avant est encore là — sauf l’exception de parenté, nommée', () => {
    const { container, unmount } = monter('sunburst', 1)
    const apres = new Set(textesRendus(container))
    const perdus = GOLDEN_SUNBURST_AVANT.filter((l) => !apres.has(l))
    expect(perdus).toEqual(EXCEPTIONS_PARENTE)
    unmount()
  })

  it('et le jeu s’est ENRICHI — c’est l’objet de la story', () => {
    const { container, unmount } = monter('sunburst', 1)
    const apres = textesRendus(container)
    expect(apres.length).toBeGreaterThan(GOLDEN_SUNBURST_AVANT.length)
    // Les deux cas que le porteur nomme dans l'origine de la story.
    expect(apres).toContain('Diptères')
    expect(apres).toContain('Hémiptères')
    unmount()
  })

  it('la Couronne au repos est INCHANGÉE — le LOD y était inerte (bornée par `default_depth`)', () => {
    const { container, unmount } = monter('radial', 1)
    expect(textesRendus(container)).toHaveLength(27)
    unmount()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC-7 — cohérence de parenté, la seule garde restante
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-7 — aucun nœud étiqueté sous un parent monté mais anonyme', () => {
  for (const palier of ['fit', 'intermediaire', 'plafond'] as const) {
    it(`les 4 surfaces, ${palier}`, () => {
      for (const repr of REPRS) {
        // Trois régimes : le cadre, un cran intermédiaire, et le plafond DÉRIVÉ de la repr (26-14).
        const z = palier === 'fit' ? 1 : palier === 'intermediaire' ? 2.4 : PALIER_HAUT[repr]
        const { container, unmount } = monter(repr, z)
        expect(violationsParente(repr, container), `${repr} @ z=${z}`).toBe(0)
        unmount()
      }
    })
  }

  /**
   * ⭐⭐⭐ **L'ORACLE VOIT-IL JUSQU'AU BOUT ? — le test qui garde le test.**
   *
   * `violationsParente` apparie le DOM au layout par sous-séquence de noms. Tant que la comparaison
   * était une égalité stricte au nom ENTIER, elle gelait au premier label TRONQUÉ et rendait `false`
   * pour tout le reste de l'arbre : mesuré le 2026-07-30, la Mosaïque tronque 259 de ses 359 labels,
   * l'appariement s'arrêtait au 4ᵉ, et `violationsParente` retournait **0 quoi qu'il arrive**.
   * Supprimer `appliquerParente` de `TreemapChart` laissait les trois `it()` ci-dessus **VERTS** —
   * vérifié par mutation. Les violations que la garde retire réellement sont aux rangs DOM 279-281,
   * très au-delà du point de gel. Trouvé en revue adverse (26-13).
   *
   * ⛔ **Ne pas simplifier `correspondAuNom` en `===`** : c'est exactement la régression que ce test
   * existe pour attraper, et son échec est MUET (l'AC reste vert, il ne mesure simplement plus rien).
   */
  it('l’oracle apparie jusqu’au DERNIER label, troncatures comprises', () => {
    for (const repr of REPRS) {
      const { container, unmount } = monter(repr, 1)
      const textes = textesRendus(container)
      // La couverture se lit sur le nombre de nœuds que l'oracle reconnaît : il doit en retrouver
      // autant qu'il y a de `<text>` au DOM. Un appariement gelé en reconnaît une poignée.
      expect(nbLabelsApparies(repr, container), `${repr} : oracle gelé`).toBe(textes.length)
      unmount()
    }
  })

  /**
   * ⭐⭐ **Contrôle de MORDANT — sans lui, AC-7 pourrait être vert par hasard.** `appliquerParente`
   * est prouvée unitairement ; ce qu'on vérifie ici est que le cas qu'elle attrape existe
   * RÉELLEMENT sur un arbre de taille réaliste. Si la géométrie ne produisait jamais « enfant qui
   * tient sous parent muet », retirer la garde du composant ne ferait rougir personne.
   *
   * On rejoue donc la garde géométrique SEULE (le verdict brut de `fitOrientedLabel`, sans
   * parenté) et on compte ce que la parenté a effectivement retiré au DOM.
   */
  it('la garde n’est PAS vacue : la géométrie seule violerait la parenté au fit', () => {
    const { container, unmount } = monter('treemap', 1)
    const nommes = new Set(
      Array.from(container.querySelectorAll('g[data-node-key]'))
        .filter((g) => g.querySelector('text'))
        .map((g) => g.getAttribute('data-node-key')!)
    )
    const scale = FIT_SCALE // z = 1
    const retiresParLaParente = LAYOUTS.treemap.filter((n) => {
      if (nommes.has(`${n.coord.rang}:${n.name}`)) return false
      const w = Math.max(n.w - SEGMENT_PAD, 0)
      const h = Math.max(n.h - SEGMENT_PAD, 0)
      const bandeau = !n.isLeaf
      const o = fitOrientedLabel(
        { w, h: bandeau ? Math.min(n.headerH, h) : h },
        translateTaxonLabel(n.name),
        scale,
        { verticalAllowed: bandeau ? false : true }
      )
      return o.orientation !== 'none' // la place y était, seule la parenté l'a retiré
    })
    expect(retiresParLaParente.length).toBeGreaterThan(0)
    unmount()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC-8 — les planchers ne sont PAS rouverts par cette story
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-8 — aucune valeur de la garde géométrique n’a bougé', () => {
  it('les 6 constantes de réglage gardent leur valeur tranchée en 26-3 / 26-4 / 26-9', () => {
    // ⚠️ Ces valeurs SONT le curseur du porteur. Si l'écran paraît trop bavard après le retrait, on
    // monte `MIN_FONT_SCREEN` — on ne recrée pas un seuil (D5). Ce test empêche qu'une story
    // « d'ajustement » les déplace en se réclamant de 26-13.
    expect(CHAR_RATIO).toBe(0.58)
    expect(MIN_FONT_SCREEN).toBe(7)
    expect(MIN_LABEL_CHARS).toBe(3)
    expect(MIN_LABEL_CHARS_VERTICAL).toBe(8)
    expect(LABEL_PAD).toBe(6)
    expect(VERTICAL_RATIO).toBe(2.0)
    // ⛔ Mesuré neutre-à-négatif en 26-9 (14 → 18 labels / 508 ; 22 → 17/487) ET il relayoute.
    expect(TREEMAP_HEADER_PX).toBe(18)
  })
})
