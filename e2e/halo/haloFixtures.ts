// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Fixtures du harnais halo (story `backlog-halo-labels-zoom-trois-moteurs`).
 *
 * Deux catalogues, parce que la plage d'échelle qu'un seul arbre peut couvrir est bornée par son
 * propre fit : `usePanZoom` borne le zoom à `[0,15 ; fit × max_zoom]` (`max_zoom = 8` par défaut).
 *
 *  - `CATALOGUE_DENSE` : ~70 familles RÉELLES, beaucoup par ordre ⇒ colonnes de feuilles serrées
 *    (pas de 24 unités, police plafonnée à 19,68 unités) et fit bas. C'est la géométrie de la capture
 *    du porteur (« Érinaceidés », « Musaraignes ») et celle où un halo peut mordre sur la ligne
 *    voisine (AC3).
 *  - `CATALOGUE_COMPACT` : une douzaine de familles ⇒ fit supérieur à 1, donc les échelles ×4 et
 *    ×8 sont atteignables (AC1, AC2).
 *
 * ⭐ Les noms sont des familles réelles de la table `taxonLabelsFr.ts` : l'Arbre les écrit en
 * français, avec les accents (É, é) et les jambages (p, g, y) qui débordent de la boîte médiane.
 * Des noms synthétiques en ASCII sous-estimeraient le chevauchement vertical.
 */
import type { EspeceCatalogue } from '../../src/types/espece-catalogue'

type Lignee = { regne: string; phylum: string; classe: string; ordre: string; famille: string }

function espece(cd_ref: number, l: Lignee, nb_obs: number): EspeceCatalogue {
  return {
    cd_ref,
    nom_valide: `${l.famille} sp.`,
    nom_vern: null,
    group1_inpn: null,
    group2_inpn: null,
    ...l,
    cd_ref_regne: null,
    cd_ref_phylum: null,
    cd_ref_classe: null,
    cd_ref_ordre: null,
    cd_ref_famille: null,
    nb_obs,
    nb_communes: 1,
  }
}

const ANIMAUX = { regne: 'Animalia', phylum: 'Chordata' }
const INSECTES = { regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta' }

/** ordre → familles, dans les classes qui les portent. */
const DENSE: Array<{ base: Omit<Lignee, 'ordre' | 'famille'>; ordre: string; familles: string[] }> = [
  { base: { ...ANIMAUX, classe: 'Mammalia' }, ordre: 'Eulipotyphla', familles: ['Erinaceidae', 'Soricidae', 'Talpidae'] },
  { base: { ...ANIMAUX, classe: 'Mammalia' }, ordre: 'Rodentia', familles: ['Muridae', 'Cricetidae', 'Sciuridae'] },
  { base: { ...ANIMAUX, classe: 'Mammalia' }, ordre: 'Chiroptera', familles: ['Vespertilionidae', 'Rhinolophidae'] },
  { base: { ...ANIMAUX, classe: 'Mammalia' }, ordre: 'Carnivora', familles: ['Mustelidae', 'Canidae', 'Felidae'] },
  { base: { ...ANIMAUX, classe: 'Mammalia' }, ordre: 'Artiodactyla', familles: ['Cervidae', 'Suidae'] },
  { base: { ...ANIMAUX, classe: 'Mammalia' }, ordre: 'Lagomorpha', familles: ['Leporidae'] },
  {
    base: { ...ANIMAUX, classe: 'Aves' },
    ordre: 'Passeriformes',
    familles: [
      'Corvidae', 'Fringillidae', 'Paridae', 'Turdidae', 'Muscicapidae', 'Sylviidae', 'Hirundinidae',
      'Motacillidae', 'Emberizidae', 'Sturnidae', 'Passeridae', 'Alaudidae',
    ],
  },
  { base: { ...ANIMAUX, classe: 'Aves' }, ordre: 'Charadriiformes', familles: ['Laridae', 'Scolopacidae', 'Charadriidae'] },
  { base: { ...ANIMAUX, classe: 'Aves' }, ordre: 'Accipitriformes', familles: ['Accipitridae'] },
  { base: { ...ANIMAUX, classe: 'Aves' }, ordre: 'Anseriformes', familles: ['Anatidae'] },
  { base: { ...ANIMAUX, classe: 'Aves' }, ordre: 'Pelecaniformes', familles: ['Ardeidae'] },
  { base: { ...ANIMAUX, classe: 'Aves' }, ordre: 'Gruiformes', familles: ['Rallidae'] },
  { base: { ...ANIMAUX, classe: 'Aves' }, ordre: 'Galliformes', familles: ['Phasianidae'] },
  { base: { ...ANIMAUX, classe: 'Aves' }, ordre: 'Strigiformes', familles: ['Strigidae'] },
  { base: { ...ANIMAUX, classe: 'Aves' }, ordre: 'Piciformes', familles: ['Picidae'] },
  { base: { ...ANIMAUX, classe: 'Aves' }, ordre: 'Columbiformes', familles: ['Columbidae'] },
  { base: { ...ANIMAUX, classe: 'Aves' }, ordre: 'Falconiformes', familles: ['Falconidae'] },
  { base: { ...ANIMAUX, classe: 'Amphibia' }, ordre: 'Anura', familles: ['Ranidae', 'Bufonidae', 'Hylidae'] },
  { base: { ...ANIMAUX, classe: 'Amphibia' }, ordre: 'Caudata', familles: ['Salamandridae'] },
  { base: { ...ANIMAUX, classe: 'Reptilia' }, ordre: 'Squamata', familles: ['Lacertidae', 'Colubridae', 'Viperidae', 'Natricidae', 'Anguidae'] },
  {
    base: INSECTES,
    ordre: 'Odonata',
    familles: ['Libellulidae', 'Aeshnidae', 'Coenagrionidae', 'Calopterygidae', 'Gomphidae', 'Lestidae', 'Corduliidae', 'Platycnemididae'],
  },
  {
    base: INSECTES,
    ordre: 'Lepidoptera',
    familles: ['Nymphalidae', 'Pieridae', 'Lycaenidae', 'Hesperiidae', 'Papilionidae', 'Geometridae', 'Noctuidae', 'Sphingidae', 'Erebidae', 'Zygaenidae'],
  },
]

function construire(groupes: typeof DENSE, plante: boolean): EspeceCatalogue[] {
  const out: EspeceCatalogue[] = []
  let cd = 900_000
  for (const g of groupes) {
    for (const famille of g.familles) {
      out.push(espece(cd++, { ...g.base, ordre: g.ordre, famille } as Lignee, 10_000 - out.length * 37))
    }
  }
  // Un second règne : la racine « Vivant » a deux enfants, donc pas d'auto-drill (précédent
  // `CATALOGUE_FIXTURE`) : l'arbre s'ouvre sur son arborescence complète.
  if (plante) {
    out.push(
      espece(cd++, { regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae' }, 120)
    )
  }
  return out
}

/**
 * Familles SYNTHÉTIQUES (latin plausible, sans traduction : l'Arbre les écrit telles quelles) pour
 * porter le catalogue dense à ~250 feuilles, donc un fit bas où la police est plafonnée par la PLACE
 * (19,68 unités pour un pas de 24) et non plus par l'écran. C'est ce régime, celui d'une base réelle au
 * repos (fit 0,15 à 0,72), où deux lignes voisines sont à moins d'un pixel l'une de l'autre.
 * Jambages (p, g, y) et majuscules accentuées en tête (É) : le pire cas vertical.
 */
const SYLLABES_A = ['Phyl', 'Gryp', 'Ptyg', 'Glyp', 'Hyp', 'Pyg', 'Typh', 'Syg', 'Épy', 'Égyp', 'Ophi', 'Ægyp']
const SYLLABES_B = ['lo', 'ga', 'py', 'gy', 'phy', 'ty']
const SYLLABES_C = ['pidae', 'gidae', 'ypidae', 'yllidae']

function synthetiques(): typeof DENSE {
  const noms: string[] = []
  for (const a of SYLLABES_A) for (const b of SYLLABES_B) for (const c of SYLLABES_C) noms.push(`${a}${b}${c}`)
  const groupes: typeof DENSE = []
  for (let i = 0; i < 180; i += 12) {
    groupes.push({ base: INSECTES, ordre: `Ordo${String.fromCharCode(65 + i / 12)}ptera`, familles: noms.slice(i, i + 12) })
  }
  return groupes
}

export const CATALOGUE_DENSE: EspeceCatalogue[] = construire([...DENSE, ...synthetiques()], true)

export const CATALOGUE_COMPACT: EspeceCatalogue[] = construire(
  [
    { base: { ...ANIMAUX, classe: 'Mammalia' }, ordre: 'Eulipotyphla', familles: ['Erinaceidae', 'Soricidae', 'Talpidae'] },
    { base: { ...ANIMAUX, classe: 'Mammalia' }, ordre: 'Chiroptera', familles: ['Vespertilionidae', 'Rhinolophidae'] },
    { base: { ...ANIMAUX, classe: 'Mammalia' }, ordre: 'Carnivora', familles: ['Mustelidae', 'Canidae'] },
    { base: { ...ANIMAUX, classe: 'Aves' }, ordre: 'Passeriformes', familles: ['Corvidae', 'Paridae', 'Turdidae'] },
  ],
  true
)
