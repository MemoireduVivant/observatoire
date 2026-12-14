// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import LienCodeSource from '@/components/LienCodeSource'

interface FooterProps {
  /**
   * Texte libre du tenant, vide par défaut. Peut manquer : la ligne `editorial` lue en base n'est
   * pas fusionnée avec le défaut, et une exception ici ferait tomber toutes les pages.
   */
  text: string | null | undefined
  /** Adresse du code de la version servie, résolue au serveur. */
  lienCodeSource: string
}

/**
 * Pied de chaque page de la mise en page racine, rendu même sans texte du tenant : il porte le
 * lien « Code source ». Gris 600 et non 500 : le fond de page est gris clair, pas blanc.
 */
export default function Footer({ text, lienCodeSource }: FooterProps) {
  const avecTexte = typeof text === 'string' && text.trim() !== ''
  return (
    <footer className="py-3 px-4 text-center text-xs text-gray-600 border-t border-gray-200">
      {avecTexte && text}
      <p className={avecTexte ? 'mt-1' : undefined}>
        <LienCodeSource href={lienCodeSource} />
      </p>
    </footer>
  )
}
