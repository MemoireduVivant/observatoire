// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useState, useCallback } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { QrCode, ImageDown, SlidersHorizontal, Sparkles, ChevronRight } from 'lucide-react'
import { useShareWorld } from '@/components/share/ShareContext'
import type { ShareLinkOptions } from '@/components/share/shareWorld'
import ShareCopyButton, { type ShareCopyState } from '@/components/share/ui/ShareCopyButton'
import ScopeSegmented from '@/components/share/ui/ScopeSegmented'
import Disclosure from '@/components/share/ui/Disclosure'
import TruncatedUrl from '@/components/share/ui/TruncatedUrl'
import SocialShareButtons from './SocialShareButtons'
import SoignerApercu from './partager/SoignerApercu'
import OptionsAvancees from './partager/OptionsAvancees'
import AutresFacons from './partager/AutresFacons'
import { GENERIC_PRODUCT_URL } from '@/lib/productIdentity'
import FeuilleNiveau2 from './partager/FeuilleNiveau2'
import { track } from '@/lib/analytics/track'
import type { ShareClickTarget } from '@/lib/analytics/shareTargets'

/**
 * Onglet « Partager » — issu de la FUSION de `PartageRapideTab` (320 l.) et `LienTab` (620 l.),
 * qui se recouvraient sur 5 briques avec des URL sources divergentes (story 14-3, D1).
 *
 * Parcours cible (90 %) : ouvre → voit un bouton Copier vert → clique → ✓ → ferme. < 5 s, zéro
 * lecture. Tout le reste est derrière un tiroir REPLIÉ.
 *
 *   Étage 0          : URL tronquée · Copier · périmètre (collant au bureau seulement : sous
 *                      1024 px, il défile avec le reste, P8-1 de backlog-smartphone-3)
 *   Tiroir           : « QR code et réseaux sociaux »  (gate `qrcode || social` — 14-9bis)
 *   Tiroir           : « Soigner l'aperçu »            (gate `composition` — D2)
 *   Tiroir           : « Options avancées »            (gate `composition` — D2)
 *   Tiroir           : « Autres façons de partager »
 *
 * WORLD-AGNOSTIC (AC12) : ce composant consomme `useShareWorld()` et RIEN d'autre — ni store
 * applicatif, ni helper d'URL de partage, ni config des types de territoire. C'est le premier
 * moment où le grep du test-garde peut être vrai pour les onglets : les deux ancêtres importaient
 * tous deux le store ET le générateur d'URL, ce qui rendait le garde du tronc vrai à la lettre et
 * faux en pratique. Vérifié par `ShareExportModal.worldAgnostic.test.ts` (qui grep ce fichier —
 * d'où la périphrase : le garde interdit jusqu'à la MENTION des modules proscrits).
 */

/**
 * Au-delà, un QR code n'est plus lisible en pratique (garde d'origine `LienTab.tsx:545`).
 *
 * ⚠️ CE SEUIL EST COUPLÉ À `QR_ERROR_LEVEL` — ne pas toucher l'un sans l'autre. La capacité réelle
 * de `qrcode.react` dépend du niveau de correction d'erreur, et la dépasser lève un `RangeError`
 * PENDANT LE RENDU (aucun ErrorBoundary n'enveloppe cette modale ⇒ la page entière tomberait sur
 * `app/error.tsx`, l'exploration de l'utilisateur perdue). Capacités mesurées sur la version
 * installée : L → 2953 · M → 2331 · Q → 1663 · H → 1273.
 * `level="M"` avec ce seuil de 2800 laissait donc passer la fenêtre 2332-2800 droit dans le crash.
 * Verrouillé par un test qui rend la VRAIE lib au seuil exact (les tests de l'onglet mockent
 * `qrcode.react`, donc eux ne peuvent pas voir un dépassement de capacité).
 */
export const QR_MAX_URL_LENGTH = 2800
export const QR_ERROR_LEVEL = 'L' as const

export interface PartagerTabProps {
  /** Dérivation UNIQUE du tronc : meta + options, lue à chaque rendu (AC3). */
  enrichedUrl: string
  tiptapCharCount: number
  /**
   * Le contenu Tiptap courant (avec son `_imgId`), possédé par le TRONC. Passé ici parce que
   * l'Étage 1 vit dans un `Disclosure` qui DÉMONTE son contenu : sans cette prop, replier puis
   * rouvrir le tiroir remontait un éditeur vierge alors que le lien portait toujours texte +
   * image, et la frappe suivante écrasait les deux en silence.
   */
  tiptapContent: object | null
  onContentChange: (content: object, charCount: number) => void
  shareOptions: ShareLinkOptions
  onShareOptionsChange: (opts: ShareLinkOptions) => void
  citationAuthor?: string
  siteLabel: string
  filterSummary?: string
  /**
   * Story 28-3.5 (D1) — le gabarit `petit` est-il servi ? Décidé PAR LE TRONC, jamais ici.
   *
   * ⛔ Pas de `useGabarit()` dans ce fichier : G10 (`gabaritsCablage.test.ts`) fige la liste
   * des importeurs de seuil, et la story n'y ajoute qu'UNE entrée — `ShareExportModal.tsx`.
   * Deux endroits qui décideraient de la même chose divergeraient (même argument que le
   * ⛔ de `FilterSheet` sur `components/filters/`).
   */
  enFeuille?: boolean
}

export default function PartagerTab({
  enrichedUrl,
  tiptapCharCount,
  tiptapContent,
  onContentChange,
  shareOptions,
  onShareOptionsChange,
  citationAuthor,
  siteLabel,
  filterSummary,
  enFeuille = false,
}: PartagerTabProps) {
  const world = useShareWorld()
  const { shareMode, setShareMode, scopeLabels, contextLine, activeUrl, identity, notify } = world
  // Rename-on-destructure (14-5, E1) : la policy a changé de forme, le corps du composant garde
  // ses noms locaux (`partageOptions.qrcode` inchangé aux call-sites ci-dessous).
  const { options: partageOptions } = world.tabsPolicy
  const { hasActiveFilters } = world.snapshot()

  // D6 — feedback « Recopier » par COMPARAISON, pas par mémoïsation. On ne mémorise JAMAIS de
  // lien pour le copier (le bug « lien copié périmé » reste impossible par construction, AC3) :
  // on mémorise seulement CE QUI A ÉTÉ COPIÉ, pour le comparer au lien courant.
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null)
  // D4 — état LOCAL, jamais dans le ShareWorld : la seule attente async est l'upload d'image,
  // qui est un état de FORMULAIRE. Remonté par l'Étage 1 (lifting state).
  const [isLinkReady, setIsLinkReady] = useState(true)

  const copyState: ShareCopyState =
    copiedUrl === null ? 'normal' : copiedUrl === enrichedUrl ? 'copied' : 'restale'

  // Garde re-portée de `LienTab.tsx:542` (`disabled={isOverLimit}`) : au-delà de 500 caractères le
  // meta n'entre PAS dans le lien (`ShareExportModal.tsx:168` — `hasValidMeta` exige
  // `tiptapCharCount <= 500`). Sans elle, on copiait un lien AMPUTÉ de l'aperçu qu'on venait de
  // rédiger, sans le moindre signal. Le compteur rouge de l'Étage 1 ne suffit pas : il vit dans un
  // tiroir qui peut être replié quand on copie.
  const isOverLimit = tiptapCharCount > 500
  const canCopy = isLinkReady && !isOverLimit

  // `navigator.clipboard` est `undefined` hors contexte sécurisé (une instance servie en http://
  // sur un réseau local) : l'accès LÈVE SYNCHRONEMENT, avant qu'aucune promesse n'existe, donc un
  // `.catch()` chaîné ne l'attrape pas et l'échec passait sans le moindre toast.
  const writeClipboard = useCallback(async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      notify({ type: 'error', message: 'Impossible de copier dans le presse-papiers' })
      return false
    }
  }, [notify])

  // AC3 — `enrichedUrl` est LU AU CLIC (via la closure du rendu courant), jamais depuis un state.
  const handleCopy = useCallback(() => {
    const url = enrichedUrl
    void writeClipboard(url).then((ok) => {
      if (!ok) return
      setCopiedUrl(url)
      notify({ type: 'success', message: 'Lien copié dans le presse-papiers' })
      // Analytics (story analytics-2, AC3) — APRÈS confirmation du presse-papiers, comme le
      // toast : compter un partage qui a échoué mentirait au tenant. 🔴 `target` est le mot
      // 'lien', JAMAIS `url` — l'URL enrichie porte `?meta=` (texte libre de l'utilisateur).
      // `satisfies` : sans lui, une coquille (`'liene'`) compile et scinde le compteur en
      // silence — c'est la raison d'être n°1 de la liste fermée, et elle ne tenait qu'au
      // seul call-site typé (`handleSocial`) avant la revue.
      track('share_click', { target: 'lien' satisfies ShareClickTarget })
    })
  }, [enrichedUrl, notify, writeClipboard])

  const handleCopyText = useCallback((text: string) => writeClipboard(text), [writeClipboard])

  // D5/AC6 — le critère du QR est la LONGUEUR de l'URL, JAMAIS la présence d'une image d'en-tête.
  // L'image n'entre pas dans l'URL : elle est uploadée (`POST /api/share/image`) et seul son UUID
  // (36 caractères) va dans `?meta=`. Une image ajoute ~40 caractères, pas 2 Ko.
  const qrTooLong = enrichedUrl.length > QR_MAX_URL_LENGTH

  // Étages 1+2 = exactement l'ex-onglet « Lien & Réseaux » ⇒ gouvernés par l'option
  // `composition` (14-5, D2 — ex-clé legacy `share_menu.tabs.lien`, traduite par le shim).
  // Côté fiche, `composition` est absente de la composition par défaut (territoire-only, §4ter)
  // ⇒ masqués, conformément au §5.
  const showLienEtages = partageOptions.composition

  /**
   * SECOND NIVEAU DE FEUILLE (28-3.5, D5) — `null` = premier niveau seul.
   *
   * ⚠️ **TOUS les tiroirs, jamais une mesure.** L'arbitrage du porteur (question 2 de la story)
   * a écarté la règle « un tiroir dont le panneau dépasse la moitié du corps visible », pour la
   * même raison qui a fait choisir un prédicat POSITIF en 28-3.3 : la forme qui ne peut pas être
   * fausse à moitié. La mesure dépendait de la HAUTEUR de l'écran — « Options avancées » vaut
   * 39 % du corps à 390 × 844 et 55 % à 390 × 664 — donc le même tiroir se serait comporté de
   * deux façons selon l'appareil, et le cadrage nommait de surcroît le mauvais tiroir (le plus
   * gros est « Soigner l'aperçu », 63 % / 89 %).
   * ⛔ Ne pas coder `if (id === 'options-avancees')` : le nom ne survivrait pas au premier
   * tiroir ajouté.
   */
  const [tiroirOuvert, setTiroirOuvert] = useState<string | null>(null)

  /**
   * ⛔ Rotation `petit` → `moyen` → `petit` : sans cette remise à zéro, le second niveau
   * ROUVRE tout seul au retour en portrait (leçon 6 de 28-3.3, défaut réellement rencontré).
   * ⚠️ Fait pendant le RENDU, pas dans un `useEffect` : un effet peindrait une frame avec un
   * niveau 2 devenu impossible — et, sous `moyen`, ce niveau 2 est un `fixed` qui ne résout
   * plus contre le même containing block. Patron « dérivé d'une prop » de React.
   */
  const [gabaritPrecedent, setGabaritPrecedent] = useState(enFeuille)
  if (gabaritPrecedent !== enFeuille) {
    setGabaritPrecedent(enFeuille)
    if (tiroirOuvert !== null) setTiroirOuvert(null)
  }

  /**
   * Les quatre tiroirs, déclarés une fois et rendus de DEUX façons (D2 : le fork est sur la
   * PRÉSENTATION, jamais sur le contenu). Les gates sont repris un à un de la version d'origine.
   *
   * ⚠️ Construit à CHAQUE rendu, délibérément : voir le ⚠️ du bloc de rendu plus bas. Les
   * éléments React sont bon marché à créer ; ce qui coûte, c'est de les MONTER — et un tiroir
   * fermé n'est monté ni ici (le `Disclosure` démonte son contenu) ni là (le second niveau
   * n'existe pas).
   */
  const tiroirs: ReadonlyArray<{
    id: string
    label: string
    hint?: string
    icon: React.ReactNode
    contenu: React.ReactNode
  }> = [
    // 14-9bis — QR code + réseaux sortis de l'Étage 0 sticky vers un tiroir dédié. Gate
    // `qrcode || social`, indépendant de `composition` (ces deux options gardent leur propre
    // gouvernance, héritée de l'Étage 0).
    ...(partageOptions.qrcode || partageOptions.social ? [{
      id: 'qr-reseaux',
      label: 'QR code et réseaux sociaux',
      hint: 'Flasher le lien ou le diffuser sur les réseaux.',
      icon: <QrCode className="w-4 h-4 text-(--color-primary-ink-site)" />,
      contenu: (
        <>
          {partageOptions.qrcode && (
            <div className="flex flex-col items-start gap-1.5">
              {qrTooLong ? (
                // theme-color-exempt: encadré d'avertissement, palette produit
                <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  QR indisponible — lien trop long. Raccourcissez le texte de l&rsquo;aperçu ou
                  désactivez la citation dans « Options avancées ».
                </p>
              ) : (
                <div className="p-2 bg-white rounded-lg border border-gray-200 w-fit">
                  <QRCodeSVG
                    value={enrichedUrl || process.env.NEXT_PUBLIC_BASE_URL || GENERIC_PRODUCT_URL}
                    size={120}
                    level={QR_ERROR_LEVEL}
                  />
                </div>
              )}
            </div>
          )}
          {partageOptions.social && (
            <SocialShareButtons url={enrichedUrl} title={identity.nomZone} />
          )}
        </>
      ),
    }] : []),
    ...(showLienEtages ? [{
      id: 'soigner-apercu',
      label: 'Soigner l’aperçu',
      hint: 'Image et texte affichés à l’ouverture du lien.',
      icon: <ImageDown className="w-4 h-4 text-(--color-primary-ink-site)" />,
      contenu: (
        <SoignerApercu
          tiptapCharCount={tiptapCharCount}
          initialContent={tiptapContent}
          onContentChange={onContentChange}
          onLinkReadyChange={setIsLinkReady}
        />
      ),
    }] : []),
    ...(showLienEtages ? [{
      id: 'options-avancees',
      label: 'Options avancées',
      hint: 'Citation, vue figée, expiration, code PIN.',
      icon: <SlidersHorizontal className="w-4 h-4 text-(--color-primary-ink-site)" />,
      contenu: (
        <OptionsAvancees
          nomZone={identity.nomZone}
          enrichedUrl={enrichedUrl}
          shareOptions={shareOptions}
          onShareOptionsChange={onShareOptionsChange}
          citationAuthor={citationAuthor}
          partageOptions={partageOptions}
        />
      ),
    }] : []),
    // 14-12 (D6) — gate sur `integrer` SEUL : `fiche_officielle` ne rend plus rien (carte
    // retirée), le laisser ici ouvrirait un tiroir vide pour un tenant `integrer: false`.
    ...(partageOptions.integrer ? [{
      id: 'autres-facons',
      label: 'Autres façons de partager',
      icon: <Sparkles className="w-4 h-4 text-(--color-primary-ink-site)" />,
      contenu: (
        <AutresFacons
          nomZone={identity.nomZone}
          typeLabel={identity.typeLabelSingular}
          nbEspeces={world.stats.ficheStats.nbEspeces}
          totalObs={world.stats.ficheStats.nbObs}
          badgeUrl={activeUrl}
          siteLabel={siteLabel}
          filterSummary={filterSummary}
          partageOptions={partageOptions}
          onCopyText={handleCopyText}
        />
      ),
    }] : []),
  ]

  const tiroirActif = tiroirs.find((t) => t.id === tiroirOuvert) ?? null

  /**
   * ⛔ **L'id d'un tiroir DISPARU ne doit pas survivre** (revue adverse 28-3.5).
   * Le gabarit n'est pas la seule chose qui peut retirer un tiroir sous les pieds du visiteur : la
   * COMPOSITION le peut aussi. `adminShareConfig` part de `null` dans le store et la cascade de
   * `tabsPolicy` est fail-open tout-ON ; quand la vraie policy arrive, `partageOptions.integrer`
   * (ou `.composition`, ou `qrcode || social`) peut passer de `true` à `false` APRÈS le montage.
   * `tiroirActif` devient alors `null` et `FeuilleNiveau2` est démonté **sans que `onClose` soit
   * appelé** : `tiroirOuvert` garde un id fantôme, et si le gate rebascule (second fetch, lien
   * `?preview=`), la feuille de second niveau **se rouvre toute seule**.
   * ⚠️ C'est le cas JUMEAU de celui que le tronc traite déjà pour les onglets
   * (`ShareExportModal.tsx`, `isActiveStillEnabled`) : l'asymétrie était le signal.
   */
  if (tiroirOuvert !== null && tiroirActif === null) setTiroirOuvert(null)

  return (
    // 14-9 — porteur RÉEL du scroll vertical SUR LE BUREAU seulement. En feuille (sous 1024 px,
    // backlog-smartphone-3 D4), le seul scroller est le corps de la feuille, qui contient aussi
    // la rangée Filtres et les onglets collants (F1 de la story) : ce nœud n'y défile plus et
    // prend la hauteur de son contenu.
    // Bureau : `min-h-0` (D1) : sans lui, `min-height: auto`
    // empêche ce `flex-1` de rétrécir sous la hauteur de son contenu ⇒ il déborde au lieu de
    // scroller (les étages 1-2 passent sous le cadre, inatteignables). `overflow-x-hidden` (D2) :
    // `overflow-y-auto` laisse l'axe X en `visible` — c'est la porte de sortie de la fuite
    // horizontale ; on la ferme sans toucher au scroll vertical (le sticky reste OK, l'axe scrollé
    // est bien Y=auto). `min-w-0` (D3) : ce nœud est un enfant flex-row de `share-tab-content` ;
    // `min-width: auto` par défaut l'empêcherait de rétrécir sous la largeur intrinsèque d'un
    // contenu large (URL, snippet) et le pousserait hors cadre. `data-testid` : cible du garde
    // 14-9 (cliquet) ET de l'E2E de scroll.
    <div
      data-testid="partager-body"
      /* ⚠️ En feuille, `overflow-x-clip` et non `-hidden` : `hidden` sur un axe fait passer
         l'autre de `visible` à `auto`, donc ce nœud redeviendrait un conteneur de défilement, et
         il capterait le collage de ses descendants `sticky`. `clip` coupe la fuite X sans cela. */
      className={`flex flex-col flex-1 min-w-0 gap-4 ${
        enFeuille ? 'overflow-x-clip' : 'min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain'
      }`}
    >
      {/* ─── ÉTAGE 0 — le réflexe. Reste visible au scroll AU BUREAU (14-9, AC2/AC3). ───
          Revirement daté (backlog-smartphone-3, P8-1, D5) : en feuille (sous 1024 px), il n'est
          PLUS collant. Le contenu glissait sous ce bloc pendant que les tiroirs défilaient : tout
          défile désormais sur le même plan, et seuls les onglets collent. Son `backdrop-blur-md`
          n'existait que pour le collage : il part avec lui. L'enveloppe visuelle reste. */}
      {/* 14-9 (D4) — la marge négative `-mx-1 px-1` (fond sticky bord-à-bord) est ÉLIMINÉE à la
          source : c'était la fuite X n°1, et une marge négative dans un conteneur scrollable est un
          piège.
          14-9bis — l'Étage 0 adopte l'ENVELOPPE des tiroirs `Disclosure` (même
          `rounded-xl border border-green-900/10 bg-white/40`, même padding franc `px-4 py-3`) pour
          une cohérence visuelle : plus de « section plus blanche » (ex-`bg-white/70`) ni de contenu
          collé au bord (ex-aucun padding horizontal). Au bureau, `backdrop-blur-md` CONSERVÉ
          (invisible au repos, mais indispensable au sticky : garde le contenu qui défile DESSOUS
          lisible sous l'Étage 0) et `z-10` (AC3 : le CTA passe au-dessus du contenu scrollé). */}
      <div
        className={`rounded-xl border border-green-900/10 bg-white/40 px-4 py-3 ${
          enFeuille ? '' : 'sticky top-0 z-10 backdrop-blur-md'
        }`}
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1 min-w-0">
              <TruncatedUrl value={enrichedUrl} />
            </div>
            <ShareCopyButton
              state={copyState}
              onCopy={handleCopy}
              disabled={!canCopy}
              busy={!isLinkReady}
            />
          </div>

          {isOverLimit && (
            <p className="text-xs text-red-500">
              Aperçu trop long ({tiptapCharCount} / 500 caractères) — il ne sera pas inclus dans le
              lien. Raccourcissez-le dans « Soigner l&rsquo;aperçu » pour pouvoir copier.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-gray-500">Ce lien ouvrira :</span>
            <ScopeSegmented
              labels={scopeLabels}
              value={shareMode}
              onChange={setShareMode}
              filteredDisabled={!hasActiveFilters}
            />
            <label className="flex items-center gap-1.5 cursor-pointer text-xs text-gray-500">
              <input
                type="checkbox"
                checked={shareMode === 'filtered'}
                disabled={!hasActiveFilters}
                onChange={(e) => setShareMode(e.target.checked ? 'filtered' : 'full')}
                className="w-3.5 h-3.5 accent-(--color-primary) disabled:cursor-not-allowed"
              />
              inclure les filtres actifs
            </label>
          </div>

          {/* §4ter — masquée si aucun filtre actif : pas de faux choix. */}
          {shareMode === 'filtered' && contextLine && (
            <p className="text-xs text-gray-400">{contextLine}</p>
          )}
        </div>
      </div>

      {/* ─── TIROIRS repliés (AC2). ───
          En feuille (sous 1024 px), un tiroir n'ouvre pas SON contenu EN PLACE : il ouvre un
          ÉCRAN SUIVANT dans la même feuille (backlog-smartphone-3 D6, P6-1 ; c'était une seconde
          feuille empilée en 28-3.5 D5). Mesuré le 2026-09-06 à 390 × 844 : les quatre tiroirs
          ouverts ensemble demandent 1 698 px pour 558 px de corps visible.

          ⚠️ **Les contenus sont déclarés ici, à chaque rendu, JAMAIS mémorisés dans un state.**
          Un nœud React figé dans un `useState` au moment du clic servirait les props du rendu
          de ce clic : le compteur de caractères de « Soigner l'aperçu », `enrichedUrl`, l'état
          d'upload — tous gelés, et la frappe suivante écraserait le lien en silence. C'est le
          même piège que celui qui a fait remonter `tiptapContent` au tronc (voir la prop).

          ⛔ Le tableau n'est PAS une composition : sa construction reprend, une à une, les mêmes
          gates que les quatre `Disclosure` d'origine (`qrcode || social`, `composition` ×2,
          `integrer`). Le gabarit ne masque, n'ajoute ni ne réordonne aucun tiroir (D2). */}
      <div data-testid="partager-tiroirs" className="flex flex-col gap-2">
        {tiroirs.map((t) => (
          enFeuille ? (
            <button
              key={t.id}
              type="button"
              onClick={() => setTiroirOuvert(t.id)}
              /* ⚠️ Ce déclencheur n'est PAS un `aria-expanded` : il n'y a rien à déplier ici,
                 le contenu part dans un écran suivant. Un `aria-expanded` annoncerait une
                 région révélée qui n'existe pas dans ce sous-arbre.
                 ⛔ Et plus d'`aria-haspopup="dialog"` (backlog-smartphone-3, D6) : l'écran
                 suivant n'est pas un dialog, l'annoncer serait le mensonge inverse. Ce qui
                 parle, c'est l'arrivée : le focus passe sur l'écran, une région nommée par le
                 titre du tiroir, et revient sur ce bouton au retour. */
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-green-900/10 bg-white/40 px-4 py-3 text-left transition-colors hover:bg-white/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-(--color-primary-light) focus-visible:ring-inset"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex items-center gap-2 text-sm font-medium text-(--color-primary-800)">
                  {t.icon}
                  {t.label}
                </span>
                {t.hint && <span className="text-xs font-normal text-gray-400">{t.hint}</span>}
              </span>
              <ChevronRight className="w-4 h-4 shrink-0 text-gray-400" aria-hidden="true" />
            </button>
          ) : (
            <Disclosure key={t.id} label={t.label} hint={t.hint} icon={t.icon}>
              {t.contenu}
            </Disclosure>
          )
        ))}
      </div>

      {/* L'écran suivant est rendu par un portail de la primitive dans l'EMPLACEMENT de la
          feuille (`FeuilleEcranSuivant`) : sa géométrie ne dépend plus de ce point de rendu
          (backlog-smartphone-3, D6). Il reste ici, hors du bloc des tiroirs et hors de l'Étage 0,
          parce que c'est le contenu qu'on lui passe qui doit être déclaré à CHAQUE rendu
          (F10 bis de 28-3.5 : un `fixed` dans un ancêtre `backdrop-filter` était rogné). */}
      {enFeuille && tiroirActif && (
        <FeuilleNiveau2 titre={tiroirActif.label} onClose={() => setTiroirOuvert(null)}>
          {tiroirActif.contenu}
        </FeuilleNiveau2>
      )}
    </div>
  )
}
