// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T3) — **FIXTURE STATIQUE de la FORME du catalogue**, pas de son contenu. Elle fige
 * les cardinalités **mesurées** du §2.8 (base réelle, VM `observatoire_especes_catalogue`, 2026-07-27)
 * pour que le budget de dépliage (AC-R1..R4) et le clamp de profondeur (AC-R9) soient testables
 * **sans DB, sans mock et sans DOM**.
 *
 * ⚠️ **PROPRE À LA BASE MESURÉE, et c'est l'essentiel du fichier.** *AuRA* et *Couesnon* ont d'autres
 * formes d'arbre : la **règle** tient partout, les **nombres** non. C'est exactement pourquoi
 * AC-R3 interdit tout seuil codé sur un nom de taxon — le module d'expansion ne doit contenir
 * NI `Insecta`, NI `Coleoptera`, NI aucun autre nom. Ces noms n'ont le droit d'exister qu'ICI,
 * comme données de test.
 *
 * ⚠️ **Leçon de méthode du dossier, à ne pas répéter** : trois rounds de conception ont tourné sur
 * une estimation de cardinalité **fausse d'un facteur 6** (« ~1 000 nœuds » pour un squelette qui
 * en fait **161**). Une requête SQL de 30 secondes l'a corrigée — et cette correction a tué la
 * première formulation de l'AC de budget (`< 2000`), qu'un clic légitime violait de 3 unités.
 * **Mesurer avant de concevoir la géométrie.** Si un seuil de cette story se révèle inventé plutôt
 * que mesuré, le mesurer avant de le défendre.
 *
 * ⚠️ **La forme est GÉNÉRÉE, pas écrite à la main.** 10 462 nœuds ne se saisissent pas ; et surtout,
 * un arbre saisi à la main dériverait de ses propres totaux au premier ajustement. Ici les totaux
 * sont vérifiés par `assertShape()` **au chargement du module** : une fixture qui ne reproduirait
 * plus le §2.8 fait échouer les tests qui l'importent, au lieu de les faire passer sur du faux.
 *
 * ⚠️ **Aucun bucket `'Inconnu'`** : il perturberait les comptes exacts du §2.8 sans rien prouver de
 * plus. L'homonymie `Animalia/Inconnu` ≠ `Plantae/Inconnu` est couverte par `radialTreeAdapter.test.ts`,
 * sur un arbre dédié.
 */
import type { TaxonDatum } from '../../buildTaxoTree'

// ─────────────────────────────────────────────────────────────────────────────
// 1. Les nombres du §2.8, nommés — aucun littéral nu dans les tests qui importent
// ─────────────────────────────────────────────────────────────────────────────

/** Nœuds par rang (§2.8, tableau 1). */
export const RANG_COUNTS = {
  regne: 3,
  phylum: 12,
  classe: 25,
  ordre: 121,
  famille: 752,
  espece: 9549,
} as const

/** Squelettes CUMULÉS (§2.8) — ce que monte chaque preset de profondeur (ADR-26-16). */
export const SQUELETTE = {
  /** Règne→Classe — le repli de l'option B, et le preset « Silhouette ». */
  classe: 40,
  /** Règne→Ordre — preset « Structure ». */
  ordre: 161,
  /** Règne→Famille — preset « Vivant » ★, le DÉFAUT (ADR-26-15 E). */
  famille: 913,
  /** Tout, espèces comprises — **jamais monté** (0,038° par label : physique, pas paresse). */
  tout: 10462,
} as const

/**
 * Nombre de nœuds **OUVRABLES** = ceux qui ont une descendance (classes + ordres + familles).
 * C'est la population d'`it.each` d'AC-R4 : `40 ≤ mounted ≤ 2500` pour **chacun**.
 */
export const NOEUDS_OUVRABLES = RANG_COUNTS.classe + RANG_COUNTS.ordre + RANG_COUNTS.famille // 898

/** Dépliage total sous une CLASSE (§2.8, tableau 2). `Insecta` est le seul qui crève le budget. */
export const DEPLIAGE_CLASSE: Readonly<Record<string, number>> = {
  Insecta: 7896,
  Arachnida: 813,
  Aves: 701,
  Gastropoda: 252,
  Mammalia: 163,
  Actinopterygii: 104,
}

/** Dépliage total sous un ORDRE (§2.8) — le palier de secours. `Coleoptera` frôle le budget. */
export const DEPLIAGE_ORDRE: Readonly<Record<string, number>> = {
  Coleoptera: 2003,
  Lepidoptera: 1945,
  Diptera: 1349,
  Hymenoptera: 1016,
  Hemiptera: 992,
  Araneae: 674,
  Passeriformes: 240,
}

/** Plafond des 19 classes non nommées (§2.8 : « 24 classes sur 25 tiennent sous 813 »). */
export const AUTRES_CLASSES_MAX = 83

// ─────────────────────────────────────────────────────────────────────────────
// 2. Génération
// ─────────────────────────────────────────────────────────────────────────────

/** Répartit `total` en `parts` entiers aussi égaux que possible (somme EXACTE, déterministe). */
function repartir(total: number, parts: number): number[] {
  if (parts <= 0) return []
  const base = Math.floor(total / parts)
  const reste = total - base * parts
  return Array.from({ length: parts }, (_, i) => base + (i < reste ? 1 : 0))
}

interface OrdreSpec {
  nom: string
  familles: number
  especes: number
  /** Famille nommée à taille imposée (`Noctuidae`, plus grosse famille de la base mesurée : 322 espèces). */
  familleNommee?: { nom: string; especes: number }
}

interface ClasseSpec {
  nom: string
  ordres: OrdreSpec[]
}

/** Ordres anonymes d'une classe : `n` ordres se partageant `familles` et `especes`. */
function ordresAnonymes(prefixe: string, n: number, familles: number, especes: number): OrdreSpec[] {
  const fs = repartir(familles, n)
  const es = repartir(especes, n)
  return Array.from({ length: n }, (_, i) => ({
    nom: `${prefixe}-ordre-${String(i + 1).padStart(2, '0')}`,
    familles: fs[i],
    especes: es[i],
  }))
}

/**
 * Les 6 classes NOMMÉES du §2.8. Chaque ligne reproduit son triplet mesuré
 * (ordres · familles · espèces) ; les ordres nommés reproduisent leur dépliage total
 * (`familles + espèces`), le reste est réparti sur des ordres anonymes.
 */
const CLASSES_NOMMEES: ClasseSpec[] = [
  {
    // Insecta — 24 ordres · 422 familles · 7 450 espèces = 7 896. Le seul monstre.
    nom: 'Insecta',
    ordres: [
      { nom: 'Coleoptera', familles: 103, especes: 1900 }, // 2 003
      {
        nom: 'Lepidoptera',
        familles: 72,
        especes: 1873, // 1 945
        familleNommee: { nom: 'Noctuidae', especes: 322 }, // plus grosse famille de la base mesurée
      },
      { nom: 'Diptera', familles: 79, especes: 1270 }, // 1 349
      { nom: 'Hymenoptera', familles: 46, especes: 970 }, // 1 016
      { nom: 'Hemiptera', familles: 41, especes: 951 }, // 992
      ...ordresAnonymes('Insecta', 19, 81, 486),
    ],
  },
  {
    // Arachnida — 7 ordres · 62 familles · 744 espèces = 813 (la 2ᵉ plus grosse, et elle PASSE).
    nom: 'Arachnida',
    ordres: [
      { nom: 'Araneae', familles: 42, especes: 632 }, // 674
      ...ordresAnonymes('Arachnida', 6, 20, 112),
    ],
  },
  {
    // Aves — 21 ordres · 76 familles · 604 espèces = 701. S'ouvre ENTIÈREMENT d'un clic.
    nom: 'Aves',
    ordres: [
      { nom: 'Passeriformes', familles: 30, especes: 210 }, // 240
      ...ordresAnonymes('Aves', 20, 46, 394),
    ],
  },
  { nom: 'Gastropoda', ordres: ordresAnonymes('Gastropoda', 5, 45, 202) }, // 252
  { nom: 'Mammalia', ordres: ordresAnonymes('Mammalia', 6, 23, 134) }, // 163
  { nom: 'Actinopterygii', ordres: ordresAnonymes('Actinopterygii', 14, 24, 66) }, // 104
]

/**
 * Les 19 autres classes — 44 ordres · 100 familles · 349 espèces au total, toutes **≤ 83** nœuds
 * dépliées (§2.8 : « 24 classes sur 25 tiennent sous 813 »).
 */
const CLASSES_AUTRES: ClasseSpec[] = (() => {
  const n = 19
  const ordresPar = repartir(44, n)
  const famillesPar = repartir(100, n)
  const especesPar = repartir(349, n)
  return Array.from({ length: n }, (_, i) => ({
    nom: `Classe-${String(i + 1).padStart(2, '0')}`,
    ordres: ordresAnonymes(`Classe-${String(i + 1).padStart(2, '0')}`, ordresPar[i], famillesPar[i], especesPar[i]),
  }))
})()

const TOUTES_CLASSES: ClasseSpec[] = [...CLASSES_NOMMEES, ...CLASSES_AUTRES]

/** Répartition des 25 classes dans 12 phylums, eux-mêmes dans 3 règnes (structure du §2.8). */
const PHYLUMS: ReadonlyArray<{ regne: string; phylum: string; nbClasses: number }> = [
  { regne: 'Animalia', phylum: 'Arthropoda', nbClasses: 4 },
  { regne: 'Animalia', phylum: 'Chordata', nbClasses: 4 },
  { regne: 'Animalia', phylum: 'Mollusca', nbClasses: 2 },
  { regne: 'Animalia', phylum: 'Annelida', nbClasses: 2 },
  { regne: 'Animalia', phylum: 'Cnidaria', nbClasses: 2 },
  { regne: 'Animalia', phylum: 'Echinodermata', nbClasses: 1 },
  { regne: 'Plantae', phylum: 'Tracheophyta', nbClasses: 2 },
  { regne: 'Plantae', phylum: 'Bryophyta', nbClasses: 2 },
  { regne: 'Plantae', phylum: 'Marchantiophyta', nbClasses: 2 },
  { regne: 'Plantae', phylum: 'Charophyta', nbClasses: 1 },
  { regne: 'Fungi', phylum: 'Basidiomycota', nbClasses: 2 },
  { regne: 'Fungi', phylum: 'Ascomycota', nbClasses: 1 },
]

function buildOrdre(spec: OrdreSpec): TaxonDatum {
  const nommee = spec.familleNommee
  const anonymes = nommee ? spec.familles - 1 : spec.familles
  const especesAnonymes = nommee ? spec.especes - nommee.especes : spec.especes
  const parFamille = repartir(especesAnonymes, anonymes)

  const familles: TaxonDatum[] = []
  if (nommee) {
    familles.push(buildFamille(nommee.nom, nommee.especes))
  }
  for (let i = 0; i < anonymes; i++) {
    familles.push(buildFamille(`${spec.nom}-fam-${String(i + 1).padStart(3, '0')}`, parFamille[i]))
  }
  return { name: spec.nom, level: 4, children: familles }
}

function buildFamille(nom: string, especes: number): TaxonDatum {
  return {
    name: nom,
    level: 5,
    // `value` = 1 par espèce ⇒ après `computeAggregates`, la valeur d'une famille EST son nombre
    // d'espèces (`COUNT(DISTINCT cd_ref_sp)`, INV-F / ADR-20-04). Jamais `nb_obs`.
    children: Array.from({ length: especes }, (_, i) => ({
      name: `${nom}-sp-${String(i + 1).padStart(4, '0')}`,
      level: 6,
      value: 1,
    })),
  }
}

function buildCatalogue(): TaxonDatum {
  let curseur = 0
  const parRegne = new Map<string, TaxonDatum[]>()

  for (const p of PHYLUMS) {
    const classes = TOUTES_CLASSES.slice(curseur, curseur + p.nbClasses)
    curseur += p.nbClasses
    const phylum: TaxonDatum = {
      name: p.phylum,
      level: 2,
      children: classes.map((c) => ({ name: c.nom, level: 3, children: c.ordres.map(buildOrdre) })),
    }
    if (!parRegne.has(p.regne)) parRegne.set(p.regne, [])
    parRegne.get(p.regne)!.push(phylum)
  }

  return {
    name: 'Vivant',
    level: 0,
    children: [...parRegne.entries()].map(([nom, phylums]) => ({
      name: nom,
      level: 1,
      children: phylums,
    })),
  }
}

/**
 * ⭐ **Le catalogue réel, à la forme exacte du §2.8** — 10 462 nœuds sous une racine `Vivant`.
 * Les tests l'importent directement ; `computeAggregates` reste à la charge de l'appelant (comme
 * pour la vraie hiérarchie, cf. `SunburstRepresentation`).
 */
export const CATALOGUE_REEL: TaxonDatum = buildCatalogue()

// ─────────────────────────────────────────────────────────────────────────────
// 3. Fixtures de CLAMP (AC-R9, cas 4 et 5) — formes volontairement irréalistes
// ─────────────────────────────────────────────────────────────────────────────

/** Arbre plat paramétrable : `n` nœuds à un rang donné, sous un règne et un phylum uniques. */
function arbrePlat(nbClasses: number, nbOrdresParClasse: number, nbFamillesParOrdre: number): TaxonDatum {
  return {
    name: 'Vivant',
    level: 0,
    children: [
      {
        name: 'R',
        level: 1,
        children: [
          {
            name: 'P',
            level: 2,
            children: Array.from({ length: nbClasses }, (_, c) => ({
              name: `C${c}`,
              level: 3,
              children: Array.from({ length: nbOrdresParClasse }, (_, o) => ({
                name: `C${c}-O${o}`,
                level: 4,
                children: Array.from({ length: nbFamillesParOrdre }, (_, f) => ({
                  name: `C${c}-O${o}-F${f}`,
                  level: 5,
                  value: 1,
                })),
              })),
            })),
          },
        ],
      },
    ],
  }
}

/**
 * **Fixture GONFLÉE** (AC-R9 cas 4) — le squelette *Famille* crève le budget, celui d'*Ordre* tient.
 * 2 + 20 classes + 200 ordres + 4 000 familles : `famille` = 4 222 > 2 500, `ordre` = 222 ≤ 2 500.
 * ⇒ un tenant qui a écrit `'famille'` est rabattu sur `'ordre'`, **à la lecture**, sans throw.
 */
export const CATALOGUE_GONFLE: TaxonDatum = arbrePlat(20, 10, 20)

/**
 * **Fixture EXTRÊME** (AC-R9 cas 5) — même le squelette *Ordre* crève ; seul *Classe* tient.
 * 2 + 20 classes + 3 000 ordres : `ordre` = 3 022 > 2 500, `classe` = 22 ≤ 2 500.
 * ⇒ **plancher** : on ne descend jamais sous `'classe'`, quoi qu'il arrive.
 */
export const CATALOGUE_EXTREME: TaxonDatum = arbrePlat(20, 150, 0)

// ─────────────────────────────────────────────────────────────────────────────
// 4. Auto-vérification au chargement — la fixture prouve qu'elle EST le §2.8
// ─────────────────────────────────────────────────────────────────────────────

function compterParRang(root: TaxonDatum): Record<number, number> {
  const out: Record<number, number> = {}
  const visit = (n: TaxonDatum, depth: number) => {
    const level = n.level ?? depth
    out[level] = (out[level] ?? 0) + 1
    n.children?.forEach((c) => visit(c, depth + 1))
  }
  visit(root, 0)
  return out
}

/**
 * ⚠️ **Exécutée à l'import, pas dans un `it()`.** Une fixture fausse ne doit pas produire des tests
 * verts sur de mauvais nombres : elle doit empêcher les tests de démarrer. C'est le seul endroit du
 * dépôt où un `throw` au chargement d'un module de test est la bonne réponse.
 */
function assertShape(): void {
  const c = compterParRang(CATALOGUE_REEL)
  const attendu: Array<[string, number, number]> = [
    ['règnes', c[1] ?? 0, RANG_COUNTS.regne],
    ['phylums', c[2] ?? 0, RANG_COUNTS.phylum],
    ['classes', c[3] ?? 0, RANG_COUNTS.classe],
    ['ordres', c[4] ?? 0, RANG_COUNTS.ordre],
    ['familles', c[5] ?? 0, RANG_COUNTS.famille],
    ['espèces', c[6] ?? 0, RANG_COUNTS.espece],
  ]
  for (const [nom, obtenu, cible] of attendu) {
    if (obtenu !== cible) {
      throw new Error(
        `catalogueShape : ${nom} = ${obtenu}, attendu ${cible} (§2.8). La fixture ne reproduit plus la mesure de la base réelle.`
      )
    }
  }
}
assertShape()
