// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les crédits des fonds de plan : la donnée, sa validation, et le SEUL formateur d'attribution
 * (story backlog-carte-credits-2).
 *
 * Noyau PUR, sans dépendance : les cartes (Client Components), l'écran Cartes, le schéma
 * d'écriture et les exports (story 3) l'importent tous.
 *
 * ## Un crédit est une donnée, jamais du HTML
 *
 * `{ label, href? }` : un texte, et un lien `https:` facultatif. L'ancre est construite ICI, par
 * le code, jamais stockée. MapLibre n'assainit l'attribution qu'en partie : depuis la 6, une liste
 * blanche de balises et d'attributs (liens `http:`, `https:` et `mailto:` seuls) laisse encore passer
 * un lien tiers et une image distante. Tout texte qui finit dans une `attribution` de source ou un
 * `customAttribution` passe donc par `formaterCreditsHtml` ou `formaterAttributionGeoHtml`.
 * Garde : `attributionGeoCablage.test.ts`, rideau R10.
 *
 * ## ⛔ Jamais de repli sur le nom du fond
 *
 * Un fond custom sans crédit n'affiche aucun crédit (doctrine d'`attributionGeo.ts` : une
 * attribution fausse est crue, une absente est seulement absente). Le formulaire de l'écran
 * Cartes exige une mention ; le serveur tolère l'absence.
 */

export interface CreditFond {
  label: string
  href?: string
}

/** Trois crédits au plus par fond : un fond dérivé d'OSM en compte au moins deux. */
export const MAX_CREDITS_FOND = 3
export const LONGUEUR_MAX_LIBELLE_CREDIT = 120
const LONGUEUR_MAX_HREF = 2048

/** Un lien de crédit : `https:` seulement, sans identifiants, 2 048 caractères au plus. */
export function hrefCreditValide(href: unknown): href is string {
  if (typeof href !== 'string' || href.length === 0 || href.length > LONGUEUR_MAX_HREF) return false
  try {
    const url = new URL(href)
    return url.protocol === 'https:' && url.username === '' && url.password === ''
  } catch {
    return false
  }
}

/** Libellé de 1 à 120 caractères après trim ; lien absent ou valide. */
export function creditValide(credit: unknown): credit is CreditFond {
  if (!credit || typeof credit !== 'object' || Array.isArray(credit)) return false
  const { label, href } = credit as Record<string, unknown>
  if (typeof label !== 'string') return false
  const texte = label.trim()
  if (texte.length < 1 || texte.length > LONGUEUR_MAX_LIBELLE_CREDIT) return false
  return href === undefined || hrefCreditValide(href)
}

/**
 * Les crédits d'une valeur STOCKÉE (JSONB lu tel quel) : entrées invalides écartées, libellés
 * rognés, trois au plus. Une valeur qui n'est pas une liste ne crédite personne.
 */
export function creditsRelus(brut: unknown): CreditFond[] {
  if (!Array.isArray(brut)) return []
  return brut
    .filter(creditValide)
    .slice(0, MAX_CREDITS_FOND)
    .map(({ label, href }) => (href === undefined ? { label: label.trim() } : { label: label.trim(), href }))
}

/**
 * ## Crédits des fonds du catalogue : obligations de licence, figées dans le code
 *
 * L'admin ne les modifie pas (consensus de la session, §2). Source unique pour l'écran (attribution
 * des sources raster, lecture seule de l'écran Cartes) et pour les exports (story 3).
 *
 * - MapTiler (CG §6.7) : « © MapTiler © OpenStreetMap contributors ».
 * - OpenFreeMap (openfreemap.org/tos, lu le 2026-10-12) : « OpenFreeMap © OpenMapTiles Data from
 *   OpenStreetMap ».
 * - Les fonds vecteur aussi sont crédités par cette constante, à l'écran comme à l'export : les
 *   attributions de leur style distant et de son TileJSON sont neutralisées au chargement
 *   (`neutraliserAttributions`, story backlog-fonds-libres-4, D-F7).
 * - IGN, Licence Ouverte 2.0 : concédant et date de dernière mise à jour. La fiche de métadonnées
 *   `IGNF_PLAN-IGN` (CSW de la Géoplateforme, lue le 2026-10-05) date la dernière révision au
 *   2026-08-05, d'où le millésime 2026. Mise à jour annuelle : revoir `MILLESIME_IGN` chaque année
 *   (D-F8) ; les quatre fonds IGN le partagent (story backlog-fonds-libres-5, AC2).
 * - Les styles Plan IGN vecteur ne portent AUCUNE attribution (mesuré le 2026-10-13) : leur mention
 *   vient d'ici seulement.
 * - VersaTiles (story backlog-fonds-libres-6) : les styles vecteur reprennent la mention de leur
 *   source (ODbL et CC BY 4.0 ESA WorldCover 2021, mesurée le 2026-10-13) ; le satellite renvoie à
 *   la liste de ses sources.
 * - OpenTopoMap (opentopomap.org/about) : sa mention, en allemand comme il la publie. Le rendu est en
 *   CC-BY-SA, dont une image exportée hérite : le libellé porte la licence, pour que le texte d'un
 *   export la dise (AC5).
 */
export const MILLESIME_IGN = 2026

const OSM: CreditFond = { label: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' }
const MAPTILER: readonly CreditFond[] = [{ label: '© MapTiler', href: 'https://www.maptiler.com/copyright/' }, OSM]
const OPENFREEMAP: readonly CreditFond[] = [
  { label: 'OpenFreeMap', href: 'https://openfreemap.org/' },
  { label: '© OpenMapTiles', href: 'https://www.openmaptiles.org/' },
  OSM,
]
const LICENCE_OUVERTE: CreditFond = { label: 'Licence Ouverte 2.0', href: 'https://www.etalab.gouv.fr/licence-ouverte-open-licence/' }
const PLAN_IGN: readonly CreditFond[] = [{ label: `© IGN, Plan IGN ${MILLESIME_IGN}` }, LICENCE_OUVERTE]
const VERSATILES: readonly CreditFond[] = [
  OSM,
  { label: 'CC BY 4.0 ESA WorldCover 2021', href: 'https://esa-worldcover.org/en/data-access' },
]

export const CREDITS_CATALOGUE: Readonly<Record<string, readonly CreditFond[]>> = {
  positron: OPENFREEMAP,
  liberty: OPENFREEMAP,
  bright: OPENFREEMAP,
  'ign-gris': PLAN_IGN,
  'ign-vecteur': PLAN_IGN,
  ign: PLAN_IGN,
  'ign-ortho': [{ label: `© IGN, BD ORTHO ${MILLESIME_IGN}` }, LICENCE_OUVERTE],
  'versatiles-gray': VERSATILES,
  'versatiles-muted': VERSATILES,
  'versatiles-colorful': VERSATILES,
  'versatiles-satellite': [{ label: 'VersaTiles', href: 'https://versatiles.org/sources/' }],
  opentopomap: [
    { label: 'Kartendaten: © OpenStreetMap-Mitwirkende, SRTM', href: OSM.href },
    { label: 'Kartendarstellung: © OpenTopoMap (CC-BY-SA)', href: 'https://opentopomap.org/about' },
  ],
  'basic-v2': MAPTILER,
  satellite: MAPTILER,
  'streets-v2': MAPTILER,
  'outdoor-v2': MAPTILER,
}

/**
 * Crédits des sources d'altitude du relief 3D (story backlog-fonds-libres-8). Ils s'ajoutent à ceux
 * du fond : le relief ne dépend pas du fond de plan (D-F9), sa source se crédite à part.
 *
 * - MapTiler `terrain-rgb-v2` : la mention de MapTiler (CG §6.7), comme ses fonds.
 * - Mapterhorn : la mention de son propre TileJSON, qui renvoie à la liste de ses sources
 *   (mapterhorn.com/attribution, lue le 2026-10-14).
 * - Estompage IGN (story backlog-fonds-libres-9) : concédant et millésime, comme les fonds IGN (D-F8),
 *   et la Licence Ouverte. L'image est calculée par l'IGN sur la BD ALTI 25 m (GetCapabilities lu le
 *   2026-10-14).
 * - AWS Terrain Tiles est écarté : douze mentions obligatoires (tilezen/joerd), au-delà de
 *   `MAX_CREDITS_FOND`.
 */
export const CREDITS_RELIEF = {
  maptiler: MAPTILER,
  mapterhorn: [{ label: '© Mapterhorn', href: 'https://mapterhorn.com/attribution' }],
  'ign-estompage': [{ label: `© IGN, estompage ${MILLESIME_IGN}` }, LICENCE_OUVERTE],
} as const satisfies Readonly<Record<string, readonly CreditFond[]>>

/**
 * Le fond dessiné par la capture HORS ÉCRAN (`captureMapImage`, `src/utils/mapCapture.ts`), donc
 * le fond qu'elle crédite.
 *
 * Décision AC6 de la story `backlog-carte-credits-3` : la capture hors écran garde un fond fixe,
 * quel que soit le fond choisi par le tenant, et l'export le crédite. Le style chargé ET le crédit
 * imprimé lisent cette fonction : changer l'un sans l'autre imprimerait sous l'image le crédit
 * d'un autre fond (garde : `mapCapture.credit.test.ts`). Elle vit ici, dans le noyau sans
 * dépendance, parce que la modale d'export la lit sans tirer MapLibre.
 *
 * Story `backlog-fonds-libres-7` : `outdoor-v2` quand la clé MapTiler d'environnement est posée
 * (statu quo), Liberty sinon, pour qu'une instance sans clé exporte sa carte. Liberty plutôt que
 * Positron : la capture sert de fond de repérage à un territoire isolé, un plan détaillé s'y lit
 * mieux qu'un fond très pâle. `cleMaptilerEnv` est passée par l'appelant (`MAPTILER_CONFIG.apiKey`).
 */
export function fondCaptureHorsEcran(cleMaptilerEnv: string): string {
  return cleMaptilerEnv ? 'outdoor-v2' : 'liberty'
}

/**
 * La liste structurée des crédits du fond `cle` : la constante du catalogue pour un fond prédéfini,
 * les crédits relus et revalidés pour un fond custom, `[]` pour une clé inconnue.
 *
 * ⚠️ Un fond custom l'emporte sur le catalogue à clé égale, comme dans `resolveBasemapStyle`.
 */
export function creditsDuFond(cle: string, config: { custom?: unknown }): CreditFond[] {
  const custom = Array.isArray(config.custom) ? config.custom : []
  const fond = custom.find((c): c is Record<string, unknown> => !!c && typeof c === 'object' && c.key === cle)
  if (fond) return creditsRelus(fond.credits)
  return Object.hasOwn(CREDITS_CATALOGUE, cle) ? CREDITS_CATALOGUE[cle].map((c) => ({ ...c })) : []
}

const ECHAPPEMENTS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const echapper = (texte: string) => texte.replace(/[&<>"']/g, (c) => ECHAPPEMENTS[c])

/**
 * Le HTML d'attribution d'une liste de crédits : texte échappé, ancre `target="_blank"
 * rel="noopener noreferrer"` sur un lien https valide seulement, crédits joints par « | ».
 * Un libellé vide est écarté ; aucun crédit rend une chaîne vide.
 */
export function formaterCreditsHtml(credits: readonly CreditFond[]): string {
  return credits
    .filter((c) => typeof c.label === 'string' && c.label.trim() !== '')
    .map(({ label, href }) => {
      const texte = echapper(label.trim())
      if (!hrefCreditValide(href)) return texte
      return `<a href="${echapper(new URL(href).href)}" target="_blank" rel="noopener noreferrer">${texte}</a>`
    })
    .join(' | ')
}

/** Les crédits en texte brut, sans lien ni échappement : la légende des exports (story 3). */
export function formaterCreditsTexte(credits: readonly CreditFond[]): string {
  return credits
    .map((c) => (typeof c.label === 'string' ? c.label.trim() : ''))
    .filter((texte) => texte !== '')
    .join(' | ')
}

/**
 * La page de copyright d'OpenStreetMap, à imprimer en clair : l'ODbL exige sur un support figé
 * (PDF, image) la mention ET l'adresse où lire la licence, qu'aucun lien ne peut porter.
 */
function versCopyrightOsm(href: string | undefined): boolean {
  if (!hrefCreditValide(href)) return false
  const { hostname, pathname } = new URL(href)
  return (hostname === 'openstreetmap.org' || hostname === 'www.openstreetmap.org') && pathname.replace(/\/$/, '') === '/copyright'
}

/**
 * Le texte de crédit d'un EXPORT de carte (PDF, PNG) : les crédits du fond réellement capturé, puis
 * la mention des contours du tenant (story backlog-carte-credits-3, AC1).
 *
 * Source unique : `formaterCreditsTexte(creditsDuFond(fond, config))`. Seul ajout, un crédit qui
 * pointe vers la page de copyright d'OpenStreetMap porte cette adresse en clair (AC3) ; les autres
 * liens restent hors du texte, pour que la ligne tienne sous l'image.
 *
 * `mentionGeo` est la valeur déjà résolue par `attributionGeo(seo)` : absente, rien ne suit.
 */
export function formaterCreditExport(
  fond: string,
  config: { custom?: unknown },
  mentionGeo?: string | null,
): string {
  const credits = creditsDuFond(fond, config).map(({ label, href }) =>
    versCopyrightOsm(href) ? { label: `${label} (openstreetmap.org/copyright)` } : { label },
  )
  return formaterCreditsTexte([...credits, { label: mentionGeo ?? '' }])
}

/**
 * La mention de source des contours (`seo.geo_attribution`, résolue par `attributionGeo`) prête
 * pour `customAttribution` : échappée comme un crédit. Absente ou blanche : `undefined`, jamais
 * une puce de séparation suivie de rien.
 */
export function formaterAttributionGeoHtml(mention: string | null | undefined): string | undefined {
  const html = formaterCreditsHtml([{ label: mention ?? '' }])
  return html === '' ? undefined : html
}
