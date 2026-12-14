// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Gardes grep Epic 19 — story 19-0 (§8.1 du cadrage).
 *
 * Filet déterministe (lecture `fs` + assert sur le contenu, esprit des gardes existantes
 * du repo : cross-filtering-anti-singleton, no-store-import) posé **AVANT** le premier
 * branchement (19-1) — sinon il ne protège rien. Chaque garde ignore les commentaires :
 * on matche le **code réel**, jamais une mention en JSDoc/`//`.
 *
 * Gardes #1 à #4 actives ici. Garde #5 — CIBLE FINALE atteinte (story 19-6) :
 * `useAppStore = 0` ET `getState() = 0` dans ChartExportButton.tsx (retrait du fil 2
 * `setChartRenderMode` → pont `ChartRenderStoreBridge`, et du repli legacy fil 1
 * `?? useAppStore.getState().filters` → host requis). Plus aucun résidu store toléré.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { FICHE_STAT_INFO_KEYS } from '../../fiches/registry'
import { resolveStatInfo } from '../../statInfoResolver'

const SRC = path.join(process.cwd(), 'src')

/** Retire commentaires bloc `/* *​/` et ligne `//` pour ne raisonner que sur le code. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
}

/** Collecte récursive des fichiers source (.ts/.tsx) sous `dir`, hors tests. */
function collectSources(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue
      out.push(...collectSources(full))
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

describe('Epic 19 — garde #1 : aucun usage réel de useAppStore dans fiche-taxon', () => {
  // Le câblage cross-filter fiche passe par le store FACTORY (Option C, Epic 15) — JAMAIS
  // le singleton territoire `useAppStore`. ~22 occurrences existent en COMMENTAIRES
  // (« n'importe JAMAIS useAppStore ») : on les ignore en strippant les commentaires.
  const files = collectSources(path.join(SRC, 'components', 'fiche-taxon'))

  it('au moins un fichier source fiche-taxon scanné (garde non vide)', () => {
    expect(files.length).toBeGreaterThan(0)
  })

  files.forEach((file) => {
    it(`${path.relative(SRC, file)} n'importe ni n'utilise useAppStore (hors commentaires)`, () => {
      const code = stripComments(fs.readFileSync(file, 'utf8'))
      expect(code).not.toMatch(/useAppStore/)
    })
  })

  // Story 19-1 (AC19/AC29) : `ficheChartHost.ts` vit dans `src/lib/fiches/` (hors du scope de la
  // boucle ci-dessus, qui scanne `src/components/fiche-taxon/`). Assertion sœur — l'adaptateur fiche
  // VANILLA ne doit JAMAIS importer/utiliser `useAppStore` (singleton territoire). Code réel, pas commentaires.
  it('src/lib/fiches/ficheChartHost.ts n\'importe ni n\'utilise useAppStore (hors commentaires)', () => {
    const code = stripComments(
      fs.readFileSync(path.join(SRC, 'lib', 'fiches', 'ficheChartHost.ts'), 'utf8'),
    )
    expect(code).not.toMatch(/useAppStore/)
  })

  // Story 19-3 (AC18) — le projecteur table fiche (`src/lib/fiches/`, hors boucle ci-dessus) est
  // PUR : il reçoit les props/rows en paramètre, ne lit JAMAIS `useAppStore` ni le store en interne.
  // Assertion sœur (collecte garde #1 étendue). Code réel, pas commentaires.
  it('src/lib/fiches/buildFicheTableData.ts n\'importe ni n\'utilise useAppStore (hors commentaires)', () => {
    const code = stripComments(
      fs.readFileSync(path.join(SRC, 'lib', 'fiches', 'buildFicheTableData.ts'), 'utf8'),
    )
    expect(code).not.toMatch(/useAppStore/)
  })

  // Story 19-3 — la map transverse `presentationKind.ts` (source unique des familles) ne contient
  // que de la DONNÉE littérale : aucun store, aucun import territoire/fiche (monde-agnostique).
  it('src/lib/charts/presentationKind.ts n\'importe ni n\'utilise useAppStore (hors commentaires)', () => {
    const code = stripComments(
      fs.readFileSync(path.join(SRC, 'lib', 'charts', 'presentationKind.ts'), 'utf8'),
    )
    expect(code).not.toMatch(/useAppStore/)
  })

  // Story 19-10 (défork, ADR-19-11) — l'ancien util de capture PNG fiche off-screen est SUPPRIMÉ
  // (cause du bug #3 : re-render Nivo off-screen). La capture est désormais UNIQUE et PARTAGÉE
  // (`src/utils/exportCardCapture.ts`, `captureChartWithExportCard(liveNode, host, key)`) : elle vise
  // le DOM LIVE des deux mondes et n'importe AUCUN `useAppStore` (le mode passe par `host.setRenderMode`,
  // ADR-19-02). Assertion sœur (code réel) sur l'util partagé.
  it('src/utils/exportCardCapture.ts n\'importe ni n\'utilise useAppStore (chemin unique, hors commentaires)', () => {
    const code = stripComments(
      fs.readFileSync(path.join(SRC, 'utils', 'exportCardCapture.ts'), 'utf8'),
    )
    expect(code).not.toMatch(/useAppStore/)
  })
})

describe('Epic 19 — garde #1 (suite, story 19-9) : src/lib/chart-actions/ sans useAppStore', () => {
  // Story 19-9 (AC22) — le socle host du défork (`ChartActionsHost` + Context + 2 fabriques) vit
  // sous `src/lib/chart-actions/` (hors des scopes des boucles ci-dessus). La SEULE divergence
  // territoire/fiche passe par `isEnabled` (flags injectés) et `setRenderMode` (setter de Contexte
  // injecté, ADR-19-02) : AUCUN fichier de ce dossier ne lit `useAppStore` — ni le host fiche
  // (isolation store factory, Epic 15 — garde #1), ni le host territoire (mode via Contexte, PAS
  // `useAppStore.chartRenderMode` — garde #5). Code réel, pas commentaires.
  const files = collectSources(path.join(SRC, 'lib', 'chart-actions'))

  it('au moins un fichier source chart-actions scanné (garde non vide)', () => {
    expect(files.length).toBeGreaterThan(0)
  })

  files.forEach((file) => {
    it(`${path.relative(SRC, file)} n'importe ni n'utilise useAppStore (hors commentaires)`, () => {
      const code = stripComments(fs.readFileSync(file, 'utf8'))
      expect(code).not.toMatch(/useAppStore/)
    })
  })
})

describe('Epic 19 — garde #2 : ChartExportButton.tsx ne lit JAMAIS getState().filters (= 0)', () => {
  // CIBLE FINALE (story 19-6) : le fil 1 legacy `?? useAppStore.getState().filters` est RETIRÉ
  // (tous les call-sites territoire injectent un host). Resserrée de « ≤ 1 » à « = 0 » — garder
  // « ≤ 1 » laisserait rentrer une régression silencieuse (ré-accroche au store).
  it('getState().filters n\'apparaît plus du tout', () => {
    const code = stripComments(
      fs.readFileSync(path.join(SRC, 'components', 'export', 'ChartExportButton.tsx'), 'utf8'),
    )
    const count = (code.match(/getState\(\)\.filters/g) || []).length
    expect(count).toBe(0)
  })
})

describe('Epic 19 — garde #3 : port transverse découplé des deux mondes', () => {
  it('ChartHost.ts n\'importe NI StatDefinition NI FicheVisuEntry', () => {
    const code = fs.readFileSync(path.join(SRC, 'lib', 'charts', 'ChartHost.ts'), 'utf8')
    const importLines = code.split('\n').filter((l) => /^\s*import\b/.test(l)).join('\n')
    expect(importLines).not.toMatch(/StatDefinition/)
    expect(importLines).not.toMatch(/FicheVisuEntry/)
  })

  it('FichePromotedChartCard ne porte AUCUNE logique de menu/action (capture, embed, capabilities)', () => {
    const code = stripComments(
      fs.readFileSync(
        path.join(SRC, 'components', 'fiche-taxon', 'sections', 'FichePromotedChartCard.tsx'),
        'utf8',
      ),
    )
    expect(code).not.toMatch(/toPng|captureChartWithExportCard|ChartActionTarget|capabilities|onEmbed/)
  })
})

describe('Epic 19 — garde #4 (anti-fork) : un seul composant porte la logique d\'export/capture', () => {
  // Story 19-10 (défork, ADR-19-11) — le monde est désormais PARTAGÉ : `ChartExportButton.tsx` est le
  // SEUL composant qui DÉCLENCHE menu + capture (`captureChartWithExportCard`), et l'util partagé
  // `src/utils/exportCardCapture.ts` (hors `src/components`, non scanné) est le SEUL porteur de la
  // mécanique `toPng`. Aucun composant fiche/territoire ne re-introduit de capture forkée.
  // ⚠️ La regex littérale du cadrage (`toPng\|export-capture`) est VOLONTAIREMENT resserrée :
  // la chaîne `export-capture` apparaît comme CLÉ de margin-record
  // (`Record<ChartRenderMode, NivoMargin>`) dans 30+ présentations — usage légitime de LECTURE
  // du mode, pas de la logique d'export. On cible donc les marqueurs RÉELS de la logique de
  // capture (`toPng(` / `captureChartWithExportCard` / `setChartRenderMode('export-capture')`),
  // qui ne doivent vivre QUE dans ChartExportButton.tsx (côté composants).
  const LOGIC = /toPng\s*\(|captureChartWithExportCard|setChartRenderMode\(\s*['"]export-capture['"]\s*\)/

  it('aucun composant hors ChartExportButton.tsx ne porte la logique d\'export/capture', () => {
    const offenders = collectSources(path.join(SRC, 'components'))
      .filter((f) => path.basename(f) !== 'ChartExportButton.tsx')
      .filter((f) => LOGIC.test(stripComments(fs.readFileSync(f, 'utf8'))))
      .map((f) => path.relative(SRC, f))
    expect(offenders, `logique d'export hors du composant unique : ${offenders.join(', ')}`).toEqual([])
  })
})

describe('Epic 19 — garde #5 (CIBLE FINALE, story 19-6) : ChartExportButton.tsx — ZÉRO résidu store', () => {
  // État-cible de la clôture Epic 19 : le composant d'export n'a plus AUCUN accès `useAppStore`.
  //   - fil 1 (legacy `?? useAppStore.getState().filters`) → RETIRÉ (host requis, 19-6) ;
  //   - fil 2 (`setChartRenderMode`) → RETIRÉ (basculement de mode délégué à
  //     `captureChartWithExportCard` + propagation par le pont `ChartRenderStoreBridge`, 19-6) ;
  //   - fil 3 (`getState().notify`) → déjà retiré en 19-1 (→ host.onError).
  // Les assertions intermédiaires [19-1] (résidu 4, filters==1, setChartRenderMode≥1) sont
  // REMPLACÉES (pas accumulées) par les assertions `= 0` : l'état final ne tolère aucun résidu.
  const code = stripComments(
    fs.readFileSync(path.join(SRC, 'components', 'export', 'ChartExportButton.tsx'), 'utf8'),
  )
  const count = (re: RegExp) => (code.match(re) || []).length

  it('useAppStore == 0 (import + tout usage retirés)', () => {
    expect(count(/useAppStore/g)).toBe(0)
  })

  it('getState() == 0 (ni .filters ni .notify ni .setChartRenderMode du store)', () => {
    expect(count(/getState\(\)/g)).toBe(0)
  })

  it('setChartRenderMode == 0 (fil 2 délégué à captureChartWithExportCard + pont)', () => {
    expect(count(/setChartRenderMode/g)).toBe(0)
  })
})

describe('Epic 19 — garde #6 (story 19-18, AC1) : complétude du cadre info fiche', () => {
  // Clôture L3 (19-13..19-17) : pour TOUTE clé rendue en fiche (union DÉRIVÉE
  // `FICHE_STAT_INFO_KEYS` = natifs `fiche.*` ∪ promues `FICHE_PLACEMENT`, 35 au moment de
  // l'écriture — jamais codée en dur, cf. story 19-17), `resolveStatInfo(key, 'fiche')` doit
  // renvoyer un `StatInfo` non vide (Méthode + Intérêt), SAUF si la clé est explicitement
  // listée ci-dessous comme « info volontairement absente ». Sans cette garde, une clé sans
  // texte ni fallback D4 afficherait un bouton « i » qui ouvre une box vide (AC1).
  const INFO_VOLONTAIREMENT_ABSENTE: ReadonlySet<string> = new Set()

  it('au moins une clé fiche scannée (garde non vide)', () => {
    expect(FICHE_STAT_INFO_KEYS.length).toBeGreaterThan(0)
  })

  FICHE_STAT_INFO_KEYS.forEach((key) => {
    it(`resolveStatInfo('${key}', 'fiche') a un texte Méthode+Intérêt non vide (ou clé listée absente)`, () => {
      const info = resolveStatInfo(key, 'fiche')
      if (INFO_VOLONTAIREMENT_ABSENTE.has(key)) {
        expect(info).toBeNull()
        return
      }
      expect(info).not.toBeNull()
      expect(info!.method.trim().length).toBeGreaterThan(0)
      expect(info!.insight.trim().length).toBeGreaterThan(0)
    })
  })
})
