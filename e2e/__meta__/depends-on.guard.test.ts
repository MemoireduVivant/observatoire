// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Sentinelle anti-orphelinage `@depends-on` (Story backlog-realign-tree-e2e, T4 / AC7 / D9).
 *
 * ── Pourquoi ? ───────────────────────────────────────────────────────────────
 * Les specs E2E `/especes` ciblent des MARQUEURS DOM précis du composant
 * `TreeTaxonomique.tsx` (`data-testid="node.<uid>"` pour l'adressabilité, `data-lineage`
 * pour la lignée). Quand prep-postepic10-2/3 a basculé l'arbre en focus-map, ces specs
 * se sont ré-orphelinées EN SILENCE (clics de nœuds plus rendus → timeout) — un rouge CI
 * qui a survécu plusieurs stories faute de branch protection (dépôt privé sans la feature)
 * et faute de reviewer tiers (dev solo). Ce test est le filet de remplacement : il vit
 * dans `npm run test` (Vitest), donc le dev se réveille LUI-MÊME à la prochaine exécution.
 *
 * ── Ce qu'il surveille ───────────────────────────────────────────────────────
 * Pour chaque spec portant un en-tête `@depends-on <fichier>`, on recalcule une EMPREINTE
 * MINIMALE des marqueurs que ses locators ciblent dans le fichier dépendu, et on la compare
 * au contrat figé (`lineage-contract.json`). L'empreinte est volontairement étroite : des
 * regex sur la SYNTAXE d'attribut (pas la simple mention en commentaire → pas de faux
 * négatif), et SURTOUT pas le hash du fichier entier (→ pas de faux positif = mort par
 * lassitude). Elle ne rougit donc QUE si un marqueur ciblé disparaît/change — pas sur une
 * édition sans rapport.
 *
 * En cas d'échec : message NARRATIF (français) qui dit quoi faire — re-toucher la spec
 * (vérifier que le drill-escalier + data-lineage fonctionnent, puis régénérer le contrat)
 * OU la tombstone (`test.fixme` + note). Jamais régénérer le contrat sans specs vertes.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url)) // e2e/__meta__
const SPECS_DIR = join(HERE, '..', 'fiches-especes')
const REPO_ROOT = join(HERE, '..', '..')
const CONTRACT_PATH = join(HERE, 'lineage-contract.json')

// Marqueurs SURVEILLÉS = exactement ce que les locators des specs ciblent dans le DOM.
// Regex calibrées sur la SYNTAXE d'attribut JSX (et non la mention en commentaire, qui
// utilise `data-testid="node."` ou `` `data-lineage` ``) → pas de faux négatif.
const WATCHED_MARKERS: { key: string; re: RegExp; human: string }[] = [
  {
    key: 'node-testid',
    re: /data-testid=\{`node\./,
    human: 'data-testid="node.<uid>" (adressabilité des nœuds Nivo — focusTreeNode/treeNode)',
  },
  {
    key: 'data-lineage',
    re: /data-lineage=\{/,
    human: 'data-lineage={…} (illumination de la lignée — invariants I4/I5)',
  },
  // ── Marqueurs du duo « En quelques mots » scindé (Epic 16, story 16-10) ───────
  // Mêmes raisons que ci-dessus : les specs `en-quelques-mots` / `enrichissement-
  // etats-degrades` ciblent ces marqueurs DOM ; s'ils disparaissent en silence, les
  // parcours nominaux/dégradés se ré-orphelinent. Regex sur la SYNTAXE d'attribut.
  // Depuis 16-10 le bloc unique est scindé en 2 stats demi-écran (FicheEnQuelquesMotsDuo) :
  // chacune porte son `data-section-key` ; il n'y a plus de `data-line`.
  {
    key: 'eqm-repartition-section',
    re: /data-section-key="repartition-monde"/,
    human: 'data-section-key="repartition-monde" (carte demi-écran — FicheEnQuelquesMotsDuo)',
  },
  {
    key: 'eqm-galerie-section',
    re: /data-section-key="galerie-photos"/,
    human: 'data-section-key="galerie-photos" (galerie demi-écran — FicheEnQuelquesMotsDuo)',
  },
  {
    key: 'repartition-map-testid',
    re: /data-testid="repartition-monde-map"/,
    human: 'data-testid="repartition-monde-map" (carte héros — RepartitionMondeMap)',
  },
  {
    key: 'carousel-nav',
    re: /aria-label="Photo suivante"/,
    human: 'aria-label="Photo suivante" (nav carrousel clavier/souris — PhotoCarousel)',
  },
  {
    key: 'sans-photo-label',
    re: /Aucune photo disponible pour ce taxon/,
    human: 'aria-label état sans-photo digne (D8 runtime — PhotoCarousel)',
  },
  // ── Marqueurs des fiches EXPLORABLES (Epic 15, specs 15-11) ───────────────────
  // Les specs `cross-filtering` / `donnees-limitees-dynamique` ciblent ces marqueurs
  // DOM (charts cross-filtrables CS1 + états dérivés CS4). Mêmes raisons : s'ils
  // disparaissent en silence, les parcours se ré-orphelinent. Regex sur l'attribut JSX.
  {
    key: 'pheno-aria',
    re: /ariaLabel="Phénologie mensuelle des observations"/,
    human: 'ariaLabel="Phénologie mensuelle des observations" (barre mois cliquable — EspecePhenoMois)',
  },
  {
    key: 'top-aria',
    re: /ariaLabel="Classement des territoires les plus observés"/,
    human: 'ariaLabel="Classement des territoires les plus observés" (top re-dérivé CS1 — TopTerritoiresBar)',
  },
  {
    key: 'fiche-etat-vide',
    re: /data-testid="fiche-etat-vide"/,
    human: 'data-testid="fiche-etat-vide" (état vide digne — FicheEtatVide)',
  },
  {
    key: 'fiche-filtres',
    re: /data-testid="fiche-filtres"/,
    human: 'data-testid="fiche-filtres" (zone filtres — FicheFiltres)',
  },
  {
    key: 'fiche-trop-large',
    re: /data-testid="fiche-trop-large"/,
    human: 'data-testid="fiche-trop-large" (message taxon géant AC4bis — FicheTropLargeNotice)',
  },
]

interface Contract {
  files: Record<string, Record<string, boolean>>
}

/** Empreinte (présence de chaque marqueur surveillé) d'un fichier dépendu. */
function fingerprint(relPath: string, dependents: string[]): Record<string, boolean> {
  let src: string
  try {
    src = readFileSync(join(REPO_ROOT, relPath), 'utf8')
  } catch {
    // Le déplacement/renommage du fichier dépendu est le refactor le PLUS probable :
    // il doit rougir narrativement (AC7), jamais en ENOENT opaque pré-message.
    throw new Error(
      `🚨 Le fichier dépendu « ${relPath} » est INTROUVABLE (déplacé ou supprimé ?). ` +
        `La/les spec(s) [${dependents.join(', ')}] le ciblent via @depends-on et vont se ` +
        `ré-orpheliner SILENCIEUSEMENT. → Corrige le chemin @depends-on dans ces specs (puis ` +
        `relance-les vertes et régénère e2e/__meta__/lineage-contract.json), SOIT tombstone-les.`,
    )
  }
  const fp: Record<string, boolean> = {}
  for (const m of WATCHED_MARKERS) fp[m.key] = m.re.test(src)
  return fp
}

interface SpecHeader {
  name: string
  story?: string
  invariant?: string
  dependsOn: string[]
}

/** Parse l'en-tête JSDoc (4 premiers Ko) d'une spec : @story / @depends-on / @invariant. */
function parseHeader(absSpec: string): SpecHeader {
  const head = readFileSync(absSpec, 'utf8').slice(0, 4000)
  return {
    name: absSpec.slice(REPO_ROOT.length + 1),
    story: head.match(/@story\s+(\S+)/)?.[1],
    invariant: head.match(/@invariant\s+(.+)/)?.[1]?.trim(),
    dependsOn: [...head.matchAll(/@depends-on\s+(\S+)/g)].map((m) => m[1]),
  }
}

const contract: Contract = JSON.parse(readFileSync(CONTRACT_PATH, 'utf8'))

const specHeaders = readdirSync(SPECS_DIR)
  .filter((f) => f.endsWith('.spec.ts'))
  .map((f) => parseHeader(join(SPECS_DIR, f)))
  .filter((h) => h.dependsOn.length > 0)

describe('sentinelle @depends-on — anti-orphelinage des specs E2E (backlog-realign-tree-e2e, AC7/D9)', () => {
  it('au moins une spec porte un en-tête @depends-on surveillé', () => {
    expect(
      specHeaders.length,
      'Aucune spec `e2e/fiches-especes/*.spec.ts` ne porte d\'en-tête `@depends-on` — la sentinelle ne surveille plus rien. Pose les en-têtes @story/@depends-on/@invariant (cf. e2e/README.md).',
    ).toBeGreaterThan(0)
  })

  it.each(specHeaders.map((h) => [h.name, h] as const))(
    'la spec %s déclare un en-tête complet (@story + @depends-on + @invariant)',
    (_name, h) => {
      expect(h.story, `${h.name} : en-tête \`@story\` manquant.`).toBeTruthy()
      expect(h.invariant, `${h.name} : en-tête \`@invariant\` manquant.`).toBeTruthy()
      expect(h.dependsOn.length, `${h.name} : aucun \`@depends-on\`.`).toBeGreaterThan(0)
    },
  )

  // Cœur du verrou : l'empreinte surveillée des fichiers dépendus == le contrat figé.
  const watchedFiles = [...new Set(specHeaders.flatMap((h) => h.dependsOn))]

  it.each(watchedFiles.map((f) => [f] as const))(
    'l\'empreinte surveillée de %s correspond au contrat figé (lineage-contract.json)',
    (relPath) => {
      const dependents = specHeaders
        .filter((h) => h.dependsOn.includes(relPath))
        .map((h) => h.name)
      const expected = contract.files[relPath]

      expect(
        expected,
        `Dépendance « ${relPath} » non figée dans e2e/__meta__/lineage-contract.json. ` +
          `Les specs [${dependents.join(', ')}] en dépendent (@depends-on) mais aucun snapshot ne la garde. ` +
          `→ Ajoute son empreinte au contrat (relance d'abord ces specs vertes).`,
      ).toBeTruthy()

      const actual = fingerprint(relPath, dependents)

      for (const m of WATCHED_MARKERS) {
        if (expected[m.key] !== actual[m.key]) {
          throw new Error(
            `🚨 ${relPath} a changé sa signature surveillée : le marqueur « ${m.human} » ` +
              `${actual[m.key] ? 'est RÉAPPARU' : 'a DISPARU'} (contrat=${expected[m.key]}, réel=${actual[m.key]}). ` +
              `La/les spec(s) [${dependents.join(', ')}] en dépendent (@depends-on) et risquent de se ` +
              `ré-orpheliner SILENCIEUSEMENT (le mécanisme exact qu'on referme). → SOIT re-touche ces specs ` +
              `(vérifie que le drill-escalier focus-map + data-lineage fonctionnent encore, relance-les vertes), ` +
              `PUIS régénère e2e/__meta__/lineage-contract.json ; SOIT tombstone-les (test.fixme + note de story). ` +
              `Ne régénère JAMAIS le contrat sans avoir relancé les specs vertes.`,
          )
        }
      }
    },
  )
})
