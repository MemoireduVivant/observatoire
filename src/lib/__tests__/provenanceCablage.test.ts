// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-instances-gbif-5a-bloc-provenance` — GARDES STATIQUES du câblage de la
 * provenance (AC7, AC10, AC11). Patron : `sectionsConfigCablage.test.ts`, supprimée avec sa clé
 * (story backlog-sommaire-11a) ; son héritière est `sommaireActifCablage.test.ts`.
 *
 * ## Pourquoi des gardes statiques et non des rendus
 *
 * Chaque panne gardée ici est MUETTE : un provider démonté, une surface qui oublie la ligne, un
 * libellé « Espèces » réécrit à la main, rendent une page normale, et la suite reste verte. Les
 * rendus (`provenanceRendu`, `*.provenance.test.tsx`) prouvent qu'une surface SAIT afficher la
 * ligne ; ces gardes prouvent qu'elles la REÇOIVENT toutes, et qu'aucune ne ment sur le
 * qualificatif.
 *
 * ## ⛔ Une garde qui n'a jamais rougi n'est pas une garde, c'est une décoration
 *
 * (Précédent A2.) Chaque motif est donc accompagné d'un cas ANTI-TAUTOLOGIE qui le fait rougir
 * sur une mutation fabriquée, et épargner l'innocent. Rougissements CONSTATÉS au développement
 * (2026-09-23), en plus de ces cas fabriqués : retirer `<ProvenanceLigne` de
 * `TerritoireKpiBandeau.tsx` ⇒ G2 rouge ; retirer la valve du bouton « Espèces » de
 * `EspecesPageClient.tsx` ⇒ G3 rouge ; ajouter `import … from './perimetreRegnesCore'` à
 * `provenance.ts` ⇒ G4 rouge ; remettre « Observatoire Geonature GON » dans le titre ⇒ G5 rouge ;
 * passer `config.provenance` brute au provider du layout ⇒ G1 rouge.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const lire = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8')
const lireCode = (rel: string) => stripComments(lire(rel))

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

// ══════════════════════════════════════════════════════════════════════════════════════════════
// G1 — le TRANSPORT : un seul maillon, nourri de la valeur RÉSOLUE
// ══════════════════════════════════════════════════════════════════════════════════════════════

const LAYOUT = 'src/app/layout.tsx'
const M_MONTAGE = /<ProvenanceProvider\b/
const M_RESOLU = /<ProvenanceProvider\s+valeur=\{\s*resolveProvenance\s*\(\s*config\.provenance\s*\)\s*\}/

describe('G1 — `layout.tsx` monte le provider avec `resolveProvenance(config.provenance)`', () => {
  it('le provider est monté dans le RootLayout', () => {
    expect(
      lireCode(LAYOUT),
      'sans ce montage, useProvenance() rend null partout : aucune ligne, sur aucune surface, ' +
        'et RIEN ne rougit.',
    ).toMatch(M_MONTAGE)
  })

  it('⛔ il reçoit la valeur RÉSOLUE de la clé `provenance`, jamais la brute', () => {
    expect(lireCode(LAYOUT)).toMatch(M_RESOLU)
  })

  it('⚠️ ANTI-TAUTOLOGIE', () => {
    expect(M_MONTAGE.test('<SectionsConfigProvider valeur={x}>')).toBe(false)
    expect(M_RESOLU.test('<ProvenanceProvider valeur={config.provenance}>')).toBe(false)
    expect(M_RESOLU.test('<ProvenanceProvider valeur={resolveProvenance(config.seo)}>')).toBe(false)
    expect(M_RESOLU.test('<ProvenanceProvider\n  valeur={resolveProvenance(\n config.provenance\n)}>')).toBe(
      true,
    )
    expect(lireCode(LAYOUT).length).toBeGreaterThan(1_000)
  })
})

// ══════════════════════════════════════════════════════════════════════════════════════════════
// G2 — les SURFACES : la ligne est montée là où elle doit l'être, et nulle part en double
// ══════════════════════════════════════════════════════════════════════════════════════════════

/**
 * Nombre de `<ProvenanceLigne` attendu par fichier (D-5a-6). Deux branches de rendu (bureau et
 * étroit) ⇒ deux montages ; une page territoire ⇒ un montage dans le bandeau, un sous l'en-tête,
 * mutuellement exclusifs (`provenanceSousEntete`).
 */
const MONTAGES_ATTENDUS: Record<string, number> = {
  // backlog-mobile-10 (D1, D2) : plus aucune ligne dans les TIROIRS (S2, S5 étroit) ; chaque
  // accueil garde sa seule ligne du gabarit large.
  'src/app/HomePageClient.tsx': 1, // S1 (S2, le tiroir, retiré par backlog-mobile-10)
  'src/components/TerritoireKpiBandeau.tsx': 1, // S4, dans ses deux sites de rendu
  'src/app/territoire/[type]/[code]/TerritoirePageClient.tsx': 1, // S3, quand aucun bandeau
  'src/app/especes/EspecesPageClient.tsx': 1, // S5 bureau (l'étroit retiré par backlog-mobile-10)
  'src/components/fiche-taxon/FicheKpiSurface.tsx': 1, // S6, dans `CadreKpi` (espèce + taxon)
}

const M_LIGNE = /<ProvenanceLigne\b/g
const compteMontages = (code: string) => (code.match(M_LIGNE) ?? []).length

describe('G2 — `ProvenanceLigne` montée sur S1 à S6, et SEULEMENT là', () => {
  it.each(Object.entries(MONTAGES_ATTENDUS))('%s', (rel, n) => {
    expect(compteMontages(lireCode(rel)), `${rel} doit monter ${n} ligne(s) de provenance`).toBe(n)
  })

  it('⛔ aucun autre fichier de `src/` ne la monte (ni `KpiCards`, ni la comparaison)', () => {
    // `KpiCards` est aussi monté par `ComparisonStatsGrid` : une ligne dedans en donnerait deux
    // sur la page de comparaison. Un nouveau site doit être ajouté à MONTAGES_ATTENDUS en
    // connaissance de cause.
    const racine = path.join(process.cwd(), 'src')
    const autres = fichiersTs(racine)
      .map((f) => path.relative(process.cwd(), f).split(path.sep).join('/'))
      .filter((rel) => !(rel in MONTAGES_ATTENDUS) && rel !== 'src/components/ProvenanceLigne.tsx')
      .filter((rel) => compteMontages(stripComments(lire(rel))) > 0)
    expect(autres).toEqual([])
  })

  it('⚠️ ANTI-TAUTOLOGIE', () => {
    expect(compteMontages('<KpiCards codeZone={c} />')).toBe(0)
    expect(compteMontages('<ProvenanceLigne />\n<ProvenanceLigne avecQualificatif />')).toBe(2)
    // Un montage COMMENTÉ ne compte pas.
    expect(compteMontages(stripComments('{/* <ProvenanceLigne /> */}'))).toBe(0)
  })
})

// ══════════════════════════════════════════════════════════════════════════════════════════════
// G3 — aucun libellé de compteur d'espèces écrit HORS `libelleEspeces(`
// ══════════════════════════════════════════════════════════════════════════════════════════════

const SURFACES_LIBELLES = [
  'src/app/HomePageClient.tsx',
  'src/app/territoire/[type]/[code]/TerritoirePageClient.tsx',
  'src/components/dashboards/KpiCards.tsx',
  'src/app/especes/EspecesPageClient.tsx',
  'src/components/fiche-taxon/sections/EspeceKpiCards.tsx',
]

const VALVE_LIBELLE = /provenance-libelle-exempt:/
/** Un « Espèces » (ou « Espèces présentes ») en littéral de chaîne ou en texte JSX. */
const M_LIBELLE = /['"`]Espèces( présentes)?['"`]|>\s*Espèces( présentes)?\s*<|^\s*Espèces( présentes)?\s*$/

function libellesEnDur(brut: string): string[] {
  const brutes = brut.split('\n')
  const out: string[] = []
  stripComments(brut)
    .split('\n')
    .forEach((code, i) => {
      if (!M_LIBELLE.test(code)) return
      if (/\blibelleEspeces\s*\(/.test(code)) return
      if (VALVE_LIBELLE.test(brutes[i] ?? '')) return
      out.push(`${i + 1} → ${code.trim().slice(0, 100)}`)
    })
  return out
}

describe('G3 — les libellés des compteurs d’espèces passent par `libelleEspeces`', () => {
  it.each(SURFACES_LIBELLES)('%s', (rel) => {
    const coupables = libellesEnDur(lire(rel))
    expect(
      coupables,
      'un libellé « Espèces » écrit à la main ne reçoit jamais le qualificatif déclaré (AC6). ' +
        'Passer par `libelleEspeces(\'Espèces\', provenance)`, ou poser ' +
        '`provenance-libelle-exempt: <raison>` si ce n’est pas un compteur :\n  ' +
        coupables.join('\n  '),
    ).toEqual([])
  })

  it.each(SURFACES_LIBELLES)('%s appelle bien `libelleEspeces(`', (rel) => {
    expect(lireCode(rel)).toMatch(/\blibelleEspeces\s*\(/)
  })

  it('⚠️ ANTI-TAUTOLOGIE — le motif mord sur les trois formes réelles, épargne l’innocent', () => {
    expect(libellesEnDur(`{ valeur: v, libelle: 'Espèces' },`)).toHaveLength(1)
    expect(libellesEnDur(`<KpiCard label="Espèces présentes" />`)).toHaveLength(1)
    expect(libellesEnDur(`<div className="x">Espèces</div>`)).toHaveLength(1)
    expect(libellesEnDur(`<div>\n  Espèces\n</div>`)).toHaveLength(1)
    // Innocents : l'appel au passage obligé, la valve, un commentaire, un autre mot.
    expect(libellesEnDur(`const l = libelleEspeces('Espèces', p)`)).toHaveLength(0)
    expect(libellesEnDur(`<div>Espèces</div>{/* provenance-libelle-exempt: bouton */}`)).toHaveLength(0)
    expect(libellesEnDur(`// libelle: 'Espèces'`)).toHaveLength(0)
    expect(libellesEnDur(`<div>Espèces menacées</div>`)).toHaveLength(0)
  })
})

// ══════════════════════════════════════════════════════════════════════════════════════════════
// G4 — AC7 / D-5a-3 : le qualificatif n'est JAMAIS déduit du périmètre
// ══════════════════════════════════════════════════════════════════════════════════════════════

const FICHIERS_STORY = [
  'src/lib/provenance.ts',
  'src/components/ProvenanceLigne.tsx',
  'src/components/ProvenanceProvider.tsx',
]

/**
 * Le motif interdit : tout import d'un module de périmètre ou de mode, et toute lecture de
 * `app_mode`, `perimetre_regnes` ou d'une colonne `regne` dans le CODE (commentaires exclus :
 * la docstring de `provenance.ts` nomme ces mots pour expliquer l'interdit).
 */
const M_DEDUCTION =
  /from\s+['"][^'"]*(perimetreRegnes|perimetreRegnesCore|appMode|appModeCore)['"]|\bapp_mode\b|\bperimetre_regnes\b|\bregnes?\b/

function deductions(code: string): string[] {
  return stripComments(code)
    .split('\n')
    .map((l, i) => [l, i + 1] as const)
    .filter(([l]) => M_DEDUCTION.test(l))
    .map(([l, n]) => `${n} → ${l.trim().slice(0, 100)}`)
}

describe('G4 — AC7 : aucun fichier de la story ne lit le périmètre de règnes ni le mode', () => {
  it.each(FICHIERS_STORY)('%s', (rel) => {
    const coupables = deductions(lire(rel))
    expect(
      coupables,
      'D-5a-3 : déduire « tous règnes » d’un périmètre libre afficherait « 241 espèces, tous ' +
        'règnes » sur un atlas d’amphibiens et de reptiles. Le qualificatif est DÉCLARÉ :\n  ' +
        coupables.join('\n  '),
    ).toEqual([])
  })

  it('le qualificatif résolu ne vient QUE du champ déclaré `qualificatif_especes`', () => {
    const code = lireCode('src/lib/provenance.ts')
    const affectations = code.match(/qualificatifEspeces\s*=\s*[^\n]+/g) ?? []
    expect(affectations).toEqual(['qualificatifEspeces = qualificatif'])
    expect(code).toMatch(/const qualificatif = texte\(s\.qualificatif_especes, \d+\)/)
  })

  it('⚠️ ANTI-TAUTOLOGIE — les cas fabriqués rougissent, la docstring non', () => {
    expect(deductions(`import { getPerimetreRegnes } from '@/lib/perimetreRegnes'`)).toHaveLength(1)
    expect(deductions(`import { estLibre } from './perimetreRegnesCore'`)).toHaveLength(1)
    expect(deductions(`import { getAppMode } from '@/lib/appMode'`)).toHaveLength(1)
    expect(deductions(`const q = config.perimetre_regnes ? null : 'tous règnes'`)).toHaveLength(1)
    expect(deductions(`const q = row.regne === null ? 'tous règnes' : row.regne`)).toHaveLength(1)
    expect(deductions(`const q = regnes.length === 0 ? 'tous règnes' : null`)).toHaveLength(1)
    // Un commentaire qui NOMME l'interdit n'est pas une violation.
    expect(deductions(`// jamais déduit de perimetre_regnes ni de app_mode`)).toHaveLength(0)
    expect(deductions(`const q = texte(s.qualificatif_especes)`)).toHaveLength(0)
  })
})

// ══════════════════════════════════════════════════════════════════════════════════════════════
// G5 — AC11 / D-5a-7 : aucun titre d'onglet n'attribue la page au GON
// ══════════════════════════════════════════════════════════════════════════════════════════════

const M_MARQUE = /\bGON\b|Geonature/

/** Le CODE (commentaires exclus) de chaque fonction `generateMetadata` d'un fichier. */
function corpsGenerateMetadata(code: string): string[] {
  const out: string[] = []
  const re = /\bgenerateMetadata\b/g
  let m: RegExpExecArray | null
  while ((m = re.exec(code))) {
    const debut = m.index
    const suite = code.slice(debut + 1).search(/\nexport\s/)
    out.push(code.slice(debut, suite === -1 ? undefined : debut + 1 + suite))
  }
  return out
}

function marquesEnDur(brut: string): string[] {
  return corpsGenerateMetadata(stripComments(brut)).filter((c) => M_MARQUE.test(c))
}

describe('G5 — AC11 : aucun `generateMetadata` de `src/app/**` ne nomme le GON', () => {
  const fichiers = fichiersTs(path.join(process.cwd(), 'src', 'app'))
    .map((f) => path.relative(process.cwd(), f).split(path.sep).join('/'))
    .filter((rel) => /\bgenerateMetadata\b/.test(lire(rel)))

  it('la garde voit bien des `generateMetadata` (sinon elle passerait à vide)', () => {
    expect(fichiers.length).toBeGreaterThanOrEqual(3)
    expect(fichiers).toContain('src/app/territoire/[type]/[code]/page.tsx')
  })

  it.each(fichiers)('%s', (rel) => {
    expect(
      marquesEnDur(lire(rel)),
      'une marque codée en dur dans un titre d’onglet attribue la page d’un AUTRE tenant au GON ; ' +
        'lire `seo.title` par `getAdminConfigForRequest()`, repli `GENERIC_PRODUCT_NAME`.',
    ).toEqual([])
  })

  it('⚠️ ANTI-TAUTOLOGIE', () => {
    const fautif = [
      'export async function generateMetadata() {',
      '  return { title: `${label} ${code} - Observatoire Geonature GON` }',
      '}',
      'export default function Page() { return null }',
    ].join('\n')
    expect(marquesEnDur(fautif)).toHaveLength(1)
    // Hors `generateMetadata`, ou en commentaire : pas concerné par cette garde.
    expect(marquesEnDur('export default function P() { return "GON" }')).toHaveLength(0)
    expect(
      marquesEnDur('export async function generateMetadata() {\n  // ex-« Geonature GON »\n  return {}\n}'),
    ).toHaveLength(0)
  })
})
