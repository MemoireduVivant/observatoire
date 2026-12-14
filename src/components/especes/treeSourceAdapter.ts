// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Adapter Story 10-7 (AD3 / A.9) — convertit le catalogue d'espèces global
 * (`EspeceCatalogue[]`, ~9 543 lignes) en `TreeSource` consommable par
 * `TreeTaxonomique` en **mode espèce**.
 *
 * Frontière (AD3) : `TreeTaxonomique` n'est PAS forké — il accepte une source
 * injectée. Cet adapter est la seule pièce qui connaît la forme du catalogue ;
 * le composant reste agnostique. Fonction **pure**, testable hors React.
 *
 * Produit quatre structures (clé = `String(cd_ref)`) :
 *  - `speciesData` : taxonomie par cd_ref (alimente `buildTaxoTree`).
 *  - `observedCdRefs` : **catalogue complet** (C1 — l'arbre n'est jamais réduit
 *    par un chip ; le drill-down est la navigation).
 *  - `cdRefByNode` : **re-keyé 23-1** `${rang}:${lbNom}` → cd_ref TaxRef du nœud supra
 *    (porté par `buildTaxoTree` sur chaque nœud → card mise en avant taxon en 10-8).
 *    Premier cd_ref rencontré conservé (déterministe : la VM catalogue fige MIN(cd_ref)
 *    par nom de rang, spike 10-1 → pas d'ambiguïté).
 *  - `groupeParNoeud` (story `backlog-arbre-couleurs-2`, D2-6) : même clé, valeur = le
 *    `group2_inpn` commun à TOUTES les espèces du nœud, absente s'il y en a plusieurs.
 */
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { TaxoSpecies, HierarchySource } from '@/components/dashboards/representations/types'

/**
 * Mapping rang supra → colonnes catalogue. Aligné sur la hiérarchie `buildTaxoTree`
 * (règne … famille) et sur `LEVEL_TO_RANG` du composant. Story 23-1 : la clé
 * `cdRefByNode` est bâtie `${rang}:${nom}` (monnaie du socle), plus `${level}:${nom}`.
 */
const RANG_LEVELS: ReadonlyArray<{
  rang: TaxonRangSupra
  nameCol: keyof EspeceCatalogue
  cdRefCol: keyof EspeceCatalogue
}> = [
  { rang: 'regne', nameCol: 'regne', cdRefCol: 'cd_ref_regne' },
  { rang: 'phylum', nameCol: 'phylum', cdRefCol: 'cd_ref_phylum' },
  { rang: 'classe', nameCol: 'classe', cdRefCol: 'cd_ref_classe' },
  { rang: 'ordre', nameCol: 'ordre', cdRefCol: 'cd_ref_ordre' },
  { rang: 'famille', nameCol: 'famille', cdRefCol: 'cd_ref_famille' },
]

export function buildTreeSource(catalogue: EspeceCatalogue[]): HierarchySource {
  const speciesData = new Map<string, TaxoSpecies>()
  const observedCdRefs = new Set<string>()
  const cdRefByNode = new Map<string, number>()
  // `null` = le nœud mêle plusieurs groupes (ou une espèce sans groupe) : il n'en porte aucun.
  const groupes = new Map<string, string | null>()

  for (const e of catalogue) {
    const key = String(e.cd_ref)
    observedCdRefs.add(key)
    speciesData.set(key, {
      regne: e.regne,
      phylum: e.phylum,
      classe: e.classe,
      ordre: e.ordre,
      famille: e.famille,
      // Repli SSES→espèce (ADR-20-04) : clé de dédup du comptage d'espèces.
      // ⚠️ Reporté TEL QUEL (backlog-comptage-especes-rangs-supra) : le `?? e.cd_ref`
      // d'origine transformait `null` (taxon au genre/famille) en espèce comptable, et
      // c'est précisément par là que « Chiroptera » se retrouvait FEUILLE de l'arbre des
      // espèces. `undefined` (VM du tenant sans la colonne) continue de replier
      // gracieusement, côté `buildTaxoTree`.
      // `observedCdRefs` reste le set COMPLET des cd_ref (appartenance ≠ comptage).
      cdRefSp: e.cd_ref_sp,
    })

    for (const { rang, nameCol, cdRefCol } of RANG_LEVELS) {
      const name = e[nameCol] as string | null
      const cdRef = e[cdRefCol] as number | null
      // Nom vide / cd_ref absent → pas d'entrée (le nœud retombe sur le bucket
      // 'Inconnu' côté buildTaxoTree, cd_ref null → card sans bouton fiche).
      if (name && cdRef != null) {
        // Story 23-1 — clé re-keyée `${rang}:${nom}` (monnaie du socle) ; `buildTaxoTree`
        // (`cdRefOf`) traduit `level → rang` avant lookup. Le `${level}:${nom}` interne
        // @nivo (focus/couleur/marquage) est inchangé (audit §D-1).
        const k = `${rang}:${name}`
        if (!cdRefByNode.has(k)) cdRefByNode.set(k, cdRef)
      }
      if (name) {
        const k = `${rang}:${name}`
        const groupe = e.group2_inpn || null
        groupes.set(k, groupes.has(k) && groupes.get(k) !== groupe ? null : groupe)
      }
    }
  }

  const groupeParNoeud = new Map<string, string>()
  groupes.forEach((g, k) => {
    if (g) groupeParNoeud.set(k, g)
  })

  return { speciesData, observedCdRefs, cdRefByNode, groupeParNoeud }
}
