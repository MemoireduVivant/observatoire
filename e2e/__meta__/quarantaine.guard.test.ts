// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de la quarantaine E2E (story `backlog-ci-e2e-suite-verte`, AC3).
 *
 * ── Pourquoi ? ───────────────────────────────────────────────────────────────
 * Une quarantaine est un `test.fixme` : Playwright le compte « skipped » et la CI reste verte.
 * C'est exactement ce qui la rend dangereuse : un `fixme` posé sans motif, ou un `test.skip`
 * déclaratif, retire une preuve de la CI sans un rouge et sans une trace. La décision « cliquet
 * d'abord » du 2026-10-04 n'a de sens que si la quarantaine reste VISIBLE, MOTIVÉE et DÉCROISSANTE.
 *
 * ── Ce qu'il surveille (4 rideaux, chacun strictement à zéro violation) ──────
 *   Q1 · toute référence `.fixme` de `e2e/**` porte une grappe `QUARANTAINE.<nom>` connue
 *        (`e2e/helpers/quarantaine.ts`) : motif et story de reprise voyagent avec le test.
 *   Q2 · aucun `test.skip('titre', …)` ni `test.describe.skip(` déclaratif : un skip sans
 *        condition est une quarantaine muette. Les `test.skip(condition, 'raison')` posés DANS un
 *        corps (garde d'accès, bypass absent) ne sont pas visés : ils décident à l'exécution.
 *   Q3 · chaque story de reprise nommée par une grappe existe : vérifié à côté des stories,
 *        par une garde qui ne part pas avec le dépôt public.
 *   Q4 · le nombre de sites `fixme` vaut EXACTEMENT `PLAFOND_QUARANTAINE` : en ajouter un exige
 *        de relever le plafond (geste visible en revue), en réparer un exige de le baisser (le
 *        cliquet ne se desserre pas en silence).
 *
 * ⛔ Les sources sont d'abord débarrassées de leurs COMMENTAIRES (`stripComments`) : sans ça, le
 *    `test.fixme('titre', { annotation: QUARANTAINE.x }, …)` cité en exemple dans un commentaire
 *    satisferait Q1 et fausserait Q4.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripComments } from '@/test/stripComments'
import { QUARANTAINE } from '../helpers/quarantaine'

const HERE = dirname(fileURLToPath(import.meta.url)) // e2e/__meta__
const E2E_ROOT = join(HERE, '..')
const REPO_ROOT = join(E2E_ROOT, '..')

/**
 * Nombre EXACT de sites `fixme` en quarantaine. Posé le 2026-10-04 par la story
 * `backlog-ci-e2e-suite-verte` : 122 sites pour 129 tests (une déclaration en boucle compte une
 * fois), répartis en 5 grappes. Décompte par grappe en TESTS : `previewInerte` 28, `fichesDerive` 73,
 * `a11y` 5, `soft404` 8, `mobileGeometrie` 15 (total 129) ; en SITES `fixme` (une boucle compte
 * une fois), `soft404` 6 et `mobileGeometrie` 10. Chaque story de reprise le BAISSE.
 *
 * 2026-10-05, story `backlog-e2e-reprise-1-preview-inerte` : 122 → 95. La grappe `previewInerte`
 * est vidée et retirée, ses 27 tests rendus tournant sur un serveur bac à sable
 * (`playwright.preview.config.ts`, `beta-on`). Son 28ᵉ, `partage-scroll-14-9` « AC4 375 px »,
 * avait une autre cause et passe à `mobileGeometrie` (16 tests, 11 sites).
 *
 * 2026-10-05, story `backlog-e2e-reprise-2-fiches` : 95 → 25. La grappe `fichesDerive` est vidée et
 * retirée : 70 de ses 73 tests sont rendus (specs périmées ou défectueuses, une par une), les 3
 * derniers sont des scans axe que le produit fait rougir (`color-contrast` du bouton « Infos » des
 * cartes) et passent à `a11y` (8 tests, 8 sites).
 *
 * 2026-10-05, story `backlog-e2e-reprise-3-a11y-axe` : 25 → 17. La grappe `a11y` est vidée et
 * retirée, ses 8 tests rendus : deux défauts produit corrigés (`text-white/80` du bouton « Infos »,
 * `aria-sort` sur le bouton de tri de l'arbre), deux défauts de spec (scan pris pendant l'entrée
 * `fade-in-up`, fiche espèce auditée sur sa page d'erreur faute de bypass).
 *
 * 2026-10-05, story `backlog-e2e-reprise-4-faux-404` : 17 → 11. La grappe `soft404` est vidée et
 * retirée, ses 8 tests rendus (6 sites) : défaut produit, un `layout.tsx` par route tranche la garde
 * des mondes et le format de l'identifiant au-dessus du `<Suspense>` de `loading.tsx`.
 *
 * 2026-10-05, story `backlog-e2e-reprise-5-mobile-responsive` : 11 → 0. La grappe `mobileGeometrie`
 * est vidée et retirée, ses 16 tests rendus. Aucune régression produit : des mocks qui ne
 * servaient plus la bonne URL (`/media/`, `/enfants-media/`, `/journalier/`), des témoins choisis
 * sur un serveur AVEC base, deux preuves sur un serveur où la modale de partage n'existe pas
 * (déplacées vers `e2e/preview/` et `e2e/beta-on/`), un seuil dérivé de la mauvaise surface, et
 * des parcours vieillis par l'Epic 28 (feuilles, sous-feuilles). La quarantaine est VIDE.
 */
const PLAFOND_QUARANTAINE = 0

/** Fichiers `.ts` de `e2e/`, hors `__meta__` (tests Vitest) et hors le module de quarantaine. */
function fichiersE2e(dir: string): string[] {
  const out: string[] = []
  for (const nom of readdirSync(dir)) {
    const chemin = join(dir, nom)
    if (statSync(chemin).isDirectory()) {
      if (nom === '__meta__' || nom === 'node_modules') continue
      out.push(...fichiersE2e(chemin))
    } else if (/\.[cm]?[jt]sx?$/.test(nom) && !chemin.endsWith(join('helpers', 'quarantaine.ts'))) {
      out.push(chemin)
    }
  }
  return out
}

export interface SiteFixme {
  readonly ligne: number
  readonly grappe: string | null
}

/**
 * Q1 — chaque référence `.fixme` et la grappe qu'elle cite, lue jusqu'au corps du test (`=>` ou
 * `function`) : c'est là que vit l'annotation de la forme déclarative.
 * ⚠️ Toute RÉFÉRENCE, pas seulement l'appel `.fixme(` : une quarantaine conditionnelle s'écrit
 *    `const declarer = cond ? test.fixme : test`, sans parenthèse, et échappait au premier motif
 *    (mesuré le 2026-10-04 sur `accumulation-observations.spec.ts`).
 */
export function sitesFixme(source: string): SiteFixme[] {
  const net = stripComments(source)
  const sites: SiteFixme[] = []
  for (const m of net.matchAll(/\.fixme\b/g)) {
    const debut = m.index ?? 0
    const suite = net.slice(debut)
    const finArgs = suite.search(/=>|\bfunction\b/)
    const args = finArgs === -1 ? suite.slice(0, 400) : suite.slice(0, finArgs)
    const g = args.match(/\bQUARANTAINE\.([A-Za-z0-9_]+)/)
    sites.push({ ligne: net.slice(0, debut).split('\n').length, grappe: g ? g[1] : null })
  }
  return sites
}

/** Q2 — lignes portant un skip DÉCLARATIF (titre littéral, ou `describe.skip`). */
export function skipsDeclaratifs(source: string): number[] {
  const net = stripComments(source)
  const lignes: number[] = []
  for (const m of net.matchAll(/\b(?:test|it)(\.describe)?\.skip\s*\(\s*(['"`])?/g)) {
    const estDescribe = Boolean(m[1])
    const titreLitteral = Boolean(m[2])
    if (estDescribe || titreLitteral) {
      lignes.push(net.slice(0, m.index ?? 0).split('\n').length)
    }
  }
  return lignes
}

const FICHIERS = fichiersE2e(E2E_ROOT).map((chemin) => ({
  rel: relative(REPO_ROOT, chemin),
  src: readFileSync(chemin, 'utf8'),
}))
const GRAPPES_CONNUES = new Set(Object.keys(QUARANTAINE))

describe('Q1 — toute quarantaine est motivée', () => {
  it('chaque référence `.fixme` de e2e/ cite une grappe `QUARANTAINE.<nom>` connue', () => {
    const fautifs = FICHIERS.flatMap(({ rel, src }) =>
      sitesFixme(src)
        .filter((s) => s.grappe === null || !GRAPPES_CONNUES.has(s.grappe))
        .map((s) => `${rel}:${s.ligne} (${s.grappe ?? 'aucune grappe'})`),
    )
    expect(
      fautifs,
      `\`fixme\` sans grappe connue :\n  ${fautifs.join('\n  ')}\n` +
        'Un `fixme` muet retire un test de la CI sans dire pourquoi ni quand il revient. ' +
        '→ Forme attendue : `test.fixme(titre, { annotation: QUARANTAINE.<grappe> }, corps)`, ' +
        'grappes dans e2e/helpers/quarantaine.ts. Si aucune ne convient, en créer une AVEC sa story.',
    ).toEqual([])
  })
})

describe('Q5 — aucune grappe orpheline', () => {
  it('chaque grappe de QUARANTAINE est portée par au moins un `fixme`', () => {
    const utilisees = new Set(FICHIERS.flatMap(({ src }) => sitesFixme(src).map((s) => s.grappe)))
    const orphelines = [...GRAPPES_CONNUES].filter((g) => !utilisees.has(g))
    expect(
      orphelines,
      `Grappes sans aucun \`fixme\` : ${orphelines.join(', ')}. Reprise terminée ? Retirer la grappe de e2e/helpers/quarantaine.ts.`,
    ).toEqual([])
  })
})

describe('Q2 — aucun skip déclaratif', () => {
  it('aucun `test.skip(\'titre\', …)` ni `test.describe.skip(` dans e2e/', () => {
    const fautifs = FICHIERS.flatMap(({ rel, src }) =>
      skipsDeclaratifs(src).map((l) => `${rel}:${l}`),
    )
    expect(
      fautifs,
      `Skip(s) déclaratif(s) :\n  ${fautifs.join('\n  ')}\n` +
        'Un skip sans condition est une quarantaine qui ne dit pas son nom : Playwright le compte ' +
        '« skipped », la CI reste verte, et la garde de quarantaine ne le voit pas. → Passe par ' +
        '`test.fixme(titre, { annotation: QUARANTAINE.<grappe> }, corps)`.',
    ).toEqual([])
  })
})

describe('Q4 — le cliquet de quarantaine', () => {
  it('le nombre de sites `fixme` vaut exactement `PLAFOND_QUARANTAINE`', () => {
    const total = FICHIERS.reduce((n, { src }) => n + sitesFixme(src).length, 0)
    expect(
      total,
      total > PLAFOND_QUARANTAINE
        ? `${total} sites \`fixme\` pour un plafond de ${PLAFOND_QUARANTAINE} : la quarantaine ` +
            'GRANDIT. Mettre un test rouge en quarantaine est une décision, pas un réflexe : la ' +
            'réparer d’abord, sinon relever le plafond ici, avec la raison dans le commit.'
        : `${total} sites \`fixme\` pour un plafond de ${PLAFOND_QUARANTAINE} : bravo, la ` +
            'quarantaine a diminué. → BAISSE `PLAFOND_QUARANTAINE` à ce nombre, pour que le ' +
            'cliquet ne puisse pas se desserrer en silence.',
    ).toBe(PLAFOND_QUARANTAINE)
  })
})

describe('anti-tautologie — les détecteurs mordent sur la panne réelle', () => {
  it('Q1 voit un `fixme` sans grappe, même quand un commentaire en cite une', () => {
    const src = [
      "// test.fixme('x', { annotation: QUARANTAINE.soft404 }, async () => {})",
      "test.fixme('muet', async ({ page }) => {})",
      "test.fixme('motivé', { annotation: QUARANTAINE.soft404 }, async ({ page }) => {})",
    ].join('\n')
    expect(sitesFixme(src)).toEqual([
      { ligne: 2, grappe: null },
      { ligne: 3, grappe: 'soft404' },
    ])
  })

  it('Q1 lit la grappe sur un appel écrit sur plusieurs lignes', () => {
    const src = "test.fixme(\n  'titre',\n  { annotation: QUARANTAINE.soft404 },\n  async () => {},\n)"
    expect(sitesFixme(src)).toEqual([{ ligne: 1, grappe: 'soft404' }])
  })

  it('Q1 voit une quarantaine CONDITIONNELLE, référencée sans être appelée', () => {
    const muette = "const declarer = mobile ? test.fixme : test\ndeclarer('t', async () => {})"
    const motivee =
      "const declarer = mobile ? test.fixme : test\n" +
      "declarer('t', { annotation: mobile ? QUARANTAINE.mobileGeometrie : [] }, async () => {})"
    expect(sitesFixme(muette)).toEqual([{ ligne: 1, grappe: null }])
    expect(sitesFixme(motivee)).toEqual([{ ligne: 1, grappe: 'mobileGeometrie' }])
  })

  it('Q2 voit les skips déclaratifs et laisse passer les skips conditionnels', () => {
    const src = [
      "test.skip('déclaratif', async () => {})",
      "test.describe.skip('bloc', () => {})",
      "test.skip(true, 'garde d’accès active')",
      "test.skip(process.env.X !== '1', 'exige X')",
    ].join('\n')
    expect(skipsDeclaratifs(src)).toEqual([1, 2])
  })

  it('les fichiers RÉELS sont bien lus (sinon les rideaux passeraient à vide)', () => {
    expect(FICHIERS.length).toBeGreaterThan(100)
    // ⚠️ Plus d'exigence « au moins une grappe » (retirée le 2026-10-05) : une quarantaine VIDE
    // est l'état visé, pas une panne de lecture. Q1, Q5 et Q4 restent mordants à vide : un
    // `fixme` neuf sans grappe rougit Q1, et Q4 le compte contre un plafond de 0.
  })
})
