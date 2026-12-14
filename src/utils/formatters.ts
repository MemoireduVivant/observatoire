// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { TAXON_LABELS_FR } from '@/lib/taxonLabelsFr'
import { MOIS_COURTS, MOIS_LONGS } from '@/lib/moisLibelles'

// Formatage des nombres
export function formatNumber(num: number): string {
  if (num >= 1000000) {
    return (num / 1000000).toFixed(1) + 'M'
  }
  if (num >= 1000) {
    return (num / 1000).toFixed(1) + 'k'
  }
  return num.toString()
}

// Formatage des nombres complets (sans abréviation)
export function formatNumberFull(num: number): string {
  return num.toLocaleString('fr-FR')
}

/**
 * Nombre abrégé pour une étiquette ÉTROITE (seuils de la légende du choroplèthe) : entier
 * sous 1 000, puis `k` / `M` avec une décimale française au plus (`1,8k`, `90k`, `2,5M`).
 * ⚠️ Pas d'espace avant l'unité, ni `,0` : une étiquette de 5 caractères tient dans la
 * rangée de six seuils là où « 90 000 » la faisait passer à la ligne.
 */
export function formatNombreCompact(num: number): string {
  if (Math.abs(num) < 1000) return formatNumberFull(num)
  const abrege = (div: number) => {
    const q = num / div
    return Number(q.toFixed(Math.abs(q) < 100 ? 1 : 0))
  }
  let valeur = abrege(1000)
  let unite = 'k'
  // 999 960 arrondi à l'unité donnerait « 1000k » : on passe au million.
  if (Math.abs(valeur) >= 1000) {
    valeur = abrege(1_000_000)
    unite = 'M'
  }
  return `${String(valeur).replace('.', ',')}${unite}`
}

/** Espace fine insécable (U+202F), celle que `toLocaleString('fr-FR')` met entre les milliers. */
const ESPACE_FINE = String.fromCharCode(0x202f)

/** Un chiffre pour une colonne étroite (`court`) et sa forme entière, pour l'oreille (`exact`). */
export type ChiffreAffiche = { court: string; exact: string }

/**
 * Chiffre du bandeau latéral et du menu plein écran (D-S26, `backlog-bandeau-2`) : exact sous
 * 10 000, puis `12,3 k`, `128 k`, `1,2 M`. Toujours arrondi à l'INFÉRIEUR : un chiffre du
 * bandeau ne se gonfle jamais (99 999 rend `99,9 k`, jamais `100 k`).
 * ⚠️ Ni `formatNombreCompact` (seuil à 1 000, arrondi au plus proche, pas d'espace : contrat de
 * la légende du choroplèthe), ni `Intl.NumberFormat` compact (rend `9,5 k` pour 9 555, `12 k`
 * pour 12 380, et une espace U+00A0 qui varie avec l'ICU du navigateur).
 *
 * Rendu : la paire, toujours de la même façon, quel que soit le palier.
 *   <span aria-hidden="true">{court}</span><span className="sr-only">{exact}</span>
 * ⛔ Jamais `aria-label` sur un `<span>` (rôle `generic`, nom interdit par ARIA 1.2 et ignoré
 * des lecteurs d'écran). L'infobulle est une phrase composée par l'appelant à partir de `exact`.
 */
export function chiffreCourt(n: number): ChiffreAffiche {
  if (!Number.isFinite(n)) return { court: '—', exact: '—' }
  const exact = formatNumberFull(n)
  // Un négatif n'est jamais abrégé : l'arrondir à l'inférieur gonflerait sa valeur absolue.
  if (n < 10_000) return { court: exact, exact }
  // Dixièmes de l'unité, par division entière : `toFixed` arrondirait au plus proche.
  const [dixiemes, unite]: [number, 'k' | 'M'] =
    n < 100_000 ? [Math.floor(n / 100), 'k']
      : n < 1_000_000 ? [Math.floor(n / 1_000) * 10, 'k']
        : [Math.floor(n / 100_000), 'M']
  const decimale = dixiemes % 10
  const entier = formatNumberFull(Math.floor(dixiemes / 10))
  return { court: `${entier}${decimale ? `,${decimale}` : ''}${ESPACE_FINE}${unite}`, exact }
}

/**
 * Dernière observation du bandeau latéral (D-S26) : `07/26`, lue « juillet 2026 » (minuscule,
 * le nom se lit en milieu de phrase). Sans mois (fiches : l'année seule), l'année entière.
 * Le mois se LIT dans `MOIS_LONGS` : aucune table de mois ici (garde `moisLibellesCablage`).
 */
export function dateCourte(annee: number | null, mois: number | null): ChiffreAffiche {
  // `!annee` : 0 (aucune année lisible) se lit comme absent, comme la carte complète de `KpiCards`
  if (!annee) return { court: '—', exact: 'Aucune observation' }
  const nomMois = mois !== null && mois >= 1 && mois <= 12 ? MOIS_LONGS[mois - 1] : undefined
  if (!nomMois) return { court: String(annee), exact: String(annee) }
  const aa = String(annee % 100).padStart(2, '0')
  return {
    court: `${String(mois).padStart(2, '0')}/${aa}`,
    exact: `${nomMois.toLocaleLowerCase('fr-FR')} ${annee}`,
  }
}

/**
 * Période d'observation du bandeau latéral (story `backlog-bandeau-8`, D8-3) : `1998–2025`, tiret
 * demi-cadratin comme la carte d'aujourd'hui (`periodLabelFrom`), lue « de 1998 à 2025 ». Bornes
 * égales, ou une seule connue : l'année seule. Aucune borne : le tiret long de `dateCourte`.
 */
export function periodeCourte(anMin: number | null, anMax: number | null): ChiffreAffiche {
  if (anMin == null && anMax == null) return { court: '—', exact: "Pas d'observation" }
  if (anMin == null || anMax == null || anMin === anMax) {
    const annee = String(anMin ?? anMax)
    return { court: annee, exact: annee }
  }
  const [debut, fin] = anMin <= anMax ? [anMin, anMax] : [anMax, anMin]
  return { court: `${debut}–${fin}`, exact: `de ${debut} à ${fin}` }
}

// Formatage des pourcentages
export function formatPercent(value: number, total: number): string {
  const percent = (value / total) * 100
  return `${percent.toFixed(1)}%`
}

// Formatage des noms de mois
export function formatMonth(monthNumber: number): string {
  return MOIS_COURTS[monthNumber - 1] || `Mois ${monthNumber}`
}

// Formatage des noms de mois en toutes lettres (capitalisé)
export function formatMonthLong(monthNumber: number): string {
  const months = [
    'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
    'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
  ]
  return months[monthNumber - 1] || `Mois ${monthNumber}`
}

// Couleurs pour les groupes taxonomiques
export function getGroupColor(groupe: string): string {
  const colorMap: Record<string, string> = {
    'Oiseaux': '#3B82F6',
    'Mammifères': '#10B981',
    'Reptiles': '#F59E0B',
    'Amphibiens': '#8B5CF6',
    'Insectes': '#EF4444',
    'Arachnides': '#6B7280',
    'Mollusques': '#EC4899',
    'Crustacés': '#14B8A6',
    'Poissons': '#06B6D4',
    'Plantes': '#84CC16',
    'Champignons': '#A855F7',
    'Autres': '#6B7280'
  }
  
  return colorMap[groupe] || '#6B7280'
}

// Couleurs pour les statuts de conservation
export function getStatutColor(statut: string): string {
  const colorMap: Record<string, string> = {
    'Critique': '#DC2626',
    'En danger': '#EA580C',
    'Vulnérable': '#D97706',
    'Quasi menacé': '#CA8A04',
    'Préoccupation mineure': '#16A34A',
    'Données insuffisantes': '#6B7280',
    'Non applicable': '#94A3B8',
    'Non évalué': '#CBD5E1'
  }
  
  return colorMap[statut] || '#6B7280'
}

// Formatage pour les tooltips des graphiques
export function formatTooltip(value: number, label: string): string {
  return `${label}: ${formatNumber(value)}`
}

// Formatage des coordonnées géographiques
export function formatCoordinates(lng: number, lat: number): string {
  const formatCoord = (coord: number, isLat: boolean) => {
    const abs = Math.abs(coord)
    const deg = Math.floor(abs)
    const min = Math.floor((abs - deg) * 60)
    const sec = ((abs - deg) * 60 - min) * 60
    const direction = coord >= 0 ? (isLat ? 'N' : 'E') : (isLat ? 'S' : 'W')
    
    return `${deg}°${min}'${sec.toFixed(1)}"${direction}`
  }
  
  return `${formatCoord(lat, true)} ${formatCoord(lng, false)}`
}

// Truncate long text with ellipsis
export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  return text.substring(0, maxLength) + '...'
}

// Formatage des superficies
export function formatArea(area: number): string {
  if (area >= 1000000) {
    return `${(area / 1000000).toFixed(1)} km²`
  }
  return `${(area / 10000).toFixed(1)} ha`
} 

// Formatage de date au format JJ-MM-AAAA
export function formatDateDDMMYYYY(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const yyyy = date.getFullYear()
  return `${dd}-${mm}-${yyyy}`
}

// Normalisation des noms de fichiers (accents → ASCII, caractères spéciaux → tirets)
export function normalizeFilename(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

// Traduit un nom latin de rang taxonomique supra (règne → famille) en français.
// Fallback = latin inchangé si absent du mapping (jamais d'invention,
// Story 18-43). Source unique : module versionné `src/lib/taxonLabelsFr.ts`.
// ⛔ `Object.hasOwn`, jamais `TAXON_LABELS_FR[value]` nu : la valeur vient aussi de l'URL
// (`?selectedFamille=__proto__`), et un accès indexé rendrait `Object.prototype`, un objet
// qui fait planter le rendu React de la barre de filtres.
export function translateTaxonLabel(value: string): string {
  return Object.hasOwn(TAXON_LABELS_FR, value) ? TAXON_LABELS_FR[value] : value
}

// ⛔ L'ancien wrapper `translateRegne` a été RETIRÉ (story `backlog-libelles-fr-filtres-taxo`) :
// un traducteur nommé d'après UN rang a été le véhicule exact du défaut (seul le règne des
// filtres parlait français, les quatre autres rangs restaient en latin). Une surface de filtre
// affiche une valeur via `libelleValeurFiltre` (`src/lib/filterConfig.ts`), qui lit le champ
// `valeursLatines` du registre. Garde : `libellesFrFiltresTaxoCablage.test.ts` (R2).
