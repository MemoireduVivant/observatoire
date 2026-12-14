// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState, useEffect, useCallback, useRef, useId } from 'react'
import { Eye, Globe, Search, Leaf, Share2, Quote } from 'lucide-react'
import { AdminCard, AdminToggle, ChargementAdmin, ErreurChargementAdmin } from '@/components/admin/kit'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { SaveBar } from '@/components/admin/SaveBar'
import { useAdminDraft } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import type { AdminConfig } from '@/lib/adminConfig'
import { versionLue } from '@/lib/adminDraft'
import type { AppMode } from '@/lib/appMode'
import { loadAdminConfig } from '@/lib/data/admin'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { GENERIC_DATA_PROVIDER } from '@/lib/productIdentity'
import {
  CIBLE_FAVICON,
  CIBLE_LOGO,
  CIBLE_OG_IMAGE,
  preparerImageAdmin,
  type CibleCompression,
} from '@/lib/imageCompression'
import { refusSvgDangereux } from '@/lib/svgSafety'
import { lienLogo } from '@/lib/lienLogo'
import {
  LOGO_BASE_HEIGHTS,
  LOGO_MARGE_BORNES,
  LOGO_MARGE_DEFAUT,
  LOGO_SCALE_DEFAULT,
  LOGO_SCALE_MAX,
  LOGO_SCALE_MIN,
  logoHeightPx,
  logoPlafondMobilePx,
  type LogoSlot,
} from '@/lib/logoSizing'

type LogoState = AdminConfig['logo']
type FaviconState = AdminConfig['favicon']
type OgImageState = AdminConfig['og_image']
type SeoState = AdminConfig['seo']
type SeoEspece = NonNullable<SeoState['espece']>

/** Les clés que cette page écrit, une par carte (la carte Espèces écrit `seo`, comme sa voisine). */
const CLES = ['logo', 'favicon', 'og_image', 'seo'] as const

const MAX_FILE_SIZE_MB = 2
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024

const ESPECE_VIDE: SeoEspece = { title: '', subtitle: '' }

/**
 * Longueur maximale d'un champ de la carte « Crédits et citation » : la borne de `seoSchema`
 * (`adminSchemas.ts`, `.max(500)` sur les trois champs). Recopiée plutôt qu'importée : le module
 * des schémas tire une vingtaine de modules dans le bundle client.
 */
const LONGUEUR_MAX_CREDIT = 500

/**
 * L'ancre de la carte « Crédits et citation », visée par le « Reste à faire » de l'Accueil
 * (`src/lib/resteAFaire.ts`, module serveur qui ne peut pas importer ce fichier client : la même
 * chaîne y est écrite, et les deux tests la figent).
 */
const ANCRE_CREDITS = 'credits-et-citation'

const CLASSE_FICHIER =
  'block text-sm text-(--admin-text-muted) file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-sm file:font-medium file:cursor-pointer'

interface IdentitePageClientProps {
  appMode: AppMode
  /** Le transport `?preview=` est actif (bac à sable) : « Prévisualiser » est rendu. */
  previewDisponible?: boolean
}

/**
 * Le logo tel qu'il part en base : les trois échelles toujours renseignées (comportement d'avant
 * 13a). `scale_header` n'est plus proposé (backlog-admin-32, D6) mais repart tel qu'il a été lu :
 * enregistrer la carte ne le remet pas à 1 sur une ligne qui portait autre chose. Les marges
 * minimales ne sont pas remplies : absentes, l'accueil applique `LOGO_MARGE_DEFAUT`.
 */
function logoComplet(logo: LogoState): LogoState {
  return {
    ...logo,
    scale_desktop: logo.scale_desktop ?? LOGO_SCALE_DEFAULT,
    scale_mobile: logo.scale_mobile ?? LOGO_SCALE_DEFAULT,
    scale_header: logo.scale_header ?? LOGO_SCALE_DEFAULT,
  }
}

/** `seo` sans son bloc Espèces : la clé `espece` est ABSENTE, pas `undefined` (D-s1). */
function sansEspece(seo: SeoState): SeoState {
  const { espece: _espece, ...reste } = seo
  void _espece
  return reste as SeoState
}

/**
 * Identité visuelle : logo, favicon, image de partage, SEO.
 *
 * Story backlog-admin-13a (page pilote de la migration) : les quatre clés vivent dans le brouillon
 * de la page (`useAdminDraft`) et partent en UN lot par la barre d'enregistrement, chacune avec la
 * version lue. Seules les clés modifiées partent : une image inchangée n'est jamais repostée, ce
 * qui ménage le plafond d'images de la configuration.
 *
 * ⚠️ `seo` a UNE seule entrée de brouillon, que partagent la carte SEO, la carte Espèces et la
 * carte « Crédits et citation » (story backlog-admin-16, AC3) : un enregistrement poste l'objet
 * entier, aucune carte ne peut effacer les champs d'une autre, ni un champ posé en SQL hors écran.
 * L'interrupteur « Différencier par monde » se lit sur la présence de `seo.espece` (D-s1).
 */
export default function IdentitePageClient({ appMode, previewDisponible = false }: IdentitePageClientProps) {
  const [updatedAt, setUpdatedAt] = useState<Record<string, string | null>>({})
  const [fileErrors, setFileErrors] = useState<Record<string, string | null>>({})
  /** Génération du dernier téléversement lancé, PAR CHAMP (cf. `handleFile`). */
  const generationsRef = useRef<Record<string, number>>({})
  /**
   * Les champs Espèces mis de côté quand l'interrupteur s'éteint : le rallumer les rend. Sans ce
   * mémo, éteindre puis rallumer viderait les titres saisis (le brouillon ne garde que la valeur
   * qui partira en base, sans `espece`).
   */
  const especeMemo = useRef<SeoEspece>(ESPECE_VIDE)

  const draft = useAdminDraft({
    apresSucces: (res) => {
      setUpdatedAt((prev) => {
        const suivant = { ...prev }
        for (const cle of CLES) {
          const ecrit = formaterModifieLe(res.updated_at?.[cle])
          if (ecrit) suivant[cle] = ecrit
        }
        return suivant
      })
    },
  })
  const { charger, modifier } = draft

  const { data, isLoading: loading, error } = useAbortableLoad(
    (signal) => loadAdminConfig(signal),
    [],
  )
  const loadError = error !== null

  useEffect(() => {
    if (!data) return
    charger('logo', logoComplet(data.config.logo), versionLue(data, 'logo'))
    charger('favicon', data.config.favicon, versionLue(data, 'favicon'))
    charger('og_image', data.config.og_image, versionLue(data, 'og_image'))
    charger('seo', data.config.seo, versionLue(data, 'seo'))
    if (data.config.seo.espece) especeMemo.current = data.config.seo.espece
    setUpdatedAt(data.updatedAt)
  }, [data, charger])

  const logo = draft.valeur<LogoState>('logo')
  const favicon = draft.valeur<FaviconState>('favicon')
  const ogImage = draft.valeur<OgImageState>('og_image')
  const seo = draft.valeur<SeoState>('seo')

  const setLogo = (f: (l: LogoState) => LogoState) => modifier<LogoState>('logo', f)
  const setSeo = (f: (s: SeoState) => SeoState) => modifier<SeoState>('seo', f)
  const setEspece = (f: (e: SeoEspece) => SeoEspece) =>
    modifier<SeoState>('seo', (s) => ({ ...s, espece: f(s.espece ?? ESPECE_VIDE) }))

  // Story `backlog-images-admin-config` (T4/AC5, D4) — l'image est PRÉPARÉE avant d'entrer
  // dans la charge. Avant : `reader.readAsDataURL(file)` poussait le fichier BRUT, ×1,33 par
  // le base64, dans une clé de configuration lue à chaque chargement d'écran admin.
  //
  // ⛔ LA `cible` EST UN PARAMÈTRE, ET C'EST TOUT L'ENJEU DE CETTE FONCTION. Les trois champs
  //    image de cet écran passent par CE SEUL `handleFile`. Une cible unique — a fortiori la
  //    cible JPEG du popup — rastériserait le logo SVG (D4) et écraserait la transparence du
  //    favicon. Le défaut serait MUET : l'aperçu a l'air normal.
  //
  // ⚠️ Le geste est ASYNCHRONE : la branche d'échec est obligatoire, sinon un canvas
  //    indisponible laisse l'écran muet et l'admin croit son image prise en compte.
  const handleFile = useCallback(
    async (
      e: React.ChangeEvent<HTMLInputElement>,
      field: string,
      cible: CibleCompression,
      onResult: (base64: string) => void
    ) => {
      setFileErrors((prev) => ({ ...prev, [field]: null }))
      const file = e.target.files?.[0]
      if (!file) return
      if (file.size > MAX_FILE_SIZE_BYTES) {
        setFileErrors((prev) => ({ ...prev, [field]: `Fichier trop volumineux : maximum ${MAX_FILE_SIZE_MB} Mo` }))
        return
      }
      // ⛔ **Jeton de génération PAR CHAMP — sans lui, c'est le téléversement qui FINIT en
      //    dernier qui gagne, pas le plus RÉCENT.** Choisir une photo de 2 Mo comme logo puis,
      //    sans attendre, le logo définitif de 30 Ko : la compression la plus lourde se
      //    termine après la plus légère et écrase l'état. L'admin voit alors l'aperçu du
      //    fichier qu'il a abandonné, et c'est lui qui part en base — aucune branche d'échec
      //    ne se déclenche. Même mode de panne que le producteur de liens de BAS-6, consigné
      //    dans `docs/admin-config/bac-a-sable-et-preview.md`. Relevé en revue adverse le 2026-09-13.
      const generation = (generationsRef.current[field] ?? 0) + 1
      generationsRef.current[field] = generation
      const perime = () => generationsRef.current[field] !== generation
      try {
        const prete = await preparerImageAdmin(file, cible)
        if (perime()) return
        // D5/AC6 — un SVG entre TEL QUEL (D4) : c'est ici qu'on borne la voie que D4 ouvre.
        // Le refus est bruyant et NOMME la construction trouvée.
        // ⚠️ La porte AUTORITAIRE n'est pas le schéma Zod — c'est `verifierImagesEntrantes`,
        //    appelée par `saveAdminSection` (cf. l'inventaire dans `svgSafety.ts`). Ce
        //    contrôle-ci ne fait qu'éviter un aller-retour réseau.
        const refus = refusSvgDangereux(prete)
        if (refus) {
          setFileErrors((prev) => ({ ...prev, [field]: refus }))
          return
        }
        onResult(prete)
      } catch {
        if (perime()) return
        setFileErrors((prev) => ({
          ...prev,
          [field]: 'Impossible de préparer l’image, réessayez avec un autre fichier',
        }))
      }
    },
    []
  )

  // INV-B : monde espèces désactivé → bloc espèce grisé avec mention
  const especeDesactive = appMode === 'territoire'

  const pret = !loading && !!logo && !!favicon && !!ogImage && !!seo
  // Story backlog-admin-16 : le « Reste à faire » de l'Accueil vise une carte par son ancre. Les
  // cartes n'existent qu'après le chargement, le navigateur n'a donc pas pu suivre l'ancre à
  // l'arrivée : on la suit ici, une fois.
  useEffect(() => {
    if (!pret) return
    const id = window.location.hash.slice(1)
    if (id) document.getElementById(id)?.scrollIntoView()
  }, [pret])

  if (loadError) return <ErreurChargementAdmin />

  // Les cartes n'existent qu'une fois le brouillon chargé : `modifier` ignore une clé jamais
  // chargée, une saisie dans la fenêtre entre la lecture et l'effet de chargement serait perdue.
  if (!pret || !logo || !favicon || !ogImage || !seo) {
    return <ChargementAdmin hauteurs={['h-64', 'h-32', 'h-32', 'h-64']} />
  }

  // Interrupteur « Différencier par monde » (AC1) — dérivé de la présence de seo.espece (D-s1)
  const differencier = seo.espece !== undefined
  const especeFields = seo.espece ?? ESPECE_VIDE
  const basculerDifferencier = (suivant: boolean) => {
    if (suivant) {
      setSeo((s) => ({ ...s, espece: especeMemo.current }))
    } else {
      especeMemo.current = especeFields
      setSeo(sansEspece)
    }
  }

  const erreurFichier = (field: string) =>
    fileErrors[field] ? (
      <AdminNotice ton="erreur" annonce className="mt-2">
        {fileErrors[field]}
      </AdminNotice>
    ) : null

  return (
    <>
      <AdminCard titre="Logo" icone={Eye} modifieLe={updatedAt.logo}>
        <div>
          <label className="block text-sm font-medium text-(--admin-text) mb-1">
            Fichier logo (PNG, JPEG, SVG)
          </label>
          <input
            type="file"
            accept="image/png,image/jpeg,image/svg+xml"
            data-testid="fichier-logo"
            className={CLASSE_FICHIER}
            onChange={(e) =>
              handleFile(e, 'logo', CIBLE_LOGO, (b64) => setLogo((prev) => ({ ...prev, data: b64 })))
            }
          />
          {erreurFichier('logo')}
          {logo.data && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logo.data}
              alt={logo.alt || 'Aperçu logo'}
              className="mt-3 h-16 object-contain border border-gray-200 rounded p-1"
            />
          )}
        </div>

        {/* Story backlog-admin-32 (D7) — une image seule dans un lien doit dire OÙ MÈNE le
            lien : le texte alternatif devient le nom du lien dès qu'un lien est posé. */}
        <Field
          label="Texte alternatif (alt)"
          value={logo.alt}
          onChange={(v) => setLogo((prev) => ({ ...prev, alt: v }))}
          placeholder={
            lienLogo(logo.href) ? 'Ex : Site du Parc national des Écrins' : 'Ex : Logo de mon organisation'
          }
          aide={
            lienLogo(logo.href)
              ? 'Le logo est un lien : décrivez où il mène, c’est ce que lira un lecteur d’écran.'
              : undefined
          }
        />

        <Field
          label="Lien du logo"
          value={logo.href}
          onChange={(v) => setLogo((prev) => ({ ...prev, href: v }))}
          placeholder="https://www.mon-organisme.fr"
          aide="Adresse ouverte au clic sur le logo des accueils, par exemple le site de votre organisme. Laissé vide : le logo n’est pas cliquable."
        />

        <div className="space-y-3 pt-2 border-t border-gray-100">
          <div>
            <h3 className="text-sm font-semibold text-(--admin-text)">Tailles d&apos;affichage</h3>
            <p className="text-xs text-(--admin-text-muted) mt-0.5">
              Multiplicateur appliqué à la hauteur de référence de chaque emplacement.
              {' '}1 = taille par défaut.
            </p>
          </div>
          <LogoScaleSlider
            label="Accueil : bureau (≥ 1024px)"
            slot="desktop"
            value={logo.scale_desktop ?? LOGO_SCALE_DEFAULT}
            onChange={(v) => setLogo((prev) => ({ ...prev, scale_desktop: v }))}
          />
          {/* Story backlog-admin-32 (D1) — le logo mord dans la marge de son cadre. */}
          <LogoMargeChamp
            slot="desktop"
            precision="bureau"
            value={logo.marge_min_desktop}
            onChange={(v) => setLogo((prev) => ({ ...prev, marge_min_desktop: v }))}
            aide="Le logo grandit dans la marge du cadre jusqu’à cette distance du bord, puis agrandit le cadre."
          />
          <LogoScaleSlider
            label="Accueil : mobile (< 1024px)"
            slot="mobile"
            value={logo.scale_mobile ?? LOGO_SCALE_DEFAULT}
            onChange={(v) => setLogo((prev) => ({ ...prev, scale_mobile: v }))}
          />
          <LogoMargeChamp
            slot="mobile"
            precision="mobile"
            value={logo.marge_min_mobile}
            onChange={(v) => setLogo((prev) => ({ ...prev, marge_min_mobile: v }))}
            aide="Le logo grandit dans la marge de l’en-tête jusqu’à cette distance du bord, sans jamais l’agrandir."
          />
          {/* Story backlog-mobile-1 (D6) — sans cette ligne, l'écran ment à l'admin : le
              curseur ci-dessus cesse d'agir sur l'accueil au-delà du plafond. Depuis
              backlog-admin-32 (D2), le plafond suit la marge minimale mobile. */}
          <p className="text-xs text-(--admin-text-muted) -mt-2">
            Sur téléphone, l’accueil plafonne le logo à {logoPlafondMobilePx(logo.marge_min_mobile)} px de haut.
          </p>
          {/* Story backlog-admin-32 (D6) — le curseur « Bandeau flottant » est parti : il réglait
              `scale_header`, que seul un composant jamais monté lisait. Le champ reste lu et
              repart tel quel (`logoComplet`). */}
        </div>
      </AdminCard>

      <AdminCard
        titre="Favicon"
        icone={Globe}
        modifieLe={updatedAt.favicon}
        description="L’icône affichée dans l’onglet du navigateur. PNG recommandé."
      >
        <div className="space-y-2">
          <input
            type="file"
            accept="image/png,image/jpeg,image/svg+xml"
            data-testid="fichier-favicon"
            aria-label="Fichier favicon (PNG, JPEG, SVG)"
            className={CLASSE_FICHIER}
            onChange={(e) =>
              handleFile(e, 'favicon', CIBLE_FAVICON, (b64) => modifier<FaviconState>('favicon', () => ({ data: b64 })))
            }
          />
          {erreurFichier('favicon')}
          {favicon.data && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={favicon.data}
              alt="Aperçu favicon"
              className="h-8 w-8 object-contain border border-gray-200 rounded"
            />
          )}
        </div>
      </AdminCard>

      <AdminCard
        titre="Image de partage"
        icone={Share2}
        modifieLe={updatedAt.og_image}
        description="L’image affichée quand un lien de l’observatoire est partagé sur un réseau social (og:image). 1200 × 630 px recommandé. Si l’accès au site est protégé par mot de passe, aucune image n’est publiée."
      >
        <div className="space-y-2">
          <input
            type="file"
            accept="image/png,image/jpeg"
            data-testid="fichier-og-image"
            aria-label="Fichier de l’image de partage (PNG, JPEG)"
            className={CLASSE_FICHIER}
            onChange={(e) =>
              handleFile(e, 'og_image', CIBLE_OG_IMAGE, (b64) => modifier<OgImageState>('og_image', () => ({ data: b64 })))
            }
          />
          {erreurFichier('og_image')}
          {ogImage.data && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={ogImage.data}
              alt="Aperçu og:image"
              className="mt-1 max-w-xs h-20 object-contain border border-gray-200 rounded"
            />
          )}
        </div>
      </AdminCard>

      <AdminCard titre="SEO & Métadonnées" icone={Search} modifieLe={updatedAt.seo}>
        <div className="grid grid-cols-1 gap-4">
          <Field
            label="Titre du site (partagé)"
            value={seo.title}
            onChange={(v) => setSeo((p) => ({ ...p, title: v }))}
            placeholder="Mon Observatoire"
          />
          <Field
            label="Sous-titre (partagé)"
            value={seo.subtitle}
            onChange={(v) => setSeo((p) => ({ ...p, subtitle: v }))}
            placeholder="Observatoire naturaliste"
            aide="Affiché sous le titre des accueils, sur ordinateur. Sur un écran plus étroit (téléphone, tablette en portrait), il n’apparaît pas. Repris aussi dans le titre de l’onglet du navigateur."
          />
          <Field
            label="Meta description"
            value={seo.description}
            onChange={(v) => setSeo((p) => ({ ...p, description: v }))}
            placeholder="Observatoire naturaliste"
            textarea
          />
          {/* Story backlog-admin-33 (D3 à D6) : og:title, og:description, og:url et la langue sont
              partis. Le partage reprend le titre et la description ci-dessus, la langue est fixe.
              Une ligne qui les porte encore les renvoie tels quels : le brouillon `seo` est
              l'objet entier. */}
        </div>

        <div className="flex gap-6 flex-wrap">
          <div>
            <label htmlFor="seo-robots" className="block text-sm font-medium text-(--admin-text) mb-1">Indexation</label>
            <select
              id="seo-robots"
              value={seo.robots}
              onChange={(e) => setSeo((p) => ({ ...p, robots: e.target.value }))}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-hidden focus:ring-2 input-admin"
            >
              <option value="noindex">noindex (non indexé)</option>
              <option value="index">index (indexé)</option>
            </select>
          </div>
        </div>

        {/* ── Interrupteur « Différencier par monde » (AC1) ─── */}
        <div className="pt-3 border-t border-gray-100">
          <AdminToggle
            libelle="Différencier par monde"
            aide="Activé : un titre et un sous-titre propres au monde Espèces se déplient. Désactivé : les surfaces Espèces utilisent le jeu partagé."
            actif={differencier}
            onChange={basculerDifferencier}
            controle="seo-espece-bloc"
          />
        </div>
      </AdminCard>

      {/* ── Bloc Espèces (dépliable), même clé `seo` que la carte du dessus ── */}
      {differencier && (
        <div
          id="seo-espece-bloc"
          data-testid="seo-espece-bloc"
          className={especeDesactive ? 'opacity-50 pointer-events-none' : undefined}
        >
          <AdminCard
            titre="Identité : monde Espèces"
            icone={Leaf}
            modifieLe={updatedAt.seo}
            description={
              especeDesactive
                ? 'Monde Espèces désactivé : configuration conservée, réactivable sans perte.'
                : undefined
            }
          >
            <div className="grid grid-cols-1 gap-4">
              <Field
                label="Titre Espèces"
                value={especeFields.title}
                onChange={(v) => setEspece((p) => ({ ...p, title: v }))}
                placeholder={seo.title || 'Mon Observatoire'}
              />
              <Field
                label="Sous-titre Espèces"
                value={especeFields.subtitle}
                onChange={(v) => setEspece((p) => ({ ...p, subtitle: v }))}
                placeholder={seo.subtitle || 'Observatoire naturaliste'}
                aide="Affiché sous le titre de l’accueil Espèces, sur ordinateur. Sur un écran plus étroit (téléphone, tablette en portrait), il n’apparaît pas. Repris aussi dans le titre de l’onglet du navigateur."
              />
            </div>

            <p className="text-xs text-(--admin-text-muted)">
              Vide = retombe sur le jeu partagé (fallback champ par champ).
            </p>
          </AdminCard>
        </div>
      )}

      {/* ── Crédits et citation (story backlog-admin-16) : même clé `seo` que la carte SEO (AC3) ── */}
      <div id={ANCRE_CREDITS} className="scroll-mt-6">
        <AdminCard
          titre="Crédits et citation"
          icone={Quote}
          modifieLe={updatedAt.seo}
          description="Ce que vos visiteurs voient : vos crédits dans la citation qu’ils copient, en tête de chaque fichier qu’ils exportent, et sur les cartes de territoire."
        >
          <ChampCredit
            id="seo-citation-author"
            libelle="Auteur de la citation"
            aide="Repris dans la citation (APA, BibTeX) que vos visiteurs copient depuis le menu de partage. Laissé vide : « Observatoire naturaliste »."
            valeur={seo.citation_author ?? ''}
            onChange={(v) => setSeo((p) => ({ ...p, citation_author: v }))}
            placeholder="Observatoire naturaliste"
          />
          <ChampCredit
            id="seo-data-provider"
            libelle="Source des observations"
            aide="Écrite en tête de chaque fichier exporté (tableur, archive, GeoPackage, GeoJSON, données d’un graphique). Par défaut : GeoNature. Si vos données viennent d’ailleurs (GBIF, SINP…), remplacez-la."
            valeur={seo.data_provider ?? ''}
            onChange={(v) => setSeo((p) => ({ ...p, data_provider: v }))}
            // Vide, les exports écrivent ce défaut (`|| GENERIC_DATA_PROVIDER`) : on le montre.
            placeholder={GENERIC_DATA_PROVIDER}
          />
          <ChampCredit
            id="seo-geo-attribution"
            libelle="Source des contours"
            // ⛔ Aucun défaut, jamais la source des observations (`src/lib/attributionGeo.ts`).
            aide="Affichée dans le panneau « i » des cartes de territoire. Obligatoire si vos contours viennent d’OpenStreetMap (licence ODbL). Laissée vide : aucune mention. Ce n’est pas la source des observations."
            valeur={seo.geo_attribution ?? ''}
            onChange={(v) => setSeo((p) => ({ ...p, geo_attribution: v }))}
            placeholder="Ex : Contours : © les contributeurs OpenStreetMap, ODbL"
          />
        </AdminCard>
      </div>

      {/* Story backlog-admin-13a (AC2) : la barre remplace les cinq boutons et le toast de l'écran. */}
      <SaveBar draft={draft} previewDisponible={previewDisponible} />
    </>
  )
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function LogoScaleSlider({
  label,
  slot,
  value,
  onChange,
}: {
  label: string
  slot: LogoSlot
  value: number
  onChange: (v: number) => void
}) {
  const heightPx = Math.round(logoHeightPx(slot, value))
  const baseHeight = LOGO_BASE_HEIGHTS[slot]
  return (
    <div>
      <div className="flex items-baseline justify-between mb-1">
        <label className="text-sm font-medium text-(--admin-text)">{label}</label>
        <span className="text-xs text-(--admin-text-muted) tabular-nums">
          ×{value.toFixed(2)}, {heightPx}px (base {baseHeight}px)
        </span>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={LOGO_SCALE_MIN}
          max={LOGO_SCALE_MAX}
          step={0.05}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="flex-1"
          aria-label={label}
        />
        <button
          type="button"
          onClick={() => onChange(LOGO_SCALE_DEFAULT)}
          disabled={value === LOGO_SCALE_DEFAULT}
          className="text-xs px-2 py-1 rounded border border-gray-200 text-(--admin-text-muted) hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label={`Réinitialiser ${label}`}
        >
          ×1
        </button>
      </div>
    </div>
  )
}

/**
 * Story backlog-admin-32 (AC5) — la marge minimale entre le logo et le bord de son cadre, en px.
 *
 * Bornes de `LOGO_MARGE_BORNES` sur le champ ; une saisie hors bornes est REFUSÉE à
 * l'enregistrement par `logoSchema` (message en français), jamais clampée en silence. Le texte
 * saisi vit dans un état local : effacer le champ pour retaper une valeur ne le fait pas
 * ressauter au défaut sous les doigts de l'admin.
 */
function LogoMargeChamp({
  slot,
  precision,
  value,
  onChange,
  aide,
}: {
  slot: LogoSlot
  /** Complément du nom accessible : deux champs portent le même libellé visible. */
  precision: string
  value: number | undefined
  onChange: (v: number) => void
  aide: string
}) {
  const id = useId()
  const idAide = `${id}-aide`
  const effectif = value ?? LOGO_MARGE_DEFAUT
  const [texte, setTexte] = useState(String(effectif))
  useEffect(() => {
    setTexte((t) => (Number(t) === effectif && t.trim() !== '' ? t : String(effectif)))
  }, [effectif])
  const { min, max } = LOGO_MARGE_BORNES[slot]
  const nom = `Marge minimale au bord (${precision})`
  return (
    <div className="-mt-1">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="text-sm text-(--admin-text)">
          Marge minimale au bord{' '}
          <span className="sr-only">({precision})</span>
        </label>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={texte}
          onChange={(e) => {
            setTexte(e.target.value)
            const n = Number(e.target.value)
            if (e.target.value.trim() !== '' && Number.isFinite(n)) onChange(n)
          }}
          onBlur={() => setTexte(String(effectif))}
          aria-describedby={idAide}
          className="w-16 px-2 py-1 border border-gray-300 rounded text-sm tabular-nums input-admin"
        />
        <span className="text-xs text-(--admin-text-muted)">px</span>
        <button
          type="button"
          onClick={() => onChange(LOGO_MARGE_DEFAUT)}
          disabled={effectif === LOGO_MARGE_DEFAUT}
          className="ml-auto text-xs px-2 py-1 rounded border border-gray-200 text-(--admin-text-muted) hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label={`Réinitialiser ${nom}`}
        >
          {LOGO_MARGE_DEFAUT} px
        </button>
      </div>
      <p id={idAide} className="mt-1 text-xs text-(--admin-text-muted)">
        {aide} De {min} à {max} px.
      </p>
    </div>
  )
}

/**
 * Un champ de la carte « Crédits et citation » : libellé relié, aide et compteur annoncés par
 * `aria-describedby`, saisie bornée à la longueur du schéma. `maxLength` arrête le clavier, la
 * coupe dans `onChange` arrête le collage programmatique.
 */
function ChampCredit({
  id,
  libelle,
  aide,
  valeur,
  onChange,
  placeholder,
}: {
  id: string
  libelle: string
  aide: string
  valeur: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  const idAide = `${id}-aide`
  const idCompte = `${id}-compte`
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-(--admin-text) mb-1">
        {libelle}
      </label>
      <input
        id={id}
        type="text"
        value={valeur}
        maxLength={LONGUEUR_MAX_CREDIT}
        onChange={(e) => onChange(e.target.value.slice(0, LONGUEUR_MAX_CREDIT))}
        aria-describedby={`${idAide} ${idCompte}`}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-hidden focus:ring-2 focus:border-transparent input-admin"
        placeholder={placeholder}
      />
      <div className="mt-1 flex items-start justify-between gap-3 text-xs text-(--admin-text-muted)">
        <p id={idAide}>{aide}</p>
        <span id={idCompte} className="shrink-0 tabular-nums">
          {valeur.length} / {LONGUEUR_MAX_CREDIT}
        </span>
      </div>
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  textarea = false,
  aide,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  textarea?: boolean
  /** Ligne d'aide sous le champ, annoncée par `aria-describedby` (story backlog-mobile-10, D4). */
  aide?: string
}) {
  const idAide = useId()
  const decritPar = aide ? idAide : undefined
  const cls =
    'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-hidden focus:ring-2 focus:border-transparent input-admin'
  return (
    <div>
      <label className="block text-sm font-medium text-(--admin-text) mb-1">{label}</label>
      {textarea ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={2}
          aria-describedby={decritPar}
          className={cls}
          placeholder={placeholder}
        />
      ) : (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={decritPar}
          className={cls}
          placeholder={placeholder}
        />
      )}
      {aide && (
        <p id={idAide} className="mt-1 text-xs text-(--admin-text-muted)">
          {aide}
        </p>
      )}
    </div>
  )
}
