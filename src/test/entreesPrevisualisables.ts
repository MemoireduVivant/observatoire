// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **Le périmètre de la charge, DÉRIVÉ une seule fois** — story
 * `backlog-bac-a-sable-admin-12-garde-de-budget` (BAS-12, T1).
 *
 * ⛔ **Jamais une liste recopiée.** Les deux fixtures de budget (les défauts, et la
 * configuration mesurée sur l'instance réelle) doivent porter **le même** ensemble de clés,
 * sans quoi la garde de BAS-12 laisse passer exactement ce qu'elle existe pour attraper : une
 * 26ᵉ clé prévisualisable ajoutée au schéma entre dans un fixture et pas dans l'autre, le test
 * le plus permissif reste vert, et personne ne mesure. Une seule dérivation, ici, à partir des
 * deux sources qui font foi :
 *
 * - `CLES_PREVISUALISABLES` (`adminSchemas.ts`), elle-même dérivée de
 *   `previewAdminConfigSchema.shape` — c'est ce que la charge peut PORTER ;
 * - `CLES_JAMAIS_PREVISUALISABLES` (`previewClesInterdites.ts`) — ce que l'aiguillage RETIRE.
 *
 * ⚠️ **Les deux périmètres diffèrent EXPRÈS** (`site_access` est dans le premier et retirée par
 * le second) : n'en consommer qu'un seul mesurerait une charge que le produit n'émet jamais.
 *
 * ⚠️ **Une `Map`, comme l'accumulateur du bac à sable**, et dans l'ordre du schéma : le
 * producteur consomme l'ordre d'écriture du visiteur, pas un objet trié.
 */
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'
import { CLES_PREVISUALISABLES } from '@/lib/adminSchemas'
import { CLES_JAMAIS_PREVISUALISABLES } from '@/lib/previewClesInterdites'
import { copieSure } from '@/lib/previewCharge'

/** Les clés qu'un lien peut réellement porter : acceptées par le schéma ET non retirées. */
export function clesPortables(): string[] {
  return (CLES_PREVISUALISABLES as readonly string[]).filter(
    (cle) => !(CLES_JAMAIS_PREVISUALISABLES as readonly string[]).includes(cle)
  )
}

/**
 * **Les clés portables SANS défaut dans `DEFAULT_ADMIN_CONFIG`, et la valeur qui les remplace** —
 * story `backlog-admin-04a`.
 *
 * ⛔ `app_mode` et `default_world` sont SERVER-ONLY : leur donner un défaut dans
 * `DEFAULT_ADMIN_CONFIG` les ferait servir par `getAdminConfig()` à tous les visiteurs (la fuite
 * que D7 interdit). Le remède « donner un défaut à la clé » que prescrit la garde de BAS-12 ne
 * s'applique donc pas à elles : leur défaut vit dans leur résolveur (`'dual'`, `'territoire'`),
 * et c'est celui-là qu'on recopie ici, sous la forme stockée que le producteur émettrait.
 *
 * Même raison pour `perimetre_regnes` (story `backlog-admin-04b`) : absente de
 * `PUBLIC_CONFIG_KEYS`, son défaut vit dans `PERIMETRE_REGNES_DEFAUT` (`{ regnes: [] }`). Et pour
 * `seuil_emprise` (story `backlog-territoires-6`) : `SEUIL_EMPRISE_DEFAUT`.
 */
export const DEFAUTS_HORS_ADMIN_CONFIG: Readonly<Record<string, unknown>> = Object.freeze({
  app_mode: { mode: 'dual' },
  default_world: { world: 'territoire' },
  perimetre_regnes: { regnes: [] },
  seuil_emprise: { seuil_pct: 0, toujours: [], jamais: [] },
})

/**
 * **Le fixture de DÉFAUTS** : chaque clé portable à la valeur qu'`AdminConfig` lui donne sur une
 * instance vierge.
 *
 * ⛔ **Seul, il ne prouve rien, et c'est mesuré** : les 30 clés au défaut pèsent 1 618 caractères
 * sur 6 000, soit 27 % du budget (2026-10-04 ; 26 clés et 1 522 au 2026-09-14). Un test calé là-dessus resterait vert très
 * longtemps, y compris le jour où une clé PEUPLÉE fait exploser une instance réelle — c'est
 * précisément l'écart qui a fait passer `editorial` inaperçue. Il attrape une chose, et une
 * seule : une clé nouvelle dont le **défaut** est gros. L'autre moitié est
 * `entreesMesureesBas9()`.
 */
export function entreesAuxDefauts(): Map<string, unknown> {
  const defauts = {
    ...DEFAUTS_HORS_ADMIN_CONFIG,
    ...(DEFAULT_ADMIN_CONFIG as unknown as Record<string, unknown>),
  }
  const entrees = new Map<string, unknown>()
  // ⛔ **`copieSure`, jamais la référence vive** (revue adverse BAS-12). La `Map` est neuve à
  // chaque appel, ses VALEURS ne l'étaient pas : `entrees.set(cle, defauts[cle])` distribuait les
  // sous-objets de `DEFAULT_ADMIN_CONFIG` eux-mêmes, non gelés. Vérifié à l'exécution avant
  // correction : `e1.get('stats_config') === e2.get('stats_config')` → `true` sur deux appels
  // distincts. Un seul test écrivant `(entrees.get('theme') as any).primary = '#f00'` — le geste
  // naturel, moins verbeux que le spread — mutait alors le défaut du PRODUIT pour tout le reste
  // du run : les mesures de référence de BAS-12, le fixture qui en dérive, et les suites BAS-9
  // qui partagent ce module. Le symptôme serait sorti dans un AUTRE fichier, sous forme d'une
  // longueur qui ne correspond plus — sans que rien ne désigne la cause.
  //
  // ⚠️ `copieSure` (`previewCharge.ts`) plutôt que `structuredClone` nu : c'est l'idiome du
  // produit, et il ne lève jamais.
  for (const cle of clesPortables()) entrees.set(cle, copieSure(defauts[cle]))
  return entrees
}
