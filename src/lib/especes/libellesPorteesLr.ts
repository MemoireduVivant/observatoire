// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noms de lieux des portées Liste rouge (story `backlog-lr-regionale-noms-de-lieux`).
 *
 * Le filtre de l'accueil Espèce lit « Hauts-de-France · France métropolitaine · Europe · Monde »,
 * pas « Régionale · Nationale · Européenne · Mondiale » (D1). Le nom vient de la base,
 * `taxonomie.bdc_statut_text.lb_adm_tr`, tel quel (D2) : une instance ultramarine ou
 * franco-belge affiche le sien sans qu'une ligne de code nomme un lieu.
 *
 * ⛔ Module PUR : le serveur y prend les `cd_sig` à nommer et bâtit le dictionnaire, le client y
 * lit les libellés. Ni `pool`, ni React.
 *
 * ⚠️ **Lecture à côté du verdict (INV-007)** : la répartition par portée passe par `porteeLr`, la
 * même que `lrParPorteeFromBdcRows`, mais rien ici ne choisit une ligne. Un nom de lieu ne déplace
 * ni la pilule ni le badge.
 */
import { porteeLr, normaliserRegionRef, type LigneStatut } from '@/lib/statutsNomenclature'
import type { LibellesPorteesLr } from '@/types/espece-catalogue'
import type { PorteeLrAccueil } from './filtresAccueilUrl'

type PorteeSimple = Exclude<PorteeLrAccueil, 'regionale'>
const PORTEES_SIMPLES: readonly PorteeSimple[] = ['nationale', 'europeenne', 'mondiale']

/** Les `cd_sig` des lignes Liste rouge servies, par portée. `''` : une ligne sans `cd_sig`. */
export interface CdSigParPortee {
  nationale: Set<string>
  europeenne: Set<string>
  mondiale: Set<string>
  /** Régions COURANTES seulement : le flux ne sert jamais « autre région ». */
  regions: Set<string>
}

const normaliser = (s: string | null | undefined): string => (s ?? '').trim().toUpperCase()

/**
 * Répartit les `cd_sig` des lignes LR candidates par portée, sur tout le catalogue. Une ligne sans
 * `cd_sig` compte (sous `''`) : elle empêche de nommer sa portée, puisque sa source est inconnue.
 */
export function cdSigParPortee(
  listes: Iterable<ReadonlyArray<LigneStatut> | null | undefined>,
  regionRef: readonly string[]
): CdSigParPortee {
  const region = normaliserRegionRef(regionRef)
  const out: CdSigParPortee = { nationale: new Set(), europeenne: new Set(), mondiale: new Set(), regions: new Set() }
  for (const lignes of listes) {
    if (!Array.isArray(lignes)) continue
    for (const l of lignes) {
      const p = porteeLr(l, region)
      const sig = normaliser(l.cd_sig)
      if (p === 'regionale-courante') out.regions.add(sig)
      else if (p === 'nationale' || p === 'europeenne' || p === 'mondiale') out[p].add(sig)
    }
  }
  return out
}

/** Les `cd_sig` à demander à la base (`$1`), sans doublon ni chaîne vide. */
export function cdSigANommer(sigs: CdSigParPortee): string[] {
  const tous = new Set<string>()
  for (const s of [sigs.nationale, sigs.europeenne, sigs.mondiale, sigs.regions]) for (const c of s) if (c) tous.add(c)
  return [...tous].sort()
}

/** Une ligne lue dans `bdc_statut_text`. */
export interface NomLieuBdc {
  cd_sig: string | null
  lb_adm_tr: string | null
}

/**
 * Le dictionnaire servi. Une portée simple n'est nommée que si TOUS ses `cd_sig` portent un nom et
 * qu'il n'y en a qu'un : deux noms distincts (« France métropolitaine » et « Guadeloupe ») ou un
 * `cd_sig` sans nom, et c'est le libellé générique (AC1). `null` : rien à nommer.
 */
export function construireLibellesPorteesLr(
  sigs: CdSigParPortee,
  lignes: ReadonlyArray<NomLieuBdc>
): LibellesPorteesLr | null {
  const noms = new Map<string, Set<string>>()
  for (const l of lignes) {
    const sig = normaliser(l.cd_sig)
    const nom = (l.lb_adm_tr ?? '').trim()
    if (!sig || !nom) continue
    let s = noms.get(sig)
    if (!s) noms.set(sig, (s = new Set()))
    s.add(nom)
  }
  /** Le nom unique d'un ensemble de `cd_sig`, ou `null`. */
  const nomUnique = (ensemble: ReadonlySet<string>): string | null => {
    let retenu: string | null = null
    for (const sig of ensemble) {
      const s = noms.get(sig)
      if (!s || s.size !== 1) return null
      const [nom] = s
      if (retenu !== null && retenu !== nom) return null
      retenu = nom
    }
    return retenu
  }
  const out: LibellesPorteesLr = {}
  for (const p of PORTEES_SIMPLES) {
    const nom = nomUnique(sigs[p])
    if (nom !== null) out[p] = nom
  }
  const regions: Record<string, string> = {}
  for (const sig of [...sigs.regions].sort()) {
    const nom = sig ? nomUnique(new Set([sig])) : null
    if (nom !== null) regions[sig] = nom
  }
  if (Object.keys(regions).length > 0) out.regions = regions
  return Object.keys(out).length > 0 ? out : null
}

// ─── Lecture (client) ────────────────────────────────────────────────────────

/**
 * Le nom d'une région, jamais son code (AC3) : `lb_adm_tr`, sinon « Région 32 » pour `INSEER32`.
 * ⛔ La chaîne `INSEER` ne sort jamais d'ici.
 */
export function libelleRegion(cdSig: string, libelles: LibellesPorteesLr | null | undefined): string {
  const sig = normaliser(cdSig)
  const nom = libelles?.regions?.[sig]
  if (nom) return nom
  const m = /^INSEER(.+)$/.exec(sig)
  return `Région ${m ? m[1] : sig}`
}

/**
 * Le nom de lieu d'une portée ciblée, ou `null` (pas de nom sûr). Régionale : la région désignée,
 * sinon la seule région servie ; plusieurs régions sans désignation, pas de lieu unique.
 */
export function nomLieuPortee(
  portee: PorteeLrAccueil,
  region: string | null,
  regionsServies: readonly string[],
  libelles: LibellesPorteesLr | null | undefined
): string | null {
  if (!libelles) return null
  if (portee !== 'regionale') return libelles[portee] ?? null
  const sig = region ?? (regionsServies.length === 1 ? regionsServies[0] : null)
  return sig ? (libelles.regions?.[normaliser(sig)] ?? null) : null
}
