// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * JOIN client (Map-based) entre les flux territoire dénormalisés.
 *
 * Pourquoi côté client (audit `04` §4.3) : les routes `/api/territoires/*` retournent
 * des slices indépendants (synthese, pheno, taxonomie, statuts) volontairement
 * dénormalisées pour rester cacheables séparément et minimiser la taille de chaque
 * payload. Le JOIN final (`(insee, cd_ref)` pour communeData ; `cd_ref` pour speciesData)
 * se fait ici, en mémoire, via des `Map` indexées — coût O(N) par flux, exécuté une seule
 * fois au chargement d'une page territoire et conservé dans le store Zustand pour les
 * filtres dérivés (toggle Nivo, multi-sélection, comparaison côte-à-côte).
 *
 * Synonymes TaxRef : `joinSpeciesData` résout les `cd_nom` (synonymes) vers `cd_ref`
 * (taxon valide) via la map `cdNomToCdRef` construite depuis `taxonomieData`.
 */

import type {
  SyntheseInsee,
  PhenoMoisInsee,
  Taxonomie,
  ListeRouge,
  Statut,
} from '../types'
import { especeKeyFeed } from '@/lib/especeComptable'
import { ligneLrRetenue, type RegionRef } from '@/lib/especeStatuts'
import { cleListeLr } from '@/lib/statutsNomenclature'
import { estPatrimoniale, type DefinitionPatrimoniale } from '@/lib/patrimoniale'
import { hasProtectionStatut } from '@/lib/statutProtection'
import type { EspeceStatutBdc } from '@/types/fiche-espece'

export interface CommuneData {
  insee: string
  nom?: string
  observations: SyntheseInsee[]
  phenologie: PhenoMoisInsee[]
  totalObs: number
  totalEsp: number
}

export interface SpeciesData {
  cdRef: string
  nomValide: string
  nomComplet: string
  nomVern: string
  groupe: string
  group2: string
  regne: string
  phylum: string
  classe: string
  ordre: string
  famille: string
  listeRouge?: ListeRouge
  /**
   * La ligne Liste rouge retenue POUR CHAQUE LISTE, indexée par `cleListeLr` (`'LRN|TERFXFR'`)
   * (story `backlog-liste-patrimoniale-colonnes-lr`, AC1). Lue par les colonnes de Listes rouges
   * du tableau patrimonial, à l'écran et à l'export : une lecture par liste, JAMAIS un verdict.
   * Le verdict reste `listeRouge`. Calculée pour toutes les listes présentes, pas seulement
   * celles qu'une stat affiche : le store ne dépend d'aucun réglage de stat.
   */
  lrParListe: Readonly<Record<string, ListeRouge>>
  statuts: Statut[]
  /**
   * L'espèce est-elle patrimoniale selon la définition de l'instance ? Tranché UNE fois, ici,
   * avec la Liste rouge retenue et la protection (story
   * `backlog-patrimoniale-definition-instance`, AC4) : la liste patrimoniale à l'écran et son
   * export le LISENT, ils ne le recalculent pas. Ils ne peuvent donc pas diverger.
   */
  patrimoniale: boolean
  observations: SyntheseInsee[]
  phenologie?: PhenoMoisInsee[]
}

/**
 * Joint synthese + pheno par INSEE → `Map<insee, CommuneData>` avec `totalObs` et
 * `totalEsp` agrégés (espèces distinctes via `Set<cdRef>`).
 */
export function joinCommuneData(
  syntheseData: SyntheseInsee[],
  phenoData: PhenoMoisInsee[]
): Map<string, CommuneData> {
  const communeMap = new Map<string, CommuneData>()
  
  // Grouper les observations par INSEE pour calculer le nombre d'espèces
  const inseeSpeciesMap = new Map<string, Set<string>>()
  
  // Initialiser avec les données de synthèse
  syntheseData.forEach((obs, index) => {
    const insee = String(obs['Insee (Synthese!Insee)']) // Force la conversion en string
    // [20-2 / ADR-20-04 · backlog-comptage-especes-rangs-supra] Dénombrement d'espèces :
    // repli sous-espèce → espèce parente, et `null` (taxon au genre/famille) EXCLU du
    // comptage. `especeKeyFeed` porte les trois états — dont le repli gracieux quand le
    // feed ne porte pas la colonne (anciens flux).
    const cdRef = especeKeyFeed(obs)
    
    if (index < 5) {
      }
    
    if (!communeMap.has(insee)) {
      communeMap.set(insee, {
        insee,
        observations: [],
        phenologie: [],
        totalObs: 0,
        totalEsp: 0
      })
    }
    
    if (!inseeSpeciesMap.has(insee)) {
      inseeSpeciesMap.set(insee, new Set())
    }
    
    const commune = communeMap.get(insee)!
    commune.observations.push(obs)
    commune.totalObs += obs['Nb Obs']
    // ⚠️ `totalObs` a DÉJÀ été accumulé au-dessus : un taxon au genre garde ses
    // observations (D4/AC4), il ne compte simplement pas comme espèce.
    if (cdRef !== null) inseeSpeciesMap.get(insee)!.add(cdRef)
  })
  
  // Calculer le nombre d'espèces par commune
  inseeSpeciesMap.forEach((species, insee) => {
    const commune = communeMap.get(insee)
    if (commune) {
      commune.totalEsp = species.size
    }
  })
  
  // Ajouter les données phénologiques
  phenoData.forEach(pheno => {
    const insee = String(pheno['Insee (Pheno!Mois!Insee)']) // Force la conversion en string
    const commune = communeMap.get(insee)
    
    if (commune) {
      commune.phenologie.push(pheno)
    }
  })
  
  return communeMap
}

/** Ligne de la route territoire → statut BDC, la forme que lit la sélection partagée. */
function versStatutBdc(lr: ListeRouge): EspeceStatutBdc {
  const cdType = lr['CD TYPE STATUT (lists!rouges)']
  const regroupement = lr['REGROUPEMENT TYPE (lists!rouges)']
  // Repli pour une réponse antérieure à la projection (cache CDN, source legacy, CSV) : sans ces
  // deux colonnes `isLR` rejetterait toute ligne et plus aucun badge ne s'afficherait, sans erreur.
  const regroupementRepli =
    cdType === undefined && regroupement === undefined && /liste\s+rouge/i.test(lr['Lb Type Statut'] ?? '')
      ? 'liste rouge'
      : null
  return {
    cd_type_statut: cdType ?? '',
    code_statut: lr['Code Statut'] ?? '',
    label_statut: lr['Label Statut'] ?? '',
    cd_sig: lr['Lb Adm Tr'] ?? null,
    lb_type_statut: lr['Lb Type Statut'] ?? '',
    regroupement_type: regroupement ?? regroupementRepli,
    cd_doc: lr['CD DOC (lists!rouges)'] ?? null,
  }
}

/**
 * Joint synthese + taxonomie + listes rouges + statuts par `cd_ref` →
 * `Map<cdRef, SpeciesData>`. Résout les synonymes TaxRef (cd_nom → cd_ref) avant
 * d'attacher la liste rouge ; les statuts BDC sont filtrés par cd_ref directement.
 *
 * ⚠️ **`regionRef` et `listePreferee` sont exigés à chaque appel** (story
 * `backlog-lr-territoire-verdict-partage`, AC3) : la région de référence du tenant et sa
 * Liste rouge préférée, déjà gatée par `gateListePreferee`. Un appel qui passerait `[]` et
 * `null` par commodité ne casserait rien et ferait diverger la page de sa fiche, en silence :
 * garde statique `statutsPreferenceCablage.test.ts` (7 arguments).
 *
 * ⚠️ **`definitionPatrimoniale` aussi** (story `backlog-patrimoniale-definition-instance`) : la
 * définition RÉSOLUE de l'instance (`statutsConfig.patrimoniale`), jamais le défaut en dur.
 */
export function joinSpeciesData(
  syntheseData: SyntheseInsee[],
  taxonomieData: Taxonomie[],
  listesRougesData: ListeRouge[],
  statutsData: Statut[],
  regionRef: RegionRef,
  listePreferee: string | null,
  definitionPatrimoniale: DefinitionPatrimoniale
): Map<string, SpeciesData> {
  const speciesMap = new Map<string, SpeciesData>()
  const taxonomieMap = new Map<string, Taxonomie>()
  
  // Construire cdNomToCdRef depuis taxonomieData pour résoudre les synonymes (cdNom → cdRef)
  const cdNomToCdRef = new Map<string, string>()
  taxonomieData.forEach((tax) => {
    const cdRef = tax['CD REF (taxonomie)']
    cdNomToCdRef.set(tax['Cd Nom'], cdRef)
    taxonomieMap.set(cdRef, tax)
  })

  // INV-007 (énoncé canonique: docs/invariants/README.md)
  // @invariant:INV-007
  // ⛔ **La Liste rouge d'une espèce se CHOISIT par la règle partagée, jamais par l'ordre
  // d'arrivée.** Ce bloc faisait `Map.set` sur chaque ligne LR du taxon (mondiale, européenne,
  // nationale, régionales) : la DERNIÈRE lue gagnait, et la route n'a pas d'`ORDER BY` (elle ne
  // doit pas en avoir). Le badge suivait donc le plan PostgreSQL : mesuré sur Cap Biodiversité le
  // 2026-10-07, 309 taxons sur 2 607 affichaient un autre code que leur fiche, `LC → CR` 18 fois,
  // et le Butor étoilé changeait de badge d'une page à l'autre. On regroupe donc TOUTES les
  // lignes du taxon (synonymes résolus vers le `cd_ref`), puis `ligneLrRetenue` — la boucle de
  // `classifyStatuts` — désigne la ligne d'origine : préférence du tenant, portée, gravité,
  // départage stable.
  const lignesLrParCdRef = new Map<string, { bdc: EspeceStatutBdc; ligne: ListeRouge }[]>()
  listesRougesData.forEach((lr) => {
    const cdNomLr = lr['CD NOM (lists!rouges)']
    const cdRefLr = cdNomToCdRef.get(cdNomLr) ?? cdNomLr
    const groupe = lignesLrParCdRef.get(cdRefLr)
    const entree = { bdc: versStatutBdc(lr), ligne: lr }
    if (groupe) groupe.push(entree)
    else lignesLrParCdRef.set(cdRefLr, [entree])
  })
  const listeRougeRetenue = (cdRef: string): ListeRouge | undefined => {
    const groupe = lignesLrParCdRef.get(cdRef)
    if (!groupe) return undefined
    const bdc = groupe.map((g) => g.bdc)
    const retenue = ligneLrRetenue(bdc, regionRef, listePreferee)
    return retenue === null ? undefined : groupe[bdc.indexOf(retenue)].ligne
  }
  // INV-007 (énoncé canonique: docs/invariants/README.md)
  // @invariant:INV-007
  // Colonnes de Listes rouges (story `backlog-liste-patrimoniale-colonnes-lr`, AC1) : une ligne
  // PAR LISTE. Une liste peut porter plusieurs lignes pour une espèce (le Butor : `LRN TERFXFR
  // VU` et `LRN TERFXFR NA`) ; le choix entre elles passe par la MÊME règle, appliquée aux seules
  // lignes de la liste (précédent : `lrParPorteeFromBdcRows`). Jamais « la première » ni « la
  // dernière ». Une ligne sans `cd_type_statut` (réponse legacy, clé `'|SIG'`) n'a pas de liste
  // nommable : elle sert le verdict, pas une colonne.
  const lrParListe = (cdRef: string): Readonly<Record<string, ListeRouge>> => {
    const groupe = lignesLrParCdRef.get(cdRef)
    if (!groupe) return {}
    const parCle = new Map<string, { bdc: EspeceStatutBdc; ligne: ListeRouge }[]>()
    for (const g of groupe) {
      if (g.bdc.cd_type_statut.trim() === '') continue
      const cle = cleListeLr(g.bdc)
      const liste = parCle.get(cle)
      if (liste) liste.push(g)
      else parCle.set(cle, [g])
    }
    const out: Record<string, ListeRouge> = {}
    for (const [cle, lignes] of parCle) {
      const bdc = lignes.map((g) => g.bdc)
      const retenue = ligneLrRetenue(bdc, regionRef, listePreferee)
      if (retenue !== null) out[cle] = lignes[bdc.indexOf(retenue)].ligne
    }
    return out
  }
  
  // Joindre les données
  syntheseData.forEach(obs => {
    const cdRef = obs['Cd Ref']
    const taxonomie = taxonomieMap.get(cdRef)
    
    if (taxonomie) {
      if (!speciesMap.has(cdRef)) {
        // Utiliser CD REF pour filtrer les statuts aussi
        const statuts = statutsData.filter(s => s['CD NOM (statuts)'] === cdRef)
        // Liste rouge retenue par la règle partagée (cf. INV-007 ci-dessus).
        const listeRouge = listeRougeRetenue(cdRef)
        
        speciesMap.set(cdRef, {
          cdRef,
          nomValide: taxonomie['Nom Valide'],
          nomComplet: taxonomie['Nom Complet'],
          nomVern: taxonomie['Nom Vern'],
          groupe: taxonomie['Group1 Inpn'],
          group2: taxonomie['Group2 Inpn'],
          regne: taxonomie['Regne'],
          phylum: taxonomie['Phylum'] || '',
          classe: taxonomie['Classe'] || '',
          ordre: taxonomie['Ordre'],
          famille: taxonomie['Famille'],
          listeRouge,
          lrParListe: lrParListe(cdRef),
          statuts,
          // Protégée = regroupement `Protection` (PN/PR), définition partagée (story 20-5).
          patrimoniale: estPatrimoniale(
            { lrCode: listeRouge?.['Code Statut'], protegee: hasProtectionStatut(statuts) },
            definitionPatrimoniale
          ),
          observations: []
        })
      }
      
      const species = speciesMap.get(cdRef)!
      species.observations.push(obs)
    }
  })
  
  return speciesMap
}

/**
 * Répartition des espèces par catégorie de Liste rouge — **un verdict par espèce**, celui que
 * `joinSpeciesData` a retenu (story `backlog-lr-territoire-verdict-partage`, AC6). Sert la
 * signalétique PDF A3.
 *
 * ⚠️ **Jamais depuis les lignes brutes de `/api/territoires/statuts`** : une espèce y porte une
 * ligne par Liste rouge (mondiale, européenne, nationale, régionales), et la signalétique la
 * comptait sous CHACUN de ses codes, toutes listes confondues. Le Butor étoilé de Cap
 * Biodiversité y valait un `CR`, un `VU`, un `NA` et un `LC`.
 *
 * @param cdRefs - restreint aux espèces d'une zone. Sur la page de comparaison, `speciesData`
 *   réunit les deux zones comparées ; sans liste, toutes les espèces comptent.
 */
export function repartitionListeRougeParCategorie(
  speciesData: Map<string, SpeciesData>,
  cdRefs?: Iterable<string>
): Array<{ categorie: string; nbEspeces: number }> {
  const parCategorie = new Map<string, number>()
  const especes = cdRefs
    ? [...new Set(cdRefs)].map((cdRef) => speciesData.get(cdRef))
    : [...speciesData.values()]
  for (const espece of especes) {
    const categorie = espece?.listeRouge?.['Code Statut']
    if (!categorie) continue
    parCategorie.set(categorie, (parCategorie.get(categorie) ?? 0) + 1)
  }
  return [...parCategorie.entries()]
    .map(([categorie, nbEspeces]) => ({ categorie, nbEspeces }))
    .sort((a, b) => b.nbEspeces - a.nbEspeces)
}

/**
 * [20-3 / ADR-20-04] Construit la map « espèce repliée (`cd_ref_sp`) → cd_ref
 * REPRÉSENTATIF » consommée par les affichages « une entrée par espèce »
 * (`TopEspecesBar`, `SwarmplotEspeces`, `TreeTaxonomique`). Centralisé ici (à côté
 * de `joinSpeciesData`, source unique du grain espèce client) pour éviter 3 replis
 * divergents : les 3 surfaces doivent afficher le MÊME nom pour la même espèce.
 *
 * Pourquoi un représentant et pas `speciesData.get(cd_ref_sp)` direct : `speciesData`
 * est indexée par cd_ref OBSERVÉ ; l'espèce parente n'a d'entrée QUE si elle a été
 * elle-même observée. On choisit donc un cd_ref observé qui porte toujours la
 * taxonomie (même famille que l'espèce — une SSES partage la famille de son espèce).
 *
 * Règles :
 * - Ignore toute observation dont `obs['Cd Ref']` n'a pas d'entrée dans `speciesData`
 *   (garantit que le représentant porte la taxonomie).
 * - `sp = obs['Cd Ref Sp'] ?? obs['Cd Ref']` (repli gracieux : sans la colonne, le
 *   comportement est l'identité = comportement pré-20-3).
 * - Préférence : si un cd_ref observé est ÉGAL à `sp` (l'espèce elle-même), il gagne
 *   (label binôme propre) ; sinon on garde le premier cd_ref observé rencontré.
 *
 * @returns `Map<cd_ref_sp, cd_ref_représentatif>` — un représentant distinct par
 *   espèce repliée (les représentants sont distincts entre espèces car le `cd_ref_sp`
 *   d'un cd_ref observé est fixe : jointure 1:1 dans la VM).
 */
export function buildSpeciesRepresentatives(
  observations: SyntheseInsee[],
  speciesData: Map<string, SpeciesData>
): Map<string, string> {
  const representatives = new Map<string, string>()
  observations.forEach(obs => {
    const cdRef = obs['Cd Ref']
    if (!speciesData.has(cdRef)) return
    const sp = especeKeyFeed(obs)
    if (sp === null) return // non-espèce : aucun représentant d'espèce à désigner
    // Premier rencontré OU l'espèce elle-même (cdRef === sp) qui écrase toute SSES.
    if (!representatives.has(sp) || cdRef === sp) {
      representatives.set(sp, cdRef)
    }
  })
  return representatives
}

/** Agrège espèces et observations par `groupe` (Group1 INPN). */
export function getGroupeStats(speciesData: Map<string, SpeciesData>) {
  const groupeStats = new Map<string, { especes: number, observations: number }>()
  
  speciesData.forEach(species => {
    const groupe = species.groupe
    const totalObs = species.observations.reduce((sum, obs) => sum + obs['Nb Obs'], 0)
    
    if (!groupeStats.has(groupe)) {
      groupeStats.set(groupe, { especes: 0, observations: 0 })
    }
    
    const stats = groupeStats.get(groupe)!
    stats.especes += 1
    stats.observations += totalObs
  })
  
  return groupeStats
}

/**
 * Agrège les observations par mois (1-12). Si `insee` est fourni, filtre sur
 * cette commune ; sinon agrège sur l'ensemble du territoire.
 */
export function getMonthlyStats(communeData: Map<string, CommuneData>, insee?: string) {
  const monthlyStats = new Map<number, number>()
  
  // Initialiser tous les mois
  for (let i = 1; i <= 12; i++) {
    monthlyStats.set(i, 0)
  }
  
  const sourceData = insee 
    ? [communeData.get(insee)].filter(Boolean) 
    : Array.from(communeData.values())
  
  sourceData.forEach(commune => {
    commune?.phenologie.forEach(pheno => {
      const current = monthlyStats.get(pheno['Mois Obs']) || 0
      monthlyStats.set(pheno['Mois Obs'], current + pheno['Nb Donnees'])
    })
  })
  
  return monthlyStats
} 
