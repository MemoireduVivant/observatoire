// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * VERROUS NÉGATIFS de la story `backlog-arbre-inconnu-libelle-honnete`.
 *
 * La story est un **libellé**, et son plus grand risque est de ne pas le rester. Le cadrage a
 * explicitement tué quatre choses (panneau d'espèces cachées, clic vers une fiche, re-root du
 * bucket, chemin sérialisé dans un lien) — chacune paraissant, prise isolément, une amélioration
 * naturelle. Ces tests existent pour que leur retour soit ROUGE et non silencieux.
 *
 * ⚠️ ─── PIERRE TOMBALE (story `backlog-rangs-taxo-compaction-trou-mobile`) ────────────
 * **Le bucket n'est plus ÉMIS** : l'arbre raccourcit la chaîne au lieu de la remplir. Les
 * cinq cas qui l'exerçaient sont RETOURNÉS ci-dessous (ils prouvent l'absence), et les
 * gardes défensives qu'ils protégeaient sont désormais exercées sur un nœud FABRIQUÉ.
 *
 * ⛔ **Pourquoi garder les gardes alors qu'aucun cas produit ne les atteint.** Elles ne
 * coûtent rien et couvrent le jour où quelqu'un réintroduit un nœud marqué — par une autre
 * porte que `buildTaxoTree`, qui n'est pas le seul producteur de `TaxonDatum` du dépôt. Un
 * filet retiré le jour où il ne sert plus est un filet absent le jour où il resert.
 * ────────────────────────────────────────────────────────────────────────────────────
 *
 * ⚠️ **Les AC négatifs ne se prouvent pas par un test de rendu.** « Le panneau n'existe pas » ne
 * se voit pas en montant une représentation : on ne peut pas rendre l'absence. Les assertions
 * portent donc sur les PRÉDICATS et sur les SORTIES DE FONCTIONS PURES, seuls endroits où
 * l'absence est observable.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { buildTaxoTree, computeAggregates, UNKNOWN_BUCKET, type TaxonDatum } from '../buildTaxoTree'
import { buildPartition, isDrillableNode, partitionPath } from '../partitionLayout'
import { flattenTaxoTree } from '../flattenTaxoTree'
import { libelleNoeudTaxo, LIBELLE_RANG_NON_RENSEIGNE } from '../libelleTaxon'
import type { TaxoSpecies } from '@/components/dashboards/representations/types'

const RACINE = path.join(__dirname, '..', '..', '..', '..')

/** Rangs manquants = CHAÎNES VIDES (la donnée qui existe en base). */
function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: '', phylum: '', classe: '', ordre: '', famille: '', ...o } as TaxoSpecies
}

/** Miroir du cas RÉEL mesuré : `Animalia > Chordata > ∅(classe) > Squamata > Anguidae`. */
const SQUAMATES = new Map<string, TaxoSpecies>([
  ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: '', ordre: 'Squamata', famille: 'Anguidae', cdRefSp: 1 })],
  ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: '', ordre: 'Squamata', famille: 'Lacertidae', cdRefSp: 2 })],
  ['3', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 3 })],
])

function racine(): TaxonDatum {
  const root = buildTaxoTree(SQUAMATES, new Set(SQUAMATES.keys()))!
  computeAggregates(root)
  return root
}

describe('AC-N5 — le re-root sur un bucket reste INTERDIT', () => {
  it('RETOURNÉ — la partition ne contient plus AUCUN nœud marqué', () => {
    expect(buildPartition(racine()).find((n) => n.isUnknown)).toBeUndefined()
  })

  it('la garde tient toujours si un nœud marqué lui parvient (filet conservé)', () => {
    // ⛔ Exercée sur un nœud FABRIQUÉ : `buildTaxoTree` n'en produit plus, mais il n'est pas
    // le seul producteur de `TaxonDatum` du dépôt. La garde reste la garde.
    const marque = { ...buildPartition(racine())[0], isUnknown: true }
    expect(isDrillableNode(marque)).toBe(false)
  })

  it('les nœuds RENSEIGNÉS au-dessus de la feuille restent forables (le verrou ne sur-bloque pas)', () => {
    // Sans cette moitié, `isDrillableNode` pourrait renvoyer `false` partout et le test
    // ci-dessus resterait vert — c'est la faute classique de l'AC négatif sans témoin.
    const noeuds = buildPartition(racine())
    const aves = noeuds.find((n) => n.name === 'Aves')
    expect(aves).toBeTruthy()
    expect(isDrillableNode(aves!)).toBe(true)
  })
})

describe('AC-N1 — aucun nœud « Inconnu » n\'est rendu cliquable vers une fiche', () => {
  it('le drapeau ATTEINT la ligne de table — c\'est lui que la garde de rendu consulte', () => {
    // ⚠️ Ce test prouve la PROPAGATION (`buildTaxoTree` → `flattenTaxoTree`), pas la garde.
    // La garde elle-même (`if (row.isUnknown) return` dans `TaxoTreeTable.activate`) est
    // verrouillée par un test de RENDU : `representations/__tests__/TaxoTreeTable.test.tsx`,
    // bloc « AC-N1 ». Mesuré : retirer la garde y fait rougir 1 test, et laisse ce
    // fichier-ci intégralement VERT.
    //
    // ⛔ Ne pas « renforcer » ce cas en cherchant la ligne par `r.isUnknown` puis en
    // asseyant que `isUnknown` vaut `true` : c'est ce qu'il faisait, et c'était
    // `expect(true).toBe(true)` déguisé. On cherche par le NOM, on asserte le DRAPEAU.
    // ⚠️ RETOURNÉ : aucune ligne ne porte plus le jeton, ni le drapeau. Ce que ce cas prouve
    // désormais, c'est que la table voit la chaîne COMPACTÉE — `Squamata` est fils direct de
    // `Chordata`, et non plus petit-fils via un bucket.
    const rows = flattenTaxoTree(racine(), new Set(['regne:Animalia', 'phylum:Chordata']))
    expect(rows.find((r) => r.lbNom === UNKNOWN_BUCKET)).toBeUndefined()
    expect(rows.every((r) => r.isUnknown === false)).toBe(true)
    const squamata = rows.find((r) => r.lbNom === 'Squamata')
    expect(squamata).toBeTruthy()
    expect(squamata!.level).toBe(4) // toujours un ORDRE, bien que rendu un cran plus haut
    expect(rows.find((r) => r.lbNom === 'Aves')!.level).toBe(3)
  })

  it('RETOURNÉ — AC3 devient sans objet : il n’y a plus de cran à déplier', () => {
    // Avant, il fallait ouvrir le bucket pour atteindre les familles. Désormais `Squamata`
    // suffit — c'est exactement le clic en moins que la story cherchait.
    const rows = flattenTaxoTree(
      racine(),
      new Set(['regne:Animalia', 'phylum:Chordata', 'ordre:Squamata'])
    )
    expect(rows.map((r) => r.lbNom)).toContain('Anguidae')
    expect(rows.map((r) => r.lbNom)).toContain('Lacertidae')
    // ⛔ Et la clé du bucket ne déplie plus rien, puisque le nœud n'existe pas.
    expect(rows.some((r) => r.nodeKey === `classe:${UNKNOWN_BUCKET}`)).toBe(false)
  })
})

describe('AC-N2 — neutralité stricte du comptage', () => {
  it('la richesse TOTALE est celle d\'avant la compaction : les espèces changent de place, pas de nombre', () => {
    const root = racine()
    expect(root.value).toBe(3)
    const chordata = root.children![0].children![0]
    expect(chordata.value).toBe(3)
    // Les 2 squamates pendent désormais sous leur ORDRE, remonté d'un cran (plus de bucket).
    const squamata = chordata.children!.find((c) => c.name === 'Squamata')!
    expect(squamata.value).toBe(2)
    expect(squamata.level).toBe(4)
    const aves = chordata.children!.find((c) => c.name === 'Aves')!
    expect(aves.value).toBe(1)
    // Additivité préservée : la somme des enfants égale le parent (les 4 layouts en dépendent).
    expect((squamata.value ?? 0) + (aves.value ?? 0)).toBe(chordata.value)
  })
})

describe('AC-P2 — `urlUtils.ts` reste intouché et le bucket ne fuit dans aucun lien', () => {
  it('⭐ le jeton d\'identité est resté `Inconnu`, ce dont dépend la purge d\'`urlUtils`', () => {
    // `isUnknownTaxon()` (filterHelpers) compare à `UNKNOWN_TAXON_LABEL = 'Inconnu'`, et c'est
    // ce qui retire le bucket des liens de partage (5 call-sites d'`urlUtils`). Renommer le
    // JETON — la « simplification » évidente une fois le libellé séparé — ferait cesser cette
    // purge SANS aucun test rouge ailleurs : le lien partirait avec un filtre à zéro résultat.
    const filterHelpers = fs.readFileSync(path.join(RACINE, 'src/utils/filterHelpers.ts'), 'utf8')
    expect(filterHelpers).toContain("UNKNOWN_TAXON_LABEL = 'Inconnu'")
    expect(UNKNOWN_BUCKET).toBe('Inconnu')
  })

  it('le libellé honnête n\'est JAMAIS le jeton : les deux ne peuvent pas être confondus', () => {
    expect(libelleNoeudTaxo(UNKNOWN_BUCKET, 'classe', true)).not.toBe(UNKNOWN_BUCKET)
  })
})

describe('AC1 — le mot « Inconnu » ne sort d\'aucune surface de libellé', () => {
  it('RETOURNÉ — le fil d\'Ariane n\'a plus de bucket à nommer, il nomme un vrai taxon', () => {
    const root = racine()
    // La clé du bucket ne résout plus rien : le nœud n'existe pas.
    expect(partitionPath(root, `classe:${UNKNOWN_BUCKET}`)).toEqual([])
    // Ce que le visiteur voit à la place, sur le même chemin : Chordata puis Squamata.
    const crumbs = partitionPath(root, 'ordre:Squamata')
    expect(crumbs.map((c) => libelleNoeudTaxo(c.name, c.rang, c.isUnknown))).toEqual([
      'Vivant', 'Animaux', 'Chordés', 'Squamates',
    ])
  })

  it('la source unique du libellé reste en place pour un nœud marqué qui lui parviendrait', () => {
    expect(libelleNoeudTaxo(UNKNOWN_BUCKET, 'classe', true)).toBe(LIBELLE_RANG_NON_RENSEIGNE.classe)
  })

  it('chaque ligne de table rend un libellé sans le mot « Inconnu »', () => {
    const rows = flattenTaxoTree(
      racine(),
      new Set(['regne:Animalia', 'phylum:Chordata', `classe:${UNKNOWN_BUCKET}`, 'ordre:Squamata'])
    )
    for (const r of rows) {
      expect(libelleNoeudTaxo(r.lbNom, r.rang, r.isUnknown)).not.toContain('Inconnu')
    }
  })
})

describe('AC1 — la gouttière de l\'Arbre tient le plus long libellé', () => {
  it('⭐ `LABEL_GUTTER_RIGHT` couvre le libellé le plus long, à la police PLAFOND', () => {
    // Constaté sur `/especes?repr=tree` : « Classe non renseig » coupé net et SANS ellipse.
    // Le texte n'était pas tronqué par le code — il sortait du SVG, la gouttière (200 px)
    // ayant été taillée pour des noms scientifiques (`Sordariomycètes`, ~148 px) et non pour
    // ces libellés-ci (`Embranchement non renseigné`, ~266 px).
    //
    // ⚠️ Ce test lit la SOURCE plutôt que d'importer la constante : `TreeTaxonomique.tsx` est
    // un Client Component qui tire Nivo et le store: l'importer ici pour lire un nombre
    // coûterait un mock complet, pour zéro garantie de plus.
    const src = fs.readFileSync(path.join(RACINE, 'src/components/dashboards/TreeTaxonomique.tsx'), 'utf8')
    const m = src.match(/const LABEL_GUTTER_RIGHT = (\d+)/)
    expect(m).toBeTruthy()
    const gouttiere = Number(m![1])

    // Police PLAFOND de l'Arbre (`especeTreeLabelFontSize`) = ESPECE_LEAF_PITCH × HEIGHT_FILL
    // = 24 × 0,82 ≈ 19,7 px — la valeur atteinte quand l'arbre est dézoomé sous le fit, donc
    // la vue d'arrivée. Dimensionner sur MAX_FONT_SCREEN (15 px) laisserait le rognage en place.
    const POLICE_PLAFOND = 24 * 0.82
    const LARGEUR_CAR = 0.5 // approximation sans mesure de texte (option B de la story 10-3)
    const plusLong = Object.values(LIBELLE_RANG_NON_RENSEIGNE).reduce((a, b) => (b.length > a.length ? b : a))
    const largeurRequise = plusLong.length * LARGEUR_CAR * POLICE_PLAFOND

    expect(gouttiere).toBeGreaterThanOrEqual(largeurRequise)
  })
})

describe('AC-N3 / plafond — la story reste un LIBELLÉ', () => {
  it('aucun composant de panneau d\'espèces cachées n\'a été introduit', () => {
    // AC5/AC-P1 sont hors scope : la mesure AC4 a montré 0 cul-de-sac sur 6 buckets, donc le
    // panneau n'a pas de population. S'il réapparaît, il doit le faire par une story, pas par
    // glissement — et ce test est ce qui l'oblige.
    const composants = path.join(RACINE, 'src/components')
    const trouves: string[] = []
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) walk(p)
        else if (/UnknownSpeciesPanel|PanneauEspecesCachees/i.test(e.name)) trouves.push(p)
      }
    }
    walk(composants)
    expect(trouves).toEqual([])
  })

  it('AC-N3 — aucune requête SQL n\'a été ajoutée par la story (client-pur)', () => {
    // Le module de libellé est PUR : ni `pool`, ni `vm()`, ni import serveur. Un libellé qui
    // se met à interroger la base est le premier pas vers la table de correction taxonomique
    // que D4 interdit.
    const src = fs.readFileSync(path.join(RACINE, 'src/lib/especes/libelleTaxon.ts'), 'utf8')
    expect(src).not.toMatch(/from '@\/lib\/db'/)
    expect(src).not.toMatch(/\bvm\(/)
    expect(src).not.toMatch(/\bpool\b/)
  })
})
