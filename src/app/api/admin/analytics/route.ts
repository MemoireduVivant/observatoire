// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: gardé par NextAuth dans src/proxy.ts, 401 sans session ; l'anonyme du bac à sable n'obtient qu'un 401 ou un 403, sans donnée (réévalué par backlog-revue-demo, AC4).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
/**
 * Route de lecture de l'écran « Fréquentation » — `GET /api/admin/analytics`
 * (story analytics-3, AC4).
 *
 * ⚠️ **LECTURE ROLLUP-ONLY.** Cette route ne fait **JAMAIS** de `SELECT` sur
 * `analytics_events`. C'est la raison d'être du rollup : la rétention du brut est sans borne
 * (décision PO « pas de purge »), donc lire le brut ferait croître le coût de l'écran
 * indéfiniment. Un `SELECT` sur la table brute ici — même « juste pour le détail
 * technique » — est une **régression de conception**, pas une optimisation : le `<details>`
 * se sert du rollup, comme le reste.
 *
 * ⚠️ **Jamais 500 — c'est une vitrine.** Table absente (`42P01`/`42703` sur une instance mdv
 * non seedée), 0 ligne, hoquet DB : la route rend **200** avec la charge utile vide
 * (`vide: true`) et l'écran affiche sa carte d'attente. INV-005 (fallback gracieux) ;
 * `analytics_daily` reste hors `HEALTH_EXPECTED_VMS` (l'y mettre ferait boucler Coolify).
 *
 * ⚠️ **Aucun en-tête de cache.** Ne PAS reprendre `CACHE_AGGREGATES` de la route `media` :
 * sur une route admin, ces en-têtes serviraient à un tenant les chiffres figés d'un autre
 * chargement — voire, derrière un CDN mutualisé, ceux d'une autre instance. `force-dynamic`
 * et rien d'autre.
 *
 * Auth en profondeur : le middleware protège déjà `/api/admin/*`, la garde locale est le
 * second rideau. GET ⇒ pas de CSRF.
 */
import { sessionAdmin } from '@/lib/sessionAdmin'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { moisParis, jourParis } from '@/lib/analytics/jour'
import { RANG_ID } from '@/lib/taxonRang'
import { ensureRollup } from '@/lib/analytics/rollupRunner'
import {
  buildDailyDetailSql,
  buildDailySerieSql,
  kpiFromDailyRows,
  premierJourDuMois,
  SERIE_MOIS,
  type AnalyticsDailyRow,
  type AnalyticsKpi,
} from '@/lib/analytics/rollup'

export const dynamic = 'force-dynamic'

/** Identité de l'espèce vedette — résolue à part, sur une source présente partout. */
interface VedettePayload {
  cdRef: number
  nomVern: string | null
  nomValide: string | null
  nbVues: number
}

type AnalyticsPayload = Omit<AnalyticsKpi, 'vedette' | 'vedetteCandidats'> & {
  vedette: VedettePayload | null
  /**
   * La lecture a-t-elle échoué ? `vide: true` seul ne distingue pas « rien à montrer » de
   * « lecture ratée » : sans ce drapeau, un timeout de pool sur un tenant qui a un an
   * d'historique afficherait « Vos premières statistiques apparaîtront ici ». Le cas nominal
   * (table absente, `PG_UNDEFINED`) reste `erreur: false` — c'est une instance non seedée,
   * pas une panne.
   */
  erreur: boolean
}

/**
 * `YYYY-MM` valide et **plausible**, sinon `null` (⇒ repli sur le mois courant, jamais un 400).
 *
 * ⚠️ L'année est bornée, et ce n'est pas cosmétique : toute l'arithmétique de mois du
 * sous-système passe par `total % 12`, **négatif en JS** pour un total négatif. `?mois=0000-01`
 * produirait `'-1-00'` puis la date `'-1-00-01'` envoyée à PostgreSQL ⇒ `22007` (hors
 * `PG_UNDEFINED`) ⇒ `console.error` + écran vide, sur une query bricolée.
 */
const ANNEE_MIN = 2000
const ANNEE_MAX = 2100
function parseMois(raw: string | null): string | null {
  if (!raw) return null
  const m = /^(\d{4})-(\d{2})$/.exec(raw)
  if (!m) return null
  const annee = Number(m[1])
  const mois = Number(m[2])
  if (mois < 1 || mois > 12) return null
  if (annee < ANNEE_MIN || annee > ANNEE_MAX) return null
  return raw
}

/** `2026-07` + 1 → `2026-08` (borne haute exclusive de la fenêtre de détail). */
function moisPlus(moisISO: string, n: number): string {
  const [a, m] = moisISO.split('-').map(Number)
  const total = a * 12 + (m - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

/**
 * Rangs TaxRef **exclus** de la carte « Espèce vedette » — ce sont exactement les rangs qui
 * ont une fiche supra routable (`RANG_ID` de `src/lib/taxonRang.ts`).
 *
 * ⚠️ **Pourquoi ce filtre existe.** `fiche_view` est émis aussi bien par `/espece/[cd_ref]`
 * que par `/taxon/[rang]/[cd_ref]`, et `analytics_daily` ne porte PAS `meta.rang` (le grain
 * est `(jour, event_type, target, device)`) : le discriminant est détruit au rollup. Sans
 * garde, une classe très consultée (`Aves`) raflerait le mois et la carte titrée « **Espèce**
 * vedette » annoncerait « Oiseaux » — jusque dans la phrase copiable collée dans un mail à un
 * élu. Le filtre `^\d+$` sur le `target` ne protège de rien ici : un `cd_ref` de classe est
 * un entier comme un autre.
 */
const RANGS_SUPRA = Object.values(RANG_ID)

/**
 * Noms des fiches candidates, depuis `taxonomie.taxref` — schéma source GeoNature, présent sur
 * **toute** instance (contrairement à `observatoire_especes_catalogue`, absent de certaines
 * instances mdv). `cd_nom = cd_ref` restreint aux taxons valides, `id_rang` écarte les rangs
 * supra (cf. `RANGS_SUPRA`).
 *
 * Une seule requête pour tous les candidats : la route retient ensuite le mieux classé qui
 * s'est résolu. Échec ⇒ map vide ⇒ carte en état d'attente (AC6b). Jamais de 500.
 */
async function resoudreIdentites(
  cdRefs: number[],
): Promise<Map<number, { nomVern: string | null; nomValide: string | null }>> {
  const out = new Map<number, { nomVern: string | null; nomValide: string | null }>()
  if (cdRefs.length === 0) return out
  try {
    const r = await pool.query<{ cd_nom: number; nom_vern: string | null; lb_nom: string | null }>(
      `SELECT cd_nom, nom_vern, lb_nom
       FROM taxonomie.taxref
       WHERE cd_nom = ANY($1::int[]) AND cd_nom = cd_ref
         AND id_rang <> ALL($2::text[])`,
      [cdRefs, RANGS_SUPRA],
    )
    for (const row of r.rows) {
      out.set(Number(row.cd_nom), { nomVern: row.nom_vern ?? null, nomValide: row.lb_nom ?? null })
    }
  } catch {
    // Échec ⇒ map vide : la carte tombe sur son état d'attente (AC6b). Jamais de 500.
  }
  return out
}

// concordance-exempt: mesure d'audience de l'écran admin « Fréquentation », aucune autre surface ne compte des visites
export async function GET(request: Request): Promise<Response> {
  const session = await sessionAdmin()
  // ⛔ **Story BAS-3 (AC8) — cette route reste FERMÉE au bac à sable, et ce n'est PAS un
  // oubli.** Trois de ses voisines (`config`, `stat-info`, `choropleth-config`) se sont
  // ouvertes en même temps : la tentation est d'ouvrir celle-ci « par symétrie ». Ne pas le
  // faire — son ÉCRAN (`/admin/analytics`, « Fréquentation ») est l'un des trois que BAS-3
  // laisse volontairement fermés (D5), et son entrée de sidebar est masquée en bac à sable
  // (AC18). L'ouvrir publierait les chiffres de fréquentation d'un tenant à quiconque connaît
  // l'URL, sans qu'aucun écran ne le montre — donc sans que personne ne s'en aperçoive.
  // Aucun `refusLectureAdmin` ici : le 401 nu est la bonne réponse.
  if (!session) {
    return Response.json({ error: 'Non autorisé' }, { status: 401 })
  }

  const url = new URL(request.url)
  const aujourdhui = jourParis()
  const mois = parseMois(url.searchParams.get('mois')) ?? moisParis()

  // Rollup paresseux — ATTENDU (contrat opposé au pixel), borné, et fail-safe : `ensureRollup`
  // ne rejette jamais. Sans attente, le premier chargement afficherait un écran vide qui se
  // corrigerait au refresh suivant : ça ressemble à un bug.
  await ensureRollup()

  const daily = vm('analytics_daily')

  let rows: AnalyticsDailyRow[] = []
  let erreur = false
  try {
    // Deux fenêtres DISJOINTES (`jour < $2` dans la seconde) ⇒ concaténation sans doublon :
    //  - détail complet du mois demandé ET du mois précédent (KPI, delta, bloc technique) ;
    //  - lignes sentinelles `page_view` des mois antérieurs (série seule).
    // Rapatrier 6 mois de DÉTAIL serait inutilement lourd ; 2 mois le sont raisonnablement.
    const debutDetail = premierJourDuMois(moisPlus(mois, -1))
    const finDetail = premierJourDuMois(moisPlus(mois, 1))
    const debutSerie = premierJourDuMois(moisPlus(mois, -(SERIE_MOIS - 1)))

    const [detail, serie] = await Promise.all([
      pool.query<AnalyticsDailyRow>(buildDailyDetailSql(daily), [debutDetail, finDetail]),
      pool.query<AnalyticsDailyRow>(buildDailySerieSql(daily), [debutSerie, debutDetail]),
    ])
    rows = [...detail.rows, ...serie.rows]
  } catch (error) {
    // `PG_UNDEFINED` = instance non seedée : cas NOMINAL, pas une panne (l'écran montre son
    // état vide, c'est la vérité). Toute autre erreur est journalisée ET signalée par
    // `erreur: true` : dire « vos premières statistiques » à un tenant qui a un an
    // d'historique serait un mensonge produit par un timeout de pool.
    const code = (error as { code?: string } | null)?.code
    if (!code || !PG_UNDEFINED.has(code)) {
      console.error('Erreur API admin/analytics (lecture rollup):', error)
      erreur = true
    }
    rows = []
  }

  const { vedetteCandidats, ...kpi } = kpiFromDailyRows(rows, mois, aujourdhui)

  // La vedette est le candidat le MIEUX CLASSÉ qui est réellement une espèce et dont
  // l'identité s'est résolue — jamais un rang supra (cf. `RANGS_SUPRA`), jamais un `cd_ref` nu.
  let vedette: VedettePayload | null = null
  const identites = await resoudreIdentites(vedetteCandidats.map((c) => c.cdRef))
  for (const candidat of vedetteCandidats) {
    const identite = identites.get(candidat.cdRef)
    if (!identite || (!identite.nomVern && !identite.nomValide)) continue
    vedette = { cdRef: candidat.cdRef, nbVues: candidat.nbVues, ...identite }
    break
  }

  const payload: AnalyticsPayload = { ...kpi, vedette, erreur }
  return Response.json(payload)
}
