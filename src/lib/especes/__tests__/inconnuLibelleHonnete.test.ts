// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Verrous de la story `backlog-arbre-inconnu-libelle-honnete`.
 *
 * ⚠️ ─── PIERRE TOMBALE (story `backlog-rangs-taxo-compaction-trou-mobile`) ────────────
 * **Le bucket n'est plus ÉMIS.** L'arbre ne fabrique plus de nœud au rang manquant : il
 * raccourcit la chaîne (`Plantes > Equisetopsida`, sans phylum). Le bloc « AC0 / D3 » de ce
 * fichier a donc été RETOURNÉ — il prouve maintenant l'absence, là où il prouvait l'émission.
 *
 * ⛔ **Ce qui reste vrai, et qu'on ne supprime pas** : `libelleNoeudTaxo` / `libelleBucket`
 * restent la source unique du libellé SI un `isUnknown` atteint un rendu, et les gardes
 * défensives des composants (clic refusé, pas de re-root) restent en place. Elles ne mordent
 * plus sur aucun cas produit, et c'est bien : un filet qu'on retire le jour où il ne sert
 * plus est un filet qu'on n'a plus le jour où quelqu'un réintroduit un bucket.
 *
 * ⛔ **Le JETON `UNKNOWN_BUCKET = 'Inconnu'` ne bouge pas non plus**, pour la raison écrite
 * plus bas (AC-P2) : `urlUtils` purge les chemins de partage en le comparant, et des liens
 * déjà partagés le portent.
 * ────────────────────────────────────────────────────────────────────────────────────
 *
 * ── Ce que ces tests protègent, et pourquoi un test de rendu ne suffirait pas ──
 *
 * La faute que la story ferme est **muette par construction** (décision D3) : aujourd'hui
 * l'identité du bucket est portée par une comparaison de chaîne (`name === 'Inconnu'`), et
 * le remplissage se fait par `sp.regne || 'Inconnu'`. Le `||` attrape la chaîne vide — or
 * c'est EXACTEMENT ce que la VM contient (`NULLIF(col,'')` n'est pas appliqué côté
 * catalogue : ~160 cd_ref à chaîne vide, mesuré). Le jour où quelqu'un écrit `??` — l'idiome
 * naturel en TypeScript, et *strictement équivalent* aux yeux d'un relecteur pressé — la
 * chaîne vide n'est plus attrapée :
 *
 *   le nœud s'appelle `''` → `isUnknown` passe à `false` → il devient cliquable,
 *   re-rootable, et sérialisé dans les liens de partage. Aucun test ne rougit,
 *   aucune erreur de type, aucun crash. Le mensonge s'affiche.
 *
 * D'où la forme des tests : ils exercent la **valeur source** (`''`) et vérifient le
 * **drapeau émis**, jamais le nom rendu. Un test qui asserterait `name === 'Inconnu'`
 * serait vert dans les deux mondes — c'est la tautologie que la story existe pour éviter.
 */
import { describe, it, expect } from 'vitest'
import { buildTaxoTree, computeAggregates, UNKNOWN_BUCKET, type TaxonDatum } from '../buildTaxoTree'
import { LIBELLE_RANG_NON_RENSEIGNE, libelleNoeudTaxo } from '../libelleTaxon'
import type { TaxoSpecies } from '@/components/dashboards/representations/types'
import { TAXON_RANGS_SUPRA } from '@/lib/taxonRang'

/** Fixture au grain réel : les rangs absents sont des CHAÎNES VIDES, comme en base. */
function sp(over: Partial<TaxoSpecies> = {}): TaxoSpecies {
  return {
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Mammalia',
    ordre: 'Carnivora',
    famille: 'Felidae',
    ...over,
  } as TaxoSpecies
}

function arbre(entries: Array<[string, TaxoSpecies]>): TaxonDatum | null {
  const map = new Map(entries)
  return buildTaxoTree(map, new Set(map.keys()))
}

/** Descente par noms successifs depuis la racine `Vivant`. */
function descendre(root: TaxonDatum | null, chemin: string[]): TaxonDatum | null {
  let n = root
  for (const nom of chemin) {
    n = n?.children?.find((c) => c.name === nom) ?? null
    if (!n) return null
  }
  return n
}

describe('AC0 / D3 — RETOURNÉ : `buildTaxoTree` n’ÉMET plus aucun bucket', () => {
  it('une CHAÎNE VIDE ne fabrique aucun nœud — la chaîne se raccourcit', () => {
    const root = arbre([['1', sp({ classe: '', ordre: '', famille: '' })]])
    // Le taxon s'arrête au phylum : plus rien en dessous, et surtout pas un nœud nommé.
    const chordata = descendre(root, ['Animalia', 'Chordata'])!
    expect(chordata.children).toBeUndefined()
    expect(descendre(root, ['Animalia', 'Chordata', UNKNOWN_BUCKET])).toBeNull()
  })

  it('`null` et l’absence non plus — les trois formes du vide se comportent pareil', () => {
    for (const classe of ['', null as unknown as string, undefined]) {
      const root = arbre([['1', sp({ classe, ordre: '', famille: '' })]])
      expect(descendre(root, ['Animalia', 'Chordata', UNKNOWN_BUCKET])).toBeNull()
      expect(descendre(root, ['Animalia', 'Chordata'])!.children).toBeUndefined()
    }
  })

  it('⛔ AUCUN nœud de l’arbre ne porte `isUnknown`, quel que soit le profil de trous', () => {
    // La garde qui compte : elle mord sur un chemin NEUF, là où les cas nommés ci-dessus
    // ne regardent qu'un rang à la fois.
    const root = arbre([
      ['1', sp({ classe: '', ordre: '', famille: '' })],
      ['2', sp({ phylum: '', classe: 'Equisetopsida' })],
      ['3', sp({ famille: null as unknown as string })],
      ['4', sp()],
    ])
    const marques: string[] = []
    const visiter = (n: TaxonDatum) => {
      if (n.isUnknown) marques.push(n.name)
      n.children?.forEach(visiter)
    }
    visiter(root!)
    expect(marques).toEqual([])
  })

  it('⭐ ne marque JAMAIS un nœud dont le rang est renseigné — y compris s\'il s\'appelle « Inconnu »', () => {
    // Le cas tordu qui distingue « drapeau émis » de « comparaison de chaîne » : un taxon
    // RÉELLEMENT nommé « Inconnu » en base (ou n'importe quelle homonymie future) ne doit
    // PAS hériter du comportement du bucket. Une comparaison `name === UNKNOWN_BUCKET`
    // échoue ici — et c'est tout l'intérêt du test.
    const root = arbre([['1', sp({ classe: UNKNOWN_BUCKET })]])
    const noeud = descendre(root, ['Animalia', 'Chordata', UNKNOWN_BUCKET])
    expect(noeud).not.toBeNull()
    expect(noeud!.isUnknown).toBeFalsy()
  })

  it('laisse les nœuds normaux non marqués, à tous les niveaux', () => {
    const root = arbre([['1', sp()]])
    for (const chemin of [
      ['Animalia'],
      ['Animalia', 'Chordata'],
      ['Animalia', 'Chordata', 'Mammalia'],
      ['Animalia', 'Chordata', 'Mammalia', 'Carnivora'],
      ['Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Felidae'],
    ]) {
      expect(descendre(root, chemin)?.isUnknown).toBeFalsy()
    }
  })

  it('AC-N2 — la compaction ne perd AUCUNE espèce : elle les déplace, elle ne les jette pas', () => {
    const root = arbre([
      ['1', sp({ classe: '', ordre: '', famille: '', cdRefSp: 1 })],
      ['2', sp({ classe: '', ordre: '', famille: '', cdRefSp: 2 })],
      ['3', sp({ cdRefSp: 3 })],
    ])!
    computeAggregates(root)
    // Les 2 taxons sans classe/ordre/famille s'arrêtent sur le PHYLUM, qui porte donc à la
    // fois sa part propre (2) et la branche renseignée (1). ⛔ C'est le cas que
    // `computeAggregates` perdrait s'il ignorait `ownValue`.
    const chordata = descendre(root, ['Animalia', 'Chordata'])!
    expect(chordata.ownValue).toBe(2)
    expect(chordata.value).toBe(3)
    expect(descendre(root, ['Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Felidae'])?.value).toBe(1)
    // Le total est intact : aucune espèce n'a disparu du compte au passage.
    expect(root.value).toBe(3)
  })
})

describe('AC2 — le libellé vient d\'une source unique, dérivée du rang', () => {
  it('couvre les 5 rangs supra, sans trou', () => {
    for (const rang of TAXON_RANGS_SUPRA) {
      expect(LIBELLE_RANG_NON_RENSEIGNE[rang]).toBeTruthy()
    }
    expect(Object.keys(LIBELLE_RANG_NON_RENSEIGNE).sort()).toEqual([...TAXON_RANGS_SUPRA].sort())
  })

  it('AC1 — aucun libellé ne contient le mot « Inconnu »', () => {
    for (const libelle of Object.values(LIBELLE_RANG_NON_RENSEIGNE)) {
      expect(libelle.toLowerCase()).not.toContain('inconnu')
    }
  })

  it('AC1 — le libellé dit quel RANG manque, pas que le taxon est inconnu', () => {
    expect(libelleNoeudTaxo(UNKNOWN_BUCKET, 'classe', true)).toBe('Classe non renseignée')
    expect(libelleNoeudTaxo(UNKNOWN_BUCKET, 'ordre', true)).toBe('Ordre non renseigné')
    expect(libelleNoeudTaxo(UNKNOWN_BUCKET, 'phylum', true)).toBe('Embranchement non renseigné')
  })

  it('D5 — accord grammatical correct (les rangs féminins ne portent pas le masculin)', () => {
    expect(LIBELLE_RANG_NON_RENSEIGNE.classe).toMatch(/renseignée$/)
    expect(LIBELLE_RANG_NON_RENSEIGNE.famille).toMatch(/renseignée$/)
    expect(LIBELLE_RANG_NON_RENSEIGNE.regne).toMatch(/renseigné$/)
    expect(LIBELLE_RANG_NON_RENSEIGNE.ordre).toMatch(/renseigné$/)
    expect(LIBELLE_RANG_NON_RENSEIGNE.phylum).toMatch(/renseigné$/)
  })

  it('laisse passer un taxon normal (traduction FR habituelle, jamais d\'invention)', () => {
    expect(libelleNoeudTaxo('Animalia', 'regne', false)).toBe('Animaux')
    // Absent du mapping FR ⇒ latin inchangé (règle « jamais d'invention », story 18-43).
    expect(libelleNoeudTaxo('Zzzosauria', 'famille', false)).toBe('Zzzosauria')
  })

  it('⭐ ne renomme QUE sur le drapeau — un nœud nommé « Inconnu » mais renseigné garde son nom', () => {
    // Miroir exact du verrou d'émission ci-dessus, côté rendu : c'est le drapeau qui
    // décide, jamais le nom. Sans ça, la source unique rejouerait la faute qu'on retire.
    expect(libelleNoeudTaxo(UNKNOWN_BUCKET, 'classe', false)).toBe(UNKNOWN_BUCKET)
  })

  it('sans rang (racine « Vivant »), ne fabrique aucun libellé de rang', () => {
    expect(libelleNoeudTaxo('Vivant', null, false)).toBe('Vivant')
    // Cas dégradé : marqué mais sans rang connu ⇒ repli neutre, jamais un « undefined » à l'écran.
    expect(libelleNoeudTaxo(UNKNOWN_BUCKET, null, true)).toBe('Rang non renseigné')
  })
})
