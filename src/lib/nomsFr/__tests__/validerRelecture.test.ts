// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La dernière étape de la relecture des noms (story `backlog-noms-fr-1`, T5) : partie pure du script
 * `scripts/noms-fr/valider.ts`. La liste courte applique les règles du guide et ne valide rien ;
 * l'intégration n'écrit au TSV que ce que le relecteur a gardé.
 */
import { describe, it, expect } from 'vitest'
import { integrerDecisions, motifRejetSupra, preparerListe, type LigneListe } from '../../../../scripts/noms-fr/valider'

const ligne = (o: Record<string, string>) => ({
  cd_ref: '1', rang: 'famille', lb_nom: 'Xidae', nom_fr: '', source: '', brouillon_taxref: '', nb_obs: '1', statut: 'manquant',
  note: '', inat_fr: '', gbif_fr: '', wiki_fr: '', wiki_phrase: '', proposition: '', accord: '0', confiance: 'aucune', ...o,
})

describe('motifRejetSupra : les règles de forme du guide', () => {
  it('une liste, un nom trop long, le latin, un singulier sont rejetés', () => {
    expect(motifRejetSupra('Hérons et apparentés', 'Ardeidae')).toBe('liste')
    expect(motifRejetSupra('Ibis, Spatules', 'Threskiornithidae')).toBe('liste')
    expect(motifRejetSupra('Musaraignes, hérissons et taupes', 'Eulipotyphla')).toBe('liste')
    expect(motifRejetSupra('Abeilles des sables très très longues', 'Andrenidae')).toMatch(/28/)
    expect(motifRejetSupra('lamiales', 'Lamiales')).toBe('identique au latin')
    expect(motifRejetSupra('Diploure', 'Diplura')).toBe('singulier')
    expect(motifRejetSupra('Grèbes', 'Podicipedidae')).toBe(null)
    expect(motifRejetSupra('Sphinx', 'Sphingidae')).toBe(null)
  })
})

describe('preparerListe', () => {
  const liste = preparerListe([
    ligne({ lb_nom: 'Podicipedidae', proposition: 'Grèbes', confiance: 'forte', brouillon_taxref: 'Grèbes', inat_fr: 'Grèbes', nb_obs: '900' }),
    ligne({ lb_nom: 'Carabidae', proposition: 'carabidés', confiance: 'forte', inat_fr: 'Carabidés', wiki_fr: 'Carabidés', nb_obs: '50' }),
    ligne({ lb_nom: 'Alphaeidae', proposition: 'Alphées', confiance: 'a-verifier', inat_fr: 'Alphées' }),
    ligne({ lb_nom: 'Ardeidae', proposition: 'Hérons et apparentés', confiance: 'forte' }),
    ligne({ lb_nom: 'Falconidae', proposition: 'Faucons', confiance: 'forte', inat_fr: 'Faucons', wiki_fr: 'Faucons | Falconidés', gbif_fr: 'Falconidés (ITIS)' }),
    ligne({ statut: 'existant', rang: 'ordre', lb_nom: 'Passeriformes', nom_fr: 'Passériformes', proposition: 'Passereaux', confiance: 'forte', brouillon_taxref: 'Passereaux' }),
    ligne({ statut: 'existant', rang: 'famille', lb_nom: 'Emydidae', nom_fr: 'Émydidés', proposition: 'émydidés', confiance: 'forte' }),
    ligne({ statut: 'existant', rang: 'famille', lb_nom: 'Aeshnidae', nom_fr: 'Aeshnidés', proposition: 'Æschnidés', confiance: 'forte', inat_fr: 'Æschnidés' }),
    ligne({ statut: 'existant', rang: 'ordre', lb_nom: 'Gruiformes', nom_fr: 'Gruiformes', proposition: 'Grues, râles et apparentés', confiance: 'forte' }),
    ligne({ statut: 'espece', rang: 'espece', cd_ref: '10502', lb_nom: 'Lucanus cervus', note: 'titre actuel : Cerf-volant (mâle) ; aussi : Lucane', proposition: 'Lucane cerf-volant', confiance: 'forte', brouillon_taxref: 'Lucane cerf-volant' }),
    ligne({ statut: 'espece', rang: 'espece', cd_ref: '1', lb_nom: 'Picus viridis', note: 'titre actuel : Pic vert ; aussi : Pivert', proposition: 'Pic vert', confiance: 'forte' }),
  ])
  const par = (lb: string) => liste.find((l) => l.lb_nom === lb)

  it('un manquant entre s’il a deux sources d’accord et passe les règles, recapitalisé', () => {
    expect(par('Podicipedidae')).toMatchObject({ bloc: 'manquant', decision: 'garder', nom_retenu: 'Grèbes', source: 'taxref-relu', appui: 'TaxRef, iNaturalist' })
    expect(par('Carabidae')).toMatchObject({ nom_retenu: 'Carabidés', source: 'inat-relu' })
    expect(par('Alphaeidae')).toBeUndefined()
    expect(par('Ardeidae')).toBeUndefined()
  })

  it('les noms savants que les sources citent deviennent des alias proposés', () => {
    expect(par('Falconidae')?.alias).toBe('Falconidés')
  })

  it('un changement (Q-N1) : l’ancien nom devient l’alias, sauf une graphie corrigée', () => {
    expect(par('Passeriformes')).toMatchObject({ bloc: 'changement', nom_actuel: 'Passériformes', nom_retenu: 'Passereaux', alias: 'Passériformes' })
    expect(par('Emydidae')).toBeUndefined() // casse seule : rien ne change
    expect(par('Aeshnidae')).toMatchObject({ bloc: 'changement', nom_retenu: 'Æschnidés' })
  })

  it('un nom identique au latin sans proposition recevable : à retirer', () => {
    expect(par('Gruiformes')).toMatchObject({ bloc: 'identique-latin', decision: 'rejeter' })
  })

  it('une surcharge seulement si la proposition change le titre, sans parenthèse', () => {
    expect(par('Lucanus cervus')).toMatchObject({ bloc: 'surcharge', nom_actuel: 'Cerf-volant (mâle)', nom_retenu: 'Lucane cerf-volant', source: 'taxref-relu' })
    expect(par('Picus viridis')).toBeUndefined()
  })

  it('l’ordre de relecture : changements, manquants (par observations), surcharges, identiques au latin', () => {
    expect(liste.map((l) => l.bloc)).toEqual(['changement', 'changement', 'manquant', 'manquant', 'manquant', 'surcharge', 'identique-latin'])
    expect(liste.filter((l) => l.bloc === 'manquant').map((l) => l.lb_nom)).toEqual(['Podicipedidae', 'Carabidae', 'Falconidae'])
  })
})

describe('integrerDecisions', () => {
  const TSV = [
    'cd_ref\trang\tlb_nom\tnom_fr\tsource\talias',
    '185961\tclasse\tAves\tOiseaux\tseed-2026-06-23\t',
    '1\tordre\tGruiformes\tGruiformes\tseed-2026-06-23\t',
    '2\tordre\tPasseriformes\tPassériformes\tseed-2026-06-23\t',
    '3\tordre\tPrimates\tPrimates\tseed-2026-06-23\t',
    '',
  ].join('\n')
  const l = (o: Partial<LigneListe>): LigneListe => ({
    bloc: 'manquant', decision: 'garder', rang: 'famille', lb_nom: 'Podicipedidae', cd_ref: '186000', nb_obs: '1', nom_actuel: '',
    nom_retenu: 'Grèbes', alias: '', source: 'taxref-relu', appui: '', wiki_phrase: '', note: '', ...o,
  })

  it('applique les lignes gardées, à leur place, avec source et alias', () => {
    const { tsv, modifiees } = integrerDecisions(TSV, [
      l({}),
      l({ lb_nom: 'Falconidae', nom_retenu: 'Faucons', alias: 'Falconidés', source: 'inat-relu' }),
      l({ bloc: 'changement', rang: 'ordre', lb_nom: 'Passeriformes', nom_actuel: 'Passériformes', nom_retenu: 'Passereaux', alias: 'Passériformes' }),
      l({ bloc: 'surcharge', rang: 'espece', lb_nom: 'Lucanus cervus', cd_ref: '10502', nom_retenu: 'Lucane cerf-volant' }),
      l({ lb_nom: 'Alcidae', nom_retenu: 'Guillemots', decision: 'rejeter' }),
    ])
    expect(tsv.split('\n')).toEqual([
      'cd_ref\trang\tlb_nom\tnom_fr\tsource\talias',
      '185961\tclasse\tAves\tOiseaux\tseed-2026-06-23\t',
      '1\tordre\tGruiformes\tGruiformes\tseed-2026-06-23\t',
      '2\tordre\tPasseriformes\tPassereaux\ttaxref-relu\tPassériformes',
      '3\tordre\tPrimates\tPrimates\tseed-2026-06-23\t',
      '186000\tfamille\tFalconidae\tFaucons\tinat-relu\tFalconidés',
      '186000\tfamille\tPodicipedidae\tGrèbes\ttaxref-relu\t',
      '10502\tespece\tLucanus cervus\tLucane cerf-volant\ttaxref-relu\t',
      '',
    ])
    expect(modifiees).toContain('ordre Passeriformes : « Passériformes » → « Passereaux »')
    expect(modifiees).toHaveLength(4)
  })

  it('le bloc identique-latin rejeté retire toutes ces lignes, observées ou non', () => {
    const { tsv } = integrerDecisions(TSV, [l({ bloc: 'identique-latin', rang: 'ordre', lb_nom: 'Gruiformes', decision: 'rejeter', nom_retenu: '', source: '' })])
    expect(tsv).not.toMatch(/Gruiformes|Primates/)
    expect(tsv).toContain('Passériformes')
  })

  it('refuse un a-trancher oublié, un nom hors règles, une source inconnue, des décisions mêlées', () => {
    expect(() => integrerDecisions(TSV, [l({ decision: 'a-trancher' })])).toThrow(/ligne 2.*a-trancher/)
    expect(() => integrerDecisions(TSV, [l({ nom_retenu: 'Grèbes et apparentés' })])).toThrow(/liste/)
    expect(() => integrerDecisions(TSV, [l({ source: 'wikipedia' })])).toThrow(/source/)
    expect(() => integrerDecisions(TSV, [
      l({ bloc: 'identique-latin', rang: 'ordre', lb_nom: 'Gruiformes', decision: 'rejeter' }),
      l({ bloc: 'identique-latin', rang: 'ordre', lb_nom: 'Primates', decision: 'garder' }),
    ])).toThrow(/mêle/)
  })

  it('un nouveau déjà présent, ou un changement absent, est refusé ; le générateur relit le résultat', () => {
    expect(() => integrerDecisions(TSV, [l({ rang: 'classe', lb_nom: 'Aves', nom_retenu: 'Oiseaux' })])).toThrow(/déjà/)
    expect(() => integrerDecisions(TSV, [l({ bloc: 'changement', lb_nom: 'Paridae', nom_retenu: 'Mésanges' })])).toThrow(/absente/)
    expect(() => integrerDecisions(TSV, [l({ alias: 'Grèbes' })])).toThrow(/alias.*identique au nom/)
  })

  it('une source editorial cite sa référence dans la note, sinon la ligne est refusée (guide, D-N9)', () => {
    expect(() => integrerDecisions(TSV, [l({ source: 'editorial', note: '' })])).toThrow(/ligne 2.*editorial.*note/)
    expect(() => integrerDecisions(TSV, [l({ source: 'editorial', note: '   ' })])).toThrow(/editorial.*note/)
    expect(integrerDecisions(TSV, [l({ source: 'editorial', note: 'R4 : Wikipédia atteste « Les grèbes (Podicipedidae) »' })]).modifiees).toHaveLength(1)
  })
})
