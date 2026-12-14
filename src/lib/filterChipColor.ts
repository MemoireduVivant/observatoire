// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Rampe couleur POSITIONNELLE des pastilles de filtre — source unique partagée
 * fiche↔territoire (story prep-postepic16-7).
 *
 * La couleur d'une pastille est un dégradé décoratif calculé par sa POSITION dans la
 * liste des pastilles actives (1ʳᵉ = vert plein `--color-primary`, dernière = or plein
 * `--color-accent`, interpolation linéaire par index). Elle n'encode RIEN de sémantique
 * (ni famille de filtre, ni type) — le label texte porte toute l'information.
 *
 * Extraite à l'identique de la formule inline historique de `FilterBar.tsx` (territoire)
 * pour que `FilterBar` et `FicheFiltres` partagent la MÊME logique (une seule source de
 * vérité ⇒ pas de re-divergence à la prochaine retouche). Fonction pure, zéro dépendance
 * React/store.
 *
 * ⚠️ Dette a11y connue et ASSUMÉE (arbitrage utilisateur 2026-06-16) : vers
 * `--color-accent` (or/clair) le texte clair peut passer sous le seuil de contraste 4.5:1.
 * La parité visuelle exacte a été choisie plutôt que la correction (la couleur n'encode
 * rien ⇒ aucune information perdue, seulement du confort de lecture). Voir deferred-work.md.
 *
 * @param index  Position de la pastille (0-based) dans la liste ORDONNÉE des pastilles actives.
 * @param total  Nombre total de pastilles actives.
 * @returns Une chaîne CSS `color-mix(...)` à poser sur `style.background`.
 */
export function chipColorAt(index: number, total: number): string {
  const ratio = total <= 1 ? 0.5 : index / (total - 1)
  const primaryPct = Math.round((1 - ratio) * 100)
  return `color-mix(in srgb, var(--color-primary) ${primaryPct}%, var(--color-accent))`
}
