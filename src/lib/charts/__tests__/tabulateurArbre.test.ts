// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-vue-tableau-6` (AC1, D6-1, D6-2) : le tabulateur d'arbre de `projeterTable`, commun
 * aux familles `treemap`, `sunburst` et `tree`. Une ligne par feuille AFFICHÉE ; une colonne par
 * rang présent dans l'arbre, en-têtes français ; « Nom français » du rang le plus fin de la ligne ;
 * puis la mesure dessinée, puis les annexes. La racine n'est jamais une ligne.
 *
 * Les trois formes de nœud du dépôt sont couvertes : `_level` texte (treemap), `level` texte
 * (sunburst fiche), `level` numérique au rang réel (arbre du vivant, INV-008).
 */
import { describe, it, expect } from 'vitest'
import { projeterTable, LIBELLE_MESURE, NON_RENSEIGNE, REGROUPE, type ContexteTable } from '../projeterTable'

const OBS = LIBELLE_MESURE.nb_obs
const ESP = LIBELLE_MESURE.nb_especes
const CTX_ARBRE: ContexteTable = { mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] }

/** Arbre de composition d'une fiche (forme `hierarchyToTreemap` : ids en chemin, `_level`). */
const ARBRE_FICHE = {
  id: 'Toutes les observations',
  _level: 'root',
  children: [
    {
      id: 'Animalia', _level: 'regne', nbEspeces: 6,
      children: [
        {
          id: 'Chordata|Animalia', _level: 'phylum', nbEspeces: 6,
          children: [
            {
              id: 'Aves|Chordata|Animalia', _level: 'classe', nbEspeces: 6,
              children: [
                {
                  id: 'Passeriformes|Aves|Chordata|Animalia', _level: 'ordre', nbEspeces: 1,
                  children: [
                    {
                      id: 'Turdidae|Passeriformes|Aves|Chordata|Animalia', _level: 'famille', nbEspeces: 1,
                      children: [
                        { id: 'Turdus merula|Turdidae|Passeriformes|Aves|Chordata|Animalia|#4117', _level: 'nom_valide', value: 42, nbEspeces: 1, nomVern: 'Merle noir' },
                      ],
                    },
                  ],
                },
                // Feuille repliée à l'ordre (`capTaxoHierarchy`), puis l'agrégat « Autres » du filet.
                { id: 'Anseriformes|Aves|Chordata|Animalia', _level: 'ordre', value: 16, nbEspeces: 3, regroupe: true },
                { id: 'Autres|Aves|Chordata|Animalia', _level: 'ordre', value: 5, nbEspeces: 2, regroupe: true },
              ],
            },
          ],
        },
      ],
    },
  ],
}

describe('tabulateur d’arbre (AC1)', () => {
  it('arbre fiche : une colonne par rang, Espèce, Nom français, Nb d’observations puis Nb d’espèces', () => {
    const t = projeterTable('treemap', { data: ARBRE_FICHE }, CTX_ARBRE)!
    expect(t.headers).toEqual(['Règne', 'Embranchement', 'Classe', 'Ordre', 'Famille', 'Espèce', 'Nom français', OBS, ESP])
    expect(t.rows[0]).toEqual(['Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Turdidae', 'Turdus merula', 'Merle noir', 42, 1])
  })

  it('feuille repliée à l’ordre ⇒ « Regroupé » en Famille et Espèce ; Nom français de l’ordre', () => {
    const t = projeterTable('treemap', { data: ARBRE_FICHE }, CTX_ARBRE)!
    expect(t.rows[1]).toEqual(['Animalia', 'Chordata', 'Aves', 'Anseriformes', REGROUPE, REGROUPE, 'Ansériformes', 16, 3])
  })

  it('« Autres » garde son nom au rang de ses frères, sans nom français', () => {
    const t = projeterTable('treemap', { data: ARBRE_FICHE }, CTX_ARBRE)!
    expect(t.rows[2]).toEqual(['Animalia', 'Chordata', 'Aves', 'Autres', REGROUPE, REGROUPE, NON_RENSEIGNE, 5, 2])
  })

  it('une ligne par feuille, jamais la racine ; « Chemin » et « Valeur » ont disparu', () => {
    const t = projeterTable('treemap', { data: ARBRE_FICHE }, CTX_ARBRE)!
    expect(t.rows).toHaveLength(3)
    expect(t.headers).not.toContain('Chemin')
    expect(t.headers).not.toContain('Valeur')
  })

  it('arbre territoire sans embranchement ⇒ pas de colonne Embranchement', () => {
    const territoire = {
      id: 'Toutes les observations', _level: 'root',
      children: [{
        id: 'Animalia', _level: 'regne',
        children: [{
          id: 'Aves', _level: 'classe',
          children: [{
            id: 'Passeriformes', _level: 'ordre',
            children: [{ id: 'Turdidae', _level: 'famille', value: 42, nbEspeces: 1 }],
          }],
        }],
      }],
    }
    const t = projeterTable('treemap', { data: territoire }, CTX_ARBRE)!
    expect(t.headers).toEqual(['Règne', 'Classe', 'Ordre', 'Famille', 'Nom français', OBS, ESP])
    expect(t.rows).toEqual([['Animalia', 'Aves', 'Passeriformes', 'Turdidae', 'Turdidés', 42, 1]])
  })

  it('rang non renseigné (« Inconnu ») ⇒ « Non renseigné » (C6, D6-2)', () => {
    const arbre = {
      id: 'root', level: 'root',
      children: [{
        id: 'Animalia', level: 'regne',
        children: [{ id: 'Inconnu|Animalia', level: 'classe', value: 3, nbEspeces: 2 }],
      }],
    }
    const t = projeterTable('sunburst', { data: arbre }, CTX_ARBRE)!
    expect(t.headers).toEqual(['Règne', 'Classe', 'Nom français', OBS, ESP])
    expect(t.rows).toEqual([['Animalia', NON_RENSEIGNE, NON_RENSEIGNE, 3, 2]])
  })

  it('racine portant un rang (nœud affiché re-raciné) : son rang est une colonne, jamais une ligne', () => {
    const aves = {
      id: 'Aves', _level: 'classe',
      children: [
        { id: 'Passeriformes', _level: 'ordre', value: 7, nbEspeces: 3 },
        { id: 'Anseriformes', _level: 'ordre', value: 2, nbEspeces: 1 },
      ],
    }
    const t = projeterTable('treemap', { data: aves }, CTX_ARBRE)!
    expect(t.headers).toEqual(['Classe', 'Ordre', 'Nom français', OBS, ESP])
    expect(t.rows.map((r) => r[0])).toEqual(['Aves', 'Aves'])
  })

  it('mesure annexe absente des nœuds ⇒ « Non renseigné », jamais 0', () => {
    const t = projeterTable('treemap', { data: { id: 'r', _level: 'root', children: [{ id: 'Aves', _level: 'classe', value: 4 }] } }, CTX_ARBRE)!
    expect(t.rows).toEqual([['Aves', 'Oiseaux', 4, NON_RENSEIGNE]])
  })
})

describe('tabulateur d’arbre : arbre du vivant (niveaux numériques, rangs compactés, INV-008)', () => {
  /** Forme `buildTaxoTree` + `computeAggregates` : `level` = rang réel, part propre `ownValue`. */
  const VIVANT = {
    name: 'Vivant', level: 0, value: 6,
    children: [
      {
        name: 'Animalia', level: 1, value: 3,
        children: [{
          // Chordata porte une espèce sans classe (part propre) ET la classe Aves.
          name: 'Chordata', level: 2, value: 3, ownValue: 1,
          children: [{ name: 'Aves', level: 3, value: 2 }],
        }],
      },
      {
        // Compaction : sous Plantae, la classe pend sans embranchement.
        name: 'Plantae', level: 1, value: 3,
        children: [{ name: 'Equisetopsida', level: 3, value: 3, children: [{ name: 'Asparagales', level: 4, value: 3 }] }],
      },
    ],
  }

  it('une colonne par rang réel, « Non renseigné » sur les rangs sautés, part propre en ligne', () => {
    const t = projeterTable('tree', { data: VIVANT }, { mesure: 'nb_especes' })!
    expect(t.headers).toEqual(['Règne', 'Embranchement', 'Classe', 'Ordre', 'Nom français', ESP])
    expect(t.rows).toEqual([
      ['Animalia', 'Chordata', NON_RENSEIGNE, NON_RENSEIGNE, 'Chordés', 1],
      ['Animalia', 'Chordata', 'Aves', NON_RENSEIGNE, 'Oiseaux', 2],
      // « Asparagales » n'a pas de nom français distinct du latin : jamais le même nom deux fois (D-N1).
      ['Plantae', NON_RENSEIGNE, 'Equisetopsida', 'Asparagales', NON_RENSEIGNE, 3],
    ])
  })

  it('conservation : la somme des lignes vaut la valeur de la racine (part propre comprise)', () => {
    const t = projeterTable('tree', { data: VIVANT }, { mesure: 'nb_especes' })!
    const somme = t.rows.reduce((s, r) => s + (r[r.length - 1] as number), 0)
    expect(somme).toBe(VIVANT.value)
  })

  it('nœud « Inconnu » (drapeau isUnknown) ⇒ « Non renseigné »', () => {
    const arbre = { name: 'Vivant', level: 0, children: [{ name: 'Animalia', level: 1, children: [{ name: 'Inconnu', level: 3, isUnknown: true, value: 1 }] }] }
    const t = projeterTable('tree', { data: arbre }, { mesure: 'nb_especes' })!
    expect(t.rows).toEqual([['Animalia', NON_RENSEIGNE, NON_RENSEIGNE, 1]])
  })
})

describe('tabulateur d’arbre : arbre sans rang (treemap des statuts, story 7)', () => {
  it('une colonne de catégorie nommée par le contexte, puis la mesure', () => {
    const statuts = { id: 'Statuts Réglementaires', children: [{ id: 'Protection nationale', value: 12 }, { id: 'Directive Habitats', value: 3 }] }
    const t = projeterTable('treemap', { data: statuts }, { mesure: 'nb_especes', dimension: 'Statut' })!
    expect(t.headers).toEqual(['Statut', ESP])
    expect(t.rows).toEqual([['Protection nationale', 12], ['Directive Habitats', 3]])
  })
})

describe('tabulateur d’arbre : le nom français de la feuille espèce (backlog-noms-fr-4, C4)', () => {
  /** Une famille de la fiche et ses feuilles espèce (forme `hierarchyToTreemap` : `cd_ref` en suffixe d'id). */
  const PIERIDAE = {
    id: 'Toutes les observations', _level: 'root',
    children: [{
      id: 'Pieridae', _level: 'famille', nbEspeces: 2,
      children: [
        { id: 'Gonepteryx rhamni|Pieridae|#54383', _level: 'nom_valide', value: 9, nbEspeces: 1, nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)' },
        { id: 'Xus yus|Pieridae|#999999', _level: 'nom_valide', value: 2, nbEspeces: 1 },
      ],
    }],
  }

  it('« Citron » par nomFrancaisEspece, plus la liste TaxRef brute ; sans nom : « Non renseigné », jamais le latin', () => {
    const t = projeterTable('treemap', { data: PIERIDAE }, CTX_ARBRE)!
    expect(t.headers).toEqual(['Famille', 'Espèce', 'Nom français', OBS, ESP])
    expect(t.rows).toEqual([
      ['Pieridae', 'Gonepteryx rhamni', 'Citron', 9, 1],
      ['Pieridae', 'Xus yus', NON_RENSEIGNE, 2, 1],
    ])
  })

  it('supra : le nom français au rang du nœud (« Piéridés »), par le helper', () => {
    const t = projeterTable('treemap', { data: { id: 'r', _level: 'root', children: [{ id: 'Pieridae', _level: 'famille', value: 11, nbEspeces: 2 }] } }, CTX_ARBRE)!
    expect(t.rows).toEqual([['Pieridae', 'Piéridés', 11, 2]])
  })
})
