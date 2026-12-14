// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Générateur des STOPS de la librairie de rampes — story `backlog-rampes-librairie-et-selecteur`
 * (T1 / ADR-02).
 *
 * ⚠️ **C'est le SEUL fichier du dépôt autorisé à importer `d3-scale-chromatic`.** Le point
 * technique central de la story : `d3-scale-chromatic` (~32 kB min, + `d3-color` +
 * `d3-interpolate`) était confiné à `/admin` derrière auth. Poser la librairie de rampes sur
 * la sidebar publique l'aurait mis sur le chemin critique de l'accueil, dans un produit dont
 * le mur mesuré est déjà le rendu client.
 *
 * La sortie était sous nos yeux : la source de vérité de la couleur en DB est `ramp jsonb`,
 * un TABLEAU DE HEX. L'interpolateur ne sert qu'à *fabriquer*. Donc on fabrique ICI, une
 * fois, à froid — et le runtime ne manipule plus que des littéraux (~2 kB, ~0,7 kB gzip
 * contre ~40 kB min de dépendance : facteur ~30, et zéro CPU à l'exécution).
 *
 * 9 stops : couvre tous les `n` envisagés (5 aujourd'hui, 7/9 demain) ; `resampleRamp()`
 * ré-échantillonne déjà.
 *
 * Usage :
 *   npx tsx scripts/generate_ramp_library.ts
 *
 * ⚠️ Ce script écrit `src/lib/choropleth/rampLibrary.generated.ts`, **committé**. Les
 * MÉTADONNÉES (libellé FR, famille, CVD, `advisedFor`…) ne sont PAS ici : elles vivent dans
 * `rampLibrary.ts`, écrites à la main. Ce fichier-ci ne produit que de la couleur — un
 * jugement éditorial n'a rien à faire dans un artefact régénérable.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as chromatic from 'd3-scale-chromatic'

/** Nombre de stops échantillonnés par rampe. Voir en-tête : 9 couvre 5/7/9 classes. */
const N_STOPS = 9

/**
 * `id` de la rampe ↔ nom de l'interpolateur `d3-scale-chromatic`.
 *
 * ⚠️ L'ordre de ce tableau ne porte AUCUNE sémantique d'affichage : l'ordre visible est
 * porté par `order` dans les métadonnées (`rampLibrary.ts`). Ici c'est juste une liste.
 *
 * ⚠️ Toute entrée ajoutée ici doit avoir sa métadonnée dans `rampLibrary.ts` (et
 * réciproquement) — l'écart est attrapé par `rampLibrary.test.ts`, jamais par le compilateur.
 */
const RAMPS: { id: string; interpolator: string }[] = [
  // Perceptuellement uniformes
  { id: 'viridis',  interpolator: 'interpolateViridis' },
  { id: 'cividis',  interpolator: 'interpolateCividis' },
  { id: 'magma',    interpolator: 'interpolateMagma' },
  { id: 'inferno',  interpolator: 'interpolateInferno' },
  { id: 'plasma',   interpolator: 'interpolatePlasma' },
  // Séquentielles mono-teinte (ColorBrewer)
  { id: 'greens',   interpolator: 'interpolateGreens' },
  { id: 'blues',    interpolator: 'interpolateBlues' },
  { id: 'oranges',  interpolator: 'interpolateOranges' },
  { id: 'purples',  interpolator: 'interpolatePurples' },
  { id: 'reds',     interpolator: 'interpolateReds' },
  // `greys` n'était PAS dans les 28 historiques : ajoutée par cette story, elle est le
  // repli impression / N&B de la sélection visiteur par défaut (ADR-05).
  { id: 'greys',    interpolator: 'interpolateGreys' },
  // Séquentielles multi-teintes (ColorBrewer) — déjà présentes
  { id: 'ylgn',     interpolator: 'interpolateYlGn' },
  { id: 'ylorrd',   interpolator: 'interpolateYlOrRd' },
  { id: 'ylorbr',   interpolator: 'interpolateYlOrBr' },
  { id: 'gnbu',     interpolator: 'interpolateGnBu' },
  { id: 'bugn',     interpolator: 'interpolateBuGn' },
  // Séquentielles multi-teintes — les 6 MANQUANTES (manque n°1 de l'audit)
  { id: 'ylgnbu',   interpolator: 'interpolateYlGnBu' },
  { id: 'bupu',     interpolator: 'interpolateBuPu' },
  { id: 'pubu',     interpolator: 'interpolatePuBu' },
  { id: 'pubugn',   interpolator: 'interpolatePuBuGn' },
  { id: 'orrd',     interpolator: 'interpolateOrRd' },
  { id: 'rdpu',     interpolator: 'interpolateRdPu' },
  // Divergentes
  { id: 'spectral', interpolator: 'interpolateSpectral' },
  { id: 'rdylgn',   interpolator: 'interpolateRdYlGn' },
  { id: 'rdylbu',   interpolator: 'interpolateRdYlBu' },
  { id: 'rdbu',     interpolator: 'interpolateRdBu' },
  { id: 'puor',     interpolator: 'interpolatePuOr' },
  { id: 'prgn',     interpolator: 'interpolatePRGn' },
  { id: 'brbg',     interpolator: 'interpolateBrBG' },
  { id: 'piyg',     interpolator: 'interpolatePiYG' },
  // Arcs-en-ciel / cycliques
  { id: 'rainbow',   interpolator: 'interpolateRainbow' },
  { id: 'turbo',     interpolator: 'interpolateTurbo' },
  { id: 'cubehelix', interpolator: 'interpolateCubehelixDefault' },
  { id: 'warm',      interpolator: 'interpolateWarm' },
  { id: 'cool',      interpolator: 'interpolateCool' },
]

/**
 * Les interpolateurs d3 rendent `"rgb(r, g, b)"` — jamais du hex. La DB, la carte et
 * `RampSwatch` ne parlent QUE hex : la conversion est ici, à la fabrication, pour qu'aucune
 * couche runtime n'ait à connaître les deux formats.
 */
function toHex(color: string): string {
  const m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(color)
  if (!m) {
    if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase()
    throw new Error(`Couleur d3 illisible : ${color}`)
  }
  const hex = (s: string) => parseInt(s, 10).toString(16).padStart(2, '0')
  return `#${hex(m[1])}${hex(m[2])}${hex(m[3])}`
}

function sample(fn: (t: number) => string): string[] {
  return Array.from({ length: N_STOPS }, (_, i) => toHex(fn(i / (N_STOPS - 1))))
}

function main() {
  const lignes: string[] = []
  for (const { id, interpolator } of RAMPS) {
    const fn = (chromatic as unknown as Record<string, (t: number) => string>)[interpolator]
    if (typeof fn !== 'function') {
      throw new Error(`Interpolateur introuvable dans d3-scale-chromatic : ${interpolator}`)
    }
    const stops = sample(fn)
    lignes.push(`  ${id}: [${stops.map((s) => `'${s}'`).join(', ')}],`)
  }

  const contenu = `// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// GÉNÉRÉ — ne pas éditer. Source : scripts/generate_ramp_library.ts
// Régénérer avec : npx tsx scripts/generate_ramp_library.ts
//
// Story backlog-rampes-librairie-et-selecteur (ADR-02) : les stops sont PRÉ-CALCULÉS pour
// que \`d3-scale-chromatic\` reste hors du bundle public. Les MÉTADONNÉES (libellé FR,
// famille, CVD, advisedFor) vivent dans rampLibrary.ts, écrites à la main.
//
// ${RAMPS.length} rampes × ${N_STOPS} stops.

export const RAMP_STOPS: Record<string, readonly string[]> = {
${lignes.join('\n')}
} as const
`

  const cible = join(process.cwd(), 'src/lib/choropleth/rampLibrary.generated.ts')
  writeFileSync(cible, contenu, 'utf8')
  console.log(`✅ ${RAMPS.length} rampes × ${N_STOPS} stops → ${cible}`)
}

main()
