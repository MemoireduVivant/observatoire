// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-3 (AC3/AC10) — couverture d'UNION du registre : `Object.keys(REGISTRY)` doit être
 * EXACTEMENT l'univers `REPRESENTATION_IDS`, et chaque entrée doit porter `component`/`label`/
 * `verb`/`icon`. C'est la preuve runtime que la *forcing function* de type (`Record<
 * RepresentationId, …>`) est bien peuplée — un id ajouté à l'union sans entrée casse la compile,
 * mais ce test attrape aussi une entrée mal formée (label vide, icône absente).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { REPRESENTATIONS_REGISTRY, type RepresentationEntry } from '../representationsRegistry'
import { REPRESENTATION_IDS, REPRESENTATION_ZOOM } from '@/lib/representationsCatalog'
import {
  GESTE_DRILL_DESCRIPTION,
  GESTE_DRILL_DESCRIPTION_DOIGT,
  GESTE_ZOOM_DESCRIPTION,
  GESTE_ZOOM_DESCRIPTION_DOIGT,
  phraseDeGeste,
} from '../gestureAffordance'

describe('REPRESENTATIONS_REGISTRY — couverture d’union', () => {
  it('couvre EXACTEMENT REPRESENTATION_IDS (ni id manquant, ni id en trop)', () => {
    expect(new Set(Object.keys(REPRESENTATIONS_REGISTRY))).toEqual(new Set(REPRESENTATION_IDS))
  })

  it('chaque entrée porte id cohérent + label + verb + icon + component', () => {
    for (const id of REPRESENTATION_IDS) {
      const entry: RepresentationEntry = REPRESENTATIONS_REGISTRY[id]
      expect(entry.id).toBe(id)
      expect(typeof entry.label).toBe('string')
      expect(entry.label.length).toBeGreaterThan(0)
      expect(typeof entry.verb).toBe('string')
      expect(entry.verb.length).toBeGreaterThan(0)
      expect(entry.icon).toBeTruthy()
      expect(entry.component).toBeTruthy()
    }
  })

  it('la table est le backbone a11y (a11yPrimary)', () => {
    expect(REPRESENTATIONS_REGISTRY.table.a11yPrimary).toBe(true)
  })

  /**
   * ⭐ Story 26-11 (AC-R7b) — **INV-G n'avait AUCUN filet jusqu'ici.** Le test ci-dessus vérifie que
   * le verbe est *non vide*, jamais qu'il est *distinct* : deux représentations auraient pu porter
   * « Explorer » sans qu'une seule assertion bouge, et le menu aurait présenté deux tuiles au verbe
   * identique — l'exact contraire de ce qu'un verbe d'affordance sert à faire.
   *
   * La 7ᵉ représentation rend le sujet concret : *Ramifier* franchit consciemment INV-G (deux relecteurs
   * y voient un doublon d'intention avec l'Arbre ou la Galaxie), et ce franchissement est
   * ÉCRIT dans le registre. Un doublon LITTÉRAL, lui, doit rester impossible.
   */
  it('⭐ les verbes sont tous DISTINCTS (INV-G — le test de doublon que le projet s’est donné)', () => {
    const verbes = REPRESENTATION_IDS.map((id) => REPRESENTATIONS_REGISTRY[id].verb)
    expect(new Set(verbes).size, `verbes en doublon parmi : ${verbes.join(' · ')}`).toBe(verbes.length)
  })

  it('les LABELS aussi sont distincts (deux tuiles homonymes seraient indiscernables)', () => {
    const labels = REPRESENTATION_IDS.map((id) => REPRESENTATIONS_REGISTRY[id].label)
    expect(new Set(labels).size, `labels en doublon parmi : ${labels.join(' · ')}`).toBe(labels.length)
  })

  // Story 23-4 — la ligne « à quoi ça sert » du composeur admin lit ce champ (consommé, pas
  // dead-export). Optionnel au type, mais renseigné pour les 2 reprs livrées.
  it('chaque entrée porte une description non vide (ligne « à quoi ça sert »)', () => {
    for (const id of REPRESENTATION_IDS) {
      expect(typeof REPRESENTATIONS_REGISTRY[id].description).toBe('string')
      expect(REPRESENTATIONS_REGISTRY[id].description!.length).toBeGreaterThan(0)
    }
  })

  /**
   * Story 26-7 (AC-7g) — **la description des deux reprs à drill NOMME le geste**, et elle le fait
   * en réutilisant la constante partagée.
   *
   * ⚠️ **Cet AC n'avait aucune preuve** (code-review 26-7) : seul un commentaire l'affirmait, et la
   * phrase était recopiée en dur, dans une variante déjà divergente du chip d'amorce. C'est le canal
   * ACCESSIBLE de l'affordance — le SVG est `aria-hidden`, curseur et tooltip sont muets pour l'AT :
   * sa disparition serait la régression la plus silencieuse de la story.
   */
  /**
   * Story `backlog-especes-vue-derivee-du-filtre-2` (T6) : la Couronne passe du côté « avec drill ».
   * Elle se re-roote au double clic comme l'Empilement et le Rayonnement ; sa description promettait
   * jusque-là de « déplier une branche sans perdre le contexte », ce que l'abrogation de l'option B
   * rend faux.
   */
  const AVEC_DRILL = ['icicle', 'sunburst', 'radial'] as const

  /**
   * Story `backlog-smartphone-9` (D9-4, AC7) : la description est en DEUX parties : « ce que ça
   * montre » (`description`, vraie partout) et « comment s'en servir » (`gesteVue`, qui DÉSIGNE les
   * constantes de `gestureAffordance.ts`, selon le geste). Les deux promesses de 26-7 survivent à la
   * séparation, et valent désormais au doigt comme à la souris.
   */
  it('icicle, sunburst et radial NOMMENT le geste de forage, à la souris comme au doigt (AC-7g, AC7)', () => {
    for (const id of AVEC_DRILL) {
      expect(REPRESENTATIONS_REGISTRY[id].gesteVue).toBe('exploration')
      expect(phraseDeGeste(REPRESENTATIONS_REGISTRY[id].gesteVue, 'souris')).toBe(GESTE_DRILL_DESCRIPTION)
      expect(phraseDeGeste(REPRESENTATIONS_REGISTRY[id].gesteVue, 'doigt')).toBe(GESTE_DRILL_DESCRIPTION_DOIGT)
    }
  })

  it('les reprs SANS drill ne promettent pas le geste, ni au doigt ni à la souris (une description qui mentirait)', () => {
    // Tableau, Arbre, Mosaïque, Galaxie : aucun re-root au double clic (D1/D10).
    for (const id of REPRESENTATION_IDS.filter((r) => !(AVEC_DRILL as readonly string[]).includes(r))) {
      const entry = REPRESENTATIONS_REGISTRY[id]
      for (const geste of ['souris', 'doigt', null] as const) {
        const texte = `${entry.description} ${phraseDeGeste(entry.gesteVue, geste) ?? ''}`
        expect(texte, `${id} / ${geste}`).not.toContain(GESTE_DRILL_DESCRIPTION)
        expect(texte, `${id} / ${geste}`).not.toContain(GESTE_DRILL_DESCRIPTION_DOIGT)
        expect(texte, `${id} / ${geste}`).not.toMatch(/double|deux fois|explorer/i)
      }
    }
  })

  it('la Mosaïque annonce le zoom seul ; Tableau, Arbre et Galaxie n’ont aucune ligne « comment » (P10-2)', () => {
    expect(REPRESENTATIONS_REGISTRY.treemap.gesteVue).toBe('zoom')
    expect(phraseDeGeste('zoom', 'souris')).toBe(GESTE_ZOOM_DESCRIPTION)
    expect(phraseDeGeste('zoom', 'doigt')).toBe(GESTE_ZOOM_DESCRIPTION_DOIGT)
    for (const id of ['table', 'tree', 'galaxie'] as const) {
      expect(REPRESENTATIONS_REGISTRY[id].gesteVue).toBeNull()
      expect(phraseDeGeste(REPRESENTATIONS_REGISTRY[id].gesteVue, 'doigt')).toBeNull()
      expect(phraseDeGeste(REPRESENTATIONS_REGISTRY[id].gesteVue, 'souris')).toBeNull()
    }
  })

  it('une vue qui annonce un geste de zoom est zoomable (la phrase ne promet pas un pincement mort)', () => {
    for (const id of REPRESENTATION_IDS) {
      if (REPRESENTATIONS_REGISTRY[id].gesteVue !== null) expect(REPRESENTATIONS_REGISTRY[id].zoomable, id).toBe(true)
    }
  })

  it('sans geste relevé (clavier, lecteur d’écran), la ligne « comment » reste la phrase souris (D9-3)', () => {
    expect(phraseDeGeste('exploration', null)).toBe(GESTE_DRILL_DESCRIPTION)
    expect(phraseDeGeste('zoom', null)).toBe(GESTE_ZOOM_DESCRIPTION)
  })

  it('la ligne doigt ne parle ni de clic, ni de double-clic, ni de molette (AC8)', () => {
    for (const phrase of [GESTE_DRILL_DESCRIPTION_DOIGT, GESTE_ZOOM_DESCRIPTION_DOIGT]) {
      expect(phrase).not.toMatch(/clic|molette/i)
    }
  })

  it('aucune phrase de geste n’est écrite en dur dans le registre : « montre » seul (D9-4, AC7)', () => {
    const source = readFileSync(join(process.cwd(), 'src/components/dashboards/representations/representationsRegistry.tsx'), 'utf8')
    // Hors commentaires : seuls les littéraux de code comptent.
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    expect(code).not.toMatch(/Double-clic|Molette|Pincez|Touchez|GESTE_[A-Z_]*DESCRIPTION/)
    for (const id of REPRESENTATION_IDS) {
      expect(REPRESENTATIONS_REGISTRY[id].description).not.toMatch(/clic|molette|pincez|touchez|glisser/i)
    }
  })

  it('la Couronne ne promet plus de « déplier une branche » (option B abrogée)', () => {
    expect(REPRESENTATIONS_REGISTRY.radial.description).not.toMatch(/déplier/i)
  })
})

/**
 * Story `backlog-pilule-zoom-encre-et-parite-zoomables` (AC3 / D1) — **le registre EXPOSE le profil
 * de zoom, il ne le RE-SAISIT jamais.**
 *
 * ⚠️ **Ce bloc a été ajouté en revue adverse (2026-08-01) : il était PROMIS et absent.** L'en-tête de
 * `representationZoomProfile.test.ts` annonçait *« D1 place les deux champs sur `RepresentationEntry`
 * — et ils y sont (test plus bas) »*, et ce test n'existait nulle part. Un lecteur suivant le renvoi
 * cherchait une preuve qui n'a jamais été écrite.
 *
 * ⛔ **Et surtout, le commentaire du registre affirmait *« le spread rend la faute impossible, pas
 * seulement improbable »* — ce qui était FAUX.** Le spread `...REPRESENTATION_ZOOM.<id>` est placé
 * AVANT les autres clés de l'entrée : re-taper `zoomable: true` n'importe où après lui l'écrase,
 * TypeScript l'accepte (types identiques), et **rien ne rougissait**. La divergence muette que D8
 * décrit — deux sources de vérité qui coïncident jusqu'au jour où elles cessent — restait donc
 * atteignable en une ligne, dans le fichier même qui prétendait l'avoir fermée.
 *
 * Deux verrous, et ils ne couvrent pas la même faute :
 *  1. **accord de valeurs** — attrape la re-saisie DIVERGENTE (aujourd'hui) ;
 *  2. **garde structurelle** — attrape la re-saisie CONFORME, qui rétablit une seconde source de
 *     vérité en silence et ne divergera que plus tard. Sans elle, aucun test de valeur ne peut
 *     distinguer « dérivé » de « recopié » tant que les deux coïncident.
 */
describe('AC3 — le profil de zoom du registre est DÉRIVÉ du catalogue, jamais recopié', () => {
  it('les deux champs sont présents, typés, et ÉGAUX au catalogue pour les 7 ids', () => {
    for (const id of REPRESENTATION_IDS) {
      const entry = REPRESENTATIONS_REGISTRY[id]
      expect(typeof entry.zoomable, id).toBe('boolean')
      expect(typeof entry.zoomIndicator, id).toBe('boolean')
      expect(entry.zoomable, `${id} — le registre doit refléter le catalogue`).toBe(
        REPRESENTATION_ZOOM[id].zoomable,
      )
      expect(entry.zoomIndicator, `${id} — le registre doit refléter le catalogue`).toBe(
        REPRESENTATION_ZOOM[id].zoomIndicator,
      )
    }
  })

  it('⭐ garde STRUCTURELLE — aucune valeur de zoom n’est re-tapée dans le registre (spread seul)', () => {
    const src = readFileSync(
      join(process.cwd(), 'src/components/dashboards/representations/representationsRegistry.tsx'),
      'utf8',
    )
    // On ne regarde QUE le littéral du registre : l'en-tête et la déclaration de `RepresentationEntry`
    // nomment légitimement les deux champs (c'est leur JSDoc et leur type).
    const litteral = src.slice(src.indexOf('REPRESENTATIONS_REGISTRY: Record<'))
    expect(litteral, 'le registre doit SPREADER le profil').toMatch(/\.\.\.REPRESENTATION_ZOOM\./)
    // ⛔ `zoomable:` / `zoomIndicator:` suivis d'une valeur = une seconde source de vérité.
    expect(litteral, 'aucun `zoomable:` re-tapé — le spread est la SEULE voie').not.toMatch(
      /\bzoomable:\s*(true|false)/,
    )
    expect(litteral, 'aucun `zoomIndicator:` re-tapé — le spread est la SEULE voie').not.toMatch(
      /\bzoomIndicator:\s*(true|false)/,
    )
    // Les 7 entrées spreadent, pas seulement la première.
    expect(litteral.match(/\.\.\.REPRESENTATION_ZOOM\./g)?.length).toBe(REPRESENTATION_IDS.length)
  })
})
