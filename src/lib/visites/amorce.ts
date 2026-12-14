// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ce que l'amorce du RootLayout sait faire, story `backlog-visites-1-moteur` (D1-7, D1-13, D1-17).
 *
 * L'amorce est montée sur CHAQUE page de l'instance qui a des visites. Ce module reste donc petit :
 * lire le cookie de lancement (et le supprimer), lire la progression de l'onglet, dire si la vue
 * interdit une visite. Il ne connaît ni le contenu, ni la machine, ni driver.js.
 *
 * ⚠️ Toute lecture ou écriture de stockage est sous `try/catch` : en navigation privée, données de
 * site bloquées ou capture de vignette, l'accès lève. La visite se dégrade alors en « rien ».
 */
import { useAppStore } from '@/store/useAppStore'
import {
  CLE_FAITES,
  CLE_PROGRESSION,
  COOKIE_VISITE,
  MESSAGE_VUE_SANS_VISITE,
  MOTIF_CHEMIN_INTERNE,
} from './constantes'

export interface Progression {
  parcours: string
  etape: number
  demarreeLe: string
  /**
   * La vue de départ du visiteur, chemin interne (story `backlog-visites-4-etat-visiteur`, D4-1).
   * Posée par la route dans le cookie, gardée ici le temps de la visite. Absente : le visiteur est
   * arrivé d'ailleurs, et « Revenir à ma vue de départ » n'est pas proposé.
   */
  retour?: string
}

export type Demarrage =
  | { kind: 'aucune' }
  /** Une visite était demandée, mais la vue l'interdit (`?lock=1`, présentation, preview). */
  | { kind: 'interdite' }
  | { kind: 'demarrer'; progression: Progression }

const ID_PARCOURS = /^[a-z0-9-]{1,64}$/

type AccesStockage = () => Storage | null | undefined

function lireCookie(doc: Document, nom: string): string | null {
  let brut: string
  try {
    brut = doc.cookie
  } catch {
    return null
  }
  for (const morceau of brut.split(';')) {
    const [k, ...v] = morceau.trim().split('=')
    if (k === nom) return v.join('=')
  }
  return null
}

export function supprimerCookieVisite(doc: Document): void {
  try {
    doc.cookie = `${COOKIE_VISITE}=; Max-Age=0; Path=/; SameSite=Lax`
  } catch {
    /* rien : le cookie expirera seul */
  }
}

/** Un retour qu'on peut suivre : un chemin interne, rien d'autre (ni `//ailleurs`, ni `javascript:`). */
function retourValide(v: unknown): string | null {
  return typeof v === 'string' && MOTIF_CHEMIN_INTERNE.test(v) ? v : null
}

export function lireProgression(stockage: AccesStockage): Progression | null {
  try {
    const brut = stockage()?.getItem(CLE_PROGRESSION)
    if (!brut) return null
    const p = JSON.parse(brut) as Partial<Progression>
    if (typeof p.parcours !== 'string' || !ID_PARCOURS.test(p.parcours)) return null
    if (typeof p.etape !== 'number' || !Number.isInteger(p.etape) || p.etape < 0) return null
    const lue: Progression = {
      parcours: p.parcours,
      etape: p.etape,
      demarreeLe: typeof p.demarreeLe === 'string' ? p.demarreeLe : '',
    }
    const retour = retourValide(p.retour)
    return retour ? { ...lue, retour } : lue
  } catch {
    return null
  }
}

/**
 * La valeur du cookie de lancement : l'identifiant nu, ou `{ parcours, retour }` encodé (D4-1).
 * Un retour invalide est ignoré, pas la visite ; une valeur illisible ne démarre rien.
 */
function lireLancement(brut: string): { parcours: string; retour?: string } | null {
  if (ID_PARCOURS.test(brut)) return { parcours: brut }
  try {
    const v = JSON.parse(decodeURIComponent(brut)) as { parcours?: unknown; retour?: unknown }
    if (typeof v.parcours !== 'string' || !ID_PARCOURS.test(v.parcours)) return null
    const retour = retourValide(v.retour)
    return retour ? { parcours: v.parcours, retour } : { parcours: v.parcours }
  } catch {
    return null
  }
}

export function ecrireProgression(stockage: AccesStockage, p: Progression): void {
  try {
    stockage()?.setItem(CLE_PROGRESSION, JSON.stringify(p))
  } catch {
    /* rien : la visite continue, elle ne survivra simplement pas au rechargement */
  }
}

export function effacerProgression(stockage: AccesStockage): void {
  try {
    stockage()?.removeItem(CLE_PROGRESSION)
  } catch {
    /* rien */
  }
}

/** Note une visite terminée sur ce navigateur (`localStorage`). */
export function noterVisiteFaite(stockage: AccesStockage, parcours: string): void {
  try {
    const s = stockage()
    if (!s) return
    const brut = s.getItem(CLE_FAITES)
    const faites: unknown = brut ? JSON.parse(brut) : []
    const liste = Array.isArray(faites) ? faites.filter((x): x is string => typeof x === 'string') : []
    if (!liste.includes(parcours)) liste.push(parcours)
    s.setItem(CLE_FAITES, JSON.stringify(liste))
  } catch {
    /* rien */
  }
}

/** Vue figée (`?lock=1`), mode présentation (`?view=present`) ou preview : pas de visite (D1-17). */
export function vueSansVisite(search: string): boolean {
  const p = new URLSearchParams(search)
  return p.get('lock') === '1' || p.get('view') === 'present' || p.has('preview')
}

/**
 * La page du mot de passe (`site_access`) : aucune visite n'y démarre ni n'y reste (retours du
 * 2026-11-02). Lancée derrière la barrière, la visite cherchait sa première cible sous le
 * formulaire ; le cookie de lancement y est donc laissé intact, pour la page servie après le mot
 * de passe.
 */
export function cheminSansVisite(chemin: string | null): boolean {
  return chemin !== null && (chemin === '/acces' || chemin.startsWith('/acces/'))
}

/**
 * Y a-t-il une visite à démarrer ? Le cookie de lancement l'emporte (il est consommé, même si la vue
 * interdit la visite) ; sinon, la progression de l'onglet.
 */
export function detecterVisite(env: { document: Document; session: AccesStockage; search: string }): Demarrage {
  const cookie = lireCookie(env.document, COOKIE_VISITE)
  if (cookie !== null) supprimerCookieVisite(env.document)
  const lancement = cookie !== null ? lireLancement(cookie) : null
  const progression: Progression | null = lancement
    ? { ...lancement, etape: 0, demarreeLe: new Date().toISOString() }
    : lireProgression(env.session)
  if (!progression) return { kind: 'aucune' }
  if (vueSansVisite(env.search)) return { kind: 'interdite' }
  return { kind: 'demarrer', progression }
}

/** Le toast de D1-17. */
export function annoncerVueSansVisite(): void {
  useAppStore.getState().notify({ type: 'info', message: MESSAGE_VUE_SANS_VISITE })
}
