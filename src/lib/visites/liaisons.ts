// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les liaisons d'instance d'une visite, story `backlog-visites-1-moteur` (D1-10).
 *
 * Une étape n'écrit jamais un `cd_ref` ou un code de zone en dur (ce serait une relique de tenant) :
 * elle écrit `'/espece/{{especeFilRouge}}/'`, et l'instance fournit `especeFilRouge`.
 *
 * ⛔ Une liaison absente rend le parcours ENTIER non proposé (`resoudreParcours` → `null`, la route
 * répond 404), jamais une étape qui emmènerait le visiteur sur `/espece/{{especeFilRouge}}/`.
 *
 * Sont résolus : le départ, le chemin d'une attente `route`, `siPasse.aller`, (story
 * `backlog-visites-5-v1-pnr`) la clé d'une ancre (`data-tour-cle`) et l'adresse d'un bouton de carte,
 * (story `backlog-visites-6-v2-herpeto`) le chemin du bouton d'une bulle, interne seulement, et
 * (story `backlog-visites-10-etape-resultat`) le type de zone d'un signal `pret: carte-peinte`.
 */
import type { AttenteVisite, BoutonCarte, Etape, EtapeBulle, Parcours } from './types'
import { MOTIF_CHEMIN_INTERNE } from './constantes'
import { hrefCarteRendu } from './cartes'

const MOTIF_LIAISON = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g

/** Le chemin aux liaisons remplacées, ou `null` si une liaison manque ou si le chemin sort du site. */
export function resoudreChemin(chemin: string, liaisons: Readonly<Record<string, string>>): string | null {
  const resolu = remplacer(chemin, liaisons)
  // Le départ d'un parcours finit dans l'en-tête `Location` de la route : jamais hors du site.
  if (resolu === null || !MOTIF_CHEMIN_INTERNE.test(resolu)) return null
  return resolu
}

/** Remplace les liaisons d'une valeur, ou `null` si l'une manque. Sans contrôle de forme. */
function remplacer(valeur: string, liaisons: Readonly<Record<string, string>>): string | null {
  let manque = false
  const r = valeur.replace(MOTIF_LIAISON, (_m, nom: string) => {
    const v = Object.prototype.hasOwnProperty.call(liaisons, nom) ? liaisons[nom] : undefined
    if (v === undefined || v === '') {
      manque = true
      return ''
    }
    return v
  })
  return manque ? null : r
}

/**
 * La clé d'une ancre (`data-tour-cle`), liaisons résolues (story `backlog-visites-5-v1-pnr`, D5-1) :
 * `'{{especeFilRouge}}'` désigne la ligne du Sonneur sans écrire son `cd_ref` dans l'étape.
 * `undefined` reste `undefined` ; une liaison manquante rend `null`.
 */
function resoudreCle(cle: string | undefined, liaisons: Readonly<Record<string, string>>): string | undefined | null {
  return cle === undefined ? undefined : remplacer(cle, liaisons)
}

function resoudreAttente(a: AttenteVisite, liaisons: Readonly<Record<string, string>>): AttenteVisite | null {
  if (a.type === 'route') {
    const chemin = resoudreChemin(a.chemin, liaisons)
    return chemin === null ? null : { ...a, chemin }
  }
  if (!('cle' in a) || a.cle === undefined) return a
  const cle = resoudreCle(a.cle, liaisons)
  return cle === null ? null : { ...a, cle }
}

/**
 * L'adresse d'un bouton de carte (D5-6 : la carte de fin de la V1 mène à `{{suite}}`, l'autre
 * instance). Une adresse vide ou `A_DEFINIR` reste telle quelle (la carte ne rend pas le bouton) ;
 * résolue, elle doit être rendable (`hrefCarteRendu` : sortante ou interne, jamais `javascript:`).
 */
function resoudreBouton(b: BoutonCarte, liaisons: Readonly<Record<string, string>>): BoutonCarte | null {
  if (!('href' in b) || !b.href.includes('{{')) return b
  const href = remplacer(b.href, liaisons)
  if (href === null || !hrefCarteRendu(href)) return null
  return { ...b, href }
}

function resoudreEtape(e: Etape, liaisons: Readonly<Record<string, string>>): Etape | null {
  if (e.forme === 'carte') {
    const boutons: BoutonCarte[] = []
    for (const b of e.boutons) {
      const r = resoudreBouton(b, liaisons)
      if (r === null) return null
      boutons.push(r)
    }
    return { ...e, boutons }
  }
  const attente = resoudreAttente(e.attente, liaisons)
  if (attente === null) return null
  const cle = resoudreCle(e.cle, liaisons)
  if (cle === null) return null
  let r: EtapeBulle = cle === undefined ? { ...e, attente } : { ...e, attente, cle }
  if (e.ancrePetit) {
    const clePetit = resoudreCle(e.ancrePetit.cle, liaisons)
    if (clePetit === null) return null
    r = { ...r, ancrePetit: clePetit === undefined ? e.ancrePetit : { ...e.ancrePetit, cle: clePetit } }
  }
  if (e.pret?.type === 'carte-peinte') {
    // Story `backlog-visites-10-etape-resultat` : le type de zone attendu, liaisons résolues. Non
    // résolu, l'étape attendrait en silence jusqu'au délai de secours.
    const typeZone = remplacer(e.pret.typeZone, liaisons)
    if (typeZone === null) return null
    r = { ...r, pret: { ...e.pret, typeZone } }
  }
  if (e.precharger) {
    // Story `backlog-visites-13` : un préchargement faux ne se verrait pas, il manquerait le cache.
    const typeZone = remplacer(e.precharger.typeZone, liaisons)
    const code = remplacer(e.precharger.code, liaisons)
    if (typeZone === null || code === null) return null
    r = { ...r, precharger: { ...e.precharger, typeZone, code } }
  }
  if (e.bouton) {
    const allerBouton = resoudreChemin(e.bouton.aller, liaisons)
    if (allerBouton === null) return null
    r = { ...r, bouton: { ...e.bouton, aller: allerBouton } }
  }
  if (!e.siPasse) return r
  const aller = resoudreChemin(e.siPasse.aller, liaisons)
  return aller === null ? null : { ...r, siPasse: { ...e.siPasse, aller } }
}

/** Le parcours aux chemins résolus, ou `null` s'il ne peut pas être proposé sur cette instance. */
export function resoudreParcours(p: Parcours, liaisons: Readonly<Record<string, string>>): Parcours | null {
  const depart = resoudreChemin(p.depart, liaisons)
  if (depart === null) return null
  const etapes: Etape[] = []
  for (const e of p.etapes) {
    const r = resoudreEtape(e, liaisons)
    if (r === null) return null
    etapes.push(r)
  }
  return { ...p, depart, etapes }
}
