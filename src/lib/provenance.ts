// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * LA PROVENANCE DES CHIFFRES (story `backlog-instances-gbif-5a-bloc-provenance`, cadrage D8/D10).
 *
 * Une ligne, lisible sans clic sous chaque bandeau de chiffres de tête : la source, la date
 * d'extraction, le référentiel taxonomique, le périmètre nommé, et le nombre de taxons qui n'ont
 * pas pu être rattachés à TaxRef. « La provenance est un élément d'interface, pas une mention
 * légale » (D10).
 *
 * ## Noyau PUR, sans `pool`
 *
 * Les consommateurs sont des Client Components (`ProvenanceLigne`, les six surfaces de tête).
 * Même partition que `attributionGeo.ts` (et que `sectionsConfig.ts`, retiré avec sa clé par la
 * story `backlog-sommaire-11a`).
 *
 * ## ⛔ Aucun défaut (D-5a-2), et c'est la doctrine d'`attributionGeo.ts`
 *
 * « Une attribution fausse est crue, là où une attribution absente est seulement absente. »
 * `source` absente ou blanche ⇒ `null` ⇒ **aucun bloc**, même si d'autres champs sont posés :
 * « extraction du 22 septembre 2026 » sans dire de quoi est pire que rien. Chaque autre champ
 * absent, blanc ou mal formé **disparaît seul** : on n'écrit jamais « référentiel : inconnu »,
 * et un champ fautif n'emporte jamais les autres.
 *
 * ⚠️ Cette tolérance champ par champ n'est pas une coquetterie : la clé est écrite par
 * l'opérateur, en SQL, au provisionnement (D-5a-4). **Aucun Zod ne voit passer la valeur
 * stockée.** Ce résolveur est la seule défense.
 *
 * ⛔ Ne jamais faire retomber `source` sur `seo.data_provider` : ce dernier a un défaut
 * (`'GeoNature'`), on ne pourrait donc plus distinguer « le tenant a déclaré sa source » de
 * « personne n'a rien réglé ».
 *
 * ## ⛔ Le qualificatif n'est JAMAIS déduit (D-5a-3)
 *
 * « Périmètre de règnes libre ⇒ écrire “tous règnes” » est la faute naturelle, et elle afficherait
 * « 241 espèces, tous règnes » sur un atlas d'amphibiens et de reptiles, dont le bornage est fait
 * à l'import. Seul l'opérateur sait le dire : le qualificatif est **déclaré**. Aucun module de
 * périmètre n'est importé ici, et une garde statique l'interdit (`provenanceCablage.test.ts`).
 *
 * ## ⚠️ `0` est une valeur légale
 *
 * `taxons_non_apparies: 0` s'affiche (« 0 taxon non rattaché à TaxRef »). Tester
 * `typeof n === 'number'`, jamais la vérité de `n` : un `if (n)` masquerait un zéro déclaré, et
 * D8 interdit d'améliorer ce chiffre, y compris en le cachant.
 */

/** Forme **STOCKÉE** en base (`admin_config['provenance']`). Tous les champs sont optionnels. */
export interface ProvenanceStockee {
  source?: string
  /** Date ISO `YYYY-MM-DD`, sans heure. */
  extraction_le?: string
  referentiel?: string
  perimetre?: string
  /** Accolé à chaque compteur d'espèces. ⛔ Déclaré, jamais déduit (D-5a-3). */
  qualificatif_especes?: string
  /** Entier ≥ 0, déclaré depuis la sortie de la garde G3 de l'import. */
  taxons_non_apparies?: number
  /** Entier ≥ 0, optionnel : permet d'afficher le taux de rattachement. */
  taxons_apparies?: number
}

/** Forme **RÉSOLUE** : `source` est garantie, tout autre champ absent est une absence réelle. */
export interface Provenance {
  source: string
  extractionLe?: string
  referentiel?: string
  perimetre?: string
  qualificatifEspeces?: string
  taxonsNonApparies?: number
  taxonsApparies?: number
}

const MOIS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const

// Mêmes bornes que `provenanceSchema` (`src/lib/adminSchemas.ts`) : ce schéma ne voit jamais la
// valeur réelle (écriture par `psql`, D-5a-4), mais un champ qui les dépasserait serait de toute
// façon refusé par un écran qui écrirait *avec* Zod. Un champ trop long est donc traité comme
// mal formé et disparaît SEUL (D-5a-2), au lieu de traverser sans borne jusqu'au rendu — les
// surfaces (`KpiCards`, `HomePageClient`…) n'ont aucune troncature CSS sur ce texte.
function texte(v: unknown, maxLen: number): string | undefined {
  if (typeof v !== 'string') return undefined
  const t = v.trim()
  if (!t || t.length > maxLen) return undefined
  return t
}

function entierPositif(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined
}

function joursDansMois(annee: number, mois: number): number {
  if (mois === 2) {
    const bissextile = (annee % 4 === 0 && annee % 100 !== 0) || annee % 400 === 0
    return bissextile ? 29 : 28
  }
  return [4, 6, 9, 11].includes(mois) ? 30 : 31
}

/** Découpe une date ISO stricte `YYYY-MM-DD`, ou `null` si elle n'existe pas au calendrier. */
function decouperIso(v: unknown): { annee: number; mois: number; jour: number } | null {
  if (typeof v !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim())
  if (!m) return null
  const annee = Number(m[1])
  const mois = Number(m[2])
  const jour = Number(m[3])
  if (mois < 1 || mois > 12) return null
  if (jour < 1 || jour > joursDansMois(annee, mois)) return null
  return { annee, mois, jour }
}

/**
 * La date d'extraction en français long (« 22 septembre 2026 », « 1er janvier 2026 »).
 *
 * ⛔ **La chaîne est DÉCOUPÉE, jamais passée à `Date`** (AC5) : `new Date('2026-09-22')` est
 * interprété en UTC minuit, donc « 21 septembre » à l'ouest de Greenwich. La date d'une
 * extraction est une date civile, pas un instant : elle n'a pas de fuseau.
 */
export function formatExtraction(iso: string): string | null {
  const d = decouperIso(iso)
  if (!d) return null
  const jour = d.jour === 1 ? '1er' : String(d.jour)
  return `${jour} ${MOIS[d.mois - 1]} ${d.annee}`
}

/**
 * La provenance RÉSOLUE, ou `null` s'il n'y a rien à afficher.
 *
 * ⛔ Aucun défaut : `null` quand `source` manque, quels que soient les autres champs (AC3).
 * Chaque autre champ est validé **seul** (AC4).
 */
export function resolveProvenance(stored: unknown): Provenance | null {
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return null
  const s = stored as Record<string, unknown>
  const source = texte(s.source, 500)
  if (!source) return null

  const out: Provenance = { source }
  const extraction = decouperIso(s.extraction_le) ? (s.extraction_le as string).trim() : undefined
  if (extraction) out.extractionLe = extraction
  const referentiel = texte(s.referentiel, 200)
  if (referentiel) out.referentiel = referentiel
  const perimetre = texte(s.perimetre, 500)
  if (perimetre) out.perimetre = perimetre
  const qualificatif = texte(s.qualificatif_especes, 100)
  if (qualificatif) out.qualificatifEspeces = qualificatif
  const nonApparies = entierPositif(s.taxons_non_apparies)
  if (nonApparies !== undefined) out.taxonsNonApparies = nonApparies
  const apparies = entierPositif(s.taxons_apparies)
  if (apparies !== undefined) out.taxonsApparies = apparies
  return out
}

const TAUX = new Intl.NumberFormat('fr-FR', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

/**
 * Les segments de la ligne, **dans l'ordre**, jamais une chaîne pré-jointe : c'est le composant
 * qui pose les séparateurs, donc aucun segment ne peut commencer par « · » (AC13).
 *
 * Libellé en langage produit : « non rattachés à TaxRef », jamais « non appariés » (notre jargon).
 * Le taux n'est publié que si le dénominateur est connu et non nul (D8 : un taux assumé, jamais
 * un taux inventé).
 *
 * ⚠️ Le qualificatif n'y figure PAS par défaut : il vit à côté des compteurs d'espèces
 * (`libelleEspeces`), sauf option `avecQualificatif` (surface à hauteur fixe, ci-dessous).
 */
export function formatLigneProvenance(
  p: Provenance,
  options: { avecQualificatif?: boolean } = {},
): string[] {
  const segments: string[] = []
  // Seul cas où le qualificatif entre dans la ligne : une surface dont les cellules sont à
  // hauteur FIXE (ligne 2 de l'en-tête étroit des accueils, `AxeBanner`, `h-11`) et ne peuvent
  // pas porter une seconde ligne sous « Espèces ». La ligne de provenance est alors cette
  // seconde ligne (D-5a-5 : « dans le `sublabel` ou dans une seconde ligne, selon la surface »),
  // rendue dans le tiroir de l'accueil depuis `backlog-mobile-1-accueils-deux-cadres` (D10).
  if (options.avecQualificatif && p.qualificatifEspeces) {
    segments.push(`Espèces comptées : ${p.qualificatifEspeces}`)
  }
  segments.push(`Source : ${p.source}`)
  if (p.extractionLe) {
    const date = formatExtraction(p.extractionLe)
    if (date) segments.push(`extraction du ${date}`)
  }
  if (p.referentiel) segments.push(p.referentiel)
  if (p.perimetre) segments.push(`périmètre : ${p.perimetre}`)
  if (typeof p.taxonsNonApparies === 'number') {
    const n = p.taxonsNonApparies
    // Français : 0 et 1 sont au singulier.
    const nom = n < 2 ? 'taxon non rattaché' : 'taxons non rattachés'
    let segment = `${n.toLocaleString('fr-FR')} ${nom} à TaxRef`
    if (typeof p.taxonsApparies === 'number') {
      const total = p.taxonsApparies + n
      if (total > 0) {
        const ratio = p.taxonsApparies / total
        // ⛔ Un taux affiché ne dit jamais « 100,0 % rattachés » alors que la ligne admet, dans
        // le même souffle, n ≥ 1 taxon non rattaché (D8 : « un taux assumé, jamais inventé »).
        // L'arrondi à une décimale ferait mentir un ratio de 0,99999 (1 non rattaché sur 100 000).
        const ratioAffiche = n > 0 ? Math.min(ratio, 0.999) : ratio
        segment += ` (${TAUX.format(ratioAffiche)} rattachés)`
      }
    }
    segments.push(segment)
  }
  return segments
}

/**
 * **Passage obligé de tout libellé de compteur d'espèces des surfaces de tête** (garde statique
 * `provenanceCablage.test.ts`).
 *
 * ⚠️ Le libellé ne change **jamais** : allonger « Espèces » casserait les grilles de `KpiCards`
 * (`grid-cols-2`) et de l'en-tête territoire (`min-w-[90px]`). Le qualificatif est rendu à part,
 * dans le `sublabel` ou une seconde ligne, selon la surface. Sans qualificatif, `null` : le rendu
 * est exactement celui d'avant la story (AC1).
 */
export function libelleEspeces(
  base: string,
  provenance: Provenance | null,
): { libelle: string; qualificatif: string | null } {
  return { libelle: base, qualificatif: provenance?.qualificatifEspeces ?? null }
}
