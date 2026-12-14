// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Empreinte de la table de correspondance SINP (story `backlog-sensibilite-2`).
 *
 * Forme canonique : une ligne `code<TAB>grain<TAB>mode` par code, triée par code (ordre des
 * points de code, pas de locale), jointe par `\n` avec un `\n` final. La couche SQL (story 3,
 * AC2) calcule la même empreinte sur son bloc `VALUES` et l'écrit dans
 * `obs_sensibilite.version_regles` : les deux doivent tomber d'accord, octet pour octet.
 *
 * Séparé de `correspondance.ts` parce qu'il importe `node:crypto` : la table reste lisible côté
 * client, l'empreinte reste côté serveur et tests.
 */
import { createHash } from 'node:crypto'
import { CORRESPONDANCE_SINP } from './correspondance'

export function lignesCanoniques(): string[] {
  return [...CORRESPONDANCE_SINP.entries()]
    .map(([code, { grain, mode }]) => `${code}\t${grain}\t${mode}`)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
}

export function empreinteCorrespondance(): string {
  return createHash('sha256').update(lignesCanoniques().join('\n') + '\n', 'utf8').digest('hex')
}
