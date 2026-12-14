// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Rollup quotidien de l'analytics — **helpers PURS, testables hors DB** (story analytics-3,
 * AC3/AC5). Aucun `pool` ici : l'exécution (mémo un-par-jour-par-process, fail-safe) vit
 * dans `src/lib/analytics/rollupRunner.ts`, server-only. Même discipline
 * qu'`analyticsConfigCore.ts` (pur) ↔ `analyticsConfig.ts` (résolveur `pool`).
 *
 * ⚠️ **Trois vérités de comptage cousues dans ce fichier** — leur violation ne casse rien,
 * elle produit un chiffre plausible et faux, montré à un élu :
 *
 *  1. **`nb_visitors` est un `COUNT(DISTINCT)` : il NE SE SOMME PAS** à travers les `target`
 *     ni à travers les `event_type`. La ligne sentinelle `target = '*'` existe exactement
 *     pour ça — c'est la seule source honnête d'un décompte de visiteurs. Il se somme
 *     EXACTEMENT à travers les `device` (`device` est dérivé du même user-agent que
 *     `visitor_hash` ⇒ un hash n'apparaît que sur un device, ensembles disjoints) et à
 *     travers les JOURS — cette dernière somme étant précisément ce qui produit des
 *     **visites** et non des personnes.
 *  2. **Le chiffre montré à un humain est un `nb_visitors`**, jamais un `nb_events` — sauf
 *     « pages explorées », qui compte assumément des consultations, et « vues intégrées »
 *     (une iframe n'est pas une visite).
 *  3. **La journée est parisienne** (`src/lib/analytics/jour.ts`), des deux côtés : le
 *     `GROUP BY` du rollup et la rotation du sel de `visitor_hash`.
 *  4. **Les bots ne sont pas de la fréquentation** (`DEVICE_BOT`) : ils sont retirés de tout
 *     chiffre de vitrine et conservés dans le seul `<details>` technique. Un balayage de
 *     crawler qui gonfle le chiffre servi à un élu est la même faute de véracité que compter
 *     les visites de l'administrateur — exclues, elles, dès analytics-2.
 */
import { ANALYTICS_TIMEZONE } from './jour'
import { PETIT_ECHANTILLON_SEUIL } from './phrase'
import { isAcceptableTarget } from './targetGrammar'
import type { AnalyticsEventType } from '@/lib/analyticsConfigCore'

// ─── Formes de données ───────────────────────────────────────────────────────

/** Une ligne de `${vm('analytics_daily')}`. `target = '*'` = agrégat toutes cibles. */
export interface AnalyticsDailyRow {
  /** `YYYY-MM-DD`, journée **Europe/Paris**. */
  jour: string
  event_type: string
  /** `'*'` = sentinelle d'agrégat ; `''` = target absent à l'ingestion. */
  target: string
  /** `'mobile' | 'desktop' | 'bot' | 'inconnu'`. */
  device: string
  nb_events: number
  nb_visitors: number
}

export interface SeriePoint {
  /** `YYYY-MM`. */
  mois: string
  visites: number
}

/** Une cible d'interaction interne (clé de filtre ou de visu) et son compteur. */
export interface CibleInterne {
  target: string
  evenements: number
  visiteurs: number
}

export interface AnalyticsTechnique {
  parJour: { jour: string; visites: number; pages: number }[]
  parDevice: { device: string; visites: number }[]
  parEventType: { eventType: string; evenements: number; visiteurs: number }[]
  topCibles: { eventType: string; target: string; evenements: number; visiteurs: number }[]
  /**
   * Interactions internes, story analytics-4 — **agrégat B**. Compteur SIMPLE par cible
   * (jamais une distribution de combinaisons de filtres, qui serait chère et analytique) :
   *   `parFiltre` = `event_type = 'filter_apply'` (clé d'axe filtré) ;
   *   `parStat`   = `event_type = 'stat_toggle'`  (clé de visu basculée).
   *
   * ⚠️ **Ce que ces listes ne disent PAS.** Elles n'énumèrent que les cibles **présentes** dans
   * `analytics_daily` : une visu basculée **zéro** fois n'y a aucune ligne, donc n'apparaît pas
   * — pas même en fin de liste. Répondre à « ce graphe n'est jamais ouvert » demande de
   * soustraire cette liste du registre (`STATS_REGISTRY` / `FICHE_VISU_REGISTRY`), ce que
   * l'écran **ne fait pas** : il dit « une clé absente n'a reçu aucune activation ». La
   * non-troncature (ci-dessous) sert la queue de distribution des cibles **peu** utilisées,
   * qui est un signal voisin — pas le même.
   *
   * ⚠️ **Plafond LARGE (`CIBLES_INTERNES_MAX`), pas de non-troncature.** L'argument « le
   * vocabulaire est fermé et petit (~80 clés) » est vrai des **émetteurs du dépôt**, jamais de
   * la **table** : `POST /api/track` est public et n'exige qu'un `SAFE_TOKEN` (pas une
   * appartenance au registre), et `analytics_events` n'est **jamais purgée**. Sans plafond, un
   * script qui poste 50 000 `target` distincts fait rendre 50 000 `<tr>` à l'écran admin — la
   * seule charge utile de la page dont la taille serait pilotée par l'extérieur (`parJour` ≤ 31,
   * `parDevice` ≤ 4, `topCibles` ≤ 10). Le plafond est ~2,5× le vocabulaire réel : il ne coupe
   * jamais un cas légitime, et la troncature n'est PAS silencieuse (l'écran l'annonce).
   *
   * ⚠️ **Réservés au `<details>` technique, jamais à la vitrine.** Un `filter_apply` n'est pas
   * une visite : ces nombres ne rejoignent aucun KPI, aucune carte, aucune phrase copiable.
   */
  parFiltre: CibleInterne[]
  parStat: CibleInterne[]
}

export interface AnalyticsKpi {
  mois: string
  enCours: boolean
  vide: boolean
  visites: number
  visitesMoisPrecedent: number | null
  deltaPct: number | null
  visitesParJourMoyen: number
  pagesExplorees: number
  pctMobile: number | null
  vuesEmbed: number
  /** Identité résolue par la route (`taxonomie.taxref`) — ici, seulement le cd_ref + le score. */
  vedette: { cdRef: number; nbVues: number } | null
  /**
   * Les `VEDETTE_CANDIDATS` premières fiches du mois, ordre décroissant.
   *
   * ⚠️ **Pourquoi une LISTE et pas seulement `vedette`.** `fiche_view` est émis aussi bien par
   * `/espece/[cd_ref]` que par `/taxon/[rang]/[cd_ref]` (cf. `useTrackFicheView`), et le grain
   * de `analytics_daily` **ne porte pas `meta.rang`** : le discriminant est perdu au rollup.
   * Sans cette liste, la carte titrée « **Espèce** vedette » pourrait annoncer « Oiseaux »
   * (classe `Aves`) — et la phrase copiable, collée dans un mail à un élu, avec elle. La route
   * filtre ces candidats sur `id_rang` (`taxonomie.taxref`) et retient le premier qui est
   * réellement une espèce ; à défaut, la carte tombe sur son état d'attente.
   */
  vedetteCandidats: { cdRef: number; nbVues: number }[]
  /** Cible la plus consultée du mois (chemin normalisé), pour la version longue de la phrase. */
  ficheTop: string | null
  serie: SeriePoint[]
  technique: AnalyticsTechnique
}

/** Sentinelle d'agrégat toutes cibles confondues. */
export const TARGET_SENTINELLE = '*'

/** Nombre de points de la sparkline (mois demandé inclus). */
export const SERIE_MOIS = 6

/** Taille du « top des cibles » du bloc technique. */
const TOP_CIBLES = 10

/**
 * Plafond des listes d'interactions internes (`parFiltre`/`parStat`, story analytics-4).
 *
 * ~2,5× le vocabulaire réel du dépôt (~20 clés de filtre + ~60 de visu) : assez large pour
 * n'écraser AUCUN cas légitime — queue de distribution comprise, qui est l'information utile —
 * et assez borné pour qu'une cardinalité venue de l'extérieur (`POST /api/track` est public,
 * `analytics_events` n'est jamais purgée) ne puisse pas faire rendre des dizaines de milliers de
 * lignes à l'écran admin. Exporté : l'UI en a besoin pour **annoncer** la troncature plutôt que
 * de la taire.
 */
export const CIBLES_INTERNES_MAX = 200

/** Nombre de fiches candidates au titre de vedette remontées à la route (cf. `vedetteCandidats`). */
export const VEDETTE_CANDIDATS = 5

/**
 * Device des requêtes non humaines (`deviceFromUserAgent`, `src/lib/analytics/hash.ts`).
 *
 * ⚠️ **Exclu de TOUT chiffre de la vitrine** — visites, pages explorées, dénominateur de la
 * part mobile, série, détail par jour. Un balayage de crawler est du trafic, pas de la
 * fréquentation : le compter gonflerait le chiffre servi au chargé de mission comme argument
 * auprès de son élu. C'est le même grief de véracité qui a fait exclure `/admin` de la mesure
 * en analytics-2 — il vaut à l'identique pour les machines. Les bots restent visibles dans le
 * `<details>` technique (ligne « Par appareil ») : le cambouis est assumé, la vitrine non.
 */
export const DEVICE_BOT = 'bot'

/**
 * Séparateur des clés composites internes (`event_type` × `target`).
 *
 * ⚠️ **Jamais un espace.** `analytics_events` n'est **jamais purgée** (décision PO) et son
 * ingestion n'avait AUCUNE grammaire avant analytics-3 : des `target` legacy contenant des
 * espaces sont roulés tels quels. Un `split(' ')` tronquerait leur affichage au premier
 * espace et confondrait deux cibles distinctes. `\u0000` n'appartient à l'alphabet d'aucun
 * `target`, passé ou futur.
 */
const CLE_SEP = '\u0000'

// ─── 1) SQL d'upsert ─────────────────────────────────────────────────────────

/**
 * SQL d'**upsert incrémental à deux niveaux** : détail par `target` + ligne sentinelle
 * `'*'`, en un seul passage (`GROUPING SETS`).
 *
 * `rawTable` / `dailyTable` sont des noms résolus par `vm()` côté appelant — **jamais** des
 * entrées utilisateur (INV-003) ; leur interpolation est celle des constantes serveur, comme
 * pour les VMs territoire. La borne temporelle, elle, est un **paramètre positionnel `$1`**.
 *
 * ⚠️ Le filtre porte sur `ts` (et non sur `(ts AT TIME ZONE …)::date`), converti depuis le
 * jour parisien : c'est ce qui le rend *sargable* sur `idx_analytics_events_ts`. Filtrer sur
 * l'expression de date forcerait un Seq Scan de tout l'historique — le coût que la table
 * incrémentale existe pour éviter.
 *
 * `$1 = NULL` ⇒ aucune borne : tout l'historique. En pratique la borne du premier passage
 * vient de `bornePremierPassage()` (cf. plus bas) — le `NULL` reste supporté pour les tests
 * et pour un rattrapage manuel.
 *
 * ⚠️⚠️ **Le `target` littéral `'*'` est ÉCARTÉ de la CTE, et ce n'est pas de la paranoïa.**
 * Les deux `GROUPING SETS` produisent, pour un même `(jour, event_type, device)`, une ligne
 * de détail ET la ligne d'agrégat `'*'`. Si une ligne brute porte littéralement `target = '*'`,
 * les deux collisionnent **dans le même INSERT** ⇒ PostgreSQL `21000 — ON CONFLICT DO UPDATE
 * command cannot affect row a second time`. L'erreur est avalée par `rollupRunner` ⇒
 * `analytics_daily` n'est **plus jamais alimentée**, sur tout l'historique, **sans un log**,
 * et l'écran affiche « Vos premières statistiques apparaîtront ici » pour toujours.
 * La grammaire d'ingestion (`isAcceptableTarget`) rend ce `target` impossible **depuis**
 * analytics-3 — mais `analytics_events` n'est JAMAIS purgée (décision PO) et analytics-1/2
 * acceptaient n'importe quelle chaîne : un seul `curl` historique suffirait. Une ligne de
 * `WHERE` contre un rayon de souffle total.
 */
export function buildRollupUpsertSql(rawTable: string, dailyTable: string): string {
  return `
    WITH e AS (
      SELECT
        (ts AT TIME ZONE '${ANALYTICS_TIMEZONE}')::date AS jour,
        event_type,
        COALESCE(target, '')        AS target,
        COALESCE(device, 'inconnu') AS device,
        visitor_hash
      FROM ${rawTable}
      WHERE COALESCE(target, '') <> '${TARGET_SENTINELLE}'
        AND ($1::date IS NULL
             OR ts >= ($1::date::timestamp AT TIME ZONE '${ANALYTICS_TIMEZONE}'))
    )
    INSERT INTO ${dailyTable} (jour, event_type, target, device, nb_events, nb_visitors)
    SELECT
      jour,
      event_type,
      CASE WHEN GROUPING(target) = 1 THEN '${TARGET_SENTINELLE}' ELSE target END AS target,
      device,
      COUNT(*)::int                        AS nb_events,
      COUNT(DISTINCT visitor_hash)::int    AS nb_visitors
    FROM e
    GROUP BY GROUPING SETS (
      (jour, event_type, target, device),
      (jour, event_type, device)
    )
    ON CONFLICT (jour, event_type, target, device) DO UPDATE
      SET nb_events   = EXCLUDED.nb_events,
          nb_visitors = EXCLUDED.nb_visitors
  `
}

// ─── 1 bis) SQL de LECTURE — rollup UNIQUEMENT ───────────────────────────────

/**
 * `2026-07` → `2026-07-01`. Les bornes de fenêtre sont des jours, pas des mois : la colonne
 * `jour` est une `date`, et comparer `jour >= '2026-07-01'` reste sargable sur son index.
 */
export function premierJourDuMois(moisISO: string): string {
  return `${moisISO}-01`
}

/**
 * Détail COMPLET (toutes cibles, tous types) sur `[$1, $2[` — la route y met le mois demandé
 * ET le mois précédent : le premier alimente les 4 KPI et le bloc technique, le second le
 * delta. Deux mois de détail sont le bon compromis (quelques milliers de lignes) ; six mois
 * de détail ne le seraient pas.
 */
export function buildDailyDetailSql(dailyTable: string): string {
  return `
    SELECT jour::text AS jour, event_type, target, device, nb_events, nb_visitors
    FROM ${dailyTable}
    WHERE jour >= $1::date AND jour < $2::date
  `
}

/**
 * Complément de série : **seulement** les lignes sentinelles `page_view` des mois antérieurs
 * au mois précédent. Disjoint de `buildDailyDetailSql` par construction (`jour < $2`) ⇒ les
 * deux jeux se concatènent sans doublon, et `visitesDuMois` ne compte jamais deux fois.
 */
export function buildDailySerieSql(dailyTable: string): string {
  return `
    SELECT jour::text AS jour, event_type, target, device, nb_events, nb_visitors
    FROM ${dailyTable}
    WHERE jour >= $1::date AND jour < $2::date
      AND event_type = 'page_view' AND target = '${TARGET_SENTINELLE}'
  `
}

// ─── 2) Borne basse à recalculer ─────────────────────────────────────────────

/**
 * Borne basse (INCLUSIVE) des jours à recalculer, ou `null` pour tout l'historique.
 *
 * ⚠️ **`lastRolledDay` est INCLUS, et ce n'est pas une approximation.** Ce jour-là était
 * *partiel* au passage précédent (le rollup a tourné à 9 h ; la journée s'est poursuivie).
 * L'exclure figerait éternellement le tenant sur les visites d'avant 9 h — un chiffre
 * plausible, stable, et faux.
 *
 * Le garde-fou `todayISO` couvre l'horloge décalée / les données futures : si le dernier
 * jour roulé est postérieur à aujourd'hui, on redescend à aujourd'hui, sinon le jour courant
 * ne serait jamais recalculé.
 */
export function computeRollupFrom(lastRolledDay: string | null, todayISO: string): string | null {
  if (lastRolledDay === null) return null
  return lastRolledDay < todayISO ? lastRolledDay : todayISO
}

/**
 * Borne basse du **tout premier passage** (table de rollup vide) : le 1er jour du plus ancien
 * mois que l'écran sait afficher.
 *
 * ⚠️ **Pourquoi ne PAS laisser `null` (= tout l'historique) atteindre la production.**
 * `analytics_events` n'est jamais purgée (décision PO « pas de limite »). Sur une instance en
 * service depuis des mois où l'on vient d'exécuter `create_web_analytics_daily.sql` — le cas
 * NOMINAL, puisque le seed est explicitement « différable » — le premier passage devient un
 * `COUNT(DISTINCT)` sur deux `GROUPING SETS` de **tout** l'historique, **attendu (`await`)
 * dans la requête HTTP**, sans timeout (`queryWithTimeout` est proscrit ici, pool `max: 5`).
 * L'admin reçoit un timeout de plateforme, le mémo est purgé, et le chargement suivant
 * recommence à l'identique : l'écran ne s'ouvre jamais.
 *
 * Rien n'est perdu : la vitrine ne sait afficher que `SERIE_MOIS` mois. Ce qui est plus ancien
 * n'est lisible nulle part, donc ne mérite pas d'être roulé — et à partir du deuxième passage,
 * `computeRollupFrom` prend le relais, chaque mois nouvellement roulé restant en base à jamais
 * (la table n'est jamais tronquée).
 */
export function bornePremierPassage(todayISO: string): string {
  return `${moisMoins(todayISO.slice(0, 7), SERIE_MOIS - 1)}-01`
}

// ─── 3) Dérivation des KPI ───────────────────────────────────────────────────

/**
 * Somme de `nb_visitors` sur les lignes sentinelles `page_view` d'un mois donné, **bots
 * exclus** (cf. `DEVICE_BOT`) — même définition que le KPI « Visites », pour que la série de
 * la sparkline et la carte ne racontent pas deux histoires différentes.
 */
function visitesDuMois(rows: AnalyticsDailyRow[], moisISO: string): number {
  return rows
    .filter(
      (r) =>
        r.event_type === 'page_view' &&
        r.target === TARGET_SENTINELLE &&
        r.device !== DEVICE_BOT &&
        r.jour.startsWith(moisISO),
    )
    .reduce((n, r) => n + r.nb_visitors, 0)
}

/** `2026-07` → `2026-06`. */
function moisMoins(moisISO: string, n: number): string {
  const [a, m] = moisISO.split('-').map(Number)
  const total = a * 12 + (m - 1) - n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

/** Nombre de jours du mois `YYYY-MM`. */
function joursDansLeMois(moisISO: string): number {
  const [a, m] = moisISO.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).getUTCDate()
}

/** Additionne dans une Map indexée. */
function accumule<K>(map: Map<K, number>, cle: K, valeur: number): void {
  map.set(cle, (map.get(cle) ?? 0) + valeur)
}

/**
 * Dérive les 4 KPI, la série 6 mois et le bloc technique à partir des lignes de rollup.
 *
 * `rows` doit contenir : le **détail complet** du mois demandé et du mois précédent, plus
 * les lignes sentinelles `page_view` des 4 mois antérieurs (cf. la route, qui fait deux
 * requêtes disjointes pour éviter de rapatrier 6 mois de détail).
 *
 * Fonction **totale** : jamais de `NaN`, jamais d'`Infinity`, jamais de division par zéro —
 * un ratio indéfini vaut `null` (l'UI affiche « — »), jamais `0 %`.
 */
export function kpiFromDailyRows(
  rows: AnalyticsDailyRow[],
  moisISO: string,
  todayISO: string,
): AnalyticsKpi {
  const duMois = rows.filter((r) => r.jour.startsWith(moisISO))
  const enCours = todayISO.slice(0, 7) === moisISO

  // Lignes sentinelles page_view du mois — la SEULE base d'un décompte de visiteurs.
  // ⚠️ TOUTES devices confondues : sert le `<details>` technique, pas la vitrine.
  const sentinellesToutes = duMois.filter(
    (r) => r.event_type === 'page_view' && r.target === TARGET_SENTINELLE,
  )
  // ⚠️ **Bots retirés ICI, une fois** : tout ce qui descend de `sentinelles` est un chiffre de
  // vitrine (visites, pages, part mobile, série, détail par jour). Cf. `DEVICE_BOT`.
  const sentinelles = sentinellesToutes.filter((r) => r.device !== DEVICE_BOT)

  const visites = sentinelles.reduce((n, r) => n + r.nb_visitors, 0)
  const pagesExplorees = sentinelles.reduce((n, r) => n + r.nb_events, 0)

  // ── Mois précédent + delta ────────────────────────────────────────────────
  const moisPrec = moisMoins(moisISO, 1)
  const aDesLignesMoisPrec = rows.some(
    (r) =>
      r.event_type === 'page_view' &&
      r.target === TARGET_SENTINELLE &&
      r.device !== DEVICE_BOT &&
      r.jour.startsWith(moisPrec),
  )
  const visitesMoisPrecedent = aDesLignesMoisPrec ? visitesDuMois(rows, moisPrec) : null

  // Trois raisons — et trois seulement — de ne pas publier de pourcentage :
  //   (a) le mois affiché est EN COURS : un mois partiel comparé à un mois complet recule
  //       mécaniquement (AC6d) ;
  //   (b) le mois comparé est un PETIT ÉCHANTILLON : « +300 % » sur 3→12 (AC6c) ;
  //   (c) il n'y a rien à comparer.
  const deltaPct =
    enCours || visitesMoisPrecedent === null || visitesMoisPrecedent < PETIT_ECHANTILLON_SEUIL
      ? null
      : Math.round(((visites - visitesMoisPrecedent) / visitesMoisPrecedent) * 100)

  // ── Moyenne par jour ──────────────────────────────────────────────────────
  // Sur le mois en cours, on divise par les jours ÉCOULÉS : diviser par 31 le 2 du mois
  // rendrait une moyenne mécaniquement famélique — vraie au sens arithmétique, trompeuse.
  const joursDenominateur = enCours
    ? Math.max(1, Number(todayISO.slice(8, 10)))
    : joursDansLeMois(moisISO)
  const visitesParJourMoyen = Math.round(visites / joursDenominateur)

  // ── Part mobile ───────────────────────────────────────────────────────────
  const visitesMobile = sentinelles
    .filter((r) => r.device === 'mobile')
    .reduce((n, r) => n + r.nb_visitors, 0)
  const pctMobile = visites > 0 ? Math.round((visitesMobile / visites) * 100) : null

  // ── Embed : compté en ÉVÉNEMENTS, à part ─────────────────────────────────
  // Chaque iframe est un document, donc un `page_view` : ce n'est pas une visite humaine.
  // Le chiffre reste montré (rayonnement réel sur un site partenaire) mais dans sa propre
  // micro-ligne, jamais noyé dans « visites » (dette assumée d'analytics-2).
  // ⚠️ `=== '/embed'` ou préfixe suivi d'un `/` — jamais un `startsWith('/embed')` nu, qui
  // happerait une future route `/embedded-…`. Même discipline qu'`EXCLUDED_PREFIXES`.
  const vuesEmbed = duMois
    .filter(
      (r) =>
        r.event_type === 'page_view' &&
        r.target !== TARGET_SENTINELLE &&
        (r.target === '/embed' || r.target.startsWith('/embed/')),
    )
    .reduce((n, r) => n + r.nb_events, 0)

  // ── Fiches vedettes : par nb_visitors, JAMAIS nb_events ───────────────────
  // Deux visites d'un même curieux ne font pas une vedette.
  const parFiche = new Map<string, { evenements: number; visiteurs: number }>()
  for (const r of duMois) {
    if (r.event_type !== 'fiche_view' || r.target === TARGET_SENTINELLE) continue
    if (!/^\d+$/.test(r.target)) continue // `fiche_view` porte un cd_ref ; le reste est ignoré
    const acc = parFiche.get(r.target) ?? { evenements: 0, visiteurs: 0 }
    acc.evenements += r.nb_events
    acc.visiteurs += r.nb_visitors
    parFiche.set(r.target, acc)
  }
  // ⚠️ **Tri TOTALEMENT déterministe, départages compris.** L'ordre d'itération d'une `Map`
  // est celui de l'insertion, donc celui des lignes rendues par un `SELECT` **sans ORDER BY** :
  // à égalité de visiteurs, la vedette changerait d'un rechargement à l'autre — y compris
  // entre le moment où le chargé de mission copie sa phrase et celui où il la relit.
  // Départage : visiteurs, puis événements, puis le plus petit `cd_ref`.
  const vedetteCandidats = [...parFiche.entries()]
    .map(([target, acc]) => ({ cdRef: Number(target), nbVues: acc.visiteurs, ev: acc.evenements }))
    .sort((a, b) => b.nbVues - a.nbVues || b.ev - a.ev || a.cdRef - b.cdRef)
    .slice(0, VEDETTE_CANDIDATS)
    .map(({ cdRef, nbVues }) => ({ cdRef, nbVues }))
  const vedette: AnalyticsKpi['vedette'] = vedetteCandidats[0] ?? null

  // ── Bloc technique ────────────────────────────────────────────────────────
  const parJourMap = new Map<string, { visites: number; pages: number }>()
  for (const r of sentinelles) {
    const acc = parJourMap.get(r.jour) ?? { visites: 0, pages: 0 }
    acc.visites += r.nb_visitors
    acc.pages += r.nb_events
    parJourMap.set(r.jour, acc)
  }
  const parJour = [...parJourMap.entries()]
    .map(([jour, v]) => ({ jour, ...v }))
    .sort((a, b) => a.jour.localeCompare(b.jour))

  // ⚠️ Seule ligne du fichier à repartir de `sentinellesToutes` : le `<details>` technique doit
  // MONTRER les bots (c'est le cambouis assumé, et c'est ce qui explique au tenant l'écart
  // entre la vitrine et un compteur serveur brut). La vitrine, elle, ne les compte jamais.
  const parDeviceMap = new Map<string, number>()
  for (const r of sentinellesToutes) accumule(parDeviceMap, r.device, r.nb_visitors)
  const parDevice = [...parDeviceMap.entries()]
    .map(([device, visites_]) => ({ device, visites: visites_ }))
    .sort((a, b) => b.visites - a.visites)

  const parTypeMap = new Map<string, { evenements: number; visiteurs: number }>()
  for (const r of duMois) {
    if (r.target !== TARGET_SENTINELLE) continue
    const acc = parTypeMap.get(r.event_type) ?? { evenements: 0, visiteurs: 0 }
    acc.evenements += r.nb_events
    acc.visiteurs += r.nb_visitors
    parTypeMap.set(r.event_type, acc)
  }
  const parEventType = [...parTypeMap.entries()]
    .map(([eventType, v]) => ({ eventType, ...v }))
    .sort((a, b) => b.evenements - a.evenements)

  // ⚠️ **Filtre de grammaire à la LECTURE, pas seulement à l'ingestion.** `isAcceptableTarget`
  // ne protège que les lignes écrites DEPUIS analytics-3 ; `analytics_events` n'est jamais
  // purgée et analytics-1/2 acceptaient n'importe quelle chaîne. Sans ce filtre, une valeur
  // legacy hors vocabulaire (adresse mail, HTML, texte libre) serait **publiée par l'écran de
  // la story même qui l'a interdite**, sous les yeux de tout admin. Esprit d'INV-006 : ce que
  // le serveur refuse d'accepter, l'UI refuse aussi de l'afficher.
  const parCibleMap = new Map<string, { evenements: number; visiteurs: number }>()
  for (const r of duMois) {
    if (r.target === TARGET_SENTINELLE || r.target === '') continue
    if (!isAcceptableTarget(r.event_type as AnalyticsEventType, r.target)) continue
    const cle = `${r.event_type}${CLE_SEP}${r.target}`
    const acc = parCibleMap.get(cle) ?? { evenements: 0, visiteurs: 0 }
    acc.evenements += r.nb_events
    acc.visiteurs += r.nb_visitors
    parCibleMap.set(cle, acc)
  }
  const ciblesTriees = [...parCibleMap.entries()]
    .map(([cle, v]) => {
      const sep = cle.indexOf(CLE_SEP)
      return { eventType: cle.slice(0, sep), target: cle.slice(sep + 1), ...v }
    })
    .sort((a, b) => b.visiteurs - a.visiteurs || a.target.localeCompare(b.target))

  const topCibles = ciblesTriees.slice(0, TOP_CIBLES)

  // ── Agrégat B : interactions internes (story analytics-4) ─────────────────
  // ⚠️ **Dérivé de `ciblesTriees`, PAS d'un second parcours ni d'un second lecteur de
  // `analytics_daily`.** Deux raisons, dans cet ordre :
  //  1. le candidat-invariant « tout chiffre montré à un humain est un `nb_visitors` » a été
  //     REFUSÉ en analytics-3 au motif explicite que `kpiFromDailyRows` est le SEUL
  //     consommateur de la table (le bruit de ses tests suffit alors à garder la règle), avec
  //     pour signal de reprise nommé « la story qui ajoute un second lecteur ». Rester ici
  //     tient ce refus ; une route ou un `SELECT` parallèle rouvrirait le dossier ;
  //  2. `ciblesTriees` porte DÉJÀ, et exactement, les quatre garanties voulues : sentinelle
  //     `'*'` et `target` vide écartés, filtre de grammaire à la lecture (`isAcceptableTarget`
  //     — les lignes d'avant analytics-3 n'ont jamais été validées), et tri déterministe
  //     (visiteurs décroissants puis `target` croissant). Les recopier ici les ferait diverger.
  const ciblesDuType = (type: AnalyticsEventType): CibleInterne[] =>
    ciblesTriees
      .filter((c) => c.eventType === type)
      .map(({ target, evenements, visiteurs }) => ({ target, evenements, visiteurs }))
      .slice(0, CIBLES_INTERNES_MAX)

  const parFiltre = ciblesDuType('filter_apply')
  const parStat = ciblesDuType('stat_toggle')

  // ⚠️ Calculé sur la liste COMPLÈTE, jamais sur `topCibles` (tronqué à 10, tous types
  // confondus) : sur un observatoire dont l'audience se concentre sur les fiches, les 10
  // premières cibles sont des `fiche_view` et `ficheTop` tomberait à `null` alors que des
  // dizaines de `page_view` existent — la version longue de la phrase perdrait sa proposition
  // en silence.
  const ficheTop =
    ciblesTriees.find((c) => c.eventType === 'page_view' && c.target.startsWith('/'))?.target ??
    null

  // ── Série 6 mois, complétée à 0 (jamais de trou dans la sparkline) ────────
  const serie: SeriePoint[] = []
  for (let i = SERIE_MOIS - 1; i >= 0; i--) {
    const m = moisMoins(moisISO, i)
    serie.push({ mois: m, visites: visitesDuMois(rows, m) })
  }

  return {
    mois: moisISO,
    enCours,
    // « Vide » se juge sur le MOIS DEMANDÉ : des données ailleurs ne justifient pas
    // d'afficher une grille de zéros (AC6a) — la carte d'attente est le bon rendu.
    //
    // ⚠️ **`visites === 0` compte AUSSI comme vide**, et pas seulement l'absence de lignes.
    // Un mois qui ne porte que des `fiche_view`/`share_click` (bascule on/off en cours de
    // mois, mois partiellement roulé), ou dont tout le trafic était du bot, rend
    // `duMois.length > 0` avec `visites = 0` : l'écran afficherait « Visites 0 / Pages
    // explorées 0 / Sur téléphone — » **sous** une phrase disant « aucune visite enregistrée ».
    // C'est mot pour mot la grille de zéros qu'AC6a interdit.
    vide: duMois.length === 0 || visites === 0,
    visites,
    visitesMoisPrecedent,
    deltaPct,
    visitesParJourMoyen,
    pagesExplorees,
    pctMobile,
    vuesEmbed,
    vedette,
    vedetteCandidats,
    ficheTop,
    serie,
    technique: { parJour, parDevice, parEventType, topCibles, parFiltre, parStat },
  }
}
