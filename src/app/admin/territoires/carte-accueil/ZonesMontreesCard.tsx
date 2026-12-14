// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Carte « Zones montrées autour du territoire » (story `backlog-territoires-6`, AC8, AC9) : le
 * seuil de surface dans l'emprise de l'instance et les exceptions zone par zone, réglés dans le
 * brouillon de la page « Carte d'accueil » (clé `seuil_emprise`).
 *
 * L'aperçu se calcule ici, à chaque modification, par le noyau pur (`apercuType`), sur les parts que
 * rend `/api/admin/zones-emprise` pour le type choisi : il marche sur toute instance, pas seulement
 * en bac à sable (D6-5). Les noms des zones, pour la recherche, viennent de la liste ENTIÈRE du type
 * (`/api/territoires/stats` sans `?accueil=1`).
 *
 * ⛔ Le réglage choisit les zones affichées, jamais un chiffre : la carte le dit en ouverture.
 */
import { useEffect, useId, useMemo, useState } from 'react'
import { Crop } from 'lucide-react'
import { AdminCard } from '@/components/admin/kit'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { loadZonesEmprise, type ReponseZonesEmprise } from '@/lib/data/admin'
import { apercuType, type ZoneApercu } from '@/lib/seuilEmpriseApercu'
import { exceptionsDuType, type SeuilEmprise, type ZoneNommee } from '@/lib/seuilEmpriseCore'
// preview-fetch-exempt: la liste ENTIÈRE d'un type (`/api/territoires/stats?type=`, sans `?accueil=1`)
// ne varie pas sous preview : sans le paramètre de l'accueil, la route ne lit ni l'aperçu ni aucun
// réglage (story `backlog-territoires-6`, `filtreAccueilDeRequete`). Elle ne sert ici qu'à nommer les
// zones et à les chercher par leur nom.
import { loadTerritoireStats, type TerritoireStats } from '@/utils/csvLoader'

/** Un type servi, tel que la page serveur le passe : son identifiant et son libellé. */
export interface TypeZones {
  key: string
  libelle: string
}

interface ZonesMontreesCardProps {
  valeur: SeuilEmprise
  modifier: (suivant: (prev: SeuilEmprise) => SeuilEmprise) => void
  emprise: { publiee: boolean; partsCalculees: boolean }
  types: readonly TypeZones[]
  modifieLe?: string | null
  modifiee?: boolean
}

/** Combien de zones cachées l'écran liste d'abord. */
const LISTEES_AU_DEPART = 12
/** Combien de résultats de recherche l'écran propose. */
const RESULTATS_MAX = 8

const formatPart = (part: number | null) =>
  part === null ? 'part inconnue' : `${(part * 100).toLocaleString('fr-FR', { maximumFractionDigits: part < 0.01 && part > 0 ? 2 : 0 })} % dans le territoire`
const formatObs = (n: number | null) => `${(n ?? 0).toLocaleString('fr-FR')} observation${(n ?? 0) > 1 ? 's' : ''}`

/** La phrase du seuil (AC8), au défaut et sinon. */
export function phraseSeuil(seuil: number): string {
  return seuil === 0
    ? 'Montrer une zone dès qu’une part de sa surface est dans le territoire'
    : `Montrer une zone quand au moins ${seuil} % de sa surface est dans le territoire`
}

const sansZone = (liste: readonly ZoneNommee[], z: ZoneNommee) => liste.filter((x) => x.type !== z.type || x.code !== z.code)
const contient = (liste: readonly ZoneNommee[], z: ZoneNommee) => liste.some((x) => x.type === z.type && x.code === z.code)

export function ZonesMontreesCard({ valeur, modifier, emprise, types, modifieLe = null, modifiee = false }: ZonesMontreesCardProps) {
  const idSeuil = useId()
  const idPhrase = useId()
  const idType = useId()
  const idRecherche = useId()
  const [type, setType] = useState(types[0]?.key ?? 'com')
  const [reponse, setReponse] = useState<ReponseZonesEmprise | null>(null)
  const [erreurApercu, setErreurApercu] = useState(false)
  const [noms, setNoms] = useState<Record<string, TerritoireStats[]>>({})
  const [recherche, setRecherche] = useState('')
  const [toutesListees, setToutesListees] = useState(false)

  const libelleType = (cle: string) => types.find((t) => t.key === cle)?.libelle ?? 'Type de territoire'
  const actif = emprise.publiee
  const { toujours, jamais } = exceptionsDuType(valeur, type)
  const codesExceptions = useMemo(() => [...new Set([...toujours, ...jamais])].sort(), [toujours.join('|'), jamais.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps

  // Les parts du type choisi, et celles de ses exceptions. Relues quand le type ou ses exceptions
  // changent (une zone ajoutée en exception doit être retrouvée avec sa part).
  useEffect(() => {
    if (!actif) return
    const controleur = new AbortController()
    setErreurApercu(false)
    loadZonesEmprise(type, codesExceptions, controleur.signal)
      .then((r) => setReponse(r))
      .catch((e) => {
        if ((e as Error)?.name !== 'AbortError') setErreurApercu(true)
      })
    return () => controleur.abort()
  }, [actif, type, codesExceptions])

  // Les noms de toutes les zones d'un type, pour la recherche et pour nommer les exceptions.
  useEffect(() => {
    if (!actif || noms[type]) return
    const controleur = new AbortController()
    loadTerritoireStats(type, controleur.signal)
      .then((liste) => setNoms((prev) => ({ ...prev, [type]: liste })))
      .catch(() => undefined)
    return () => controleur.abort()
  }, [actif, type, noms])

  const zones = reponse?.type === type ? reponse.zones : null
  const apercu = zones ? apercuType(type, zones, valeur) : null

  /** Le nom d'une zone nommée : celui de l'aperçu, sinon de la liste du type, sinon son code. */
  const nomDe = (z: ZoneNommee): string => {
    const connue = zones && [...zones.bord, ...zones.nulles, ...zones.exceptions].find((x) => x.code === z.code && z.type === type)
    if (connue) return connue.libelle
    const liste = noms[z.type]?.find((x) => x.code === z.code)
    return liste?.nom ?? z.code
  }
  const introuvable = (z: ZoneNommee, liste: 'toujours' | 'jamais') =>
    z.type === type && apercu !== null && apercu.introuvables[liste].includes(z.code)

  const montrerToujours = (z: ZoneNommee) =>
    modifier((prev) => ({ ...prev, jamais: sansZone(prev.jamais, z), toujours: contient(prev.toujours, z) ? prev.toujours : [...prev.toujours, z] }))
  const cacherToujours = (z: ZoneNommee) =>
    modifier((prev) => ({ ...prev, toujours: sansZone(prev.toujours, z), jamais: contient(prev.jamais, z) ? prev.jamais : [...prev.jamais, z] }))
  const retirer = (z: ZoneNommee) => modifier((prev) => ({ ...prev, toujours: sansZone(prev.toujours, z), jamais: sansZone(prev.jamais, z) }))

  const resultats = useMemo(() => {
    const q = recherche.trim().toLocaleLowerCase('fr')
    if (q.length < 2) return []
    return (noms[type] ?? []).filter((z) => z.nom?.toLocaleLowerCase('fr').includes(q)).slice(0, RESULTATS_MAX)
  }, [recherche, noms, type])

  const cacheesAffichees = apercu ? (toutesListees ? apercu.cacheesListees : apercu.cacheesListees.slice(0, LISTEES_AU_DEPART)) : []

  const ligneException = (z: ZoneNommee, liste: 'toujours' | 'jamais') => (
    <li key={`${liste}-${z.type}-${z.code}`} className="flex items-center justify-between gap-3 text-sm text-(--admin-text)">
      <span className="min-w-0 truncate">
        {nomDe(z)} <span className="text-(--admin-text-muted)">({libelleType(z.type)})</span>
        {(introuvable(z, liste)) && <span className="ml-2 text-xs text-(--admin-warning)">zone introuvable</span>}
      </span>
      <button type="button" onClick={() => retirer(z)} className="shrink-0 text-xs underline text-(--admin-text-muted) hover:text-(--admin-text)">
        Retirer
      </button>
    </li>
  )

  return (
    <AdminCard
      titre="Zones montrées autour du territoire"
      icone={Crop}
      modifieLe={modifieLe}
      modifiee={modifiee}
      description="Ce que vos visiteurs voient : les zones dessinées sur la carte d’accueil et proposées dans la liste. Ce réglage choisit les zones affichées : il ne change aucun chiffre et ne retire aucune observation."
    >
      {!emprise.publiee && (
        <AdminNotice ton="info">
          Aucun contour de territoire n’est déclaré pour cet observatoire : ce réglage n’a pas encore d’effet.
        </AdminNotice>
      )}
      {emprise.publiee && !emprise.partsCalculees && (
        <AdminNotice ton="info">Les parts de surface seront calculées à la prochaine construction de la couche.</AdminNotice>
      )}

      <fieldset disabled={!actif} className={`space-y-5 ${actif ? '' : 'opacity-40'}`}>
        <legend className="sr-only">Zones montrées autour du territoire</legend>

        <div className="space-y-1">
          <label htmlFor={idSeuil} className="block text-sm font-medium text-(--admin-text)">
            Part de la surface dans le territoire, en %
          </label>
          <p id={idPhrase} className="text-xs text-(--admin-text-muted)">{phraseSeuil(valeur.seuil_pct)}</p>
          <input
            id={idSeuil}
            type="number"
            min="0"
            max="100"
            step="1"
            value={valeur.seuil_pct}
            aria-describedby={idPhrase}
            onChange={(e) => {
              const n = Math.round(Number(e.target.value))
              if (!Number.isFinite(n)) return
              modifier((prev) => ({ ...prev, seuil_pct: Math.min(100, Math.max(0, n)) }))
            }}
            className="rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm text-(--admin-text) w-28"
          />
        </div>

        <div className="rounded-xl bg-white/5 p-4 border border-white/10 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-xs font-semibold text-(--admin-text) uppercase tracking-wide">Aperçu</h3>
            <label htmlFor={idType} className="sr-only">Type de territoire de l’aperçu</label>
            <select
              id={idType}
              value={type}
              onChange={(e) => { setType(e.target.value); setToutesListees(false); setRecherche('') }}
              className="rounded-lg border border-white/20 bg-white/5 px-2 py-1 text-sm text-(--admin-text)"
            >
              {types.map((t) => <option key={t.key} value={t.key}>{t.libelle}</option>)}
            </select>
          </div>

          {actif && erreurApercu && <p className="text-sm text-(--admin-text-muted)">L’aperçu n’a pas pu être chargé. Vos réglages restent modifiables.</p>}
          {actif && reponse?.indisponible && <p className="text-sm text-(--admin-text-muted)">L’aperçu n’est pas disponible pour le moment. Vos réglages restent modifiables.</p>}
          {apercu && (
            <>
              <p className="text-sm text-(--admin-text)" aria-live="polite">
                <span className="font-semibold">{apercu.montrees.toLocaleString('fr-FR')}</span> zone{apercu.montrees > 1 ? 's' : ''} montrée{apercu.montrees > 1 ? 's' : ''},{' '}
                <span className="font-semibold">{apercu.cachees.toLocaleString('fr-FR')}</span> zone{apercu.cachees > 1 ? 's' : ''} cachée{apercu.cachees > 1 ? 's' : ''}
              </p>
              {apercu.total > 0 && apercu.montrees === 0 && (
                <AdminNotice ton="avertissement" annonce>
                  Aucune zone de ce type n’est montrée avec ce réglage : la carte et la liste de l’accueil seront vides pour ce type.
                </AdminNotice>
              )}
              {cacheesAffichees.length > 0 && (
                <ul className="space-y-1.5" aria-label="Zones cachées">
                  {cacheesAffichees.map((z: ZoneApercu) => (
                    <li key={z.code} className="flex items-center justify-between gap-3 text-sm text-(--admin-text)">
                      <span className="min-w-0 truncate">
                        {z.libelle}{' '}
                        <span className="text-(--admin-text-muted)">: {formatPart(z.part)}, {formatObs(z.nbObs)}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => montrerToujours({ type, code: z.code })}
                        className="shrink-0 text-xs underline text-(--admin-text-muted) hover:text-(--admin-text)"
                      >
                        Toujours montrer
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!toutesListees && apercu.cacheesListees.length > LISTEES_AU_DEPART && (
                <button type="button" onClick={() => setToutesListees(true)} className="text-xs underline text-(--admin-text-muted)">
                  Afficher les {apercu.cacheesListees.length - LISTEES_AU_DEPART} autres zones cachées listées
                </button>
              )}
              {apercu.cacheesNonListees > 0 && (
                <p className="text-xs text-(--admin-text-muted)">
                  Et {apercu.cacheesNonListees.toLocaleString('fr-FR')} autre{apercu.cacheesNonListees > 1 ? 's' : ''} zone{apercu.cacheesNonListees > 1 ? 's' : ''} sans surface dans le territoire, moins observée{apercu.cacheesNonListees > 1 ? 's' : ''}. Cherchez-les par leur nom ci-dessous.
                </p>
              )}
            </>
          )}
        </div>

        <div className="space-y-2">
          <label htmlFor={idRecherche} className="block text-sm font-medium text-(--admin-text)">
            Chercher une zone par son nom ({libelleType(type)})
          </label>
          <input
            id={idRecherche}
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            className="rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm text-(--admin-text) w-full max-w-sm"
          />
          {resultats.length > 0 && (
            <ul className="space-y-1.5" aria-label="Zones trouvées">
              {resultats.map((r) => (
                <li key={r.code} className="flex flex-wrap items-center justify-between gap-2 text-sm text-(--admin-text)">
                  <span className="min-w-0 truncate">{r.nom}</span>
                  <span className="flex gap-3">
                    <button type="button" onClick={() => montrerToujours({ type, code: r.code })} className="text-xs underline text-(--admin-text-muted) hover:text-(--admin-text)">
                      Toujours montrer
                    </button>
                    <button type="button" onClick={() => cacherToujours({ type, code: r.code })} className="text-xs underline text-(--admin-text-muted) hover:text-(--admin-text)">
                      Ne jamais montrer
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* admin-ui-exempt: grille INTERNE à une carte (les deux listes d'exceptions), pas une grille de page. */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-(--admin-text)">Toujours montrer</h3>
            {valeur.toujours.length === 0
              ? <p className="text-xs text-(--admin-text-muted)">Aucune zone.</p>
              : <ul className="space-y-1.5">{valeur.toujours.map((z) => ligneException(z, 'toujours'))}</ul>}
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-(--admin-text)">Ne jamais montrer</h3>
            {valeur.jamais.length === 0
              ? <p className="text-xs text-(--admin-text-muted)">Aucune zone.</p>
              : <ul className="space-y-1.5">{valeur.jamais.map((z) => ligneException(z, 'jamais'))}</ul>}
          </div>
        </div>
      </fieldset>
    </AdminCard>
  )
}
