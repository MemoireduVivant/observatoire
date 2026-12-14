// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-1.6 (V4) — **AC6, les cinq routes lourdes ne rendent plus le vide pendant l'attente**,
 * inversée par backlog-chargement-fiche-ecran-unique (AC1, AC2, AC4) : un seul écran, `FicheLoadingScreen`.
 *
 * ## L'attente a DEUX trous séquentiels, et un `loading.tsx` n'en couvre qu'un
 *
 * Les cinq routes lourdes passent toutes par le même patron :
 * `dynamic(() => import('./XPageClient'), { ssr: false, loading: () => null })`.
 *
 * - **Trou n°1 — l'attente du Server Component** (`async`, accès `pool`). C'est le SEUL que
 *   `loading.tsx` couvre.
 * - **Trou n°2 — le chargement du chunk client, puis le `fetch` client.** Pendant celui-ci,
 *   `loading: () => null` rend **littéralement rien**, et le `loading.tsx` est déjà démonté.
 *
 * ⚠️ **Les deux leviers sont indépendants et il faut les deux.** Avec les 15,7 s mesurées à
 * froid sur téléphone, c'est le trou n°2 qui **EST** l'expérience mobile : poser un
 * `loading.tsx` seul déplacerait la page blanche sans la fermer, tout en donnant l'impression
 * que le sujet est traité. C'est pourquoi ce fichier asserte les deux moitiés ENSEMBLE, route
 * par route — un test qui n'en vérifierait qu'une serait vert sur un produit encore blanc.
 *
 * ## Story backlog-chargement-fiche-ecran-unique : pourquoi le squelette a été retiré
 *
 * 28-1.6 avait posé `ZoneSkeleton` dans les deux trous (justification : « il tient la hauteur
 * finale, le contenu ne saute pas au montage »). Mais ces squelettes étaient **suivis par
 * l'écran bloquant `FicheLoadingScreen` du client, pas par le contenu** : la promesse de
 * hauteur n'était tenue sur aucune fiche, et la pulsation repartait de zéro à chaque
 * remontage (clignotement). Les deux trous rendent désormais `<FicheLoadingScreen />` sans
 * sous-titre (sa ligne reste réservée). **Ce qui est conservé de 28-1.6, sans exception :
 * jamais de page blanche.**
 *
 * ⛔ **Aucune classe de hauteur construite par TEMPLATE** (garde-fou Oxide, `chartHeights.ts`) :
 * une classe `` `h-[${n}px]` `` n'est jamais générée, la boîte s'effondre, et JSDOM ne le voit
 * pas.
 *
 * ⚠️ `ZoneSkeleton` n'est PAS supprimé : `FicheTaxonSupraExplorable` le consomme encore, et
 * c'est un vrai squelette (remplacé directement par le contenu qu'il dessine).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const APP = path.join(__dirname, '..')
const lire = (rel: string) => fs.readFileSync(path.join(APP, rel), 'utf8')
const code = (rel: string) => stripComments(lire(rel))
const existe = (rel: string) => fs.existsSync(path.join(APP, rel))

/** Les CINQ routes lourdes — celles dont le client est chargé en `ssr: false`. */
const ROUTES_LOURDES: ReadonlyArray<{ dossier: string; loader: string; libelle: string }> = [
  { dossier: 'especes', loader: 'especes/EspecesPageClientLoader.tsx', libelle: 'accueil du monde Espèces' },
  { dossier: 'espece/[cd_ref]', loader: 'espece/[cd_ref]/EspecePageClientLoader.tsx', libelle: 'fiche espèce' },
  { dossier: 'taxon/[rang]/[id]', loader: 'taxon/[rang]/[id]/TaxonPageClientLoader.tsx', libelle: 'fiche taxon supra' },
  { dossier: 'territoire/[type]/[code]', loader: 'territoire/[type]/[code]/TerritoirePageClientLoader.tsx', libelle: 'fiche territoire' },
  {
    dossier: 'territoire/[type]/[code]/comparaison',
    loader: 'territoire/[type]/[code]/comparaison/TerritoireComparisonClientLoader.tsx',
    libelle: 'comparaison de territoires',
  },
]

/** Forme PURE : écarts d'un fichier d'attente à « un seul écran ». Même fonction pour disque et témoin. */
function rendEcranUnique(src: string): string[] {
  const ecarts: string[] = []
  if (!/import\s*\{\s*FicheLoadingScreen\s*\}\s*from '@\/components\/fiche-taxon\/FicheLoadingScreen'/.test(src)) {
    ecarts.push('import de FicheLoadingScreen manquant')
  }
  if (!/<FicheLoadingScreen\b/.test(src)) ecarts.push('<FicheLoadingScreen absent')
  // AC2 + non-objectif « pas de sous-titre en A ni en B » + T3 « aucun wrapper » : l'écran est
  // rendu NU, directement par le `return` du `loading.tsx` ou par la flèche du `loading:`.
  else if (!/(?:return|loading:\s*\(\)\s*=>)\s*\(?\s*<FicheLoadingScreen\s*\/>/.test(src)) {
    ecarts.push('FicheLoadingScreen rendu avec des props ou dans un wrapper')
  }
  if (/\bZoneSkeleton\b/.test(src)) ecarts.push('ZoneSkeleton présent')
  return ecarts
}

/** Forme PURE : le `if (isLoading)` pleine page de la comparaison rend l'écran unique (AC4). */
const comparaisonRendEcranUnique = (src: string) =>
  /if \(isLoading\) \{\s*return \(?\s*<FicheLoadingScreen \/>/.test(src)

describe('28-1.6 / AC6 — trou n°1 : chaque route lourde a son `loading.tsx`', () => {
  it.each(ROUTES_LOURDES)('$libelle', ({ dossier }) => {
    expect(existe(`${dossier}/loading.tsx`), `${dossier}/loading.tsx manquant`).toBe(true)
  })

  it.each(ROUTES_LOURDES)('$libelle — il rend `FicheLoadingScreen`, jamais `ZoneSkeleton`', ({ dossier }) => {
    expect(rendEcranUnique(code(`${dossier}/loading.tsx`))).toEqual([])
  })
})

describe('28-1.6 / AC6 — trou n°2 : plus aucun `loading: () => null`', () => {
  it.each(ROUTES_LOURDES)('$libelle', ({ loader }) => {
    const src = code(loader)
    // ⛔ C'est CE motif qui rend la page blanche pendant le chargement du chunk client.
    expect(src, `${loader} rend encore le vide`).not.toMatch(/loading:\s*\(\)\s*=>\s*null/)
    expect(src).toMatch(/loading:/)
    expect(rendEcranUnique(src)).toEqual([])
  })
})

describe('backlog-chargement-fiche-ecran-unique / AC4 — la comparaison passe par le même écran en C', () => {
  it('TerritoireComparisonClient importe et rend FicheLoadingScreen, sans copie inline', () => {
    const src = code('territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx')
    expect(src).toMatch(/from '@\/components\/fiche-taxon\/FicheLoadingScreen'/)
    expect(comparaisonRendEcranUnique(src)).toBe(true)
  })
})

describe('backlog-chargement-fiche-ecran-unique — anti-tautologie : la garde rougit sur l\'ancien motif', () => {
  it('un fichier qui rend encore ZoneSkeleton est refusé', () => {
    const ancien = "import ZoneSkeleton from '@/components/fiches/ZoneSkeleton'\nexport default () => <ZoneSkeleton slots={[]} />"
    expect(rendEcranUnique(ancien).length).toBeGreaterThan(0)
  })
  it('un fichier qui ne rend pas FicheLoadingScreen est refusé', () => {
    expect(rendEcranUnique('export default () => null')).toEqual([
      'import de FicheLoadingScreen manquant',
      '<FicheLoadingScreen absent',
    ])
  })
  it('un fichier conforme passe', () => {
    const ok = "import { FicheLoadingScreen } from '@/components/fiche-taxon/FicheLoadingScreen'\nexport default function Loading() {\n  return <FicheLoadingScreen />\n}"
    expect(rendEcranUnique(ok)).toEqual([])
  })
  it('le motif de la comparaison rougit sur la copie inline', () => {
    const inline = 'if (isLoading) {\n return (<div className="modern-card"><h2>Chargement des données...</h2></div>)\n}'
    expect(comparaisonRendEcranUnique(inline)).toBe(false)
    expect(comparaisonRendEcranUnique('if (isLoading) {\n    return <FicheLoadingScreen />')).toBe(true)
  })
  it('un sous-titre en A ou B est refusé (second clignotement)', () => {
    const avecSousTitre = "import { FicheLoadingScreen } from '@/components/fiche-taxon/FicheLoadingScreen'\nexport default () => { return <FicheLoadingScreen subtitle=\"Commune\" /> }"
    expect(rendEcranUnique(avecSousTitre)).toEqual(['FicheLoadingScreen rendu avec des props ou dans un wrapper'])
  })
  it('un wrapper de marge autour de l\'écran est refusé (la carte se décalerait)', () => {
    const wrappe = "import { FicheLoadingScreen } from '@/components/fiche-taxon/FicheLoadingScreen'\nconst C = dynamic(x, { loading: () => <div className=\"p-4 sm:p-6\"><FicheLoadingScreen /></div> })"
    expect(rendEcranUnique(wrappe)).toEqual(['FicheLoadingScreen rendu avec des props ou dans un wrapper'])
  })
  it('le repli `loading:` nu est accepté', () => {
    const ok = "import { FicheLoadingScreen } from '@/components/fiche-taxon/FicheLoadingScreen'\nconst C = dynamic(x, { ssr: false, loading: () => <FicheLoadingScreen />, })"
    expect(rendEcranUnique(ok)).toEqual([])
  })
})

describe('28-1.6 / AC6 — aucune hauteur construite par template (garde-fou Oxide)', () => {
  const FICHIERS = [
    ...ROUTES_LOURDES.map((r) => `${r.dossier}/loading.tsx`),
    ...ROUTES_LOURDES.map((r) => r.loader),
    '../components/fiches/ZoneSkeleton.tsx',
  ]

  /** Forme PURE — la MÊME fonction sert le disque et le témoin injecté en mémoire. */
  function classesParTemplate(contenu: string): string[] {
    return contenu
      .split('\n')
      .filter((l) => /\b(?:h|min-h|max-h|w|min-w)-\[\$\{/.test(l))
      .map((l) => l.trim())
  }

  it.each(FICHIERS)('%s ne construit aucune classe de dimension par interpolation', (f) => {
    expect(classesParTemplate(code(f))).toHaveLength(0)
  })

  it('anti-tautologie — le rideau mord sur un témoin, avec la même fonction pure', () => {
    expect(classesParTemplate('const c = `h-[${base}px]`')).toHaveLength(1)
    expect(classesParTemplate('const c = `min-h-[${n}rem]`')).toHaveLength(1)
    expect(classesParTemplate("const c = 'min-h-80'")).toHaveLength(0)
  })
})
