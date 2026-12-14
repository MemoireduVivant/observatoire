// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Panneau « Territoires › Types de territoire » : les types proposés dans le sélecteur, et leur
 * ordre (`territories_config`). Page pilote du kit (story backlog-admin-09) ; story
 * backlog-admin-13c : le brouillon et la barre d'enregistrement.
 *
 * Story `backlog-territoires-5-registre-admin-chevron` (D5-3, D5-4, AC4) : la liste vient de la
 * base, résolue par la page serveur (`types`). Chaque type montre son état ; un type qui ne peut
 * pas être proposé (pas construit, sans observation, une seule zone) a son interrupteur inactif,
 * sauf s'il est déjà allumé (il s'éteint). Un type connu absent de la ligne stockée s'ajoute en
 * fin, éteint.
 */
import { useEffect, useState } from 'react'
import { Layers } from 'lucide-react'
import type { ResultatLot } from '@/hooks/useAdminConfig'
import { useAdminDraft } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminCard, ChargementAdmin, ErreurChargementAdmin } from '@/components/admin/kit'
import { SortableToggleList, LegendeInterrupteurs } from '@/components/admin/SortableToggleList'
import type { SortableItem } from '@/components/admin/SortableToggleList'
import type { AdminConfig } from '@/lib/adminConfig'
import { typesTerritoireStatuQuo, type TypeTerritoireResolu } from '@/lib/typesTerritoire'
import { volumeGrilleFine } from '@/lib/grilleMailles'
import { versionLue } from '@/lib/adminDraft'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { loadAdminConfig } from '@/lib/data/admin'

type Entree = AdminConfig['territories_config'][number]

/**
 * La valeur de départ du brouillon : la liste résolue (ordre, `enabled`, types ajoutés en fin), le
 * libellé stocké quand la ligne en porte un, sinon celui du type.
 */
function valeurDeDepart(types: readonly TypeTerritoireResolu[], stocke: AdminConfig['territories_config']): Entree[] {
  const labels = new Map(stocke.map((s) => [s.key, s.label]))
  const resolus = types.map((t) => ({ key: t.key, label: labels.get(t.key) ?? t.libelle, enabled: t.enabled, order: t.order }))
  // Une lecture dégradée de la base ne résout que les historiques : les entrées stockées qu'elle ne
  // nomme pas restent dans le brouillon, sinon un enregistrement les effacerait en silence.
  const connues = new Set(types.map((t) => t.key))
  const conservees = stocke.filter((s) => !connues.has(s.key)).map((s) => ({ ...s, order: resolus.length + s.order }))
  return [...resolus, ...conservees]
}

/**
 * Ce que l'écran dit de l'état d'un type (guide de rédaction de l'admin : aucun jargon). Un type
 * déjà proposé (allumé avant la story, compatibilité D5-3) l'est encore : la phrase dit alors ce que
 * coûte de l'éteindre, jamais « ne peut pas être proposé » sous un interrupteur allumé. Un type à
 * une seule zone se propose quand même (D8T-8) : la phrase prévient, sans bloquer.
 */
function noteEtat(t: TypeTerritoireResolu | undefined, allume: boolean): string | undefined {
  const constat =
    t?.raison === 'a_construire' ? 'Pas encore construit : demandez-le à la personne qui gère la base de données.'
    : t?.raison === 'vide' ? 'Aucune observation pour ce type de territoire.'
    : t?.raison === 'aucune_zone_dans_le_territoire' ? 'Aucune de ses zones n’est dans le territoire de l’observatoire.'
    : undefined
  const etat = constat && (allume ? `${constat} Désactivé, il ne pourra pas être réactivé.` : `${constat} Il ne peut pas être proposé.`)
  const uneZone =
    t?.avertissement === 'une_seule_zone' ? 'Une seule zone pour ce type de territoire : vos visiteurs n’y trouveront qu’une page.'
    : t?.avertissement === 'une_zone_dans_le_territoire' ? 'Une seule de ses zones est dans le territoire de l’observatoire : vos visiteurs n’y trouveront qu’une page.'
    : undefined
  const avertissement = avertissementVolume(t)
  return [etat, uneZone, avertissement].filter(Boolean).join(' ') || undefined
}

/**
 * Story `backlog-territoires-7-grilles` (D-T8, D7-6) : une grille fine (1 et 2 km) coûte cher en
 * base, et aucune observation floutée ne l'atteint. Dit dans tout état, pour qu'on le lise AVANT de
 * la demander (« à construire »). Le volume est un ordre de grandeur pour un million d'observations,
 * rapporté d'une mesure sur une autre base : l'application ne peut pas l'estimer pour l'instance.
 */
function avertissementVolume(t: TypeTerritoireResolu | undefined): string | undefined {
  const volume = volumeGrilleFine(t?.codeSource)
  if (!volume) return undefined
  return `Grille très fine : sur une base d’un million d’observations, elle occupe environ ${volume} et se construit lentement. Les observations dont la localisation est floutée n’y apparaissent pas.`
}

/** Une entrée du brouillon, sans les champs d'affichage que la liste lui ajoute. */
const versEntree = (i: SortableItem): Entree => ({ key: i.key, label: i.label, enabled: i.enabled, order: i.order })

/**
 * L'ordre STOCKÉ : l'ordre affiché, `order` réindexé. Appliqué au chargement et à chaque geste,
 * comme l'ancien bouton le faisait à l'enregistrement : le brouillon EST ce qui part au lot.
 */
const ordonner = (items: AdminConfig['territories_config']): AdminConfig['territories_config'] =>
  items.map((item, order) => ({ ...item, order }))

export function TypesTerritoirePanel({
  previewDisponible = false,
  types,
}: {
  previewDisponible?: boolean
  /** La liste résolue par la page serveur ; absente : le statu quo, calculé depuis la ligne chargée. */
  types?: TypeTerritoireResolu[]
}) {
  const [modifieLe, setModifieLe] = useState<string | null>(null)

  const draft = useAdminDraft({
    apresSucces: (res: ResultatLot) => {
      const ecrit = formaterModifieLe(res.updated_at?.territories_config)
      if (ecrit) setModifieLe(ecrit)
    },
  })
  const { charger } = draft

  const { data, isLoading: loading, error } = useAbortableLoad((signal) => loadAdminConfig(signal), [])

  useEffect(() => {
    if (!data) return
    const stocke = data.config.territories_config
    charger(
      'territories_config',
      ordonner(valeurDeDepart(types ?? typesTerritoireStatuQuo(stocke), stocke)),
      versionLue(data, 'territories_config'),
    )
    setModifieLe(data.updatedAt['territories_config'] ?? null)
  }, [data, charger, types])

  const items = draft.valeur<AdminConfig['territories_config']>('territories_config')
  const parCle = new Map((types ?? []).map((t) => [t.key, t]))
  const etatInconnu = !types || types.some((t) => t.etat === 'inconnu')

  if (loading || (data && items === undefined)) return <ChargementAdmin hauteurs={['h-32']} />

  if (error !== null || !items) return <ErreurChargementAdmin />

  return (
    <>
      <AdminCard
        titre="Types de territoire"
        icone={Layers}
        modifieLe={modifieLe}
        description={
          <>
            <p>Activer, désactiver et réordonner les types de territoire dans le sélecteur</p>
            {etatInconnu && (
              <p data-testid="etat-types-inconnu">
                L’état des types de territoire n’a pas pu être lu : ils restent tous activables.
              </p>
            )}
            <LegendeInterrupteurs />
          </>
        }
      >
        <SortableToggleList
          items={items.map((item) => {
            const t = parCle.get(item.key)
            return { ...item, activationBloquee: t ? !t.proposable : false, noteEtat: noteEtat(t, item.enabled) }
          })}
          onChange={(suivants) => draft.modifier('territories_config', () => ordonner(suivants.map(versEntree)))}
          showVisibleByDefault={false}
        />
      </AdminCard>

      {/* Story backlog-admin-13c : la barre remplace le bouton et le toast de la page. */}
      <SaveBar draft={draft} previewDisponible={previewDisponible} />
    </>
  )
}
