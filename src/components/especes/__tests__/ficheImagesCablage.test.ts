// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde-fou EXÉCUTABLE du câblage « En images » (spec `spec-parite-carrousels-photos-cadre-fiche`).
 *
 * ┌──────────────────────────────────────────────────────────────────────────────────┐
 * │ La faute qu'on rend impossible est STRUCTURELLE, la garde l'est donc aussi.       │
 * └──────────────────────────────────────────────────────────────────────────────────┘
 *
 * Le défaut d'origine n'était pas un mauvais rendu : c'était **le même arbitrage écrit
 * deux fois**. `FicheEnQuelquesMotsDuo` (fiche) et `CadreTaxonInline` (cadre de l'arbre)
 * choisissaient chacun leur source photo — et les deux choix avaient divergé : la fiche
 * servait 10 espèces filles (`/enfants-media`), le cadre les photos de l'unique espèce
 * représentative (`/media`, `nb_obs DESC LIMIT 1`). Résultat en prod le 2026-08-03 :
 * Aphididae → cadre vide, Arthropodes → 5 photos d'un seul Vulcain. Rien ne signalait
 * l'écart : **chaque surface était cohérente avec elle-même.**
 *
 * ⚠️ **Pourquoi une garde STATIQUE et non un test de rendu.** Un test qui monterait les
 * deux surfaces et comparerait leur sortie serait **VERT** avec deux implémentations
 * jumelles-mais-séparées — c'est-à-dire précisément l'état d'où l'on vient, et l'état
 * vers lequel on retombe à la première retouche faite d'un seul côté. Ce qu'il faut
 * verrouiller n'est pas « les deux rendus se ressemblent aujourd'hui », c'est
 * « il n'existe qu'UN point de décision ». Seule une lecture des sites d'appel le dit.
 * Même famille que `storeAgnostic.test.ts` (18-20) et que les gardes d'import de
 * `landingFor` / `ZoomBoundsProvider`.
 *
 * Test PUR : lecture fichier + regex (`readFileSync`), aucun DOM, aucun mock.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'

const ROOT = process.cwd()

/** Surfaces de rendu fiche/cadre — le périmètre où la divergence a eu lieu et reviendrait. */
const SURFACE_DIRS = ['src/components/especes', 'src/components/fiche-taxon']

/**
 * Le SEUL fichier autorisé à appeler les hooks média et à connaître leurs routes.
 * Hors de lui, l'arbitrage n'existe pas — c'est tout l'objet de la garde.
 */
const ARBITRE = 'src/hooks/useFicheImages.ts'

/** Les deux surfaces qui DOIVENT consommer l'arbitre (garde positive, cf. plus bas). */
const CONSOMMATEURS = [
  'src/components/especes/CadreTaxonInline.tsx',
  'src/components/especes/FicheEnQuelquesMotsDuo.tsx',
]

/**
 * Interdits dans les surfaces de rendu.
 *
 * ⚠️ On vise **l'APPEL** (`useTaxonMedia(`), pas le module : `CadreTaxonInline` importe
 * légitimement `type MediaTarget` depuis `@/hooks/useTaxonMedia`. Un type ne décide de
 * rien ; un appel, si. Interdire le chemin d'import ferait rougir du code sain et
 * pousserait à contourner la garde plutôt qu'à la respecter.
 */
const INTERDITS: Array<{ label: string; re: RegExp }> = [
  { label: 'appel direct à useTaxonMedia(', re: /\buseTaxonMedia\s*\(/ },
  { label: 'appel direct à useEnfantsMedia(', re: /\buseEnfantsMedia\s*\(/ },
  { label: "URL de la route enfants-media en dur", re: /enfants-media/ },
  { label: "URL d'une route media en dur", re: /['"`][^'"`]*\/media['"`]/ },
]

/** Fichiers `.ts`/`.tsx` d'un répertoire, récursif, hors `__tests__`. */
function sourcesDe(dir: string): string[] {
  const abs = join(ROOT, dir)
  const out: string[] = []
  for (const entree of readdirSync(abs)) {
    if (entree === '__tests__') continue
    const rel = `${dir}/${entree}`
    if (statSync(join(ROOT, rel)).isDirectory()) {
      out.push(...sourcesDe(rel))
    } else if (/\.tsx?$/.test(entree)) {
      out.push(rel)
    }
  }
  return out
}

const surfaces = SURFACE_DIRS.flatMap(sourcesDe)

describe('câblage « En images » — un seul point de décision', () => {
  it('sanity : les surfaces scannées existent et incluent les deux consommateurs', () => {
    expect(surfaces.length).toBeGreaterThan(10)
    for (const f of CONSOMMATEURS) expect(surfaces).toContain(f)
  })

  it.each(surfaces)('%s n\'arbitre pas sa propre source photo', (fichier) => {
    const src = readFileSync(join(ROOT, fichier), 'utf8')
    for (const { label, re } of INTERDITS) {
      expect(
        re.test(src),
        `${fichier} ne doit PAS contenir ${label} — l'arbitrage vit dans ${ARBITRE}`,
      ).toBe(false)
    }
  })

  it('⭐ garde POSITIVE : les deux surfaces consomment bien useFicheImages', () => {
    // Sans elle, la garde ci-dessus resterait verte si quelqu'un supprimait purement et
    // simplement la moitié photo d'une surface — « aucun interdit » n'est pas « bien câblé ».
    for (const f of CONSOMMATEURS) {
      const src = readFileSync(join(ROOT, f), 'utf8')
      expect(src, `${f} doit consommer useFicheImages`).toMatch(/\buseFicheImages\s*\(/)
    }
  })

  it('⭐ l\'arbitre, lui, connaît bien les DEUX grains', () => {
    // Contre-épreuve : si l'arbitre cessait d'appeler l'un des deux hooks, la garde
    // négative resterait verte alors qu'un grain ne serait plus servi du tout.
    const src = readFileSync(join(ROOT, ARBITRE), 'utf8')
    expect(src).toMatch(/\buseEnfantsMedia\s*\(/)
    expect(src).toMatch(/\buseTaxonMedia\s*\(/)
  })
})
