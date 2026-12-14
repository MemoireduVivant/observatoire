// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — librairie de rampes (story `backlog-rampes-librairie-et-selecteur`, T7).
 *
 * ⚠️ Ce fichier teste la **FORME**, jamais les couleurs. Asserter les valeurs hex d'une
 * rampe précise reviendrait à tester `d3-scale-chromatic` — et à rougir au prochain patch
 * de d3, sur du code juste. Ce qui compte ici : le verrou de bundle (AC2), la monotonie de
 * luminosité (AC4), et le contrat de `resolveVisitorRamps`.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  DEFAULT_VISITOR_RAMPS,
  DEFAULT_VISITOR_RAMP_IDS,
  effectiveRampId,
  getRamp,
  groupRampsBySection,
  isRampCvdSafe,
  RAMP_LIBRARY,
  rampSection,
  rampStopsFor,
  resolveVisitorRamps,
  TENANT_RAMP_ID,
} from '../rampLibrary'
// Le fichier GÉNÉRÉ, lu directement : c'est le seul moyen de vérifier la correspondance
// catalogue ↔ stops dans le sens « des stops orphelins » (une rampe fabriquée que personne
// ne propose). Le catalogue résolu, lui, ne peut par construction pas la voir.
import { RAMP_STOPS } from '../rampLibrary.generated'
import { generateColorRamp, relativeLuminance } from '@/utils/colors'

// ─── AC2 — le verrou de bundle ───────────────────────────────────────────────

describe('AC2 — aucun `d3-*` dans le graphe de la librairie de rampes', () => {
  /**
   * ⚠️ **LE test de cette story.** `d3-scale-chromatic` (~32 kB min, + `d3-color` +
   * `d3-interpolate`) était confiné à `/admin` derrière auth ; la librairie de rampes est
   * consommée par la sidebar PUBLIQUE. Un import réintroduit ne casserait RIEN — il
   * ajouterait ~40 kB au chemin critique de l'accueil, silencieusement.
   *
   * Une régression silencieuse de bundle ne s'attrape ni par un test de comportement ni par
   * le compilateur : seule la lecture du fichier la voit. Même patron que l'import-site
   * whitelisté de `landingFor` (`appMode.test.ts`).
   *
   * ⚠️ Le scan porte sur la source COMMENTAIRES RETIRÉS : les deux fichiers *parlent* de d3
   * en prose (c'est même le sujet de leur en-tête). Sans le retrait, le test serait rouge
   * sur du code parfaitement propre — et on l'aurait affaibli au lieu de le corriger.
   */
  const sansCommentaires = (src: string): string =>
    src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1')

  const lire = (rel: string) =>
    sansCommentaires(readFileSync(join(process.cwd(), rel), 'utf8'))

  it('`rampLibrary.ts` n\'importe aucun module d3', () => {
    expect(lire('src/lib/choropleth/rampLibrary.ts')).not.toMatch(/from\s+['"]d3/)
  })

  it('`rampLibrary.generated.ts` ne contient que des littéraux — aucun import du tout', () => {
    // Le fichier généré doit rester inerte : s'il importait quoi que ce soit, le gain de
    // l'ADR-02 (des hex, pas une dépendance) serait annulé sans qu'aucun test ne bronche.
    expect(lire('src/lib/choropleth/rampLibrary.generated.ts')).not.toMatch(/\bimport\b/)
  })

  /**
   * Paquets que l'ADR-02 sort du bundle public. ⚠️ **Les trois, pas seulement le premier**
   * (revue de code) : l'AC dit « aucun import de `d3-*` », et les ~40 kB que l'ADR compte
   * sont `d3-scale-chromatic` **+ `d3-color` + `d3-interpolate`». Un
   * `import { interpolateRgbBasis } from 'd3-interpolate'` dans un composant public
   * ramenait tout le poids en passant sous un test qui ne cherchait qu'un seul nom.
   *
   * ⚠️ Liste NOMMÉE, pas un `/from 'd3-/` général : `d3-hierarchy` est légitimement importé
   * par les layouts de l'arbre du vivant (`src/lib/especes/*`, `treeReposition.ts`). Un
   * regex large aurait été rouge sur du code sain — donc affaibli, puis retiré.
   */
  const D3_INTERDITS = ['d3-scale-chromatic', 'd3-color', 'd3-interpolate']

  it('AUCUN composant public ni module `src/` n\'importe les d3 bannis par l\'ADR-02', async () => {
    // ⚠️ Le générateur (`scripts/`) est le SEUL fichier autorisé — il est hors `src/`, donc
    // hors du graphe de build de l'application. C'est toute la raison de son existence.
    const { readdirSync, statSync } = await import('node:fs')
    const { relative } = await import('node:path')
    const fichiers: string[] = []
    const parcourir = (dir: string) => {
      for (const e of readdirSync(dir)) {
        const p = join(dir, e)
        if (statSync(p).isDirectory()) { if (e !== '__tests__') parcourir(p) }
        else if (/\.(ts|tsx)$/.test(e)) fichiers.push(p)
      }
    }
    parcourir(join(process.cwd(), 'src'))

    const motif = new RegExp(`['"](${D3_INTERDITS.join('|')})['"]`)
    const fautifs = fichiers
      .filter((f) => motif.test(sansCommentaires(readFileSync(f, 'utf8'))))
      .map((f) => relative(process.cwd(), f).replace(/\\/g, '/'))

    expect(fautifs).toEqual([])
  })
})

// ─── Invariants de forme du catalogue ────────────────────────────────────────

describe('RAMP_LIBRARY — invariants de forme', () => {
  it('AC1 — au moins 34 rampes (garde-fou contre une régénération vide)', () => {
    // ⚠️ Une régénération qui écrirait un catalogue vide passerait TOUS les autres tests
    // (`every` sur un tableau vide est vrai). Ce plancher est le seul qui la voie.
    expect(RAMP_LIBRARY.length).toBeGreaterThanOrEqual(34)
  })

  it('chaque rampe a exactement 9 stops hex valides', () => {
    for (const r of RAMP_LIBRARY) {
      expect(r.stops, r.id).toHaveLength(9)
      for (const s of r.stops) expect(s, `${r.id} / ${s}`).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })

  it('le badge « les 3 types » n\'est porté que par une mono-teinte ou une perceptuelle', () => {
    // ⚠️ `isRampCvdSafe` allume le badge le PLUS FORT du produit, vendu à un admin qui ne
    // peut pas le vérifier. Deux justifications seulement l'autorisent, et elles sont dans
    // la doc de `RampCvd` : mono-teinte (on ne classe que du clair-vs-foncé, aucun
    // daltonisme n'altère la luminosité) ou perceptuellement uniforme (Viridis & co).
    //
    // Sans ce test, `orrd`/`rdpu` — `hueCount: 2` — ont porté ce badge sur la constante
    // `MONO`, pendant que `ylorrd` au MÊME trajet chromatique était marquée attaquable en
    // tritanopie. Rien ne bronchait : `cvd` est écrite à la main juste à côté de `hueCount`
    // (revue de code).
    for (const r of RAMP_LIBRARY) {
      if (!isRampCvdSafe(r)) continue
      expect(
        r.hueCount === 1 || r.perceptual,
        `${r.id} — « daltonisme : les 3 types » sur une ${r.hueCount} teintes non perceptuelle`,
      ).toBe(true)
    }
  })

  it('catalogue ↔ fichier généré : correspondance EXACTE, dans les DEUX sens', () => {
    // ⚠️ Le sens « métadonnée sans stops » était déjà couvert (`stops` vaudrait `undefined`,
    // le test des 9 stops rougit). L'autre ne l'était PAS : des stops générés sans
    // métadonnée passaient en silence — une rampe fabriquée, jamais proposée, jamais
    // signalée. Le commentaire de `rampLibrary.ts` promet pourtant la symétrie
    // (« et réciproquement »). Une promesse de symétrie sans test des deux sens est une
    // demi-promesse (revue de code).
    expect(Object.keys(RAMP_STOPS).sort()).toEqual(RAMP_LIBRARY.map((r) => r.id).sort())
  })

  it('les `id` sont uniques', () => {
    const ids = RAMP_LIBRARY.map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('les `order` sont uniques (sinon l\'ordre d\'affichage dépend du tri, donc du hasard)', () => {
    const orders = RAMP_LIBRARY.map((r) => r.order)
    expect(new Set(orders).size).toBe(orders.length)
  })

  it('le catalogue est trié par `order`', () => {
    const orders = RAMP_LIBRARY.map((r) => r.order)
    expect(orders).toEqual([...orders].sort((a, b) => a - b))
  })

  it('chaque rampe porte label FR, description et code technique non vides', () => {
    for (const r of RAMP_LIBRARY) {
      expect(r.label.trim().length, r.id).toBeGreaterThan(0)
      expect(r.description.trim().length, r.id).toBeGreaterThan(0)
      expect(r.code.trim().length, r.id).toBeGreaterThan(0)
    }
  })

  it('`cvd` est un objet à TROIS axes, jamais un booléen (ADR-03)', () => {
    // ⚠️ Un badge « accessible » non qualifié est une promesse invérifiable. Ce test rougit
    // si quelqu'un « simplifie » `cvd` en `cvdSafe: boolean` — la simplification qui a
    // exactement le coût que l'ADR-03 refuse.
    for (const r of RAMP_LIBRARY) {
      expect(typeof r.cvd, r.id).toBe('object')
      expect(Object.keys(r.cvd).sort()).toEqual(['deutan', 'protan', 'tritan'])
    }
  })

  it('les 6 multi-teintes ColorBrewer manquantes ont bien été ajoutées (manque n°1 de l\'audit)', () => {
    for (const id of ['ylgnbu', 'bupu', 'pubu', 'pubugn', 'orrd', 'rdpu']) {
      expect(getRamp(id), id).toBeDefined()
    }
  })

  it('`greys` existe — sans elle, la sélection par défaut d\'ADR-05 est inconstructible', () => {
    expect(getRamp('greys')).toBeDefined()
  })

  it('toutes les rampes `cyclical` sont marquées `advisedFor: "none"`', () => {
    // ⚠️ C'est le champ qui rend le cadre dataviz EXÉCUTABLE : sans lui, « jamais
    // d'arc-en-ciel pour une magnitude » reste une phrase dans un doc.
    for (const r of RAMP_LIBRARY.filter((x) => x.family === 'cyclical')) {
      expect(r.advisedFor, r.id).toBe('none')
    }
  })

  it('aucune rampe `sequential` n\'est déconseillée (elles sont l\'outil du choroplèthe)', () => {
    for (const r of RAMP_LIBRARY.filter((x) => x.family === 'sequential')) {
      expect(r.advisedFor, r.id).toBe('magnitude')
    }
  })
})

// ─── AC4 — qualité de rampe, VÉRIFIABLE ──────────────────────────────────────

/**
 * Clarté CIE L\* d'une couleur, dérivée de `relativeLuminance` (`src/utils/colors.ts`).
 *
 * ⚠️ On part de la luminance DÉJÀ implémentée plutôt que de recoder sRGB→XYZ : une seconde
 * implémentation de la luminance dans un test finit toujours par diverger de celle du
 * produit, et c'est alors le test qui ment.
 */
function lStar(hex: string): number {
  const Y = relativeLuminance(hex)
  const e = (6 / 29) ** 3
  return Y > e ? 116 * Math.cbrt(Y) - 16 : Y * (841 / 108) + (4 / 29) * 116 - 16
}

describe('AC4 — monotonie de luminosité des séquentielles', () => {
  const sequentielles = RAMP_LIBRARY.filter((r) => r.family === 'sequential')

  it('la clarté L* est STRICTEMENT monotone sur les 9 stops', () => {
    // ⚠️ C'est LE contrôle qualité d'une séquentielle (skill maison `dataviz`) : si la
    // luminosité n'est pas monotone, la commune MOYENNE saute aux yeux plus que la commune
    // RECORD. Y passer un validateur catégoriel (écart CVD entre voisines) échouerait par
    // construction et ne dirait rien de cette propriété-ci.
    for (const r of sequentielles) {
      const l = r.stops.map(lStar)
      const croissante = l.every((v, i) => i === 0 || v > l[i - 1])
      const decroissante = l.every((v, i) => i === 0 || v < l[i - 1])
      expect(croissante || decroissante, `${r.id} — L* non monotone : ${l.map((v) => v.toFixed(1)).join(', ')}`).toBe(true)
    }
  })

  /**
   * ⚠️ **Le seuil de l'AC4 reste 10 — les rampes qui ne l'atteignent pas sont NOMMÉES.**
   *
   * Mesure du 2026-07-29 sur les 22 séquentielles ré-échantillonnées à 5 classes : cinq
   * tombent entre 8 et 10, dont **Greens (9,8)**, la rampe par DÉFAUT du produit, et
   * **YlGn (8,2)**, la « Prairie » voulue par l'ADR-05. Appliquer 10 à la lettre aurait
   * obligé à les marquer `advisedFor: 'none'` — un ⚠️ « déconseillée » sur les couleurs
   * actuelles de l'observatoire, en contradiction frontale avec l'ADR-05.
   *
   * ⚠️ La première réponse avait été d'ABAISSER le seuil à 8. Écarté en revue de code, et
   * c'est le point à ne pas reperdre : le minimum mesuré étant 8,2, un plancher à 8 est
   * **dérivé du catalogue qu'il contrôle** — 0,24 de marge, aucune rampe livrée ne peut le
   * faire rougir, et il accepterait désormais une séquentielle à 8,0, plus mauvaise que 21
   * des 22 en place. Le test décrivait l'état du catalogue au lieu d'exprimer une exigence.
   * (Il se réclamait au passage d'une « calibration ColorBrewer » qu'aucune source ne dit.)
   *
   * L'AC4 disait pourtant la 3ᵉ voie : « le test **documente** la propriété ». Donc : borne
   * à 10, et une liste d'exceptions MESURÉES et NOMMÉES. Une rampe ajoutée demain sous 10
   * rougit ; une exception qui se dégrade rougit aussi (la borne basse est vérifiée). La
   * propriété redevient falsifiable, ce qu'un plancher auto-calibré n'était plus.
   */
  const DELTA_L_MIN = 10
  /**
   * Mesuré le 2026-07-29 (valeurs réelles arrondies au dixième INFÉRIEUR). Chaque entrée est
   * une DETTE assumée, nommée, plancherée — pas une tolérance ouverte : si une de ces rampes
   * se dégrade sous son propre chiffre, le test rougit comme pour n'importe quelle autre.
   */
  const EXCEPTIONS_DELTA_L: Record<string, number> = {
    greens: 9.7, // 9,75 — rampe par défaut « observations » (ADR-05), ne peut pas être déconseillée
    ylorbr: 9.1, // 9,14
    gnbu: 8.7,   // 8,76
    bugn: 8.4,   // 8,43
    ylgn: 8.2,   // 8,24 — « Prairie », explicitement voulue par l'ADR-05
  }

  it('ΔL* ≥ 10 entre classes voisines après ré-échantillonnage à 5 classes', () => {
    for (const r of sequentielles) {
      const plancher = EXCEPTIONS_DELTA_L[r.id] ?? DELTA_L_MIN
      const cinq = generateColorRamp(5, [...r.stops]).map(lStar)
      for (let i = 1; i < cinq.length; i++) {
        const d = Math.abs(cinq[i] - cinq[i - 1])
        expect(d, `${r.id} — ΔL* ${d.toFixed(1)} entre les classes ${i - 1} et ${i}`).toBeGreaterThanOrEqual(plancher)
      }
    }
  })

  it('la liste d\'exceptions ne couvre QUE des rampes qui en ont besoin', () => {
    // ⚠️ Sans ce test, la liste ci-dessus deviendrait un dépotoir : on y ajouterait un id
    // « au cas où », et le seuil de 10 s'éroderait rampe par rampe sans que rien ne le dise.
    // Une exception dont la rampe repasse au-dessus de 10 doit être RETIRÉE.
    for (const id of Object.keys(EXCEPTIONS_DELTA_L)) {
      const r = RAMP_LIBRARY.find((x) => x.id === id)
      expect(r, `${id} — exception pour une rampe absente du catalogue`).toBeDefined()
      const cinq = generateColorRamp(5, [...r!.stops]).map(lStar)
      const min = Math.min(...cinq.slice(1).map((v, i) => Math.abs(v - cinq[i])))
      expect(min, `${id} — ΔL* min ${min.toFixed(1)} ≥ ${DELTA_L_MIN} : exception à retirer`).toBeLessThan(DELTA_L_MIN)
    }
  })
})

// ─── Sections (rangement par intention) ──────────────────────────────────────

describe('rampSection / groupRampsBySection', () => {
  it('les perceptuellement uniformes forment la section « Vision daltonienne »', () => {
    for (const r of RAMP_LIBRARY.filter((x) => x.perceptual)) {
      expect(rampSection(r), r.id).toBe('cvd')
    }
  })

  it('les déconseillées passent AVANT tout autre test — jamais rangées ailleurs', () => {
    for (const r of RAMP_LIBRARY.filter((x) => x.advisedFor === 'none')) {
      expect(rampSection(r), r.id).toBe('deconseille')
    }
  })

  it('« Déconseillées » est la DERNIÈRE section rendue, jamais en tête', () => {
    const labels = groupRampsBySection([...RAMP_LIBRARY]).map((g) => g.section)
    expect(labels[labels.length - 1]).toBe('deconseille')
  })

  it('aucune section VIDE n\'est rendue (pas d\'intertitre orphelin)', () => {
    const groupes = groupRampsBySection(resolveVisitorRamps())
    for (const g of groupes) expect(g.ramps.length, g.section).toBeGreaterThan(0)
  })

  it('`isRampCvdSafe` exige les TROIS axes', () => {
    expect(isRampCvdSafe({ ...RAMP_LIBRARY[0], cvd: { deutan: true, protan: true, tritan: false } })).toBe(false)
    expect(isRampCvdSafe({ ...RAMP_LIBRARY[0], cvd: { deutan: true, protan: true, tritan: true } })).toBe(true)
  })
})

// ─── AC5 / AC6 / AC7 — résolution de la sélection visiteur ───────────────────

describe('resolveVisitorRamps — présence = autorisé, absence = interdit', () => {
  it('AC5 — aucune curation ⇒ EXACTEMENT les 7 rampes d\'ADR-05, dans l\'ordre', () => {
    expect(resolveVisitorRamps(undefined).map((r) => r.id)).toEqual([
      'greens', 'blues', 'ylgn', 'ylorrd', 'purples', 'greys', 'viridis',
    ])
    // `null` (valeur servie par l'API quand la clé est absente) fait la même chose.
    expect(resolveVisitorRamps(null).map((r) => r.id)).toEqual(
      DEFAULT_VISITOR_RAMPS.map((r) => r.id),
    )
  })

  it('AC5 — l\'intertitre « Vision daltonienne » précède la DERNIÈRE rampe', () => {
    const groupes = groupRampsBySection(resolveVisitorRamps())
    expect(groupes.map((g) => g.label)).toEqual(['Dégradés', 'Vision daltonienne'])
    expect(groupes[1].ramps.map((r) => r.id)).toEqual(['viridis'])
  })

  it('AC6 — curation présente ⇒ exactement cette liste, TRIÉE par `order`', () => {
    // ⚠️ L'ordre vient du CATALOGUE, pas de l'ordre dans lequel l'admin a coché ses cases :
    // deux sources d'ordre divergeraient au premier ajout de rampe.
    expect(resolveVisitorRamps(['viridis', 'greens']).map((r) => r.id)).toEqual(['greens', 'viridis'])
  })

  it('AC6 — une rampe `advisedFor: "none"` cochée par l\'admin EST proposée (ADR-04)', () => {
    // Avertissement sans blocage : l'arbitrage PO est que l'admin décide. Ce test est ce qui
    // empêche un futur « durcissement » de le renverser en silence.
    expect(resolveVisitorRamps(['rainbow']).map((r) => r.id)).toEqual(['rainbow'])
  })

  it('AC7 — `[]` ⇒ AUCUNE rampe, jamais « réparé » vers le défaut', () => {
    expect(resolveVisitorRamps([])).toEqual([])
  })

  it('un id INCONNU est filtré silencieusement, sans throw', () => {
    expect(() => resolveVisitorRamps(['inconnue'])).not.toThrow()
    expect(resolveVisitorRamps(['inconnue'])).toEqual([])
    expect(resolveVisitorRamps(['inconnue', 'greens']).map((r) => r.id)).toEqual(['greens'])
  })

  it('les 7 ids par défaut existent tous au catalogue', () => {
    // Garde-fou : un renommage d'id ferait sinon rétrécir la sélection par défaut en silence.
    expect(DEFAULT_VISITOR_RAMPS).toHaveLength(DEFAULT_VISITOR_RAMP_IDS.length)
  })
})

// ─── Résolution de la rampe peinte ───────────────────────────────────────────

describe('rampStopsFor / effectiveRampId — point de résolution unique', () => {
  const TENANT = ['#111111', '#222222']

  it('id connu ⇒ les stops du catalogue', () => {
    expect(rampStopsFor(TENANT, 'viridis')).toEqual(getRamp('viridis')!.stops)
  })

  it('AC12 — id INCONNU ⇒ repli sur la rampe tenant, sans throw', () => {
    expect(rampStopsFor(TENANT, 'nawak')).toEqual(TENANT)
  })

  it('`null` (aucun choix) ⇒ rampe tenant', () => {
    expect(rampStopsFor(TENANT, null)).toEqual(TENANT)
  })

  it('`TENANT_RAMP_ID` n\'est PAS un id de catalogue — le repli EST sa définition', () => {
    expect(getRamp(TENANT_RAMP_ID)).toBeUndefined()
    expect(rampStopsFor(TENANT, TENANT_RAMP_ID)).toEqual(TENANT)
  })

  it('l\'aperçu à chaud l\'emporte sur le choix confirmé, et le `null` le rend', () => {
    expect(effectiveRampId('greens', 'viridis')).toBe('viridis')
    expect(effectiveRampId('greens', null)).toBe('greens')
    // Survoler l'entrée épinglée doit REVENIR au tenant, pas « ne rien faire ».
    expect(effectiveRampId('greens', TENANT_RAMP_ID)).toBe(TENANT_RAMP_ID)
  })
})
