// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState, useEffect } from 'react'
import { Lock, LayoutGrid, SlidersHorizontal, FlaskConical, MousePointerClick } from 'lucide-react'
import { useAdminDraft } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { AdminCard, ChargementAdmin, ErreurChargementAdmin, ToggleList } from '@/components/admin/kit'
// Story backlog-admin-10 (AC7) : le renvoi vers « Fonctions en test » porte la garde de sortie.
import { LienAdmin } from '@/components/admin/LienAdmin'
import type { AdminConfig } from '@/lib/adminConfig'
import { versionLue } from '@/lib/adminDraft'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { loadAdminConfig } from '@/lib/data/admin'
// Noyau PUR (`betaFlags`), jamais `betaFeatures` : cet écran est un Client Component.
import { DEFAULT_BETA_FEATURES } from '@/lib/betaFlags'
import { OPTION_BETA_FLAG } from '@/utils/shareExportHelpers'
import {
  DEFAULT_SHARE_CONFIG,
  FICHE_BOUTON_IDS,
  SHARE_TAB_IDS,
  SHARE_OPTION_IDS,
  type FicheBoutonId,
  type ShareSurface,
  type ShareTabId,
  type ShareOptionId,
} from '@/lib/shareConfig'

/**
 * Ce que pilote une ligne de composition, PAR SURFACE.
 *
 * ⚠️ `surfaces` n'est pas un détail cosmétique : montrer « Intégrer sur mon site » côté Espèces
 * serait un toggle SANS EFFET (la clé est absente de `share_config.fiche`) — le « faux choix »
 * que §4ter proscrit. Les lignes territoire-only ne sont donc pas grisées : elles sont ABSENTES.
 */
const TAB_LABELS: { key: ShareTabId; label: string; description: string; surfaces: ShareSurface[] }[] = [
  {
    key: 'partager',
    label: 'Partager : l’essentiel',
    description: 'Bouton Copier, QR code, réseaux sociaux, cartes Aller plus loin',
    surfaces: ['territoire', 'fiche'],
  },
  {
    // Les deux surfaces depuis `backlog-fiche-actions-tete-reglables` (D3) : l'export fiche existe
    // depuis 14-8 et `donnees` est dans les défauts fiche. Côté Espèces, le retirer retire aussi le
    // bouton « Télécharger » de l'en-tête (double condition de `getBoutonsTeteFiche`).
    key: 'donnees',
    label: 'Données',
    description: 'Téléchargement CSV / XLSX / GPKG / ZIP',
    surfaces: ['territoire', 'fiche'],
  },
  // `pdf` et `fiche_synthese` ne sont PAS ici : ce sont des features BETA, pilotées une seule
  // fois sur la page « Fonctions en test » (D8, story backlog-admin-14a). Leur clé de composition
  // reste présente dans `share_config` et continue de gouverner en AMONT du gate.
]

const OPTION_LABELS: { key: ShareOptionId; label: string; description: string; surfaces: ShareSurface[] }[] = [
  { key: 'qrcode', label: 'QR Code', description: 'Affichage du QR code à côté du bouton « Lien »', surfaces: ['territoire', 'fiche'] },
  { key: 'social', label: 'Réseaux sociaux & email', description: 'Boutons de partage Twitter/X, Facebook, LinkedIn, email', surfaces: ['territoire', 'fiche'] },
  {
    // 14-5 (D2) — ex-clé `share_menu.tabs.lien`, renommée. Elle n'a JAMAIS gouverné un onglet
    // depuis la fusion 14-3 : elle gouverne les Étages 1+2 de « Partager ».
    key: 'composition',
    label: 'Options de composition du lien',
    description: 'Tiroirs « Soigner l’aperçu » et « Options avancées » : image d’en-tête, message, citation, vue figée, expiration, PIN',
    surfaces: ['territoire'],
  },
  // 14-12 (D1/AC7) — « Fiche officielle » RETIRÉE du panneau (capacité mise de côté) : pas de faux
  // choix admin (docs/admin-config/share-config.md). Le TYPE `fiche_officielle` reste dans `ShareOptionId` /
  // les défauts / le shim legacy — on ne retire que sa surface de réglage et son rendu.
  { key: 'integrer', label: 'Intégrer sur mon site', description: 'Carte « Aller plus loin » : badge biodiversité + snippet HTML à coller', surfaces: ['territoire'] },
  // `presenter` absent : ligne BETA (D8), pilotée sur la page « Fonctions en test ».
]

/**
 * Les boutons de l'en-tête des fiches espèce et taxon (`share_config.fiche.boutons`, story
 * `backlog-fiche-actions-tete-reglables`). Onglet Espèces seulement : les boutons du territoire se
 * règlent dans Territoires › Boutons et filtres (`features`). Ordre = `FICHE_BOUTON_IDS`.
 */
const BOUTON_LABELS: Record<FicheBoutonId, { label: string; description: string }> = {
  telecharger: { label: 'Télécharger', description: 'Ouvre la fenêtre de partage sur l’onglet Données.' },
  partager: { label: 'Partager', description: 'Ouvre la fenêtre de partage.' },
  lien: { label: 'Lien', description: 'Copie l’adresse de la fiche, filtres compris.' },
}

/**
 * Ajoute/retire un id d'un tableau de composition — « présence = autorisé ».
 *
 * L'insertion respecte l'ordre canonique RELATIVEMENT aux ids déjà présents, plutôt que de
 * pousser en queue : réactiver un onglet le remet à sa place, et un ordre custom (écrit par
 * `?preview=` ou SQL) n'est pas détruit au premier toggle.
 */
function toggleId<T extends string>(list: T[], id: T, universe: readonly T[]): T[] {
  if (list.includes(id)) return list.filter((x) => x !== id)
  const rank = universe.indexOf(id)
  const pos = list.findIndex((x) => universe.indexOf(x) > rank)
  return pos === -1 ? [...list, id] : [...list.slice(0, pos), id, ...list.slice(pos)]
}

const SURFACE_LABEL: Record<ShareSurface, string> = {
  territoire: 'des territoires',
  fiche: 'des fiches espèces et taxons',
}

/**
 * Writer du menu de partage — PAR SURFACE (story 14-5).
 *
 * DEUX CLÉS, DEUX QUESTIONS ORTHOGONALES :
 *  - ici, la COMPOSITION (`share_config.{surface}`) : « quels onglets cette surface
 *    expose-t-elle ? » — scopée par surface, d'où les panneaux sous les sous-onglets ;
 *  - sur la page « Fonctions en test » (story backlog-admin-14a), le CYCLE DE VIE
 *    (`beta_features`) : « cette capacité est-elle mûre ? » — GLOBAL, sans surface (D8). Cet écran
 *    le LIT encore, sans l'écrire : `presenter` n'est effectif que si son flag est allumé.
 *
 * Les DEUX surfaces écrivent la MÊME clé `share_config` : l'état porte la clé ENTIÈRE, seul le
 * panneau `[surface]` est muté. Un seul POST, jamais un par surface.
 */
export default function PartagePageClient({
  surface,
  previewDisponible = false,
}: {
  surface: ShareSurface
  /** Le transport `?preview=` est actif (bac à sable) : « Prévisualiser » est rendu (AC8). */
  previewDisponible?: boolean
}) {
  // 14-4 (D13) — état BRUT DB des flags beta, en LECTURE seule depuis la story backlog-admin-14a
  // (l'avertissement « aucune option active » en dépend). Les écrire est l'affaire de « Fonctions
  // en test ».
  const [betaFeatures, setBetaFeatures] = useState<AdminConfig['beta_features']>(DEFAULT_BETA_FEATURES)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)

  /**
   * Story backlog-admin-10 (AC5, AC9) : `share_config` vit dans le BROUILLON de la page, au-dessus
   * des onglets : un réglage fait sous Territoires est toujours là après Territoires → Espèces →
   * Territoires, et la barre compte les modifications des deux surfaces. Un seul « Enregistrer »,
   * celui de la barre ; `updatedAt` (la date de dernière modif) n'avance que sur un succès.
   */
  const draft = useAdminDraft({
    // Story backlog-admin-13c : le formateur unique (fuseau Europe/Paris), plus un
    // `Intl.DateTimeFormat` local qui suivait le fuseau du navigateur et taisait le « à ».
    apresSucces: (res) => {
      const ecrit = formaterModifieLe(res.updated_at?.share_config)
      if (ecrit) setUpdatedAt(ecrit)
    },
  })
  const { charger } = draft

  const { data, isLoading: loading, error } = useAbortableLoad(
    (signal) => loadAdminConfig(signal),
    [],
  )
  const loadError = error !== null

  useEffect(() => {
    if (!data) return
    // ⚠️ Pas de repli sur `share_menu` ici : cet écran est un WRITER, il produit toujours la
    // clé cible. Un tenant qui n'a que le legacy repart des défauts, et sa première
    // sauvegarde bascule l'instance sur `share_config` (le shim ne sert plus qu'au public,
    // jusqu'à ce geste). `share_menu` n'est jamais réécrit, ni supprimé.
    charger('share_config', data.config.share_config ?? DEFAULT_SHARE_CONFIG, versionLue(data, 'share_config'))
    if (data.config.beta_features) setBetaFeatures(data.config.beta_features)
    setUpdatedAt(data.updatedAt['share_config'] ?? null)
  }, [data, charger])

  const shareConfig = draft.valeur<AdminConfig['share_config']>('share_config') ?? DEFAULT_SHARE_CONFIG
  const panneau = shareConfig[surface]

  /**
   * ⚠️ Ces handlers n'écrivent QUE `share_config` (14-5, D8). Le routage conditionnel
   * « ligne beta ⇒ écrire beta_features » (14-4, D10) a disparu d'ici : les lignes beta ne sont
   * plus dans les panneaux par surface, elles ont leur propre section. Le mapping
   * `TAB_BETA_FLAG`/`OPTION_BETA_FLAG` reste, inchangé, dans le GATE PUBLIC — c'est là qu'il
   * décide de ce qui est rendu.
   */
  const setPanneau = (next: Partial<typeof panneau>) =>
    draft.modifier<AdminConfig['share_config']>('share_config', (prev) => ({
      ...prev,
      [surface]: { ...prev[surface], ...next },
    }))

  const toggleTab = (key: ShareTabId) =>
    setPanneau({ tabs: toggleId(panneau.tabs, key, SHARE_TAB_IDS) })

  const toggleOption = (key: ShareOptionId) =>
    setPanneau({ options: { partager: toggleId(panneau.options.partager, key, SHARE_OPTION_IDS) } })

  // Champ absent (instance qui a écrit `share_config` avant lui) = les trois : la carte s'ouvre
  // avec les trois interrupteurs actifs, et le premier clic écrit le tableau complet moins l'id
  // basculé. `toggleId` rend un tableau neuf : le défaut gelé n'est jamais muté.
  const boutonsCourants: FicheBoutonId[] = shareConfig.fiche.boutons ?? [...FICHE_BOUTON_IDS]
  const toggleBouton = (key: FicheBoutonId) =>
    draft.modifier<AdminConfig['share_config']>('share_config', (prev) => ({
      ...prev,
      fiche: { ...prev.fiche, boutons: toggleId(prev.fiche.boutons ?? [...FICHE_BOUTON_IDS], key, FICHE_BOUTON_IDS) },
    }))

  // Le panneau n'existe qu'une fois le brouillon chargé : `modifier` ignore une clé jamais chargée,
  // un clic dans la fenêtre entre la lecture et l'effet de chargement serait perdu en silence.
  if (loading || (data && draft.valeur('share_config') === undefined)) {
    return <ChargementAdmin hauteurs={['h-48', 'h-48']} />
  }

  if (loadError) return <ErreurChargementAdmin />

  const tabLines = TAB_LABELS.filter((l) => l.surfaces.includes(surface))
  const optionLines = OPTION_LABELS.filter((l) => l.surfaces.includes(surface))

  /**
   * ⚠️ `presenter` est lu via l'état beta RÉSOLU, jamais via sa clé de composition (14-4,
   * correctif de revue). Sa clé reste `true` en base — Léa n'a plus de toggle pour la retirer,
   * la ligne ayant migré vers la section beta. Lire la clé brute rendrait donc cet encart
   * INATTEIGNABLE, alors même que l'écran montre le toggle éteint.
   */
  const isOptionEffective = (key: ShareOptionId) => {
    const present = panneau.options.partager.includes(key)
    const flag = OPTION_BETA_FLAG[key]
    return flag ? present && betaFeatures[flag] : present
  }
  const partageActiveButAllOptionsOff =
    panneau.tabs.includes('partager') &&
    !SHARE_OPTION_IDS.some((k) => isOptionEffective(k))
  // « Télécharger » demandé mais onglet « Données » retiré : le bouton ne s'affichera pas (D2).
  const telechargerSansDonnees = boutonsCourants.includes('telecharger') && !shareConfig.fiche.tabs.includes('donnees')

  // Story backlog-admin-13c (S3-D4) : une colonne de cartes, plus de grille de page. Les deux cartes
  // écrivent `share_config` : même date.
  return (
    <div className="space-y-6" data-testid={`partage-panel-${surface}`}>
      <p className="text-xs text-(--admin-text-muted)">
        Activez ou désactivez les onglets du modal de partage et d&apos;export {SURFACE_LABEL[surface]} et leurs options.
      </p>

      {surface === 'fiche' && (
        <AdminCard
          titre="Boutons de l’en-tête des fiches"
          icone={MousePointerClick}
          modifieLe={updatedAt}
          description="Masquer un bouton ne retire pas l’onglet correspondant de la fenêtre de partage. Les trois boutons masqués, l’en-tête n’affiche plus de cadre d’actions."
        >
          {telechargerSansDonnees && (
            <AdminNotice ton="avertissement">
              Le bouton Télécharger ne s&rsquo;affiche pas tant que l&rsquo;onglet Données est désactivé.
            </AdminNotice>
          )}

          <ToggleList
            elements={FICHE_BOUTON_IDS.map((key) => ({
              cle: key,
              libelle: BOUTON_LABELS[key].label,
              aide: BOUTON_LABELS[key].description,
              actif: boutonsCourants.includes(key),
            }))}
            onChange={(cle) => toggleBouton(cle as FicheBoutonId)}
          />
        </AdminCard>
      )}

      {/* Section 1 — Onglets du modal */}
      <AdminCard
        titre={`Onglets du modal ${SURFACE_LABEL[surface]}`}
        icone={LayoutGrid}
        modifieLe={updatedAt}
        description="Les onglets désactivés ne sont pas rendus dans la barre de navigation du modal."
      >
        {/* Ligne info Lien filtré/non filtré — toujours actif */}
        <div className="flex items-start gap-3 px-3 py-2.5 rounded-lg bg-white/5 border border-white/10">
          <Lock size={16} className="text-(--admin-text-muted) shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="text-sm font-medium text-(--admin-text)">Lien filtré / Lien entier</p>
            <p className="text-xs text-(--admin-text-muted) mt-0.5">
              Toujours actif : fonction de base du modal de partage, non paramétrable.
            </p>
          </div>
        </div>

        <ToggleList
          elements={tabLines.map(({ key, label, description }) => ({
            cle: key,
            libelle: label,
            aide: description,
            actif: panneau.tabs.includes(key),
          }))}
          onChange={(cle) => toggleTab(cle as ShareTabId)}
        />
      </AdminCard>

      {/* Section 2 — Options de l'onglet Partager */}
      <AdminCard
        titre={`Options de l’onglet « Partager » ${SURFACE_LABEL[surface]}`}
        icone={SlidersHorizontal}
        modifieLe={updatedAt}
        description={`Composants affichés dans l’onglet Partager ${SURFACE_LABEL[surface]}. Sans effet si l’onglet est désactivé ci-dessus.`}
      >
        {partageActiveButAllOptionsOff && (
          <AdminNotice ton="avertissement">
            Aucune option active : l&rsquo;onglet « Partager » se limitera au lien et à son bouton « Copier » (toujours actifs).
          </AdminNotice>
        )}

        <ToggleList
          elements={optionLines.map(({ key, label, description }) => ({
            cle: key,
            libelle: label,
            aide: description,
            actif: panneau.options.partager.includes(key),
          }))}
          onChange={(cle) => toggleOption(cle as ShareOptionId)}
        />
      </AdminCard>

      {/* Story backlog-admin-14a (AC10) — `beta_features` vit sur sa page : un renvoi, jamais un
          second écrivain. */}
      <p className="flex items-start gap-2 text-xs text-(--admin-text-muted)" data-testid="partage-renvoi-beta">
        <FlaskConical size={14} className="mt-0.5 shrink-0" style={{ color: 'var(--color-accent-ink)' }} aria-hidden="true" />
        <span>
          Le PDF, la fiche synthèse et la présentation se règlent dans{' '}
          <LienAdmin href="/admin/fonctions-en-test" className="font-medium underline">
            Fonctions en test
          </LienAdmin>
          .
        </span>
      </p>

      {/* Story backlog-admin-10 (AC6, AC9) : la barre remplace le bouton et le toast de l'écran. */}
      <SaveBar draft={draft} previewDisponible={previewDisponible} />
    </div>
  )
}
