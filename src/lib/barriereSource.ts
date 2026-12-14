// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * État de la barrière de la source (story `backlog-sensibilite-6a`, AC6 ; D-R13 du cadrage).
 *
 * Question unique : le compte avec lequel l'application se connecte peut-il lire la source, la
 * table des observations brutes de GeoNature, à localisation précise ? Sur une base à deux
 * comptes, non (`ok`) ; sur une base à compte unique, oui (`rompue`).
 *
 * ⛔ **Informatif seulement.** Chez un client qui gère sa base, les deux comptes sont recommandés,
 * pas imposés : l'état est affiché dans `/api/health` et dans l'admin, il n'entre jamais dans le
 * score de santé ni dans le code HTTP (sinon Coolify redémarre le conteneur en boucle, INV-005).
 *
 * ⚠️ **Pourquoi le catalogue et pas `has_table_privilege` sur le nom qualifié en texte.**
 * La forme texte résout le nom, donc cherche dans le schéma : sans `USAGE` sur le schéma de la
 * source, elle lève `42501`… précisément quand la barrière tient. La requête passe par les `oid` de
 * `pg_class` et `pg_namespace`, que tout compte peut lire, et exige `USAGE` sur le schéma ET un
 * droit de lecture sur une colonne au moins (`has_any_column_privilege`).
 */

export type EtatBarriereSource = 'ok' | 'rompue' | 'sans_objet' | 'indisponible'

/**
 * La source, nommée comme une donnée du catalogue (`pg_namespace.nspname`), jamais comme une
 * relation à lire : ce fichier figure à ce titre parmi les exemptions de catalogue de la garde
 * `sourceGnSyntheseDerogations.test.ts`.
 */
export const PARAMS_BARRIERE_SOURCE = ['gn_synthese', 'synthese'] as const

// INV-012 (énoncé canonique: docs/invariants/README.md) : l'application ne lit jamais la source,
// et le compte qui la connecte ne le peut pas ; cette requête dit s'il le peut encore.
// @invariant:INV-012
/** Une ligne, toujours : `existe` faux quand la relation n'est pas dans le catalogue. */
export const SQL_BARRIERE_SOURCE = `
  SELECT r.oid IS NOT NULL AS existe,
         COALESCE(has_schema_privilege(current_user, r.relnamespace, 'USAGE')
                  AND has_any_column_privilege(current_user, r.oid, 'SELECT'), false) AS lisible
    FROM (SELECT 1) AS une_ligne
    LEFT JOIN (SELECT c.oid, c.relnamespace
                 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = $1 AND c.relname = $2) AS r ON true`

interface LigneBarriere {
  existe: boolean
  lisible: boolean
}

/**
 * `sans_objet` : la base n'a pas de table source GeoNature (instance `mdv`, dont la source vit
 * ailleurs) ; ne pas l'afficher comme une barrière posée. `indisponible` : réponse illisible.
 */
export function etatBarriere(res: { rows?: unknown[] } | null | undefined): EtatBarriereSource {
  const ligne = res?.rows?.[0] as Partial<LigneBarriere> | undefined
  if (!ligne || typeof ligne.existe !== 'boolean' || typeof ligne.lisible !== 'boolean') return 'indisponible'
  if (!ligne.existe) return 'sans_objet'
  return ligne.lisible ? 'rompue' : 'ok'
}
