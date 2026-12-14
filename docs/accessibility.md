# Accessibilité : patterns de l'observatoire

Guide de référence des patterns d'accessibilité (a11y) introduits par la story
**R7** (`backlog-r7-a11y-ux-critique`, livrée 2026-05-01) et à respecter dans
tout nouveau composant.

---

## 1. `<DashboardErrorBoundary>` — filet de sécurité crash

Tout dashboard susceptible de crasher en runtime (Nivo, MapLibre, données
imprévues) DOIT être wrappé par [src/components/ErrorBoundary.tsx](../src/components/ErrorBoundary.tsx)
au site de rendu. En cas de crash, l'utilisateur voit
`<DashboardErrorFallback>` (icône + message + bouton « Réessayer ») au lieu
d'une page blanche.

**Quand l'utiliser** :

- Wrapper le rendu d'un graphique Nivo dans `ZoneDashboards.tsx`,
  `ComparisonStatsGrid.tsx`, ou `EmbedChartClient.tsx`.
- Tout nouvel emplacement qui rend un composant Nivo dynamique avec des
  données potentiellement variables (ex. drilldown, fixture admin
  utilisateur).

**Comment l'utiliser** :

```tsx
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'

<DashboardErrorBoundary statKey="redListBar">
  <RedListBar codeZone={code} />
</DashboardErrorBoundary>
```

**Limites** :

- `componentDidCatch` ne capture **que les erreurs synchrones de render**.
  Les `Promise.reject()` (fetch en erreur, etc.) restent gérées par les
  `catch` existants côté hook (`useTerritoireData`, etc.).
- Le boundary ne capture pas non plus les erreurs des event handlers
  (onClick, etc.) — utiliser un try/catch local si besoin.

**Tests** : voir [src/components/__tests__/ErrorBoundary.test.tsx](../src/components/__tests__/ErrorBoundary.test.tsx)
pour le pattern (rend nominal / catch + reset / isolation siblings).

---

## 2. Pages erreur Next.js (App Router)

Trois fichiers App Router gèrent les erreurs au niveau route :

| Fichier | Rôle | Quand le toucher |
|---|---|---|
| [`src/app/error.tsx`](../src/app/error.tsx) | Route segment error fallback (Client Component) — capture les erreurs de render dans le segment courant | Modifier le branding / message / boutons CTA |
| [`src/app/global-error.tsx`](../src/app/global-error.tsx) | Root error fallback (Client Component, doit inclure `<html><body>`) — capture les erreurs avant que `app/layout.tsx` ne se charge | À ne toucher que pour des changements visuels critiques (layout absent à ce stade) |
| [`src/app/not-found.tsx`](../src/app/not-found.tsx) | Page 404 personnalisée (Server Component) | Modifier le branding / message / lien retour |

**Hiérarchie de fallback** :

1. Erreur dans un Client Component wrappé → `<DashboardErrorBoundary>` local
2. Erreur dans un Client Component non wrappé → `app/error.tsx`
3. Erreur dans `app/layout.tsx` ou avant que `error.tsx` ne se charge → `app/global-error.tsx`
4. Route inexistante → `app/not-found.tsx`

---

## 3. Modales — Escape + focus trap

Toutes les modales DOIVENT respecter le contrat WCAG 2.4.3 (Focus order) +
2.1.2 (No keyboard trap, sauf piège sortable par Escape) :

- **`role="dialog"` + `aria-modal="true"`** sur le conteneur racine
- **`aria-label`** ou **`aria-labelledby`** pour le titre accessible
- **Escape ferme** la modale (handler `keydown` au niveau document)
- **Focus piégé** : Tab cyclique reste dans la modale, ne sort pas vers
  l'arrière-plan
- **`returnFocus`** : à la fermeture, le focus revient sur l'élément
  déclencheur (bouton qui a ouvert la modale)
- **Focus initial ancré explicitement** (`data-autofocus`), jamais laissé au
  premier tabbable. Cible par défaut : le conteneur `role="dialog"` lui-même
  (`tabIndex={-1}`). ⚠️ **Contrat récent, dette ouverte** : seules
  `WelcomePopup`, `ShareWelcomePopup` et `RepresentationSwitch` le tiennent à ce
  jour — les 7 autres modales sous `FocusLock` (`InfoModal`, `ShareExportModal`,
  `ChartFullscreenDialog`, `PinModal`, `PhotoLightbox`, `FiltresOverlay`,
  `EspecesPageClient`) focalisent encore leur premier tabbable. Ne pas lire cette
  puce comme un état des lieux ; leur mise au contrat est reportée.

**Pattern recommandé** (Option A R7 AC5) — `react-focus-lock` :

```tsx
'use client'
import { useEffect } from 'react'
import FocusLock from 'react-focus-lock'

export default function MyModal({ isOpen, onClose, children }) {
  useEffect(() => {
    if (!isOpen) return
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <FocusLock returnFocus>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mon titre"
        tabIndex={-1}
        data-autofocus
        className="focus:outline-none"
      >
        {children}
      </div>
    </FocusLock>
  )
}
```

**Pourquoi l'ancre `data-autofocus`** — sans elle, `react-focus-lock` retombe sur
le **premier élément tabbable** du piège. Quand ce premier tabbable est un bouton
« Fermer » (fréquent : c'est souvent le seul), il s'affiche à l'ouverture cerclé
de l'anneau de l'agent utilisateur, comme s'il était déjà sélectionné.

**Où poser l'ancre** — l'APG recommande l'élément avec lequel l'utilisateur va le
plus probablement interagir. Deux cas :

- **Dialogue à lire** (message d'accueil, information) → sur le **conteneur**
  `role="dialog"` : le lecteur d'écran annonce son nom accessible et aucun
  bouton ne s'allume. Cf. `WelcomePopup` / `ShareWelcomePopup`.
- **Dialogue à utiliser** (champ de recherche, `radiogroup`, formulaire) → sur
  **le contrôle utile**, sinon on impose un Tab de plus à chaque ouverture. Cf.
  `RepresentationSwitch.tsx` (focus sur le radio actif, pas sur la croix).

⚠️ L'ancre se **déplace**, elle ne s'ajoute pas : `react-focus-lock` élit le
premier `[data-autofocus]` rencontré dans l'ordre du DOM. En poser un sur un
contrôle du corps **sans retirer celui du conteneur** laisse gagner le
conteneur — le réglage voulu est silencieusement ignoré.

⚠️ `focus:outline-none` (sans `-visible`) est **borné au conteneur**, non
interactif — il évite que l'anneau de l'agent utilisateur ne cerne tout le
viewport sur un overlay `fixed inset-0`. Sur un élément **interactif** il
casserait WCAG 2.4.7 : donner à ces éléments un anneau `focus-visible:outline-2
focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]`, qui
ne paraît qu'au focus **clavier**. ⚠️ À ce jour seul le bouton « Fermer » des deux
pop'ups d'accueil le porte. Les autres contrôles de `ShareWelcomePopup`
(« Copier la citation », lien de confirmation) retombent encore sur l'anneau de
l'agent utilisateur.

**Confirmation de sortie de l'admin** (`AdminDraftProvider`, story backlog-admin-10) : « Quitter sans enregistrer ? », ouverte quand un lien de l'admin quitte une page qui porte des modifications non enregistrées. Même patron (`role="dialog"`, `aria-modal`, `FocusLock returnFocus`, Échap). Échap vaut « Rester ». Dialogue **à utiliser** : `data-autofocus` sur « Rester », le choix sûr, pour qu'une Entrée par réflexe ne détruise rien.

**Le chevron de la feuille de visite** (sous 1024 px, retours du 2026-11-02, `renduDriver.ts`). Il replie la feuille de la bulle en languette pour dégager la cible. Motif de divulgation : un `<button>` de 44 px, nom fixe « Consigne de l’étape », `aria-expanded` seul porte l'état. Il est hors de la ligne du fil d'Ariane que la bulle désigne en `aria-describedby`, sinon son nom serait lu à chaque étape. Masqué (`hidden`) tant que le bandeau de l'étiquette tient la languette. S'il avait le focus, le focus passe à la bulle. La relance de la même étape, qui reconstruit la bulle, lui rend le focus.

**Carte de visite guidée** (`CarteVisite`, story backlog-visites-2-cartes) : la carte d'ouverture ou de fin d'une visite est une modale, rendue en portail sous `document.body`, jamais par driver.js (la bulle pointée, elle, est un calque non modal et l'orchestrateur la masque tant qu'une carte est ouverte : deux couches se disputeraient le focus et l'Échap). Même patron (`role="dialog"`, `aria-modal`, `aria-labelledby` sur le titre, `FocusLock returnFocus`). Échap vaut « Quitter » et c'est la carte qui l'écoute, pas l'orchestrateur. Dialogue **à utiliser** : `data-autofocus` sur le bouton principal, le premier qui n'est pas « Quitter ». Voile en grille centrée, jamais une colonne plein écran : ce n'est pas une feuille. Tests : `src/components/visites/__tests__/CarteVisite.test.tsx` (vrai `FocusLock` sous jsdom : focus initial, rappel du focus sorti et retour au déclencheur y sont mesurables), E2E `e2e/visites/cartes.spec.ts` (Tab, Maj+Tab, axe).

**Feuilles plein écran : un seul en-tête** (story backlog-smartphone-2, décision P5-1 du 2026-10-07). Toute feuille plein écran, présente et future, commence par `EnteteFeuille` (`src/components/ui/EnteteFeuille.tsx`) : titre à gauche, X rond de 44 px à droite, glyphe à l'encre du thème. Le X porte un nom accessible qui dit ce qu'il ferme (« Fermer le sommaire », « Fermer la liste et les filtres des espèces », « Fermer À propos du taxon »), jamais un « Fermer » nu. Le niveau 2 d'une feuille (un écran suivant dans la même feuille) commence par la variante `retour` : bouton « ← Retour » au texte visible, placé avant le titre, sans X. On en sort par Retour seul. L'en-tête porte aussi la réserve haute de zone sûre (`env(safe-area-inset-top)`), qu'on ne pose donc jamais en plus sur la racine de la feuille. Un X qui ne vit pas dans un en-tête de feuille (menu Territoire, accessoire de la carte « Territoires ») prend `BoutonFermerFeuille`, le même X seul. ⛔ Jamais un bouton « Fermer » en dégradé seul sur sa ligne, jamais un titre répété par la carte du dessous. Garde : `src/lib/__tests__/enteteFeuilleCablage.test.ts`, qui découvre seule toute surface `fixed inset-0` + `flex-col`. Une surface qui n'est pas une feuille (visionneuse, comme `ChartFullscreenDialog`) porte la valve `entete-feuille-exempt: <raison>`.

**Le menu de la page** (story backlog-bandeau-3, décision D-S21 du 2026-10-17). Sous 1024 px, la page territoire et les deux fiches portent une barre collante (`MenuPage`, `src/components/navigation/`) dont le bouton « Menu » ouvre un menu plein écran : filtres, diffusion, sommaire. Le bouton a un nom accessible qui contient son texte visible et dit le nombre de filtres actifs (« Menu de la page, 3 filtres actifs »). Son badge est `aria-hidden`. Le menu suit le contrat des feuilles : portail sur `<body>`, `FocusLock`, `role="dialog"`, `aria-modal`, nommé par son titre (`aria-labelledby`), `EnteteFeuille` avec « Fermer le menu », Escape et retour d'Android par `useFermetureFeuille`, un seul défileur en `overscroll-contain`, ni blocage du défilement ni `inert` posé sur la page. Ses écrans suivants vont jusqu'au **niveau 3** (menu, « Filtres », écran de choix) : l'écran « Filtres » est `imbrique` (`EcranSuivant`), donc inerte tout entier, en-tête compris, sous l'écran de choix. Escape de repli dépile un niveau à la fois, le retour d'Android aussi (un `CloseWatcher` par niveau). Choisir une section ferme le menu et met le focus sur l'en-tête de la section, pas sur le bouton. Fermer autrement rend le focus au bouton et une région `aria-live` de la barre annonce le nombre de filtres actifs.

**Le menu des deux accueils** (story backlog-bandeau-7) monte le même dialogue (`DialogueMenu`) et le même bouton (`BoutonMenu`), exportés par `MenuPage.tsx`, sans la barre : le bouton vit dans l'en-tête de l'accueil, sans région `aria-live` (28-4.3a, D5 : l'en-tête du territoire n'annonce rien). À la fermeture, le focus revient au bouton, dont le nom dit le nombre de filtres actifs. Le repli Escape du dialogue écoute `window` : un contenu qui replie quelque chose sur Escape (le panneau des types de la `Sidebar`) écoute `document` et marque l'événement, il passe donc avant. Le menu se ferme au passage à 1024 px et plus, sur les deux accueils comme sur les pages de détail.

**L'accordéon des sections** (story backlog-bandeau-4, disposition `lateral`). La liste du sommaire porte l'accordéon selon le motif de divulgation (pas un `role="tree"`) : chaque entrée est un bouton `aria-expanded` (vrai pour la section ouverte). L'entrée ouverte porte `aria-controls="accordeon-<id>"`, la région de sa section (une `<section aria-labelledby>` titrée par son `h2`), les autres non (une section jamais ouverte n'est pas montée, l'IDREF serait vide). Une section fermée porte `hidden` et sort de l'arbre d'accessibilité. Une entrée à 0 reste actionnable, à plein contraste. L'interrupteur « Une à la fois » est un `role="switch"` avec `aria-checked`, libellé visible, cible de 44 px. Ouvrir une section (entrée, Précédente, Suivante) met le focus sur son `h2` (`tabindex=-1`, `preventScroll`) après le défilement en haut de la section. Jamais sur `<body>`. Le changement de section imposé à l'arrivée sur une autre page est dit par une région `role="status"` toujours présente, vide par défaut. Le nom accessible de « Suivante » commence par son texte visible et dit le compte en clair (« Suivante : Saisons (3), 3 statistiques affichées »). Quand le panneau du sommaire se ferme parce que la fenêtre passe sous 1024 px, le focus va au bouton « Menu », pas au déclencheur masqué (disposition `classique` : en `lateral`, il n'y a pas de panneau, story backlog-bandeau-5). En contraste forcé, piste et pouce de l'interrupteur prennent les couleurs système.

**Les pilules d'une section** (`PilulesSection`, stories backlog-sommaire-12 et backlog-sommaire-17). Une pilule est un seul `<button type="button">` dont `aria-pressed` porte l'état. Son nom est le libellé de la statistique et ne change jamais (« Statistique sans titre » pour un libellé vide). Après un clic, le même nœud reste en place et garde le focus. Le repère sans couleur (WCAG 1.4.1) est un « + » `aria-hidden` devant le nom d'une statistique masquée, jamais devant celui d'une statistique affichée. Affichée, la pilule est un aplat opaque du dégradé, texte `--color-on-degrade` (au moins 4,5:1 en chaque point du dégradé au thème par défaut, `contrastePilules.sommaire-17.test.tsx`). Masquée, le gris `--color-stat-inactive` sous un texte blanc. Hauteur : 36 px sous 1024 px, 28 px au-dessus : WCAG 2.5.8 (24 px) est tenu, 2.5.5 (44 px) ne l'est plus pour les pilules, écart décidé (D-S33). L'anneau de focus fait 2 px et lit `--pilule-accent` (l'encre d'accent du site, dans la page) ou, à défaut, l'accent du sommaire, mesuré sur sa surface : jamais `currentColor`, qui serait blanc sur un fond clair. « Précédente » et « Suivante », au pied d'une section de l'accordéon, gardent 44 px à toutes les largeurs : « Suivante » pleine à l'accent (texte `--color-on-accent`), « Précédente » en contour à l'encre d'accent du site, texte à l'encre de la page. Leur anneau est à l'encre d'accent du site.

**Le bandeau latéral** (story backlog-bandeau-5, disposition `lateral`). À partir de 1024 px, la colonne de gauche (`MiseEnPageLaterale`) porte la tête de la page, montée une seule fois (un seul `h1`, une seule modale de partage), le résumé des filtres et le sommaire. Ce n'est pas un landmark `<aside>` : la tête et les filtres sont le contenu de la page. Le seul landmark qu'il contient est le `<nav>` « Sections de la page ». Il n'est pas modal : ni `FocusLock`, ni `role="dialog"`, ni `inert` posé sur la page. « Modifier les filtres » ouvre l'écran « Filtres » dans la colonne (`EcranSuivant`) : ce qu'il couvre, tête comprise, est `inert`. Retour, Escape (repli écouté sur la colonne seulement, jamais sur `document`) et le retour d'Android le ferment et le focus revient à « Modifier les filtres ». Sous 1024 px, le résumé et le sommaire de la colonne sont en `display: none` : un seul `<nav>` « Sections de la page » est exposé, celui du menu ouvert. Les chiffres clés épinglés y sont compacts (story backlog-bandeau-8) : chaque cellule est une infobulle bascule (patron `EtiquetteDiffusion`), un `<button>` dont le nom accessible est la phrase « libellé complet : valeur exacte (précision) » en `sr-only`, la valeur et le libellé courts étant `aria-hidden`. La bulle (`role="tooltip"`, `--color-accent` et `--color-on-accent`) répète la phrase, sans `aria-describedby` (elle serait lue deux fois). Survol à la souris, toucher au doigt, Entrée ou Espace au clavier, Échap même sans le focus, perte de focus. Une seule bulle à la fois, ancrée à la grille, jamais rognée par la colonne ni recouverte par le cadre suivant. Sous 1024 px, la grille compacte est en `display: none`, hors de l'arbre et du parcours au clavier. La diffusion y est empilée, un bouton par ligne, sans changement de sémantique (même `radiogroup`, mêmes `radio` et `aria-checked`).

**Écran de choix dans une feuille** (story backlog-smartphone-4, décisions P6-1 à P6-5 du 2026-10-07). Dans une feuille plein écran (sous 1024 px), un filtre n'est jamais une liste qui se déroule ou qui flotte sous un clavier : c'est une **ligne** (`LigneDeChoix`, « Famille : Toutes › », bouton de 44 px dont le nom accessible est son texte visible, chevron `aria-hidden`) qui ouvre un **écran de choix** (`EcranDeChoix`), écran suivant de la même feuille (`FeuilleEcranSuivant`). C'est la feuille qui le décide en posant le fournisseur. Le composant lit `useEcranSuivant()` et ne consulte jamais le gabarit. Contrat a11y :

- **Un seul `FocusLock`**, celui de la feuille : l'écran est rendu par portail dans un emplacement **à l'intérieur** de la feuille, jamais sur `document.body`. Le menu reste monté dessous, `inert`. Pas de `role="dialog"` ni de voile sur l'écran : ce n'est pas une seconde modale.
- **Escape dépile d'abord** : la feuille garde **un seul** gestionnaire d'Escape ; écran de choix ouvert ⇒ « ← Retour », sinon ⇒ fermer la feuille. L'écran n'écoute pas le clavier (il s'inscrit auprès de la feuille par `inscrireRetour`) : deux écouteurs sur `document` se départagent par leur ordre d'inscription, c'est-à-dire par hasard.
- **Le focus revient à la ligne** qui a ouvert l'écran (Retour, Escape, choix simple). La ligne se focalise elle-même au toucher : Safari iOS ne focalise pas un bouton touché.
- **Avec recherche, le `focus()` du champ part dans le gestionnaire du toucher** : `flushSync` monte l'écran, puis `focus()` avant de rendre la main. ⛔ Ni `setTimeout`, ni `useEffect`, ni `requestAnimationFrame`, ni `await` entre les deux : iOS n'ouvre le clavier que pour un `focus()` exécuté dans le geste.
- **Le champ de recherche fait 16 px** (`text-base!`) : sous 16 px, iOS zoome la page à chaque ouverture. Le viewport, lui, ne coupe pas le zoom (WCAG 1.4.4).
- **Liste** : `role="listbox"` (`aria-multiselectable` en choix multiple) d'options `role="option"` + `aria-selected`, chacune d'au moins 44 px. Avec recherche, motif combobox (le focus reste dans le champ, `aria-activedescendant`, Entrée coche, nombre de résultats annoncé en `aria-live="polite"`) ; sans recherche (liste courte, au plus 12 valeurs), la liste est focalisable et répond aux flèches, Début, Fin, Espace et Entrée. Une valeur sans espèce reste visible, `aria-disabled`. Les messages (« Aucune valeur… », « … et N autres ») sont hors du listbox.
- **Sorties** : « ← Retour » seul en haut (bord gauche à 16 px au moins, hors de la bande du geste « page précédente » d'iOS) ; en choix multiple, un pied « ← Retour · N espèces » dont le chiffre est celui de l'en-tête de la page, ou rien tant qu'il n'est pas connu (⛔ jamais « 0 » par défaut). En choix simple, toucher une valeur applique et revient.
- **Pas de scroll-lock** : un seul conteneur défile dans l'écran et il porte `overscroll-behavior: contain`.

Tests : `src/components/filters/__tests__/EcranDeChoix.test.tsx`, `src/components/especes/__tests__/FiltresPanel.lignes.test.tsx`, `src/app/especes/__tests__/ecranDeChoixTiroir.page.test.tsx`, E2E `e2e/mobile/ecran-de-choix-menu-espece-backlog-smartphone-4.spec.ts`.

**Cas particulier — modale sans Escape** (ex. PinModal) :

Si la modale est un gate d'accès (PIN, captcha, login bloquant) qui n'a pas
d'option de fermeture légitime, ne **pas** brancher Escape. Garder uniquement
`<FocusLock>` sans `returnFocus` (le focus repart vers le contenu débloqué via
`onSuccess`). Documenter en commentaire le choix de design.

**Une visite guidée doit pouvoir traverser la modale** (story `backlog-visites-5-v1-pnr`). Le moteur des visites lit la sémantique : une feuille, un tiroir ou une modale qui cache la page se déclare `role="dialog"` **et** `aria-modal="true"` et son bouton de fermeture ou de retour porte `data-tour-fermer`. Quand la cible d'une étape est derrière, la bulle désigne ce bouton. `EnteteFeuille` pose déjà le marqueur. Une feuille à en-tête propre le pose elle-même. Détail : [docs/visites/README.md](visites/README.md#ce-que-le-moteur-fait-seul).

### 3 bis. Calque de stat : dialogue NON modal (story backlog-smartphone-8)

Sous 1024 px, Infos, Vue tableau, menu d'actions et filtres de l'entonnoir s'ouvrent dans un
**calque posé dans la stat** (`src/components/visu/StatOverlay.tsx`), pas dans une modale. Il
déroge au contrat du § 3 sur trois points, volontairement :

- **`role="dialog"` SANS `aria-modal`**, aucun voile, **aucun `<FocusLock>`** : le calque
  recouvre une stat, pas la page. Le reste de la page reste atteignable au clavier et au
  lecteur d'écran ; le piéger dans un panneau de 240 px ferait croire que la page s'est réduite
  à lui.
- **Fermeture** : X (44 px, nommé par ce qu'il ferme : « Fermer les infos »), **Échap**, le
  bouton qui l'a ouvert, ou un toucher bref dans une AUTRE stat (qui exécute aussi son action).
  **Jamais** au toucher sur le fond de page ni sur la même stat, **jamais** au défilement
  (déplacement > 8 px). Prédicat pur : `src/components/visu/fermetureCalque.ts`.
- **Focus** : à l'ouverture, le conteneur (contenu à lire : Infos, Vue tableau) ou le premier
  contrôle du corps (Actions, Filtres), jamais le X ; à la fermeture, retour au déclencheur
  **seulement** si le focus était dans le calque ou perdu sur `<body>`. Un calque fermé par le
  toucher d'une autre stat ne vole pas le focus que ce toucher vient de donner.

Nom accessible : « {panneau} : {titre de la stat} » (`aria-labelledby` à deux identifiants : le
titre visible et un suffixe masqué. Deux `span` dans un même titre se collent au calcul du nom).
Le calque porte `EXPORT_EXCLUDE_ATTR` : il n'est jamais peint dans un PNG.

L'**entonnoir** qui ouvre le calque Filtres est un vrai `button` (`aria-expanded` reflète l'état
EXPLICITE, calque ouvert ou popover épinglé, jamais le survol. `aria-controls`). Il obéit au
**geste** (`src/lib/responsive/geste.ts`) : souris, popover au survol. Doigt, calque. Clavier
(clic sans `pointerdown`), popover épinglé que Échap referme.

---

## 4. `prefers-reduced-motion` — gating animations

Les utilisateurs ayant activé l'option OS « Réduire les animations » (macOS,
Windows, GNOME, etc.) doivent obtenir une expérience sans boucles
d'animations. Couvert à 3 niveaux :

### 4.1. Règle CSS globale

[`src/styles/globals.css`](../src/styles/globals.css) déclare une règle
universelle qui force toutes les animations / transitions CSS à durée
quasi-zéro :

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

Couvre : `.fade-in-up`, `.fade-in-scale`, `.slide-in-right`, `@keyframes
gradient`, transitions Tailwind et toute future animation déclarative. Les
transitions Nivo générées par `react-spring` côté DOM sont également gouvernées
par `transition-duration` et donc neutralisées.

### 4.2. Hook React `usePrefersReducedMotion()`

Pour les animations contrôlées en JavaScript (requestAnimationFrame, Web
Animations API, bibliothèque d'animation, etc.), utiliser le hook :

```ts
'use client'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'

const reducedMotion = usePrefersReducedMotion()
const rampTransitionMs = reducedMotion ? 0 : CHOROPLETH_RAMP_TRANSITION_MS
// …
if (reducedMotion) { map.current?.jumpTo({ pitch }); return }
```

Extrait de [`Map.tsx`](../src/components/Map.tsx) : la transition de rampe tombe à 0 et la
carte saute à l'inclinaison voulue au lieu d'y glisser. Voir
[src/hooks/usePrefersReducedMotion.ts](../src/hooks/usePrefersReducedMotion.ts).
Le hook réagit en temps réel aux changements (`MediaQueryList` listener) et
nettoie son listener au unmount.

### 4.3. État vide et Nivo `motionConfig`

- **État vide** ([`NoDataAnimation.tsx`](../src/components/NoDataAnimation.tsx)) :
  une icône fixe, masquée aux lecteurs d'écran (`aria-hidden`), au-dessus du
  message ; rien ne bouge, donc rien à régler sur « Réduire les animations ».
- **Nivo `motionConfig`** : couvert par la règle CSS globale (les transitions
  CSS générées par `react-spring` respectent `transition-duration: 0.01ms`).
  Pas de patch ciblé requis.

---

## 5. Checklist ARIA pour nouveau composant interactif

Pour tout nouveau composant qui n'est pas un simple `<button>` ou `<a>`,
appliquer la checklist suivante :

### 5.1. Composant interactif simple

- [ ] Utiliser un élément sémantique natif (`<button>`, `<a>`, `<input>`)
      plutôt qu'un `<div>` avec `role` + `tabIndex`
- [ ] Si le contenu visible n'est pas explicite (ex. icône seule),
      ajouter `aria-label` (ou `title` en complément, pas en remplacement)
- [ ] Les icônes décoratives (Lucide, etc.) doivent porter `aria-hidden="true"`

**Pattern bouton icône-only avec label dynamique** (story `backlog-a11y-quinn-trous-v010`,
AC1 — site StatsToggle X) :

```tsx
// Bouton qui retire un item dont le libellé est connu : interpoler dans aria-label.
<button
  onClick={() => removeItem(item.key)}
  aria-label={`Retirer ${item.label}`}
>
  <X size={12} aria-hidden="true" />
</button>
```

Règle : utiliser **`aria-label`** (annoncé par tous les lecteurs d'écran), pas `title`
seul (non-annoncé par certains AT — cf. anti-patterns §5.1). L'icône `<X>` reçoit
`aria-hidden="true"` car la sémantique est portée par l'attribut du parent.

### 5.1 bis. Affordance des cliquables : la main sans classe à se rappeler

Story `backlog-cliquables-1`. Tailwind 4 a retiré du preflight le `cursor: pointer` que la v3 posait
sur `button` : le navigateur rend `default` et un bouton ne se distingue plus du texte au survol.

**La règle.** `src/styles/globals.css`, en `@layer base`, donne la main à tout contrôle natif et à
tout rôle ARIA cliquable :

- `button`, `summary`, `select`, le `label` qui enveloppe une case ou un radio, les `input` de type
  `checkbox`, `radio`, `range`, `file`, `color`, `submit`, `reset`, `button`, `image` et le
  `::file-selector-button` ;
- les rôles `button`, `tab`, `option`, `menuitem`, `menuitemcheckbox`, `menuitemradio`, `switch`,
  `radio`, `checkbox`, `treeitem`.

Un nouveau `<button>` a donc la main sans `cursor-pointer`. Les `cursor-pointer` existants sont
redondants et inoffensifs, on ne les retire pas.

**Désactivé : `not-allowed`.** Les mêmes éléments en `:disabled` ou `aria-disabled="true"` et le
`label` d'une case désactivée, reçoivent `cursor: not-allowed`. `aria-disabled` est couvert, ce que
`disabled:cursor-not-allowed` ne fait pas (il ne voit que `:disabled`).

**La cascade.** La règle est sous `:where()` (spécificité nulle) dans la couche `base` :

- un utilitaire `cursor-*` posé sur l'élément l'emporte toujours (`cursor-grab` des poignées
  dnd-kit, `cursor-default` de l'entrée inactive de `ListeSommaire`, des cartes KPI) ; c'est la
  façon de dire « ce bouton n'a pas la main » ;
- les contrôles MapLibre (CSS importé en `layer(utilities)`) et les boutons de driver.js (hors
  couche) gardent leurs propres curseurs ;
- ⛔ **aucune déclaration `cursor` hors couche dans `globals.css`** : elle battrait les utilitaires.
  Un curseur propre à une classe s'écrit en `@layer components`.

**Les gardes.** `src/styles/__tests__/curseurSocleCompilation.test.ts` (vitest, tourne en CI) prouve
la règle écrite en couche `base`, chaque sélecteur présent après compilation et aucun `cursor` hors
couche. `e2e/curseur-socle-cliquables-1.spec.ts` (Playwright, local) mesure `getComputedStyle` sur
les boutons nommés et sur un échantillon de chaque sélecteur. La liste des sélecteurs est partagée
par les deux : `src/styles/__tests__/curseurSocle.ts`. jsdom ne lit pas la feuille : un test de rendu
vitest ne prouve jamais un curseur posé en CSS.

**Ce que la règle ne couvre pas :**

| Cas | Où |
|---|---|
| Élément non sémantique (`div`, `span`, `label` avec `onClick`, sans rôle) | garde de lint, ci-dessous |
| Couches cliquables de la carte MapLibre (canvas) | helper de la carte, ci-dessous |
| Éléments des graphiques Nivo et formes SVG maison | helper des graphiques, ci-dessous |

**Un élément qui se clique est un contrôle** (story `backlog-cliquables-2`). C'est un `<button>` ou
un `<a href>`. À défaut, un rôle ARIA, un `tabIndex` et le clavier. Le build le garde :
`eslint.config.mjs` passe en `error` `no-static-element-interactions`,
`no-noninteractive-element-interactions`, `click-events-have-key-events` et
`interactive-supports-focus` (`jsx-a11y`), sur `src/**` hors tests et `npm run lint:style` tourne
dans `build:prod`.

- **Convertir d'abord.** Exemple : l'interrupteur « Vue figée » des options avancées du partage
  (`src/components/export/partager/OptionsAvancees.tsx`, `Toggle`) était un `<label onClick>` sans
  input ; il est devenu `<button type="button" role="switch" aria-checked>`, comme
  `ToggleSwitch.tsx` et bascule à Espace et Entrée.
- **La valve n'est admise que pour un fond de modale ou un widget composite** dont le clavier vit
  ailleurs. C'est le commentaire ESLint standard, avec une raison qui nomme ce chemin clavier, ou
  qui dit que le geste n'en est pas un :

  ```tsx
  {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- fond de modale : au clavier, Échap (écouteur keydown ci-dessus) et le bouton « Fermer » ferment */}
  <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
  ```

  (`src/components/ui/InfoModal.tsx`). Un combobox `aria-activedescendant`
  (`ChoroplethTaxoSearch.tsx`) valve `interactive-supports-focus` sur ses options : le focus reste
  sur le champ, une option focalisable le volerait et fermerait la liste.
- **Les gardes.** `src/lib/__tests__/valvesInteractionsA11y.test.ts` refuse une valve sans raison
  et gèle leur nombre (à la baisse seulement : une valve convertie rabaisse `PLAFOND`) ;
  `src/lib/__tests__/lintInteractionsConfig.test.ts` vérifie les quatre règles à `error` dans la
  configuration résolue. `reportUnusedDisableDirectives: 'error'` purge les valves devenues
  inutiles.
- `no-noninteractive-element-interactions` reprend les options `recommended` du plugin : `onLoad`
  et `onError` d'une `img` ou d'une `iframe` ne sont pas des gestes. `onClick` reste surveillé
  partout.

**La main sur une couche de carte** (story `backlog-cliquables-3`). Le canevas MapLibre échappe au
CSS : toute couche passée à `map.on('click', couche, …)` est passée, au même endroit, à
`brancherCurseurCouches(map, [couche])` (`src/lib/carte/curseurCouches.ts`), qui pose
`CURSOR_CLICKABLE` et ne rend la flèche qu'une fois quittée la dernière couche cliquable survolée.
La garde `src/lib/carte/__tests__/curseurCouchesCablage.test.ts` refuse un clic de couche sans
branchement, sauf valve `curseur-couche-exempt: <raison>` sur la ligne du clic.

**La main sur un élément de graphique** (story `backlog-cliquables-4`). Nivo 0.99 ne pose presque
jamais `cursor: pointer` sur ses formes SVG : une barre, une part ou un point qui filtre montrait la
flèche. La main apparaît sur ce qui filtre au clic et nulle part ailleurs (marges, axes, parts
inertes, graphique sans `onSelect`).

- **Le geste.** Chaque présentation filtrable passe `surEntreeDatum(evenement, cliquable)` et
  `surSortieDatum(evenement)` (`src/lib/charts/curseurGraphique.ts`) aux props de survol de son
  composant Nivo (`onMouseEnter` / `onMouseLeave`, ou `onArcMouseEnter`, `onRibbonMouseEnter`,
  `onNodeMouseEnter`…). `cliquable` est **le prédicat du `onClick`**, factorisé une fois et lu par
  les deux (`isFilterable` et datum non inerte : part « Autres », nœud racine, Inconnu, `isRest`,
  nœud éteint, vue verrouillée). Le curseur s'écrit sur la racine la plus proche
  (`ATTR_RACINE_ETIQUETTE`, que toute présentation étale par `etiquette.racineProps`, ou
  `ATTR_RACINE_CURSEUR`, posé par `RepresentationFrame`, le contenu de `PanZoomViewport` et la racine
  territoire de `TreeTaxonomique`) ; le SVG en hérite.
- **Sous un mesh voronoï** (Line, ScatterPlot, Tree), passer d'un point à l'autre n'émet que
  `onMouseMove` : ces graphiques passent aussi `surEntreeDatum` à `onMouseMove`. Le mesh de Line et
  de Tree désigne toujours le point le plus proche, marges comprises : un clic n'importe où dans la
  zone filtre ce point, la main y est donc honnête.
- **Deux neutralisations et seulement deux** (`globals.css`, `@layer components`, `!important`) :
  le mesh (`[data-ref="mesh-interceptor"]`, `cursor: auto` en ligne) et les cellules de HeatMap
  (`g[data-testid^="cell."]`, `cursor: pointer` en ligne sans condition) héritent de la racine.
- **Formes maison** : un composant de forme posé par la présentation (`SwarmCircle`) pose son
  curseur lui-même par `cursorForNode`, comme les SVG `d3-hierarchy`.
- **Sankey** n'expose aucun survol par datum : écouteur `mouseover` natif sur la racine, la forme
  survolée (`rect` d'un nœud, `path` d'un lien) faisant prédicat.
- **Exception écrite** : le Stream garde `cursor-crosshair` sur sa zone de tracé (le clic y choisit
  une année par position continue).
- **Les légendes Nivo restent natives** : `cursor: pointer` si et seulement si l'item a un handler.
  Ne jamais leur ajouter `onMouseEnter` sans `onClick` : elles promettraient un clic.
- **Les gardes.** `src/lib/charts/__tests__/curseurGraphiqueCablage.test.ts` (AST) refuse tout
  élément importé de `@nivo/*` (ou nommé `Responsive…`) qui reçoit un clic dans un fichier sans
  `surEntreeDatum` ni `cursorForNode`, sauf valve `curseur-graphique-exempt: <raison>` sur la ligne
  de l'élément. `curseurGraphique.familles.test.tsx` prouve le curseur de la racine par famille ;
  `e2e/curseur-graphiques-cliquables-4.spec.ts` (Playwright, local) mesure le curseur peint sous la
  souris, là où les neutralisations CSS mordent.

### 5.2. Listbox / combobox / dropdown

Pattern WAI-ARIA Authoring Practices (cf.
[WAI-ARIA Listbox pattern](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/)) :

```tsx
// Trigger
<button
  role="combobox"
  aria-haspopup="listbox"
  aria-expanded={isOpen}
  aria-controls={listboxId}
  aria-label="Choisir un mois"
>
  ...
</button>

// Dropdown
<div id={listboxId} role="listbox" aria-label="Choisir un mois" aria-multiselectable>
  {options.map(opt => (
    <button role="option" aria-selected={isSelected(opt)} onClick={...}>
      {opt.label}
    </button>
  ))}
</div>
```

Voir [`src/components/CustomSelect.tsx`](../src/components/CustomSelect.tsx).

**Échap ferme la liste ouverte** et rend le focus au déclencheur, dans un `onKeyDown` React qui appelle `preventDefault()` (`CustomSelect`, story `backlog-visites-5-v1-pnr`). Un écouteur natif posé sur `document` à l'ouverture passe APRÈS ceux déjà inscrits : son `preventDefault()` arrive trop tard pour eux.

**Dans une feuille plein écran, une liste devient un écran de choix** (story backlog-smartphone-5, P6-2 : la règle suit le contenant). Le motif ci-dessus est celui de la liste FLOTTANTE, réservée au grand gabarit et à l'admin. Sous 1024 px, dans une feuille (feuille de filtres des fiches et de la comparaison, menu Territoire, menu Espèce), les cinq sélecteurs du dépôt (`CustomSelect` et `MonthSelect`, `SpeciesAutocomplete`, `RechercheTaxonUnifiee`, `ChoroplethTaxoSearch`, `TerritoireTypeahead`) rendent une ligne et un écran de choix (contrat au §3, « Écran de choix dans une feuille ») :

- **Une source, deux rendus.** Chaque sélecteur expose sa source par un hook voisin (`useSourceListe`, `useSourceEspeces`, `useSourceTaxoUnifie`, `useSourceChoroplethTaxo`, `useSourceTerritoires`) qui rend une `SourceChoix` (`src/lib/filters/ecranDeChoix.ts`) ; la liste flottante et l'écran de choix la lisent toutes deux. ⛔ Jamais une seconde implémentation « mobile » d'une recherche.
- **Seuil et plafond** : une liste fermée de 12 valeurs au plus s'affiche en coches sans champ ; au-delà, l'écran porte une recherche locale sans accents et affiche 50 options au plus, avec « … et N autres : précisez la saisie » (`SEUIL_LISTE_COURTE`, `PLAFOND_AFFICHAGE`). Pas de virtualisation (§5.3 bis).
- **Choix simple** (fond de plan, taxon du choroplèthe, territoire d'une fiche) : la valeur s'applique et l'écran revient ; quand le filtre accepte le vide, une option de remise à zéro est en tête (« Tous les taxons », « Tous les territoires »). **Choix multiple** : on coche et on reste ; le pied dit le nombre que publie le pied de la feuille hôte (`usePublierCompteFeuille`), ou « Retour » nu.
- **Placement** (story backlog-smartphone-6) : une liste portalisée se place par `usePositionListeFlottante`, jamais sur `innerHeight`. La fenêtre ignore le clavier virtuel, la partie visible (`visualViewport`) le voit ; la liste s'ouvre vers le haut par `top` + `translateY(-100%)`, jamais par `bottom` et seulement quand le haut fait mieux que le bas. Garde : `src/lib/__tests__/positionListeFlottanteCablage.test.ts`.
- **Garde** : `src/components/filters/__tests__/listesFlottantesCablage.test.ts` refuse un `role="listbox"`, un `aria-haspopup="listbox"` ou un portail en `position: 'fixed'` sans verdict : le fichier est inscrit à son registre (il appelle `useEcranSuivant(`, ou nomme les parents qui le font), ou la ligne porte la valve `liste-flottante-exempt: <raison>`, sur la ligne ou dans le commentaire qui la précède, jamais en tête de fichier.

### 5.3. Tableau triable

Pour un `<table>` dont les colonnes sont triables au clic sur le `<th>` :

```tsx
<th
  aria-sort={sortField === 'nbObs' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
  onClick={() => setSort('nbObs')}
>
  Nb obs <span aria-hidden="true">{sortField === 'nbObs' ? (sortDir === 'asc' ? ' ↑' : ' ↓') : null}</span>
</th>
```

Spec : [`aria-sort` (WAI-ARIA 1.2)](https://www.w3.org/TR/wai-aria-1.2/#aria-sort).
L'icône / la flèche visuelle doit porter `aria-hidden="true"` car
`aria-sort` porte déjà l'information sémantique.

### 5.3 bis. Liste VIRTUALISÉE — ce que le clavier peut et ne peut pas atteindre

Deux listes du produit sont virtualisées (`@tanstack/react-virtual`) : le catalogue
d'espèces (`Zone5Especes`) et la liste des territoires de la sidebar (`ZoneRow`, story
`backlog-perf-sidebar-virtualisation`). Dans une liste virtualisée, **seules ~24 lignes
sur N existent dans le DOM** — les autres ne sont pas masquées, elles ne sont *pas là*.

**Limitation ASSUMÉE, pas subie** : le parcours clavier (Tab) et la recherche native du
navigateur (`Ctrl+F`) ne portent que sur les lignes **montées**. Un utilisateur qui fait
`Ctrl+F` sur « Yzeux » au sommet d'une liste de 2 457 communes ne trouvera rien. C'est
le prix explicite d'une page qui, sans virtualisation, gelait 5,4 s au chargement.

Les compensations suivantes sont **obligatoires** — les retirer transforme la limitation
en régression :

1. **Un champ de recherche `sticky`**, toujours visible quelle que soit la position de
   scroll. C'est le remplaçant direct de `Ctrl+F` : s'il défile hors de vue, il n'y a
   plus *aucun* chemin vers une ligne non montée.
   **Son fond doit être OPAQUE** (`.sidebar-overlay-solid` et non `.input-search-bg`) :
   les lignes virtuelles passent dessous en `position: absolute` et se lisent à travers
   un fond à 10 % d'opacité. L'opacité appartient au **champ**, pas à un bandeau qui
   l'enrobe — un bandeau pleine largeur dessine un cadre franc au milieu d'une carte
   glassmorphique (essayé, rejeté au gate visuel du 2026-07-29).
2. **Un scroll programmatique par INDEX** (`scrollToIndex`), jamais `scrollIntoView` :
   ce dernier vise un nœud DOM et le nœud visé n'existe pas quand la ligne est hors
   fenêtre — précisément le cas où l'on voulait scroller. Et son déclencheur doit être
   le **changement d'identité sélectionnée**, jamais l'index : l'index est dérivé de la
   liste filtrée, donc il bouge à chaque frappe et piloter le scroll dessus ramène
   l'utilisateur de force sur sa sélection à chaque caractère tapé.

> ⚠️ **Une troisième compensation a existé et a été RETIRÉE le 2026-07-29** : un compteur
> de résultats en `aria-live="polite"`, dérivé du total logique. Arbitrage produit
> explicite (encombrement visuel), pas un oubli — inutile de le « restaurer » en revue.
> **La perte est réelle** : un utilisateur de lecteur d'écran n'est plus averti que son
> filtre a réduit la liste à 4 entrées, ni qu'il l'a vidée. Elle repose désormais
> entièrement sur le champ `sticky` du point 1 — d'où l'insistance sur son fond opaque et
> sa permanence. Si le sujet est rouvert : le remonter **en permanence** (une région live
> insérée contenu compris n'est jamais annoncée, seules les mutations d'une région déjà
> présente le sont) et le dériver de `visibleZones.length`, jamais des `virtualItems` —
> ce dernier produit un mensonge silencieux (« 24 résultats » pour 2 457).

**Patron retenu pour les DEUX listes : PREP-2, « bouton overlay »** (§ ci-dessous).
Le wrapper de ligne est un `<div>` **sans rôle interactif**. La sélection est portée par
un vrai `<button type="button" aria-pressed>` en overlay (`absolute inset-0`, en `z-0`
derrière le contenu). Le contenu est `pointer-events-none` — les clics « corps »
retombent donc sur l'overlay — et le contrôle secondaire (lien/bouton « fiche »)
réactive `pointer-events-auto` **en restant sibling** de l'overlay. Aucun contrôle
focalisable n'est imbriqué dans un autre : `nested-interactive` passe pour de vrai, et
**aucune exclusion axe n'est nécessaire**.

Deux conséquences à ne pas défaire :

- l'overlay étant **vide**, il n'a aucun nom accessible sans `aria-label` — celui-ci doit
  donc **reprendre le nom de l'élément** dans les deux états (`Sélectionner X` /
  `X — cliquer pour désélectionner`) ;
- une infobulle (`title`) sur un contenu `pointer-events-none` **ne s'affiche jamais** :
  la poser sur le wrapper de ligne.

⚠️ **Ce qui N'A PAS été retenu** : le patron `role="listbox"` / `role="option"` avec
focus roving — parce que PREP-2 satisfait déjà l'exigence clavier sans imposer un
raccourci non découvrable (type `Maj+Entrée`) pour l'action secondaire.

⚠️ **Correctif de revue 2026-07-29 — deux affirmations FAUSSES ont vécu ici, ne pas les
réécrire :**

1. « Les deux listes gardent `role="button"` + `aria-pressed` avec un contrôle
   focalisable à l'intérieur ». **Faux.** `CardEspece` a ABANDONNÉ ce patron en
   `prep-postepic10-1` (AC1) précisément pour lever `nested-interactive` et le dépôt ne
   porte aucune exclusion axe côté espèces. La liste des territoires l'avait
   réintroduit ; elle est repassée à PREP-2.
2. « Les ~4 900 arrêts de tabulation meurent avec la virtualisation (~24 lignes montées
   ⇒ ~48 arrêts) ». **Faux.** La virtualisation réduit le DOM **à un instant donné**, pas
   le nombre de pressions de Tab : chaque ligne est montée au fur et à mesure que le
   focus la fait défiler. Le décompte « ~48 arrêts » n'est vrai que pour quelqu'un qui ne
   tabule pas.

⚠️ **Limite RÉELLE et non résolue de toute liste virtualisée** : une ligne qui sort de la
fenêtre est **démontée**, focus compris — `document.activeElement` retombe alors sur
`<body>` et le `Tab` suivant repart du début du document. Aucune des deux listes ne s'en
protège aujourd'hui (les parades usuelles sont `aria-activedescendant` ou l'épinglage de
l'index actif dans le `rangeExtractor`). À traiter le jour où l'une des deux vise un
niveau WCAG contractuel.

### 5.4. Section landmark

Wrapper les zones structurelles dans des landmarks ARIA :

- `<nav role="navigation" aria-label="...">` pour les zones de navigation
- `<main>` pour le contenu principal (un seul par page)
- `<aside>` pour les contenus connexes (sidebar, encarts)
- `<section aria-labelledby="...">` pour les sections logiques

### 5.5. Drag-and-drop

Deux patrons coexistent dans le dépôt. Choisir l'un ou l'autre, jamais un mélange : une poignée focusable qui ne fait rien au clavier est le défaut à éviter.

**Patron A : la poignée clavier, par `KeyboardSensor`.** Pour une liste plate où Espace et les flèches suffisent :

- **Ne pas** mettre `tabIndex={-1}` : laisser `attributes` injecter
  `tabIndex={0}` + `role="button"` + `aria-roledescription="sortable"`
- Ajouter un `aria-label="Réordonner ${nom}"` explicite
- Configurer un `KeyboardSensor` côté `DndContext` pour permettre le
  réordonnancement via Espace + flèches haut/bas

[`SortableToggleList`](../src/components/admin/SortableToggleList.tsx) (Territoires, Boutons et filtres, Espèces, Fiche) suit ce patron depuis la story `backlog-bac-a-sable-admin-13` (partie C) :

- **Mode plat** : `KeyboardSensor` avec `sortableKeyboardCoordinates`. Espace saisit la ligne, les flèches la déplacent d'un cran, Espace la pose, Échap annule ; le focus revient sur la poignée (`setActivatorNodeRef`).
- **Mode sections** (Boutons et filtres) : le patron A dans une section. Le `coordinateGetter` ne retient que les lignes de la section de la ligne saisie (`coordonneesDansLaSection`) : les flèches ne la font jamais passer dans l'autre. Changer de section reste le bouton « Déplacer « X » vers… ».
- **Consignes et annonces en français** (`accessibiliteGlisser`) : la poignée est décrite par « Pour déplacer une ligne, appuyez sur Espace… » et chaque annonce nomme la ligne par son libellé, jamais par sa clé technique (« La ligne « Communes » est posée en position 1 sur 7. »).
- **Le clone du glisser est rendu dans `body`** (`SurcoucheHorsCarte`) : le `backdrop-filter` de `.modern-card` fait de la carte le bloc conteneur d'un `position: fixed`, le clone s'y dessinait décalé et dnd-kit, qui mesure la collision sur lui, désignait dès la saisie une ligne plus basse.
- Preuve : `SortableToggleList.clavier.bas13.test.tsx` (consignes, annonces, bornage) et les scénarios S16 et S16b de `e2e/bas/smoke.spec.ts` (le geste dans un vrai navigateur ; en jsdom, les rectangles sont nuls et le clavier ne déplace rien).

Hors de ce patron, à dessein : le mode éditeur de `SortableToggleList` (`commandesEditeur`), `EditeurLayout` et `ArbreVivantComposer`, qui suivent le patron B.

**Patron B : la poignée souris seule et des boutons.** Pour un arbre, ou dès que le glisser au clavier franchirait une frontière (une section, un conteneur), ce que les flèches de dnd-kit rendent inutilisable :

- la poignée est un `<span {...listeners} aria-hidden="true">`, **sans** les `attributes` de dnd-kit : non focusable (un élément focusable `aria-hidden` serait un fantôme pour les aides techniques) ;
- chaque ligne porte « Monter » et « Descendre » (noms « Monter « {nom} » dans l'ordre »), désactivés en bord de conteneur ;
- pour changer de conteneur : un choix (`<select>` nommé « Déplacer « {nom} » vers »), **puis** un bouton « Déplacer », jamais un déplacement au `onChange` ;
- le focus suit la ligne déplacée : il reste sur la commande actionnée, ou passe sur la commande opposée si elle vient d'être désactivée ; jamais sur `<body>` ;
- la nouvelle position est annoncée par la région `aria-live` de la page, sans en ajouter une.

Exemples : le composeur de l'arbre du vivant ([`ArbreVivantComposer.tsx`](../src/app/admin/especes/ArbreVivantComposer.tsx), boutons seuls) et l'éditeur de sections des écrans Graphiques ([`EditeurLayout.tsx`](../src/components/admin/EditeurLayout.tsx), story `backlog-sommaire-14b`, avec « Déplacer vers » et les annonces de la barre d'enregistrement).

### 5.5 bis. Messages et interrupteurs de l'admin : le sens sans la couleur

Story `backlog-admin-11`. Deux seuils : 4,5:1 pour le texte, 3:1 pour une piste d'interrupteur
(WCAG 1.4.11), mesurés sur `#f7f7f6`. Le texte et les messages sont en palette produit (jetons
`--admin-*` de `globals.css`). Les contrôles actifs (pistes, cases, radios, curseurs, segments,
cartes cochées, boutons) lisent l'accent du tenant depuis le 2026-10-20 (spec
`spec-admin-controles-couleur-accent`, [kit-ui.md](admin/kit-ui.md)) :

- **Piste, case, bordure, point de radio** : l'ENCRE d'accent `--color-accent-ink`, foncée par
  `inkFor` jusqu'à 4,5:1 sur le fond NU `#f7f7f6` : au-delà des 3:1 de WCAG 1.4.11, quel que soit
  l'accent réglé. L'interrupteur CSS de la page Sécurité (case `sr-only`) montre son focus clavier
  sur la piste, contour à l'encre (`peer-focus-visible:`). La piste « Visible par défaut » lit l'encre du primaire `--color-primary-ink`. Au thème
  par défaut, `#a46225` et `#2d5016`, distinctes et mesurées (`adminJetonsSemantiques.test.ts`).
  Limite : un accent égal au primaire confond les deux pistes ; l'œil de la pastille et le nom
  accessible de chaque case portent le sens sans la couleur.
- **Aplat** (« Enregistrer », segment choisi, « Connexion ») : l'accent brut, texte
  `--color-on-accent`. Sur un accent de luminance moyenne, ce texte peut passer sous 4,5:1 ; la page
  Couleurs l'avertit (story 29), sans bloquer.
- **Fond teinté** (carte cochée, radio maison choisi) : `.voile-accent`, dont le repli sans
  `color-mix` est `transparent`. Un utilitaire `color-mix` de Tailwind replierait sur l'accent
  opaque, sous un texte à l'encre d'accent (1,04:1).
- **Aucun texte à l'encre sur un fond teinté** : calée sur 4,5:1 tout juste contre le fond nu,
  l'encre tombe à 4,1-4,4:1 sur le voile au thème par défaut et à 2,15:1 dans une notice teintée
  sans `color-mix`. Sur le voile, seuls la bordure et le point lisent l'encre, le texte lit
  `--admin-text` ; un bouton secondaire à texte d'encre garde un fond blanc et se survole par une
  ombre. Garde : `controlesCouleurAccent.test.ts`.

Messages et listes d'interrupteurs, le sens sans la couleur :

- **Message** : `AdminNotice` (`src/components/admin/AdminNotice.tsx`). Le ton se dit trois fois,
  jamais par la seule couleur : une icône propre au ton (`aria-hidden`), un libellé `sr-only`
  (« Avertissement : »), la teinte. `role="note"` par défaut ; `annonce` passe en
  `role="status"` + `aria-live="polite"` pour un message qui apparaît après un geste.
- **Interrupteurs d'une liste** (`SortableToggleList`) : en-tête de colonnes visuel
  (`aria-hidden`), nom accessible de chaque case qui dit sa colonne et sa ligne
  (`aria-label="Activée : Groupes"`), œil dans la pastille de la colonne « Par défaut ».
  Légende : `LegendeInterrupteurs`, qui rend les interrupteurs eux-mêmes.

### 5.6. Navigation inter-mondes (bascule territoire ↔ espèce)

Référence : [`src/components/layout/AxeSwitch.tsx`](../src/components/layout/AxeSwitch.tsx),
rendu par [`src/components/layout/AxeBanner.tsx`](../src/components/layout/AxeBanner.tsx).

> ⚠️ **Une listbox ne doit JAMAIS naviguer.** `role="listbox"` / `role="option"`
> promettent « choisis une valeur dans un formulaire ». Un contrôle qui change
> d'URL ment sur son affordance. Cette phrase est là pour que le pattern ne
> revienne pas par la porte de derrière : le bandeau d'accueil a porté un listbox
> de navigation pendant tout l'Epic 10 et c'est un audit a11y — pas le
> compilateur — qui l'a attrapé.
>
> ⚠️ **Et `radiogroup`/`radio` ne vaut pas mieux** (story 25-6). Le contrôle est
> depuis un **segmented control** de deux positions, dont l'apparence est reprise
> de [`share/ui/ScopeSegmented.tsx`](../src/components/share/ui/ScopeSegmented.tsx) :
> on copie ses **classes**, jamais sa **sémantique**. Là-bas c'est un vrai choix de
> formulaire, ici c'est de la navigation. Réutiliser le composant referait à
> l'identique la faute ci-dessus.

Le coût n'est pas que sémantique. `role="option"` **impose structurellement** un
`router.push()` impératif, donc fait perdre, définitivement :

| | `role="option"` + `router.push()` | `<Link href>` |
|---|---|---|
| cmd+clic / clic milieu | ❌ | ✅ |
| Survol → URL en barre d'état | ❌ | ✅ |
| **Prefetch Next.js App Router** | ❌ (cold navigate) | ✅ |
| Clic droit → copier le lien | ❌ | ✅ |

Règles du pattern :

- `<nav aria-label="…">` **frère** du `<h1>`, jamais son enfant — un lien dans un
  H1 pollue la navigation par titres. Le `<h1>` n'est pas cliquable.
- **Le segment de l'axe COURANT est un `<span aria-current="page">`**, jamais un
  `<Link>` no-op ni un `<button disabled>` : le premier ment (il promet une
  navigation qui n'a pas lieu) et **casse le mode strict de Playwright** —
  `switchWorldLink()` cible `getByRole('link')` dans ce landmark et doit y trouver
  **un et un seul** lien ; le second promet une action indisponible. Le segment
  courant n'est pas focusable et ne consomme pas un `Tab`. L'état courant passe par
  `aria-current`, **jamais** `aria-selected` (réservé aux rôles de sélection : sur
  un `<span>` de navigation il est ignoré et l'information « vous êtes ici »
  disparaît sans que rien ne casse).
- ⚠️ **Label in Name (WCAG 2.5.3)** — depuis que les deux mondes sont **nommés en
  toutes lettres** sur les pastilles, le nom accessible du lien doit **commencer par
  son texte visible**. L'`aria-label` **complète** le libellé, il ne le remplace
  plus : « Espèce — Catalogue espèces ». Quand le tenant ne différencie pas ses deux
  mondes, on n'écrit **aucun** `aria-label` — le nom accessible est alors le texte
  visible seul (« Espèce ») et « Espèce — Par espèce » serait la redondance
  proscrite. Un `aria-label` qui ne contient pas le texte visible casse la commande
  vocale : « clique sur Espèce » ne trouve plus la cible. Les icônes restent
  `aria-hidden` et n'entrent pas dans le nom accessible.
- **Cible tactile 44 px conservée sur les pastilles** (`min-h-11`, WCAG 2.5.5 AAA).
  Le contrôle la respectait déjà quand il était une icône encadrée : le passage au
  segmented ne doit pas la perdre au motif que le texte « fait déjà de la hauteur ».
- **Aria-label distinct obligatoire** : ce landmark s'ajoute au `<nav>` principal
  de la page (« Sélection du territoire »). Deux landmarks `navigation` anonymes
  sont un défaut a11y connu (`landmark-unique`).
- ⚠️ **Deux `<nav aria-label="Changer de monde">` coexistent dans le DOM** : les
  gabarits desktop et mobile des deux accueils sont **tous deux montés** en
  permanence, départagés par `hidden lg:flex` / `flex lg:hidden` (seuil **1024**,
  `LARGE_MIN` de [`src/lib/responsive/breakpoints.ts`](../src/lib/responsive/breakpoints.ts) —
  ⚠️ ce paragraphe a écrit `min-[1280px]:` jusqu'au 2026-09-06, seuil périmé depuis
  la story 28-1.4 et désormais **interdit** dans `src/**` par la garde G2).
  L'unicité du landmark et le mode strict de Playwright ne tiennent que parce
  qu'axe-core et le moteur de rôles **ignorent `display:none`**. Corollaires :
  passer le masquage à `opacity` (ou à un `h-0 overflow-hidden`, ou à un
  `position:absolute` hors écran) casserait `landmark-unique` **et** le helper
  `switchWorldLink()`, silencieusement pour le premier ; et en **jsdom**
  (aucun CSS appliqué) un rendu de la page entière expose **deux** liens — d'où les
  tests unitaires qui montent `AxeBanner` seul, jamais l'accueil complet.
  ⛔ **`visibility` ne fait PAS partie de cette liste et ce paragraphe a affirmé
  l'inverse jusqu'au 2026-09-06.** Mesuré en revue adverse (Chromium du dépôt, cinq
  `<nav aria-label>` masqués de cinq façons) : `getByRole('navigation', { name })`
  rend **0** sous `visibility:hidden` comme sous `display:none` et **1** sous
  `opacity:0` et sous `height:0; overflow:hidden`. Un masquage en `visibility`
  retire de l'arbre d'accessibilité exactement comme celui d'aujourd'hui — ce
  n'est pas une régression et une garde qui rougirait dessus crierait au loup.
  ⚠️ **Ce « silencieusement » a cessé d'être vrai le 2026-09-06** : la garde **G9**
  ([`e2e/mobile/landmarks-uniques-28-3-8.spec.ts`](../e2e/mobile/landmarks-uniques-28-3-8.spec.ts),
  story 28-3.8) mesure, aux deux gabarits, qu'aucun nom de landmark `navigation`
  n'est visible plus d'une fois. Elle ne **corrige** pas le double montage — la dette
  reste acceptée — elle rend son effondrement **bruyant**.
  ⚠️ **Deux réserves de portée, à ne pas lire en trop grand.** (1) La garde couvre
  **six** surfaces visiteur *quand `OBS_E2E_BYPASS_SECRET` est posé* ; sans lui, les
  deux routes de fiche sont **skippées** et la couverture réelle tombe à quatre.
  (2) Elle ne couvre que le rôle **`navigation`**, là où `landmark-unique` vaut pour
  tous les repères : le même double montage duplique aussi, au repos, la
  `<section aria-label="À propos du taxon">` de `/especes` (rôle implicite `region`),
  que G9 ne voit pas (reporté).
- ⚠️ **Préférer `motion-safe:` en préfixe à `motion-reduce:` en override** quand
  l'animation est portée par des classes. Deux utilitaires de même spécificité
  (`group-hover:opacity-0` puis `motion-reduce:opacity-100`) se départagent à
  l'**ordre de génération Tailwind** : l'échec est silencieux et arrive le jour où
  cet ordre change. `motion-safe:` fait que la règle n'existe simplement pas.
- **Côté tests : sélectionner par rôle + landmark, jamais par texte.** Le serveur
  E2E tourne sans DB, les deux mondes y portent le même titre ⇒ le tenant ne
  différencie rien ⇒ le lien n'a **aucun `aria-label`** et son nom accessible se
  réduit au libellé générique du segment (« Espèce » / « Territoire »). En prod, ce
  même nom porte le titre du tenant : un sélecteur texte serait vert en CI et faux en
  prod. Helper unique : [`e2e/helpers/switch-world.ts`](../e2e/helpers/switch-world.ts).

---

### 5.7. Arbre du vivant — contrat a11y (représentations composables, Epic 23)

La Zone 4 de `/especes` expose l'arbre du vivant sous forme de **représentations
composables** (Epic 23). Le dendrogramme SVG (`TreeTaxonomique`) et les reprs
graphiques (icicle/sunburst/treemap/galaxie) sont **visuelles seulement**. La
**représentation TABLE** (`role="tree"`, `TaxoTreeTable`) est le **backbone a11y** — « le
tableau EST la page » dans le flux lecteur d'écran / clavier.

**Checklist de release (à re-vérifier à chaque repr ajoutée) :**

- **DOM / focus order** : **`RepresentationSwitch`** (menu `radiogroup`, en-tête de la card arbre,
  frère de « Filtres ») → affordance parlée → **TABLE `role="tree"`** (toujours montée) → SVG
  `aria-hidden="true"` APRÈS. Monté par le SEUL `RepresentationHost` (couture UNIQUE, INV-C — pas
  de defense-in-depth). **Le menu ne peut JAMAIS couper l'a11y** : le backbone TABLE est hors
  `available[]` (monté inconditionnellement par le host), donc même `available: ['tree']` (aucune
  table activée par l'admin) laisse le `role="tree"` `.sr-only` en place (story 23-3).
- **`RepresentationSwitch` (23-3)** : `role="radiogroup"` + `aria-label` ; chaque tuile
  `role="radio"` + `aria-checked` ; **roving tabindex** (un seul `tabindex=0`, le focus reste sur
  le radio au switch) ; ←/→/↑/↓ déplacent ET appliquent la sélection ; région `role="status"`
  `aria-live="polite"` annonce la repr courante. **Dégradation par CONTENU** : 1 repr → aucun
  rendu ; 2-3 → panneau de tuiles ; 4+ → tuiles ordonnées. Nudge unique (pulse + tooltip) mémorisé
  `localStorage` **pour le nudge SEUL** (jamais la valeur `repr` — elle vit dans `?repr`, résolue
  serveur). Toute animation (pulse, crossfade ~250ms au switch) gatée `usePrefersReducedMotion()`.
- **Invariant** : **≥1 backbone `role="tree"` monté INCONDITIONNELLEMENT** (`.sr-only`
  Tailwind — `position:absolute`/`clip`, JAMAIS `display:none` qui sortirait la table de
  l'arbre a11y). La config `representations_config` peut cacher des reprs *visuelles*, jamais
  le backbone.
- **Aucun focusable sous `aria-hidden`** (WCAG 4.1.2) : le SVG visible est `aria-hidden` et
  tout focusable dedans porte `tabindex="-1"` (déjà le cas côté nivo — vérifier, ne pas
  régresser).
  ⚠️ **Sonder `[tabindex]` seul NE SUFFIT PAS et ça a coûté un bug vert** (story 26-7) : un
  `<button>` nu n'a pas d'attribut `tabindex` et passe à travers. Les boutons du fil d'Ariane du
  drill (`RepresentationBreadcrumb`) ont vécu focusables sous `aria-hidden` depuis
  `backlog-especes-repr-polish` avec un test **vert** au-dessus. La sonde qui fait foi est
  `button, a[href], input, select, textarea, [tabindex]` et elle doit être exercée **en vue
  drillée** (le fil d'Ariane n'existe qu'après un re-root) — cf.
  `IcicleRepresentation.test.tsx` / `SunburstRepresentation.test.tsx`.
- **Représentations à AIRE / RÉSEAU** (icicle — story 23-5 ; sunburst polaire — story 23-6 ; treemap
  Nivo `@nivo/treemap` — story 23-7 ; galaxie Nivo `@nivo/network` — story 23-8) :
  le SVG entier est `aria-hidden="true"` (au niveau host pour les charts Nivo treemap/galaxie — le
  conteneur de la repr visible non-table porte déjà `aria-hidden`), **aucun focusable** (aucun
  `tabindex ≥ 0`), l'a11y est intégralement **déléguée au backbone `role="tree"` inconditionnel** (la
  table). Ce sont des **façades visuelles** au-dessus du backbone — « un backbone parfait vaut mieux
  que six façades bancales » (§P8). La parité d'action est déjà assurée par le contrat commun
  (`onFilterNode` = clic icicle ≡ Entrée table).
- **⚠️ Double-clic de l'Empilement, du Rayonnement et de la Couronne : il CHANGE l'état filtrable,
  donc il a un équivalent clavier** (story `backlog-especes-vue-derivee-du-filtre-1`, 2026-09-29,
  M8 ; la Couronne l'a rejoint avec `-2`, le même jour). Le
  double-clic n'est plus un re-root purement visuel : il pose le filtre ET la racine de vue de la
  page. L'ancienne règle (« purement visuel : aucun équivalent clavier requis ») est donc caduque.
  L'équivalent est **Maj+Entrée** sur un `treeitem` de la table (`role="tree"`, le seul chemin
  clavier, les SVG restant `aria-hidden`) : sur un nœud forable (règne à ordre, hors « Inconnu »,
  même prédicat `isDrillableNode` que la souris), il filtre ET explore ; sur une famille ou
  « Inconnu », il fait ce que fait Entrée, comme le double-clic n'y fait que ses simples clics.
  Entrée et Espace restent le toggle du filtre, Maj+Espace aussi. L'aide parlée du host le dit
  (`RepresentationHost`, `.sr-only`) et nomme les trois représentations. Le **retour** vers la vue
  globale passe par le fil d'Ariane principal de la page (segment « Vivant », ancêtres) et par la
  corbeille des filtres, tous deux déjà atteignables au clavier.
- **⚠️ Bouton Précédent du navigateur : il défait un geste de navigation de l'arbre** (story
  `backlog-especes-vue-derivee-du-filtre-2`, C5). Le double-clic (et Maj+Entrée), le clic dans le
  fil d'Ariane principal et la corbeille empilent chacun une entrée d'historique ; Précédent
  restaure le filtre de lignée, le nœud actif et la racine de vue d'avant le geste, Suivant les
  rétablit. C'est donc aussi un chemin CLAVIER (Alt+←, Cmd+[) vers l'état précédent, sur les trois
  représentations navigables. Aucun paramètre d'URL : tout vit dans `history.state`. Les filtres
  hors lignée (groupe, statuts, années) ne sont pas concernés.
- **⚠️ Drill re-root : LIVRÉ sur l'Empilement ET le Rayonnement** (`backlog-especes-repr-polish`,
  Commit 5) — cette page a dit « différé sur l'icicle » longtemps après la livraison, comme trois
  commentaires de code corrigés par la story 26-7. Depuis 26-7 le geste est **annoncé** par trois
  canaux visuels : curseur distinct sur les nœuds forables, ligne « Double-clic pour explorer » au
  tooltip (uniquement là où c'est vrai — jamais sur une famille ni sur « Inconnu ») et un chip
  d'amorce one-shot. Le **canal accessible**, lui, est la `description` du registre rendue sous la
  grille du `RepresentationSwitch` (story 26-6, `aria-describedby`, dans un vrai `role="dialog"`) :
  elle nomme le geste. ⛔ Ne PAS ouvrir le SVG ni son wrapper `aria-hidden` pour « rendre les
  chromes accessibles » — le backbone `role="tree"` reste la seule couture a11y (INV-C).
- **⚠️ Fil d'Ariane du drill : RETIRÉ PARTOUT** (stories `backlog-especes-vue-derivee-du-filtre-1`
  pour l'Empilement et le Rayonnement, `-2` pour la Couronne, M7) : un seul fil d'Ariane, le
  principal de la page, atteignable au clavier. Le composant `RepresentationBreadcrumb` n'existe
  plus. Le paragraphe ci-dessous ne vaut plus que pour le bouton « Recadrer ».
- **⚠️ Bouton « Recadrer » : SOURIS SEULEMENT, assumé** (story 26-7). Il porte `tabindex="-1"`
  parce qu'il vit sous `aria-hidden`. Le motif est celui déjà acté ci-dessus : il pilote un
  **état de VUE** (le cadrage), jamais l'**état filtrable** et le backbone `role="tree"` expose
  l'arbre **entier** au clavier à tout moment, donc rien ne devient inatteignable. Rendre ce geste
  public ne crée **pas** de dette a11y.
  Le chip d'amorce, lui, est **non focusable par construction** : il n'a pas de bouton « fermer »
  (ce serait exactement la violation 4.1.2 ci-dessus) et se ferme par auto-dismiss et au premier
  drill.
- **⚠️ Galaxie (23-8) — risque VESTIBULAIRE spécifique, reduced-motion FIGÉE.** Un réseau
  force-dirigé (`@nivo/network`) est le SEUL de la palette dont l'auto-mouvement pourrait persister
  (WCAG 2.2.2 Pause/Stop/Hide + 2.3.3 Animation from Interactions). Sous `prefers-reduced-motion`,
  `GalaxieRepresentation` passe `animate={false}` : Nivo calcule un layout STATIQUE
  (`forceSimulation(...).stop()` + `tick(iterations)`, aucune boucle perpétuelle) et pose les astres
  à leurs positions finales SANS transition (`immediate: !animate`) ⇒ galaxie immobile, « si un pixel
  bouge seul, il passe par le hook » (§P8). C'est le trait a11y UNIQUE de cette repr (les autres
  façades n'ont pas d'auto-motion à neutraliser). Preuve : `GalaxieRepresentation.test.tsx`
  (`animate=false` sous reduced-motion mocké) + règle CSS globale `globals.css` (§4.1).
- **Roving tabindex** : un SEUL `treeitem` focusable à la fois (`tabindex=0`, tous les autres
  `-1`). Nav WAI-ARIA Tree : ↑/↓ ligne visible, → déplie/descend, ← replie/remonte, Home/End,
  Entrée/Espace = cross-filter (`useTreeKeyboardNav` + cœur pur `treeNavStep`).
- **Parité d'action clavier** : toute action possible sur le SVG a son équivalent clavier
  dans la table (drill = `onFilterNode`). Casser ça = risque RGAA 2.1.1 / 4.1.2 réel.
- **Compteur décoratif** : intégré au **nom accessible** du nœud (« Oiseaux, Aves, 412 espèces
  observées »), pas une 2ᵉ colonne navigable → `role="tree"`, **PAS `role="treegrid"`** (le
  treegrid ne se justifie qu'à ≥2 colonnes navigables). Métrique = espèces observées
  (`cd_ref_sp`, INV-F), JAMAIS « biodiversité » (§P7).
- **Tri** : l'état du tri est porté par le **nom accessible** du bouton (« Tri alphabétique.
  Activer pour trier par nombre d'espèces observées décroissant. »), **sans `aria-sort`**.
  WAI-ARIA ne permet `aria-sort` que sur un en-tête de colonne et l'arbre (`role="tree"`) n'en a
  pas : le misuse, longtemps « assumé », faisait échouer axe (`aria-allowed-attr`, critical) sur
  `/especes`. Retiré le 2026-10-05 (story `backlog-e2e-reprise-3-a11y-axe`), avec le filtre
  sélectif qui le tolérait dans `e2e/especes/arbre-table-clavier.spec.ts` : les scans axe de
  `/especes` tournent désormais sans aucune exception. Le pattern §5.3 reste celui des `<th>`.
- **Reduced-motion** : recadrage/scroll de la ligne active gaté par `usePrefersReducedMotion()`
  (§4.2) ; les transitions CSS sont couvertes par la règle globale (§4.1).
- **Passe MANUELLE due avant ship** : VoiceOver (macOS/iOS) + NVDA (Windows) + **1 utilisateur
  SR réel** — vérifie les ANNONCES (roving, expand/collapse, cross-filter, `aria-live` Zone 5).
- ⚠️ **« axe-vert ≠ conformité »** : `@axe-core/playwright` teste le WCAG **structurel**, ni la
  navigation clavier ni les annonces SR. Un scan vert n'est pas une conformité.
- ⚠️ **Ne JAMAIS déclarer « toutes les reprs conformes RGAA »** (INV-G) : une
  **déclaration RGAA formelle** exige un **audit tiers**, jamais une CI verte.

## 6. Tests a11y

Patterns recommandés dans Vitest + Testing Library :

```tsx
// Vérifier role + aria-modal sur une modale
const dialog = screen.getByRole('dialog')
expect(dialog.getAttribute('aria-modal')).toBe('true')

// Vérifier aria-sort sur un th triable
const header = screen.getByText(/Nb obs/).closest('th')
expect(header.getAttribute('aria-sort')).toBe('ascending')

// Vérifier qu'Escape ferme une modale
fireEvent.keyDown(document, { key: 'Escape' })
expect(onClose).toHaveBeenCalled()

// Mock react-focus-lock en test (jsdom n'a pas de gestionnaire focus complet)
vi.mock('react-focus-lock', () => ({
  default: ({ children }) => <div data-testid="focus-lock">{children}</div>,
}))
```

Voir les tests R7 pour des exemples complets :
- [src/components/__tests__/ErrorBoundary.test.tsx](../src/components/__tests__/ErrorBoundary.test.tsx)
- [src/components/export/__tests__/ChartFullscreenDialog.test.tsx](../src/components/export/__tests__/ChartFullscreenDialog.test.tsx)
- [src/hooks/__tests__/usePrefersReducedMotion.test.ts](../src/hooks/__tests__/usePrefersReducedMotion.test.ts)

---

## 7. Audit manuel pré-tag

Avant chaque tag v0.1.x, l'opérateur DEVRAIT exécuter au minimum :

1. **Reduce motion macOS** : Réglages > Accessibilité > Affichage > Réduire
   les animations → naviguer sur la home + 1 page territoire → vérifier
   absence d'animations CSS ou JavaScript qui bouclent.
2. **Lighthouse a11y** : score ≥ 90 sur les 3 pages clés (home,
   `/territoire/com/{code}`, `/admin`).
3. **axe DevTools** : 0 critical issue sur les mêmes 3 pages. Documenter
   les violations sériées (`serious` / `moderate`) avec leur
   classification.
4. **Test clavier-only** : depuis la home, naviguer via Tab uniquement
   jusqu'à ouvrir une fiche territoire, ouvrir ShareExportModal, fermer
   avec Escape, retourner à la home — sans utiliser la souris.

Items hors périmètre explicitement reportés (sweep ARIA exhaustif sur
~170 composants, banner offline, redirect login auto, etc.), à
trier avant d'attaquer une story de hardening v0.1.x.

---

## 7. Sweep semi-exhaustif v0.1.0 (mai 2026)

Story `backlog-a11y-sweep-30-composants` (2026-05-03) — sweep ARIA programmatique
sur 30 composants haute visibilité (top user-facing). Cible WCAG 2.1 AA partial.

### 7.1. Approche industrielle

L'audit utilise **axe-core** (l'engine sous-jacent à axe DevTools et Lighthouse)
en deux modes complémentaires :

| Mode | Outil | Couverture | Limitation |
|---|---|---|---|
| Statique | `src/test/axe.ts` (helper Vitest+jsdom) | Structure ARIA, role, aria-* attributes | Pas de calcul contraste réel (jsdom retourne `''` sur getComputedStyle) |
| Runtime | `e2e/a11y/axe-pages.spec.ts` (Playwright) | Contraste, layout final post-hydratation | Nécessite serveur dev tournant + base GeoNature accessible |

Lancer le mode statique :
```bash
npx vitest run src/components/__tests__/a11y-sweep.test.tsx
```

Lancer le mode runtime (3 pages clés) :
```bash
npx playwright test e2e/a11y/axe-pages.spec.ts
```

### 7.2. Composants audités (30)

**Page d'accueil / navigation principale (8)** : HomePageClient, Map, ChoroplethPanel,
ChoroplethLegend, SiteLogo, Footer, AccessGate (`/acces`), ShareWelcomePopup.

**Pages territoire (10)** : TerritoirePageClient, TerritoireSelector, ZoneDashboards,
KpiCards, SpeciesTable, ListePatrimoniale, ObsMap, ObsMapTooltip, ObsMapControls,
ObsMapOverlays.

> ⚠️ **`ObsMapTooltip` n'existe plus** (story `backlog-popup-points-obs-cachees`, 2026-08-04) : il
> est devenu [`src/components/carte/ObsPointTooltip.tsx`](../src/components/carte/ObsPointTooltip.tsx),
> **partagé** avec la carte de fiche espèce/taxon. L'audit ci-dessus vaut donc désormais pour deux
> surfaces. Ce qui a changé depuis : le panneau gagne `role="region"` labellisé et une fermeture
> Escape (AC-14), qu'il n'avait ni l'un ni l'autre. Ce qui reste **ouvert** : il ne s'ouvre que par
> clic sur un canvas MapLibre — aucun parcours clavier ne l'atteint, aucun focus n'est déplacé,
> aucune zone live ne l'annonce (reporté).

**Modales / interactions (5)** : ShareExportModal, ChartFullscreenDialog, PinModal,
ChartExportButton (renommé "ChartActionsMenu" dans la story), CustomSelect.

**Filtres / contrôles (4)** : FilterBar, FilterCountBadge, StatsToggle, SortableToggleList.

**Admin haute visibilité (3)** : AdminSidebar, AdminLogin (`/admin/login`), OperatorBanner.

### 7.3. Fixes appliqués (9 composants, 10 violations)

| Composant | Violation | Fix appliqué |
|---|---|---|
| HomePageClient L138-172 | role-dialog manquant (popup d'accueil) | `role="dialog"` + `aria-modal` + `aria-labelledby`/`aria-label` |
| HomePageClient L299-306 | aria-expanded manquant (hamburger mobile) | `aria-expanded` + `aria-label` + Menu icon `aria-hidden` |
| HomePageClient L326-343 | aria-pressed manquant (toggle "Clic sur la carte") | `aria-pressed` + svg `aria-hidden` |
| ChoroplethPanel L191 | role-dialog manquant (modale mobile) | `role="dialog"` + `aria-modal` + `aria-labelledby` (conditionnel `isMobile`) |
| ShareWelcomePopup L113 | role-dialog manquant (popup partage) | `role="dialog"` + `aria-modal` + `aria-label` |
| ObsMapControls L62 | label manquant (`<select>` fond de carte) | `aria-label="Fond de carte"` |
| ChartExportButton L147 | button-name + aria-expanded manquants (dropdown) | `aria-label` + `aria-expanded` + `aria-haspopup` + ChevronDown `aria-hidden` |
| FilterCountBadge L88 | button-name manquant (bouton X) | `aria-label` + X icon `aria-hidden` |
| AdminSidebar L81 | aria-current manquant (lien nav actif) | `aria-current="page"` (conditionnel) + Icon `aria-hidden` |

### 7.4. Composants conformes audit-only (23)

Pas de violation critical/serious détectée. Inclut : Map (R7 instructions clavier),
ChoroplethLegend, SiteLogo, Footer, AccessGate, TerritoirePageClient, TerritoireSelector,
ZoneDashboards, KpiCards, SpeciesTable, ListePatrimoniale (R7 aria-sort), ObsMap,
ObsMapTooltip, ObsMapOverlays, ShareExportModal (R7 FocusLock), ChartFullscreenDialog
(R7), PinModal (R7), CustomSelect (R7 combobox), FilterBar (R7), StatsToggle,
SortableToggleList (R7-residuel), AdminLogin, OperatorBanner.

> **Note source-of-truth (post-code-review 2026-05-03, ex-DN6)** : 5 de ces
> composants sont vérifiés par axe-core runtime via `e2e/a11y/axe-pages.spec.ts`
> (Footer, ChoroplethLegend, OperatorBanner, FilterCountBadge, ObsMapControls
> dans le sweep statique. ChartExportButton dropdown, ShareExportModal,
> Sidebar mobile + subHeader dans la section POST-INTERACTION). Les autres
> reposent sur lecture code + scan page-level via Playwright. PinModal n'est
> pas couvert e2e (nécessite share link signé) — dette acceptée post-v0.1.0.

### 7.5. Verrouillage anti-régression

**38 tests nets ajoutés** post-code-review (initialement 32, étendu via DN2/P22/axe.ts) :
- `src/components/__tests__/a11y-sweep.test.tsx` : 23 tests (3 régression fixes + 7 conformance axe + 7 self-check axe-core canoniques + 5 self-check axe-core additionnels + 3 sanity check pipeline) — section "self-check" renommée pour clarifier qu'ils valident le pipeline axe-core, pas le code projet
- `src/app/__tests__/HomePageClient.test.tsx` : **+5 tests** (NEW post-DN2 — welcome popup role/aria + Escape + hamburger aria-expanded/aria-controls + toggle aria-pressed/aria-label)
- `src/components/__tests__/ChoroplethPanel.test.tsx` : **+4 tests** (NEW post-DN2 — mobile dialog ARIA + Escape conditional + desktop no-dialog)
- `src/components/admin/__tests__/AdminSidebar.test.tsx` : +2 tests
- `src/components/export/__tests__/ChartExportButton.test.tsx` : +2 tests
- `src/components/export/__tests__/ShareWelcomePopup.test.tsx` : +1 test
- `src/test/__tests__/axe.test.ts` : 6 tests (4 smoke helper + 2 guards container null/orphan)

**Pattern à suivre pour les futurs composants** :
1. Créer le composant.
2. Ajouter un test de conformance axe-core dans le fichier `*.test.tsx` du composant :
   ```ts
   import { expectNoA11yViolations } from '@/test/axe'

   it('conforme axe-core', async () => {
     const { container } = render(<MyComponent {...minimalProps} />)
     await expectNoA11yViolations(container)
   })
   ```
3. Si le composant a un pattern interactif, verrouiller l'attribut ARIA spécifique
   via `expect(element).toHaveAttribute('aria-…', '…')`.

### 7.6. Action user pré-merge

- **Lighthouse score ≥ 90 (AC4 story)** : lancer Lighthouse via extension Chrome
  ou DevTools sur les 3 pages clés (home, `/territoire/com/80021`, `/admin`).
  Le score programmatique nécessiterait `chrome-launcher` + `lighthouse` en
  dépendance lourde, hors-scope v0.1.0.
- **Mode runtime axe-core (`e2e/a11y/axe-pages.spec.ts`)** : à lancer une fois
  avec serveur dev tournant et base GeoNature accessible, désactiver `site_access`
  via /admin avant la passe.
- **Test VoiceOver / NVDA** : navigation clavier-only + lecteur d'écran sur les
  3 pages clés (cf. checklist §6 ci-dessus).
