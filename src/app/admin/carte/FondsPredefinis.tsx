// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Le contenu de la carte « Fonds de plan prédéfinis » de l'écran Cartes (story
 * backlog-fonds-libres-10, D-F1, D-F3, D-F6).
 *
 * Les fonds libres d'abord, rangés par usage (Plan, Vue aérienne, Topographie), les recommandés avant
 * les fonds en option ; les fonds MapTiler dans un bloc replié « Avec une clé d'API ». Le
 * regroupement et les badges sont DÉRIVÉS du catalogue (`groupesFondsCatalogue`, métadonnées de
 * `BasemapDef`) : rien n'est recopié ici, un fond ajouté au catalogue trouve sa place seul.
 *
 * ⚠️ Le mot « MapTiler » ne paraît que dans le bloc replié (AC8) : le titre du bloc ne le nomme pas.
 */

import { Map as IconeCarte } from 'lucide-react'
import type { AdminConfig } from '@/lib/adminConfig'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { AdminToggle } from '@/components/admin/kit'
import {
  cleMaptilerSaisie,
  clesMaptilerDivergentes,
  groupesFondsCatalogue,
  poserCleMaptiler,
  type BasemapDef,
  fondServable,
} from '@/lib/basemapConfig'
import { type CreditFond, creditsDuFond } from '@/lib/carte/creditsCarte'

type BasemapsState = AdminConfig['basemaps']

export const CLASSE_CHAMP =
  'w-full rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm text-gray-200 placeholder-gray-500 focus:outline-hidden focus:ring-1 focus:ring-white/30'

const TITRES_USAGE = {
  plan: 'Plan',
  aerien: 'Vue aérienne',
  topo: 'Topographie',
} as const satisfies Record<BasemapDef['usage'], string>

/** Le crédit d'un fond du catalogue, en lecture seule : texte, et liens construits ici. */
export function CreditsLus({ credits }: { credits: readonly CreditFond[] }) {
  return (
    <>
      {credits.map((c, i) => (
        <span key={i}>
          {i > 0 && ' | '}
          {c.href ? (
            <a href={c.href} target="_blank" rel="noopener noreferrer" className="underline">
              {c.label}
            </a>
          ) : (
            c.label
          )}
        </span>
      ))}
    </>
  )
}

/**
 * Les badges d'un fond (AC3), lus de ses métadonnées. Rendus DANS l'aide de l'`AdminToggle` (un
 * `<p>`) : que des `<span>`.
 */
function Badges({ fond }: { fond: BasemapDef }) {
  const badges = [
    fond.acces === 'libre' ? 'Libre, sans compte' : 'Service commercial, clé requise',
    ...(fond.couverture === 'france' ? ['France seule'] : []),
  ]
  return (
    <>
      <span className="mt-1 flex flex-wrap gap-1.5">
        {badges.map((b) => (
          <span key={b} className="rounded-full border border-white/20 px-2 py-0.5">
            {b}
          </span>
        ))}
      </span>
      {fond.classe === 'option' && (
        <span className="mt-1 block">Service bénévole, sans garantie de disponibilité.</span>
      )}
    </>
  )
}

/**
 * La vignette d'un fond (AC7) : une image locale, jamais une tuile chargée d'un serveur. Les fonds à
 * clé n'en ont pas (D10-3) : une icône à la place. Décorative, le nom est dans le libellé.
 */
function Vignette({ fond }: { fond: BasemapDef }) {
  const cadre = 'h-[100px] w-[160px] shrink-0 rounded-md border border-white/10'
  if (fond.acces !== 'libre') {
    return (
      <span aria-hidden="true" className={`${cadre} flex items-center justify-center bg-white/5`}>
        <IconeCarte size={28} className="text-(--admin-text-muted)" />
      </span>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- fichier statique de 320 × 200, rien à optimiser
    <img src={`/assets/basemaps/${fond.key}.webp`} alt="" width={160} height={100} loading="lazy" className={`${cadre} object-cover`} />
  )
}

function LigneFond({
  fond,
  basemaps,
  modifier,
  desactive,
}: {
  fond: BasemapDef
  basemaps: BasemapsState
  modifier: (f: (prev: BasemapsState) => BasemapsState) => void
  desactive: boolean
}) {
  const actif = basemaps.predefined.includes(fond.key)
  const sombre = (basemaps.dark_basemaps ?? []).includes(fond.key)

  const basculer = () =>
    modifier((prev) => {
      const etaitActif = prev.predefined.includes(fond.key)
      const predefined = etaitActif ? prev.predefined.filter((k) => k !== fond.key) : [...prev.predefined, fond.key]
      // Le fond par défaut désactivé : le premier fond restant le remplace.
      const defaut = prev.default === fond.key && etaitActif ? (predefined[0] ?? '') : prev.default
      return { ...prev, predefined, default: defaut }
    })

  const basculerSombre = () =>
    modifier((prev) => {
      const sombres = prev.dark_basemaps ?? []
      return {
        ...prev,
        dark_basemaps: sombres.includes(fond.key) ? sombres.filter((k) => k !== fond.key) : [...sombres, fond.key],
      }
    })

  return (
    <div data-fond={fond.key} className="flex flex-col gap-3 sm:flex-row">
      <Vignette fond={fond} />
      <div className="min-w-0 flex-1 space-y-2">
        <AdminToggle
          libelle={fond.name}
          aide={<Badges fond={fond} />}
          actif={actif}
          onChange={basculer}
          disabled={desactive}
        />
        {/* Story backlog-carte-credits-2 (AC8) : obligation de licence, figée dans le code. Affichée
            pour chaque fond, actif ou non : la vignette est une image dérivée de ses tuiles (AC7). */}
        <p className="text-xs text-(--admin-text-muted)">
          Crédit affiché sur la carte, pris en charge par l&apos;observatoire&nbsp;:{' '}
          <CreditsLus credits={creditsDuFond(fond.key, {})} />
        </p>
        {actif && (
          <div className="space-y-2">
            <input
              type="text"
              placeholder={`Libellé affiché (défaut : ${fond.name})`}
              aria-label={`Libellé affiché de ${fond.name}`}
              value={basemaps.labels[fond.key] ?? ''}
              onChange={(e) => {
                const value = e.target.value
                modifier((prev) => ({ ...prev, labels: { ...prev.labels, [fond.key]: value } }))
              }}
              className={CLASSE_CHAMP}
            />
            <AdminToggle libelle={`Fond sombre : ${fond.name}`} actif={sombre} onChange={basculerSombre} />
          </div>
        )}
      </div>
    </div>
  )
}

export function FondsPredefinis({
  basemaps,
  modifier,
  cleMaptilerEnv,
}: {
  basemaps: BasemapsState
  modifier: (f: (prev: BasemapsState) => BasemapsState) => void
  /** `MAPTILER_CONFIG.apiKey`, passée par la page : le composant reste testable. */
  cleMaptilerEnv: string
}) {
  const { groupes, commerciaux } = groupesFondsCatalogue()
  const cleSaisie = cleMaptilerSaisie(basemaps.api_keys)
  const commerciauxActifs = commerciaux.filter((b) => basemaps.predefined.includes(b.key)).length

  const aideCle =
    cleSaisie === ''
      ? cleMaptilerEnv !== ''
        ? 'Une clé est déjà posée sur le serveur. Une clé saisie ici la remplace pour ces fonds.'
        : 'Sans clé, ces fonds ne sont pas proposés aux visiteurs et ne peuvent pas être activés.'
      : 'La même clé sert aux quatre fonds.'

  return (
    <div className="space-y-6">
      {groupes.map((g) => (
        <section key={g.usage} aria-labelledby={`groupe-fonds-${g.usage}`} className="space-y-4">
          <div>
            <h3 id={`groupe-fonds-${g.usage}`} className="text-sm font-semibold text-(--admin-text)">
              {TITRES_USAGE[g.usage]}
            </h3>
            {/* D-F3 : une phrase, aucune détection d'une instance française. « Ne couvrent que la
                France » sans « vide au-delà » : la passe de la story 5 a vu le Hainaut dessiné. */}
            {g.usage === 'plan' && g.fonds.some((b) => b.couverture === 'france') && (
              <p className="mt-0.5 text-xs text-(--admin-text-muted)">
                Les fonds IGN ne couvrent que la France&nbsp;: au-delà de la frontière, ils s&apos;effacent.
                Pour un territoire transfrontalier, choisissez un autre fond.
              </p>
            )}
          </div>
          {g.fonds.map((b) => (
            <LigneFond key={b.key} fond={b} basemaps={basemaps} modifier={modifier} desactive={false} />
          ))}
        </section>
      ))}

      {commerciaux.length > 0 && (
        // D-F1 : jamais mis en avant. Replié par défaut ; son titre ne nomme pas le fournisseur.
        <details className="rounded-xl border border-white/10 bg-white/5 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-(--admin-text)">
            Avec une clé d&apos;API
            {commerciauxActifs > 0 && (
              <span className="font-normal text-(--admin-text-muted)">
                , {commerciauxActifs} {commerciauxActifs > 1 ? 'fonds activés' : 'fond activé'}
              </span>
            )}
          </summary>
          <div className="mt-4 space-y-4">
            <div className="space-y-1">
              <input
                type="text"
                placeholder="Clé MapTiler"
                aria-label="Clé MapTiler"
                aria-describedby="aide-cle-maptiler"
                value={cleSaisie}
                onChange={(e) => {
                  const valeur = e.target.value
                  modifier((prev) => ({ ...prev, api_keys: poserCleMaptiler(prev.api_keys, valeur) }))
                }}
                className={CLASSE_CHAMP}
              />
              <p id="aide-cle-maptiler" className="text-xs text-(--admin-text-muted)">
                {aideCle}
              </p>
            </div>
            {clesMaptilerDivergentes(basemaps.api_keys) && (
              <AdminNotice ton="avertissement">
                Ces fonds portent des clés différentes. La clé saisie ici les remplacera toutes.
              </AdminNotice>
            )}
            {commerciaux.map((b) => (
              <LigneFond
                key={b.key}
                fond={b}
                basemaps={basemaps}
                modifier={modifier}
                // Sans clé, on ne l'active pas ; déjà actif, on doit pouvoir l'éteindre (AC2).
                desactive={!fondServable(b.key, basemaps.api_keys, cleMaptilerEnv) && !basemaps.predefined.includes(b.key)}
              />
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
