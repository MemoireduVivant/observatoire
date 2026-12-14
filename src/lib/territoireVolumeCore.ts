// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau PUR de la garde de volume territoire — story `backlog-fix-pnr-points-calendar-500` (A5).
 *
 * ⛔ **Aucun `pool` ici, délibérément.** Ce module est consommé par des Client Components
 * (`csvLoader`, `ObsMapLayers`, le calendrier) : la lecture DB vit dans `territoireVolume.ts`,
 * jamais ici. Même partition que `betaFlags.ts` / `betaFeatures.ts` et
 * `statutsConfig.ts` / `statutsConfigServer.ts`.
 *
 * Le POURQUOI de cette garde — les 94,9 s mesurées, les deux `500` de production, les trois
 * hypothèses écartées — est écrit une seule fois, dans `territoireVolume.ts`.
 */

/**
 * Seuil de dégradation honnête, en nombre d'observations de la zone.
 *
 * **Calé sur deux chiffres mesurés le 2026-09-13**, pas sur une intuition :
 *   • `pnr`/`FR8000057` (PNR Baie de Somme) …… **509 447** — la panne, 94,9 s à froid ;
 *   • `epci`/`200070936` (CC Ponthieu-Marquenterre) …… **275 457** — le plus gros
 *     territoire servi sans incident connu, mesuré à **2 976 ms**.
 *
 * À 300 000, la garde écarte **2 zones sur ~7 000** (PNR Baie de Somme 509 447 et
 * PNR Scarpe-Escaut 333 027) et laisse passer PNR Avesnois (273 783, mesuré 3 950 ms).
 *
 * ⚠️ **`nb_obs` de la VM SOUS-ESTIMAIT systématiquement le volume réel des observations brutes**
 * (les VMs `observatoire_*` filtrent absences et statuts invalides, les deux routes gardées
 * lisaient les observations sans ce filtre ; depuis la série `backlog-sensibilite`, elles lisent
 * la couche de diffusion). Sur FR8000057 l'écart mesuré est de **3 lignes** (509 447 contre
 * 509 444 appariées), mais rien ne garantit qu'il reste faible sur un autre tenant.
 * ⇒ C'est un **proxy suffisant pour trancher « gros ou pas »**, jamais un chiffre à afficher.
 *
 * ⚠️ **L'écart joue AUSSI dans l'autre sens, et celui-là n'est borné par rien** : `nb_obs`
 * ignore le **périmètre de règnes du tenant** (`perimetre_regnes`), que les deux routes
 * gardées appliquent pourtant, elles (`sqlFiltreRegne` / `sqlPerimetreRegne`). Les VMs
 * pré-agrégées n'ont pas de colonne `regne` — docs/admin-config/perimetre-regnes.md le dit — donc sur une instance
 * **flore** servie par une base qui porte aussi la faune, la garde peut lire 400 000 et
 * refuser une requête qui n'aurait rendu que les 12 000 lignes du périmètre, en quelques
 * centaines de millisecondes. Le visiteur lit « trop d'observations » sur un territoire
 * parfaitement servable, **et aucun test ne rougit** (la branche configurée n'est pas
 * couvrable en E2E, serveur Playwright sans DB). ⛔ Sur une instance au périmètre libre,
 * l'écart est **nul** — c'est pourquoi le sujet n'est pas fermé ici : le fermer demanderait
 * d'injecter le périmètre au BUILD des VMs, ce que la story s'interdit (« elle n'ajoute aucune
 * vue matérialisée »). À rouvrir le jour où un tenant à périmètre restreint porte une zone
 * au-dessus du seuil. Relevé en revue adverse le 2026-09-13.
 *
 * ⚠️ **Le nom dit `POINTS`, la portée est plus large** : cette constante gouverne aussi
 * `/api/territoires/calendar`, qui n'affiche aucun point. Ne pas en déduire que le calendrier
 * aurait son propre seuil — il n'en a pas, et lui en donner un ferait diverger les deux blocs
 * de la même page.
 */
export const TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD = 300_000

/** Décision de la garde. `nbObs: null` ⇒ **pas de décision** (comportement d'avant la story). */
export interface DecisionVolumeTerritoire {
  tooLarge: boolean
  nbObs: number | null
}

/**
 * Tranche à partir d'un `nb_obs` **déjà lu** — la moitié pure de `decideVolumeTerritoire`.
 *
 * ⚠️ **`fail-open` = repli sur le STATU QUO**, comme `getDefaultWorld` et `resolveLayersConfig`,
 * **pas** comme `resolveBetaFeatures` (OFF). Sans chiffre (`null`), on sert **comme avant la
 * story** : dégrader par défaut punirait tout le parc pour deux zones.
 *
 * Le seuil est une **borne basse stricte** (`>`) : une zone pile au seuil est encore servie.
 */
export function decideDepuisNbObs(nbObs: number | null): DecisionVolumeTerritoire {
  if (nbObs === null) return { tooLarge: false, nbObs: null }
  return { tooLarge: nbObs > TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD, nbObs }
}

/**
 * Pourquoi la route sert un état dégradé. **Deux raisons, jamais confondues** :
 *
 * · `'volume'` — la garde a REFUSÉ d'exécuter la requête, sur un chiffre qu'elle a lu.
 *   Elle sait pourquoi, et `nbObs` le dit.
 * · `'coupure'` — la requête est PARTIE et la ceinture l'a coupée (`57014`). On ne sait
 *   que ça : `nbObs` vaut `null`, parce qu'on ne l'a pas mesuré.
 *
 * ⛔ Les fusionner en un seul booléen `tooLarge` ferait mentir le second cas : une coupure
 * n'est pas une preuve de volume (elle peut venir d'un verrou, d'un cache froid, d'un
 * voisin bruyant sur la base partagée). L'UI rend le même état ; les journaux, non.
 */
export type RaisonDegradation = 'volume' | 'coupure'

/** Marqueur porté par le payload des deux routes gardées. */
export interface DegradeTerritoire {
  raison: RaisonDegradation
  /** Volume connu de la zone, `null` quand la raison est `'coupure'`. */
  nbObs: number | null
  /** Le seuil qui a tranché — présent pour que le journal et l'UI parlent du même chiffre. */
  seuil: number
}

/** Construit le marqueur, seuil inclus, pour n'avoir qu'un endroit qui le nomme. */
export function marqueurDegrade(raison: RaisonDegradation, nbObs: number | null): DegradeTerritoire {
  return { raison, nbObs, seuil: TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD }
}

/**
 * Normalise un marqueur `degrade` reçu **du réseau**, avant tout rendu.
 *
 * ⛔ **Le client ne doit jamais faire confiance à la FORME du payload**, et ce n'est pas une
 * précaution théorique : le loader du calendrier documente lui-même la fenêtre de bascule
 * d'un déploiement, où une version intermédiaire du serveur peut servir un marqueur
 * incomplet. Un `{ raison: 'volume', seuil: 300000 }` sans `nbObs` passait le test
 * `degrade.nbObs !== null` (`undefined !== null` est **vrai**), puis
 * `undefined.toLocaleString('fr-FR')` levait un `TypeError` **au rendu**. Sur la carte,
 * l'encart n'est sous aucun `DashboardErrorBoundary` : la page entière tombait.
 * Relevé en revue adverse le 2026-09-13.
 *
 * Rend `null` dès que la raison n'est pas l'une des deux reconnues (un marqueur qu'on ne
 * sait pas lire ne doit pas devenir un encart au texte deviné), et **substitue le seuil
 * courant** quand il manque — il ne sert qu'à être affiché.
 */
export function normaliseDegrade(brut: unknown): DegradeTerritoire | null {
  if (!brut || typeof brut !== 'object') return null
  const { raison, nbObs, seuil } = brut as Record<string, unknown>
  if (raison !== 'volume' && raison !== 'coupure') return null
  return {
    raison,
    nbObs: typeof nbObs === 'number' && Number.isFinite(nbObs) ? nbObs : null,
    seuil:
      typeof seuil === 'number' && Number.isFinite(seuil)
        ? seuil
        : TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD,
  }
}

/**
 * En-têtes de cache d'une réponse dégradée. **Le choix diffère selon la raison, et c'est le
 * point le plus facile à rater** :
 *
 * · `'volume'` se cache, mais **COURT** (5 min) — voir l'avertissement ci-dessous ;
 * · `'coupure'` est un **incident transitoire** ⇒ `no-store`. Lui appliquer les 24 h de
 *   `CACHE_AGGREGATES` figerait l'état dégradé d'un territoire qui fonctionne, pour un jour
 *   entier, à cause d'une seule requête malchanceuse — et personne ne saurait pourquoi.
 *
 * ⛔ **`'volume'` a porté `CACHE_AGGREGATES` (24 h + 7 j de `stale-while-revalidate`), et
 * c'était faux.** Le raisonnement était « c'est un état stable, il ne change qu'au `REFRESH`
 * de la VM » — il oubliait que le prédicat a **deux moitiés**, et que la seconde, le seuil,
 * vit dans le CODE. Un déploiement qui relève `TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD`
 * laissait donc le CDN servir l'encart « au-delà du seuil » **jusqu'à 24 h après le
 * correctif**, et jusqu'à 7 jours en `stale-while-revalidate` : l'exploitant déploie,
 * recharge, voit le même écran, et n'a aucun moyen de distinguer « mon correctif n'a pas
 * marché » de « c'est le cache ». Le fichier tenait déjà ce raisonnement trois lignes plus
 * haut, pour le chemin tronqué, en `no-store`.
 * ⚠️ **Le cache court ne coûte rien** : produire cette réponse, c'est **une seule lecture
 * indexée** de `territoire_stats_summary` — la requête chère n'est justement pas lancée.
 * Les 5 minutes ne servent qu'à absorber une rafale. Relevé en revue adverse le 2026-09-13.
 */
const CACHE_DEGRADE_VOLUME_S = 300

export function entetesDegrade(raison: RaisonDegradation): Record<string, string> {
  return raison === 'volume'
    ? {
        'Cache-Control':
          `public, max-age=${CACHE_DEGRADE_VOLUME_S}, s-maxage=${CACHE_DEGRADE_VOLUME_S}`,
      }
    : { 'Cache-Control': 'no-store' }
}
