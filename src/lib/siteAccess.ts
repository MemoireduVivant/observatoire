// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Barrière d'accès : application aux route handlers et contexte serveur
 * (story backlog-acces-instance-privee-1, D2 et D13).
 *
 * Le RootLayout ne s'exécute pas pour un route handler : sans ce wrapper, `/api/**` répondait
 * 200 sans cookie sur une instance privée (preuve terrain du 2026-10-06). Chaque handler HTTP
 * exporté passe donc par `withSiteAccess`, ou son fichier porte `site-access-exempt: <raison>`
 * (garde `siteAccessCablage.test.ts`, cliquet sur les exemptions).
 *
 * ⛔ Le verdict tombe AVANT le handler : un refus ne joue aucune requête de donnée (AC2).
 */
import {
  deciderAcces,
  lireCookieAcces,
  rendrePrive,
  reponseRefusAcces,
  type ClasseAcces,
  type ContexteBarriere,
  type CredentialsRequete,
  type EtatBarriere,
  type Granularite,
  type Surface,
  type Verdict,
} from '@/lib/siteAccessCore'
import { lireEtatSiteAccess } from '@/lib/siteAccessEtat'

export interface DeclarationAcces {
  classe: ClasseAcces
  granularite: Granularite
}

/**
 * Identité de l'instance signée dans le cookie (D9) : la base qui porte la ligne `site_access`.
 * Deux déploiements sur la même base partagent le même mot de passe, donc le même cookie ; deux
 * instances qui partagent seulement un `AUTH_SECRET` ne se reconnaissent plus.
 */
export function identiteInstance(env: NodeJS.ProcessEnv = process.env): string {
  return `${env.DB_HOST ?? ''}:${env.DB_PORT ?? '5432'}/${env.DB_NAME ?? ''}/${env.DB_SCHEMA ?? 'web'}`
}

/** Secrets et identité, lus à chaque appel (un `vi.stubEnv` ou un redéploiement les change). */
export function contexteBarriere(maintenant = Date.now()): ContexteBarriere {
  return {
    secret: process.env.AUTH_SECRET || undefined,
    instance: identiteInstance(),
    serviceToken: process.env.SITE_ACCESS_SERVICE_TOKEN || undefined,
    maintenant,
  }
}

export function credentialsDepuisEntetes(entetes: Pick<Headers, 'get'>): CredentialsRequete {
  return {
    cookie: lireCookieAcces(entetes.get('cookie')),
    authorization: entetes.get('authorization'),
  }
}

/** Verdict pour une requête, avec l'état lu (ou fourni). */
export async function verdictAcces(p: {
  classe: ClasseAcces
  surface: Surface
  entetes: Pick<Headers, 'get'>
  etat?: EtatBarriere
}): Promise<Verdict> {
  const etat = p.etat ?? (await lireEtatSiteAccess())
  return deciderAcces({
    classe: p.classe,
    surface: p.surface,
    etat,
    credentials: credentialsDepuisEntetes(p.entetes),
    contexte: contexteBarriere(),
  })
}

/** Réécrit le cache d'une réponse autorisée en privé, en clonant si ses en-têtes sont figés. */
function appliquerCachePrive(reponse: Response): Response {
  try {
    rendrePrive(reponse.headers)
    return reponse
  } catch {
    const entetes = new Headers(reponse.headers)
    rendrePrive(entetes)
    return new Response(reponse.body, { status: reponse.status, statusText: reponse.statusText, headers: entetes })
  }
}

/**
 * Enveloppe un route handler. La signature est conservée à l'identique, `ctx` compris
 * (`{ params: Promise<…> }`) : Next 15 refuse au build un export `GET` au mauvais type (piège 3).
 *
 * Barrière désactivée : la réponse du handler sort telle quelle, en-têtes compris (D7).
 */
// INV-011 (énoncé canonique: docs/invariants/README.md) @invariant:INV-011
export function withSiteAccess<R extends Request, C extends unknown[]>(
  handler: (req: R, ...ctx: C) => Response | Promise<Response>,
  declaration: DeclarationAcces,
): (req: R, ...ctx: C) => Promise<Response> {
  const enveloppe = async (req: R, ...ctx: C): Promise<Response> => {
    const etat = await lireEtatSiteAccess()
    // D7 : barrière désactivée, le handler est appelé exactement comme avant, requête intacte.
    if (etat.kind === 'desactivee' || declaration.classe === 'public') return handler(req, ...ctx)
    // `req` absent n'arrive qu'en test (Next passe toujours la requête) : aucun credential.
    const entetes: Pick<Headers, 'get'> = req?.headers ?? new Headers()
    const verdict = await verdictAcces({ classe: declaration.classe, surface: 'api', entetes, etat })
    if (verdict.kind === 'refuse') return reponseRefusAcces(verdict.code)
    const reponse = await handler(req, ...ctx)
    return verdict.cachePrive ? appliquerCachePrive(reponse) : reponse
  }
  // Registre lisible à l'exécution (D13) : la couche de diffusion relit la granularité.
  Object.defineProperty(enveloppe, 'declarationAcces', { value: declaration, enumerable: false })
  return enveloppe
}

/** Déclaration portée par un handler enveloppé, ou `undefined` s'il ne l'est pas. */
export function declarationDe(handler: unknown): DeclarationAcces | undefined {
  return (handler as { declarationAcces?: DeclarationAcces } | null)?.declarationAcces
}
