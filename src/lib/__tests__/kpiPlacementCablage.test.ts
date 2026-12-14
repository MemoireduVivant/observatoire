// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-kpi-placement-2-rendu-fiche` — **garde statique de câblage** du placement du
 * bandeau KPI, de la lecture serveur jusqu'aux deux surfaces fiche (T6).
 *
 * ⚠️ **Pourquoi statique et pas un test de rendu.** Le câblage est MUET par construction : chaque
 * maillon a un défaut (`kpiPlacement?` ⇒ `'flux'`, `kpiEpingle?` ⇒ `false`), donc un maillon coupé
 * laisse la page parfaitement normale, la suite verte, et le réglage inerte — le symptôme
 * remonterait six semaines plus tard sous la forme « le réglage ne marche pas ». Un test de rendu
 * ne peut le voir qu'en montant la chaîne ENTIÈRE depuis `page.tsx`, un Server Component qui lit
 * `pool`. Même figure que `statutsConfigCablageFiche.s6.test.ts` et `maxZoomCablage2615.test.ts`,
 * dont ce fichier reprend le patron.
 *
 * ⚠️ **La chaîne est DOUBLE, et c'est là le risque n°1 de la story** : espèce et taxon supra sont
 * des jumeaux structurels, gouvernés par le MÊME champ `kpi_placement.fiche` (décision 7). Livrer
 * l'espèce et oublier le taxon ne casse rien de visible. Les deux chaînes sont donc vérifiées
 * maillon par maillon, dans le même `it.each`.
 *
 * ⚠️ Découpage de commentaires **partagé** (`src/test/stripComments`) : une copie locale
 * rouvrirait l'angle mort mesuré sur INV-003.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const lire = (rel: string): string =>
  stripComments(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'))

/** Les deux pages serveur : elles RÉSOLVENT la clé (jamais la brute) et la passent au client. */
const PAGES = [
  'src/app/espece/[cd_ref]/page.tsx',
  'src/app/taxon/[rang]/[id]/page.tsx',
] as const

/** Maillons transportant le PLACEMENT résolu (`kpiPlacement`), des deux chaînes. */
const MAILLONS_PLACEMENT = [
  'src/app/espece/[cd_ref]/EspecePageClient.tsx',
  'src/app/taxon/[rang]/[id]/TaxonPageClient.tsx',
  'src/components/fiche-taxon/FicheTaxon.tsx',
] as const

/**
 * Maillons transportant le PRÉDICAT résolu (`kpiEpingle`) — avec, pour chacun, les DESTINATAIRES
 * attendus, **nommés un par un**.
 *
 * ⛔ **Ne PAS revenir à un `toContain('kpiEpingle={kpiEpingle}')`** : mutation mesurée le
 * 2026-09-02, en écrivant ce fichier. Chaque Content passe le prédicat à DEUX destinataires (le
 * store et l'explorable) et chaque explorable à DEUX autres (le chipset et le binding) ; retirer
 * UN des deux laissait le `toContain` vert, c'est-à-dire précisément la moitié de câblage que la
 * garde existe pour attraper — celle qui produit un chipset gardant sa chip pour un bandeau
 * épinglé, ou une clé fantôme dans la parité half/full. Un compteur global (`>= 3`) tombait dans
 * le même trou. On exige donc les motifs, un par destinataire.
 */
const DESTINATAIRES: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    'src/components/fiche-taxon/FicheEspeceContent.tsx',
    [
      // ⚠️ 3 arguments EXIGÉS : le `rang` (ici `null`) porte le gate `min_rang['fiche.kpi']`.
      // Sans lui, le mode `'entete'` peindrait un bandeau que le mode `'flux'` masque — un réglage
      // admin annulé par un autre, en silence (relevé en revue adverse le 2026-09-02).
      'ficheKpiEpingle(kpiPlacement, visuConfig, null)',
      'kpiEpingle={kpiEpingle}',
    ],
  ],
  [
    'src/components/fiche-taxon/FicheTaxonSupraContent.tsx',
    ['ficheKpiEpingle(kpiPlacement, visuConfig, rang)', 'kpiEpingle={kpiEpingle}'],
  ],
  [
    'src/components/fiche-taxon/FicheEspeceExplorable.tsx',
    [
      "ficheUnifiedSlots('espece', visuConfig ?? EMPTY_VISU_CONFIG, ordreFiche, null, kpiEpingle)",  // exclusion n°1
      'kpiEpingle={kpiEpingle}',                                    // chipset + binding
      'renderKpiEpingle()',                                         // le slot épinglé
    ],
  ],
  [
    'src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx',
    [
      "ficheUnifiedSlots('taxon', visuConfig ?? EMPTY_VISU_CONFIG, ordreFiche, rang, kpiEpingle)",
      'kpiEpingle={kpiEpingle}',
      'renderKpiEpingle()',
    ],
  ],
]

/**
 * ⛔ **Le 3ᵉ destinataire de la fiche TAXON — celui que la première version laissait filer.**
 *
 * `useFicheTaxonComposeStatsOrder` reçoit le prédicat par une **propriété raccourcie d'objet**
 * (`kpiEpingle,`), pas par une prop JSX : il échappait donc AU MOTIF (`kpiEpingle={kpiEpingle}`)
 * **et** au compte exact de `PASSAGES_ATTENDUS`. Mutation mesurée en revue adverse le 2026-09-02 :
 * retirer cet argument laissait **850 tests verts**, et la clé revenait dans `statsOrder`
 * quelques centaines de ms après le seed — uniquement sur les fiches supra, en silence. Le
 * durcissement « un motif par destinataire » des notes de dev s'arrêtait à 2 destinataires sur 3.
 *
 * ⚠️ Le motif est ancré sur l'APPEL, pas sur le seul mot `kpiEpingle` : ce dernier apparaît
 * ailleurs dans le fichier (prop du composant, JSDoc), donc un test de simple présence serait vert
 * sur la faute exacte qu'il existe pour attraper.
 */
const PASSAGES_RACCOURCIS: ReadonlyArray<readonly [string, string]> = [
  ['src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx', 'useFicheTaxonComposeStatsOrder({'],
]

/** Nombre EXACT de passages `kpiEpingle={kpiEpingle}` attendus, fichier par fichier. */
const PASSAGES_ATTENDUS: Readonly<Record<string, number>> = {
  // Content : store (seed) + explorable.
  // ⚠️ Espèce : TROIS passages depuis la story `backlog-fiche-espece-perimetre-sous-especes` : le
  // store (seed), le relais `FicheEspeceCorps` (monté sous le store pour lire le périmètre) et, dans
  // le même fichier, l'explorable depuis ce relais. Retirer l'un des trois fait tomber le compte à 2.
  'src/components/fiche-taxon/FicheEspeceContent.tsx': 3,
  'src/components/fiche-taxon/FicheTaxonSupraContent.tsx': 2,
  // Explorable : chipset (sortie du KPI, AC7) + binding (gate de rendu, AC5).
  'src/components/fiche-taxon/FicheEspeceExplorable.tsx': 2,
  'src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx': 2,
}

describe('Placement du KPI — la chaîne SSR atteint les DEUX fiches, maillon par maillon', () => {
  it.each(PAGES)('%s résout la clé côté SERVEUR et la passe au client', (rel) => {
    const src = lire(rel)
    expect(
      src,
      `${rel} doit résoudre \`kpi_placement\` via \`resolveKpiPlacement\` — jamais lire la valeur ` +
        `brute : le résolveur est le seul juge d'un JSONB illisible.`,
    ).toContain("resolveKpiPlacement('fiche', adminConfig.kpi_placement)")
    expect(src).toContain('kpiPlacement={kpiPlacement}')
  })

  it.each(MAILLONS_PLACEMENT)('%s reçoit `kpiPlacement` ET le repasse', (rel) => {
    const src = lire(rel)
    expect(
      src,
      `${rel} ne transmet plus \`kpiPlacement\` : le réglage du tenant devient INERTE et la fiche ` +
        `retombe sur le statu quo (\`'flux'\`) sans qu'aucun test ne rougisse.`,
    ).toContain('kpiPlacement={kpiPlacement}')
    // Déclaration (type + destructuration) + passage : au moins trois mentions. Un fichier qui se
    // contente de déclarer la prop en aurait deux — c'est exactement la faute cherchée.
    const occurrences = (src.match(/\bkpiPlacement\b/g) ?? []).length
    expect(occurrences, `${rel} mentionne \`kpiPlacement\` sans le transmettre`).toBeGreaterThanOrEqual(3)
  })

  it.each(['src/components/fiche-taxon/FicheEspeceContent.tsx', 'src/components/fiche-taxon/FicheTaxonSupraContent.tsx'])(
    '%s évalue le PRÉDICAT UNIQUE (jamais une condition ré-inlinée)',
    (rel) => {
      const src = lire(rel)
      expect(
        src,
        `${rel} doit appeler \`ficheKpiEpingle(kpiPlacement, visuConfig, <rang>)\` : c'est le seul ` +
          `endroit qui tient à la fois le placement résolu, \`visuConfig\` et le rang. Une condition ` +
          `ré-inlinée (\`kpiPlacement === 'entete'\`) oublierait le gate de masquage admin (AC8) ; ` +
          `un appel à DEUX arguments oublierait le gate \`min_rang\` — muet, et divergent entre les ` +
          `deux jumeaux (espèce : rang null ⇒ no-op ; taxon : le seuil cesse d'être honoré).`,
      ).toMatch(/ficheKpiEpingle\(kpiPlacement, visuConfig, (null|rang)\)/)
      expect(src).not.toMatch(/kpiPlacement\s*===\s*'entete'/)
    },
  )

  it.each(DESTINATAIRES)('%s atteint CHACUN de ses destinataires', (rel, motifs) => {
    const src = lire(rel)
    for (const motif of motifs) {
      expect(
        src,
        `${rel} ne porte plus \`${motif}\` : le bandeau ne s'épingle plus, OU — pire — il ` +
          `s'épingle en restant compté dans la parité half/full de ses voisines (panne B, silencieuse).`,
      ).toContain(motif)
    }
  })

  it.each(PASSAGES_RACCOURCIS)(
    '%s passe le prédicat au hook de RECOMPOSITION (3ᵉ destinataire, propriété raccourcie)',
    (rel, appel) => {
      const src = lire(rel)
      const i = src.indexOf(appel)
      expect(i, `${rel} n'appelle plus \`${appel}\``).toBeGreaterThan(-1)
      // On lit le bloc d'arguments de CET appel, pas le fichier entier : `kpiEpingle` y figure
      // aussi comme prop et en JSDoc, un `toContain` global serait vert sur la mutation.
      const bloc = src.slice(i, src.indexOf('})', i))
      expect(
        bloc,
        `${rel} : \`${appel}\` ne reçoit plus \`kpiEpingle\`. La recomposition RÉINTRODUIT alors ` +
          `la clé dans \`statsOrder\` à l'arrivée des cubes, quelques centaines de ms après un seed ` +
          `qui l'en avait sortie — le bandeau réapparaît DANS la grille en plus d'être épinglé, ` +
          `uniquement sur les fiches supra, sans qu'aucun autre test ne rougisse (mesuré le 2026-09-02).`,
      ).toMatch(/\bkpiEpingle\b/)
    },
  )

  it.each(Object.entries(PASSAGES_ATTENDUS))(
    '%s passe le prédicat à SES DEUX destinataires (pas un seul)',
    (rel, attendu) => {
      const occurrences = (lire(rel).match(/kpiEpingle=\{kpiEpingle\}/g) ?? []).length
      expect(
        occurrences,
        `${rel} : ${occurrences} passage(s) de \`kpiEpingle\` au lieu de ${attendu}. Une moitié ` +
          `de câblage ne casse RIEN de visible — c'est exactement la faute que cette garde existe ` +
          `pour attraper (mutation mesurée le 2026-09-02).`,
      ).toBe(attendu)
    },
  )

  it('le store est SEEDÉ avec le prédicat (sinon le chipset et la parité gardent la clé)', () => {
    const provider = lire('src/store/FicheStoreProvider.tsx')
    expect(provider).toContain('seedFicheVisibilityAdmin(context, visuConfig ?? EMPTY_VISU_CONFIG, ordreFiche, rang, kpiEpingle)')
  })

  it('les DEUX bindings reçoivent le prédicat (point d’exclusion n°2, AC5)', () => {
    const espece = lire('src/components/fiche-taxon/FicheCrossFilterBinding.tsx')
    expect(espece, 'le binding espèce doit gater `FICHE_KPI_KEY` hors du `statsOrder` rendu').toContain('FICHE_KPI_KEY')
    expect(espece).toContain('gatedOutStatKeys')
    // Story `backlog-admin-31` (AC3) : le binding taxon DÉLÈGUE son gate à `ficheTaxonGatedOutKeys`
    // (la table des conditions de données y est lue). Le maillon se suit donc en deux temps : le
    // binding passe `kpiEpingle` à la fonction, et la fonction gate `FICHE_KPI_KEY`.
    const taxon = lire('src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx')
    expect(taxon).toContain('gatedOutStatKeys')
    expect(
      taxon.replace(/\s+/g, ' '),
      'le binding taxon doit passer `kpiEpingle` à `ficheTaxonGatedOutKeys`',
    ).toMatch(/ficheTaxonGatedOutKeys\([^;]*\bkpiEpingle\b/)
    const visibilite = lire('src/lib/visu/ficheVisibility.ts')
    const corps = visibilite.slice(visibilite.indexOf('export function ficheTaxonGatedOutKeys('))
    expect(corps.slice(0, corps.indexOf('\n}\n')), '`ficheTaxonGatedOutKeys` doit gater le KPI épinglé').toContain(
      'if (kpiEpingle) out.add(FICHE_KPI_KEY)',
    )
  })

  it('les DEUX explorables rendent le bandeau épinglé AVANT les contrôles (ordre du DOM, AC10)', () => {
    for (const rel of [
      'src/components/fiche-taxon/FicheEspeceExplorable.tsx',
      'src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx',
    ]) {
      const src = lire(rel)
      // Story `backlog-bandeau-5` : hors bandeau latéral, à sa place d'avant ; en bandeau latéral,
      // dans `sousLaTete`, que `MiseEnPageLaterale` rend avant les outils et avant la colonne qui
      // porte les contrôles : il les précède encore dans le DOM.
      const kpi = src.indexOf('{!bandeauLateral && renderKpiEpingle()}')
      const controls = src.indexOf('{renderControls()}')
      expect(kpi, `${rel} ne rend plus \`renderKpiEpingle()\``).toBeGreaterThan(-1)
      expect(
        kpi,
        `${rel} : le bandeau épinglé doit précéder \`renderControls()\` dans le JSX — l'ordre du ` +
          `DOM EST l'ordre de lecture (décision 8). Jamais de remontée visuelle par CSS.`,
      ).toBeLessThan(controls)
      expect(src).toMatch(/sousLaTete=\{<>\{bandeauLateral\.sousLaTete\}\{renderKpiEpingle\(\)\}<\/>\}/)
    }
  })
})
