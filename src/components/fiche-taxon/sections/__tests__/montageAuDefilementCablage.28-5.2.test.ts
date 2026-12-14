// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `28-5.2` (AC6) — GARDE STATIQUE de câblage de la sentinelle `MontageAuDefilement`.
 *
 * Deux rideaux, deux modes d'échec **muets**, aucun que le compilateur ne voie.
 *
 * **R1 — aucune dépendance au viewport, jamais** (D4 de la story, D6/D7 de l'Epic). Le geste
 * fautif est naturel et se défend bien : « le gain est mesuré sur téléphone, gâtons donc le
 * montage paresseux sur mobile ». Il produirait une composition dépendante de la largeur
 * déguisée en optimisation — c'est-à-dire précisément ce que l'Epic interdit de façon
 * PERMANENTE, et pour une raison systémique : un lien `?stats=` partagé depuis un téléphone
 * ne rendrait plus la même page sur un ordinateur. Rien ne casserait, rien ne rougirait.
 * ⚠️ C'est la MESURE qui est mobile, pas le CODE.
 *
 * **R2 : les importeurs DÉCLARÉS, égalité STRICTE** (D10, patron G11 de 28-2.2). Jamais « au
 * plus N » : un seuil mou laisse passer les régressions compensées. La sentinelle est écrite pour
 * des cibles MESURÉES, une par une : la carte de la fiche espèce (82 % du CPU de sa page, 28-5.2),
 * puis la carte de la fiche taxon (story `backlog-sommaire-2`, 2026-10-18 : montée d'office loin
 * sous le premier écran, elle coûtait 2,2 s de tâches longues sur Carcinidae dès que son canvas
 * entrait dans la marge de peinture du navigateur ; montée à l'approche, 150 ms ; relevé
 * `mesures/2026-10-18-sommaire-2/releve.md`). L'appliquer aux graphiques achèterait **3,1 %** en
 * 3G, mesuré par le différentiel `?stats=` de 28-5.1 : acheter un moteur de rendu paresseux
 * générique pour 3 %, c'est la mauvaise branche parce que la plus intuitive. Le jour où une
 * nouvelle cible est proposée, ce rideau rougit et **oblige à décider sur mesure**, au lieu de
 * laisser un moteur se répandre sans mesure.
 * ⛔ Le loader `EspeceMapClientLoader` reste NU : chaque fiche enveloppe SA section, là où vit
 * la composition. Envelopper le loader étendrait la sentinelle à toute surface qui le monte,
 * en silence.
 *
 * Valve : `montage-defilement-exempt: <raison>` **sur la ligne** (patron `mobile-scroll-exempt:`).
 *
 * ⛔ **Les deux rideaux lisent du CODE, jamais des commentaires** (`stripComments`, module
 * partagé de `src/test/`) : la docstring de la sentinelle cite `if (isMobile)` en toutes
 * lettres pour dire pourquoi il ne s'écrit PAS, et celle-ci nomme `EspeceMapClientLoader`.
 * Sans le découpage, chaque rideau tirerait sur la mémoire qu'il est censé protéger.
 *
 * ⚠️ **Angle mort hérité, nommé plutôt que tu** : le marcheur suit `fs.readdirSync` et ne
 * traverse aucun lien symbolique. Un fichier atteint par symlink échapperait aux deux rideaux.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'
import { MARGE_ANTICIPATION_MONTAGE } from '../MontageAuDefilement'

/** Racine `src/` — ce fichier vit dans `src/components/fiche-taxon/sections/__tests__/`. */
const RACINE_SRC = path.join(__dirname, '..', '..', '..', '..')

const VALVE = /montage-defilement-exempt:/

const SENTINELLE = 'components/fiche-taxon/sections/MontageAuDefilement.tsx'
/** R2 : l'inventaire DÉCLARÉ des importeurs, un par cible mesurée, et l'égalité est stricte. */
const IMPORTEURS_ATTENDUS = [
  'components/fiche-taxon/sections/EspeceCarteOccurrenceSection.tsx',
  'components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx',
]

/**
 * Le périmètre de R1 — **la sentinelle ET son importeur**, jamais la sentinelle seule.
 *
 * ⛔ **La sentinelle est le seul fichier où le geste fautif ne s'écrira PAS** (relevé en revue
 * adverse le 2026-09-07, par deux couches indépendamment). Elle ne connaît ni la page, ni la
 * carte, ni le contexte : « gâtons le montage paresseux sur mobile » s'écrit là où vit la
 * COMPOSITION, c'est-à-dire chez celui qui la monte —
 * `{estPetitEcran ? <MontageAuDefilement …>{carte}</MontageAuDefilement> : carte}`. R1 scannait
 * exactement l'endroit où la faute ne peut pas se produire, et laissait libre celui où elle se
 * produit : rien ne rougissait, R2 restait vert (l'importeur reste unique et déclaré), et l'E2E
 * non plus (le projet `mobile` ne tourne qu'à 390 px, il ne voit jamais l'autre branche).
 *
 * ⚠️ Le périmètre est DÉRIVÉ de l'inventaire de R2, jamais recopié : ajouter un importeur
 * légitime demain l'assujettit automatiquement à R1, sans qu'on ait à y penser.
 */
const PERIMETRE_R1: readonly string[] = [SENTINELLE, ...IMPORTEURS_ATTENDUS]

/**
 * Un import de la sentinelle — **sous TOUTES ses formes, pas seulement celle d'aujourd'hui**.
 *
 * ⛔ **`import()` dynamique est la forme la plus probable de la prochaine violation, et le
 * motif d'origine ne la voyait pas** (relevé en revue adverse le 2026-09-07, par deux couches
 * indépendamment). Ce n'est pas une hypothèse : le dépôt emploie exactement cette forme pour
 * la carte que la sentinelle enveloppe (`EspeceMapClientLoader.tsx:19`,
 * `dynamic(() => import('./EspeceMap'), …)`). Quelqu'un qui appliquerait la sentinelle à une
 * deuxième cible en copiant le patron dominant de ce répertoire écrirait
 * `dynamic(() => import('./MontageAuDefilement'))` — et R2 serait resté **vert**, laissant se
 * répandre sans mesure le moteur de rendu paresseux générique qu'il existe pour interdire.
 * Le suffixe `.tsx?` est couvert pour la même raison : un spécificateur explicite est légal.
 *
 * ⚠️ Un inventaire fait sur les seuls canaux d'aujourd'hui est structurellement aveugle au
 * canal de demain — c'est la leçon des rideaux R4/R5 de `previewLiensCablage`, et elle vaut
 * ici aussi.
 */
const MOTIF_IMPORT =
  /\bfrom\s+['"][^'"]*\/MontageAuDefilement(?:\.tsx?)?['"]|\b(?:require|import)\(\s*['"][^'"]*\/MontageAuDefilement(?:\.tsx?)?['"]/

/**
 * R1 — les signatures de dépendance au viewport.
 *
 * ⚠️ Le point de rupture est cherché comme un **littéral numérique de largeur** dans une
 * comparaison ou un `matchMedia` — pas comme un nombre nu, qui ferait rougir `threshold: 0`
 * et toute constante légitime. Les quatre premières signatures sont celles que le dépôt
 * emploie réellement ; les deux dernières sont des primitives qu'il n'utilise PAS encore, et
 * c'est leur fonction : un inventaire fait sur les seuls imports d'aujourd'hui est
 * structurellement aveugle au canal de demain (leçon des rideaux R4/R5 de `previewLiensCablage`).
 */
const SIGNATURES_VIEWPORT: readonly { motif: RegExp; quoi: string }[] = [
  { motif: /\bmatchMedia\s*\(/, quoi: 'matchMedia(' },
  { motif: /\buseIsMobile\b/, quoi: 'useIsMobile' },
  { motif: /\buseGabarit\b/, quoi: 'useGabarit' },
  { motif: /\buseMediaQuery\b/, quoi: 'useMediaQuery' },
  { motif: /\b(?:innerWidth|outerWidth|clientWidth|screen\.width)\b/, quoi: 'largeur de fenêtre' },
  { motif: /\b(?:innerWidth|clientWidth)\s*[<>]=?\s*\d|[<>]=?\s*(?:640|768|1024|1280|390|412|360)\b/, quoi: 'littéral de point de rupture' },
]

function fichiersTs(dir: string, acc: string[] = []): string[] {
  // ⛔ `src/test/` est exclu au même titre que `__tests__` : il porte l'outillage des gardes,
  // qui cite des littéraux de motif. Sans cette exclusion, le marcheur nourrit la garde avec
  // l'outil de la garde (relevé en revue adverse de 28-2.2 le 2026-09-06).
  //
  // ⚠️ **L'exclusion se fait par CHEMIN (`src/test/`), jamais par NOM de dossier** (corrigé en
  // revue adverse le 2026-09-07). Écrite `e.name === 'test'`, elle valait à TOUTE profondeur :
  // un importeur de la sentinelle posé dans n'importe quel `src/**/test/` (banc d'essai,
  // fixtures de story, harnais de démonstration) échappait intégralement à R2, et l'égalité
  // stricte restait verte avec deux importeurs réels. Le commentaire justifiait UN dossier, le
  // code en exemptait une famille entière.
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      const rel = path.relative(RACINE_SRC, p).split(path.sep).join('/')
      if (e.name === '__tests__' || rel === 'test' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

interface FichierSource {
  chemin: string
  contenu: string
}

function sourcesSrc(): FichierSource[] {
  return fichiersTs(RACINE_SRC).map((f) => ({
    chemin: path.relative(RACINE_SRC, f).split(path.sep).join('/'),
    contenu: fs.readFileSync(f, 'utf8'),
  }))
}

// ─────────────────────────── R1 ───────────────────────────

/** Rend les signatures de viewport trouvées dans le CODE de la sentinelle (forme pure). */
export function fautesViewport(fichier: FichierSource | undefined): string[] {
  if (!fichier) return ['fichier introuvable']
  const brutes = fichier.contenu.split('\n')
  const out: string[] = []
  stripComments(fichier.contenu)
    .split('\n')
    .forEach((ligne, i) => {
      if (VALVE.test(brutes[i] ?? '')) return
      for (const s of SIGNATURES_VIEWPORT) {
        if (s.motif.test(ligne)) out.push(`${fichier.chemin}:${i + 1} — ${s.quoi}`)
      }
    })
  return out
}

// ─────────────────────────── R2 ───────────────────────────

/** Les fichiers de `src/**` (hors `__tests__` et `src/test/`) qui importent la sentinelle. */
export function importeurs(fichiers: readonly FichierSource[]): string[] {
  const out: string[] = []
  for (const f of fichiers) {
    if (f.chemin === SENTINELLE) continue
    const brutes = f.contenu.split('\n')
    const trouve = stripComments(f.contenu)
      .split('\n')
      .some((l, i) => !VALVE.test(brutes[i] ?? '') && MOTIF_IMPORT.test(l))
    if (trouve) out.push(f.chemin)
  }
  return out.sort()
}

// ─────────────────────────── Les rideaux ───────────────────────────

describe('AC6 · R1 — ni la sentinelle NI SON IMPORTEUR ne connaissent largeur, gabarit ou appareil', () => {
  const sources = sourcesSrc()

  it.each(PERIMETRE_R1)('%s existe (témoin : sans lui, R1 serait vert sur le vide)', (chemin) => {
    expect(
      sources.find((f) => f.chemin === chemin),
      `${chemin} introuvable — R1 ne scanne rien de ce fichier`,
    ).toBeDefined()
  })

  it.each(PERIMETRE_R1)('aucune signature de dépendance au viewport dans le code de %s', (chemin) => {
    expect(fautesViewport(sources.find((f) => f.chemin === chemin))).toEqual([])
  })

  it.each(PERIMETRE_R1)('SONDE DE MUTATION — une signature injectée dans %s EST vue', (chemin) => {
    const mute: FichierSource = {
      chemin,
      contenu: (sources.find((f) => f.chemin === chemin)?.contenu ?? '') + '\nconst petit = useIsMobile()\n',
    }
    expect(fautesViewport(mute).length).toBeGreaterThan(0)
  })

  it('SONDE DE MUTATION — une signature en COMMENTAIRE n’est PAS vue (le rideau lit du code)', () => {
    const mute: FichierSource = {
      chemin: SENTINELLE,
      contenu: (sources.find((f) => f.chemin === SENTINELLE)?.contenu ?? '') +
        '\n// jamais de useIsMobile() ici, ni de matchMedia(\n',
    }
    expect(fautesViewport(mute)).toEqual([])
  })
})

describe('AC6 · R2 : les importeurs déclarés, égalité stricte', () => {
  const sources = sourcesSrc()

  it('l’inventaire réel est EXACTEMENT celui qui est déclaré', () => {
    expect(importeurs(sources)).toEqual([...IMPORTEURS_ATTENDUS].sort())
  })

  /**
   * ⚠️ **`not.toEqual` ne suffisait pas, et c'est un piège de sonde classique** (corrigé en
   * revue adverse le 2026-09-07) : il est satisfait par N'IMPORTE QUELLE différence. Si
   * `importeurs()` régressait au point de ne plus voir l'importeur légitime, la sonde
   * resterait **verte** tout en prouvant l'inverse de ce qu'elle affirme. On exige donc
   * NOMMÉMENT que l'intrus soit détecté, et que le légitime le reste.
   *
   * ⛔ **Les DEUX formes sont sondées.** La forme `from '…'` était seule couverte, c'est-à-dire
   * la seule que l'ancien motif savait voir : la sonde validait le motif contre lui-même. La
   * forme `dynamic(() => import(…))` est celle qu'emploie le voisin immédiat de la sentinelle
   * (`EspeceMapClientLoader.tsx:19`), donc la plus probable de la prochaine violation.
   */
  it.each([
    ["import MontageAuDefilement from './sections/MontageAuDefilement'\n", 'import statique'],
    ["const M = dynamic(() => import('./sections/MontageAuDefilement'), { ssr: false })\n", 'import() dynamique'],
    ["const M = React.lazy(() => import('./sections/MontageAuDefilement.tsx'))\n", 'React.lazy + suffixe'],
  ])('SONDE DE MUTATION — un second importeur par %s#%# est VU nommément', (contenu) => {
    // Un intrus FICTIF : `FicheTaxonCrossFilterBinding.tsx`, l'intrus d'origine, est devenu une
    // cible déclarée (story backlog-sommaire-2).
    const intrus = 'components/dashboards/IntrusGraphique.tsx'
    const mutees: FichierSource[] = [...sources, { chemin: intrus, contenu }]
    const vus = importeurs(mutees)
    expect(vus, 'le canal d’import de la mutation échappe au motif — le rideau est décoratif').toContain(intrus)
    expect(vus, 'l’importeur légitime a disparu : la sonde rougirait pour la mauvaise raison').toContain(
      IMPORTEURS_ATTENDUS[0],
    )
  })

  it('SONDE DE MUTATION : un importeur RETIRÉ fait rougir aussi (« au plus N » ne suffirait pas)', () => {
    const mutees = sources.filter((f) => f.chemin !== IMPORTEURS_ATTENDUS[0])
    expect(importeurs(mutees)).not.toEqual([...IMPORTEURS_ATTENDUS].sort())
  })
})

// ─────────────────────────── R3 et R4 (story backlog-sommaire-2) ───────────────────────────
//
// Le mécanisme que la sentinelle neutralise (relevé `mesures/2026-10-18-sommaire-2/releve.md`) :
// une carte de fiche montée d'office sous le premier écran est composée dès que son canvas WebGL
// entre dans la marge de peinture du navigateur, et un compositeur logiciel la relit alors à chaque
// image. R2 tient la liste des importeurs de la SENTINELLE ; elle ne voit ni une nouvelle surface
// qui monterait la CARTE sans sentinelle, ni une marge d'anticipation qui gonflerait jusqu'à
// remonter la carte dans la marge de peinture. R3 et R4 ferment ces deux canaux.

/** Un import de la CARTE elle-même : l'export PAR DÉFAUT du chargeur, sous toutes ses formes. */
const MOTIF_IMPORT_CARTE =
  /\bimport\s+[A-Za-z_$][\w$]*\s*(?:,\s*\{[^}]*\})?\s+from\s+['"][^'"]*\/EspeceMapClientLoader(?:\.tsx?)?['"]|\b(?:require|import)\(\s*['"][^'"]*\/EspeceMapClientLoader(?:\.tsx?)?['"]/

/** R3 : les fichiers qui montent la carte de fiche SANS importer la sentinelle. */
export function cartesSansSentinelle(fichiers: readonly FichierSource[]): string[] {
  const out: string[] = []
  for (const f of fichiers) {
    if (f.chemin.endsWith('/EspeceMapClientLoader.tsx')) continue
    const brutes = f.contenu.split('\n')
    const lignes = stripComments(f.contenu).split('\n')
    const actif = (motif: RegExp) => lignes.some((l, i) => !VALVE.test(brutes[i] ?? '') && motif.test(l))
    if (actif(MOTIF_IMPORT_CARTE) && !actif(MOTIF_IMPORT)) out.push(f.chemin)
  }
  return out.sort()
}

describe('backlog-sommaire-2 · R3 : toute surface qui monte la carte de fiche passe par la sentinelle', () => {
  const sources = sourcesSrc()

  it('aucun fichier ne monte la carte sans importer la sentinelle', () => {
    expect(cartesSansSentinelle(sources)).toEqual([])
  })

  it('témoin : les deux montages déclarés sont VUS comme montages de carte (sinon R3 serait vert sur le vide)', () => {
    for (const chemin of IMPORTEURS_ATTENDUS) {
      const f = sources.find((s) => s.chemin === chemin)
      expect(stripComments(f?.contenu ?? ''), `${chemin} ne monte plus la carte ?`).toMatch(MOTIF_IMPORT_CARTE)
    }
  })

  it.each([
    ["import EspeceMapClientLoader from './sections/EspeceMapClientLoader'\n", 'import par défaut'],
    ["import Carte, { prechargerCarteOccurrence } from './EspeceMapClientLoader'\n", 'défaut + nommé'],
    ["const Carte = dynamic(() => import('./sections/EspeceMapClientLoader'), { ssr: false })\n", 'import() dynamique'],
  ])('SONDE DE MUTATION : une nouvelle surface qui monte la carte par %s#%# sans sentinelle EST vue', (contenu) => {
    const intrus = 'components/territoire/IntrusCarte.tsx'
    expect(cartesSansSentinelle([...sources, { chemin: intrus, contenu }])).toEqual([intrus])
  })

  it('SONDE DE MUTATION : le seul préchargement (import NOMMÉ) n’est pas un montage', () => {
    const contenu = "import { prechargerCarteOccurrence } from './sections/EspeceMapClientLoader'\n"
    expect(cartesSansSentinelle([{ chemin: 'components/fiche-taxon/Precharge.tsx', contenu }])).toEqual([])
  })
})

/**
 * R4 : la marge d'anticipation reste MODESTE. Une marge gonflée (au-delà de quelques centaines de
 * pixels) remonterait la carte dans la marge de peinture du navigateur, fenêtre + 4 000 px mesurée
 * à 1 440 × 900, et le mécanisme reviendrait sans que rien ne rougisse : le test de la sentinelle
 * compare la constante à elle-même. 400 px = deux fois la valeur de 28-5.2, un demi-écran de
 * téléphone ; au-delà, c'est une décision, à prendre sur mesure en relevant cette borne.
 */
export function margePixels(marge: string): number | null {
  const m = /^(\d+)px$/.exec(marge.trim())
  return m ? Number(m[1]) : null
}

describe('backlog-sommaire-2 · R4 : la marge d’anticipation de la sentinelle reste bornée', () => {
  it('MARGE_ANTICIPATION_MONTAGE est en pixels et ne dépasse pas 400 px', () => {
    const px = margePixels(MARGE_ANTICIPATION_MONTAGE)
    expect(px, `marge illisible : « ${MARGE_ANTICIPATION_MONTAGE} » (une marge en % échapperait à la borne)`).not.toBeNull()
    expect(px!).toBeLessThanOrEqual(400)
  })

  it.each([['4000px'], ['50%'], ['200px 0px']])('SONDE DE MUTATION : une marge « %s » est refusée', (marge) => {
    const px = margePixels(marge)
    expect(px === null || px > 400).toBe(true)
  })
})
