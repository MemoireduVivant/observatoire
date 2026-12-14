// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story B4 (`backlog-perf-catalogue-coupe-verticale`) — encodeur / décodeur de la
 * **forme compacte** du catalogue d'espèces (D1, D3, D4, D8, D11).
 *
 * Couvre AC01 (la forme), AC03 (ronde complète), AC04 (⛔ identité de référence),
 * AC05 (⛔ `sp` porte l'absence de `cd_ref_sp`, INV-004), AC06 (échec bruyant sur
 * version inconnue), AC06-ter (ordre préservé) et le filtre de périmètre de D5.
 */
import { describe, it, expect } from 'vitest'
import {
  CATALOGUE_FORME_VERSION,
  encoderCatalogue,
  decoderCatalogue,
  filtrerCatalogueParRegne,
  regneDeLigne,
} from '../catalogueCompact'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

/** Ligne catalogue complète, à partir d'un sous-ensemble (patron de la fixture E2E). */
function mk(p: Partial<EspeceCatalogue> & { cd_ref: number }): EspeceCatalogue {
  return {
    nom_valide: null,
    nom_vern: null,
    group1_inpn: null,
    group2_inpn: null,
    regne: null,
    phylum: null,
    classe: null,
    ordre: null,
    famille: null,
    cd_ref_regne: null,
    cd_ref_phylum: null,
    cd_ref_classe: null,
    cd_ref_ordre: null,
    cd_ref_famille: null,
    nb_obs: 0,
    nb_communes: 0,
    lr_categorie: null,
    lr_portee: null,
    lr_nb_statuts: 0,
    ...p,
  }
}

/** Deux espèces d'une MÊME lignée (AC03, AC04) — les 12 champs de lignée identiques. */
const LIGNEE_MUSTELIDAE = {
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Mammalia',
  ordre: 'Carnivora',
  famille: 'Mustelidae',
  group1_inpn: 'Vertébrés',
  group2_inpn: 'Mammifères',
  cd_ref_regne: 183,
  cd_ref_phylum: 184,
  cd_ref_classe: 185,
  cd_ref_ordre: 186,
  cd_ref_famille: 187,
} as const

const JEU: EspeceCatalogue[] = [
  // (a) lignée complète, avec `lr_*` renseignés
  mk({
    cd_ref: 60630,
    cd_ref_sp: 60630,
    nom_valide: 'Lutra lutra',
    nom_vern: "Loutre d'Europe",
    nb_obs: 1234,
    nb_communes: 42,
    lr_categorie: 'VU',
    lr_portee: 'Nationale',
    lr_nb_statuts: 3,
    ...LIGNEE_MUSTELIDAE,
  }),
  // (b) MÊME lignée que (a) — c'est ce couple qui prouve AC04
  mk({
    cd_ref: 60686,
    cd_ref_sp: 60686,
    nom_valide: 'Mustela nivalis',
    nom_vern: 'Belette',
    nb_obs: 12,
    nb_communes: 3,
    ...LIGNEE_MUSTELIDAE,
  }),
  // (c) lignée à `null` partiels + `cd_ref_*` à `null` + `nom_vern` absent
  mk({
    cd_ref: 9101,
    cd_ref_sp: null,
    nom_valide: 'Rosa canina',
    nom_vern: null,
    regne: 'Plantae',
    phylum: 'Tracheophyta',
    classe: null,
    ordre: null,
    famille: 'Rosaceae',
    group1_inpn: 'Trachéophytes',
    group2_inpn: null,
    cd_ref_regne: 7399,
    cd_ref_phylum: null,
    cd_ref_classe: null,
    cd_ref_ordre: null,
    cd_ref_famille: null,
    nb_obs: 300,
    nb_communes: 25,
  }),
  // (d) `lr_*` à null (une VM sans la colonne, ou un taxon non évalué)
  mk({
    cd_ref: 3424,
    cd_ref_sp: 3424,
    nom_valide: 'Columba palumbus',
    nom_vern: 'Pigeon ramier',
    nb_obs: 8000,
    nb_communes: 200,
    lr_categorie: null,
    lr_portee: null,
    lr_nb_statuts: 0,
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Aves',
    ordre: 'Columbiformes',
    famille: 'Columbidae',
    group1_inpn: 'Vertébrés',
    group2_inpn: 'Oiseaux',
    cd_ref_regne: 183,
    cd_ref_phylum: 184,
    cd_ref_classe: 188,
    cd_ref_ordre: null,
    cd_ref_famille: 189,
  }),
]

describe('B4 / AC01 — la forme servie est celle de D1', () => {
  it('rend `v`, `sp`, `l` (dictionnaire de lignées) et `e` (espèces positionnelles)', () => {
    const p = encoderCatalogue(JEU)
    expect(p.v).toBe(CATALOGUE_FORME_VERSION)
    expect(p.sp).toBe(true)
    expect(Array.isArray(p.l)).toBe(true)
    expect(Array.isArray(p.e)).toBe(true)
    expect(p.e).toHaveLength(JEU.length)
    // Chaque tuple de lignée porte ses 12 positions, chaque espèce ses 10.
    for (const lig of p.l) expect(lig).toHaveLength(12)
    for (const row of p.e) expect(row).toHaveLength(10)
  })

  it('DÉDUPLIQUE les lignées : 4 espèces, 3 lignées (deux partagent Mustelidae)', () => {
    const p = encoderCatalogue(JEU)
    expect(p.l).toHaveLength(3)
    expect(p.e[0][6]).toBe(p.e[1][6])
    expect(p.e[0][6]).not.toBe(p.e[2][6])
  })

  it('coupe réellement le poids : la forme compacte est plus courte que la forme plate', () => {
    // Le gain se mesure sur un volume réaliste, pas sur 4 lignes : on rejoue la
    // répétition mesurée en pré-vol (une lignée pour ~12 espèces).
    const gros: EspeceCatalogue[] = []
    for (let i = 0; i < 1200; i++) {
      gros.push(mk({ cd_ref: 1_000 + i, cd_ref_sp: 1_000 + i, nom_valide: `Taxon ${i}`, ...LIGNEE_MUSTELIDAE }))
    }
    const plat = JSON.stringify(gros).length
    const compact = JSON.stringify(encoderCatalogue(gros)).length
    expect(compact).toBeLessThan(plat * 0.5)
  })
})

describe('B4 / AC03 — ronde complète encodeur → décodeur', () => {
  it('rend un tableau profondément égal au `EspeceCatalogue[]` d’entrée', () => {
    expect(decoderCatalogue(encoderCatalogue(JEU))).toEqual(JEU)
  })

  it('survit au passage par JSON (c’est le trajet réel : la route sérialise)', () => {
    const transporte = JSON.parse(JSON.stringify(encoderCatalogue(JEU)))
    expect(decoderCatalogue(transporte)).toEqual(JEU)
  })

  it('rend `[]` sur un catalogue vide (état légitime, jamais une erreur)', () => {
    expect(decoderCatalogue(encoderCatalogue([]))).toEqual([])
  })

  it('NORMALISE les trois `lr_*` absents en `null`/`null`/`0` — et c’est la seule normalisation', () => {
    // ⚠️ Documenté plutôt que subi : le type dit lui-même que `null` et l’absence
    // rendent la MÊME card pour `lr_*` (contrairement à `cd_ref_sp`). Les trois
    // chemins SQL passent tous par `mapRow`, qui émet toujours les trois clés.
    const sansLr = [mk({ cd_ref: 42, cd_ref_sp: 42 })]
    delete (sansLr[0] as Partial<EspeceCatalogue>).lr_categorie
    delete (sansLr[0] as Partial<EspeceCatalogue>).lr_portee
    delete (sansLr[0] as Partial<EspeceCatalogue>).lr_nb_statuts
    const [decode] = decoderCatalogue(encoderCatalogue(sansLr))
    expect(decode.lr_categorie).toBeNull()
    expect(decode.lr_portee).toBeNull()
    expect(decode.lr_nb_statuts).toBe(0)
  })
})

describe('B4 / AC04 — ⛔ le décodeur ASSIGNE DEPUIS LA LIGNÉE, il ne recopie pas (D3)', () => {
  const CHAMPS = [
    'regne', 'phylum', 'classe', 'ordre', 'famille', 'group1_inpn', 'group2_inpn',
  ] as const

  /**
   * ⛔ **CE QUE LA MESURE A RÉFUTÉ, le 2026-09-19, et qu'il faut lire AVANT de « réparer »
   * ce bloc.** D3 de la story prescrivait un test d'**identité de référence** (`Object.is`)
   * « vu rougir sur une implémentation qui recopie », au motif que *« V8 n'interne pas les
   * chaînes issues de `JSON.parse`, si bien qu'aujourd'hui les 11 340 lignes portent 11 340
   * chaînes distinctes »*. **C'est faux sur Node 22 / V8**, mesuré : `Object.is` rend `true`
   * après **chacune** des quatre écritures que D3 nomme —
   * `String(s).slice(0)`, `(' ' + s).slice(1)`, `structuredClone(s)`,
   * `JSON.parse(JSON.stringify(s))` — et il rend `true` **aussi sur la forme plate**
   * d'aujourd'hui (`Object.is(A[0].phylum, A[L].phylum) === true` après un `JSON.parse` du
   * payload de 2,2 Mo). V8 internalise ces chaînes des deux côtés.
   *
   * ⇒ Un test `Object.is` seul serait **TAUTOLOGIQUE** : vert sur l'implémentation correcte
   * ET sur celle qui recopie. C'est la faute que `docs/invariants/README.md` appelle « le
   * mensonge le plus confortable du dispositif, puisqu'il est couvert par une CI verte ».
   *
   * ⭐ **Le gain mémoire, lui, est RÉEL — il ne vient simplement pas du partage de chaînes.**
   * Mesuré sur un jeu synthétique au grain de production (11 340 espèces, 912 lignées,
   * `--expose-gc`, Node 22) : la forme plate retient **3,55 Mo** de tas, la forme compacte
   * décodée **1,13 Mo** (− 68 %), avec un pic transitoire de 2,92 Mo pendant que le payload
   * intermédiaire n'est pas encore collecté. ⚠️ Aucun mécanisme n'est affirmé ici : seuls les
   * chiffres le sont (D9 — aucune milliseconde, ni aucun mégaoctet, qui n'ait été mesuré).
   *
   * ⇒ Le gardien est donc **statique** (la forme du décodeur), et l'assertion `Object.is`
   * est conservée comme **témoin de non-régression**, jamais comme preuve.
   */
  it('témoin — deux espèces de la même lignée partagent la même chaîne (NON mordant, cf. ci-dessus)', () => {
    const [a, b] = decoderCatalogue(encoderCatalogue(JEU))
    for (const champ of CHAMPS) {
      expect(Object.is(a[champ], b[champ])).toBe(true)
    }
  })

  it('⛔ GARDE STATIQUE — le corps du décodeur ne recopie aucune valeur de lignée', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const { stripComments } = await import('@/test/stripComments')
    const src = stripComments(
      fs.readFileSync(path.resolve(__dirname, '..', 'catalogueCompact.ts'), 'utf8')
    )
    // ⛔ On borne au LITTÉRAL D'OBJET assigné à `out[i]`, pas à la fonction entière : les
    // messages d'erreur du décodeur emploient légitimement `String(...)` pour se rendre
    // lisibles, et un motif posé sur toute la fonction rougirait sur eux — une garde qu'on
    // désarme le premier jour est une garde que personne ne rallume.
    const debut = src.indexOf('out[i] = {')
    expect(debut).toBeGreaterThan(-1)
    const fin = src.indexOf('  return out', debut)
    expect(fin).toBeGreaterThan(debut)
    const corps = src.slice(debut, fin)
    // Les quatre écritures nommées par D3 — plus `.map(` sur le dictionnaire, qui
    // reconstruirait une lignée par ligne.
    for (const interdit of ['String(', 'structuredClone(', 'JSON.parse(', 'JSON.stringify(']) {
      expect(corps.includes(interdit)).toBe(false)
    }
    // ⚠️ Anti-tautologie de la garde elle-même : le motif DOIT détecter la faute.
    const fautif = corps.replace('regne: lig[LIG_REGNE],', 'regne: String(lig[LIG_REGNE]),')
    expect(fautif).not.toBe(corps)
    expect(fautif.includes('String(')).toBe(true)
  })

  it('les sept champs de lignée sont lus de `lig`, jamais de la ligne d’espèce', () => {
    const p = encoderCatalogue(JEU)
    const [a] = decoderCatalogue(p)
    const lig = p.l[p.e[0][6]]
    expect([a.regne, a.phylum, a.classe, a.ordre, a.famille, a.group1_inpn, a.group2_inpn])
      .toEqual([lig[0], lig[1], lig[2], lig[3], lig[4], lig[5], lig[6]])
  })
})

describe('B4 / AC05 — ⛔ `sp` porte l’absence de `cd_ref_sp`, jamais une valeur (INV-004)', () => {
  it('`sp: false` ⇒ la clé est ABSENTE de l’objet décodé (chemin live, tenant mdv)', () => {
    const sansColonne = JEU.map((e) => {
      const copie = { ...e }
      delete copie.cd_ref_sp
      return copie
    })
    const p = encoderCatalogue(sansColonne)
    expect(p.sp).toBe(false)
    for (const e of decoderCatalogue(p)) {
      expect('cd_ref_sp' in e).toBe(false)
    }
  })

  it('`sp: true` ⇒ `null` et les valeurs sont PRÉSERVÉS distinctement', () => {
    const p = encoderCatalogue(JEU)
    expect(p.sp).toBe(true)
    const decode = decoderCatalogue(p)
    expect('cd_ref_sp' in decode[0]).toBe(true)
    expect(decode[0].cd_ref_sp).toBe(60630)
    expect('cd_ref_sp' in decode[2]).toBe(true)
    expect(decode[2].cd_ref_sp).toBeNull() // ⛔ « ce taxon n’est PAS une espèce »
  })

  /**
   * ⛔ **Cas révélé par la GARDE STATIQUE d'INV-004** (`especeComptable.test.ts`) le
   * 2026-09-19, et non par un test de comportement. L'encodeur portait
   * `esp.cd_ref_sp ?? null` : une clé PRÉSENTE mais `undefined` (objet construit à la
   * main, fixture, spread partiel) y devenait `null`, c'est-à-dire « ce taxon n'est PAS
   * une espèce » — le sens EXACTEMENT INVERSE de « ce feed ne porte pas la colonne ».
   * La garde du dépôt a mordu sur un site NEUF, là où ce fichier était aveugle.
   */
  it('une clé PRÉSENTE mais `undefined` replie vers `sp: false`, jamais vers `null`', () => {
    const bancal = [{ ...JEU[0], cd_ref_sp: undefined }]
    const p = encoderCatalogue(bancal as unknown as EspeceCatalogue[])
    expect(p.sp).toBe(false)
    const [decode] = decoderCatalogue(p)
    expect('cd_ref_sp' in decode).toBe(false)
  })

  it('un feed MIXTE replie vers `sp: false` (le sens SÛR : comptage historique, jamais 0 espèce)', () => {
    const mixte = [{ ...JEU[0] }, { ...JEU[1] }]
    delete mixte[1].cd_ref_sp
    const p = encoderCatalogue(mixte)
    expect(p.sp).toBe(false)
    for (const e of decoderCatalogue(p)) expect('cd_ref_sp' in e).toBe(false)
  })
})

describe('B4 / AC06 — ⛔ échec BRUYANT sur une forme inconnue', () => {
  it('lève sur une version absente', () => {
    expect(() => decoderCatalogue({ sp: true, l: [], e: [] })).toThrow(/forme/i)
  })

  it('lève sur une version future ou passée', () => {
    expect(() => decoderCatalogue({ v: 99, sp: true, l: [], e: [] })).toThrow(/forme/i)
    expect(() => decoderCatalogue({ v: 1, sp: true, l: [], e: [] })).toThrow(/forme/i)
  })

  it('lève sur un TABLEAU (l’ancienne forme plate) plutôt que de rendre `[]` en silence', () => {
    expect(() => decoderCatalogue(JEU)).toThrow(/forme/i)
  })

  it('lève sur `null`, une chaîne, ou un dictionnaire/tableau d’espèces manquant', () => {
    expect(() => decoderCatalogue(null)).toThrow(/forme/i)
    expect(() => decoderCatalogue('{}')).toThrow(/forme/i)
    expect(() => decoderCatalogue({ v: CATALOGUE_FORME_VERSION, sp: true, e: [] })).toThrow(/forme/i)
    expect(() => decoderCatalogue({ v: CATALOGUE_FORME_VERSION, sp: true, l: [] })).toThrow(/forme/i)
  })

  it('lève sur un index de lignée hors dictionnaire (jamais une espèce sans règne)', () => {
    const p = encoderCatalogue(JEU)
    p.e[0][6] = 999
    expect(() => decoderCatalogue(p)).toThrow(/lign/i)
  })
})

describe('B4 / AC06-ter — l’ordre des espèces est préservé, à la ligne près (D11)', () => {
  it('les `cd_ref` ressortent dans l’ordre d’entrée, sans tri ni regroupement', () => {
    const decode = decoderCatalogue(encoderCatalogue(JEU))
    expect(decode.map((e) => e.cd_ref)).toEqual(JEU.map((e) => e.cd_ref))
  })

  it('même quand deux espèces de la même lignée sont SÉPARÉES par une autre lignée', () => {
    const entrelace = [JEU[0], JEU[2], JEU[1], JEU[3]]
    const decode = decoderCatalogue(encoderCatalogue(entrelace))
    expect(decode.map((e) => e.cd_ref)).toEqual([60630, 9101, 60686, 3424])
    // et l’identité de référence tient toujours entre les deux Mustelidae séparés
    expect(Object.is(decode[0].regne, decode[2].regne)).toBe(true)
  })

  it('le dictionnaire s’indexe à la PREMIÈRE RENCONTRE', () => {
    const p = encoderCatalogue([JEU[2], JEU[0], JEU[1]])
    expect(p.l[0][0]).toBe('Plantae')
    expect(p.l[1][0]).toBe('Animalia')
    expect(p.e.map((r) => r[6])).toEqual([0, 1, 1])
  })
})

describe('B4 / D5 — le filtre de périmètre lit la LIGNÉE, et n’élague pas le dictionnaire', () => {
  it('`regneDeLigne` rend le règne porté par la lignée de la ligne', () => {
    const p = encoderCatalogue(JEU)
    expect(regneDeLigne(p, p.e[0])).toBe('Animalia')
    expect(regneDeLigne(p, p.e[2])).toBe('Plantae')
  })

  it('⛔ `regneDeLigne` échoue BRUYAMMENT sur un index de lignée corrompu, comme `decoderCatalogue`', () => {
    // Trouvé en revue adversariale (2026-09-20) : un `?? null` ici absorberait la corruption
    // en silence et ferait disparaître l'espèce SANS ERREUR sur un tenant à périmètre
    // restreint, alors que la même corruption fait déjà lever `decoderCatalogue` côté client
    // sur un tenant à périmètre libre — deux issues opposées pour le même défaut.
    const p = encoderCatalogue(JEU)
    const corrompue = p.e[0].slice() as typeof p.e[0]
    corrompue[6] = 999
    expect(() => regneDeLigne(p, corrompue)).toThrow(/lign/i)
  })

  it('filtre les espèces sans toucher au dictionnaire (D5.1)', () => {
    const p = encoderCatalogue(JEU)
    const filtre = filtrerCatalogueParRegne(p, (r) => r === 'Animalia')
    expect(filtre.e).toHaveLength(3)
    expect(decoderCatalogue(filtre).map((e) => e.cd_ref)).toEqual([60630, 60686, 3424])
    // ⛔ le dictionnaire garde ses lignées ORPHELINES : élaguer imposerait de réindexer
    expect(filtre.l).toHaveLength(3)
    expect(filtre.l).toBe(p.l)
  })

  it('un filtre qui ne retient rien rend `e: []`, et le décodeur rend `[]`', () => {
    const p = encoderCatalogue(JEU)
    const filtre = filtrerCatalogueParRegne(p, () => false)
    expect(decoderCatalogue(filtre)).toEqual([])
  })

  it('`v` et `sp` traversent le filtre sans changer', () => {
    const p = encoderCatalogue(JEU)
    const filtre = filtrerCatalogueParRegne(p, (r) => r === 'Plantae')
    expect(filtre.v).toBe(p.v)
    expect(filtre.sp).toBe(p.sp)
  })
})

describe('B4 / D8 — module PUR : ni `pool`, ni `next/cache`', () => {
  it('le module n’importe rien de serveur', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const src = fs.readFileSync(path.resolve(__dirname, '..', 'catalogueCompact.ts'), 'utf8')
    const { stripComments } = await import('@/test/stripComments')
    const code = stripComments(src)
    expect(code).not.toMatch(/from\s+'@\/lib\/db'/)
    expect(code).not.toMatch(/from\s+'next\/cache'/)
    expect(code).not.toMatch(/from\s+'pg'/)
  })
})

describe('B4 / AC09 — l’arbre du vivant se rend à l’identique depuis le catalogue DÉCODÉ', () => {
  /**
   * ⛔ **Le mode d'échec que ce test ferme est MUET.** `buildTreeSource` lit ses cinq rangs par
   * **indexation dynamique** (`e[nameCol]`) — invisible au `grep`, et rendant `undefined` sans
   * la moindre erreur si la forme changeait. L'arbre se viderait sur une page normale.
   * ⇒ On compare la sortie sur le catalogue PLAT et sur le catalogue passé par
   * encodeur → JSON → décodeur, c'est-à-dire le trajet réel.
   */
  it('`buildTreeSource` rend la MÊME racine, les MÊMES nœuds et le MÊME `cdRefByNode`', async () => {
    const { buildTreeSource } = await import('@/components/especes/treeSourceAdapter')
    const avant = buildTreeSource(JEU)
    const apres = buildTreeSource(decoderCatalogue(JSON.parse(JSON.stringify(encoderCatalogue(JEU)))))
    expect([...apres.speciesData.entries()].sort()).toEqual([...avant.speciesData.entries()].sort())
    expect([...apres.observedCdRefs].sort()).toEqual([...avant.observedCdRefs].sort())
    expect([...apres.cdRefByNode.entries()].sort()).toEqual([...avant.cdRefByNode.entries()].sort())
    // ⚠️ Non vide : une égalité entre deux arbres VIDES serait verte et ne prouverait rien.
    expect(apres.cdRefByNode.size).toBeGreaterThan(0)
    expect(apres.speciesData.size).toBeGreaterThan(0)
  })

  it('`buildTaxoTree` rend la MÊME hiérarchie', async () => {
    const { buildTreeSource } = await import('@/components/especes/treeSourceAdapter')
    const { buildTaxoTree } = await import('../buildTaxoTree')
    const sAvant = buildTreeSource(JEU)
    const sApres = buildTreeSource(decoderCatalogue(encoderCatalogue(JEU)))
    const avant = buildTaxoTree(sAvant.speciesData, sAvant.observedCdRefs, sAvant.cdRefByNode)
    const apres = buildTaxoTree(sApres.speciesData, sApres.observedCdRefs, sApres.cdRefByNode)
    expect(apres).toEqual(avant)
    expect(avant?.children?.length ?? 0).toBeGreaterThan(0)
  })
})
