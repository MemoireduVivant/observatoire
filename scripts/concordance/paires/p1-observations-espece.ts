// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Combien d'observations pour cette espèce ?
/**
 * P1 : la card de `/especes` contre le KPI de la fiche espèce, pour les mêmes espèces.
 *
 * C'est la paire qui aurait crié le 2026-08-04 : la card sommait des rattachements de zone
 * (une observation comptée autant de fois qu'elle touche de communes, INV-009), la fiche compte
 * des observations distinctes. Relevé avant correction, sur une base réelle : +33,3 % sur le
 * Héron cendré.
 *
 * ÉTAGE CHER (D-C0-5) : l'écart naît de la géométrie de collecte, c'est-à-dire du nombre de
 * communes que touche chaque observation réelle. Il faudrait l'inventer pour le fixturer, et
 * l'inventer est exactement le bug.
 *
 * ÉCHANTILLON, calculé sur le feed servi (aucun `cd_ref` en dur, D-C0-4) : les espèces les plus
 * observées, les taxons infra-spécifiques les plus observés AVEC leur espèce parente (le cas de
 * référence *Gomphocerippus brunneus*), et le premier taxon qui n'est pas une espèce (genre…).
 */
import { champ, lireCatalogue, lireNombre, parVolume } from '../lectures'
import { absente, serie, type Paire, type Point, type Rejeu } from '../types'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

const LECTURE_CATALOGUE = {
  mode: 'cachee',
  ageMax: '24 h (`revalidate` de l’`unstable_cache`, tag `especes-catalogue`)',
  cle: 'arguments d’`unstable_cache` (`regionCdSig`, `listePreferee`) : la query string n’y entre PAS, un `?t=` ne contourne rien (vérifié dans la route)',
  invalidation:
    'POST /api/admin/revalidate-catalogue (session admin) ; en local, vider `.next/cache/fetch-cache` et redémarrer ; ' +
    '⛔ impossible sur une instance en bac à sable (`SANDBOX_ADMIN_ENABLED`, 403 sandbox_lecture_seule au middleware) : ' +
    'y attendre la fenêtre de 24 h',
} as const

const P1: Paire = {
  id: 'P1',
  question: 'Combien d’observations pour cette espèce ?',
  etageCher:
    'L’écart naît de la géométrie de collecte (combien de communes touche chaque observation) : ' +
    'il faudrait l’inventer pour le fixturer, et l’inventer est exactement le bug.',
  // Le feed entier (≈ 11 000 lignes sur une base régionale) plus une dizaine de fiches.
  budgetLignes: 60_000,
  prerequis: {
    // Sans la VM, la route sert le repli live documenté (`D-CATALOGUE-FALLBACK`), qui garde
    // l'ancien comptage ET LE DIT : le comparer mesurerait le repli, pas le produit.
    relations: ['observatoire_especes_catalogue', 'observatoire_espece_temporel'],
  },
  cotes: {
    A: {
      nature: 'route',
      surfaces: [{ nom: 'card de /especes, champ nb_obs (GET /api/especes/catalogue/)', lecture: LECTURE_CATALOGUE }],
    },
    B: {
      nature: 'route',
      surfaces: [
        {
          nom: 'KPI « Observations » de la fiche espèce (GET /api/especes/[cd_ref]/stats/, kpi.nb_obs)',
          lecture: {
            mode: 'directe',
            pourquoi:
              'aucun cache serveur de résultat ; en-têtes CACHE_AGGREGATES_STATS sans effet sur un fetch Node ' +
              'à l’origine, qui ne tient pas de cache HTTP et n’envoie pas de If-None-Match',
          },
        },
      ],
    },
  },

  async mesurer(ctx) {
    const feed = await lireCatalogue(ctx)
    const echantillon = echantillonner(feed)
    const a: Point[] = []
    const b: Point[] = []
    for (const e of echantillon) {
      const cle = `${e.nom_valide ?? '(sans nom)'} (${e.cd_ref})`
      a.push({ cle, v: lireNombre(e.nb_obs, 'nb_obs de la card'), lectureCachee: true })
      const r = await ctx.get(`/api/especes/${e.cd_ref}/stats/`)
      ctx.compter(1)
      b.push({
        cle,
        v: r.statut === 200 ? lireNombre(champ(r.corps, 'kpi', 'nb_obs'), 'kpi.nb_obs de la fiche') : absente(`fiche en ${r.statut}`),
      })
    }
    return { A: serie(a), B: serie(b) }
  },

  rejouer(releve): Rejeu | null {
    const pts = champ(releve, 'P1', 'echantillon')
    if (!Array.isArray(pts) || pts.length === 0) return null
    const a: Point[] = []
    const b: Point[] = []
    let recoupes = true
    for (const p of pts) {
      const cle = `${String(champ(p, 'nom'))} (${String(champ(p, 'cd_ref'))})`
      // Un champ MANQUANT est un relevé incomplet, pas une absence mesurée : deux absences
      // concorderaient et rendraient VERT sur un relevé qui ne dit rien (INDÉTERMINÉ au rejeu).
      for (const k of ['A_card_route', 'B_fiche_route', 'A_card_vm']) {
        if (champ(p, k) === undefined) throw new Error(`point « ${cle} » sans champ ${k}`)
      }
      const route = champ(p, 'A_card_route')
      a.push({ cle, v: lireNombre(route, 'A_card_route'), lectureCachee: true })
      b.push({ cle, v: lireNombre(champ(p, 'B_fiche_route'), 'B_fiche_route') })
      if (route !== champ(p, 'A_card_vm')) recoupes = false
    }
    return {
      A: serie(a),
      B: serie(b),
      fraicheur: {
        attestee: recoupes,
        comment: recoupes
          ? 'le relevé a recoupé chaque card servie par le SQL direct de la VM : le cache était frais'
          : 'le relevé ne recoupe pas la card par le SQL de la VM : fraîcheur non attestée',
      },
    }
  },
}

/** Échantillon déterministe, borné à une douzaine de fiches. */
export function echantillonner(feed: readonly EspeceCatalogue[]): EspeceCatalogue[] {
  const tries = [...feed].sort(parVolume)
  const parCdRef = new Map(feed.map((e) => [e.cd_ref, e]))
  const choisis = new Map<number, EspeceCatalogue>()
  const prendre = (e: EspeceCatalogue | undefined) => {
    if (e && !choisis.has(e.cd_ref)) choisis.set(e.cd_ref, e)
  }
  const avecSp = feed.some((e) => 'cd_ref_sp' in e)
  if (!avecSp) {
    // Feed sans la colonne (tenant non migré, INV-004 état `undefined`) : les plus observés.
    tries.slice(0, 8).forEach(prendre)
    return [...choisis.values()]
  }
  tries.filter((e) => e.cd_ref_sp === e.cd_ref).slice(0, 4).forEach(prendre)
  const infra = tries.filter((e) => e.cd_ref_sp != null && e.cd_ref_sp !== e.cd_ref).slice(0, 3)
  for (const e of infra) {
    prendre(e)
    prendre(parCdRef.get(e.cd_ref_sp as number))
  }
  prendre(tries.find((e) => e.cd_ref_sp === null))
  return [...choisis.values()]
}

export default P1
