// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Bypass serveur signé pour les tests E2E fiche espèce/taxon (Story 9-2).
 *
 * Principe : un cookie `obs_e2e_bypass` portant un HMAC-SHA256 du secret de
 * test déverrouille un chemin de retour fixture dans les helpers SSR
 * (`getEspeceIdentite`, `getTaxonIdentite`). Sans la variable d'env
 * `OBS_E2E_BYPASS_SECRET`, ce module est **inerte** : toute appel à
 * `resolveFicheBypass` retourne `null` immédiatement (comportement prod
 * inchangé). Aligne sur le pattern `OPERATOR_PASSWORD_HASH` (docs/configuration/env.md).
 *
 * Le secret ne transitant que côté serveur, le bundle client ne peut jamais
 * l'embarquer. Importer ce module UNIQUEMENT depuis des Server Components ou
 * helpers serveur (pas de 'use client').
 */
import crypto from 'crypto'

/** Lignée ancêtre d'un taxon supra (libellés + cd_ref par rang) — Story 9-9. */
export interface FicheBypassAncetres {
  labels: {
    regne: string | null
    phylum: string | null
    classe: string | null
    ordre: string | null
    famille: string | null
  }
  cdRef: {
    regne: number | null
    phylum: number | null
    classe: number | null
    ordre: number | null
    famille: number | null
  }
}

export interface FicheBypassIdentite {
  kind: 'espece' | 'taxon'
  cdRef: number
  /** Rang taxonomique — renseigné pour les taxons supra-spécifiques (famille, classe…). */
  rang?: string
  lbNom: string
  nomVern?: string | null
  group2Inpn?: string | null
  /**
   * Lignée ancêtre (Story 9-9, AC4/AC6) — rend le fil d'Ariane cliquable en E2E.
   * Le fil d'une fiche taxon est alimenté par l'identité **SSR** (initialIdentite),
   * non mockable par `page.route()` ; sans cette lignée le fil resterait en texte
   * non-lié. Renseignée uniquement pour les fixtures `kind:'taxon'`.
   */
  ancetres?: FicheBypassAncetres
}

/** Interface minimale pour la lecture des headers HTTP (Headers natif ou ReadonlyHeaders Next.js). */
interface HeadersLike {
  get(name: string): string | null
}

const BYPASS_COOKIE_NAME = 'obs_e2e_bypass'
// Payload fixe signé — ne contient pas le cd_ref (le token autorise toutes les fixtures).
const BYPASS_SIGNED_PAYLOAD = 'obs_e2e_bypass_v1'

// ─── Table de fixtures serveur ────────────────────────────────────────────────
//
// Clé : cd_ref TaxRef (validés stables sur une base réelle — cf. story 8-9 + story 9-2 AC3).
// Taxons supra (Animalia, Aves, Paridae) : ⚠️ cd_ref à valider en base réelle
// avant que story 9-3 les branche dans getTaxonIdentite.

const BYPASS_FIXTURES: Map<number, { espece?: FicheBypassIdentite; taxon?: FicheBypassIdentite }> = new Map([
  // ── Espèces (kind:'espece') ─────────────────────────────────────────────────
  [
    60585,
    {
      espece: {
        kind: 'espece',
        cdRef: 60585,
        lbNom: 'Vulpes vulpes',
        nomVern: 'Renard roux',
        group2Inpn: 'Mammifères',
      },
    },
  ],
  [
    60630,
    {
      espece: {
        kind: 'espece',
        cdRef: 60630,
        lbNom: 'Lutra lutra',
        nomVern: "Loutre d'Europe",
        group2Inpn: 'Mammifères',
      },
    },
  ],
  [
    3424,
    {
      espece: {
        kind: 'espece',
        cdRef: 3424,
        lbNom: 'Columba palumbus',
        nomVern: 'Pigeon ramier',
        group2Inpn: 'Oiseaux',
      },
    },
  ],

  // ── Taxons supra (kind:'taxon') ────────────────────────────────────────────
  // cd_ref + lignée VALIDÉS sur une base réelle le 2026-06-03 (Story 9-9, AC11) :
  //   SELECT lb_nom, id_rang, cd_ref FROM taxonomie.taxref
  //   WHERE cd_nom = cd_ref AND lb_nom IN (...) → valeurs ci-dessous.
  // Lignée ascendante Mammalia : Animalia > Chordata > Mammalia > Carnivora >
  // {Canidae, Mustelidae} ; lignée Aves : Animalia > Chordata > Aves >
  // {Columbiformes > Columbidae, … > Paridae}.
  //
  // Animalia (règne) — cd_ref 183716 validé en base
  [
    183716,
    {
      taxon: {
        kind: 'taxon', cdRef: 183716, rang: 'KD', lbNom: 'Animalia', nomVern: 'Animaux', group2Inpn: null,
        ancetres: {
          labels: { regne: 'Animalia', phylum: null, classe: null, ordre: null, famille: null },
          cdRef: { regne: 183716, phylum: null, classe: null, ordre: null, famille: null },
        },
      },
    },
  ],
  // Chordata (embranchement) — cd_ref 185694 validé en base
  [
    185694,
    {
      taxon: {
        kind: 'taxon', cdRef: 185694, rang: 'PH', lbNom: 'Chordata', nomVern: 'Chordés', group2Inpn: null,
        ancetres: {
          labels: { regne: 'Animalia', phylum: 'Chordata', classe: null, ordre: null, famille: null },
          cdRef: { regne: 183716, phylum: 185694, classe: null, ordre: null, famille: null },
        },
      },
    },
  ],
  // Mammalia (classe) — cd_ref 186206 validé en base
  [
    186206,
    {
      taxon: {
        kind: 'taxon', cdRef: 186206, rang: 'CL', lbNom: 'Mammalia', nomVern: 'Mammifères', group2Inpn: 'Mammifères',
        ancetres: {
          labels: { regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: null, famille: null },
          cdRef: { regne: 183716, phylum: 185694, classe: 186206, ordre: null, famille: null },
        },
      },
    },
  ],
  // Aves (classe) — cd_ref 185961 validé en base
  [
    185961,
    {
      taxon: {
        kind: 'taxon', cdRef: 185961, rang: 'CL', lbNom: 'Aves', nomVern: 'Oiseaux', group2Inpn: 'Oiseaux',
        ancetres: {
          labels: { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: null, famille: null },
          cdRef: { regne: 183716, phylum: 185694, classe: 185961, ordre: null, famille: null },
        },
      },
    },
  ],
  // Carnivora (ordre) — cd_ref 186212 validé en base
  [
    186212,
    {
      taxon: {
        kind: 'taxon', cdRef: 186212, rang: 'OR', lbNom: 'Carnivora', nomVern: 'Carnivores', group2Inpn: 'Mammifères',
        ancetres: {
          labels: { regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: null },
          cdRef: { regne: 183716, phylum: 185694, classe: 186206, ordre: 186212, famille: null },
        },
      },
    },
  ],
  // Columbiformes (ordre) — cd_ref 186073 validé en base
  [
    186073,
    {
      taxon: {
        kind: 'taxon', cdRef: 186073, rang: 'OR', lbNom: 'Columbiformes', nomVern: 'Colombins', group2Inpn: 'Oiseaux',
        ancetres: {
          labels: { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Columbiformes', famille: null },
          cdRef: { regne: 183716, phylum: 185694, classe: 185961, ordre: 186073, famille: null },
        },
      },
    },
  ],
  // Canidae (famille) — cd_ref 186214 validé en base (famille de Vulpes vulpes 60585)
  [
    186214,
    {
      taxon: {
        kind: 'taxon', cdRef: 186214, rang: 'FM', lbNom: 'Canidae', nomVern: 'Canidés', group2Inpn: 'Mammifères',
        ancetres: {
          labels: { regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Canidae' },
          cdRef: { regne: 183716, phylum: 185694, classe: 186206, ordre: 186212, famille: 186214 },
        },
      },
    },
  ],
  // Mustelidae (famille) — cd_ref 186215 validé en base (famille de Lutra lutra 60630)
  [
    186215,
    {
      taxon: {
        kind: 'taxon', cdRef: 186215, rang: 'FM', lbNom: 'Mustelidae', nomVern: 'Mustélidés', group2Inpn: 'Mammifères',
        ancetres: {
          labels: { regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Mustelidae' },
          cdRef: { regne: 183716, phylum: 185694, classe: 186206, ordre: 186212, famille: 186215 },
        },
      },
    },
  ],
  // Columbidae (famille) — cd_ref 186076 validé en base (famille de Columba palumbus 3424)
  [
    186076,
    {
      taxon: {
        kind: 'taxon', cdRef: 186076, rang: 'FM', lbNom: 'Columbidae', nomVern: 'Columbidés', group2Inpn: 'Oiseaux',
        ancetres: {
          labels: { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Columbiformes', famille: 'Columbidae' },
          cdRef: { regne: 183716, phylum: 185694, classe: 185961, ordre: 186073, famille: 186076 },
        },
      },
    },
  ],
  // Paridae (famille) — cd_ref 186141 validé en base (ordre Passeriformes non câblé → fil ordre vide, acceptable)
  [
    186141,
    {
      taxon: {
        kind: 'taxon', cdRef: 186141, rang: 'FM', lbNom: 'Paridae', nomVern: 'Mésanges', group2Inpn: 'Oiseaux',
        ancetres: {
          labels: { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: null, famille: 'Paridae' },
          cdRef: { regne: 183716, phylum: 185694, classe: 185961, ordre: null, famille: 186141 },
        },
      },
    },
  ],

  // ── Fixture incohérente (espece only, pas de kind:'taxon') ────────────────────
  // Utilisée pour vérifier que resolveFicheBypass retourne null quand kind ne correspond pas.
  [
    99001,
    {
      espece: {
        kind: 'espece',
        cdRef: 99001,
        lbNom: 'Fixture incohérente',
        nomVern: null,
        group2Inpn: null,
      },
      // pas de taxon intentionnellement
    },
  ],
])

// ─── HMAC ─────────────────────────────────────────────────────────────────────

function computeExpectedToken(secret: string): Buffer {
  return Buffer.from(
    crypto.createHmac('sha256', secret).update(BYPASS_SIGNED_PAYLOAD).digest('hex'),
    'utf-8'
  )
}

/** Extrait la valeur du cookie `obs_e2e_bypass` depuis le header `Cookie:`. */
function extractBypassCookie(cookieHeader: string): string | null {
  // Regex robuste : gère espaces autour du `;`
  const match = cookieHeader.match(
    new RegExp(`(?:^|;\\s*)${BYPASS_COOKIE_NAME}=([^;\\s]+)`)
  )
  return match ? match[1] : null
}

/**
 * Le cookie signé est-il présent et valide ? Inerte (`false`) sans `OBS_E2E_BYPASS_SECRET`, sans
 * cookie, ou sur une signature forgée. Seule porte des deux bypass ci-dessous.
 */
function bypassSigne(headers: HeadersLike | null | undefined): boolean {
  const secret = process.env.OBS_E2E_BYPASS_SECRET
  if (!secret) return false
  if (!headers) return false

  const cookieHeader = headers.get('cookie')
  if (!cookieHeader) return false

  const token = extractBypassCookie(cookieHeader)
  if (!token) return false

  // Vérification HMAC à durée constante (résistance au timing attack).
  const expected = computeExpectedToken(secret)
  let tokenBuf: Buffer
  try {
    tokenBuf = Buffer.from(token, 'utf-8')
  } catch {
    return false
  }
  if (tokenBuf.length !== expected.length) return false
  return crypto.timingSafeEqual(tokenBuf, expected)
}

// ─── API publique ─────────────────────────────────────────────────────────────

/**
 * Renvoie l'identité fixture si le bypass est actif et valide, sinon `null`.
 *
 * Inerte si `OBS_E2E_BYPASS_SECRET` est absent (cas prod/dev normal).
 * Inerte si le cookie est absent, malformé ou forge une signature invalide.
 */
export function resolveFicheBypass(
  headers: HeadersLike | null | undefined,
  key: number,
  kind: 'espece' | 'taxon'
): FicheBypassIdentite | null {
  if (!bypassSigne(headers)) return null

  // Token valide → chercher la fixture.
  const entry = BYPASS_FIXTURES.get(key)
  if (!entry) return null
  return entry[kind] ?? null
}

/** Cookie de la version des contours en tuiles servie à la page d'accueil en E2E. */
const COOKIE_VERSION_TUILES = 'obs_e2e_version_tuiles'

/**
 * La version des contours en tuiles que la page d'accueil passe à la carte, en E2E sans base
 * (story `backlog-contours-4`, AC8) : la valeur du cookie `obs_e2e_version_tuiles`, seulement si
 * le cookie signé `obs_e2e_bypass` est valide et la valeur a la forme d'une version. `null` sinon,
 * et toujours sans `OBS_E2E_BYPASS_SECRET` : jamais en production.
 */
export function versionTuilesE2E(headers: HeadersLike | null | undefined): string | null {
  if (!bypassSigne(headers)) return null
  const match = headers?.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE_VERSION_TUILES}=([^;\\s]+)`))
  const valeur = match?.[1] ?? null
  return valeur && /^[0-9a-z]{1,13}-[0-9a-z]{1,13}$/.test(valeur) ? valeur : null
}

// ─── Helper Playwright (utilisé uniquement dans e2e/) ─────────────────────────

/**
 * Calcule le token HMAC pour `withFicheBypass`.
 * Exporté séparément pour pouvoir être appelé depuis des helpers Node.js
 * (tests Vitest, fixtures Playwright) sans avoir à recalculer le HMAC.
 */
export function computeBypassToken(secret: string): string {
  return crypto.createHmac('sha256', secret).update(BYPASS_SIGNED_PAYLOAD).digest('hex')
}
