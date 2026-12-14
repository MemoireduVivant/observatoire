// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Nom vernaculaire affichable — nettoyage du `nom_vern` TaxRef (story
 * `backlog-titre-fiche-nom-vernaculaire`).
 *
 * ⚠️ CE QUE CE TITRE EST, ET CE QU'IL N'EST PAS (AC10) :
 *
 *   **`nomVernaculairePrincipal()` rend LE PREMIER NOM VERNACULAIRE TAXREF —
 *   pas le nom le plus courant, pas le nom « canonique », pas le nom d'usage.**
 *
 * `taxonomie.taxref.nom_vern` n'est pas *un* nom : c'est la LISTE CONCATÉNÉE de
 * tous les noms français connus du taxon (`« Citron (Le), Limon (Le), Piéride du
 * Nerprun (La) »`, 51 car., affichée intégralement en `text-4xl` avant cette story).
 * On en retient le segment 1 **par absence de meilleure règle** : il est
 * déterministe, rejouable, sans réseau, et non tenant-dépendant.
 *
 * L'ordre TaxRef a été confronté au titre Wikipédia FR sur 508 espèces
 * multi-segments (`scripts/spike_titre_fiche_ordre_et_latins.ts`, 2026-08-04) :
 * 75 % des appariés tombent sur le segment 1. **Ce chiffre ne valide rien** —
 * l'échantillon est celui des taxons que Wikipédia normalise (les oiseaux
 * répondent, les insectes se taisent) et l'arbitre préfère le terme savant.
 * Ne JAMAIS documenter cette règle comme « validée à 75 % ».
 *
 * Contre-exemples connus :
 *   - `Anas americana` → « Canard à front blanc » là où l'usage dit « Canard d'Amérique » ;
 *   - `Lucanus cervus` → « Cerf-volant (mâle) », qui ne désigne que le mâle. Aucune
 *     heuristique du « segment canonique » n'existe. La ligne « Aussi appelé : … »
 *     de `EspeceTitreCard` porte les autres noms — rien n'est perdu de la page.
 * Depuis `backlog-noms-fr-1`, ils se corrigent par une SURCHARGE ÉDITORIALE (ligne
 * `espece` du fichier `noms-fr.tsv`, validée par un humain), jamais par une règle.
 *
 * NETTOYAGE = une whitelist STRICTE d'articles postposés, rien d'autre. Retirer
 * *toute* parenthèse finale donnerait le MÊME titre à deux fiches distinctes :
 * `Phalacrocorax carbo carbo` « Grand Cormoran (Atlantique) » vs `carbo sinensis`
 * « Grand Cormoran (continental) ». 11 parenthèses non-articles mesurées.
 *
 * Fonctions PURES : aucun `pool`, aucun paramètre de surface, des imports de données et
 * de normalisation seulement — donc importables par un Client Component. Le nettoyage est
 * à l'AFFICHAGE, jamais en SQL (`especeServerData.ts` reste inchangé : la donnée brute
 * reste la donnée brute).
 *
 * ── OÙ CE NOM S'APPLIQUE (série `backlog-noms-fr`, décisions du 2026-10-21) ──────────
 * Le nom principal d'une espèce (`nomFrancaisEspece`) = la SURCHARGE ÉDITORIALE du fichier
 * `src/lib/nomsFr/noms-fr.tsv` (clé `cd_ref`), sinon le premier segment TaxRef ci-dessous.
 *   ✅ PARTOUT où l'espèce est nommée (D-N4) : la fiche et ce qui la nomme (H1, `<title>`,
 *      écran de chargement, titre de partage, cartouches PNG, capsule « Le saviez-vous »),
 *      ET les surfaces qui listent des taxons : catalogue, table d'espèces de la fiche
 *      supra, libellés et infobulles des graphiques, suggestions de recherche. Le même
 *      `cd_ref` a le même nom partout.
 *   La décision d'août qui excluait ces listes (« un visiteur qui cherche Piéride du
 *   Nerprun doit pouvoir la lire ») est LEVÉE (D-N5) : son besoin est servi autrement. Une
 *   saisie qui trouve un nom secondaire l'affiche en troisième étage, « aussi : X »
 *   (`segmentCorrespondant`, D-N6), jamais dans un graphique ni une infobulle.
 *   ❌ les EXPORTS de données gardent `nom_vern` BRUT, en place (D-N12) ; un nom français
 *      s'y ajoute en DERNIÈRE colonne, il ne remplace rien.
 */

import { SURCHARGES_ESPECES_FR } from '@/lib/nomsFr/nomsFr.genere'
import { normaliserRecherche } from '@/lib/normaliserRecherche'

/**
 * Articles postposés retirés — **whitelist fermée**. `(Le)` `(La)` `(Les)` `(L')`,
 * leurs variantes minuscules, et l'apostrophe typographique `’` en plus de la
 * droite `'`. Répartition mesurée sur une base réelle : `(La)` 722 · `(L')` 371 · `(Le)` 350
 * · `(la)` 7. Tout le reste — `(femelle)`, `(mâle)`, `(sens large)`, `(Atlantique)`,
 * `(continental)`, et jusqu'au mojibake `(mÃ¢le)` — est PRÉSERVÉ délibérément.
 */
const ARTICLE_POSTPOSE = /\s*\((?:[Ll]es|[Ll]a|[Ll]e|[Ll][’'])\)$/

/** Retire l'article postposé d'un segment déjà isolé, et le débarrasse de ses blancs. */
function nettoieSegment(segment: string): string {
  return segment.trim().replace(ARTICLE_POSTPOSE, '').trim()
}

/**
 * Segments non vides de `nom_vern`, article postposé retiré, dans l'ordre TaxRef.
 * Un segment devenu vide (`« (Le) »`, double virgule) est écarté — jamais rendu.
 *
 * ⚠️ DÉDUPLICATION APRÈS NETTOYAGE, et elle n'est pas cosmétique : c'est le
 * retrait de l'article qui FABRIQUE les doublons. `« Citron (Le), Citron »` est
 * deux entrées distinctes dans TaxRef et devenait, après nettoyage, un H1
 * « Citron » suivi d'un « Aussi appelé : Citron ». Le brut n'avait pas ce défaut
 * — la transformation le crée, c'est donc à elle de le réparer. Comparaison
 * EXACTE (casse et accents compris) : « Grelet » / « grelet » sont deux graphies
 * du patrimoine local, pas un doublon, et l'AC3 interdit d'en perdre une.
 */
function segmentsNettoyes(nomVern: string | null | undefined): string[] {
  if (nomVern === null || nomVern === undefined) return []
  const vus = new Set<string>()
  const segments: string[] = []
  for (const segment of nomVern.split(',').map(nettoieSegment)) {
    if (segment.length === 0 || vus.has(segment)) continue
    vus.add(segment)
    segments.push(segment)
  }
  return segments
}

/**
 * Le nom affiché en H1 de fiche espèce : premier segment de `nom_vern`, article
 * postposé retiré.
 *
 * `null` en sortie quand l'entrée est absente, vide, ou ne contient que des
 * articles — **l'appelant retombe alors sur le nom latin** (`lb_nom`), qui est
 * déjà le cas majoritaire du corpus (67 % des fiches n'ont aucun vernaculaire).
 */
export function nomVernaculairePrincipal(
  nomVern: string | null | undefined,
): string | null {
  return segmentsNettoyes(nomVern)[0] ?? null
}

/**
 * Les noms vernaculaires secondaires (segments 2..N), article retiré, dans
 * l'ordre TaxRef. Tableau vide quand il n'y a qu'un seul nom.
 *
 * ⚠️ CONTRAT NON NÉGOCIABLE : aucun nom vernaculaire ne disparaît de la page.
 * « Grelet », « Guersillon », « Petit Cheval du Bon Dieu » sont du patrimoine
 * naturaliste local, pas du bruit — le H1 en choisit un, cette liste porte le reste.
 */
export function nomsVernaculairesSecondaires(
  nomVern: string | null | undefined,
  cdRef?: number | null,
): string[] {
  const segments = segmentsNettoyes(nomVern)
  const surcharge = surchargeEspece(cdRef)
  // Sous surcharge, le premier segment TaxRef n'est plus le titre : il rejoint les secondaires,
  // et le nom surchargé, s'il est aussi un segment TaxRef, n'y figure pas deux fois.
  const sNorm = surcharge === null ? '' : surcharge.toLowerCase()
  return surcharge === null ? segments.slice(1) : segments.filter((s) => s.toLowerCase() !== sNorm)
}

/** La surcharge éditoriale d'une espèce (`noms-fr.tsv`), ou `null`. `Object.hasOwn` : jamais le prototype. */
function surchargeEspece(cdRef: number | null | undefined): string | null {
  if (cdRef === null || cdRef === undefined) return null
  return Object.hasOwn(SURCHARGES_ESPECES_FR, cdRef) ? SURCHARGES_ESPECES_FR[cdRef] : null
}

/**
 * LE nom français d'une espèce, sur toutes les surfaces (D-N4) : la surcharge éditoriale du
 * fichier `noms-fr.tsv`, sinon le premier segment TaxRef (`nomVernaculairePrincipal`).
 * `null` : aucun nom français, l'appelant affiche le latin.
 */
export function nomFrancaisEspece(
  cdRef: number | null | undefined,
  nomVern: string | null | undefined,
): string | null {
  return surchargeEspece(cdRef) ?? nomVernaculairePrincipal(nomVern)
}

/**
 * Le nom SECONDAIRE qu'une saisie a trouvé, pour la ligne « aussi : X » d'un champ à
 * suggestion (D-N6) ; `null` quand la saisie touche le nom principal ou le latin (la ligne
 * dit déjà pourquoi elle est là), ou ne touche rien. Normalisation de la recherche :
 * accents et casse indifférents.
 */
export function segmentCorrespondant(
  nomVern: string | null | undefined,
  saisie: string,
  cdRef?: number | null,
  latin?: string | null,
): string | null {
  const q = normaliserRecherche(saisie)
  if (q === '') return null
  const principal = nomFrancaisEspece(cdRef, nomVern)
  if (principal !== null && normaliserRecherche(principal).includes(q)) return null
  if (latin && normaliserRecherche(latin).includes(q)) return null
  return nomsVernaculairesSecondaires(nomVern, cdRef).find((s) => normaliserRecherche(s).includes(q)) ?? null
}
