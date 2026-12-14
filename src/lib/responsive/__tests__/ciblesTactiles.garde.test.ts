// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-1.6 (V2) — **AC4, le vocabulaire des cibles tactiles est UNIQUE.**
 *
 * ## Le mode d'échec défendu, et il est muet
 *
 * F14 a mesuré l'état de départ : **aucune** infrastructure, une constante **locale**
 * (`HAUTEUR_LIGNE` dans `BlocRepartitionLr.tsx`), et six motifs « 44 px » en littéraux
 * dispersés dont **trois seulement** produisaient réellement une cible 44 × 44. C'est la
 * signature d'une valeur qui n'a jamais eu de home : chaque site la ré-invente, chacun un peu
 * différemment, et personne ne rougit — un `min-h-[44px]` sans largeur donne une cible haute et
 * fine, ce qui est *presque* correct, c'est-à-dire faux au doigt.
 *
 * ⚠️ **Le compilateur ne voit rien ici.** `min-w-11` et `min-w-[44px]` sont deux chaînes
 * valides ; `w-11` sans `h-11` aussi. La garde est statique parce que la faute est textuelle.
 *
 * ## ⛔ Ce que cette garde NE fait PAS : balayer les six routes
 *
 * L'Epic se contredisait sur ce point (`[E2E]` en ligne de story, `[MANUEL]` au tableau des
 * gardes). Le tableau a raison sur le **mécanisme** : un balayage de tous les éléments
 * interactifs ramasserait les puces de rangée dense, les liens en flux de texte, les éléments
 * `hidden` du gabarit jumeau, et **deux exceptions gravées** — il démarrerait rouge, serait
 * annoté, puis passerait en `skip`. La vérification des dimensions rendues est donc un
 * **cliquet E2E sur une liste NOMMÉE** (`e2e/mobile/cibles-tactiles-28-1-6.spec.ts`), pas un
 * détecteur. Ce fichier-ci ne garde que le **vocabulaire**.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import {
  CIBLE_TACTILE_ISOLEE,
  CIBLE_TACTILE_GROUPEE,
  CIBLE_TACTILE_ETENDUE,
  CIBLE_TACTILE_ETENDUE_ABSOLUE,
} from '../touchTargets'

const RACINE_SRC = path.join(__dirname, '..', '..', '..')
const HOME = 'lib/responsive/touchTargets.ts'

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

const CORPUS = fichiersTs(RACINE_SRC).map((abs) => {
  const contenu = fs.readFileSync(abs, 'utf8')
  return {
    chemin: path.relative(RACINE_SRC, abs).split(path.sep).join('/'),
    contenu,
    /**
     * ⛔ **La vue DÉPOUILLÉE, et pourquoi elle a dû être ajoutée en revue.** Les tests
     * d'appartenance (`toContain('min-h-9')`, `toContain('CIBLE_TACTILE_…')`) lisaient le
     * contenu **brut**. Or `AxeSwitch.tsx` cite `min-h-9` **trois fois en commentaire**
     * pour documenter son exception : remplacer la seule occurrence de CODE par `min-h-11`
     * laissait le verrou **vert**. Le test censé défendre un arbitrage ne défendait qu'une
     * docstring. Même faiblesse sur `PiluleStatutCarte` et sur les sites corrigés, où un
     * `CIBLE_TACTILE_ISOLEE` mentionné en commentaire suffisait à prouver un câblage absent.
     */
    code: stripComments(contenu),
  }
})

/**
 * ⛔ **Le rideau vise une seconde DÉCLARATION, pas tout usage d'un littéral.**
 *
 * La première version de cette garde refusait toute occurrence de `w-11` / `min-h-[44px]` hors
 * du home. Elle rougissait sur **sept** sites, et pas un seul n'était la faute : quatre cibles
 * légitimes posées par des stories antérieures (`ChoroplethControls`, `AnalyseActionsRow` ×2,
 * `TaxonEspecesTable`), **l'exception F13 elle-même** (`PiluleStatutCarte`, dont le `min-w-11`
 * EST l'arbitrage), un toggle d'admin (hors périmètre R7) et un **faux positif de sous-chaîne**
 * — `w-11/12`, qui est une FRACTION Tailwind et n'a jamais parlé de 44 px.
 *
 * Une garde qui démarre à sept violations dont zéro vraie est un backlog déguisé doublé d'un
 * bruit : elle serait annotée, puis désactivée. Le mode d'échec RÉEL que F14 a mesuré n'est pas
 * l'usage d'un littéral, c'est la **valeur qui se re-nomme ailleurs** — `HAUTEUR_LIGNE =
 * 'min-h-[44px]'`, une constante locale, seule de son espèce, que rien ne reliait au reste.
 *
 * ⚠️ Le `(?![\d/])` n'est pas une précaution de style : sans lui `w-11/12` est un match.
 */
const MOTIF_CIBLE_44 = /(?:min-)?[wh]-(?:11(?![\d/])|\[44px\])/
/** Une AFFECTATION de constante à une chaîne qui contient une cible 44 px. */
const MOTIF_SECONDE_DECLARATION = new RegExp(
  String.raw`\b(?:const|let)\s+\w+\s*(?::[^=\n]+)?=\s*['"\`][^'"\`\n]*` + MOTIF_CIBLE_44.source
)
const VALVE = /cible-tactile-exempt:/

/** Forme PURE — la MÊME fonction sert le disque et le témoin injecté en mémoire. */
export function secondesDeclarations(fichiers: { chemin: string; contenu: string }[]): string[] {
  const out: string[] = []
  for (const f of fichiers) {
    if (f.chemin === HOME) continue
    const brutes = f.contenu.split('\n')
    stripComments(f.contenu)
      .split('\n')
      .forEach((ligne, i) => {
        if (VALVE.test(brutes[i] ?? '')) return
        if (MOTIF_SECONDE_DECLARATION.test(ligne)) out.push(`${f.chemin}:${i + 1}  ${ligne.trim().slice(0, 110)}`)
      })
  }
  return out
}

/**
 * **Les sites corrigés par la story, et la cible que chacun doit porter.** C'est la moitié qui
 * mord vraiment : une constante peut exister, être parfaite, et n'être **importée nulle part**
 * — la story serait alors entièrement inerte, avec une CI verte. Précédent mesuré dans ce
 * dépôt : retirer une prop de câblage laissait 674 tests verts sur 49 fichiers.
 */
const SITES_CORRIGES: ReadonlyArray<{ fichier: string; cible: 'ISOLEE' | 'GROUPEE' | 'ETENDUE' | 'ETENDUE_ABSOLUE'; quoi: string }> = [
  { fichier: 'components/especes/PhotoCarousel.tsx', cible: 'GROUPEE', quoi: 'puces + chevrons du carrousel' },
  { fichier: 'components/especes/EnfantsPhotoCarousel.tsx', cible: 'GROUPEE', quoi: 'puces + chevrons du carrousel' },
  { fichier: 'components/carte/ObsPointTooltip.tsx', cible: 'ISOLEE', quoi: 'croix du popup carte' },
  { fichier: 'components/FicheTaxonLink.tsx', cible: 'ISOLEE', quoi: 'variants `inline` et `icon`' },
  // ⚠️ Ces deux-là sont ÉTENDUES et non isolées : leur contenant (une pilule de 26 px, un
  // champ de 38 px) est plus petit que la cible, donc un `min-h` le ferait doubler de taille.
  { fichier: 'components/ChoroplethTaxoSearch.tsx', cible: 'ETENDUE', quoi: 'croix « retirer le filtre » de la pilule' },
  // La croix du champ est déjà `absolute` : elle prend la forme SANS `relative`
  // (story `backlog-typeahead-croix-relative`).
  { fichier: 'components/filters/TypeaheadShell.tsx', cible: 'ETENDUE_ABSOLUE', quoi: 'croix « effacer » du champ' },
  { fichier: 'components/visu/StatInfoBox.tsx', cible: 'ISOLEE', quoi: 'croix de fermeture' },
  { fichier: 'components/export/ChartDataTable.tsx', cible: 'ISOLEE', quoi: 'croix de fermeture' },
  // Story `backlog-sommaire-13b` (AC7) : les deux panneaux d'infos des tables, un composant partagé.
  { fichier: 'components/territoire/CartesTablesTerritoire.tsx', cible: 'ISOLEE', quoi: 'croix de fermeture des panneaux d’infos des deux tables' },
  { fichier: 'components/fiche-taxon/sections/BlocRepartitionLr.tsx', cible: 'ISOLEE', quoi: 'hauteur de ligne cliquable' },
]

describe('28-1.6 / AC4 — la constante est déclarée UNE SEULE FOIS et consommée', () => {
  it('les deux cibles valent bien 44 et 24 px dans le vocabulaire Tailwind', () => {
    // `min-w-11` = 11 × 0.25rem = 2.75rem = 44 px ; `min-w-6` = 1.5rem = 24 px.
    expect(CIBLE_TACTILE_ISOLEE).toBe('min-w-11 min-h-11')
    expect(CIBLE_TACTILE_GROUPEE).toBe('min-w-6 min-h-6')
  })

  it('⛔ elles sont des LITTÉRAUX constants — jamais construites par template (garde-fou Oxide)', () => {
    // Une classe construite par template (`h-[${n}px]`) n'est JAMAIS générée par Tailwind
    // Oxide : la boîte s'effondre, et JSDOM ne le voit pas. Précédent : `chartHeights.ts`.
    const home = fs.readFileSync(path.join(RACINE_SRC, HOME), 'utf8')
    expect(home).toContain("export const CIBLE_TACTILE_ISOLEE = 'min-w-11 min-h-11'")
    expect(home).toContain("export const CIBLE_TACTILE_GROUPEE = 'min-w-6 min-h-6'")
    // La troisième forme porte sa cible sur un pseudo-élément : la boîte visuelle ne bouge pas.
    expect(home).toMatch(/export const CIBLE_TACTILE_ETENDUE\b/)
    expect(CIBLE_TACTILE_ETENDUE).toContain('after:h-11')
    expect(CIBLE_TACTILE_ETENDUE).toContain('after:w-11')
    // ⛔ Sans `relative`, le pseudo-élément se cale sur un ancêtre positionné quelconque
    // et la zone tactile atterrit ailleurs sur la page — silencieusement.
    expect(CIBLE_TACTILE_ETENDUE.startsWith('relative ')).toBe(true)
    expect(home).not.toMatch(/CIBLE_TACTILE_\w+\s*=\s*`/)
  })

  it('⛔ AUCUNE seconde constante ne re-nomme une cible tactile, hors valve', () => {
    const v = secondesDeclarations(CORPUS)
    expect(v, `\n${v.length} seconde(s) déclaration(s) :\n${v.join('\n')}\n`).toHaveLength(0)
  })

  it.each(SITES_CORRIGES)('$fichier consomme la constante — $quoi', ({ fichier, cible }) => {
    const f = CORPUS.find((x) => x.chemin === fichier)
    expect(f, `${fichier} introuvable`).toBeDefined()
    expect(f!.code).toContain(`CIBLE_TACTILE_${cible}`)
    expect(f!.code).toMatch(/from '@\/lib\/responsive\/touchTargets'/)
  })

  it('`BlocRepartitionLr` ne déclare plus SA constante locale', () => {
    const f = CORPUS.find((x) => x.chemin === 'components/fiche-taxon/sections/BlocRepartitionLr.tsx')!
    expect(f.code).not.toMatch(/HAUTEUR_LIGNE\s*=\s*'min-h-\[44px\]'/)
  })

  it('anti-tautologie — le rideau MORD sur un témoin, avec la même fonction pure', () => {
    const t = (c: string) => secondesDeclarations([{ chemin: 't.tsx', contenu: c }])
    expect(t("const HAUTEUR_LIGNE = 'min-h-[44px]'\n")).toHaveLength(1)
    expect(t("const CIBLE: string = 'min-w-11 min-h-11'\n")).toHaveLength(1)
    // ⛔ Les quatre NON-fautes qui avaient fait rougir la première version de ce rideau.
    expect(t('<button className="w-11 h-11" />\n')).toHaveLength(0)   // un USAGE, pas un nom
    expect(t('<div className="w-11/12" />\n')).toHaveLength(0)        // une FRACTION Tailwind
    expect(t("// const X = 'min-h-[44px]'\n")).toHaveLength(0)        // un commentaire
    expect(t("const X = 'w-11' // cible-tactile-exempt: témoin\n")).toHaveLength(0)
  })
})

describe('28-1.6 / AC4 — les deux exceptions déjà arbitrées restent INTACTES', () => {
  /**
   * ⛔ Ces deux tests-là ne sont pas des dettes : ils SONT l'expression exécutable d'une
   * décision. Les faire passer en changeant le composant serait annuler l'arbitrage sans le
   * dire — et le second test de `PiluleStatutCarte` existe précisément parce que la première
   * tentative avait contourné le premier « par l'autre porte » (`absolute`).
   */
  it('`PiluleStatutCarte` garde 44 × 24 et n’a reçu aucune des deux constantes', () => {
    const f = CORPUS.find((x) => x.chemin === 'components/especes/PiluleStatutCarte.tsx')!
    expect(f.code).toContain('min-w-11')
    expect(f.code).toContain('min-h-6')
    expect(f.code).not.toContain('min-h-11')
    expect(f.code).not.toContain('CIBLE_TACTILE_')
  })

  it('`AxeSwitch` garde son `min-h-9` cédé sciemment', () => {
    const f = CORPUS.find((x) => x.chemin.endsWith('AxeSwitch.tsx'))!
    // ⛔ Sur le CODE : trois commentaires de ce fichier citent `min-h-9`, et suffisaient
    // à rendre ce verrou vert alors que la ligne de code disait 44 px.
    expect(f.code).toContain('min-h-9')
    expect(f.code).not.toContain('CIBLE_TACTILE_')
  })
})

/**
 * Story `backlog-typeahead-croix-relative` — **deux utilitaires de position sur un même élément.**
 *
 * `CIBLE_TACTILE_ETENDUE` commence par `relative`. Posée sur un contrôle déjà `absolute`, elle
 * ne s'ajoute pas, elle le remplace : Tailwind émet `relative` après `absolute`, le second
 * gagne, le contrôle rentre dans le flux. Constaté le 2026-09-30 sur la croix de
 * `TypeaheadShell` : elle tombait sous le champ en entraînant la loupe. Ni le compilateur ni
 * JSDOM ne le voient, d'où une garde textuelle sur l'expression de classe.
 */
const MOTIF_ETENDUE_RELATIVE = /\bCIBLE_TACTILE_ETENDUE\b(?!_)/
const MOTIF_POSITION_CONCURRENTE = /(?<![\w:-])(?:absolute|fixed|sticky)(?![\w-])/

/** Forme PURE : les lignes de code qui cumulent la forme `relative` et une autre position. */
export function positionsCumulees(fichiers: { chemin: string; contenu: string }[]): string[] {
  const out: string[] = []
  for (const f of fichiers) {
    if (f.chemin === HOME) continue
    stripComments(f.contenu)
      .split('\n')
      .forEach((ligne, i) => {
        if (MOTIF_ETENDUE_RELATIVE.test(ligne) && MOTIF_POSITION_CONCURRENTE.test(ligne)) {
          out.push(`${f.chemin}:${i + 1}  ${ligne.trim().slice(0, 110)}`)
        }
      })
  }
  return out
}

describe('backlog-typeahead-croix-relative — une cible étendue ne double jamais une position', () => {
  it('la forme ABSOLUE est la forme étendue sans `relative`, littéral constant du home', () => {
    const home = fs.readFileSync(path.join(RACINE_SRC, HOME), 'utf8')
    expect(home).toMatch(/export const CIBLE_TACTILE_ETENDUE_ABSOLUE\s*=\s*\n?\s*"/)
    const jetons = CIBLE_TACTILE_ETENDUE_ABSOLUE.split(' ')
    expect(jetons).not.toContain('relative')
    expect(['relative', ...jetons].join(' ')).toBe(CIBLE_TACTILE_ETENDUE)
  })

  it('⛔ aucun site ne cumule `CIBLE_TACTILE_ETENDUE` et `absolute` / `fixed` / `sticky`', () => {
    const v = positionsCumulees(CORPUS)
    expect(v, `\n${v.length} cumul(s) de position :\n${v.join('\n')}\n`).toHaveLength(0)
  })

  it('anti-tautologie — la garde MORD sur un témoin, avec la même fonction pure', () => {
    const t = (c: string) => positionsCumulees([{ chemin: 't.tsx', contenu: c }])
    expect(t('className={`absolute right-2 ${CIBLE_TACTILE_ETENDUE}`}\n')).toHaveLength(1)
    expect(t('className={`sticky top-0 ${CIBLE_TACTILE_ETENDUE}`}\n')).toHaveLength(1)
    // Les non-fautes : la forme ABSOLUE, un pseudo-élément `after:absolute`, un commentaire.
    expect(t('className={`absolute right-2 ${CIBLE_TACTILE_ETENDUE_ABSOLUE}`}\n')).toHaveLength(0)
    expect(t('className={`after:absolute ${CIBLE_TACTILE_ETENDUE}`}\n')).toHaveLength(0)
    expect(t('// absolute + CIBLE_TACTILE_ETENDUE\n')).toHaveLength(0)
  })
})
