// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Référence chronostratigraphique — charte ICS/IUGS COMPLÈTE (story prep-postepic10-16).
 *
 * ⚠️ MODULE DE DONNÉES VERSIONNÉ (décision D1=A, 2026-06-08).
 * C'est la **source de vérité unique** des bornes temporelles des périodes
 * géologiques. PAS de table SQL : le seul consommateur est le script de seed (chemin A),
 * le runtime ne lit que deux colonnes scalaires (`date_geo_ma`/`date_geo_ma_end`) déjà
 * peuplées en base. Une table SQL non-jointe serait un objet mort + coût create/seed par
 * instance. Déterminisme : même commit = mêmes bornes sur les N tenants, reconstructible
 * hors VPN/réseau. Migration A→B triviale si une frise SQL atterrit un jour (projeter ce
 * module vers `${DB_SCHEMA}.geo_timescale`).
 *
 * RÉGIME : la référence est un univers **clos** (la charte ICS est finie,
 * universelle, immuable hors révision officielle rare) → exhaustive d'emblée, ~171 unités.
 * À NE PAS confondre avec la couche **alias** (`src/lib/taxonDescriptions.ts`,
 * `lookupGeoMa`) qui matche les libellés libres (Wikidata P523 / taxobox) — univers
 * **ouvert** → incrémentale, pilotée par le log des non-résolus.
 *
 * Convention : pour chaque unité, `maStart` = borne ANCIENNE (la plus grande valeur en
 * millions d'années, le début), `maEnd` = borne RÉCENTE (la plus petite, la fin). Donc
 * toujours `maStart > maEnd >= 0`. L'âge « 0 » = aujourd'hui (sommet de l'Holocène).
 *
 * Source des bornes : International Chronostratigraphic Chart, IUGS/ICS, v2023/09
 * (https://stratigraphy.org/chart). Mise à jour = événement RARE et explicite (bumper
 * GEO_TIMESCALE_VERSION + réajuster les bornes révisées). Les libellés canoniques sont
 * en français (TaxRef/Wikipédia FR), accents inclus (jamais d'ASCII dégradé).
 *
 * Rangs chronostratigraphiques (du plus large au plus fin) :
 *   eon (éonothème/éon) > ere (érathème/ère) > periode (système/période) >
 *   epoque (série/époque) > etage (étage/âge)
 */

/** Version de la charte ICS embarquée. Bumper à chaque révision officielle adoptée. */
export const GEO_TIMESCALE_VERSION = 'ICS v2023/09'

/** Rang chronostratigraphique d'une unité de la charte. */
export type GeoRank = 'eon' | 'ere' | 'periode' | 'epoque' | 'etage'

/** Une unité de la charte ICS : libellé canonique FR + bornes (Ma) + rang. */
export interface GeoUnit {
  /** Libellé canonique français (clé de résolution après normalisation). */
  name: string
  rank: GeoRank
  /** Borne ANCIENNE (début), en millions d'années. `maStart > maEnd`. */
  maStart: number
  /** Borne RÉCENTE (fin), en millions d'années. `>= 0`. */
  maEnd: number
}

/**
 * Charte ICS complète (~171 unités). Ordonnée du plus récent au plus ancien, groupée
 * par éon → ère → période → époque → étage pour la relecture. L'ordre du tableau est
 * informatif : la résolution passe par un index normalisé (voir `lookupGeoMa`).
 */
export const GEO_TIMESCALE: readonly GeoUnit[] = [
  // ═══════════════════════ ÉON PHANÉROZOÏQUE (538,8 → 0) ═══════════════════════
  { name: 'Phanérozoïque', rank: 'eon', maStart: 538.8, maEnd: 0 },

  // ───────────────── Ère Cénozoïque (66 → 0) ─────────────────
  { name: 'Cénozoïque', rank: 'ere', maStart: 66.0, maEnd: 0 },

  // Période Quaternaire (2,58 → 0)
  { name: 'Quaternaire', rank: 'periode', maStart: 2.58, maEnd: 0 },
  { name: 'Holocène', rank: 'epoque', maStart: 0.0117, maEnd: 0 },
  { name: 'Méghalayen', rank: 'etage', maStart: 0.0042, maEnd: 0 },
  { name: 'Nordgrippien', rank: 'etage', maStart: 0.0082, maEnd: 0.0042 },
  { name: 'Groenlandien', rank: 'etage', maStart: 0.0117, maEnd: 0.0082 },
  { name: 'Pléistocène', rank: 'epoque', maStart: 2.58, maEnd: 0.0117 },
  { name: 'Pléistocène supérieur', rank: 'etage', maStart: 0.129, maEnd: 0.0117 },
  { name: 'Chibanien', rank: 'etage', maStart: 0.774, maEnd: 0.129 },
  { name: 'Calabrien', rank: 'etage', maStart: 1.8, maEnd: 0.774 },
  { name: 'Gélasien', rank: 'etage', maStart: 2.58, maEnd: 1.8 },

  // Période Néogène (23,03 → 2,58)
  { name: 'Néogène', rank: 'periode', maStart: 23.03, maEnd: 2.58 },
  { name: 'Pliocène', rank: 'epoque', maStart: 5.333, maEnd: 2.58 },
  { name: 'Plaisancien', rank: 'etage', maStart: 3.6, maEnd: 2.58 },
  { name: 'Zancléen', rank: 'etage', maStart: 5.333, maEnd: 3.6 },
  { name: 'Miocène', rank: 'epoque', maStart: 23.03, maEnd: 5.333 },
  { name: 'Messinien', rank: 'etage', maStart: 7.246, maEnd: 5.333 },
  { name: 'Tortonien', rank: 'etage', maStart: 11.63, maEnd: 7.246 },
  { name: 'Serravallien', rank: 'etage', maStart: 13.82, maEnd: 11.63 },
  { name: 'Langhien', rank: 'etage', maStart: 15.97, maEnd: 13.82 },
  { name: 'Burdigalien', rank: 'etage', maStart: 20.44, maEnd: 15.97 },
  { name: 'Aquitanien', rank: 'etage', maStart: 23.03, maEnd: 20.44 },

  // Période Paléogène (66 → 23,03)
  { name: 'Paléogène', rank: 'periode', maStart: 66.0, maEnd: 23.03 },
  { name: 'Oligocène', rank: 'epoque', maStart: 33.9, maEnd: 23.03 },
  { name: 'Chattien', rank: 'etage', maStart: 27.82, maEnd: 23.03 },
  { name: 'Rupélien', rank: 'etage', maStart: 33.9, maEnd: 27.82 },
  { name: 'Éocène', rank: 'epoque', maStart: 56.0, maEnd: 33.9 },
  { name: 'Priabonien', rank: 'etage', maStart: 37.71, maEnd: 33.9 },
  { name: 'Bartonien', rank: 'etage', maStart: 41.2, maEnd: 37.71 },
  { name: 'Lutétien', rank: 'etage', maStart: 47.8, maEnd: 41.2 },
  { name: 'Yprésien', rank: 'etage', maStart: 56.0, maEnd: 47.8 },
  { name: 'Paléocène', rank: 'epoque', maStart: 66.0, maEnd: 56.0 },
  { name: 'Thanétien', rank: 'etage', maStart: 59.2, maEnd: 56.0 },
  { name: 'Sélandien', rank: 'etage', maStart: 61.6, maEnd: 59.2 },
  { name: 'Danien', rank: 'etage', maStart: 66.0, maEnd: 61.6 },

  // ───────────────── Ère Mésozoïque (251,902 → 66) ─────────────────
  { name: 'Mésozoïque', rank: 'ere', maStart: 251.902, maEnd: 66.0 },

  // Période Crétacé (145 → 66)
  { name: 'Crétacé', rank: 'periode', maStart: 145.0, maEnd: 66.0 },
  { name: 'Crétacé supérieur', rank: 'epoque', maStart: 100.5, maEnd: 66.0 },
  { name: 'Maastrichtien', rank: 'etage', maStart: 72.1, maEnd: 66.0 },
  { name: 'Campanien', rank: 'etage', maStart: 83.6, maEnd: 72.1 },
  { name: 'Santonien', rank: 'etage', maStart: 86.3, maEnd: 83.6 },
  { name: 'Coniacien', rank: 'etage', maStart: 89.8, maEnd: 86.3 },
  { name: 'Turonien', rank: 'etage', maStart: 93.9, maEnd: 89.8 },
  { name: 'Cénomanien', rank: 'etage', maStart: 100.5, maEnd: 93.9 },
  { name: 'Crétacé inférieur', rank: 'epoque', maStart: 145.0, maEnd: 100.5 },
  { name: 'Albien', rank: 'etage', maStart: 113.0, maEnd: 100.5 },
  { name: 'Aptien', rank: 'etage', maStart: 121.4, maEnd: 113.0 },
  { name: 'Barrémien', rank: 'etage', maStart: 125.77, maEnd: 121.4 },
  { name: 'Hauterivien', rank: 'etage', maStart: 132.6, maEnd: 125.77 },
  { name: 'Valanginien', rank: 'etage', maStart: 139.8, maEnd: 132.6 },
  { name: 'Berriasien', rank: 'etage', maStart: 145.0, maEnd: 139.8 },

  // Période Jurassique (201,4 → 145)
  { name: 'Jurassique', rank: 'periode', maStart: 201.4, maEnd: 145.0 },
  { name: 'Jurassique supérieur', rank: 'epoque', maStart: 163.5, maEnd: 145.0 },
  { name: 'Tithonien', rank: 'etage', maStart: 149.2, maEnd: 145.0 },
  { name: 'Kimméridgien', rank: 'etage', maStart: 154.8, maEnd: 149.2 },
  { name: 'Oxfordien', rank: 'etage', maStart: 161.5, maEnd: 154.8 },
  { name: 'Jurassique moyen', rank: 'epoque', maStart: 174.7, maEnd: 163.5 },
  { name: 'Callovien', rank: 'etage', maStart: 165.3, maEnd: 163.5 },
  { name: 'Bathonien', rank: 'etage', maStart: 168.2, maEnd: 165.3 },
  { name: 'Bajocien', rank: 'etage', maStart: 170.9, maEnd: 168.2 },
  { name: 'Aalénien', rank: 'etage', maStart: 174.7, maEnd: 170.9 },
  { name: 'Jurassique inférieur', rank: 'epoque', maStart: 201.4, maEnd: 174.7 },
  { name: 'Toarcien', rank: 'etage', maStart: 184.2, maEnd: 174.7 },
  { name: 'Pliensbachien', rank: 'etage', maStart: 192.9, maEnd: 184.2 },
  { name: 'Sinémurien', rank: 'etage', maStart: 199.5, maEnd: 192.9 },
  { name: 'Hettangien', rank: 'etage', maStart: 201.4, maEnd: 199.5 },

  // Période Trias (251,902 → 201,4)
  { name: 'Trias', rank: 'periode', maStart: 251.902, maEnd: 201.4 },
  { name: 'Trias supérieur', rank: 'epoque', maStart: 237.0, maEnd: 201.4 },
  { name: 'Rhétien', rank: 'etage', maStart: 208.5, maEnd: 201.4 },
  { name: 'Norien', rank: 'etage', maStart: 227.0, maEnd: 208.5 },
  { name: 'Carnien', rank: 'etage', maStart: 237.0, maEnd: 227.0 },
  { name: 'Trias moyen', rank: 'epoque', maStart: 247.2, maEnd: 237.0 },
  { name: 'Ladinien', rank: 'etage', maStart: 242.0, maEnd: 237.0 },
  { name: 'Anisien', rank: 'etage', maStart: 247.2, maEnd: 242.0 },
  { name: 'Trias inférieur', rank: 'epoque', maStart: 251.902, maEnd: 247.2 },
  { name: 'Olénékien', rank: 'etage', maStart: 251.2, maEnd: 247.2 },
  { name: 'Indusien', rank: 'etage', maStart: 251.902, maEnd: 251.2 },

  // ───────────────── Ère Paléozoïque (538,8 → 251,902) ─────────────────
  { name: 'Paléozoïque', rank: 'ere', maStart: 538.8, maEnd: 251.902 },

  // Période Permien (298,9 → 251,902)
  { name: 'Permien', rank: 'periode', maStart: 298.9, maEnd: 251.902 },
  { name: 'Lopingien', rank: 'epoque', maStart: 259.51, maEnd: 251.902 },
  { name: 'Changhsingien', rank: 'etage', maStart: 254.14, maEnd: 251.902 },
  { name: 'Wuchiapingien', rank: 'etage', maStart: 259.51, maEnd: 254.14 },
  { name: 'Guadalupien', rank: 'epoque', maStart: 273.01, maEnd: 259.51 },
  { name: 'Capitanien', rank: 'etage', maStart: 264.28, maEnd: 259.51 },
  { name: 'Wordien', rank: 'etage', maStart: 266.9, maEnd: 264.28 },
  { name: 'Roadien', rank: 'etage', maStart: 273.01, maEnd: 266.9 },
  { name: 'Cisuralien', rank: 'epoque', maStart: 298.9, maEnd: 273.01 },
  { name: 'Koungourien', rank: 'etage', maStart: 283.5, maEnd: 273.01 },
  { name: 'Artinskien', rank: 'etage', maStart: 290.1, maEnd: 283.5 },
  { name: 'Sakmarien', rank: 'etage', maStart: 293.52, maEnd: 290.1 },
  { name: 'Assélien', rank: 'etage', maStart: 298.9, maEnd: 293.52 },

  // Période Carbonifère (358,9 → 298,9)
  { name: 'Carbonifère', rank: 'periode', maStart: 358.9, maEnd: 298.9 },
  { name: 'Pennsylvanien', rank: 'epoque', maStart: 323.2, maEnd: 298.9 },
  { name: 'Gzhélien', rank: 'etage', maStart: 303.7, maEnd: 298.9 },
  { name: 'Kasimovien', rank: 'etage', maStart: 307.0, maEnd: 303.7 },
  { name: 'Moscovien', rank: 'etage', maStart: 315.2, maEnd: 307.0 },
  { name: 'Bachkirien', rank: 'etage', maStart: 323.2, maEnd: 315.2 },
  { name: 'Mississippien', rank: 'epoque', maStart: 358.9, maEnd: 323.2 },
  { name: 'Serpoukhovien', rank: 'etage', maStart: 330.9, maEnd: 323.2 },
  { name: 'Viséen', rank: 'etage', maStart: 346.7, maEnd: 330.9 },
  { name: 'Tournaisien', rank: 'etage', maStart: 358.9, maEnd: 346.7 },

  // Période Dévonien (419,2 → 358,9)
  { name: 'Dévonien', rank: 'periode', maStart: 419.2, maEnd: 358.9 },
  { name: 'Dévonien supérieur', rank: 'epoque', maStart: 382.7, maEnd: 358.9 },
  { name: 'Famennien', rank: 'etage', maStart: 372.2, maEnd: 358.9 },
  { name: 'Frasnien', rank: 'etage', maStart: 382.7, maEnd: 372.2 },
  { name: 'Dévonien moyen', rank: 'epoque', maStart: 393.3, maEnd: 382.7 },
  { name: 'Givétien', rank: 'etage', maStart: 387.7, maEnd: 382.7 },
  { name: 'Eifélien', rank: 'etage', maStart: 393.3, maEnd: 387.7 },
  { name: 'Dévonien inférieur', rank: 'epoque', maStart: 419.2, maEnd: 393.3 },
  { name: 'Emsien', rank: 'etage', maStart: 407.6, maEnd: 393.3 },
  { name: 'Praguien', rank: 'etage', maStart: 410.8, maEnd: 407.6 },
  { name: 'Lochkovien', rank: 'etage', maStart: 419.2, maEnd: 410.8 },

  // Période Silurien (443,8 → 419,2)
  { name: 'Silurien', rank: 'periode', maStart: 443.8, maEnd: 419.2 },
  { name: 'Pridoli', rank: 'epoque', maStart: 423.0, maEnd: 419.2 },
  { name: 'Ludlow', rank: 'epoque', maStart: 427.4, maEnd: 423.0 },
  { name: 'Ludfordien', rank: 'etage', maStart: 425.6, maEnd: 423.0 },
  { name: 'Gorstien', rank: 'etage', maStart: 427.4, maEnd: 425.6 },
  { name: 'Wenlock', rank: 'epoque', maStart: 433.4, maEnd: 427.4 },
  { name: 'Homérien', rank: 'etage', maStart: 430.5, maEnd: 427.4 },
  { name: 'Sheinwoodien', rank: 'etage', maStart: 433.4, maEnd: 430.5 },
  { name: 'Llandovery', rank: 'epoque', maStart: 443.8, maEnd: 433.4 },
  { name: 'Télychien', rank: 'etage', maStart: 438.5, maEnd: 433.4 },
  { name: 'Aéronien', rank: 'etage', maStart: 440.8, maEnd: 438.5 },
  { name: 'Rhuddanien', rank: 'etage', maStart: 443.8, maEnd: 440.8 },

  // Période Ordovicien (485,4 → 443,8)
  { name: 'Ordovicien', rank: 'periode', maStart: 485.4, maEnd: 443.8 },
  { name: 'Ordovicien supérieur', rank: 'epoque', maStart: 458.4, maEnd: 443.8 },
  { name: 'Hirnantien', rank: 'etage', maStart: 445.2, maEnd: 443.8 },
  { name: 'Katien', rank: 'etage', maStart: 453.0, maEnd: 445.2 },
  { name: 'Sandbien', rank: 'etage', maStart: 458.4, maEnd: 453.0 },
  { name: 'Ordovicien moyen', rank: 'epoque', maStart: 470.0, maEnd: 458.4 },
  { name: 'Darriwilien', rank: 'etage', maStart: 467.3, maEnd: 458.4 },
  { name: 'Dapingien', rank: 'etage', maStart: 470.0, maEnd: 467.3 },
  { name: 'Ordovicien inférieur', rank: 'epoque', maStart: 485.4, maEnd: 470.0 },
  { name: 'Floïen', rank: 'etage', maStart: 477.7, maEnd: 470.0 },
  { name: 'Trémadocien', rank: 'etage', maStart: 485.4, maEnd: 477.7 },

  // Période Cambrien (538,8 → 485,4)
  { name: 'Cambrien', rank: 'periode', maStart: 538.8, maEnd: 485.4 },
  { name: 'Furongien', rank: 'epoque', maStart: 497.0, maEnd: 485.4 },
  { name: 'Étage 10', rank: 'etage', maStart: 489.5, maEnd: 485.4 },
  { name: 'Jiangshanien', rank: 'etage', maStart: 494.0, maEnd: 489.5 },
  { name: 'Païbien', rank: 'etage', maStart: 497.0, maEnd: 494.0 },
  { name: 'Miaolingien', rank: 'epoque', maStart: 509.0, maEnd: 497.0 },
  { name: 'Guzhangien', rank: 'etage', maStart: 500.5, maEnd: 497.0 },
  { name: 'Drumien', rank: 'etage', maStart: 504.5, maEnd: 500.5 },
  { name: 'Wuliuan', rank: 'etage', maStart: 509.0, maEnd: 504.5 },
  { name: 'Série 2', rank: 'epoque', maStart: 521.0, maEnd: 509.0 },
  { name: 'Étage 4', rank: 'etage', maStart: 514.0, maEnd: 509.0 },
  { name: 'Étage 3', rank: 'etage', maStart: 521.0, maEnd: 514.0 },
  { name: 'Terreneuvien', rank: 'epoque', maStart: 538.8, maEnd: 521.0 },
  { name: 'Étage 2', rank: 'etage', maStart: 529.0, maEnd: 521.0 },
  { name: 'Fortunien', rank: 'etage', maStart: 538.8, maEnd: 529.0 },

  // ═══════════════════════ ÉON PROTÉROZOÏQUE (2500 → 538,8) ═══════════════════════
  { name: 'Protérozoïque', rank: 'eon', maStart: 2500.0, maEnd: 538.8 },

  // Ère Néoprotérozoïque (1000 → 538,8)
  { name: 'Néoprotérozoïque', rank: 'ere', maStart: 1000.0, maEnd: 538.8 },
  { name: 'Édiacarien', rank: 'periode', maStart: 635.0, maEnd: 538.8 },
  { name: 'Cryogénien', rank: 'periode', maStart: 720.0, maEnd: 635.0 },
  { name: 'Tonien', rank: 'periode', maStart: 1000.0, maEnd: 720.0 },

  // Ère Mésoprotérozoïque (1600 → 1000)
  { name: 'Mésoprotérozoïque', rank: 'ere', maStart: 1600.0, maEnd: 1000.0 },
  { name: 'Sténien', rank: 'periode', maStart: 1200.0, maEnd: 1000.0 },
  { name: 'Ectasien', rank: 'periode', maStart: 1400.0, maEnd: 1200.0 },
  { name: 'Calymmien', rank: 'periode', maStart: 1600.0, maEnd: 1400.0 },

  // Ère Paléoprotérozoïque (2500 → 1600)
  { name: 'Paléoprotérozoïque', rank: 'ere', maStart: 2500.0, maEnd: 1600.0 },
  { name: 'Stathérien', rank: 'periode', maStart: 1800.0, maEnd: 1600.0 },
  { name: 'Orosirien', rank: 'periode', maStart: 2050.0, maEnd: 1800.0 },
  { name: 'Rhyacien', rank: 'periode', maStart: 2300.0, maEnd: 2050.0 },
  { name: 'Sidérien', rank: 'periode', maStart: 2500.0, maEnd: 2300.0 },

  // ═══════════════════════ ÉON ARCHÉEN (4000 → 2500) ═══════════════════════
  { name: 'Archéen', rank: 'eon', maStart: 4000.0, maEnd: 2500.0 },
  { name: 'Néoarchéen', rank: 'ere', maStart: 2800.0, maEnd: 2500.0 },
  { name: 'Mésoarchéen', rank: 'ere', maStart: 3200.0, maEnd: 2800.0 },
  { name: 'Paléoarchéen', rank: 'ere', maStart: 3600.0, maEnd: 3200.0 },
  { name: 'Éoarchéen', rank: 'ere', maStart: 4000.0, maEnd: 3600.0 },

  // ═══════════════════════ ÉON HADÉEN (4567 → 4000) ═══════════════════════
  // Informel : aucune subdivision officielle ratifiée par l'ICS.
  { name: 'Hadéen', rank: 'eon', maStart: 4567.0, maEnd: 4000.0 },
]

/** Nombre d'unités embarquées — garde anti-référence-partielle (invariant AC1). */
export const GEO_UNIT_COUNT = GEO_TIMESCALE.length
