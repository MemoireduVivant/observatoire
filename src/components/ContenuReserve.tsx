// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Barrière d'accès d'une instance privée, surface `/embed/**` (story backlog-acces-instance-privee-1,
 * D10). Un embed vit dans l'iframe d'un site tiers, où le cookie d'accès n'est pas envoyé : il
 * affiche ce bloc, sans appeler aucune API. Server Component, aucun état.
 */
export default function ContenuReserve() {
  return (
    <div className="flex items-center justify-center h-svh text-gray-500 text-sm" role="status">
      Contenu réservé
    </div>
  )
}
