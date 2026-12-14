// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les trois paires sans base : leur échantillonnage sur un feed fabriqué, leurs mesures sur un
 * faux serveur, et leur rejeu sur un relevé fabriqué.
 */
import { describe, it, expect } from 'vitest'
import { executerRejeu } from '../executer'
import { fabriquerContexte } from '../infra'
import P1, { echantillonner } from '../paires/p1-observations-espece'
import P2 from '../paires/p2-especes-commune'
import P3, { noeudsArbre, noeudsPortantRangsVides, taxonsNommes } from '../paires/p3-especes-taxon'
import { comparer, type ReponseHttp } from '../types'
import { encoderCatalogue } from '@/lib/especes/catalogueCompact'
import { cleEspece } from '@/lib/especeComptable'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

const AUJOURDHUI = '2026-09-29'

function esp(o: Partial<EspeceCatalogue> & { cd_ref: number }): EspeceCatalogue {
  return {
    cd_ref_sp: o.cd_ref,
    nom_valide: `Taxon ${o.cd_ref}`, nom_vern: null, group1_inpn: null, group2_inpn: null,
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
    cd_ref_regne: 1, cd_ref_phylum: 2, cd_ref_classe: 3, cd_ref_ordre: 4, cd_ref_famille: 5,
    nb_obs: 10, nb_communes: 1, lr_categorie: null, lr_portee: null, lr_nb_statuts: 0,
    ...o,
  } as EspeceCatalogue
}

function contexte(routes: Record<string, unknown>, perimetre: string[] = []) {
  const vus: string[] = []
  const get = async (url: string): Promise<ReponseHttp> => {
    const p = new URL(url).pathname + new URL(url).search
    vus.push(p)
    return p in routes ? { statut: 200, corps: routes[p] } : { statut: 404, corps: { error: 'absent' } }
  }
  const c = fabriquerContexte({
    serveur: 'http://sonde.invalid', schema: 'web', aujourdhui: AUJOURDHUI, perimetre: { regnes: perimetre },
    budget: 100_000, requeteSql: async () => [], get, memoPartage: new Map(),
  })
  return { ...c, vus }
}

describe('P1 : échantillon calculé sur le feed servi, jamais un cd_ref en dur', () => {
  const feed = [
    esp({ cd_ref: 1, nb_obs: 500 }),
    esp({ cd_ref: 2, nb_obs: 400 }),
    esp({ cd_ref: 20, cd_ref_sp: 2, nb_obs: 450 }),
    esp({ cd_ref: 3, cd_ref_sp: null, nb_obs: 900 }),
    esp({ cd_ref: 4, nb_obs: 10 }),
  ]

  it('prend les espèces les plus observées, l’infra-spécifique AVEC son espèce parente, et un non-espèce', () => {
    expect(echantillonner(feed).map((e) => e.cd_ref).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 20])
  })

  it('mesure la card contre le KPI de la fiche, une fiche en 404 est une ABSENCE', async () => {
    const payload = encoderCatalogue(feed.slice(0, 2))
    const { contexte: ctx } = contexte({
      '/api/especes/catalogue/': payload,
      '/api/especes/1/stats/': { kpi: { nb_obs: 480 } },
    })
    const m = await P1.mesurer(ctx)
    const v = comparer(m.A, m.B, [], AUJOURDHUI, { fraicheurAttestee: true })
    expect(v.etat).toBe('ROUGE')
    if (v.etat === 'ROUGE') expect(v.divergents).toBe(2)
    const fiche2 = m.B.forme === 'serie' ? m.B.points.find((p) => p.cle.endsWith('(2)')) : undefined
    expect(fiche2?.v).toEqual({ presente: false, pourquoi: 'fiche en 404' })
  })

  it('sans fraîcheur attestée, l’écart card/fiche ne crie pas (la card est lue à travers le cache)', async () => {
    const payload = encoderCatalogue([feed[0]])
    const { contexte: ctx } = contexte({
      '/api/especes/catalogue/': payload,
      '/api/especes/1/stats/': { kpi: { nb_obs: 480 } },
    })
    const m = await P1.mesurer(ctx)
    expect(comparer(m.A, m.B, [], AUJOURDHUI, { fraicheurAttestee: false }).etat).toBe('INDETERMINE')
  })
})

describe('P2 : toutes les communes, point par point, et une chaîne numérique concorde avec son nombre', () => {
  it('VERT quand la carte et la page territoire disent la même chose', async () => {
    const { contexte: ctx } = contexte({
      '/api/communes/stats/': [{ insee: '80001', nb_esp: 12 }, { insee: '80002', nb_esp: '7' }],
      '/api/territoires/stats/?type=com': [{ code: '80002', nb_esp: 7 }, { code: '80001', nb_esp: '12' }],
    })
    const m = await P2.mesurer(ctx)
    expect(comparer(m.A, m.B, [], AUJOURDHUI).etat).toBe('VERT')
  })

  it('ROUGE sur une commune qui manque d’un côté, et le point est nommé par son code', async () => {
    const { contexte: ctx } = contexte({
      '/api/communes/stats/': [{ insee: '80001', nb_esp: 12 }],
      '/api/territoires/stats/?type=com': [{ code: '80001', nb_esp: 12 }, { code: '80003', nb_esp: 0 }],
    })
    const m = await P2.mesurer(ctx)
    const v = comparer(m.A, m.B, [], AUJOURDHUI)
    expect(v.etat).toBe('ROUGE')
    if (v.etat === 'ROUGE') expect(v.premier?.cle).toBe('80003')
  })
})

describe('P3 : deux surfaces, cas obligatoire classe = « », périmètre de règnes respecté', () => {
  const feed = [
    esp({ cd_ref: 1 }),
    esp({ cd_ref: 10, cd_ref_sp: 1 }),
    esp({ cd_ref: 2 }),
    esp({ cd_ref: 5, cd_ref_sp: null, classe: '', cd_ref_classe: null }),
    esp({ cd_ref: 6, classe: '', cd_ref_classe: null }),
    esp({ cd_ref: 7, regne: 'Plantae', classe: 'Magnoliopsida', cd_ref_classe: 99 }),
  ]

  it('les taxons nommés sont les plus fournis, jamais un nom vide', () => {
    const t = taxonsNommes(feed.slice(0, 5))
    expect(t.map((x) => `${x.rang}:${x.nom}`)).toEqual(['classe:Aves', 'ordre:Passeriformes', 'famille:Turdidae'])
  })

  it('mesure les deux surfaces ; l’arbre compte les cards, la fiche compte par cleEspece', async () => {
    const { contexte: ctx, vus } = contexte(
      {
        '/api/especes/catalogue/': encoderCatalogue(feed),
        '/api/taxons/classe/3/stats/': { kpi: { nb_especes: 2 } },
        '/api/taxons/classe/3/especes/': { especes: [{ cd_ref: '1' }, { cd_ref: '2' }] },
        '/api/taxons/ordre/4/stats/': { kpi: { nb_especes: 2 } },
        '/api/taxons/ordre/4/especes/': { especes: [{ cd_ref: '1' }, { cd_ref: '2' }] },
        '/api/taxons/famille/5/stats/': { kpi: { nb_especes: 2 } },
        '/api/taxons/famille/5/especes/': { especes: [{ cd_ref: '1' }, { cd_ref: '2' }] },
      },
      ['Animalia']
    )
    const m = await P3.mesurer(ctx)
    const pts = (x: typeof m.A) => (x.forme === 'serie' ? x.points : [])
    const cles = pts(m.A).map((p) => p.cle)
    // AC16 : les deux taxons sans classe s'accrochent à l'embranchement Chordata, et c'est là
    // qu'ils sont mesurés (aucun nœud « Classe non renseignée » depuis la compaction).
    expect(cles).toContain('arbre /especes · phylum Chordata')
    expect(cles.some((c) => /non renseign/.test(c))).toBe(false)
    // Périmètre Animalia : la ligne Plantae n'est jamais échantillonnée.
    expect(vus.some((u) => u.includes('/99/'))).toBe(false)
    const v = comparer(m.A, m.B, [], AUJOURDHUI, { fraicheurAttestee: false })
    expect(v.etat).toBe('ROUGE')
    if (v.etat === 'ROUGE') {
      // Fiches vertes ; premier rouge : l'arbre Aves, 2 espèces pour 3 cards (la sous-espèce).
      expect(v.premier?.cle).toBe('arbre /especes · classe Aves')
      expect(v.premier?.a).toEqual({ presente: true, n: 2 })
      expect(v.premier?.b).toEqual({ presente: true, n: 3 })
    }
    // Chordata : espèces 1 (et sa sous-espèce 10), 2, 6 ; le genre 5 ne compte pas. 4 cards : depuis
    // le lot comptage (C4, fusionné sur `main` le 2026-09-29), la liste LIVRÉE ne rend que des
    // espèces, donc le genre 5 n'est plus une card, et l'écart tombe comme le test anti-tautologie
    // ci-dessous l'annonce. Reste la sous-espèce 10 : le build la replie en base (C2), ce feed de
    // test, écrit à la main et non replié, la porte encore.
    const chordataA = pts(m.A).find((p) => p.cle === 'arbre /especes · phylum Chordata')
    const chordataB = pts(m.B).find((p) => p.cle === 'arbre /especes · phylum Chordata')
    expect(chordataA?.v).toEqual({ presente: true, n: 3 })
    expect(chordataB?.v).toEqual({ presente: true, n: 4 })
  })

  it('⛔ les cards passent par la liste LIVRÉE : une liste qui écarte les non-espèces fait tomber l’écart', async () => {
    // Anti-tautologie de la décision du 2026-09-29 : compter les cards du nœud par cleEspece
    // redonnerait exactement le compteur. C'est pourquoi la surface arbre compte des cards.
    const animalia = feed.filter((e) => e.regne === 'Animalia')
    const parEspece = new Set(animalia.map((e) => cleEspece(e.cd_ref, e.cd_ref_sp)).filter((k) => k !== null))
    expect(parEspece.size).toBe(3)
  })

  it('les nœuds de l’arbre sont dédupliqués : deux homonymes ne font qu’un nœud, jamais une clé en double', () => {
    const homonymes = [esp({ cd_ref: 1 }), esp({ cd_ref: 2, cd_ref_classe: 777 })]
    const n = noeudsArbre(homonymes)
    expect(n.filter((x) => x.rang === 'classe' && x.nom === 'Aves')).toHaveLength(1)
  })

  it('un rang vide est porté par le rang renseigné le plus proche au-dessus', () => {
    const f = [
      esp({ cd_ref: 1, classe: '', cd_ref_classe: null }),
      esp({ cd_ref: 2, phylum: '', classe: '', cd_ref_phylum: null, cd_ref_classe: null }),
    ]
    expect(noeudsPortantRangsVides(f)).toEqual([
      { rang: 'regne', nom: 'Animalia' },
      { rang: 'phylum', nom: 'Chordata' },
    ])
  })

  it('un cd_ref illisible dans la liste de la fiche est INDÉTERMINÉ, jamais fondu dans un NaN', async () => {
    const { contexte: ctx } = contexte(
      {
        '/api/especes/catalogue/': encoderCatalogue(feed.slice(0, 3)),
        '/api/taxons/classe/3/stats/': { kpi: { nb_especes: 2 } },
        '/api/taxons/classe/3/especes/': { especes: [{ cd_ref: 'abc' }, { cd_ref: 'def' }] },
      },
      ['Animalia']
    )
    await expect(P3.mesurer(ctx)).rejects.toThrow(/illisible/)
  })
})

describe('rejeu d’un relevé archivé', () => {
  it('un relevé incomplet n’est jamais un vert : INDÉTERMINÉ au rejeu', () => {
    const incomplet = { P1: { echantillon: [{ nom: 'X', cd_ref: 1, A_card_vm: 3 }] } }
    const [r] = executerRejeu([P1], incomplet, AUJOURDHUI)
    expect(r.verdict.etat).toBe('INDETERMINE')
    if (r.verdict.etat === 'INDETERMINE') expect(r.verdict.raison).toMatch(/A_card_route/)
  })
})
