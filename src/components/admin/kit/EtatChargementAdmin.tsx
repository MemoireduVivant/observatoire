// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les deux états d'attente d'un écran de l'admin qui charge sa configuration : le squelette, et la
 * carte d'erreur de chargement.
 *
 * Story backlog-admin-14a : la dissolution de Fonctionnalités et la scission de la page Carte
 * créent six panneaux qui chargent `admin_config` chacun. Recopier dans chacun le squelette et la
 * carte d'erreur ferait monter le cliquet des cartes (`adminUiCliquet.test.ts`) de treize unités
 * sans une seule carte de réglage de plus : ils vivent ici, une fois. Même rendu qu'avant le kit.
 */

/** Squelette pendant le chargement : `hauteurs` donne une carte par entrée (classes Tailwind littérales). */
export function ChargementAdmin({ hauteurs = ['h-48', 'h-48'] }: { hauteurs?: readonly ('h-32' | 'h-48' | 'h-64')[] }) {
  return (
    <>
      {hauteurs.map((h, i) => (
        <div key={i} className={`modern-card p-6 ${h} animate-pulse ${i < hauteurs.length - 1 ? 'mb-4' : ''}`} />
      ))}
    </>
  )
}

/** Carte d'erreur quand la configuration n'a pas pu être lue : la page reste debout, elle le dit. */
export function ErreurChargementAdmin() {
  return (
    <div className="modern-card p-6">
      <p className="text-red-700 text-sm">
        Impossible de charger la configuration. Vérifiez la connexion et rechargez la page.
      </p>
    </div>
  )
}
