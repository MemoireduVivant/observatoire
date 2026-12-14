// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Écran « Textes et messages » (story 12-5 ; page renommée par la story backlog-admin-14a) : les
 * pop'ups d'accueil des deux mondes, le pied de page et les mentions légales, tous dans la clé
 * `editorial`. Story backlog-admin-13c : le brouillon et la barre d'enregistrement.
 */
import { useState, useEffect, useCallback, useRef } from 'react'
import type { ResultatLot } from '@/hooks/useAdminConfig'
import { useAdminDraft, type VersLot } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminCard, ChargementAdmin, ErreurChargementAdmin } from '@/components/admin/kit'
import { X, FileText, Landmark, Leaf, ScrollText } from 'lucide-react'
import type { AdminConfig } from '@/lib/adminConfig'
import {
  deriveEditState,
  buildPopupsPayload,
  type EditorialPopupEditBlock,
} from '@/lib/editorialPopups'
import { egalProfond, versionLue } from '@/lib/adminDraft'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { loadAdminConfig } from '@/lib/data/admin'
import { CIBLE_POPUP, preparerImageAdmin } from '@/lib/imageCompression'
import { refusSvgDangereux } from '@/lib/svgSafety'

const MAX_FILE_SIZE_MB = 2
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024


/**
 * Éditeur de contenu d'une pop'up (titre + image 16:9 + texte). Présentationnel :
 * la valeur et le on/off vivent chez le parent. `disabled` grise tous les champs.
 */
function PopupContentEditor({
  block,
  onChange,
  disabled,
  idPrefix,
}: {
  block: EditorialPopupEditBlock
  onChange: (next: EditorialPopupEditBlock) => void
  disabled?: boolean
  idPrefix: string
}) {
  const [imageError, setImageError] = useState<string | null>(null)

  // ⛔ **Deux pièges de l'asynchronisme, et tous deux sont MUETS** (relevés en revue adverse
  //    le 2026-09-13, deux couches sur trois). La compression dure de 100 ms à plusieurs
  //    secondes sur une grande photo ; pendant ce temps l'admin continue de travailler.
  //
  //    1. `block` était **capturé à l'événement** : corriger le titre du popup pendant la
  //       compression le faisait DISPARAÎTRE au retour, `onChange` réémettant l'objet d'avant
  //       la frappe. Aucune erreur, aucun toast — le champ revient simplement en arrière, et
  //       l'admin conclut que l'écran perd ses saisies. La `ref` lit l'état du DERNIER rendu.
  //    2. Deux fichiers choisis coup sur coup : c'est celui qui **finit** en dernier qui
  //       gagnait, pas le plus **récent**. L'admin voyait l'aperçu du fichier abandonné, et
  //       c'est lui qui partait en base. Même mode de panne que le producteur de liens de
  //       BAS-6, consigné dans `docs/admin-config/bac-a-sable-et-preview.md` — le jeton de génération est le même remède.
  const blockRef = useRef(block)
  blockRef.current = block
  const generationRef = useRef(0)

  // Story `backlog-images-admin-config` (T3/AC4) — l'image est COMPRESSÉE avant d'entrer
  // dans la charge. Avant : `reader.readAsDataURL(file)` poussait le fichier BRUT, gonflé de
  // ×1,33 par le base64 ⇒ un JPEG de 2 Mo devenait 2,7 Mo de texte dans une colonne `jsonb`.
  // ⛔ Le plafond de 2 Mo ci-dessous porte sur le FICHIER : il ne borne pas le poids en base,
  //    et c'est précisément ce qu'on a mesuré (336,6 Ko stockés pour une bannière de popup).
  // ⚠️ Le geste est désormais ASYNCHRONE : la branche d'échec est OBLIGATOIRE, sinon un canvas
  //    indisponible laisse l'écran muet et l'admin croit son image prise en compte.
  const handleImageFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      setImageError(null)
      const file = e.target.files?.[0]
      if (!file) return
      if (file.size > MAX_FILE_SIZE_BYTES) {
        setImageError(`Fichier trop volumineux : maximum ${MAX_FILE_SIZE_MB} Mo`)
        return
      }
      const generation = ++generationRef.current
      try {
        const prete = await preparerImageAdmin(file, CIBLE_POPUP)
        // Un téléversement plus récent a été lancé pendant celui-ci : abandonner le nôtre.
        if (generation !== generationRef.current) return
        const refus = refusSvgDangereux(prete)
        if (refus) {
          setImageError(refus)
          return
        }
        // `blockRef.current`, jamais `block` : ce dernier date du déclenchement.
        onChange({ ...blockRef.current, image: prete })
      } catch {
        if (generation !== generationRef.current) return
        setImageError('Impossible de préparer l’image, réessayez avec un autre fichier')
      }
    },
    [onChange],
  )

  return (
    <div className="space-y-3">
      {/* Titre */}
      <div>
        <label htmlFor={`${idPrefix}-title`} className="block text-xs font-medium text-(--admin-text) mb-1">
          Titre du popup
        </label>
        <input
          id={`${idPrefix}-title`}
          type="text"
          value={block.title ?? ''}
          disabled={disabled}
          onChange={(e) => onChange({ ...block, title: e.target.value })}
          placeholder="Titre affiché en haut du popup (optionnel)"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-hidden focus:ring-2 input-admin disabled:opacity-50 disabled:cursor-not-allowed"
        />
      </div>

      {/* Image 16:9 */}
      <div>
        <p className="text-xs font-medium text-(--admin-text) mb-2">Image d&apos;en-tête (format 16:9 recommandé)</p>
        {block.image ? (
          <div className="relative">
            <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-gray-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={block.image} alt="Aperçu image d'accueil" className="w-full h-full object-cover" />
              <button
                onClick={() => onChange({ ...block, image: undefined })}
                disabled={disabled}
                className="absolute top-2 right-2 p-1 rounded-full bg-black/50 hover:bg-black/70 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                title="Supprimer l'image"
                aria-label="Supprimer l'image"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-xs text-(--admin-text-muted)">Cliquez sur ✕ pour supprimer l&apos;image</p>
          </div>
        ) : (
          <div>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={disabled}
              className="block text-sm text-gray-500 file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-sm file:font-medium file:cursor-pointer file:bg-gray-100 file:text-gray-700 hover:file:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
              onChange={handleImageFile}
            />
            <p className="mt-1 text-xs text-(--admin-text-muted)">PNG, JPEG ou WebP, max {MAX_FILE_SIZE_MB} Mo. L&apos;image est redimensionnée à 960 px de large, puis rognée au format 16:9 et intégrée en haut du popup.</p>
          </div>
        )}
        {imageError && <p className="mt-1 text-xs text-(--admin-danger)">{imageError}</p>}
      </div>

      {/* Texte */}
      <div>
        <label htmlFor={`${idPrefix}-content`} className="block text-xs font-medium text-(--admin-text) mb-1">
          Texte du popup
        </label>
        <textarea
          id={`${idPrefix}-content`}
          value={block.content}
          disabled={disabled}
          onChange={(e) => onChange({ ...block, content: e.target.value })}
          rows={4}
          placeholder="Texte de bienvenue affiché dans le popup (laisser vide pour ne pas afficher de popup)"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-hidden focus:ring-2 resize-y input-admin disabled:opacity-50 disabled:cursor-not-allowed"
        />
        <p className="mt-1 text-xs text-(--admin-text-muted)">Le popup s&apos;affiche uniquement si ce champ (ou une image) est renseigné et la pop&apos;up activée.</p>
      </div>
    </div>
  )
}

/**
 * Bloc complet d'une surface : en-tête (icône + libellé + on/off) puis l'éditeur de contenu.
 */
function PopupSurfaceBlock({
  label,
  icon,
  block,
  onChange,
  idPrefix,
  testId,
}: {
  label: string
  icon: React.ReactNode
  block: EditorialPopupEditBlock
  onChange: (next: EditorialPopupEditBlock) => void
  idPrefix: string
  testId?: string
}) {
  return (
    <div data-testid={testId} className="space-y-3 border border-gray-100 rounded-lg p-4 bg-gray-50/50">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm font-medium text-(--admin-text)">
          {icon}
          {label}
        </span>
        <label className="flex items-center gap-1.5 text-xs font-medium text-(--admin-text) cursor-pointer">
          <input
            type="checkbox"
            checked={block.enabled}
            onChange={(e) => onChange({ ...block, enabled: e.target.checked })}
            className="rounded border-gray-300"
          />
          Activer la pop&apos;up
        </label>
      </div>

      {block.enabled && <PopupContentEditor block={block} onChange={onChange} idPrefix={idPrefix} />}
    </div>
  )
}

/**
 * L'état de l'écran, tel que le brouillon le porte : la valeur `editorial` chargée (pied de page et
 * mentions légales y sont édités), les deux pop'ups et la case « même contenu ».
 */
interface EtatEditorial {
  editorial: AdminConfig['editorial']
  territoire: EditorialPopupEditBlock
  espece: EditorialPopupEditBlock
  sameContent: boolean
}

/**
 * La valeur `editorial` que l'écran écrit, celle de l'ancien bouton (AC9).
 *
 * ── PIERRE TOMBALE — `welcome_image` n'est plus écrit (story `backlog-images-admin-config`, AC1/D2).
 *    Mesuré le 2026-09-12 sur `bas-biodivhdf` : `GET /api/admin/config/` rendait 934 464 octets, dont
 *    98,5 % étaient DEUX copies du même JPEG de 336,6 Ko (empreintes sha256 identiques) :
 *    `editorial.welcome_image` et `editorial.popups[0].image`.
 *
 * ⚠️ LE MIROIR DU TEXTE RESTE OBLIGATOIRE, CELUI DE L'IMAGE NE L'A JAMAIS ÉTÉ, et c'est toute la
 *    raison de l'asymétrie ci-dessous :
 *      • `welcome` est `z.string()` **requis** (`adminSchemas.ts`, `editorialSchema`) ⇒ l'omettre
 *        ferait échouer la validation d'écriture. Il reste.
 *      • `welcome_image` est `imageValueOptional` ⇒ son miroir n'a jamais été nécessaire au
 *        schéma. Il part.
 *
 * ⛔ NE PAS « rétablir la symétrie » en croyant corriger un oubli. Le miroir de l'image était MORT :
 *    `resolveEditorialPopups` (`editorialPopups.ts`) rend `popups` tel quel dès qu'il est présent,
 *    et ne retombe sur `welcome_image` que si `popups` est ABSENT. Or cet écran écrit toujours
 *    `popups`.
 *
 * ⚠️ LE RETRAIT N'EST PAS COSMÉTIQUE, il est la moitié du gain. La charge part d'un spread de la
 *    valeur CHARGÉE : `saveAdminSection` fait `SET value = $2::jsonb` (remplacement total) ⇒ l'omettre
 *    l'efface en base.
 *
 * ⚠️ AC2 — le champ reste dans le SCHÉMA et reste LU : des instances antérieures à 12-5 n'ont que les
 *    champs `welcome*`, et la migration douce en dépend. On cesse de l'ÉCRIRE, jamais de le LIRE.
 */
function editorialAPoster(etat: EtatEditorial): AdminConfig['editorial'] {
  const { territoire, espece, sameContent } = etat
  const popups = buildPopupsPayload({ territoire, espece, sameContent })
  const { welcome_image: _miroirMort, ...editorialSansMiroirImage } = etat.editorial
  void _miroirMort
  return {
    ...editorialSansMiroirImage,
    welcome: territoire.content,
    welcome_title: territoire.title || undefined,
    popups,
  }
}

const VERS_LOT: Readonly<Record<string, VersLot>> = {
  editorial: (_reference, brouillon) => [{ key: 'editorial', data: editorialAPoster(brouillon as EtatEditorial) }],
}

/**
 * Story backlog-admin-14a (AC3) — `mondeEspecesPublie` : le monde Espèces est-il publié (mode réel,
 * `getAppMode()`) ? Faux, le bloc « Pop'up /especes » et la case « même contenu » ne sont PAS
 * rendus (INV-B, « grisé, pas caché », est retiré pour cette page). Leur état chargé reste dans
 * l'écran et repart tel quel à l'enregistrement : la pop'up Espèces est CONSERVÉE en base (INV-A)
 * et reprendra effet si le monde est republié.
 */
export default function EditorialPageClient({
  mondeEspecesPublie,
  previewDisponible = false,
}: {
  mondeEspecesPublie: boolean
  /** Story backlog-admin-10 (AC8) : « Prévisualiser » seulement en bac à sable, valeur SERVEUR. */
  previewDisponible?: boolean
}) {
  const [modifieLe, setModifieLe] = useState<string | null>(null)

  const draft = useAdminDraft({
    versLot: VERS_LOT,
    apresSucces: (res: ResultatLot) => {
      const ecrit = formaterModifieLe(res.updated_at?.editorial)
      if (ecrit) setModifieLe(ecrit)
    },
  })
  const { charger } = draft

  const { data, isLoading: loading, error } = useAbortableLoad((signal) => loadAdminConfig(signal), [])

  useEffect(() => {
    if (!data) return
    // Migration douce lazy (D-s2) : legacy → bloc territoire pré-rempli, espèce vide.
    const state = deriveEditState(data.config.editorial)
    charger(
      'editorial',
      {
        editorial: data.config.editorial,
        territoire: state.territoire,
        espece: state.espece,
        sameContent: state.sameContent,
      } satisfies EtatEditorial,
      versionLue(data, 'editorial'),
    )
    setModifieLe(data.updatedAt['editorial'] ?? null)
  }, [data, charger])

  const etat = draft.valeur<EtatEditorial>('editorial')

  /**
   * Un geste de l'écran. ⚠️ Comparé sur la VALEUR POSTÉE, pas sur l'état : quand « même contenu »
   * est coché, la pop'up Espèces éditée n'entre pas dans la valeur. Un geste qui ramène la valeur
   * postée à celle de la référence rend la référence : la case cochée puis décochée ne compte rien.
   */
  const modifierEtat = useCallback(
    (f: (prev: EtatEditorial) => EtatEditorial) => {
      const reference = draft.reference<EtatEditorial>('editorial')
      draft.modifier<EtatEditorial>('editorial', (prev) => {
        const suivant = f(prev)
        return reference && egalProfond(editorialAPoster(suivant), editorialAPoster(reference)) ? reference : suivant
      })
    },
    [draft],
  )
  const setTerr = useCallback(
    (territoire: EditorialPopupEditBlock) => modifierEtat((prev) => ({ ...prev, territoire })),
    [modifierEtat],
  )
  const setEsp = useCallback(
    (espece: EditorialPopupEditBlock) => modifierEtat((prev) => ({ ...prev, espece })),
    [modifierEtat],
  )

  if (loading || (data && etat === undefined)) return <ChargementAdmin hauteurs={['h-64', 'h-48']} />

  if (error !== null || !etat) return <ErreurChargementAdmin />

  const { editorial, territoire: terr, espece: esp, sameContent } = etat

  // Case « même contenu » : cocher = une entrée à 2 surfaces (référence) ; décocher
  // = scission, l'espèce démarre avec une COPIE du contenu courant (D-s3 / AC3).
  const handleToggleSameContent = (checked: boolean) =>
    modifierEtat((prev) =>
      checked
        ? { ...prev, sameContent: true }
        : {
            ...prev,
            espece: { ...prev.territoire, enabled: prev.espece.enabled || prev.territoire.enabled },
            sameContent: false,
          },
    )

  // Quand « même contenu » est coché, le bloc espèce reflète le contenu territoire
  // (référence, pas copie) — il n'est pas édité séparément.
  const especeBlock = sameContent ? terr : esp

  return (
    <>
      {/* Section Pop'ups d'accueil — PAR SURFACE (AC2, jamais une matrice) */}
      <AdminCard
        titre="Pop’ups d’accueil"
        icone={FileText}
        modifieLe={modifieLe}
        description="Affichées au premier chargement de chaque monde. Configurez une pop’up par monde, ou réutilisez le même contenu pour les deux."
      >
        {/* Bloc /territoires */}
        <PopupSurfaceBlock
          label="Pop'up /territoires"
          icon={<Landmark size={16} aria-hidden="true" style={{ color: 'var(--color-accent-ink)' }} />}
          block={terr}
          onChange={setTerr}
          idPrefix="popup-territoire"
          testId="popup-territoire-bloc"
        />

        {/* Story backlog-admin-14a (AC3) — monde Espèces non publié : ni la case « même contenu »,
            ni le bloc /especes. Ni grisés, ni inertes : absents, comme le groupe Espèces du menu. */}
        {mondeEspecesPublie && (
          <>
            {/* Case « Utiliser le même contenu pour les deux » (référence, pas copie) */}
            <label className="flex items-center gap-2 text-sm font-medium text-(--admin-text) cursor-pointer">
              <input
                type="checkbox"
                checked={sameContent}
                onChange={(e) => handleToggleSameContent(e.target.checked)}
                className="rounded border-gray-300"
              />
              Utiliser le même contenu pour les deux mondes
            </label>

            {sameContent ? (
              <div
                data-testid="popup-espece-bloc"
                className="space-y-2 border border-gray-100 rounded-lg p-4 bg-gray-50/50"
              >
                <span className="flex items-center gap-2 text-sm font-medium text-(--admin-text)">
                  <Leaf size={16} aria-hidden="true" style={{ color: 'var(--color-accent-ink)' }} />
                  Pop&apos;up /especes
                </span>
                <p className="text-xs text-(--admin-text-muted) italic">
                  Identique à la pop&apos;up /territoires (même contenu pour les deux mondes). Décochez la case ci-dessus pour la configurer séparément.
                </p>
              </div>
            ) : (
              <PopupSurfaceBlock
                label="Pop'up /especes"
                icon={<Leaf size={16} aria-hidden="true" style={{ color: 'var(--color-accent-ink)' }} />}
                block={especeBlock}
                onChange={setEsp}
                idPrefix="popup-espece"
                testId="popup-espece-bloc"
              />
            )}
          </>
        )}
      </AdminCard>

      {/* Section Textes éditoriaux — footer + mentions légales. Même clé `editorial` : même date. */}
      <AdminCard titre="Textes éditoriaux" icone={ScrollText} modifieLe={modifieLe}>
        <div className="space-y-4">
          <div>
            <label htmlFor="editorial-footer" className="block text-sm font-medium text-(--admin-text) mb-1">
              Texte du pied de page (Footer)
              <span className="ml-2 text-xs text-(--admin-text-muted) font-normal">Affiché en bas des fiches (territoires, espèces, taxons), pas sur les pages d’accueil</span>
            </label>
            <textarea
              id="editorial-footer"
              value={editorial.footer}
              onChange={(e) => {
                const footer = e.target.value
                modifierEtat((prev) => ({ ...prev, editorial: { ...prev.editorial, footer } }))
              }}
              rows={2}
              placeholder="Texte du pied de page (laisser vide pour masquer)"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-hidden focus:ring-2 resize-y input-admin"
            />
          </div>

          <div>
            <label htmlFor="editorial-legal" className="block text-sm font-medium text-(--admin-text) mb-1">
              Mentions légales
              <span className="ml-2 text-xs text-(--admin-text-muted) font-normal">Affiché sur la page /mentions-legales</span>
            </label>
            <textarea
              id="editorial-legal"
              value={editorial.legal}
              onChange={(e) => {
                const legal = e.target.value
                modifierEtat((prev) => ({ ...prev, editorial: { ...prev.editorial, legal } }))
              }}
              rows={8}
              placeholder="Contenu des mentions légales (laisser vide pour afficher un message par défaut)"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-hidden focus:ring-2 resize-y input-admin"
            />
          </div>
        </div>
      </AdminCard>

      {/* Story backlog-admin-13c : la barre remplace le bouton et le toast de la page. */}
      <SaveBar draft={draft} previewDisponible={previewDisponible} />
    </>
  )
}
