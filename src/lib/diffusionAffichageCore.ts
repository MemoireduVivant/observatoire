// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ce que la page territoire montre des observations diffusées à une échelle plus large : noyau
 * PUR de la clé `admin_config['diffusion_affichage']` (stories `backlog-sensibilite-7` puis
 * `backlog-sensibilite-11`). Doc de la clé : `docs/admin-config/diffusion-affichage.md`.
 *
 * ⚠️ **Aucun `pool` ici**, comme `kpiPlacement.ts` : la liste, l'encart et les graphiques sont des
 * Client Components. Les pages serveur (territoire, comparaison, intégration) résolvent la valeur
 * depuis la configuration effective (aperçu du bac à sable compris), et c'est la valeur RÉSOLUE qui
 * descend au client.
 *
 * Quatre signaux, chacun coupable seul, y compris tous ensemble (D-R20 révisée, D11-1 du
 * 2026-10-12) : « tout à non » ne laisse aucun signal sur la page, et c'est un choix assumé du
 * gestionnaire. Aucun verrou logiciel, la doc explique.
 *   - `encart`         : le cadre « Diffusion des observations » (le filtre ; plus de mention à
 *                        l'écran depuis le 2026-10-23), et la mention dans les exports ;
 *   - `hachures`       : la trame des mois et des jours non localisés, et sa légende ;
 *   - `pilules`        : l'étiquette « signalée dans … » sur les lignes de la liste ;
 *   - `compteursCarte` : le compteur de la carte des observations du territoire.
 * La clé ne touche jamais la règle de diffusion. La colonne `grain_diffusion` des exports CSV et la
 * section des mentions légales sont HORS clé (D11-8). La fiche espèce aussi (D11-14).
 *
 * ⚠️ **Fail-open = « ne throw jamais », repli sur `true` CHAMP PAR CHAMP.** Un champ absent, non
 * booléen, ou une ligne illisible rend le signal. Asymétrie assumée : une panne de lecture rend des
 * signaux qu'un admin avait coupés, jamais l'inverse. Un `false` explicite reste `false`.
 *
 * ⚠️ Aucune réparation à l'écriture : une valeur stockée illisible est légale en base, la lecture la
 * résout. L'ancienne forme `{ mode }` (story 7) n'a jamais été stockée (relevé T0 du 2026-10-12 sur
 * les cinq bases vivantes) : aucune traduction, elle se lit comme un objet sans champ connu.
 * Clé de table admin, jamais une VM ⇒ jamais dans `HEALTH_EXPECTED_VMS`.
 */

/** Les quatre signaux, dans l'ordre de l'écran admin. */
export const SIGNAUX_DIFFUSION = ['encart', 'hachures', 'pilules', 'compteursCarte'] as const

export type SignalDiffusion = (typeof SIGNAUX_DIFFUSION)[number]

/** Forme STOCKÉE. Un champ absent ⇒ `true` : une instance vierge n'a aucune ligne en base. */
export type DiffusionAffichageConfig = Partial<Record<SignalDiffusion, boolean>>

/** Forme RÉSOLUE, celle que lisent les prédicats : les quatre champs, toujours présents. */
export type DiffusionAffichage = Readonly<Record<SignalDiffusion, boolean>>

/** La valeur résolue sans ligne en base : les quatre signaux. */
export const DEFAULT_DIFFUSION_AFFICHAGE: DiffusionAffichage = Object.freeze({
  encart: true,
  hachures: true,
  pilules: true,
  compteursCarte: true,
})

/**
 * Défaut de `DEFAULT_ADMIN_CONFIG.diffusion_affichage` : objet VIDE et gelé (même raison que
 * `DEFAULT_KPI_PLACEMENT_CONFIG` : `getAdminConfig()` n'en fait qu'une copie superficielle, une
 * mutation en place empoisonnerait le défaut de tout le process).
 */
export const DEFAULT_DIFFUSION_AFFICHAGE_CONFIG: DiffusionAffichageConfig = Object.freeze({})

function estObjet(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

/** Résout les quatre signaux. **Ne throw jamais** ; tout ce qui n'est pas un booléen vaut `true`. */
export function resolveDiffusionAffichage(stored: unknown): DiffusionAffichage {
  if (!estObjet(stored)) return DEFAULT_DIFFUSION_AFFICHAGE
  const resolu = {} as Record<SignalDiffusion, boolean>
  for (const s of SIGNAUX_DIFFUSION) resolu[s] = typeof stored[s] === 'boolean' ? (stored[s] as boolean) : true
  return Object.freeze(resolu)
}

/** L'encart « Diffusion des observations » (le filtre), et la mention des exports. */
export function encartDiffusionVisible(a: DiffusionAffichage): boolean {
  return a.encart
}

/** La trame des mois et des jours non localisés, et sa légende (écran et exports). */
export function hachuresDiffusionVisible(a: DiffusionAffichage): boolean {
  return a.hachures
}

/** L'étiquette « signalée dans … » sur les lignes de la liste des espèces. */
export function pilulesDiffusionVisible(a: DiffusionAffichage): boolean {
  return a.pilules
}

/** Le compteur de la carte des observations du territoire. */
export function compteursCarteDiffusionVisible(a: DiffusionAffichage): boolean {
  return a.compteursCarte
}

/**
 * Ce que l'écran admin re-poste (méta-patron 6) : préserve l'ABSENCE de chaque champ, écarte ce que
 * le schéma d'écriture refuserait. Jamais la sortie du résolveur, qui figerait le défaut.
 */
export function sanitizeStoredDiffusionAffichage(stored: unknown): DiffusionAffichageConfig {
  if (!estObjet(stored)) return {}
  const propre: DiffusionAffichageConfig = {}
  for (const s of SIGNAUX_DIFFUSION) if (typeof stored[s] === 'boolean') propre[s] = stored[s] as boolean
  return propre
}
