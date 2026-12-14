// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-retour-fiche-monde-intrinseque` — AC8, garde STATIQUE de la
 * provenance écrite par les liens SORTANTS d'une fiche (S3 / D6).
 *
 * ⭐ **Le modèle est mono-niveau, et sa seule règle est : on écrit la page COURANTE.**
 * Chaque `?from=` doit défaire exactement le dernier saut. Propager le `?from=` REÇU
 * fait sortir la page courante de la chaîne : le visiteur ouvre le merle depuis
 * `/especes`, clique « Oiseaux », et son bouton retour ne connaît déjà plus le merle.
 *
 * ⚠️ **Cette faute ne fait AUCUN bruit.** Les liens restent valides, la navigation
 * fonctionne, aucun test de rendu ne rougit — seul le retour ment d'un cran de plus à
 * chaque saut. C'est pour ça que la garde est une analyse de SOURCE : ce qu'on
 * verrouille est « quelle EXPRESSION est passée », pas « quelle valeur est rendue ».
 * Un test de rendu qui monte le fil avec une prop fabriquée par le test lui-même est
 * structurellement aveugle au fait que le composant réel reçoive la mauvaise.
 *
 * ⚠️ Et l'E2E n'y suffit pas seul : `retour-multi-niveaux.spec.ts` couvre le parcours,
 * mais un seul parcours, sur une seule des deux chaînes de câblage.
 *
 * ⭐ **Les montages sont DÉCOUVERTS, jamais énumérés.** Une première version de cette
 * garde filtrait un tableau de deux fichiers codés en dur puis assertait `length === 2` :
 * un filtre sur deux éléments connus ne peut rendre que 0, 1 ou 2, donc un 3ᵉ montage
 * apparu ailleurs restait invisible — alors que le commentaire promettait qu'il serait
 * signalé. C'est exactement la « garde qui rassure sans mordre » que ce fichier dénonce.
 * Le périmètre est donc l'arborescence entière, patron de `ficheHrefCentralise.test.ts`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const SRC = path.resolve(__dirname, '../../..')
const RACINES = [path.join(SRC, 'components'), path.join(SRC, 'app')]

/** Tous les `.tsx`/`.ts` d'une arborescence, hors tests. */
function fichiers(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return e.name === '__tests__' ? [] : fichiers(p)
    return /\.tsx?$/.test(e.name) ? [p] : []
  })
}

const estCommentaire = (l: string) => /^\s*(\/?\*|\/\/|\{\/\*)/.test(l)
const codeDe = (src: string) => src.split('\n').filter((l) => !estCommentaire(l)).join('\n')

const SOURCES = RACINES.flatMap(fichiers).map((p) => ({
  rel: path.relative(path.dirname(SRC), p),
  code: codeDe(fs.readFileSync(p, 'utf8')),
}))

const FICHES = path.resolve(__dirname, '..')
const FIL = codeDe(fs.readFileSync(path.join(FICHES, 'sections/FilArianeTaxonomique.tsx'), 'utf8'))
const DESCENTE = codeDe(
  fs.readFileSync(path.join(FICHES, 'sections/FicheSousGroupesDescente.tsx'), 'utf8'),
)

/**
 * Tous les montages JSX d'un composant, où qu'ils soient. Non gourmand jusqu'au `/>`.
 * ⚠️ Classe `[\s\S]` et non `[^>]` : les montages réels sont multi-lignes et portent des
 * `>` internes ; une classe naïve ne les traverserait pas et le test passerait À VIDE.
 */
const montagesDe = (composant: string) => {
  const re = new RegExp(`<${composant}\\b[\\s\\S]*?/>`, 'g')
  return SOURCES.flatMap(({ rel, code }) => [...code.matchAll(re)].map((m) => ({ rel, jsx: m[0] })))
}

describe('AC8 — les liens sortants d’une fiche ne peuvent pas OMETTRE la provenance', () => {
  it('la garde balaie bien `src/components` et `src/app` (auto-contrôle)', () => {
    expect(SOURCES.length).toBeGreaterThan(100)
    expect(SOURCES.some((s) => s.rel.endsWith('FicheEspeceExplorable.tsx'))).toBe(true)
    expect(SOURCES.some((s) => s.rel.endsWith('FicheTaxonSupraExplorable.tsx'))).toBe(true)
  })

  it('⭐ `fromHref` est une prop REQUISE sur les DEUX générateurs de liens sortants', () => {
    // Avant : `fromHref?: string | null` — un appelant qui l'oubliait générait des
    // maillons sans `?from=`, et le contexte de retour mourait là, sans un mot.
    // La descente (sous-groupes) est le pendant DESCENDANT du fil : même faute
    // possible, même silence, donc même verrou. La laisser optionnelle, c'était
    // fermer une porte et laisser l'autre ouverte.
    for (const [nom, code] of [['fil d’Ariane', FIL], ['descente', DESCENTE]] as const) {
      expect(code, `${nom} : \`fromHref\` doit être requis`).toMatch(/^\s*fromHref:\s*string\s*$/m)
      expect(code, `${nom} : \`fromHref\` ne doit pas être optionnel`).not.toMatch(/fromHref\?\s*:/)
    }
  })

  it('le href des maillons passe par le helper de route, avec la provenance TOUJOURS jointe', () => {
    expect(FIL).toMatch(/taxonFicheHref\(\s*entry\.rang\s*,\s*entry\.cdRef!?\s*,\s*fromHref\s*\)/)
    expect(DESCENTE).toMatch(/taxonFicheHref\(\s*childRang\s*,\s*e\.cdRef\s*,\s*fromHref\s*\)/)
  })
})

describe('AC8 — tout montage écrit la page COURANTE, jamais la provenance reçue', () => {
  const MONTAGES_FIL = montagesDe('FilArianeTaxonomique')
  const MONTAGES_DESCENTE = montagesDe('FicheSousGroupesDescente')

  it('les montages sont bien découverts (non vacu)', () => {
    // ⚠️ Un compte, pas une liste figée : si un 3ᵉ montage apparaît, il entre ici tout
    // seul et subit les assertions ci-dessous. Le `toBeGreaterThanOrEqual` est
    // volontaire — la garde doit accueillir un montage neuf, pas l'interdire.
    expect(MONTAGES_FIL.length).toBeGreaterThanOrEqual(2)
    expect(MONTAGES_DESCENTE.length).toBeGreaterThanOrEqual(1)
    expect(MONTAGES_FIL.map((m) => m.rel).some((r) => r.endsWith('FicheEspeceExplorable.tsx'))).toBe(
      true,
    )
  })

  it('⛔ aucun montage ne repasse le `fromHref` REÇU, et tous passent la prop', () => {
    // `fromHref={fromHref}` sur un lien sortant = S3 en une ligne, silencieux.
    for (const { rel, jsx } of [...MONTAGES_FIL, ...MONTAGES_DESCENTE]) {
      expect(jsx, `${rel} : propage la provenance REÇUE au lieu de la page courante`).not.toMatch(
        /fromHref=\{\s*fromHref\s*\}/,
      )
      expect(jsx, `${rel} : \`fromHref\` non passé`).toMatch(/fromHref=\{/)
    }
  })

  it('⭐ fiche espèce — le fil reçoit `ficheCanonicalPath(\'espece\', cdRef)`', () => {
    const src = SOURCES.find((s) => s.rel.endsWith('FicheEspeceExplorable.tsx'))!
    expect(src.code).toMatch(/fromHref=\{\s*ficheCanonicalPath\(\s*'espece'\s*,\s*cdRef\s*\)\s*\}/)
  })

  it('⭐ fiche taxon supra — la provenance est dérivée du rang et du cd_ref de la PAGE', () => {
    // Chaîne : `FicheTaxonSupraContent` calcule `filFromHref` depuis SA propre identité,
    // la descend à l'Explorable, qui la passe au fil ET à la descente. Quatre maillons,
    // tous vérifiés : couper le premier laisserait le rendu normal et le retour faux.
    const content = SOURCES.find((s) => s.rel.endsWith('FicheTaxonSupraContent.tsx'))!
    const explorable = SOURCES.find((s) => s.rel.endsWith('FicheTaxonSupraExplorable.tsx'))!
    expect(content.code).toMatch(
      /const\s+filFromHref\s*=\s*ficheCanonicalPath\(\s*rang\s*,\s*cdRef\s*\)/,
    )
    expect(content.code).toMatch(/filFromHref=\{filFromHref\}/)
    expect(explorable.code).toMatch(/<FilArianeTaxonomique[\s\S]*?fromHref=\{filFromHref\}/)
    expect(explorable.code).toMatch(/<FicheSousGroupesDescente[\s\S]*?fromHref=\{filFromHref\}/)
  })
})
