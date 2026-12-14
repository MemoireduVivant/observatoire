// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-13 (étape 0) — **arbre du vivant SYNTHÉTIQUE, déterministe**, calibré sur les ordres de
 * grandeur d'une instance en service : ~913 nœuds rendus dont ~752 familles-feuilles, distribution de
 * richesse dominée par les Insectes.
 *
 * ⚠️ **Pourquoi une fixture et non les données réelles.** La base réelle n'est joignable que par
 * tunnel SSH (serveur distant), fermé au moment de la story : aucune mesure sur données
 * réelles n'était possible. Les comptes S1…S5 consignés dans la story portent donc sur CET arbre —
 * c'est écrit noir sur blanc dans les Completion Notes, et c'est pourquoi AC-10 (revue navigateur du
 * porteur, sur les vraies données) reste la garde qui tranche.
 *
 * ⭐ **Ce que la fixture doit reproduire fidèlement, et ce qu'elle peut ignorer.** La décision
 * d'étiquetage ne dépend que de trois choses : la GÉOMÉTRIE des cases (donc la distribution des
 * richesses, qui pilote `squarify` et `d3.partition`), la LONGUEUR DES NOMS rendus (après
 * `translateTaxonLabel`), et la profondeur. Le reste — cd_ref, statuts, vernaculaires d'espèces —
 * n'entre dans aucun prédicat de label. La fixture reproduit donc les trois premiers et rien
 * d'autre.
 *
 * ⚠️ **Les noms sont de VRAIS taxons pour les rangs supra** (jusqu'à l'ordre) : ils passent par
 * `TAXON_LABELS_FR`, donc ils sont rendus en FRANÇAIS — `Diptera → Diptères`, `Hemiptera →
 * Hémiptères`, exactement les deux cas que le porteur nomme dans l'origine de la story. Mesurer
 * avec `Ordre042` fausserait tout : la longueur du nom est LE facteur décisif ici.
 */
import { buildTaxoTree, computeAggregates, type TaxonDatum } from '@/lib/especes/buildTaxoTree'
import type { HierarchySource, TaxoSpecies } from '@/components/dashboards/representations/types'

/** Hiérarchie supra réelle : règne → phylum → classe → [ordres]. Les familles sont générées. */
const SQUELETTE: ReadonlyArray<{
  regne: string
  phylum: string
  classe: string
  ordres: ReadonlyArray<string>
  /** Familles par ordre (ordre de la liste) — calibre les volumes relatifs. */
  familles: ReadonlyArray<number>
}> = [
  {
    regne: 'Animalia',
    phylum: 'Arthropoda',
    classe: 'Insecta',
    ordres: [
      'Coleoptera', 'Diptera', 'Lepidoptera', 'Hymenoptera', 'Hemiptera', 'Odonata',
      'Orthoptera', 'Trichoptera', 'Ephemeroptera', 'Plecoptera', 'Neuroptera',
      'Dermaptera', 'Psocoptera', 'Thysanoptera', 'Blattodea', 'Mecoptera',
      'Siphonaptera', 'Megaloptera',
    ],
    familles: [108, 92, 74, 62, 51, 11, 9, 18, 8, 7, 9, 3, 12, 5, 4, 3, 5, 2],
  },
  {
    regne: 'Animalia',
    phylum: 'Arthropoda',
    classe: 'Arachnida',
    ordres: ['Araneae', 'Opiliones', 'Pseudoscorpiones', 'Acari'],
    familles: [38, 6, 7, 22],
  },
  {
    regne: 'Animalia',
    phylum: 'Arthropoda',
    classe: 'Malacostraca',
    ordres: ['Amphipoda', 'Isopoda', 'Decapoda'],
    familles: [9, 11, 7],
  },
  {
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Aves',
    ordres: [
      'Passeriformes', 'Charadriiformes', 'Anseriformes', 'Accipitriformes',
      'Piciformes', 'Columbiformes', 'Strigiformes', 'Galliformes', 'Gruiformes',
      'Pelecaniformes', 'Podicipediformes', 'Coraciiformes', 'Apodiformes',
      'Caprimulgiformes', 'Cuculiformes', 'Falconiformes',
    ],
    familles: [42, 12, 2, 3, 2, 1, 2, 2, 2, 3, 1, 3, 1, 1, 1, 1],
  },
  {
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Mammalia',
    ordres: ['Chiroptera', 'Rodentia', 'Carnivora', 'Eulipotyphla', 'Artiodactyla', 'Lagomorpha'],
    familles: [4, 7, 6, 3, 4, 1],
  },
  {
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Amphibia',
    ordres: ['Anura', 'Urodela'],
    familles: [5, 3],
  },
  {
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Reptilia',
    ordres: ['Squamata', 'Testudines'],
    familles: [5, 2],
  },
  {
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Actinopterygii',
    ordres: ['Cypriniformes', 'Perciformes', 'Salmoniformes'],
    familles: [4, 6, 1],
  },
  {
    regne: 'Animalia',
    phylum: 'Mollusca',
    classe: 'Gastropoda',
    ordres: ['Stylommatophora', 'Hygrophila', 'Littorinimorpha'],
    familles: [21, 6, 5],
  },
  {
    regne: 'Animalia',
    phylum: 'Mollusca',
    classe: 'Bivalvia',
    ordres: ['Unionida', 'Venerida'],
    familles: [2, 4],
  },
  {
    regne: 'Animalia',
    phylum: 'Annelida',
    classe: 'Clitellata',
    ordres: ['Haplotaxida', 'Rhynchobdellida'],
    familles: [4, 3],
  },
  {
    regne: 'Plantae',
    phylum: 'Tracheophyta',
    classe: 'Magnoliopsida',
    ordres: [
      'Asterales', 'Fabales', 'Lamiales', 'Caryophyllales', 'Rosales', 'Ranunculales',
      'Brassicales', 'Apiales', 'Malpighiales', 'Gentianales', 'Ericales', 'Saxifragales',
    ],
    familles: [3, 2, 9, 12, 6, 4, 3, 2, 8, 4, 7, 5],
  },
  {
    regne: 'Plantae',
    phylum: 'Tracheophyta',
    classe: 'Liliopsida',
    ordres: ['Poales', 'Asparagales', 'Alismatales', 'Liliales'],
    familles: [5, 6, 7, 3],
  },
  {
    regne: 'Plantae',
    phylum: 'Bryophyta',
    classe: 'Bryopsida',
    ordres: ['Hypnales', 'Dicranales', 'Pottiales'],
    familles: [12, 5, 3],
  },
  {
    regne: 'Fungi',
    phylum: 'Basidiomycota',
    classe: 'Agaricomycetes',
    ordres: ['Agaricales', 'Boletales', 'Polyporales', 'Russulales'],
    familles: [23, 9, 11, 5],
  },
  {
    regne: 'Fungi',
    phylum: 'Ascomycota',
    classe: 'Lecanoromycetes',
    ordres: ['Lecanorales', 'Peltigerales'],
    familles: [14, 6],
  },
]

/** Racines latines plausibles — la LONGUEUR du nom est ce qui décide, pas son exactitude. */
const RACINES = [
  'Syrph', 'Tipul', 'Chironom', 'Carab', 'Staphylin', 'Curculion', 'Cerambyc', 'Chrysomel',
  'Noctu', 'Geometr', 'Nymphal', 'Lycaen', 'Pierid', 'Tortric', 'Pyral', 'Apid', 'Formic',
  'Ichneumon', 'Vesp', 'Miri', 'Pentatom', 'Cicadell', 'Aphid', 'Coccinell', 'Dolichopod',
  'Empid', 'Muscid', 'Tachin', 'Calliphor', 'Sarcophag', 'Limoni', 'Sciar', 'Cecidomy',
  'Lycos', 'Linyphi', 'Theridi', 'Salticid', 'Thomisid', 'Aranei', 'Gnaphos', 'Clubion',
  'Turd', 'Sylvi', 'Fringill', 'Paridae', 'Motacill', 'Corvid', 'Hirundin', 'Emberiz',
  'Scarabaeo', 'Elaterid', 'Buprestid', 'Cantharid', 'Silphid', 'Histerid', 'Nitidul',
  'Helicid', 'Clausili', 'Zonitid', 'Succinei', 'Lymnaeid', 'Planorbid', 'Hydrobi',
  'Rhyparochrom', 'Lygaei', 'Reduvii', 'Nabid', 'Anthocorid', 'Tingid', 'Membracid',
]
const SUFFIXES_ANIMAUX = ['idae', 'inae']
const SUFFIXES_PLANTES = ['aceae', 'oideae']

/** Générateur pseudo-aléatoire déterministe (xorshift32) — aucune dépendance à `Math.random`. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s >>>= 0
    s ^= s >> 17
    s ^= s << 5
    s >>>= 0
    return s / 0x100000000
  }
}

export interface ArbreSynthetique {
  root: TaxonDatum
  /** Compte des nœuds RENDUS (racine `Vivant` exclue, comme tous les layouts). */
  nbNoeudsRendus: number
  nbFamilles: number
  /** La source dont l'arbre est tiré, pour monter une représentation entière (`backlog-couronne-labels-4`). */
  source: HierarchySource
}

/**
 * Construit l'arbre par le chemin de production RÉEL (`buildTaxoTree` + `computeAggregates`), et
 * non par un littéral écrit à la main : la fixture hérite ainsi du tri, du bucket « Inconnu » et du
 * comptage `cd_ref_sp` (ADR-20-04) sans les réimplémenter — donc elle ne peut pas diverger du
 * chemin que la page emprunte.
 */
export function arbreVivantSynthetique(seed = 2613): ArbreSynthetique {
  const rand = rng(seed)
  const speciesData = new Map<string, TaxoSpecies>()
  const observed = new Set<string>()
  let cdRef = 1000
  let nbFamilles = 0

  for (const branche of SQUELETTE) {
    const vegetal = branche.regne !== 'Animalia'
    const suffixes = vegetal ? SUFFIXES_PLANTES : SUFFIXES_ANIMAUX
    branche.ordres.forEach((ordre, i) => {
      const n = branche.familles[i] ?? 1
      for (let f = 0; f < n; f++) {
        // ⚠️ **Noms de familles UNIQUES dans tout l'arbre, par construction** (et non tirés au
        // hasard) : les tests apparient le DOM au layout par `data-node-key` = `${rang}:${nom}`,
        // et deux familles homonymes sous deux ordres différents rendraient cet appariement
        // ambigu — un faux positif de « parent muet » sans qu'aucune règle soit violée.
        // 69 racines × 26 lettres = 1 794 combinaisons par suffixe, pour ~930 familles.
        const racine = RACINES[nbFamilles % RACINES.length]
        const lettre = String.fromCharCode(97 + (Math.floor(nbFamilles / RACINES.length) % 26))
        const famille = `${racine}${lettre}${suffixes[f % suffixes.length]}`
        nbFamilles += 1
        // Richesse log-uniforme : quelques familles très riches, une longue traîne pauvre — la
        // distribution qui donne à `squarify` sa géométrie caractéristique.
        const richesse = Math.max(1, Math.round(Math.exp(rand() * 5.2)))
        for (let s = 0; s < richesse; s++) {
          const id = String(cdRef++)
          speciesData.set(id, {
            regne: branche.regne,
            phylum: branche.phylum,
            classe: branche.classe,
            ordre,
            famille,
            cdRefSp: Number(id),
          } as TaxoSpecies)
          observed.add(id)
        }
      }
    })
  }

  const root = buildTaxoTree(speciesData, observed)
  if (!root) throw new Error('fixture 26-13 : arbre vide')
  computeAggregates(root)

  const compte = (d: TaxonDatum): number =>
    1 + (d.children ?? []).reduce((acc, c) => acc + compte(c), 0)

  return {
    root,
    nbNoeudsRendus: compte(root) - 1,
    nbFamilles,
    source: { speciesData, observedCdRefs: observed, cdRefByNode: new Map() },
  }
}
