// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ce que `POST /api/share/image` accepte d'écrire (story `backlog-revue-demo`, AC1, constat
 * B2-A-04). La route est ouverte aux anonymes, puisque le partage d'image l'est : chaque garde
 * ci-dessous borne ce qu'un inconnu peut faire grossir dans `share_images`.
 *
 * Noyau pur, sans `pool` : la route lit le plafond en base et appelle ces fonctions.
 */

/** Les trois formats que produit l'export de graphique, et leur signature binaire. */
const FORMATS: Record<string, (o: Uint8Array) => boolean> = {
  'image/png': (o) => commencePar(o, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'image/jpeg': (o) => commencePar(o, [0xff, 0xd8, 0xff]),
  // RIFF <taille sur 4 octets> WEBP
  'image/webp': (o) => commencePar(o, [0x52, 0x49, 0x46, 0x46]) && commencePar(o.subarray(8), [0x57, 0x45, 0x42, 0x50]),
}

/** Longueur maximale de la chaîne reçue, avant tout décodage (inchangée depuis la création de la route). */
export const MAX_DATA_URL = 200 * 1024
/** Taille réelle maximale de l'image décodée. */
export const MAX_OCTETS_IMAGE = 150 * 1024

/** Plafond global : images acceptées sur une heure glissante, toutes sources confondues. */
export const PLAFOND_IMAGES_HEURE = 60
/** Plafond global : volume stocké sur les 30 jours de rétention (longueur des chaînes). */
export const PLAFOND_OCTETS_STOCKES = 200 * 1024 * 1024

const PREFIXE_RE = /^data:(image\/[a-z]+);base64,/
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/

function commencePar(octets: Uint8Array, signature: readonly number[]): boolean {
  return octets.length >= signature.length && signature.every((b, i) => octets[i] === b)
}

export type VerdictImage = { ok: true } | { ok: false; status: 400 | 413; error: string }

/**
 * Décode la charge et la reconnaît comme une image du format déclaré. Une chaîne qui porte le bon
 * préfixe sans être du base64, ou du base64 qui n'est pas une image de ce format, est refusée.
 */
export function verifierImage(data: unknown): VerdictImage {
  if (typeof data !== 'string') return { ok: false, status: 400, error: 'Format image non autorisé' }
  const prefixe = PREFIXE_RE.exec(data)
  const signature = prefixe ? FORMATS[prefixe[1]] : undefined
  if (!prefixe || !signature) return { ok: false, status: 400, error: 'Format image non autorisé' }
  if (data.length > MAX_DATA_URL) return { ok: false, status: 413, error: 'Image trop volumineuse' }

  const corps = data.slice(prefixe[0].length)
  if (corps.length === 0 || corps.length % 4 !== 0 || !BASE64_RE.test(corps)) {
    return { ok: false, status: 400, error: 'Image illisible' }
  }
  const octets = Buffer.from(corps, 'base64')
  if (octets.length > MAX_OCTETS_IMAGE) return { ok: false, status: 413, error: 'Image trop volumineuse' }
  if (!signature(octets)) return { ok: false, status: 400, error: 'Image illisible' }
  return { ok: true }
}

/** Vrai quand le corps est déclaré JSON (`application/json`, jeu de caractères permis). */
export function corpsDeclareJson(entetes: Pick<Headers, 'get'>): boolean {
  const type = (entetes.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  return type === 'application/json'
}

/**
 * Vrai quand la requête vient d'une autre origine que l'instance. Un navigateur pose `Origin` sur
 * tout POST et `Sec-Fetch-Site` sur toute requête : l'un ou l'autre qui désigne un autre site
 * suffit. Un client hors navigateur n'envoie ni l'un ni l'autre ; il n'est pas « d'une autre
 * origine », et le plafond global le borne.
 *
 * L'hôte de l'instance est lu de trois façons (URL de la requête, `Host`, `X-Forwarded-Host`) :
 * derrière un proxy, l'URL vue par Next peut porter un hôte interne. Aucune de ces valeurs n'est
 * forgeable par la page d'un autre site, dont le navigateur pose lui-même `Origin` et `Host`.
 */
export function autreOrigine(req: Pick<Request, 'url' | 'headers'>): boolean {
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none') return true
  const origine = req.headers.get('origin')
  if (!origine) return false
  let hoteOrigine: string
  try {
    hoteOrigine = new URL(origine).host.toLowerCase()
  } catch {
    return true
  }
  const hotes = new Set<string>()
  try {
    hotes.add(new URL(req.url).host.toLowerCase())
  } catch {
    // URL relative : seuls les en-têtes comptent.
  }
  for (const nom of ['host', 'x-forwarded-host']) {
    const v = req.headers.get(nom)?.split(',')[0]?.trim().toLowerCase()
    if (v) hotes.add(v)
  }
  return !hotes.has(hoteOrigine)
}

/** Vrai quand l'un des deux plafonds globaux est atteint. */
export function plafondAtteint(quota: { recentes: number | string; octets: number | string }): boolean {
  return Number(quota.recentes) >= PLAFOND_IMAGES_HEURE || Number(quota.octets) >= PLAFOND_OCTETS_STOCKES
}
