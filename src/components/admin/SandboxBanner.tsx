// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Bandeau d'aveu du **bac à sable admin** — story BAS-3 (D9, AC12), complété par **BAS-4**
 * (D8, AC6, AC6bis, AC9), qui y pose les deux actions et **rend vraie** la phrase que BAS-3
 * avait écrite en avance sur le produit.
 *
 * Rendu en tête du contenu admin **uniquement** quand la session est absente ET que
 * `SANDBOX_ADMIN_ENABLED` est posé. Il prend la place et le motif d'`OperatorBanner` : même
 * emplacement, même contrainte (non-dismissible, pas de `localStorage`, pas de bouton de
 * fermeture) — un aveu qu'on peut faire disparaître n'est pas un aveu.
 *
 * ⛔ **Rédaction VERBATIM, actée en BAS-0. Ne pas reformuler.**
 *
 * ⛔ Ne JAMAIS y écrire « tous les réglages sont disponibles », « démonstration complète »,
 * « les 32 paramètres » ni « lien permanent » : toute promesse chiffrée ou exhaustive devient
 * fausse à la clé suivante. Le texte du refus d'écriture (`MESSAGE_REFUS_SANDBOX`, `@/lib/sandboxAdmin`) obéit
 * à la même règle, et un test la vérifie sur les deux.
 *
 * ## ⚠️ Pourquoi les deux boutons vivent ICI et nulle part ailleurs (D8, décision 5 de BAS-0)
 *
 * Ce bandeau est rendu en tête de **chacun** des 10 écrans ouverts. Y poser les actions donne
 * un seul point de rendu, une seule condition, **aucun écran de configuration modifié**, et
 * met le geste là où le visiteur vient de lire qu'il existe.
 *
 * ## ⚠️ D9bis — l'écran affiche la valeur de la BASE, le lien porte celle du visiteur
 *
 * Conséquence directe de « le bac à sable ne forke jamais l'écran admin » : les écrans lisent
 * la configuration **réelle** et `save()` rend `null` sur refus. Le visiteur règle une couleur,
 * navigue, revient : **le champ est revenu au vert de la base**, alors que son lien porte
 * toujours le rouge qu'il a choisi. ⛔ Ne PAS « réparer » en réhydratant les écrans depuis
 * l'accumulateur — ce serait le fork d'écran que la décision 5 interdit, et la maintenance
 * permanente du lot (chaque écran ajouté demain devrait apprendre à lire deux sources).
 * ⇒ Le traitement retenu est ici : **le bandeau DIT ce qu'il emporte**. Le visiteur n'a alors
 * pas besoin de faire confiance au champ, il lit ce que son lien contient à l'endroit où il le
 * fabrique.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Copy, ExternalLink, FlaskConical } from 'lucide-react'
import { BUDGET_PARAM_URL, construireChargePreview, type ChargePreview } from '@/lib/previewCharge'
import { useSandboxCharge } from '@/components/admin/SandboxChargeProvider'

/**
 * L'état d'avant le premier calcul : rien à emporter, rien à avouer, aucun lien. ⚠️ Il est
 * VOLONTAIREMENT identique à ce que rend le producteur sur une carte vide — un état de départ qui
 * mentirait (« 3 réglages ») pendant le tick de compression serait pire que pas d'affichage.
 */
const CHARGE_VIDE: ChargePreview = {
  param: null,
  url: null,
  retenues: [],
  retirees: [],
  longueur: 0,
  tropLourde: null,
  sectionLaPlusLourde: null,
  annulee: false,
}

export function SandboxBanner() {
  const { entrees, lireThemeStocke } = useSandboxCharge()
  const [copie, setCopie] = useState<'idle' | 'ok' | 'echec' | 'bloque'>('idle')
  const minuteurRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ⛔ `window.location.origin`, JAMAIS `NEXT_PUBLIC_BASE_URL`, qui n'est pas forcément posé et
  // dont le repli est l'URL générique du produit (`GENERIC_PRODUCT_URL`), jamais l'instance
  // courante : le lien copié ne montrerait pas la configuration que le prospect vient de régler.
  // Ce composant est client : l'origine réelle y est disponible, et elle est toujours la bonne.
  const origine = typeof window === 'undefined' ? '' : window.location.origin
  // ⚠️ **ASYNCHRONE depuis BAS-6** : la compression passe par `CompressionStream`, une API de
  // flux. Le calcul reste néanmoins fait UNE SEULE FOIS par changement d'`entrees` — il encode la
  // charge ENTIÈRE (`JSON.stringify` + `deflate` + base64), et une data-URL de logo pèse jusqu'à
  // 3,5 Mo (`MAX_IMAGE_STRING_BYTES`) ; le relancer à chaque rendu (donc à chaque clic, à chaque
  // changement d'état de copie, sur CHACUN des 10 écrans) repayait ce coût sur le thread
  // principal, deux fois de plus quand le budget est dépassé (la boucle du coupable ré-encode
  // section par section).
  const [charge, setCharge] = useState<ChargePreview>(CHARGE_VIDE)
  /**
   * ⛔ **Un calcul en vol DÉSARME les deux boutons** — relevé en revue adverse le 2026-09-12, et
   * c'est le mode d'échec que D7 nomme sans le fermer. Le jeton empêche un résultat périmé
   * d'**écraser** un résultat récent ; il n'empêche pas le bandeau d'**afficher** le précédent
   * pendant le recalcul. Mesuré : 47 ms pour la configuration de `configMesureeBas9` (Node ; la
   * cascade ajoute un tour de compression par section retirée, et la pesée un tour par clé
   * restante). Un prospect qui règle une couleur puis clique aussitôt sur « Copier le lien »
   * repartait donc avec **l'avant-dernier état** : il ouvre, et il voit *presque* ce qu'il a
   * réglé. C'est le pire mode d'échec de la série, parce qu'il ne ressemble pas à une panne.
   */
  const [calculEnCours, setCalculEnCours] = useState(false)

  useEffect(() => {
    // ⛔ **Le jeton d'annulation n'est pas une précaution de style : sans lui le bandeau montre un
    // lien PÉRIMÉ.** Deux réglages faits coup sur coup lancent deux compressions, et rien ne
    // garantit que la première finit avant la seconde — une charge lourde met plus longtemps
    // qu'une légère. Le prospect copierait alors l'avant-dernier état : il ouvre, et il voit
    // *presque* ce qu'il a réglé. C'est le pire mode d'échec de la série, parce qu'il ne
    // ressemble pas à une panne.
    // ⚠️ **Depuis BAS-9 le jeton est PASSÉ AU PRODUCTEUR, il ne garde plus seulement le
    // `setState`.** La cascade de retrait ajoute un tour de compression par section retirée :
    // laisser tourner une construction périmée jusqu'au bout, c'est occuper le thread principal
    // à fabriquer un lien que personne n'affichera, pendant que le calcul qui compte attend.
    let vivant = true
    setCalculEnCours(true)
    // Story backlog-bac-a-sable-admin-13 (partie D) : le thème stocké, pour que « Automatique » et
    // « Rétablir… » voyagent ; lu seulement quand la charge porte le thème.
    void (entrees.has('theme') ? lireThemeStocke() : Promise.resolve(null))
      .then((themeStocke) => construireChargePreview(entrees, origine, { annule: () => !vivant, themeStocke }))
      .then((resultat) => {
        // ⛔ Les DEUX conditions : `vivant` ferme la fenêtre entre la résolution et le rendu,
        // `annulee` écarte un résultat que le producteur sait déjà périmé.
        if (vivant && !resultat.annulee) setCharge(resultat)
        if (vivant) setCalculEnCours(false)
      })
    return () => {
      vivant = false
    }
  }, [entrees, origine, lireThemeStocke])

  // ⚠️ Tant que la première compression n'a pas rendu, `charge` est l'état vide : les deux
  // boutons sont donc désactivés, ce qui est exact — aucun lien n'existe encore.
  // ⛔ Et tant qu'un calcul est en vol, ils le restent : l'URL en mémoire décrit l'état
  // d'AVANT le dernier réglage (cf. `calculEnCours`).
  const pret = charge.url !== null && !calculEnCours

  // Un seul minuteur vivant : deux clics rapprochés voyaient sinon le retour visuel du second
  // effacé par le minuteur du premier, et une navigation douce dans les 2,5 s posait un
  // `setState` sur composant démonté. Patron déjà tenu par `showToast` (`useAdminConfig`).
  const armerRetour = useCallback((etat: 'ok' | 'echec' | 'bloque') => {
    if (minuteurRef.current) clearTimeout(minuteurRef.current)
    setCopie(etat)
    minuteurRef.current = setTimeout(() => setCopie('idle'), 2500)
  }, [])

  useEffect(() => () => {
    if (minuteurRef.current) clearTimeout(minuteurRef.current)
  }, [])

  const copier = async () => {
    if (!charge.url) return
    try {
      await navigator.clipboard.writeText(charge.url)
      armerRetour('ok')
    } catch {
      // Repli honnête : pas de presse-papiers (contexte non sécurisé, permission refusée) ⇒ on
      // le DIT, on ne fait pas semblant. Le dépôt n'a aucun helper de copie partagé (9 appels
      // inlinés) ; en extraire un est un refactor légitime, mais une autre story.
      armerRetour('echec')
    }
  }

  // ⛔ Story BAS-4 (D9) — **un NOUVEAU DOCUMENT, jamais un `router.push`.** Ce n'est pas une
  // préférence d'UX : en App Router, une navigation douce ne re-rend pas le `RootLayout`, donc
  // la prop du `PreviewProvider` reste figée et `publierPreviewCourant` n'est plus rappelé. La
  // destination serait rendue prévisualisée **côté serveur** pendant que **tous les appels de
  // données partiraient nus** — la « moitié de page » que BAS-2 (D3) existe pour éviter,
  // arrivant par l'autre porte. Un chargement complet republie, et tout suit.
  const ouvrir = () => {
    if (!charge.url) return
    // ⚠️ Une fenêtre bloquée rend `null` — cas courant sur une démonstration (bloqueur de
    // pop-ups, politique d'entreprise, Safari strict). Le bouton voisin avoue son échec ; sans
    // ce test celui-ci ne faisait RIEN, sans un mot, et le visiteur en concluait que le produit
    // est cassé. Le repli est le même geste que la copie : on le DIT.
    //
    // preview-lien-exempt: l'URL est PRODUITE par le bac à sable et porte DÉJÀ sa charge ; la
    // décorer une seconde fois poserait un `preview` en DOUBLON, et le middleware refuse en
    // bloc si `getAll().length !== 1` — le doublon TUE le preview (BAS-1bis, D3). ⛔ Ne surtout
    // pas la faire passer par `avecPreview` / `usePreviewHref` pour faire taire ce rideau.
    const fenetre = window.open(charge.url, '_blank', 'noopener')
    if (!fenetre) armerRetour('bloque')
  }

  const horsPerimetre = charge.retirees.filter((r) => r.raison === 'hors-perimetre')
  const refusees = charge.retirees.filter((r) => r.raison === 'refusee-par-le-schema')
  // ⚠️ TROISIÈME cause, TROISIÈME phrase (BAS-9, D5). ⛔ Ne jamais la fondre dans « ne voyage
  // pas » : le visiteur concluerait à une limite définitive du produit alors qu'une image plus
  // légère passerait.
  const tropLourdes = charge.retirees.filter((r) => r.raison === 'trop-lourde')

  // ⚠️ TROIS états, pas deux. Le troisième — « j'ai réglé plusieurs choses, mais aucune ne
  // voyage » — était rendu par la phrase « modifiez un réglage », qui affirmait au visiteur
  // qu'il n'avait rien fait alors qu'il venait de décocher un règne et de changer le monde
  // d'accueil. Un aveu qui se trompe de cause coûte un diagnostic (relevé en revue adverse).
  // ⚠️ QUATRE états depuis le 2026-09-12 : le calcul en vol passe DEVANT, sinon le bandeau
  // reprocherait au visiteur de n'avoir rien réglé pendant qu'il compresse ce qu'il vient de
  // régler.
  const raisonInactif = calculEnCours
    ? 'le lien est en cours de calcul'
    : charge.tropLourde
      ? `${charge.tropLourde.libelle} : trop lourd pour voyager dans un lien`
      : charge.retirees.length > 0
        ? 'ce que vous avez réglé ne peut pas voyager dans un lien'
        : 'modifiez un réglage pour en faire un lien'

  // ⚠️ `aria-atomic="false"` sur la région ci-dessous : depuis BAS-4 son contenu BOUGE (le
  // compte, les retraits, le retour de copie). Sans lui, chaque enregistrement fait re-lire au
  // lecteur d'écran les deux phrases verbatim ET les libellés des deux boutons, à chaque fois.
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="false"
      className="bg-amber-500 text-white text-xs font-semibold py-1.5 px-4 shrink-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1"
    >
      <span className="flex items-center gap-2">
        <FlaskConical size={14} className="shrink-0" aria-hidden="true" />
        <span>
          Bac à sable : vous manipulez le véritable back-office. Rien n’est enregistré, votre
          configuration ne vit que dans l’adresse de cette page.
        </span>
      </span>

      {/* AC6bis — ce que le lien emporte, chiffré. ⚠️ Un compte de SECTIONS, jamais une
          promesse d'exhaustivité (« tous les réglages ») : la seconde deviendrait fausse à la
          clé suivante. */}
      {/* ⛔ Le compte n'est affiché QUE si un lien existe réellement. Au-dessus du budget,
          `retenues` est plein alors qu'AUCUN lien n'est produit : afficher « Ce lien emporte
          2 réglages » sous deux boutons désactivés est l'aveu contradictoire exact que le lot
          existe pour tuer (relevé en revue adverse, 2026-09-04). */}
      {/* ⚠️ **La jauge est affichée DÈS QU'UNE CHARGE EXISTE** (BAS-9, D6), pas seulement en
          échec. C'était l'inverse : le chiffre n'apparaissait qu'au moment où il ne servait plus
          à rien, et le visiteur découvrait le plafond en le heurtant. */}
      {/* ⛔ QUATRE états, et le quatrième a été ajouté en revue adverse le 2026-09-12 : quand
          TOUT est parti pour cause de poids, `retenues` est vide et le bandeau annonçait « Aucun
          réglage à emporter pour l’instant. » — juste au-dessus de « Trop lourd pour le lien : le
          logo. » Les deux phrases se contredisaient, et la première disait au visiteur qu'il
          n'avait rien réglé alors qu'il venait de poser une image de 336 Ko. Le troisième état
          créé par la revue de BAS-4 pour ce cas exact n'existait que dans le `title` du bouton. */}
      <span className="font-normal">
        {charge.tropLourde
          ? `Aucun lien pour l’instant : ${charge.longueur} caractères sur ${BUDGET_PARAM_URL} au maximum.`
          : charge.retenues.length === 0
            ? charge.retirees.length > 0
              ? 'Aucun de vos réglages ne peut être emporté dans un lien.'
              : 'Aucun réglage à emporter pour l’instant.'
            : `Ce lien emporte ${charge.retenues.length} réglage${charge.retenues.length > 1 ? 's' : ''} · ${charge.longueur} / ${BUDGET_PARAM_URL} caractères.`}
      </span>

      {/* AC10 — ⚠️ la vraie fonction de la jauge n'est pas d'avertir, c'est de rendre lisible
          QUELLE clé coûte cher : une jauge globale n'aurait rien appris dans le cas qui a motivé
          la story, c'est la mesure PAR CLÉ qui a désigné les textes. */}
      {/* ⚠️ « de ce qui voyage », et ce n'est pas un ornement : après une cascade, la boucle
          s'arrête dans la bande (75 % · 85 %], donc CETTE phrase et « Trop lourd pour le lien »
          sont rendues côte à côte et signifient l'inverse l'une de l'autre — une section GARDÉE,
          une section JETÉE. Sans la précision, le visiteur lit deux fois le mot « lourd » et en
          conclut que la première a été retirée elle aussi. Relevé en revue adverse, 2026-09-12. */}
      {charge.sectionLaPlusLourde && (
        <span className="font-normal">
          Le plus lourd de ce qui voyage : {charge.sectionLaPlusLourde.libelle} (
          {charge.sectionLaPlusLourde.longueur} caractères).
        </span>
      )}

      {/* AC6 — ⛔ ce que le lien NE PEUT PAS porter est NOMMÉ, en langage produit. Le silence
          serait le mensonge exact que tout le lot existe pour tuer : un visiteur qui décoche un
          règne, copie le lien et n'observe aucun changement conclut que le produit ne marche
          pas — et il a raison de le conclure, puisque rien ne le lui a dit. */}
      {horsPerimetre.length > 0 && (
        <span className="font-normal">
          Ne voyage pas dans le lien : {horsPerimetre.map((r) => r.libelle).join(', ')}.
        </span>
      )}

      {/* ⚠️ Cause DISTINCTE, phrase distincte : « ne voyage jamais » est une limite assumée,
          « n’a pas pu être emporté » est un refus du schéma sur une valeur particulière — les
          confondre enverrait le visiteur chercher un bug là où il n’y en a pas, et l’inverse. */}
      {refusees.length > 0 && (
        <span className="font-normal">
          N’a pas pu être emporté : {refusees.map((r) => r.libelle).join(', ')}.
        </span>
      )}

      {/* ⚠️ TROISIÈME cause (BAS-9, D5) : le poids. Phrase DISTINCTE des deux précédentes, et
          c'est ce qui la rend utile — « ne voyage pas » dirait au visiteur que le produit ne sait
          pas faire, quand une image plus légère passerait. ⛔ Et une seule phrase pour les champs
          amputés comme pour les clés retirées : la cause est la même, et le visiteur n'a pas à
          connaître la structure du schéma. */}
      {tropLourdes.length > 0 && (
        <span className="font-normal">
          Trop lourd pour le lien : {tropLourdes.map((r) => r.libelle).join(', ')}.
        </span>
      )}

      {/* AC7 — refus HONNÊTE : la section responsable est nommée, et AUCUN lien n'est produit.
          Un lien tronqué serait pire que pas de lien : il s'affiche, et il est faux. */}
      {charge.tropLourde && (
        <span className="font-normal">
          Lien trop long pour être ouvert : commencez par retirer {charge.tropLourde.libelle}.
        </span>
      )}

      <span className="flex items-center gap-2">
        <button
          type="button"
          onClick={ouvrir}
          disabled={!pret}
          title={pret ? undefined : raisonInactif}
          className="inline-flex items-center gap-1 rounded bg-white/20 px-2 py-0.5 hover:bg-white/30 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <ExternalLink size={12} aria-hidden="true" />
          {copie === 'bloque' ? 'Fenêtre bloquée' : 'Voir le résultat'}
        </button>
        <button
          type="button"
          onClick={copier}
          disabled={!pret}
          title={pret ? undefined : raisonInactif}
          className="inline-flex items-center gap-1 rounded bg-white/20 px-2 py-0.5 hover:bg-white/30 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Copy size={12} aria-hidden="true" />
          {copie === 'ok' ? 'Lien copié' : copie === 'echec' ? 'Copie impossible' : 'Copier le lien'}
        </button>
      </span>
    </div>
  )
}
