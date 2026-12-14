// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Carte « Affichage des sections » de l'écran Graphiques (story
 * `backlog-sommaire-15-reglages-affichage-admin`) : où s'affichent les titres des sections, dans
 * quel ordre s'y rangent les graphiques (Territoires seulement), ce que montre le sommaire et où se
 * place son bouton, pour le monde de l'écran.
 *
 * Story `backlog-bandeau-6` : la disposition de la page (« Tableau de bord » ou « Bandeau latéral »)
 * vient en tête, avec ou sans section ; en bandeau latéral suivent l'ouverture des sections et la
 * section ouverte à l'arrivée. Un réglage que la disposition choisie ne lit pas est masqué, jamais
 * grisé ni effacé : il reste au brouillon et en base, et revenir à l'autre disposition le retrouve.
 *
 * Elle ne lit ni n'écrit la base : elle reçoit la présentation RÉSOLUE du brouillon et rend chaque
 * geste à l'écran (`onChange`), qui le pose dans la clé du brouillon du layout (story 14a) par
 * `reglerPresentation`. Rien n'est écrit au clic (méta-patron 13) : la barre enregistre.
 *
 * ⛔ Aucune action de création de section : l'état vide unique est porté par la liste (14b). Sans
 * section, la carte rend la disposition (elle a un effet sans section : le bandeau latéral porte
 * alors la tête et les filtres), une ligne et les liens d'aperçu.
 * ⛔ Pas de « Modifié le » : l'horodatage de `layout_config` est celui de la ligne, commun aux deux
 * mondes, et le jeton d'un monde n'est pas une date (R15-9).
 *
 * Libellés : `affichageSectionsLibelles.ts`, sous la garde de rédaction.
 */
import { useId, useState, type ReactNode } from 'react'
import { LayoutList } from 'lucide-react'
import { AdminCard, AdminToggle } from '@/components/admin/kit'
import { BadgeEnConstruction, DISPOSITIONS_EN_CONSTRUCTION } from '@/components/admin/EnConstruction'
import type { Monde } from '@/lib/appModeCore'
import {
  DISPOSITIONS,
  ORDRES,
  POSITIONS_BOUTON,
  PRESENTATION_PAR_DEFAUT,
  SECTIONS_OUVERTES,
  TITRES,
  titresEffectifs,
  type PresentationResolue,
} from '@/lib/layoutConfig'
import type { ChampPresentation } from '@/lib/admin/presentationEcran'
import { LIBELLES_AFFICHAGE_SECTIONS as L, type CibleApercu } from './affichageSectionsLibelles'

export interface AffichageSectionsCardProps {
  monde: Monde
  /** La présentation RÉSOLUE du brouillon (défauts compris) : ce que l'écran affiche. */
  presentation: PresentationResolue
  /** Le monde compte au moins une section dans le brouillon (AC2). */
  avecSections: boolean
  /**
   * Story `backlog-bandeau-6` : les sections des blocs de l'éditeur, dans l'ordre du brouillon (jamais
   * la résolution, qui aplatit une section au titre vide), proposées comme section ouverte à l'arrivée.
   */
  sections?: readonly { id: string; titre: string }[]
  /** La section ouverte à l'arrivée lue sur le brouillon brut (`sectionInitialeAffichee`) ; absente : aucune. */
  sectionInitiale?: string
  /** Aucune section du brouillon n'a de description (AC5). */
  sansDescription: boolean
  /** Monde illisible : réglages en lecture seule (AC15). */
  lectureSeule: boolean
  /** `null` : aucune valeur (« Première section qui a des données »). */
  onChange: (champ: ChampPresentation, valeur: string | boolean | null) => void
  /** Bac à sable : le lien porte le brouillon (AC10) ; sinon les réglages enregistrés (AC11). */
  previewDisponible: boolean
  /** La barre compte des modifications (aide des liens hors bac à sable, AC11). */
  modificationsEnAttente: boolean
  /** Pose sur `onglet`, ouvert au clic, la page de `cible`. */
  ouvrirApercu: (cible: CibleApercu, onglet: Window) => Promise<unknown>
  /**
   * Bac à sable : pourquoi le lien n'emporte pas les modifications (titre de section à corriger,
   * monde illisible, aperçu qui mentirait), `null` quand il les emporte ou qu'il n'y en a pas.
   * La région `aria-live` le dit : sinon l'onglet s'ouvre sur les réglages enregistrés sans un mot.
   */
  raisonSansModifications?: string | null
  /**
   * Un enregistrement est en vol : les liens sont désactivés. Un clic n'attendrait pas la capture
   * en cours, et l'onglet s'ouvrirait sur un accumulateur qui ne la porte pas encore.
   */
  enCours?: boolean
}

/** Un groupe radio de l'admin : `fieldset`, `legend`, aide liée, un `name` par groupe. */
function GroupeRadio<V extends string>({
  legende,
  aide,
  valeurs,
  valeur,
  libelle,
  aideOption,
  enConstruction,
  onChange,
}: {
  legende: string
  aide: string
  valeurs: readonly V[]
  valeur: V
  libelle: (v: V) => string
  aideOption?: (v: V) => string
  /** L'option porte le badge « En construction », cité par `aria-describedby` avant l'aide. */
  enConstruction?: (v: V) => boolean
  onChange: (v: V) => void
}) {
  const nom = useId()
  const idAide = `${nom}-aide`
  return (
    <fieldset aria-describedby={idAide} className="space-y-2">
      <legend className="text-sm font-medium text-(--admin-text)">{legende}</legend>
      <p id={idAide} className="text-xs text-(--admin-text-muted)">
        {aide}
      </p>
      {valeurs.map((v) => {
        // L'aide d'une option la DÉCRIT, elle ne la nomme pas : hors du `label`, liée par
        // `aria-describedby`, le nom accessible reste le seul libellé.
        const id = `${nom}-${v}`
        const badge = enConstruction?.(v) ?? false
        // Le statut d'abord, l'aide (longue) ensuite.
        const decrit = [badge && `${id}-construction`, aideOption && `${id}-aide`].filter(Boolean).join(' ')
        return (
          <div key={v} className="flex items-start gap-3 rounded-lg p-2 -mx-2 hover:bg-white/5 transition-colors">
            <input
              id={id}
              type="radio"
              name={nom}
              value={v}
              checked={valeur === v}
              onChange={() => onChange(v)}
              aria-describedby={decrit || undefined}
              className="w-4 h-4 mt-0.5 shrink-0 cursor-pointer"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor={id} className="block text-sm text-(--admin-text) cursor-pointer">
                  {libelle(v)}
                </label>
                {badge && <BadgeEnConstruction id={`${id}-construction`} />}
              </div>
              {aideOption && (
                <p id={`${id}-aide`} className="text-xs text-(--admin-text-muted) mt-0.5">
                  {aideOption(v)}
                </p>
              )}
            </div>
          </div>
        )
      })}
    </fieldset>
  )
}

export function AffichageSectionsCard({
  monde,
  presentation,
  avecSections,
  sections = [],
  sectionInitiale,
  sansDescription,
  lectureSeule,
  onChange,
  previewDisponible,
  modificationsEnAttente,
  ouvrirApercu,
  raisonSansModifications = null,
  enCours = false,
}: AffichageSectionsCardProps) {
  const idContenu = useId()
  const idSectionInitiale = useId()
  const [bloque, setBloque] = useState(false)

  const territoire = monde === 'territoire'
  const lateral = presentation.disposition === 'lateral'
  const ordre = territoire ? (presentation as PresentationResolue<'territoire'>).ordre : null
  const cibles: readonly CibleApercu[] = territoire ? ['territoire'] : ['espece', 'taxon']

  /**
   * ⛔ **L'onglet s'ouvre DANS le gestionnaire du clic, avant toute attente** : après un `await`
   * (enregistrement, lecture de la page cible), le `window.open` n'est plus rattaché au geste et
   * Safari le bloque. Sans `'noopener'` : avec lui, `window.open` rend `null` même quand la fenêtre
   * s'ouvre, et un blocage ne se distinguerait plus d'un succès. `opener` est coupé à la main.
   */
  const ouvrir = (cible: CibleApercu) => {
    // preview-lien-exempt: un onglet VIDE, ouvert au clic pour rester rattaché au geste ; son adresse,
    // porteuse de la charge, est posée ensuite par la porte `useAdminConfig().ouvrirPreview`.
    const onglet = window.open('', '_blank')
    if (!onglet) {
      setBloque(true)
      return
    }
    setBloque(false)
    onglet.opener = null
    void ouvrirApercu(cible, onglet)
  }

  // La région est toujours montée : un texte qui y apparaît est annoncé (AC11).
  const annonce = bloque
    ? L.aideLiens.bloque
    : previewDisponible
      ? raisonSansModifications
        ? `${L.aideLiens.sansModifications} ${raisonSansModifications}`
        : ''
      : modificationsEnAttente
        ? L.aideLiens.enAttente
        : L.aideLiens.enregistres

  // Story `backlog-bandeau-6` (D6-3) : ce que la disposition affichée laisse de côté, sans l'effacer.
  // Sous « Tableau de bord », la ligne ne parle que si un réglage du bandeau latéral a été posé.
  const conserves = lateral
    ? L.disposition.conserves.lateral
    : presentation.sections_ouvertes !== PRESENTATION_PAR_DEFAUT[monde].sections_ouvertes || sectionInitiale !== undefined
      ? L.disposition.conserves.classique
      : null

  /**
   * Masqué, jamais grisé : la valeur reste au brouillon et en base. Il ne disparaît que par
   * un choix dans « Titres des sections » ou « Disposition de la page » : le focus reste sur l'option
   * choisie. En bandeau latéral, les titres sont toujours dans la page (`titresEffectifs`).
   */
  const sousChoixOrdre: ReactNode = ordre !== null && titresEffectifs(presentation) === 'page' && (
    <GroupeRadio
      legende={L.ordre.legende}
      aide={L.ordre.aide}
      valeurs={ORDRES}
      valeur={ordre}
      libelle={(v) => L.ordre.options[v].libelle}
      aideOption={(v) => L.ordre.options[v].aide}
      onChange={(v) => onChange('ordre', v)}
    />
  )

  const reglagesTableauDeBord: ReactNode = (
    <>
      <div className="space-y-2">
        <GroupeRadio
          legende={L.titres.legende}
          aide={L.titres.aide}
          valeurs={TITRES}
          valeur={presentation.titres}
          libelle={(v) => L.titres.options[v]}
          onChange={(v) => onChange('titres', v)}
        />
        {!territoire && <p className="text-xs text-(--admin-text-muted)">{L.ordreFiches}</p>}
      </div>

      {sousChoixOrdre}

      <fieldset aria-describedby={`${idContenu}-aide`} className="space-y-3">
        <legend className="text-sm font-medium text-(--admin-text)">{L.contenu.legende}</legend>
        <p id={`${idContenu}-aide`} className="text-xs text-(--admin-text-muted)">
          {L.contenu.aide}
        </p>
        <AdminToggle
          libelle={L.contenu.description}
          aide={sansDescription ? L.contenu.sansDescription : undefined}
          actif={presentation.sommaire.description}
          disabled={lectureSeule}
          onChange={(actif) => onChange('description', actif)}
        />
        <AdminToggle
          libelle={L.contenu.pilules}
          actif={presentation.sommaire.pilules}
          disabled={lectureSeule}
          onChange={(actif) => onChange('pilules', actif)}
        />
      </fieldset>

      <GroupeRadio
        legende={L.position.legende}
        aide={L.position.aide}
        valeurs={POSITIONS_BOUTON}
        valeur={presentation.sommaire.position_bouton}
        libelle={(v) => L.position.options[v]}
        onChange={(v) => onChange('position_bouton', v)}
      />
    </>
  )

  const reglagesBandeauLateral: ReactNode = (
    <>
      {!territoire && <p className="text-xs text-(--admin-text-muted)">{L.ordreFiches}</p>}
      {sousChoixOrdre}
      <GroupeRadio
        legende={L.ouverture.legende}
        aide={L.ouverture.aide}
        valeurs={SECTIONS_OUVERTES}
        valeur={presentation.sections_ouvertes}
        libelle={(v) => L.ouverture.options[v].libelle}
        aideOption={(v) => L.ouverture.options[v].aide}
        onChange={(v) => onChange('sections_ouvertes', v)}
      />
      {/* Inerte sous « Toujours toutes » (l'accordéon est inactif) : masqué, la valeur reste. */}
      {presentation.sections_ouvertes !== 'toutes' && (
        <div className="space-y-2">
          <label htmlFor={idSectionInitiale} className="block text-sm font-medium text-(--admin-text)">
            {L.sectionInitiale.libelle}
          </label>
          <p id={`${idSectionInitiale}-aide`} className="text-xs text-(--admin-text-muted)">
            {L.sectionInitiale.aide}
          </p>
          <select
            id={idSectionInitiale}
            aria-describedby={`${idSectionInitiale}-aide`}
            value={sectionInitiale ?? ''}
            onChange={(e) => onChange('section_initiale', e.target.value === '' ? null : e.target.value)}
            className="max-w-full rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm text-(--admin-text)"
          >
            <option value="">{L.sectionInitiale.premiere}</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.titre.trim() || L.sectionInitiale.sansTitre}
              </option>
            ))}
          </select>
        </div>
      )}
      {sections.length === 1 && <p className="text-xs text-(--admin-text-muted)">{L.uneSeuleSection}</p>}
    </>
  )

  const reglages: ReactNode = (
    <fieldset
      data-testid="affichage-sections-reglages"
      disabled={lectureSeule}
      className={`space-y-5 ${lectureSeule ? 'opacity-50' : ''}`}
    >
      <legend className="sr-only">{L.titre}</legend>
      <div className="space-y-2">
        <GroupeRadio
          legende={L.disposition.legende}
          aide={L.disposition.aide}
          valeurs={DISPOSITIONS}
          valeur={presentation.disposition}
          libelle={(v) => L.disposition.options[v].libelle}
          aideOption={(v) => L.disposition.options[v].aide}
          enConstruction={(v) => DISPOSITIONS_EN_CONSTRUCTION.has(v)}
          onChange={(v) => onChange('disposition', v)}
        />
        {avecSections && conserves && <p className="text-xs text-(--admin-text-muted)">{conserves}</p>}
      </div>

      {!avecSections ? (
        <p className="text-sm text-(--admin-text-muted)">{L.vide}</p>
      ) : lateral ? (
        reglagesBandeauLateral
      ) : (
        reglagesTableauDeBord
      )}
    </fieldset>
  )

  return (
    <AdminCard titre={L.titre} icone={LayoutList}>
      {reglages}
      {/* Hors du fieldset : sur un monde illisible, les liens restent actifs et n'enregistrent rien. */}
      <div className="space-y-1">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {cibles.map((cible) => (
            <button
              key={cible}
              type="button"
              disabled={enCours}
              onClick={() => ouvrir(cible)}
              className="text-sm font-medium underline underline-offset-2 text-(--admin-text) hover:text-(--admin-text-muted) disabled:cursor-not-allowed disabled:opacity-50"
            >
              {L.liens[cible]}
            </button>
          ))}
        </div>
        <p data-testid="affichage-sections-annonce" aria-live="polite" className="text-xs text-(--admin-text-muted)">
          {annonce}
        </p>
      </div>
    </AdminCard>
  )
}
