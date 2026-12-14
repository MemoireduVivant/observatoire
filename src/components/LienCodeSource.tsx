// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lien « Code source » vers le code de la version servie, adresse déjà résolue au serveur
 * (`src/lib/lienCodeSource.ts`). Souligné pour ne pas dépendre de la seule couleur ; le nom
 * accessible annonce l'ouverture dans un nouvel onglet et commence par le texte visible.
 */
export default function LienCodeSource({ href, className }: { href: string; className?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Code source (nouvel onglet)"
      className={`underline underline-offset-2 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 ${className ?? ''}`.trim()}
    >
      Code source
    </a>
  )
}
