// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * @deprecated Migration progressive vers `src/lib/data/territoires.ts` post-v0.1.0
 * (audit R1 §3.3 + story R5 AC8 — Option B retenue : statu quo + déprécation documentée).
 * Ce module reste le hub principal pour les loaders `/api/territoires/*`
 * (60+ imports actifs au 2026-04-30). Le nom historique « csv » est trompeur depuis
 * la migration PostgreSQL ; le rename est tracé dans `deferred-work.md` (R5 dette acceptée).
 */
import type { SyntheseInsee, PhenoMoisInsee, Taxonomie, ListeRouge, Statut, CalendarDay, FunnelData } from '../types'
import type { EspeceCatalogue, AncienNom, LibellesPorteesLr } from '@/types/espece-catalogue'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import { ronde1UrlsEspece, ronde1UrlsTaxon } from '@/lib/fiches/ronde1Urls'
import type { DegradeTerritoire } from '@/lib/territoireVolumeCore'
import { normaliseDegrade } from '@/lib/territoireVolumeCore'
import type { ObservationsFiltrablesPayload } from '@/lib/fiches/observationsFiltrablesQuery'
import { OBSERVATIONS_FILTRABLES_VIDE, type ObservationFiltrableRow } from '@/lib/fiches/observationsFiltrablesQuery'
import type { LieuSelection } from '@/lib/fiches/geoFilterParams'
import { hydraterObsDistinctes } from '@/lib/fiches/obsDistinctesPayload'
import { fetchApi, fetchSilent } from '@/lib/data/_fetchApi'
import { paramsZonesAccueil } from '@/lib/seuilEmpriseCore'
import { typeAvecZonesVides } from '@/lib/zonesAffichees'
// B4 — la route sert la forme compacte ; `loadCatalogueEspeces` est le SEUL traducteur.
import { decoderCatalogue, decoderLibellesPorteesLr } from '@/lib/especes/catalogueCompact'

export interface CommuneStats {
  insee: string
  nom: string
  nb_obs: number
  nb_esp: number
}

export interface TerritoireStats {
  code: string
  nom: string
  nb_obs: number
  nb_esp: number
  /** Taxons distincts, servi SEULEMENT sur une zone observée à 0 espèce (`libelleCompteEspeces`). */
  nb_taxons?: number
}

export async function loadCommunesStats(signal?: AbortSignal): Promise<CommuneStats[]> {
  return fetchApi<CommuneStats[]>('/api/communes/stats/', signal)
}

/**
 * Catalogue d'espèces global (11 340 lignes sur une base réelle au 2026-09-19) — Story 10-5.
 * Fetch unique (faceting 100 % client-side via `useCatalogueEspeces`). Aucun
 * query param : le serveur livre le catalogue complet (D6, AUCUN filtrage serveur).
 *
 * ⛔ **POINT DE TRADUCTION UNIQUE de la forme compacte** (story B4, D2). Depuis B4 la route
 * sert `{ v, sp, l, e }` — un dictionnaire de 912 lignées taxonomiques et des lignes
 * positionnelles — et **c'est ici, et nulle part ailleurs, qu'elle redevient un
 * `EspeceCatalogue[]`**. Le type ne change pas : les treize consommateurs ne voient rien, et
 * c'est délibéré — cinq d'entre eux lisent leurs champs par **indexation dynamique**
 * (`e[nameCol]`, `row[col]` : `treeSourceAdapter.ts`, `FiltresTaxoDropdowns.tsx`,
 * `EspecesPageClient.tsx`), donc **invisibles à un `grep`**.
 *
 * ⚠️ Le jour où quelqu'un écrit `fetch('/api/especes/catalogue/')` ailleurs, il reçoit la
 * forme compacte brute, `buildTreeSource` lit `e.regne`, trouve `undefined`, et **l'arbre du
 * vivant se vide sur une page par ailleurs normale**. C'est le mode d'échec muet que le dépôt
 * a déjà payé trois fois (hooks de fiche, AC16 d'A6, barre oblique de B2) — d'où la garde
 * statique `src/lib/__tests__/catalogueFormeCablage.test.ts`.
 */
export async function loadCatalogueEspeces(signal?: AbortSignal): Promise<EspeceCatalogue[]> {
  return decoderCatalogue(await fetchApi<unknown>('/api/especes/catalogue/', signal))
}

/** Le catalogue et les noms de lieux de ses portées Liste rouge (`null` : libellés génériques). */
export interface CatalogueAccueil {
  especes: EspeceCatalogue[]
  libellesLr: LibellesPorteesLr | null
}

/**
 * Story `backlog-lr-regionale-noms-de-lieux` (AC1) : la même lecture que `loadCatalogueEspeces`,
 * plus le dictionnaire `pl` du payload. Consommé par `useCatalogueEspeces` (accueil Espèce) ;
 * l'admin de l'arbre du vivant n'en a pas l'usage et garde `loadCatalogueEspeces`.
 */
export async function loadCatalogueAccueil(signal?: AbortSignal): Promise<CatalogueAccueil> {
  const payload = await fetchApi<unknown>('/api/especes/catalogue/', signal)
  return { especes: decoderCatalogue(payload), libellesLr: decoderLibellesPorteesLr(payload) }
}

/**
 * Synonymes TaxRef des espèces du site qui correspondent à `q` (story
 * `backlog-recherche-anciens-noms`). Au plus 20 lignes `{ cd_ref, ancien_nom }` ; la route
 * rend une liste vide sous 3 caractères. Consommé par `useAnciensNoms` seulement.
 */
export async function loadAnciensNoms(q: string, signal?: AbortSignal): Promise<AncienNom[]> {
  const { resultats } = await fetchApi<{ resultats: AncienNom[] }>(
    `/api/especes/anciens-noms/?q=${encodeURIComponent(q)}`,
    signal,
  )
  return resultats
}

export async function loadTerritoireSynthese(type: string, code: string, signal?: AbortSignal): Promise<SyntheseInsee[]> {
  return fetchApi<SyntheseInsee[]>(`/api/territoires/synthese/?type=${encodeURIComponent(type)}&code=${encodeURIComponent(code)}`, signal)
}

export async function loadTerritoirePheno(type: string, code: string, signal?: AbortSignal): Promise<PhenoMoisInsee[]> {
  return fetchApi<PhenoMoisInsee[]>(`/api/territoires/pheno/?type=${encodeURIComponent(type)}&code=${encodeURIComponent(code)}`, signal)
}

export async function loadTerritoirePhenoAnnuel(
  type: string,
  code: string,
  signal?: AbortSignal
): Promise<Array<{ an_obs: number; mois_obs: number; nb_obs: number }>> {
  return fetchApi(`/api/territoires/pheno-annuel/?type=${encodeURIComponent(type)}&code=${encodeURIComponent(code)}`, signal)
}

export async function loadTerritoireStatuts(type: string, code: string, signal?: AbortSignal): Promise<{ listesRouges: ListeRouge[]; statuts: Statut[] }> {
  return fetchApi<{ listesRouges: ListeRouge[]; statuts: Statut[] }>(`/api/territoires/statuts/?type=${encodeURIComponent(type)}&code=${encodeURIComponent(code)}`, signal)
}

export async function loadTerritoireTaxonomie(type: string, code: string, signal?: AbortSignal): Promise<Taxonomie[]> {
  return fetchApi<Taxonomie[]>(`/api/territoires/taxonomie/?type=${encodeURIComponent(type)}&code=${encodeURIComponent(code)}`, signal)
}

/**
 * @param empreinteAccueil empreinte du réglage des zones montrées (story `backlog-territoires-6`) :
 *        passée par la liste de l'accueil seule. Le choroplèthe, le nom de la fiche, la comparaison
 *        et le filtre par lieu de l'accueil Espèce ne la passent pas et reçoivent la liste entière.
 * @param avecVides l'accueil montre aussi les zones sans observation (story
 *        `backlog-zones-vides-2-communes`) : passé par la liste de l'accueil seule, il ajoute les
 *        zones à `nb_obs = 0`. Les quatre autres lecteurs ne le passent jamais.
 */
export async function loadTerritoireStats(
  type: string,
  signal?: AbortSignal,
  empreinteAccueil: string | null = null,
  avecVides = false,
): Promise<TerritoireStats[]> {
  return fetchApi<TerritoireStats[]>(
    `/api/territoires/stats/?type=${encodeURIComponent(type)}${paramsZonesAccueil(empreinteAccueil, avecVides && typeAvecZonesVides(type))}`,
    signal,
  )
}

/**
 * Payload du calendrier territoire. Cas nominal : `{ days }`. Cas dégradé honnête
 * (story A5) : `{ days: [], degrade }` — le territoire est trop volumineux pour être
 * agrégé au jour, ou la ceinture a coupé.
 *
 * ⛔ **Le marqueur ne doit JAMAIS être aplati en `[]`** : un tableau vide dit « aucune
 * observation », ce qui est faux sur un territoire d'un demi-million d'observations, et
 * l'utilisateur n'a alors aucun moyen de faire la différence.
 */
export interface TerritoireCalendarPayload {
  days: CalendarDay[]
  degrade?: DegradeTerritoire
}

export async function loadTerritoireCalendar(
  type: string,
  code: string,
  metric: 'obs' | 'especes' = 'obs',
  signal?: AbortSignal
): Promise<TerritoireCalendarPayload> {
  const payload = await fetchApi<Partial<TerritoireCalendarPayload> | CalendarDay[] | null>(
    `/api/territoires/calendar/?type=${encodeURIComponent(type)}&code=${encodeURIComponent(code)}&metric=${metric}`,
    signal
  )
  // ⚠️ Tolérance de FORME, pas de contrat : un déploiement en cours peut servir l'ancien
  // tableau nu pendant que le bundle est déjà le nouveau (ou l'inverse). Sans ce repli, le
  // calendrier tomberait à vide sur la fenêtre de bascule — un dégradé qu'on n'a pas décidé.
  if (Array.isArray(payload)) return { days: payload }
  // ⚠️ Le marqueur est NORMALISÉ, jamais recopié verbatim : un `degrade` sans `nbObs` servi
  // pendant une bascule faisait lever un `TypeError` au rendu de l'encart. Voir `normaliseDegrade`.
  const degrade = normaliseDegrade(payload?.degrade)
  return {
    days: Array.isArray(payload?.days) ? payload.days : [],
    ...(degrade ? { degrade } : {}),
  }
}

export async function loadTerritoireFunnel(
  type: string,
  code: string,
  signal?: AbortSignal
): Promise<FunnelData | null> {
  return fetchApi<FunnelData | null>(
    `/api/territoires/funnel/?type=${encodeURIComponent(type)}&code=${encodeURIComponent(code)}`,
    signal
  )
}

export async function loadTerritoirePoints<T = unknown>(
  type: string,
  code: string,
  signal?: AbortSignal,
): Promise<T> {
  return fetchApi<T>(
    `/api/territoires/points/?type=${encodeURIComponent(type)}&code=${encodeURIComponent(code)}`,
    signal,
  )
}

/**
 * Loader matière territoriale de fiche (Epic 15, story 15-9) — UNION cross-VM
 * `/api/{especes|taxons}/.../territoires` (route 15-5). Les composants ne fetch
 * JAMAIS directement (docs/data-loading.md) : les hooks data passent par ici.
 *
 * Dégradation honnête (D5/AC4) : route absente ou en erreur (instance non seedée,
 * VMs absentes) → `{ rows: [] }` — la fiche reste fonctionnelle, le cross-filtering
 * territorial est simplement indisponible. Le marqueur `tooLarge` (taxon géant,
 * AC4bis) est pass-through tel quel (distinct du `{ rows: [] }` nu d'AC4). Un
 * `AbortError` se PROPAGE (le hook orchestrateur l'ignore via son `signal`).
 */
function normalizeTerritoiresPayload(
  payload: Partial<TerritoiresBreakdownPayload> | null,
): TerritoiresBreakdownPayload {
  if (payload?.tooLarge) {
    return { rows: [], tooLarge: true, count: typeof payload.count === 'number' ? payload.count : 0 }
  }
  return { rows: Array.isArray(payload?.rows) ? payload!.rows : [] }
}

async function loadFicheTerritoires(url: string, signal?: AbortSignal): Promise<TerritoiresBreakdownPayload> {
  const res = await fetchSilent(url, signal)
  // D5/AC4 : 404 (route absente) / 500 → filtre territoire indisponible, fiche OK.
  if (!res.ok) return { rows: [] }
  // Guard parse : un proxy/CDN peut renvoyer du HTML avec HTTP 200 (ex. page d'erreur).
  // Un SyntaxError de JSON ne doit PAS remonter en erreur globale de la fiche (D5/AC4).
  try {
    const payload = (await res.json()) as Partial<TerritoiresBreakdownPayload> | null
    return normalizeTerritoiresPayload(payload)
  } catch {
    return { rows: [] }
  }
}

/** Matière territoriale d'une espèce (`cd_ref`) — consommée par `useFicheEspeceData`. */
export function loadEspeceTerritoires(cdRef: number, signal?: AbortSignal): Promise<TerritoiresBreakdownPayload> {
  // ⛔ Source UNIQUE d'URL (B7 / D7) — le Server Component ANNONCE cette même chaîne.
  // Slash final → anti-308 (`trailingSlash: true`, next.config.js) — AC3/INV-C.
  return loadFicheTerritoires(ronde1UrlsEspece(cdRef).territoires, signal)
}

/**
 * Story `backlog-fiche-espece-perimetre-sous-especes` (D5) : la matière d'une fiche espèce pour le
 * GROUPE de l'espèce et de ses sous-espèces (`sse=1`, groupe résolu serveur). Hors ronde 1 : ces URL
 * ne sont jamais annoncées, elles ne partent que si le visiteur choisit « avec ses sous-espèces ».
 */
export function urlGroupeEspece(cdRef: number, route: 'stats' | 'territoires' | 'journalier' | 'obs-distinctes' | 'observations', extra?: URLSearchParams): string {
  const qs = new URLSearchParams(extra)
  qs.set('sse', '1')
  // Slash final avant le `?` → anti-308 (`trailingSlash: true`, next.config.js).
  return `/api/especes/${cdRef}/${route}/?${qs.toString()}`
}

/** Matière territoriale du GROUPE (même dégradation que `loadEspeceTerritoires`). */
export function loadEspeceTerritoiresGroupe(cdRef: number, signal?: AbortSignal): Promise<TerritoiresBreakdownPayload> {
  return loadFicheTerritoires(urlGroupeEspece(cdRef, 'territoires'), signal)
}

/**
 * Flux `cd_ref × an × mois` d'une espèce et de ses sous-espèces (`/obs-distinctes/?sse=1`), avec un
 * ou plusieurs lieux d'un type, optionnels (somme de zone ; plusieurs lieux : story
 * `backlog-filtres-especes-8`). `null` ⇒ indisponible (VM absente, flux en échec) : jamais `[]` à la
 * place, un bloc afficherait « 0 obs. » partout.
 */
export async function loadEspeceObsDistinctes(
  cdRef: number,
  lieu: LieuSelection | null,
  signal?: AbortSignal,
): Promise<ObservationFiltrableRow[] | null> {
  const extra = new URLSearchParams()
  if (lieu && lieu.codes.length > 0) {
    extra.set('lieu', lieu.codes.join(','))
    extra.set('type_lieu', lieu.type)
  }
  const res = await fetchSilent(urlGroupeEspece(cdRef, 'obs-distinctes', extra), signal)
  if (!res.ok) return null
  try {
    return hydraterObsDistinctes(await res.json())
  } catch {
    return null
  }
}

/** Matière territoriale d'un taxon supra (`rang` + `cd_ref`) — consommée par `useFicheTaxonData`. */
export function loadTaxonTerritoires(
  rang: string,
  cdRef: number,
  signal?: AbortSignal,
): Promise<TerritoiresBreakdownPayload> {
  // ⛔ Source UNIQUE d'URL (B7 / D7) — le Server Component ANNONCE cette même chaîne.
  // Slash final → anti-308 (`trailingSlash: true`, next.config.js) — AC3/INV-C.
  return loadFicheTerritoires(ronde1UrlsTaxon(rang, cdRef).territoires, signal)
}

/**
 * Matière GRAIN-LIGNE filtrable d'un taxon supra (story 17-5) — contrat 17-2
 * `{ rows: ObservationFiltrableRow[], statutsParEspece, donneesPartielles? }`.
 * Consommée par `useFicheObsFiltrables` (axes taxo/LR/réglementaire). Dégradation
 * gracieuse identique à `loadFicheTerritoires` : route absente (404/500), JSON
 * illisible (proxy/CDN HTML 200), ou `donneesPartielles` → payload VIDE (les axes
 * grain-ligne se masquent via `availableAxes`, jamais d'erreur globale de fiche).
 */
export function loadTaxonObservationsFiltrables(
  rang: string,
  cdRef: number,
  signal?: AbortSignal,
): Promise<ObservationsFiltrablesPayload> {
  // Slash final → anti-308 (`trailingSlash: true`, next.config.js).
  const url = `/api/taxons/${encodeURIComponent(rang)}/${cdRef}/observations-filtrables/`
  return loadObservationsFiltrables(url, signal)
}

/**
 * Flux DISTINCT de la fiche taxon (story `backlog-comptage-obs-distinctes-3-fiches-filtrees`, D3) —
 * `null` ⇒ indisponible (VM absente, flux en échec, réponse illisible) : la fiche retombe alors sur
 * les lignes de commune, comportement d'avant la story. ⛔ Jamais `[]` à la place de `null`.
 */
export async function loadTaxonObsDistinctes(
  rang: string,
  cdRef: number,
  signal?: AbortSignal,
): Promise<ObservationFiltrableRow[] | null> {
  // Slash final → anti-308 (`trailingSlash: true`, next.config.js).
  const res = await fetchSilent(`/api/taxons/${encodeURIComponent(rang)}/${cdRef}/obs-distinctes/`, signal)
  if (!res.ok) return null
  try {
    return hydraterObsDistinctes(await res.json())
  } catch {
    return null
  }
}

async function loadObservationsFiltrables(
  url: string,
  signal?: AbortSignal,
): Promise<ObservationsFiltrablesPayload> {
  const res = await fetchSilent(url, signal)
  if (!res.ok) return OBSERVATIONS_FILTRABLES_VIDE
  try {
    const payload = (await res.json()) as Partial<ObservationsFiltrablesPayload> | null
    // Mode dégradé honnête route (17-2) : `donneesPartielles` → matière vide (pas de
    // gros dataset matérialisé) → axes grain-ligne masqués (availableAxes ⊆ [], 17-5).
    if (!payload || payload.donneesPartielles || !Array.isArray(payload.rows)) {
      return OBSERVATIONS_FILTRABLES_VIDE
    }
    return {
      rows: payload.rows,
      statutsParEspece: payload.statutsParEspece ?? {},
    }
  } catch {
    return OBSERVATIONS_FILTRABLES_VIDE
  }
}
