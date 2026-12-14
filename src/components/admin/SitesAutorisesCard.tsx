// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Carte « Sites autorisés à afficher vos graphiques » (story `backlog-embed-sites-autorises`,
 * D7, AC13-AC16), sur la page « Territoires › Boutons et filtres », juste sous l'option
 * « Intégrer un graphique sur un autre site ».
 *
 * La liste vit dans le brouillon de la page (clé `embed_config`) : la carte ne poste rien, elle
 * rend la liste et appelle `onChange`.
 *
 * ⚠️ **L'aide à la saisie est celle du NOYAU** (`simplifierSaisieOrigine`) : aucune seconde regex
 * ici. Elle simplifie ce que le logiciel sait corriger (URL avec page, hôte nu) ; le serveur, lui,
 * reste strict (422).
 *
 * ⛔ Ni « iframe » ni « embed » dans les libellés (cliquet `JARGON` du guide de rédaction).
 */

import { useId, useState, type FormEvent } from 'react'
import LienInterne from '@/components/LienInterne'
import { Globe } from 'lucide-react'
import { AdminCard } from '@/components/admin/kit'
import { TEINTE_LIBELLE, TEINTE_SECONDAIRE } from '@/components/admin/kit/teintes'
import { AdminNotice } from '@/components/admin/AdminNotice'
import type { HrefAdmin } from '@/components/admin/adminNav'
import {
  EMBED_MAX_ENTREES,
  normaliserOrigine,
  simplifierSaisieOrigine,
} from '@/lib/embed/embedConfigCore'

/** La page Sécurité, typée contre le registre de navigation de l'admin. */
const HREF_SECURITE: HrefAdmin = '/admin/securite'

const MESSAGES = {
  simplifiee: 'Adresse simplifiée : seul le site compte, pas la page.',
  http: 'Les sites en http ne sont pas pris en charge. Utilisez l’adresse en https.',
  joker: 'Les adresses avec * ne sont pas acceptées. Ajoutez chaque site séparément.',
  invalide: 'Cette adresse n’est pas valide. Exemple : https://www.mon-association.fr',
  doublon: 'Ce site est déjà dans la liste.',
  plein: `${EMBED_MAX_ENTREES} sites au plus.`,
} as const

export interface SitesAutorisesCardProps {
  /** Les origines du brouillon (`embed_config.frame_ancestors`). */
  liste: readonly string[]
  onChange: (liste: string[]) => void
  /** L'option « Intégrer un graphique sur un autre site » est désactivée dans le brouillon. */
  desactivee: boolean
  /** L'instance est protégée par mot de passe (valeur serveur) : la barrière prime (D2). */
  protegeeParMotDePasse: boolean
  modifieLe?: string | null
  modifiee?: boolean
}

export function SitesAutorisesCard({
  liste,
  onChange,
  desactivee,
  protegeeParMotDePasse,
  modifieLe = null,
  modifiee = false,
}: SitesAutorisesCardProps) {
  const id = useId()
  const idChamp = `${id}-champ`
  const idMessage = `${id}-message`
  const idEtat = `${id}-etat`
  const [saisie, setSaisie] = useState('')
  const [message, setMessage] = useState('')

  const plein = liste.length >= EMBED_MAX_ENTREES
  const saisieImpossible = desactivee || plein

  const ajouter = (e: FormEvent) => {
    e.preventDefault()
    if (saisieImpossible) return
    const verdict = simplifierSaisieOrigine(saisie)
    if (!verdict.ok) {
      setMessage(MESSAGES[verdict.raison])
      return
    }
    if (liste.some((o) => normaliserOrigine(o) === verdict.origine)) {
      setMessage(MESSAGES.doublon)
      return
    }
    onChange([...liste, verdict.origine])
    setSaisie('')
    setMessage(verdict.simplifiee ? MESSAGES.simplifiee : '')
  }

  const etat = desactivee
    ? 'Activez l’option ci-dessus pour choisir les sites autorisés.'
    : plein
      ? MESSAGES.plein
      : null

  return (
    <AdminCard
      titre="Sites autorisés à afficher vos graphiques"
      icone={Globe}
      modifieLe={modifieLe}
      repliable
      modifiee={modifiee}
      description="Seuls ces sites pourront afficher vos graphiques dans leurs pages. Ajoutez l’adresse du site, sans la page. Attention : www.exemple.fr et exemple.fr sont deux sites différents, ajoutez les deux si besoin."
    >
      {protegeeParMotDePasse && (
        <AdminNotice ton="avertissement">
          Votre observatoire est protégé par un mot de passe. Les visiteurs de vos sites partenaires
          verront « Contenu réservé » à la place des graphiques.{' '}
          <LienInterne href={HREF_SECURITE} className="underline">
            Modifier la protection
          </LienInterne>
        </AdminNotice>
      )}

      <div className={desactivee ? 'space-y-3 opacity-60' : 'space-y-3'}>
        {etat && (
          <p id={idEtat} className={`text-xs ${TEINTE_SECONDAIRE}`}>
            {etat}
          </p>
        )}

        <form onSubmit={ajouter} className="space-y-1">
          <label htmlFor={idChamp} className={`block text-sm ${TEINTE_LIBELLE}`}>
            Adresse du site
          </label>
          <div className="flex gap-2">
            <input
              id={idChamp}
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={saisie}
              placeholder="https://www.mon-association.fr"
              disabled={saisieImpossible}
              aria-describedby={etat ? `${idMessage} ${idEtat}` : idMessage}
              onChange={(e) => {
                setSaisie(e.target.value)
                setMessage('')
              }}
              className={`flex-1 rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm ${TEINTE_LIBELLE} font-mono focus:outline-hidden focus:ring-1 focus:ring-white/30 disabled:cursor-not-allowed`}
            />
            <button
              type="submit"
              disabled={saisieImpossible}
              className={`rounded-lg bg-white/10 px-3 py-1.5 text-sm ${TEINTE_LIBELLE} hover:bg-white/20 transition-colors disabled:cursor-not-allowed disabled:hover:bg-white/10`}
            >
              Ajouter
            </button>
          </div>
          <p id={idMessage} aria-live="polite" className={`text-xs ${TEINTE_SECONDAIRE} min-h-4`}>
            {message}
          </p>
        </form>

        {liste.length === 0 ? (
          <p className={`text-sm ${TEINTE_SECONDAIRE}`}>
            Aucun site autorisé pour l’instant. Vos graphiques ne s’affichent que sur cet observatoire.
          </p>
        ) : (
          <ul className="space-y-1">
            {liste.map((origine) => (
              <li key={origine} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-1.5">
                <span className={`font-mono text-sm ${TEINTE_LIBELLE} break-all`}>{origine}</span>
                <button
                  type="button"
                  disabled={desactivee}
                  aria-label={`Retirer ${origine}`}
                  onClick={() => onChange(liste.filter((o) => o !== origine))}
                  className={`shrink-0 rounded-lg bg-white/10 px-2 py-1 text-xs ${TEINTE_LIBELLE} hover:bg-white/20 transition-colors disabled:cursor-not-allowed disabled:hover:bg-white/10`}
                >
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className={`text-xs ${TEINTE_SECONDAIRE}`}>
          Un changement s’applique sous 30 secondes après l’enregistrement.
        </p>
      </div>
    </AdminCard>
  )
}
