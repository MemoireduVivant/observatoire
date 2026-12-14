// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Alerte de démarrage de la barrière de la source (story `backlog-sensibilite-5b`, C10 ; D-R13),
 * appelée par `src/instrumentation.ts` dans la seule branche Node (ce module importe `pg`).
 *
 * L'application ne lit plus la source : chaque lecture d'observations passe par la couche de
 * diffusion. Le compte avec lequel elle se connecte ne DOIT plus pouvoir la lire (compte
 * application, runbook 13). S'il le peut encore (base à compte unique, bascule pas faite ou
 * annulée), rien ne casse : un journal par démarrage est l'avertissement voulu. `/api/health` et
 * l'admin l'affichent aussi (`barriere_source`), hors du score et du code HTTP (INV-005).
 *
 * Contrat, chacun muet s'il est violé :
 *   - Node seulement (`NEXT_RUNTIME === 'nodejs'`) : le pool `pg` n'existe pas en Edge ;
 *   - jamais d'attente : `register()` lance la lecture et rend la main, le démarrage n'attend
 *     pas la base (lecture bornée à 2 s par `lireBarriereSource`) ;
 *   - jamais d'exception : une base injoignable ou une réponse illisible ne disent rien ;
 *   - un seul `console.error`, nommé (base, compte), et seulement sur `rompue` ; rien sur `ok`,
 *     `sans_objet` (instance sans table source GeoNature) ni `indisponible` ;
 *   - jamais le code HTTP : rien ici ne touche une réponse.
 * `console.error` survit à `scripts/remove-debug-logs.js` (`build:prod`), qui ne retire que
 * `console.log`, `console.warn` et `console.debug`.
 */
// INV-012 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-012
import type { EtatBarriereSource } from '@/lib/barriereSource'

export const DELAI_BARRIERE_DEMARRAGE_MS = 2000

/** Le message d'alerte, sans secret : le nom de la base et du compte, jamais le mot de passe. */
export function messageBarriereRompue(base: string | undefined, compte: string | undefined): string {
  return (
    `[barriere-source] le compte « ${compte ?? '?'} » lit la source sur la base « ${base ?? '?'} » : ` +
    'barrière rompue. L’application ne lit que la couche de diffusion ; connecter le compte application ' +
    '(runbook 13, comptes de fabrication et d’application).'
  )
}

/**
 * Lit l'état de la barrière et journalise s'il est rompu. Ne lève jamais.
 * @param lire lecture de l'état (injectée par les tests), bornée par `lireBarriereSource`.
 */
export async function alerterSiBarriereRompue(
  lire?: (delaiMs: number) => Promise<EtatBarriereSource>,
): Promise<EtatBarriereSource | 'erreur'> {
  try {
    const lecture = lire ?? (await import('@/lib/barriereSourceServeur')).lireBarriereSource
    const etat = await lecture(DELAI_BARRIERE_DEMARRAGE_MS)
    if (etat === 'rompue') console.error(messageBarriereRompue(process.env.DB_NAME, process.env.DB_USER))
    return etat
  } catch {
    return 'erreur'
  }
}
