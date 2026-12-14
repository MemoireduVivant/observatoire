// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { taxonPathFromActiveNode, segmentParent, RACINE_LABEL } from '../taxonPath'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { ActiveNode } from '@/store/slices/types'

function mk(p: Partial<EspeceCatalogue> & { cd_ref: number }): EspeceCatalogue {
  return {
    nom_valide: null, nom_vern: null,
    group1_inpn: null, group2_inpn: null,
    regne: null, phylum: null, classe: null, ordre: null, famille: null,
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null,
    cd_ref_ordre: null, cd_ref_famille: null,
    nb_obs: 0, nb_communes: 0, ...p,
  }
}

// Renard roux — lignée complète, cd_ref par rang.
const RENARD: EspeceCatalogue = mk({
  cd_ref: 60585, nom_vern: 'Renard roux', nom_valide: 'Vulpes vulpes',
  regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Canidae',
  cd_ref_regne: 183716, cd_ref_phylum: 185694, cd_ref_classe: 186206, cd_ref_ordre: 186212, cd_ref_famille: 186214,
})
// Ordre sans cd_ref (Columbiformes) + classe Aves.
const PIGEON: EspeceCatalogue = mk({
  cd_ref: 3424, nom_vern: 'Pigeon ramier',
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Columbiformes', famille: 'Columbidae',
  cd_ref_regne: 183716, cd_ref_phylum: 185694, cd_ref_classe: 185961, cd_ref_ordre: null, cd_ref_famille: 186076,
})
const CATALOGUE = [RENARD, PIGEON]

describe('taxonPathFromActiveNode', () => {
  it('activeNode null → chemin vide (placeholder D3)', () => {
    expect(taxonPathFromActiveNode(null, CATALOGUE)).toEqual([])
  })

  it('espèce → racine + 5 rangs + espèce courante (lignée depuis activeNode.espece)', () => {
    const node: ActiveNode = { rang: 'espece', cdRef: 60585, nom: 'Renard roux', espece: RENARD }
    const path = taxonPathFromActiveNode(node, CATALOGUE)
    expect(path.map((s) => s.nom)).toEqual([
      RACINE_LABEL, 'Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Canidae', 'Renard roux',
    ])
    expect(path.map((s) => s.rang)).toEqual([
      'racine', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'espece',
    ])
    // Seul le dernier segment (l'espèce) est courant.
    expect(path.filter((s) => s.isCurrent)).toEqual([
      // `nomVern` : la donnée que le fil d'Ariane nomme au rendu (série `backlog-noms-fr`).
      { rang: 'espece', nom: 'Renard roux', cdRef: 60585, isCurrent: true, nomVern: 'Renard roux' },
    ])
    // cd_ref des ancêtres résolus depuis les colonnes catalogue.
    expect(path.find((s) => s.rang === 'famille')?.cdRef).toBe(186214)
    expect(path.find((s) => s.rang === 'regne')?.cdRef).toBe(183716)
    // La racine n'est jamais courante (cliquable = clear focus, D2).
    expect(path[0]).toEqual({ rang: 'racine', nom: RACINE_LABEL, cdRef: null, isCurrent: false })
  })

  it('rang supra (classe) → s\'arrête au rang actif, marqué courant', () => {
    const node: ActiveNode = { rang: 'classe', cdRef: 186206, nom: 'Mammalia', nbObs: 100, nbEspeces: 2 }
    const path = taxonPathFromActiveNode(node, CATALOGUE)
    expect(path.map((s) => s.nom)).toEqual([RACINE_LABEL, 'Animalia', 'Chordata', 'Mammalia'])
    const last = path[path.length - 1]
    expect(last).toMatchObject({ rang: 'classe', nom: 'Mammalia', isCurrent: true })
    expect(path.slice(0, -1).every((s) => !s.isCurrent)).toBe(true)
  })

  it('rang supra avec cd_ref null en colonne → repli sur activeNode.cdRef', () => {
    // Columbiformes : cd_ref_ordre = null dans le catalogue, mais l'arbre a pu poser un cd_ref.
    const node: ActiveNode = { rang: 'ordre', cdRef: 99999, nom: 'Columbiformes', nbObs: 1, nbEspeces: 1 }
    const path = taxonPathFromActiveNode(node, CATALOGUE)
    const last = path[path.length - 1]
    expect(last).toMatchObject({ rang: 'ordre', nom: 'Columbiformes', cdRef: 99999, isCurrent: true })
  })

  it('rang supra introuvable dans le catalogue → racine + nœud seul (filet de sécurité)', () => {
    const node: ActiveNode = { rang: 'famille', cdRef: 1, nom: 'Inexistante', nbObs: 0, nbEspeces: 0 }
    const path = taxonPathFromActiveNode(node, CATALOGUE)
    expect(path.map((s) => s.nom)).toEqual([RACINE_LABEL, 'Inexistante'])
    expect(path[1]).toMatchObject({ rang: 'famille', isCurrent: true })
  })

  it('ancêtre au nom vide → sauté (cohérent bucket « Inconnu »)', () => {
    const orphan = mk({
      cd_ref: 7, nom_vern: 'Orpheline',
      regne: 'Animalia', phylum: null, classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae',
    })
    const node: ActiveNode = { rang: 'espece', cdRef: 7, nom: 'Orpheline', espece: orphan }
    const path = taxonPathFromActiveNode(node, [orphan])
    // Phylum null sauté : racine, regne, classe, ordre, famille, espèce.
    expect(path.map((s) => s.nom)).toEqual([
      RACINE_LABEL, 'Animalia', 'Insecta', 'Coleoptera', 'Carabidae', 'Orpheline',
    ])
  })
})

/**
 * Story `backlog-rangs-taxo-compaction-trou-mobile` (AC7) — ce fil consommait déjà la BONNE
 * règle, mais par sa propre écriture. Elle vient désormais du résolveur partagé, et ces cas
 * verrouillent qu'elle ne se remet pas à diverger de celle de l'arbre.
 */
describe('compaction des rangs — le fil de /especes suit le résolveur', () => {
  // Une orchidée : TaxRef ne donne pas de phylum aux plantes vasculaires (44 209 taxons).
  const ORCHIDEE: EspeceCatalogue = mk({
    cd_ref: 110966, nom_valide: 'Orchis purpurea', nom_vern: 'Orchis pourpre',
    regne: 'Plantae', phylum: '', classe: 'Equisetopsida', ordre: 'Asparagales', famille: 'Orchidaceae',
    cd_ref_regne: 187079, cd_ref_classe: 187510, cd_ref_ordre: 187511, cd_ref_famille: 187512,
  })
  // Une algue rouge : elle, GARDE son phylum. Même règne, chaîne différente.
  const ALGUE: EspeceCatalogue = mk({
    cd_ref: 999001, nom_valide: 'Ceramium virgatum',
    regne: 'Plantae', phylum: 'Rhodophyta', classe: 'Florideophyceae', ordre: 'Ceramiales', famille: 'Ceramiaceae',
    cd_ref_regne: 187079, cd_ref_phylum: 187080,
  })

  const cheminDe = (row: EspeceCatalogue) => {
    const node: ActiveNode = { rang: 'espece', nom: row.nom_valide!, cdRef: row.cd_ref, espece: row }
    return taxonPathFromActiveNode(node, [row])
  }

  it('⭐ l’orchidée n’a pas de segment d’embranchement — la chaîne se raccourcit', () => {
    expect(cheminDe(ORCHIDEE).map((s) => s.rang)).toEqual([
      'racine', 'regne', 'classe', 'ordre', 'famille', 'espece',
    ])
    expect(JSON.stringify(cheminDe(ORCHIDEE))).not.toMatch(/non renseign|inconnu/i)
  })

  it('l’algue, elle, garde le sien — la règle porte sur le TAXON, jamais sur le règne', () => {
    expect(cheminDe(ALGUE).map((s) => s.rang)).toEqual([
      'racine', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'espece',
    ])
  })

  it('le segment remonté garde son cd_ref — le lien de fiche survit à la compaction', () => {
    const classe = cheminDe(ORCHIDEE).find((s) => s.rang === 'classe')!
    expect(classe.nom).toBe('Equisetopsida')
    expect(classe.cdRef).toBe(187510)
  })

  it('AC12 — une lignée complète est strictement inchangée', () => {
    expect(cheminDe(RENARD).map((s) => [s.rang, s.nom, s.cdRef])).toEqual([
      ['racine', RACINE_LABEL, null],
      ['regne', 'Animalia', 183716],
      ['phylum', 'Chordata', 185694],
      ['classe', 'Mammalia', 186206],
      ['ordre', 'Carnivora', 186212],
      ['famille', 'Canidae', 186214],
      ['espece', 'Vulpes vulpes', 60585],
    ])
  })
})

// Story backlog-mobile-1 (D8) — le fil replié « ‹ parent » de l'accueil espèce en petit gabarit.
describe('segmentParent — le segment qui précède le nœud courant', () => {
  const nomParent = (node: ActiveNode | null) =>
    segmentParent(taxonPathFromActiveNode(node, CATALOGUE))?.nom ?? null

  it('à la racine (aucun nœud actif) : null, le placeholder est rendu', () => {
    expect(segmentParent([])).toBeNull()
    expect(nomParent(null)).toBeNull()
  })

  it('les six profondeurs, de l’espèce au règne : un cran à chaque fois, jusqu’à « Vivant »', () => {
    const node = (rang: 'regne' | 'phylum' | 'classe' | 'ordre' | 'famille', nom: string): ActiveNode =>
      ({ rang, cdRef: 1, nom, nbObs: 1, nbEspeces: 1 })
    expect(nomParent({ rang: 'espece', cdRef: 60585, nom: 'Renard roux', espece: RENARD })).toBe('Canidae')
    expect(nomParent(node('famille', 'Canidae'))).toBe('Carnivora')
    expect(nomParent(node('ordre', 'Carnivora'))).toBe('Mammalia')
    expect(nomParent(node('classe', 'Mammalia'))).toBe('Chordata')
    expect(nomParent(node('phylum', 'Chordata'))).toBe('Animalia')
    expect(nomParent(node('regne', 'Animalia'))).toBe(RACINE_LABEL)
  })

  it('le parent d’un règne est la RACINE (son clic vide tous les filtres, comme aujourd’hui)', () => {
    const p = segmentParent(
      taxonPathFromActiveNode({ rang: 'regne', cdRef: 183716, nom: 'Animalia', nbObs: 1, nbEspeces: 1 }, CATALOGUE),
    )
    expect(p).toEqual({ rang: 'racine', nom: RACINE_LABEL, cdRef: null, isCurrent: false })
  })

  it('filet « lignée introuvable » : racine + nœud seul ⇒ le parent est la racine', () => {
    const path = taxonPathFromActiveNode(
      { rang: 'famille', cdRef: 9, nom: 'Inconnidae', nbObs: 1, nbEspeces: 1 },
      CATALOGUE,
    )
    expect(path).toHaveLength(2)
    expect(segmentParent(path)?.rang).toBe('racine')
  })

  it('aucun segment courant, ou courant en tête : null (jamais un segment inventé)', () => {
    expect(segmentParent([{ rang: 'racine', nom: RACINE_LABEL, cdRef: null, isCurrent: false }])).toBeNull()
    expect(segmentParent([{ rang: 'regne', nom: 'Animalia', cdRef: 1, isCurrent: true }])).toBeNull()
  })
})
