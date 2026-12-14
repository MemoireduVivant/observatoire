// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Kit d'interface de l'admin (story backlog-admin-09) : page, en-tête, carte, interrupteur, liste
 * d'interrupteurs, date de modification, bouton d'enregistrement (story backlog-admin-14a).
 * Réglage d’une couleur d’interface : story backlog-admin-20.
 * Mode d'emploi et règle de grille : docs/admin/kit-ui.md.
 */
export { AdminPage, type AdminPageProps } from './AdminPage'
export { EnTeteAdmin, type EnTeteAdminProps } from './EnTeteAdmin'
export { AdminCard, MARQUE_CARTE_MODIFIEE, type AdminCardProps } from './AdminCard'
export { AdminToggle, PisteInterrupteur, type AdminToggleProps } from './AdminToggle'
export {
  ToggleList,
  SEUIL_LIBELLE_COURT,
  MIN_ELEMENTS_DEUX_COLONNES,
  estLibelleCourt,
  type ElementToggleList,
} from './ToggleList'
export { ModifiedAt } from './ModifiedAt'
export { BoutonEnregistrer, type BoutonEnregistrerProps } from './BoutonEnregistrer'
export { ChargementAdmin, ErreurChargementAdmin } from './EtatChargementAdmin'
export { ReglageCouleur, type ReglageCouleurProps } from './ReglageCouleur'
