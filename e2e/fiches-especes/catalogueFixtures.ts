// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Fixture catalogue + mock `GET /api/especes/catalogue` pour les E2E `/especes`.
 * Story 10-10 (Epic 10, AC1) — clôture dual-axis.
 *
 * ── Pourquoi un mock catalogue ? ─────────────────────────────────────────────
 * La home espèce charge le catalogue global client-side via `/api/especes/catalogue`
 * (hook `useCatalogueEspeces` → `loadCatalogueEspeces`). En CI **sans base**, ce
 * fetch retombe sur un 500 (pool pg en échec). On l'intercepte donc côté navigateur
 * avec `page.route()` (même convention que `mockEspeceClientAPIs` d'Epic 9). La page
 * `/especes` elle-même est un Server Component qui fail-open sans DB (pas de garde
 * fiche) ; SEULES les navigations vers `/espece` / `/taxon` nécessitent en plus le
 * bypass serveur signé `withFicheBypass(page)`.
 *
 * ── Fixture déterministe ─────────────────────────────────────────────────────
 * Conçue pour exercer TOUS les cas limites :
 *  - **deux règnes** (Animalia + Plantae) ⇒ la racine « Vivant » a ≥2 enfants ⇒
 *    PAS d'auto-drill ⇒ l'arbre affiche l'arborescence complète, et les
 *    `data-testid="node.<chemin>"` (uid Nivo = noms joints par `.`) sont STABLES.
 *  - **famille riche** (Canidae sous Carnivora) pour drill-down + réduction cards.
 *  - **espèce vern-absente** (Rosa canina) pour le header pattern (titre = nom
 *    scientifique).
 *  - **nœud sans cd_ref** : `cd_ref_ordre = null` sur Columbiformes ⇒ card mise en
 *    avant taxon SANS bouton fiche (UX §7, jamais de lien cassé).
 *  - tous les `cd_ref_{rang}` Animalia pointent vers des taxons présents dans le
 *    **bypass** (`src/lib/e2eBypass.ts`) ⇒ « Ouvrir la fiche » du taxon promu
 *    navigue vers un `/taxon/{rang}/{cd_ref}` réellement servi sans DB.
 *  - les `cd_ref` espèces (60585 / 60630 / 3424) sont des fixtures espèce bypass
 *    ⇒ « Ouvrir la fiche » d'une CardEspece navigue vers `/espece/{cd_ref}` servi.
 *
 * NB — le type `EspeceCatalogue` ne porte AUCUNE catégorie LR (badge LR reporté,
 * décision de 10-6) : la mention « ≥1 sans LR » de l'AC1 est donc sans objet
 * (aucune card ne porte de badge LR).
 */
import type { Page, Route } from '@playwright/test'
import type { EspeceCatalogue } from '../../src/types/espece-catalogue'
// B4 — l'encodeur RÉEL du serveur, partagé (D6). ⛔ Jamais une copie littérale de la forme.
import { encoderCatalogue } from '../../src/lib/especes/catalogueCompact'

/** Construit une ligne catalogue complète à partir d'un sous-ensemble. */
function mk(partial: Partial<EspeceCatalogue> & { cd_ref: number }): EspeceCatalogue {
  return {
    nom_valide: null,
    nom_vern: null,
    group1_inpn: null,
    group2_inpn: null,
    regne: null,
    phylum: null,
    classe: null,
    ordre: null,
    famille: null,
    cd_ref_regne: null,
    cd_ref_phylum: null,
    cd_ref_classe: null,
    cd_ref_ordre: null,
    cd_ref_famille: null,
    nb_obs: 0,
    nb_communes: 0,
    ...partial,
  }
}

// cd_ref des taxons supra — VALIDÉS sur une base réelle + présents dans BYPASS_FIXTURES
// (src/lib/e2eBypass.ts). Réutilisés ici pour que les fiches taxon promues
// par l'arbre se rendent sans DB.
const CD_REF = {
  animalia: 183716,
  chordata: 185694,
  mammalia: 186206,
  aves: 185961,
  carnivora: 186212,
  canidae: 186214,
  mustelidae: 186215,
  columbidae: 186076,
} as const

/**
 * Catalogue déterministe — 4 espèces, 2 règnes. Voir l'en-tête pour la couverture
 * des cas limites. Les `nb_obs` sont distincts (tri `nb_obs` desc déterministe).
 */
export const CATALOGUE_FIXTURE: EspeceCatalogue[] = [
  // Animalia > Chordata > Mammalia > Carnivora > Canidae (espèce bypass 60585)
  mk({
    cd_ref: 60585,
    nom_vern: 'Renard roux',
    nom_valide: 'Vulpes vulpes',
    group1_inpn: 'Mammifères',
    group2_inpn: 'Mammifères',
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Mammalia',
    ordre: 'Carnivora',
    famille: 'Canidae',
    cd_ref_regne: CD_REF.animalia,
    cd_ref_phylum: CD_REF.chordata,
    cd_ref_classe: CD_REF.mammalia,
    cd_ref_ordre: CD_REF.carnivora,
    cd_ref_famille: CD_REF.canidae,
    nb_obs: 5000,
    nb_communes: 120,
  }),
  // Animalia > Chordata > Mammalia > Carnivora > Mustelidae (espèce bypass 60630)
  mk({
    cd_ref: 60630,
    nom_vern: "Loutre d'Europe",
    nom_valide: 'Lutra lutra',
    group1_inpn: 'Mammifères',
    group2_inpn: 'Mammifères',
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Mammalia',
    ordre: 'Carnivora',
    famille: 'Mustelidae',
    cd_ref_regne: CD_REF.animalia,
    cd_ref_phylum: CD_REF.chordata,
    cd_ref_classe: CD_REF.mammalia,
    cd_ref_ordre: CD_REF.carnivora,
    cd_ref_famille: CD_REF.mustelidae,
    nb_obs: 1500,
    nb_communes: 40,
  }),
  // Animalia > Chordata > Aves > Columbiformes > Columbidae (espèce bypass 3424).
  // ⚠️ cd_ref_ordre = null → Columbiformes = nœud SANS cd_ref (card sans bouton fiche).
  mk({
    cd_ref: 3424,
    nom_vern: 'Pigeon ramier',
    nom_valide: 'Columba palumbus',
    group1_inpn: 'Oiseaux',
    group2_inpn: 'Oiseaux',
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Aves',
    ordre: 'Columbiformes',
    famille: 'Columbidae',
    cd_ref_regne: CD_REF.animalia,
    cd_ref_phylum: CD_REF.chordata,
    cd_ref_classe: CD_REF.aves,
    cd_ref_ordre: null,
    cd_ref_famille: CD_REF.columbidae,
    nb_obs: 8000,
    nb_communes: 200,
  }),
  // Plantae > Tracheophyta > Magnoliopsida > Rosales > Rosaceae.
  // Vern ABSENT → header pattern (titre = scientifique). 2ᵉ règne → pas d'auto-drill.
  // cd_ref_{rang} null (pas de taxon plante bypass) → cards taxon sans bouton (non testé ici).
  mk({
    cd_ref: 9101,
    nom_vern: null,
    nom_valide: 'Rosa canina',
    group1_inpn: 'Trachéophytes',
    group2_inpn: 'Angiospermes',
    regne: 'Plantae',
    phylum: 'Tracheophyta',
    classe: 'Magnoliopsida',
    ordre: 'Rosales',
    famille: 'Rosaceae',
    nb_obs: 300,
    nb_communes: 25,
  }),
]

/** Catalogue VIDE — état dégradé « Aucune espèce » (AC7). */
export const CATALOGUE_FIXTURE_EMPTY: EspeceCatalogue[] = []

/**
 * Catalogue DÉDIÉ au test de recherche désaccentuée (Story prep-postepic10-5,
 * DW6/AC6). Contient ≥1 vern accentué (« Mésange charbonnière ») pour prouver en
 * E2E le repli `foldText` du champ « Nom de l'espèce » (« mesange » → « Mésange »).
 *
 * ⚠️ Fixture ISOLÉE (décision D6) : NE PAS ajouter d'espèce accentuée au
 * `CATALOGUE_FIXTURE` partagé — cela casserait les `expectCardCount(page, 4)` des
 * parcours 10-10. Aucune navigation fiche n'est requise ici (cd_ref quelconques,
 * hors bypass). Un seul règne suffit (la recherche n'interagit pas avec l'arbre).
 */
export const CATALOGUE_FIXTURE_ACCENTS: EspeceCatalogue[] = [
  mk({
    cd_ref: 4001,
    nom_vern: 'Mésange charbonnière',
    nom_valide: 'Parus major',
    group1_inpn: 'Oiseaux',
    group2_inpn: 'Oiseaux',
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Aves',
    ordre: 'Passeriformes',
    famille: 'Paridae',
    nb_obs: 900,
    nb_communes: 60,
  }),
  mk({
    cd_ref: 4002,
    nom_vern: 'Pigeon ramier',
    nom_valide: 'Columba palumbus',
    group1_inpn: 'Oiseaux',
    group2_inpn: 'Oiseaux',
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Aves',
    ordre: 'Columbiformes',
    famille: 'Columbidae',
    nb_obs: 700,
    nb_communes: 50,
  }),
]

export interface MockCatalogueOptions {
  /** Délai (ms) avant de répondre — exerce les skeletons de chargement (AC7). */
  delayMs?: number
}

/**
 * Mocke `GET /api/especes/catalogue` avec une fixture déterministe (AC1).
 * À appeler AVANT `page.goto('/especes')`. Réponse = tableau JSON direct (pas de
 * wrapper `{data}`), cohérent avec le contrat 10-5.
 */
export async function mockCatalogueEspeces(
  page: Page,
  fixture: EspeceCatalogue[] = CATALOGUE_FIXTURE,
  opts: MockCatalogueOptions = {},
): Promise<void> {
  await page.route(
    // ⛔ **La barre finale est NORMALISÉE, et son absence a RÉELLEMENT cassé ces six specs.**
    // Depuis B2, `loadCatalogueEspeces` demande `/api/especes/catalogue/` (anti-308,
    // `trailingSlash: true`). Ce prédicat exigeait l'égalité STRICTE sans barre : il ne
    // matchait donc plus rien, le mock ne s'armait jamais, et les specs partaient contre la
    // vraie route — qui, sans base, rend un 500. ⚠️ Mesuré le 2026-09-19 **sur la baseline**,
    // avant B4 : `representation-switch.spec.ts` y comptait déjà 11 échecs. C'est l'idiome
    // `samePath` que le reste du dossier `e2e/fiches-especes/` emploie déjà (7 fichiers) ;
    // la garde de B2 ne couvre que `src/**`, jamais les prédicats de `page.route`.
    (url) => new URL(url).pathname.replace(/\/+$/, '') === '/api/especes/catalogue',
    async (route: Route) => {
      if (opts.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, opts.delayMs))
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        // ⛔ **ENCODÉ PAR LA FONCTION DU SERVEUR** (story B4, D6/AC11). Depuis B4 la route
        // sert la forme compacte (`{ v, sp, l, e }`) et `loadCatalogueEspeces` la décode.
        // Une copie littérale de la forme dans cette fixture divergerait au premier
        // changement, **en silence** : soit le décodeur tolérerait les deux formes et ces six
        // specs resteraient vertes **sans rien prouver de la nouvelle**, soit elles
        // rougiraient loin de leur cause, sur un `aria-checked` ou un compteur vide. C'est
        // mot pour mot le mode d'échec de R4 de B2, qui **s'est réellement produit** à sa
        // livraison.
        body: JSON.stringify(encoderCatalogue(fixture)),
      })
    },
  )

  // Bloque les tuiles cartographiques (inutiles ici, évitent le hang réseau).
  await page.route('**/api.maptiler.com/**', (r) => r.abort())
  await page.route('**/*.pbf', (r) => r.abort())
}

/** Préfixe `data-testid` d'un nœud d'arbre Nivo (uid = noms joints par `.`). */
export function treeNodeTestId(...path: string[]): string {
  return `node.${['Vivant', ...path].join('.')}`
}
