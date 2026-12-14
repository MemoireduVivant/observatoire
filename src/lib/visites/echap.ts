// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * À qui appartient Échap pendant une visite, story `backlog-visites-5-v1-pnr` (répétition AC5).
 *
 * D1-12 disait : Échap quitte, sauf s'il est déjà pris (`defaultPrevented`). La répétition a montré
 * que ce n'est pas tenable : une vingtaine de calques de l'application (liste déroulante, menu,
 * feuille fermée par `CloseWatcher`…) laissent passer un Échap non annulé, et le visiteur qui
 * refermait une liste au clavier perdait sa visite. Les corriger un à un ne tiendrait pas : chaque
 * nouveau calque rouvrirait le piège.
 *
 * La règle : Échap est à la visite quand le focus est dans SA bulle (elle le reçoit à chaque étape),
 * ou nulle part (`body`). Dès que le visiteur agit dans la page, Échap est à la page. « Quitter »
 * reste toujours visible dans la bulle.
 */
import { CLASSE_RACINE_BULLE } from './constantes'

export function echapPourLaVisite(e: KeyboardEvent, doc: Document): boolean {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return false
  const actif = doc.activeElement
  if (!actif || actif === doc.body || actif === doc.documentElement) return true
  return actif.closest(`.${CLASSE_RACINE_BULLE}`) !== null
}
