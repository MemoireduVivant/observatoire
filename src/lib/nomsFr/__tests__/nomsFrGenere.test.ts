// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `noms-fr.tsv` est la seule source ; `nomsFr.genere.ts` en dérive (story `backlog-noms-fr-1`,
 * D1-2, D1-4, AC1).
 *
 * Le test de synchronisation rejoue le générateur en mémoire sur le TSV du dépôt : si l'un bouge
 * sans l'autre, il rougit et dit quoi faire. Les refus du générateur sont ceux qui rendraient
 * l'aplati `TAXON_LABELS_FR` ambigu ou une ligne illisible.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { genererModuleNomsFr, lireNomsFr } from '../../../../scripts/noms-fr/generer'

const ICI = path.join(__dirname, '..')
const TSV = fs.readFileSync(path.join(ICI, 'noms-fr.tsv'), 'utf8')
const GENERE = fs.readFileSync(path.join(ICI, 'nomsFr.genere.ts'), 'utf8')

const ENTETE = 'cd_ref\trang\tlb_nom\tnom_fr\tsource\talias'
const tsv = (...lignes: string[]) => [ENTETE, ...lignes].join('\n') + '\n'

describe('synchronisation TSV → module généré (AC1)', () => {
  it('le module généré est exactement ce que le générateur produit du TSV', () => {
    expect(GENERE === genererModuleNomsFr(TSV), 'nomsFr.genere.ts ne correspond plus à noms-fr.tsv : lancez npm run noms-fr:generer').toBe(true)
  })

  it('le module porte l’en-tête « fichier généré » et nomme sa source', () => {
    expect(GENERE).toMatch(/Fichier généré.*ne pas modifier/)
    expect(GENERE).toContain('noms-fr.tsv')
  })
})

describe('lecture du TSV', () => {
  it('lit les lignes supra et les surcharges d’espèces', () => {
    const lu = lireNomsFr(
      tsv('186266\tordre\tChelonii\tTortues\ttaxref-relu', '10502\tespece\tLucanus cervus\tLucane cerf-volant\teditorial'),
    )
    expect(lu.supra.ordre).toEqual({ Chelonii: 'Tortues' })
    expect(lu.especes).toEqual({ 10502: 'Lucane cerf-volant' })
  })

  it('une ligne supra sans cd_ref est admise (valeur absente de TaxRef à ce rang, jamais devinée)', () => {
    expect(lireNomsFr(tsv('\tclasse\tReptilia\tReptiles\tseed-2026-06-23')).supra.classe).toEqual({ Reptilia: 'Reptiles' })
  })

  it('les alias : colonne finale, séparés par « | », vide ou absente sans alias', () => {
    const lu = lireNomsFr(
      tsv(
        '1\tordre\tLepidoptera\tPapillons\ttaxref-relu\tLépidoptères',
        '2\tordre\tPasseriformes\tPassereaux\ttaxref-relu\tPassériformes | Oiseaux percheurs ',
        '3\tordre\tTrichoptera\tTrichoptères\tseed-2026-06-23\t',
        '4\tfamille\tParidae\tMésanges\ttaxref-relu',
      ),
    )
    expect(lu.alias.ordre).toEqual({ Lepidoptera: ['Lépidoptères'], Passeriformes: ['Passériformes', 'Oiseaux percheurs'] })
    expect(lu.alias.famille).toEqual({})
  })

  it('le module généré porte ALIAS_FR_SUPRA, une entrée par taxon qui en a', () => {
    const genere = genererModuleNomsFr(tsv('1\tordre\tLepidoptera\tPapillons\ttaxref-relu\tLépidoptères'))
    expect(genere).toContain('export const ALIAS_FR_SUPRA')
    expect(genere).toContain('"Lepidoptera": ["Lépidoptères"],')
  })
})

describe('refus du générateur (D1-4)', () => {
  const refuse = (contenu: string, motif: RegExp) => expect(() => lireNomsFr(contenu)).toThrow(motif)

  it('en-tête inattendu', () => {
    refuse('cd_ref\trang\tlb_nom\tnom_fr\n', /en-tête/)
  })

  it('rang inconnu, nombre de colonnes faux, nom français vide', () => {
    refuse(tsv('1\tgenre\tVulpes\tRenards\teditorial'), /rang/)
    refuse(tsv('1\tclasse\tAves\tOiseaux'), /colonnes/)
    refuse(tsv('1\tclasse\tAves\tOiseaux\tseed-2026-06-23\t\tde trop'), /colonnes/)
    refuse(tsv('1\tclasse\tAves\t \tseed-2026-06-23'), /vide/)
  })

  it('source inconnue', () => {
    refuse(tsv('1\tclasse\tAves\tOiseaux\twikipedia'), /source/)
  })

  it('un (rang, lb_nom) en double', () => {
    refuse(tsv('1\tclasse\tAves\tOiseaux\tseed-2026-06-23', '1\tclasse\tAves\tOiseaux\tseed-2026-06-23'), /double/)
  })

  it('un même lb_nom avec deux noms français sur deux rangs (l’aplati deviendrait ambigu)', () => {
    refuse(tsv('1\tclasse\tXus\tLes X\tseed-2026-06-23', '2\tordre\tXus\tAutres X\tseed-2026-06-23'), /ambigu/)
  })

  it('un cd_ref d’espèce en double, ou une espèce sans cd_ref', () => {
    refuse(tsv('10502\tespece\tLucanus cervus\tA\teditorial', '10502\tespece\tLucanus cervus\tB\teditorial'), /double/)
    refuse(tsv('\tespece\tLucanus cervus\tA\teditorial'), /cd_ref/)
  })

  it('un nom identique au latin, hors seed historique (D-N9)', () => {
    refuse(tsv('1\tordre\tLamiales\tLamiales\ttaxref-relu'), /identique au latin/)
    expect(() => lireNomsFr(tsv('1\tordre\tPrimates\tPrimates\tseed-2026-06-23'))).not.toThrow()
  })

  it('un alias identique au nom, au latin, en double, ou posé sur une espèce', () => {
    refuse(tsv('1\tordre\tLepidoptera\tPapillons\ttaxref-relu\tpapillons'), /alias.*identique au nom/)
    refuse(tsv('1\tordre\tLepidoptera\tPapillons\ttaxref-relu\tLEPIDOPTERA'), /alias.*identique au latin/)
    refuse(tsv('1\tordre\tLepidoptera\tPapillons\ttaxref-relu\tLépidoptères | Lépidoptères'), /alias.*double/)
    refuse(tsv('10502\tespece\tLucanus cervus\tLucane cerf-volant\teditorial\tLucane'), /alias.*espèce/)
    refuse(tsv('1\tordre\tLepidoptera\tPapillons\ttaxref-relu\tLépidoptères |  '), /alias vide/)
  })

  it('un lb_nom qui viserait le prototype', () => {
    refuse(tsv('\tfamille\t__proto__\tX\teditorial'), /réservé/)
  })

  it('des lignes hors d’ordre (rang, puis lb_nom) : le message désigne la ligne', () => {
    refuse(tsv('1\tordre\tOdonata\tOdonates\tseed-2026-06-23', '2\tclasse\tAves\tOiseaux\tseed-2026-06-23'), /ligne 3.*ordre/)
    refuse(tsv('1\tclasse\tInsecta\tInsectes\tseed-2026-06-23', '2\tclasse\tAves\tOiseaux\tseed-2026-06-23'), /ligne 3/)
  })
})
