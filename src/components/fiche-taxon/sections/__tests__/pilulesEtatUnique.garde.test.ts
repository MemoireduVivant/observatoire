// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde STATIQUE « une seule pilule d'état, et seulement quand elle dit vrai » — story
 * `backlog-pilule-etat-unique` (AC-G1 / AC-G2 / AC-G3).
 *
 * Patron `especeComptable.test.ts` : interdiction de MOTIF sur tout `src/**`, valve nommée
 * bornée à la ligne. C'est la seule moitié qui mord sur un site NEUF — un test de rendu est
 * aveugle à une carte ajoutée demain, et c'est exactement ainsi que `funnelFraicheur` a gagné
 * une double pilule PERMANENTE sans que rien ne rougisse.
 *
 * ⚠️ **AC-G1/AC-G2 deviendront TAUTOLOGIQUES quand `FiltresIndisponiblesPill.tsx` sera supprimé
 * (étape 8, différée après 3 CI vertes) — LES GARDER QUAND MÊME.** Même précédent que
 * `TAB_BETA_FLAG` (docs/admin-config/beta-features.md) : une garde d'apparence tautologique REDEVIENT
 * mordante au premier composant qui refait la même chose sous un autre nom, et son échec est
 * SILENCIEUX (la pilule en trop s'affiche, rien ne casse, la revue visuelle passe).
 *
 * AC-G3 est le seul qui survive à un renommage : il ne connaît aucun nom de composant fixé
 * d'avance, il compte des SITES DE RENDU voisins.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

const SRC = path.join(__dirname, '..', '..', '..', '..')
const STORY = 'backlog-pilule-etat-unique'

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersSource(p, acc)
    } else if (/\.tsx?$/.test(e.name)) {
      acc.push(p)
    }
  }
  return acc
}

/**
 * Valve — bornée à la LIGNE SUIVANTE, jamais globale (même doctrine qu'`inv-none:` du rituel
 * invariants et qu'`espece-key-exempt:`). La raison est OBLIGATOIRE : c'est elle qui rend la
 * décision relisible six mois plus tard.
 */
const VALVE = /pilule-etat-exempt\s*:\s*\S/

/** Lignes de CODE seul (commentaires ligne + blocs retirés) + relevé des valves. */
function lignesDeCode(contenu: string, valves: Set<number> = new Set()): { n: number; texte: string }[] {
  const out: { n: number; texte: string }[] = []
  let dansBloc = false
  contenu.split('\n').forEach((brute, i) => {
    if (VALVE.test(brute)) valves.add(i + 2)
    let l = brute
    if (dansBloc) {
      const fin = l.indexOf('*/')
      if (fin === -1) return
      l = l.slice(fin + 2)
      dansBloc = false
    }
    const debut = l.indexOf('/*')
    if (debut !== -1) {
      const fin = l.indexOf('*/', debut)
      if (fin === -1) {
        l = l.slice(0, debut)
        dansBloc = true
      } else {
        l = l.slice(0, debut) + l.slice(fin + 2)
      }
    }
    const ligne = l.indexOf('//')
    if (ligne !== -1) l = l.slice(0, ligne)
    // Les commentaires JSX `{/* … */}` sont déjà mangés par le traitement de bloc ci-dessus.
    if (l.trim()) out.push({ n: i + 1, texte: l })
  })
  return out
}

const IMPORT_FILTRES_INDISPONIBLES = /\bimport\b[^\n]*FiltresIndisponiblesPill/
const RENDU_FILTRES_INDISPONIBLES = /<FiltresIndisponiblesPill\b/

describe('AC-G1 — plus aucun import de la pilule grisée', () => {
  it('aucun fichier de src/** n\'importe `FiltresIndisponiblesPill`', () => {
    const fautes: string[] = []
    for (const f of fichiersSource(SRC)) {
      const valves = new Set<number>()
      for (const { n, texte } of lignesDeCode(fs.readFileSync(f, 'utf8'), valves)) {
        if (IMPORT_FILTRES_INDISPONIBLES.test(texte) && !valves.has(n)) {
          fautes.push(`${path.relative(SRC, f)}:${n} → ${texte.trim()}`)
        }
      }
    }
    expect(
      fautes,
      `La pilule grisée « Filtres indisponibles » a été ABSORBÉE par la pilule d'état unique ` +
        `« Non filtré » (story ${STORY}, D1/D6). Le gris ne portait pas de sens, il portait un ` +
        `ton : une pilule grisée se lit comme un contrôle désactivé, et disparaît au moment où ` +
        `elle compte. Importer `+ `\`LectureSeulePill\` (accent, testId) et piloter par ` +
        `\`pilulesEtat()\`. Valve : \`// pilule-etat-exempt: <raison>\` sur la ligne au-dessus.`,
    ).toEqual([])
  })
})

describe('AC-G2 — plus aucun rendu de la pilule grisée', () => {
  it('aucun fichier de src/** ne rend `<FiltresIndisponiblesPill`', () => {
    const fautes: string[] = []
    for (const f of fichiersSource(SRC)) {
      const valves = new Set<number>()
      for (const { n, texte } of lignesDeCode(fs.readFileSync(f, 'utf8'), valves)) {
        if (RENDU_FILTRES_INDISPONIBLES.test(texte) && !valves.has(n)) {
          fautes.push(`${path.relative(SRC, f)}:${n} → ${texte.trim()}`)
        }
      }
    }
    expect(
      fautes,
      `Un seul style de pilule d'état sur toutes les surfaces de fiche (story ${STORY}, D6) : ` +
        `ni gris, ni \`cursor-not-allowed\` — ce dernier promettait un bouton qui n'a jamais existé.`,
    ).toEqual([])
  })
})

/**
 * Rendu de pilule d'état — détecté par CONVENTION DE NOM, pas par un nom figé d'avance : tout
 * composant dont le nom finit par `Pill` (anglais) ou commence par `Pilule` (français) et qui est
 * rendu en JSX. Les DEUX conventions sont couvertes parce que les deux existent déjà dans ce même
 * arbre de rendu (`LectureSeulePill` · `DrillPilule`) : n'en couvrir qu'une laisserait un doublon
 * futur passer sur le simple choix de la langue du nom.
 *
 * ⚠️ **Ce que cette garde NE voit PAS — angles morts ASSUMÉS, à connaître avant de s'y fier :**
 *  1. une pilule passée en SLOT (`chip={<XxxPill />}`, `drillPilule={…}`) : elle est rendue
 *     ailleurs, hors de toute fenêtre de voisinage — c'était la forme employée par
 *     `FicheTaxonSupraExplorable` avant cette story ;
 *  2. un doublon nommé hors des deux conventions (`NonFiltreBadge`, `EtatChip`…) ;
 *  3. deux `InfoPill` BRUTS empilés (le primitif partagé est exclu ci-dessous).
 * C'est le repli que la story prévoyait : si la détection par motif devient trop fragile, la
 * dégrader en LISTE BLANCHE de fichiers autorisés à rendre une pilule d'état — moins élégant,
 * indéfectible. Ne pas laisser le commentaire promettre l'exhaustivité qu'il n'a pas : un contrat
 * non honoré est pire que pas de contrat.
 *
 * `DrillPilule` (contrôle de drill, story 18-64) n'est pas une pilule d'ÉTAT — elle est cliquable
 * et vit dans le `<h3>` — mais elle reste DANS le motif : une paire la faisant voisiner une pilule
 * d'état mérite d'être relue, et la valve nommée est là pour le dire une fois.
 */
const RENDU_PILULE_ETAT = /<(?:[A-Z][A-Za-z0-9]*Pill\b|Pilule[A-Z][A-Za-z0-9]*\b)/
/**
 * `InfoPill` est le PRIMITIF de présentation partagé (territoire compris), pas une pilule d'état :
 * `FichePromotedChartCard` le rend DIRECTEMENT pour l'« année partielle », deux sites au-dessus de
 * la pilule d'état. Sans cette exclusion, la garde ne restait verte que parce que ce JSX-là est
 * éclaté sur ≥ 5 lignes : deux lignes de formatage en moins et elle rougissait sur du code
 * CORRECT. Une garde calibrée sur la mise en forme n'est pas une garde — elle s'use en valves.
 */
const PRIMITIF_PRESENTATION = /^<InfoPill\b/
/**
 * Marqueurs d'EXCLUSIVITÉ : une cascade ternaire ne peut pas rendre deux pilules à la fois. Couvre
 * la forme ÉCLATÉE (`? (` … `) : (`) ET la forme INLINE (`? <X/> : <Y/>`), sans quoi la branche
 * intra-ligne ci-dessous signalerait toute cascade compacte comme un doublon — un faux positif
 * bruyant qui aurait fini par faire poser une valve sur du code correct.
 *
 * ⚠️ **Angle mort n°4, résiduel et assumé** : ce test porte sur TOUT le texte séparant les deux
 * rendus. Un ternaire ÉTRANGER dans une prop intermédiaire (`title={x ? ('a') : ('b')}`) désarme
 * donc la détection d'un vrai doublon. Le fermer demanderait un parseur JSX, pas une regex — c'est
 * précisément le point où la story prescrit de basculer vers la liste blanche de fichiers.
 */
const EXCLUSIF = /\?\s*\(|\)\s*:\s*\(|\)\s*:\s*<|\?\s*<|\/>\s*:\s*</
/** Fenêtre de voisinage (en lignes de CODE) au-delà de laquelle deux rendus ne sont plus frères. */
const FENETRE = 4

/**
 * Cœur de détection AC-G3, EXTRAIT — c'est LUI que l'auto-test exerce.
 *
 * ⚠️ Sans cette extraction, l'auto-test n'aurait vérifié que les regex prises séparément, et la
 * boucle réelle serait restée non testée : exactement l'ancre-test tautologique que
 * `docs/invariants/README.md` §« Couche adverse » décrit comme le mensonge le plus confortable
 * du dispositif, puisqu'il est couvert par une CI verte.
 *
 * @returns les paires de lignes (1-indexées) rendant deux pilules d'état en frères ADDITIFS.
 */
function paireDePilules(contenu: string): Array<[number, number]> {
  const valves = new Set<number>()
  const code = lignesDeCode(contenu, valves)
  // Rendus de pilule PAR LIGNE, primitif de présentation exclu. Le compte (et pas un simple
  // booléen) est ce qui fait mordre la garde sur deux pilules écrites SUR LA MÊME LIGNE — forme
  // qu'un `filter(test)` par ligne laissait passer, alors que c'est la plus compacte des récidives.
  const sites = code
    .map((l, idx) => ({
      ...l,
      idx,
      n_rendus: (l.texte.match(new RegExp(RENDU_PILULE_ETAT, 'g')) ?? []).filter(
        (m) => !PRIMITIF_PRESENTATION.test(m),
      ).length,
    }))
    .filter((l) => l.n_rendus > 0)
  const paires: Array<[number, number]> = []
  for (let i = 0; i < sites.length; i++) {
    const cour = sites[i]
    // (a) DEUX rendus sur la MÊME ligne : doublon, sauf ternaire inline (`a ? <X/> : <Y/>`).
    if (cour.n_rendus > 1 && !EXCLUSIF.test(cour.texte) && !valves.has(cour.n)) {
      paires.push([cour.n, cour.n])
      continue
    }
    // (b) deux rendus VOISINS sur des lignes distinctes.
    if (i === 0) continue
    const prec = sites[i - 1]
    if (cour.idx - prec.idx > FENETRE) continue
    // Une cascade ternaire rend UNE branche : ce n'est pas un doublon.
    const entre = code.slice(prec.idx, cour.idx + 1).map((l) => l.texte).join('\n')
    if (EXCLUSIF.test(entre)) continue
    if (valves.has(cour.n)) continue
    paires.push([prec.n, cour.n])
  }
  return paires
}

describe('AC-G3 — jamais deux pilules d\'état dans le même en-tête', () => {
  it('aucun bloc JSX ne rend deux pilules d\'état côte à côte', () => {
    const fautes: string[] = []
    for (const f of fichiersSource(SRC)) {
      for (const [a, b] of paireDePilules(fs.readFileSync(f, 'utf8'))) {
        fautes.push(`${path.relative(SRC, f)}:${a}+${b}`)
      }
    }
    expect(
      fautes,
      `DEUX pilules d'état empilées dans le même en-tête (story ${STORY}, D4). C'est le défaut ` +
        `que cette story a supprimé : « Lecture seule » (l'entrée est coupée) et « Filtres ` +
        `indisponibles » (la sortie est coupée) avaient la MÊME cause unique, la seconde étant ` +
        `logiquement incluse dans la première. La carte n'expose qu'UNE prop d'état ` +
        `(\`etatPilule\`) et n'a qu'UN site de rendu : la double pilule doit rester ` +
        `INEXPRIMABLE, pas seulement interdite.`,
    ).toEqual([])
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Auto-test des primitives — sans lui, une regex cassée rendrait les 3 gardes
// vertes ET aveugles (le pire cas : un mensonge couvert par une CI verte).
// ─────────────────────────────────────────────────────────────────────────────
describe('les primitives de la garde mordent réellement', () => {
  it('détecte le motif d\'import et le motif de rendu', () => {
    expect(IMPORT_FILTRES_INDISPONIBLES.test("import FiltresIndisponiblesPill from './x'")).toBe(true)
    expect(RENDU_FILTRES_INDISPONIBLES.test('<FiltresIndisponiblesPill testId="a" />')).toBe(true)
  })

  it('AC-G3 rougit sur la forme EXACTE du défaut corrigé (deux `&&` qui se suivent)', () => {
    // C'est le diff qu'on vient de supprimer de `FichePromotedChartCard` : le rendre à nouveau
    // exprimable doit faire rougir la garde, sinon elle ne protège rien.
    const bug =
      "{readOnlyReason === 'tooLarge' && <LectureSeulePill />}\n" +
      '{grainSkipped && <FiltresIndisponiblesPill testId="x" />}\n'
    expect(paireDePilules(bug)).toEqual([[1, 2]])
  })

  it('AC-G3 mord aussi sur un DOUBLON RENOMMÉ (survit au renommage des composants)', () => {
    const futur = '{a && <EtatDonneesPill />}\n{b && <VolumePill />}\n'
    expect(paireDePilules(futur)).toHaveLength(1)
  })

  it('AC-G3 mord sur un doublon nommé À LA FRANÇAISE (`PiluleXxx`), pas seulement `XxxPill`', () => {
    // Les DEUX conventions vivent déjà dans cet arbre de rendu (`LectureSeulePill` · `DrillPilule`) :
    // n'en couvrir qu'une laisserait passer un doublon sur le simple choix de la langue du nom.
    expect(paireDePilules('{a && <PiluleNonFiltre />}\n{b && <PiluleVolume />}\n')).toHaveLength(1)
  })

  it('AC-G3 mord sur deux pilules SUR LA MÊME LIGNE (la récidive la plus compacte)', () => {
    // Un `filter(regex.test)` par ligne ne voyait qu'un site ici : zéro paire, zéro alerte.
    expect(paireDePilules('{a && <LectureSeulePill />}{b && <AutrePill />}\n')).toEqual([[1, 1]])
  })

  it('AC-G3 ne rougit PAS sur une cascade ternaire INLINE (une seule branche rendue)', () => {
    expect(paireDePilules('{etat ? <LectureSeulePill /> : <AutrePill />}\n')).toEqual([])
  })

  it('AC-G3 ignore `InfoPill`, le PRIMITIF de présentation partagé', () => {
    // Sans cette exclusion, l'`InfoPill` « année partielle » de `FichePromotedChartCard` formait une
    // paire avec la pilule d'état dès que le formatage les rapprochait : la garde rougissait sur du
    // code CORRECT, ce qui est le premier pas vers une garde désarmée par des valves.
    expect(paireDePilules('{partialYear && <InfoPill />}\n{etat && <LectureSeulePill />}\n')).toEqual([])
  })

  it('AC-G3 ne rougit PAS sur une cascade ternaire (une seule branche rendue)', () => {
    const cascade = "{etat === 'nonFiltre' ? (\n  <LectureSeulePill />\n) : (\n  <AutrePill />\n)}\n"
    expect(paireDePilules(cascade)).toEqual([])
  })

  it('AC-G3 ne rougit PAS sur deux rendus ÉLOIGNÉS (surfaces distinctes du même fichier)', () => {
    const loin = '<LectureSeulePill />\n' + 'x\n'.repeat(FENETRE + 2) + '<LectureSeulePill />\n'
    expect(paireDePilules(loin)).toEqual([])
  })

  it('la valve désarme une paire, avec sa raison', () => {
    const avecValve =
      '{a && <LectureSeulePill />}\n' +
      '// pilule-etat-exempt: pastille année partielle, pas un état de filtrage\n' +
      '{b && <AutrePill />}\n'
    expect(paireDePilules(avecValve)).toEqual([])
  })

  it('la valve couvre la ligne SUIVANTE, et seulement si elle porte une raison', () => {
    const avecRaison = new Set<number>()
    lignesDeCode('// pilule-etat-exempt: pastille année partielle\n<X />\n<Y />\n', avecRaison)
    expect(avecRaison.has(2)).toBe(true)
    expect(avecRaison.has(3)).toBe(false)

    const sansRaison = new Set<number>()
    lignesDeCode('// pilule-etat-exempt:\n<X />\n', sansRaison)
    expect(sansRaison.size).toBe(0)
  })
})
