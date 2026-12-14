// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC3/AC5/AC7 (story analytics-3) — helpers PURS du rollup quotidien.
 *
 * `kpiFromDailyRows` est l'endroit où vit **toute l'arithmétique de véracité** de la
 * vitrine : c'est donc ici que portent les tests. Les fautes visées ne cassent rien à
 * l'écran — elles produisent un chiffre plausible et faux, montré à un élu.
 */
import { describe, it, expect } from 'vitest'
import {
  bornePremierPassage,
  buildRollupUpsertSql,
  CIBLES_INTERNES_MAX,
  computeRollupFrom,
  kpiFromDailyRows,
  type AnalyticsDailyRow,
} from '../rollup'

// ─── Fabrique de lignes de rollup ────────────────────────────────────────────

function ligne(
  jour: string,
  event_type: string,
  target: string,
  device: string,
  nb_events: number,
  nb_visitors: number,
): AnalyticsDailyRow {
  return { jour, event_type, target, device, nb_events, nb_visitors }
}

describe('buildRollupUpsertSql — upsert incrémental à deux niveaux', () => {
  const sql = buildRollupUpsertSql('tenant.analytics_events', 'tenant.analytics_daily')

  it('écrit dans la table de rollup et lit la table brute (noms injectés, jamais hardcodés)', () => {
    expect(sql).toContain('INSERT INTO tenant.analytics_daily')
    expect(sql).toContain('FROM tenant.analytics_events')
    expect(sql).not.toContain('web.analytics')
  })

  it('groupe la journée sur Europe/Paris (jamais UTC)', () => {
    expect(sql).toContain("AT TIME ZONE 'Europe/Paris'")
  })

  it('produit les DEUX niveaux : détail par target ET la ligne sentinelle *', () => {
    expect(sql).toMatch(/GROUPING SETS|UNION ALL/)
    expect(sql).toContain("'*'")
  })

  it('compte les visiteurs en COUNT(DISTINCT visitor_hash)', () => {
    expect(sql).toContain('COUNT(DISTINCT visitor_hash)')
  })

  it('est idempotent : ON CONFLICT sur la PK à 4 colonnes DO UPDATE', () => {
    expect(sql).toContain('ON CONFLICT (jour, event_type, target, device)')
    expect(sql).toContain('DO UPDATE')
  })

  it('borne la fenêtre par un paramètre positionnel $1 (jamais de concaténation)', () => {
    expect(sql).toContain('$1')
    // La borne s'applique à `ts` (sargable sur idx_analytics_events_ts), pas à une
    // expression de date qui rendrait l'index inutilisable.
    expect(sql).toMatch(/ts\s*>=/)
  })

  it('normalise les NULL : target → chaîne vide, device → inconnu', () => {
    expect(sql).toContain("COALESCE(target, '')")
    expect(sql).toContain("COALESCE(device, 'inconnu')")
  })
})

describe('computeRollupFrom — borne basse INCLUSIVE (le jour courant est toujours refait)', () => {
  it('table de rollup vide ⇒ null (tout l’historique, one-shot)', () => {
    expect(computeRollupFrom(null, '2026-07-25')).toBeNull()
  })

  it('inclut le dernier jour roulé — il était PARTIEL au passage précédent', () => {
    // Exclure ce jour laisserait éternellement le tenant sur les visites d'avant 9 h.
    expect(computeRollupFrom('2026-07-20', '2026-07-25')).toBe('2026-07-20')
  })

  it('dernier jour roulé = aujourd’hui ⇒ on recalcule quand même aujourd’hui', () => {
    expect(computeRollupFrom('2026-07-25', '2026-07-25')).toBe('2026-07-25')
  })

  it('dernier jour roulé dans le FUTUR (horloge décalée) ⇒ borne ramenée à aujourd’hui', () => {
    // Sans ce garde-fou, le jour courant ne serait jamais recalculé.
    expect(computeRollupFrom('2026-08-01', '2026-07-25')).toBe('2026-07-25')
  })
})

// ─── kpiFromDailyRows — l'arithmétique de véracité ───────────────────────────

const MOIS = '2026-07'
const AUJ = '2026-07-25'

/** Jeu nominal : 2 jours de juillet + un mois de juin complet, page_view + fiche_view. */
const ROWS: AnalyticsDailyRow[] = [
  // Juillet — lignes sentinelles (agrégat toutes cibles)
  ligne('2026-07-10', 'page_view', '*', 'mobile', 30, 12),
  ligne('2026-07-10', 'page_view', '*', 'desktop', 20, 8),
  ligne('2026-07-11', 'page_view', '*', 'mobile', 10, 5),
  ligne('2026-07-11', 'page_view', '*', 'desktop', 5, 5),
  // Juillet — détail par cible
  ligne('2026-07-10', 'page_view', '/especes', 'mobile', 12, 6),
  ligne('2026-07-10', 'page_view', '/embed/chart', 'desktop', 7, 2),
  ligne('2026-07-11', 'page_view', '/embed/chart', 'mobile', 3, 1),
  // Juin — sentinelles seulement (mois de comparaison)
  ligne('2026-06-15', 'page_view', '*', 'mobile', 40, 20),
  ligne('2026-06-16', 'page_view', '*', 'desktop', 30, 10),
]

describe('kpiFromDailyRows — visites (le mot est « visites », pas « visiteurs »)', () => {
  it('somme les nb_visitors des lignes (page_view, *) du mois, tous devices et tous jours', () => {
    // 12 + 8 + 5 + 5 = 30. La somme par device est EXACTE (device dérivé du même UA que
    // le hash ⇒ ensembles disjoints) ; la somme par jour est ce qui produit des VISITES.
    expect(kpiFromDailyRows(ROWS, MOIS, AUJ).visites).toBe(30)
  })

  it('n’additionne JAMAIS les lignes de détail aux lignes sentinelles', () => {
    // Si le détail était sommé avec '*', on obtiendrait 30 + 9 = 39 : un surcomptage muet.
    expect(kpiFromDailyRows(ROWS, MOIS, AUJ).visites).not.toBe(39)
  })

  it('pages explorées = SUM(nb_events) des lignes (page_view, *) — le seul chiffre en events', () => {
    expect(kpiFromDailyRows(ROWS, MOIS, AUJ).pagesExplorees).toBe(65)
  })

  it('ignore les autres event_type dans le compte de visites', () => {
    const avecFiches = [...ROWS, ligne('2026-07-10', 'fiche_view', '*', 'mobile', 99, 99)]
    expect(kpiFromDailyRows(avecFiches, MOIS, AUJ).visites).toBe(30)
  })
})

describe('kpiFromDailyRows — delta et honnêteté statistique', () => {
  it('mois CLOS avec un mois précédent suffisant ⇒ delta calculé', () => {
    const k = kpiFromDailyRows(ROWS, MOIS, '2026-08-03')
    expect(k.enCours).toBe(false)
    expect(k.visitesMoisPrecedent).toBe(30) // juin : 20 + 10
    expect(k.deltaPct).toBe(0) // 30 → 30
  })

  it('mois EN COURS ⇒ delta MASQUÉ (mois partiel comparé à un mois complet)', () => {
    const k = kpiFromDailyRows(ROWS, MOIS, AUJ)
    expect(k.enCours).toBe(true)
    expect(k.deltaPct).toBeNull()
  })

  it('petit échantillon (< 20 visites au mois comparé) ⇒ delta MASQUÉ', () => {
    // 3 → 12 ferait « +300 % » : un chiffre juste qui décrédibilise le produit entier.
    const petit: AnalyticsDailyRow[] = [
      ligne('2026-07-10', 'page_view', '*', 'mobile', 12, 12),
      ligne('2026-06-10', 'page_view', '*', 'mobile', 3, 3),
    ]
    const k = kpiFromDailyRows(petit, MOIS, '2026-08-03')
    expect(k.visitesMoisPrecedent).toBe(3)
    expect(k.deltaPct).toBeNull()
  })

  it('aucun mois précédent ⇒ visitesMoisPrecedent null et delta null (jamais « +∞ % »)', () => {
    const seul = [ligne('2026-07-10', 'page_view', '*', 'mobile', 12, 12)]
    const k = kpiFromDailyRows(seul, MOIS, '2026-08-03')
    expect(k.visitesMoisPrecedent).toBeNull()
    expect(k.deltaPct).toBeNull()
  })

  it('calcule un delta négatif correctement', () => {
    const rows: AnalyticsDailyRow[] = [
      ligne('2026-07-10', 'page_view', '*', 'mobile', 25, 25),
      ligne('2026-06-10', 'page_view', '*', 'mobile', 50, 50),
    ]
    expect(kpiFromDailyRows(rows, MOIS, '2026-08-03').deltaPct).toBe(-50)
  })
})

describe('kpiFromDailyRows — espèce vedette (nb_visitors, JAMAIS nb_events)', () => {
  it('classe par nb_visitors : deux visites d’un même curieux ne font pas une vedette', () => {
    // `60585` gagne en ÉVÉNEMENTS (100 vs 12) mais perd en VISITEURS (2 vs 9).
    const rows: AnalyticsDailyRow[] = [
      ligne('2026-07-10', 'fiche_view', '60585', 'desktop', 100, 2),
      ligne('2026-07-10', 'fiche_view', '2891', 'mobile', 12, 9),
    ]
    const k = kpiFromDailyRows(rows, MOIS, AUJ)
    expect(k.vedette).not.toBeNull()
    expect(k.vedette!.cdRef).toBe(2891)
    expect(k.vedette!.nbVues).toBe(9)
  })

  it('agrège une même fiche à travers les jours et les devices', () => {
    const rows: AnalyticsDailyRow[] = [
      ligne('2026-07-10', 'fiche_view', '60585', 'mobile', 5, 3),
      ligne('2026-07-11', 'fiche_view', '60585', 'desktop', 4, 4),
      ligne('2026-07-10', 'fiche_view', '2891', 'mobile', 6, 6),
    ]
    expect(kpiFromDailyRows(rows, MOIS, AUJ).vedette!.cdRef).toBe(60585)
  })

  it('ignore la ligne sentinelle et les cibles non numériques', () => {
    const rows: AnalyticsDailyRow[] = [
      ligne('2026-07-10', 'fiche_view', '*', 'mobile', 99, 99),
      ligne('2026-07-10', 'fiche_view', 'famille:Corvidae', 'mobile', 50, 50),
      ligne('2026-07-10', 'fiche_view', '2891', 'mobile', 6, 6),
    ]
    expect(kpiFromDailyRows(rows, MOIS, AUJ).vedette!.cdRef).toBe(2891)
  })

  it('aucune fiche consultée ⇒ vedette null (jamais un cd_ref inventé)', () => {
    expect(kpiFromDailyRows(ROWS, MOIS, AUJ).vedette).toBeNull()
  })
})

describe('kpiFromDailyRows — pctMobile, moyenne par jour, embed', () => {
  it('pctMobile = visiteurs mobile / total, sur les lignes sentinelles page_view', () => {
    // mobile 12 + 5 = 17 sur 30 → 57 %
    expect(kpiFromDailyRows(ROWS, MOIS, AUJ).pctMobile).toBe(57)
  })

  it('aucune visite ⇒ pctMobile null (affichage « — », jamais « 0 % » ni « NaN »)', () => {
    expect(kpiFromDailyRows([], MOIS, AUJ).pctMobile).toBeNull()
  })

  it('moyenne par jour sur le mois EN COURS = jours ÉCOULÉS (pas 31 : diviser par le futur ment)', () => {
    // 30 visites au 25 juillet ⇒ 30 / 25 = 1,2 → 1
    expect(kpiFromDailyRows(ROWS, MOIS, AUJ).visitesParJourMoyen).toBe(1)
  })

  it('moyenne par jour sur un mois CLOS = nombre de jours du mois', () => {
    // 30 / 31 = 0,96 → 1 (arrondi)
    expect(kpiFromDailyRows(ROWS, MOIS, '2026-08-03').visitesParJourMoyen).toBe(1)
  })

  it('vues d’embed comptées à part, en ÉVÉNEMENTS (une iframe n’est pas une visite)', () => {
    // /embed/chart : 7 + 3 = 10 événements
    expect(kpiFromDailyRows(ROWS, MOIS, AUJ).vuesEmbed).toBe(10)
  })

  it('aucune vue d’embed ⇒ 0 (la micro-ligne ne s’affiche simplement pas)', () => {
    const sansEmbed = ROWS.filter((r) => !r.target.startsWith('/embed'))
    expect(kpiFromDailyRows(sansEmbed, MOIS, AUJ).vuesEmbed).toBe(0)
  })
})

describe('kpiFromDailyRows — série 6 mois', () => {
  it('rend 6 points en ordre chronologique, finissant sur le mois demandé', () => {
    const serie = kpiFromDailyRows(ROWS, MOIS, AUJ).serie
    expect(serie).toHaveLength(6)
    expect(serie.map((p) => p.mois)).toEqual([
      '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07',
    ])
  })

  it('complète à 0 les mois sans donnée (jamais de trou dans la sparkline)', () => {
    const serie = kpiFromDailyRows(ROWS, MOIS, AUJ).serie
    expect(serie.find((p) => p.mois === '2026-04')!.visites).toBe(0)
    expect(serie.find((p) => p.mois === '2026-06')!.visites).toBe(30)
    expect(serie.find((p) => p.mois === '2026-07')!.visites).toBe(30)
  })

  it('franchit correctement le changement d’année', () => {
    const serie = kpiFromDailyRows([], '2026-01', '2026-01-15').serie
    expect(serie.map((p) => p.mois)).toEqual([
      '2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01',
    ])
  })
})

describe('kpiFromDailyRows — bloc technique (le cambouis assumé)', () => {
  const k = kpiFromDailyRows(ROWS, MOIS, AUJ)

  it('détaille par jour, du mois demandé uniquement', () => {
    expect(k.technique.parJour.map((j) => j.jour)).toEqual(['2026-07-10', '2026-07-11'])
    expect(k.technique.parJour[0]).toMatchObject({ visites: 20, pages: 50 })
  })

  it('détaille par device', () => {
    expect(k.technique.parDevice).toEqual([
      { device: 'mobile', visites: 17 },
      { device: 'desktop', visites: 13 },
    ])
  })

  it('détaille par event_type (le récepteur du palier B d’analytics-4)', () => {
    expect(k.technique.parEventType).toEqual([
      { eventType: 'page_view', evenements: 65, visiteurs: 30 },
    ])
  })

  it('liste les cibles les plus consultées, sentinelle exclue', () => {
    expect(k.technique.topCibles.every((c) => c.target !== '*')).toBe(true)
    expect(k.technique.topCibles[0].target).toBe('/especes')
  })
})

describe('kpiFromDailyRows — état vide (AC6a)', () => {
  const k = kpiFromDailyRows([], MOIS, AUJ)

  it('signale l’absence de donnée plutôt que de rendre une grille de zéros', () => {
    expect(k.vide).toBe(true)
  })

  it('ne produit jamais NaN ni Infinity (division par zéro partout)', () => {
    expect(Number.isFinite(k.visitesParJourMoyen)).toBe(true)
    expect(Number.isFinite(k.visites)).toBe(true)
    expect(k.serie.every((p) => Number.isFinite(p.visites))).toBe(true)
    // `JSON.stringify` transforme NaN/Infinity en `null` : une assertion textuelle sur la
    // sérialisation ne mordrait pas. On teste les nombres eux-mêmes.
  })

  it('les chiffres sont à 0 et les ratios à null', () => {
    expect(k.visites).toBe(0)
    expect(k.pagesExplorees).toBe(0)
    expect(k.vuesEmbed).toBe(0)
    expect(k.pctMobile).toBeNull()
    expect(k.deltaPct).toBeNull()
    expect(k.vedette).toBeNull()
  })

  it('des lignes existantes hors du mois demandé ne rendent PAS l’écran « non vide »', () => {
    // Le mois demandé est vide : la carte d'attente est le bon rendu, pas une grille de 0.
    expect(kpiFromDailyRows(ROWS, '2026-05', AUJ).vide).toBe(true)
  })
})

// ═══════════════════════════════════════════════════════════════════════════════
// Correctifs de revue de code (2026-07-25) — chacun de ces tests garde une faute
// qui produisait un chiffre PLAUSIBLE ET FAUX, ou une panne totale et silencieuse.
// ═══════════════════════════════════════════════════════════════════════════════

describe('buildRollupUpsertSql — la sentinelle littérale est écartée du brut', () => {
  const sql = buildRollupUpsertSql('t.analytics_events', 't.analytics_daily')

  it('exclut `target = \'*\'` de la CTE (sinon collision de PK ⇒ rollup mort à jamais)', () => {
    // Les deux GROUPING SETS produiraient, pour un même (jour, event_type, device), la ligne de
    // détail `'*'` ET la ligne d'agrégat `'*'` : `21000 — ON CONFLICT DO UPDATE command cannot
    // affect row a second time`. L'erreur est avalée par le runner ⇒ `analytics_daily` n'est
    // plus jamais alimentée, sans un log. La grammaire d'ingestion rend ce target impossible
    // DEPUIS analytics-3 seulement ; le brut n'est jamais purgé.
    expect(sql).toMatch(/COALESCE\(target, ''\)\s*<>\s*'\*'/)
  })

  it('la borne de jour reste un paramètre positionnel, jamais concaténée', () => {
    expect(sql).toContain('$1::date')
  })
})

describe('bornePremierPassage — le backfill one-shot est BORNÉ', () => {
  it('remonte exactement aux mois que l’écran sait afficher', () => {
    // `null` (= tout l'historique d'une table sans purge) attendu dans la requête HTTP, sans
    // timeout, sur un pool max:5 : l'écran ne s'ouvrirait jamais sur une instance ancienne.
    expect(bornePremierPassage('2026-07-25')).toBe('2026-02-01')
  })

  it('franchit l’année sans produire de mois négatif', () => {
    expect(bornePremierPassage('2026-02-03')).toBe('2025-09-01')
    expect(bornePremierPassage('2026-01-01')).toBe('2025-08-01')
  })
})

describe('kpiFromDailyRows — les bots ne sont pas de la fréquentation', () => {
  const AUJ = '2026-07-25'
  const ROWS = [
    ligne('2026-07-10', 'page_view', '*', 'mobile', 30, 10),
    ligne('2026-07-10', 'page_view', '*', 'desktop', 20, 10),
    ligne('2026-07-10', 'page_view', '*', 'bot', 900, 300),
  ]
  const k = kpiFromDailyRows(ROWS, '2026-07', AUJ)

  it('exclut le device `bot` des visites et des pages explorées', () => {
    expect(k.visites).toBe(20)
    expect(k.pagesExplorees).toBe(50)
  })

  it('exclut le bot du DÉNOMINATEUR de la part mobile (sinon dilution silencieuse)', () => {
    expect(k.pctMobile).toBe(50)
  })

  it('exclut le bot de la série de la sparkline (même définition que la carte)', () => {
    expect(k.serie[k.serie.length - 1]).toEqual({ mois: '2026-07', visites: 20 })
  })

  it('CONSERVE le bot dans le <details> technique — le cambouis est assumé', () => {
    expect(k.technique.parDevice.find((d) => d.device === 'bot')?.visites).toBe(300)
  })

  it('un mois 100 % bot est « vide », pas une vitrine à 0', () => {
    const seulementBot = [ligne('2026-07-10', 'page_view', '*', 'bot', 900, 300)]
    expect(kpiFromDailyRows(seulementBot, '2026-07', AUJ).vide).toBe(true)
  })
})

describe('kpiFromDailyRows — « vide » couvre le zéro, pas seulement l’absence de lignes', () => {
  it('des lignes sans aucune sentinelle page_view ⇒ vide (jamais une grille de « 0 »)', () => {
    const rows = [
      ligne('2026-07-10', 'fiche_view', '60585', 'mobile', 3, 2),
      ligne('2026-07-10', 'share_click', 'mail', 'mobile', 1, 1),
    ]
    const k = kpiFromDailyRows(rows, '2026-07', '2026-07-25')
    expect(k.vide).toBe(true)
    expect(k.visites).toBe(0)
  })
})

describe('kpiFromDailyRows — vedette : déterminisme et candidats', () => {
  const AUJ = '2026-08-01'

  it('départage une égalité de façon STABLE (visiteurs, puis événements, puis cd_ref)', () => {
    // L'ordre d'itération d'une Map suit l'insertion, donc l'ordre d'un SELECT sans ORDER BY :
    // sans départage, la vedette changerait entre deux rechargements — y compris entre le
    // moment où le chargé de mission copie sa phrase et celui où il la relit.
    const a = [
      ligne('2026-07-01', 'fiche_view', '999', 'mobile', 5, 3),
      ligne('2026-07-01', 'fiche_view', '111', 'mobile', 5, 3),
    ]
    const b = [...a].reverse()
    expect(kpiFromDailyRows(a, '2026-07', AUJ).vedette).toEqual(
      kpiFromDailyRows(b, '2026-07', AUJ).vedette,
    )
    expect(kpiFromDailyRows(a, '2026-07', AUJ).vedette?.cdRef).toBe(111)
  })

  it('remonte plusieurs candidats ordonnés (la route écarte ensuite les rangs supra)', () => {
    const rows = [
      ligne('2026-07-01', 'fiche_view', '10', 'mobile', 1, 1),
      ligne('2026-07-01', 'fiche_view', '20', 'mobile', 9, 8),
      ligne('2026-07-01', 'fiche_view', '30', 'mobile', 5, 4),
    ]
    const k = kpiFromDailyRows(rows, '2026-07', AUJ)
    expect(k.vedetteCandidats.map((c) => c.cdRef)).toEqual([20, 30, 10])
    expect(k.vedette).toEqual(k.vedetteCandidats[0])
  })
})

describe('kpiFromDailyRows — ficheTop, embed, et grammaire à la lecture', () => {
  const AUJ = '2026-08-01'

  it('ficheTop se calcule sur TOUTES les cibles, pas sur le top 10 tronqué', () => {
    // 10 fiches devant : sans le correctif, `ficheTop` tomberait à null et la version longue
    // de la phrase perdrait sa proposition en silence.
    const rows = [
      ...Array.from({ length: 10 }, (_, i) =>
        ligne('2026-07-01', 'fiche_view', String(1000 + i), 'mobile', 50, 40 - i),
      ),
      ligne('2026-07-01', 'page_view', '/especes', 'mobile', 3, 2),
      ligne('2026-07-01', 'page_view', '*', 'mobile', 3, 2),
    ]
    expect(kpiFromDailyRows(rows, '2026-07', AUJ).ficheTop).toBe('/especes')
  })

  it('« /embed » est un préfixe de SEGMENT — `/embedded-truc` n’est pas un embed', () => {
    const rows = [
      ligne('2026-07-01', 'page_view', '*', 'mobile', 10, 5),
      ligne('2026-07-01', 'page_view', '/embed/com/80001/x', 'mobile', 7, 3),
      ligne('2026-07-01', 'page_view', '/embedded-truc', 'mobile', 100, 50),
    ]
    expect(kpiFromDailyRows(rows, '2026-07', AUJ).vuesEmbed).toBe(7)
  })

  it('écarte de l’affichage les cibles LEGACY hors grammaire (esprit INV-006)', () => {
    // `analytics_events` n'est jamais purgée et analytics-1/2 n'avaient aucune grammaire : sans
    // ce filtre, l'écran de la story qui a interdit ces valeurs les publierait à tout admin.
    const rows = [
      ligne('2026-07-01', 'page_view', '*', 'mobile', 10, 5),
      ligne('2026-07-01', 'share_click', 'jean.dupont@example.fr', 'mobile', 2, 2),
      ligne('2026-07-01', 'share_click', 'mail', 'mobile', 1, 1),
    ]
    const cibles = kpiFromDailyRows(rows, '2026-07', AUJ).technique.topCibles
    expect(cibles.map((c) => c.target)).toEqual(['mail'])
  })

  it('une cible legacy contenant un ESPACE n’est pas tronquée au premier espace', () => {
    const rows = [
      ligne('2026-07-01', 'page_view', '*', 'mobile', 10, 5),
      ligne('2026-07-01', 'page_view', '/a/b', 'mobile', 4, 3),
    ]
    const cibles = kpiFromDailyRows(rows, '2026-07', AUJ).technique.topCibles
    expect(cibles[0]).toMatchObject({ eventType: 'page_view', target: '/a/b' })
  })
})

// ─── Story analytics-4 — agrégat B : `parFiltre` / `parStat` ──────────────────────────────

/**
 * Deux listes DÉDIÉES, et pas `topCibles` : ce dernier est plafonné à 10 toutes catégories
 * confondues et trié par visiteurs ⇒ sur une audience normale les 10 premières cibles sont des
 * `fiche_view`/`page_view`, et **aucun** `filter_apply` n'y apparaît jamais. L'agrégat B serait
 * collecté et invisible — la pire issue : le coût d'ingestion payé, l'information jamais lue.
 */
describe('kpiFromDailyRows — agrégat B (interactions internes, story analytics-4)', () => {
  const MOIS = '2026-07'
  const AUJ = '2026-07-25'

  it('compte les filtres et les visus dans DEUX listes séparées, jamais mélangées', () => {
    const kpi = kpiFromDailyRows(
      [
        ligne('2026-07-01', 'filter_apply', 'selectedMois', 'desktop', 12, 5),
        ligne('2026-07-01', 'filter_apply', 'temporal', 'mobile', 4, 2),
        ligne('2026-07-01', 'stat_toggle', 'phenologie', 'desktop', 7, 3),
        ligne('2026-07-01', 'stat_toggle', 'fiche.kpi', 'mobile', 2, 1),
      ],
      MOIS,
      AUJ,
    )

    expect(kpi.technique.parFiltre).toEqual([
      { target: 'selectedMois', evenements: 12, visiteurs: 5 },
      { target: 'temporal', evenements: 4, visiteurs: 2 },
    ])
    expect(kpi.technique.parStat).toEqual([
      { target: 'phenologie', evenements: 7, visiteurs: 3 },
      { target: 'fiche.kpi', evenements: 2, visiteurs: 1 },
    ])
  })

  it('somme les buckets (jour × device) d’une même cible — comme tout le bloc technique', () => {
    // ⚠️ Ce test additionne DEUX JOURS et deux devices : la somme sur les devices est exacte
    // (hash disjoints), celle sur les JOURS produit des « visites », pas des personnes. Ce
    // n'est pas un défaut de l'agrégat B mais la sémantique de tout le `<details>` (cf. son
    // paragraphe d'intro : « un visiteur distinct dans la journée, sommé sur les jours du
    // mois ; ces nombres ne s'additionnent pas d'une cible à l'autre »). Nommer le test
    // « somme les devices » laissait croire que la disjonction couvrait aussi les jours.
    const kpi = kpiFromDailyRows(
      [
        ligne('2026-07-01', 'filter_apply', 'selectedMois', 'desktop', 10, 4),
        ligne('2026-07-02', 'filter_apply', 'selectedMois', 'mobile', 6, 3),
      ],
      MOIS,
      AUJ,
    )

    expect(kpi.technique.parFiltre).toEqual([
      { target: 'selectedMois', evenements: 16, visiteurs: 7 },
    ])
  })

  it('EXCLUT la sentinelle `*` (elle agrège, ce n’est pas une cible) et le target vide', () => {
    // La sentinelle porte le total toutes cibles : la lister ferait apparaître une pseudo-clé
    // « * » en tête du tableau, systématiquement première, et invitant à la lire comme un axe.
    const kpi = kpiFromDailyRows(
      [
        ligne('2026-07-01', 'filter_apply', '*', 'desktop', 99, 40),
        ligne('2026-07-01', 'filter_apply', '', 'desktop', 5, 2),
        ligne('2026-07-01', 'filter_apply', 'selectedMois', 'desktop', 3, 1),
        ligne('2026-07-01', 'stat_toggle', '*', 'desktop', 50, 20),
      ],
      MOIS,
      AUJ,
    )

    expect(kpi.technique.parFiltre.map((f) => f.target)).toEqual(['selectedMois'])
    expect(kpi.technique.parStat).toEqual([])
  })

  it('ÉCARTE une cible legacy hors grammaire (la table brute n’est jamais purgée)', () => {
    // `analytics_events` n'a eu AUCUNE grammaire avant analytics-3 : une valeur libre (texte à
    // espaces, HTML, adresse) peut être roulée. L'écran de la story qui l'a interdite ne doit
    // pas être celui qui la publie — esprit d'INV-006.
    const kpi = kpiFromDailyRows(
      [
        ligne('2026-07-01', 'filter_apply', 'Vulpes vulpes', 'desktop', 40, 20),
        ligne('2026-07-01', 'filter_apply', '<img src=x>', 'desktop', 30, 15),
        ligne('2026-07-01', 'stat_toggle', 'a@b.fr', 'desktop', 9, 4),
        ligne('2026-07-01', 'filter_apply', 'selectedMois', 'desktop', 1, 1),
        ligne('2026-07-01', 'stat_toggle', 'phenologie', 'desktop', 1, 1),
      ],
      MOIS,
      AUJ,
    )

    expect(kpi.technique.parFiltre.map((f) => f.target)).toEqual(['selectedMois'])
    expect(kpi.technique.parStat.map((s) => s.target)).toEqual(['phenologie'])
  })

  it('trie par visiteurs décroissants, puis par target croissant (départage DÉTERMINISTE)', () => {
    // L'ordre d'itération d'une `Map` suit celui d'un `SELECT` **sans ORDER BY** : à égalité,
    // le tableau changerait d'ordre d'un rechargement à l'autre.
    const kpi = kpiFromDailyRows(
      [
        ligne('2026-07-01', 'stat_toggle', 'zebre', 'desktop', 1, 3),
        ligne('2026-07-01', 'stat_toggle', 'alpha', 'desktop', 1, 3),
        ligne('2026-07-01', 'stat_toggle', 'medium', 'desktop', 1, 9),
      ],
      MOIS,
      AUJ,
    )

    expect(kpi.technique.parStat.map((s) => s.target)).toEqual(['medium', 'alpha', 'zebre'])
  })

  it('garde la QUEUE de distribution bien au-delà du plafond de topCibles', () => {
    // La queue est l'information utile (les visus peu utilisées) : un top 10 la couperait.
    const rows = Array.from({ length: 24 }, (_, i) =>
      ligne('2026-07-01', 'stat_toggle', `visu${String(i).padStart(2, '0')}`, 'desktop', 1, 24 - i),
    )
    const kpi = kpiFromDailyRows(rows, MOIS, AUJ)

    expect(kpi.technique.parStat).toHaveLength(24)
    expect(kpi.technique.parStat.at(-1)).toEqual({ target: 'visu23', evenements: 1, visiteurs: 1 })
    expect(kpi.technique.topCibles).toHaveLength(10) // le plafond de topCibles, lui, est intact
  })

  it('PLAFONNE à CIBLES_INTERNES_MAX — la cardinalité de la table n’est pas celle du dépôt', () => {
    // ⚠️ Trouvé en revue adverse. « Le vocabulaire est fermé et petit (~80 clés) » est vrai des
    // ÉMETTEURS du dépôt, jamais de la TABLE : `POST /api/track` est public et n'exige qu'un
    // `SAFE_TOKEN` (pas une appartenance au registre), et `analytics_events` n'est jamais
    // purgée. Sans plafond, un script qui poste 50 000 cibles distinctes fait rendre 50 000
    // `<tr>` à l'écran admin — la seule charge utile de la page dont la taille serait pilotée
    // par l'extérieur. Le plafond est ~2,5× le vocabulaire réel : il ne coupe aucun cas
    // légitime, et l'écran ANNONCE la troncature (jamais de plafond silencieux).
    const rows = Array.from({ length: CIBLES_INTERNES_MAX + 50 }, (_, i) =>
      ligne('2026-07-01', 'filter_apply', `k${String(i).padStart(4, '0')}`, 'desktop', 1, 1),
    )
    const kpi = kpiFromDailyRows(rows, MOIS, AUJ)

    expect(kpi.technique.parFiltre).toHaveLength(CIBLES_INTERNES_MAX)
    // Le plafond s'applique PAR LISTE, pas au total : une cardinalité anormale sur les filtres
    // ne doit pas manger la place des visus.
    expect(CIBLES_INTERNES_MAX).toBeGreaterThan(100) // large : la queue utile reste entière
  })

  it('aucun event B ⇒ listes VIDES, jamais `undefined`', () => {
    // Le cas de TOUTES les instances au premier chargement après déploiement : un `undefined`
    // ferait planter le `.map()` de l'écran, sur une instance parfaitement saine.
    const kpi = kpiFromDailyRows(
      [ligne('2026-07-01', 'page_view', '*', 'desktop', 10, 5)],
      MOIS,
      AUJ,
    )

    expect(kpi.technique.parFiltre).toEqual([])
    expect(kpi.technique.parStat).toEqual([])
  })

  it('les 4 champs techniques préexistants sont INCHANGÉS (extension purement additive)', () => {
    const rows = [
      ligne('2026-07-01', 'page_view', '*', 'desktop', 10, 5),
      ligne('2026-07-01', 'page_view', '/especes', 'desktop', 4, 2),
      ligne('2026-07-01', 'filter_apply', 'selectedMois', 'desktop', 12, 5),
      ligne('2026-07-01', 'stat_toggle', 'phenologie', 'mobile', 3, 2),
    ]
    const kpi = kpiFromDailyRows(rows, MOIS, AUJ)

    expect(kpi.technique.parJour).toEqual([{ jour: '2026-07-01', visites: 5, pages: 10 }])
    expect(kpi.technique.parDevice).toEqual([{ device: 'desktop', visites: 5 }])
    // Les deux nouveaux `event_type` apparaissent dans `parEventType` SANS une ligne de code :
    // il ne compte que les lignes sentinelles, et l'ingestion les produit d'elle-même.
    expect(kpi.technique.parEventType).toEqual([
      { eventType: 'page_view', evenements: 10, visiteurs: 5 },
    ])
    expect(kpi.technique.topCibles).toEqual([
      { eventType: 'filter_apply', target: 'selectedMois', evenements: 12, visiteurs: 5 },
      { eventType: 'page_view', target: '/especes', evenements: 4, visiteurs: 2 },
      { eventType: 'stat_toggle', target: 'phenologie', evenements: 3, visiteurs: 2 },
    ])
  })

  it('un event B ne compte JAMAIS comme une visite (la vitrine est intouchée)', () => {
    // Le grief de véracité central du lot : un clic de filtre n'est pas une visite.
    const kpi = kpiFromDailyRows(
      [
        ligne('2026-07-01', 'page_view', '*', 'desktop', 10, 5),
        ligne('2026-07-01', 'filter_apply', '*', 'desktop', 400, 300),
        ligne('2026-07-01', 'stat_toggle', '*', 'desktop', 900, 700),
      ],
      MOIS,
      AUJ,
    )

    expect(kpi.visites).toBe(5)
    expect(kpi.pagesExplorees).toBe(10)
    expect(kpi.vide).toBe(false)
  })
})
