// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

export interface BoutonEnregistrerProps {
  onClick: () => void
  /** Un enregistrement est en vol : le bouton se désactive et le dit. */
  enCours: boolean
  /** Désactivé pour une autre raison (saisie invalide, état illisible). */
  disabled?: boolean
}

/**
 * Bouton « Enregistrer » d'une page de l'admin, aligné à droite sous ses cartes.
 *
 * Story backlog-admin-14a : la dissolution de Fonctionnalités et le déplacement de `beta_features`
 * créent trois pages qui enregistrent (Présentation des fiches, Fiche espèce et taxon, Fonctions en
 * test). Le cliquet `adminUiCliquet.test.ts` interdit de recopier la classe du bouton sur une page
 * de plus : ces pages-là le prennent ici, dans le kit. La barre d'enregistrement de la story 10
 * (`SaveBar`) le remplace, en un point.
 *
 * Même classe et même libellé que les boutons écrits à la main : « Enregistrer », jamais un autre
 * mot en bac à sable (le vrai back-office, pas une maquette).
 */
export function BoutonEnregistrer({ onClick, enCours, disabled = false }: BoutonEnregistrerProps) {
  return (
    <div className="flex justify-end">
      <button
        type="button"
        onClick={onClick}
        disabled={enCours || disabled}
        className="py-2 px-6 rounded-lg text-(--color-on-accent) text-sm font-medium transition-shadow enabled:hover:shadow-md disabled:opacity-50"
        style={{ background: 'var(--color-accent)' }}
      >
        {enCours ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </div>
  )
}
