// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Point d'entrée Next au démarrage de chaque serveur : l'alerte de la barrière de la source
 * (story `backlog-sensibilite-5b`, C10), contrat dans `src/lib/barriereDemarrage.ts`.
 *
 * ⚠️ Ce fichier est compilé pour Node ET pour Edge. Le module de l'alerte importe `pg` : il n'est
 * chargé que dans la branche `process.env.NEXT_RUNTIME === 'nodejs'`, que Next remplace par une
 * constante et que le compilateur élimine du paquet Edge (import hors de la branche : le build échoue
 * sur `path` et `stream`, mesuré le 2026-10-10). `register()` ne rend jamais une promesse qui
 * attend la base : le démarrage n'attend pas la lecture, et une erreur ne remonte jamais.
 */
// INV-012 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-012
export function register(): void {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    import('./lib/barriereDemarrage').then(
      (m) => void m.alerterSiBarriereRompue(),
      () => {},
    )
  }
}
