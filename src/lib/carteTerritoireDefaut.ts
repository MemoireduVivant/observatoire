// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-carte-mailles-territoire` (B12b) — **LE défaut de la carte du monde
 * TERRITOIRE**, et lui seul.
 *
 * Module PUR, sans MapLibre ni `pool` : il est lu par un Client Component (`ObsMap`), par la
 * page serveur et par une garde statique. Même discipline que
 * [`carteFicheDefaut.ts`](fiches/carteFicheDefaut.ts), dont il est le **frère**, jamais la copie.
 *
 * ─── Pourquoi DEUX modules et non une constante partagée ────────────────────────────────
 *
 * Parce que les deux mondes ne répondent pas à la même question.
 *
 * - **La fiche** a **un** défaut, scalaire : `CARTE_FICHE_DEFAUT = 'mailles'`, pour toutes les
 *   espèces et tous les taxons. Une espèce à 23 observations et une à 400 000 s'ouvrent pareil.
 * - **Le territoire** a un défaut **par type**, et c'est une contrainte mesurée, pas une
 *   préférence de mise en œuvre (§ ci-dessous).
 *
 * ⛔ **Fusionner les deux ne casserait AUCUN test et changerait la carte de tous les
 * territoires** : c'est ce que B10 appelait « le risque le plus discret du lot », et la garde
 * `carteFicheDefautCablage.test.ts` est ce qui le tient. B12b **élargit** son contrat au lieu de
 * poser une valve — le nouvel énoncé est plus fort que l'ancien : *chaque monde déclare son
 * défaut à un seul endroit, et aucun troisième site n'en déclare*.
 *
 * ─── Pourquoi `mailles` sur trois types SEULEMENT, et pas « partout pour l'uniformité » ──
 *
 * B13' a mesuré la couverture de la grille M10 sur les **7 006 territoires servis** d'une instance en service :
 *
 * | type | territoires | mailles M10, **minimum** | médiane | pictogrammes (≤ 1 maille) |
 * |---|---:|---:|---:|---:|
 * | `PNR` | 5 | **27** | 45 | 0 % |
 * | `EPCI` | 90 | **9** | 24 | 0 % |
 * | `RNN` | 11 | **3** | 13 | 0 % |
 * | `COM` | 3 787 | 1 | 4 | 4,3 % |
 * | `ZNIEFF1` | 851 | 1 | 4 | 9,0 % |
 * | `ENS` | 2 262 | 1 | 2 | **19,0 %** |
 *
 * ⛔ **Le geste tentant serait de servir la même vue partout. Il ne casserait rien de visible, et
 * il transformerait la carte de 6 900 territoires sur 7 006 (98,5 %) en pictogramme** de deux à
 * quatre carrés de 100 km² pour un territoire de quelques kilomètres carrés — **sans rien
 * économiser**, puisque leur carte de points est bon marché.
 *
 * ⚠️ **Et la coïncidence n'en est pas une** : les trois types où M10 ne ment pas sont
 * **exactement** ceux dont B12a a mesuré le coût de la carte de points. La même variable gouverne
 * les deux — la taille du territoire. Une commune n'a ni le volume ni la dispersion qui rendent
 * la carte de points chère.
 *
 * ⛔ **La décision se prend AVANT toute requête** (D1). Le geste tentant n° 2 serait de charger
 * les mailles, de compter, puis de replier sur les points quand il y en a trop peu : ce serait
 * l'**aller-retour intégralement perdu** que B1 a mesuré sur *Fringilla coelebs* — 3,88 Mo
 * téléchargés, troncature découverte, bascule, 102 Ko rechargés. Une décision qui ne coûte
 * aucune requête ne doit jamais en coûter une.
 *
 * ⚠️ **Limite DÉCLARÉE** : cette liste est exacte **sur l'instance mesurée**. Elle est une **présomption**
 * sur un tenant plus petit — le tenant INTERREG tient en **17 mailles pour tout son périmètre**.
 * ⛔ Ne pas la « rendre dynamique » pour autant : un seuil évalué à l'exécution coûterait la
 * requête que D1 existe pour éviter. L'item `B10-emprise-minimale` porte déjà la question, avec
 * sa condition de réouverture.
 *
 * ⚠️ **Pas de clé `admin_config`** (D10), refusée à 4 voix sur 4 le 2026-09-15 : elle rendrait
 * configurable le renoncement à l'accélération. Le besoin de démonstration est couvert à coût nul
 * par `?map=points`, honoré sur **tous** les types.
 *
 * ─── L'homonymie, et elle est piégeuse ──────────────────────────────────────────────────
 *
 * ⛔ **`mailles` est DÉJÀ un type de territoire** (`TERRITOIRE_ORDER`, `territoireConfig.ts`) :
 * `type === 'mailles'` désigne **la page d'une maille**, `mode === 'mailles'` désigne **une
 * représentation de carte**. Les deux cohabitent dans les mêmes fichiers, et c'est précisément
 * cette homonymie qui rend la confusion facile à commettre.
 *
 * ⚠️ Conséquence concrète, à ne pas « simplifier » : une page de type `mailles` s'ouvre en
 * **points**, parce qu'une maille ne contient qu'elle-même — une carte de mailles y serait un
 * carré unique, le pictogramme que la table ci-dessus interdit.
 */

/** Les deux représentations de la carte du territoire. */
export type CarteTerritoireMode = 'points' | 'mailles'

/**
 * Les types de territoire qui s'ouvrent en **répartition**.
 *
 * ⛔ Liste FERMÉE, et elle est la seule déclaration du défaut territoire. Un type absent s'ouvre
 * en points — ce qui est le statu quo strict, donc la valeur sûre pour tout type ajouté demain.
 */
export const TYPES_CARTE_MAILLES: ReadonlySet<string> = new Set(['epci', 'pnr', 'rnn'])

/**
 * **LE défaut territoire**, décidé par type et avant toute requête.
 *
 * ⛔ Consommateur UNIQUE : `ObsMap.tsx`. Toute autre lecture est un second défaut.
 *
 * @param type type de territoire, tel qu'il arrive de l'URL (`com`, `epci`, `pnr`…).
 */
export function carteTerritoireDefaut(type: string): CarteTerritoireMode {
  // ⛔ **AUCUNE valve `carte-defaut-exempt` ici, et c'est AC13 qui l'interdit nommément.** Trois
  // caractères auraient suffi à faire taire la garde de B10 sur ces deux lignes, et le lot y
  // aurait perdu son gardien le plus discret pour une commodité. Le contrat a été ÉLARGI à la
  // place : ce fichier est le second — et dernier — module autorisé à déclarer un défaut.
  return TYPES_CARTE_MAILLES.has(type.toLowerCase()) ? 'mailles' : 'points'
}

/**
 * Libellés de la bascule — le MÉTIER, jamais la technique de dessin.
 *
 * ⚠️ **Ils sont nommés d'avance par D7 de B10**, « pour que le couple ne diverge pas par
 * inadvertance » — et ils DIFFÈRENT de ceux de la fiche pour une raison de sens : la fiche montre
 * la **répartition d'un taxon** (« Répartition »), le territoire montre **où les observations se
 * concentrent** chez lui (« Intensité des observations »). Sur une page de territoire,
 * « Répartition » laisserait entendre la répartition d'une espèce.
 *
 * ⛔ **La TAILLE de la grille n'est pas ici**, elle vit dans la légende (AC16) : avec une maille
 * adaptative, l'étiquette varierait d'une page à l'autre et le contrôle lui-même paraîtrait
 * instable. Même règle que sur la fiche.
 */
export const CARTE_TERRITOIRE_LIBELLES: Record<CarteTerritoireMode, string> = {
  points: 'Observations détaillées',
  mailles: 'Intensité des observations',
}

/**
 * Lit le `?map=` d'une URL — **whitelist**, jamais une coercition.
 *
 * `undefined` quand le paramètre est absent **ou** illisible : dans les deux cas la page retombe
 * sur {@link carteTerritoireDefaut}, c'est-à-dire sur ce que le produit a décidé. ⛔ Ne jamais
 * « réparer » une valeur inconnue en la rapprochant d'un mode : un lien forgé ne doit pas pouvoir
 * choisir par accident.
 */
export function parseUrlMapTerritoire(raw: string | undefined | null): CarteTerritoireMode | undefined {
  if (raw === 'points' || raw === 'mailles') return raw
  return undefined
}
