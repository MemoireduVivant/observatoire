// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'applicabilité d'une paire est CALCULÉE, jamais déclarée par instance (D-C0-4, AC13).
 *
 * Trois sources, toutes lues sur l'instance au moment du run :
 *   · la présence RÉELLE des relations du schéma applicatif (`pg_class`, peuplée ou non) ;
 *   · `getTerritoireConfig`, la whitelist des types de territoire du code livré ;
 *   · `getPerimetreRegnes`, résolu par le lanceur et remis aux paires dans le `Contexte` (une
 *     paire n'échantillonne jamais hors du périmètre servi au visiteur).
 *
 * ⛔ Aucune liste d'exclusions écrite à la main : elle pourrit, et au bout de deux ans tout est
 * exclu. Ajouter une instance doit coûter zéro configuration.
 */
import { getTerritoireConfig } from '@/lib/territoireConfig'
import { SCHEMA_DIFFUSION } from '@/lib/sensibilite/coucheDiffusion'
import { indetermine, nonApplicable, type Paire, type Verdict } from './types'

export interface EtatRelation {
  /** `false` pour une vue matérialisée créée `WITH NO DATA` : la lire lève une erreur. */
  readonly peuplee: boolean
}

export interface EtatInstance {
  readonly schema: string
  /**
   * Relations, par nom nu pour le schéma applicatif (`observatoire_commune`) et par nom qualifié
   * pour tout schéma lu (`diffusion.obs_diffusion`, story `backlog-sensibilite-5a`, B10). Absente
   * de la table = absente de la base.
   */
  readonly relations: ReadonlyMap<string, EtatRelation>
}

/** Schémas dont la présence des relations est lue : l'applicatif, et la couche de diffusion. */
export function schemasLus(schemaApplicatif: string): string[] {
  return [...new Set([schemaApplicatif, SCHEMA_DIFFUSION])]
}

/** Construit l'état depuis les lignes de `SQL_RELATIONS_DU_SCHEMA`. Pur. */
export function etatInstance(
  schemaApplicatif: string,
  lignes: readonly { schema: unknown; nom: unknown; peuplee: unknown }[]
): EtatInstance {
  const relations = new Map<string, EtatRelation>()
  for (const l of lignes) {
    const etat = { peuplee: l.peuplee === true }
    relations.set(`${String(l.schema)}.${String(l.nom)}`, etat)
    if (l.schema === schemaApplicatif) relations.set(String(l.nom), etat)
  }
  return { schema: schemaApplicatif, relations }
}

/**
 * Clé `admin_config` du périmètre de règnes. ⚠️ COPIE de `PERIMETRE_REGNES_KEY`
 * (`src/lib/perimetreRegnes.ts`), tenue égale par `__tests__/executer.test.ts` : importer la
 * constante tirerait `src/lib/db.ts` (le pool applicatif), et la déplacer dans le noyau pur
 * aveuglerait la garde `previewCablage.test.ts`, qui ne résout que les constantes du fichier lu.
 */
export const CLE_ADMIN_PERIMETRE_REGNES = 'perimetre_regnes'

/** Requête de présence : lecture de catalogue seule, aucune donnée de l'observatoire. `$1` : `schemasLus`. */
export const SQL_RELATIONS_DU_SCHEMA = `
  SELECT n.nspname AS schema, c.relname AS nom, (c.relkind <> 'm' OR c.relispopulated) AS peuplee
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = ANY($1::text[])
     AND c.relkind IN ('r', 'm', 'v', 'p')`

/**
 * `null` si la paire s'applique, sinon un verdict NON APPLICABLE (relation absente, type de
 * territoire inconnu) ou INDÉTERMINÉ (vue jamais peuplée), qui NOMME sa raison.
 * Le prédicat de territoire est injectable pour les tests ; par défaut, le code livré.
 */
export function applicabilite(
  paire: Paire,
  instance: EtatInstance,
  territoireConnu: (type: string) => boolean = (t) => getTerritoireConfig(t) !== null
): Verdict | null {
  for (const nom of paire.prerequis.relations) {
    // Un nom qualifié (`diffusion.obs_diffusion`) vise son schéma ; un nom nu, le schéma applicatif.
    const qualifie = nom.includes('.') ? nom : `${instance.schema}.${nom}`
    const r = instance.relations.get(nom)
    if (!r) {
      return nonApplicable(
        `relation ${qualifie} absente de cette instance (présence lue dans pg_class) : ` +
          'la surface sert son repli, ou rien, et la comparer mesurerait le repli'
      )
    }
    if (!r.peuplee) {
      // Propriété de l'INSTANT, pas de l'instance : c'est l'état exact d'un refresh qui a échoué
      // après son DROP + CREATE. NON APPLICABLE rendrait le code 0, et le runbook 02 déclarerait
      // terminé un refresh cassé.
      return indetermine(`vue matérialisée ${qualifie} créée mais jamais peuplée (REFRESH à jouer)`)
    }
  }
  for (const t of paire.prerequis.territoires ?? []) {
    if (!territoireConnu(t)) {
      return nonApplicable(`type de territoire « ${t} » inconnu du code livré (getTerritoireConfig)`)
    }
  }
  return null
}
