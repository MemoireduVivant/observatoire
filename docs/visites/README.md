# Visites guidées : écrire et faire vivre un parcours

Une visite guidée fait faire au visiteur, geste après geste, un parcours dans l'observatoire. Une bulle montre l'élément visé et dit quoi faire. Le visiteur agit lui-même et la visite avance quand il a fait le geste. Elle a été conçue pour le stand des Journées GeoNature (série `backlog-visites`, 2026).

Cette page sert à qui écrit une nouvelle visite, ou touche un composant qu'une visite désigne.

## Allumer les visites d'une instance

- `VISITES_INSTANCE` (variable d'exécution, [doc](../configuration/env.md#visites_instance)) nomme le contenu de l'instance, une clé du registre `src/content/visites/index.ts`. Absente : rien n'est monté, aucun octet de visite n'est servi.
- `GET /visite/<parcours>/` lance un parcours. La route pose un cookie court, puis redirige vers la page de départ. C'est l'adresse à mettre dans un QR code.
- Derrière une barrière d'accès (`site_access`), rien ne démarre sur `/acces` : le cookie attend la page servie après le mot de passe (10 min au plus). Une visite en cours renvoyée vers `/acces` s'y suspend, puis reprend à son étape.
- Un parcours renommé garde ses anciens identifiants dans `anciensIds` : `/visite/<ancien>/` redirige (308) vers la nouvelle adresse, requête comprise. Un QR imprimé ne casse pas (V1 : `sonneur-elise` vers `sonneur-omar`, le 2026-10-29).
- Mesuré le 2026-10-17, le coût de l'amorce sur une fiche légère est nul, à la dérive du poste près.

## Écrire un parcours

Le contenu est du TSX du dépôt, un fichier par instance : `src/content/visites/<slug>/index.tsx`, `satisfies VisitesInstance`. Il est inscrit au registre par un import dynamique. Le contrat complet des types est dans `src/lib/visites/types.ts`.

**Liaisons.** Une étape n'écrit jamais une donnée d'instance (code de zone, `cd_ref`, adresse de l'autre instance). Elle cite `{{nom}}` et l'instance déclare `liaisons: { nom: '…' }`. Les liaisons sont résolues dans :
- le départ ;
- les chemins des attentes `route` ;
- `siPasse.aller` ;
- la clé d'une ancre (`cle`) ;
- l'adresse d'un bouton de carte ;
- le chemin du bouton d'une bulle (`bouton.aller`), interne seulement.

Si une liaison manque, le parcours n'est pas proposé (la route répond 404). On n'obtient jamais une étape cassée.

**Étapes.** Il en existe deux formes.
- **`carte`** : plein écran, de chapitre (ouverture) ou de récompense (fin). Sur la récompense, le moteur pose lui-même « Explorer librement l’observatoire », « Revenir à ma vue de départ » et « Recommencer pour le visiteur suivant ».
- **`bulle`** : posée sur une ancre, ou centrée si elle n'en a pas (`ancre` absente : centrée par nature, sans l'aveu « élément introuvable »). Ses champs :
  - `question` : la voix du personnage, en italique ;
  - `action` : la consigne, verbe en tête ;
  - `attente` : ce qui fait avancer ;
  - `ancrePetit` : sous 1024 px, l'**ouvreur** qui donne accès à la cible (bouton d'un tiroir, d'une feuille), avec sa propre consigne ;
  - `cote` : le côté de la bulle au large, quand elle recouvrirait le menu que la cible ouvre ;
  - `cadrer` : d'autres ancres à amener à l'écran avec la cible. Le trajet vise le rectangle qui les englobe, centré s'il tient, aligné en haut sinon ; une ancre absente est ignorée. Au large seulement (V1, étape 1.3 : les quatre graphiques du haut de la page du parc) ;
  - `precharger` : les données de la page où la visite va, demandées quand l'étape s'affiche (`src/lib/visites/prechargement.ts`). Le moteur appelle les chargeurs de cette page, jamais des adresses recopiées ; les routes servent `max-age=86400`, le cache du navigateur les rend à l'arrivée. Deux requêtes à la fois au plus (pool de cinq connexions). V1 : la page du parc, dès la première bulle de l'accueil ;
  - `auLargeSeulement` : l'élément visé n'existe pas sous 1024 px et n'y a pas d'équivalent pour `ancrePetit`. L'étape y est passée sans bulle (V2 : le cadre du taxon de `/especes` en mode Tableau) ;
  - `siPasse` : où « Passer » emmène (`aller`) et l'étape où reprendre (`reprendreA`) ;
  - `bouton` : un bouton de la bulle qui **navigue** (`{ libelle, aller }`) et remplit l'étape d'un même geste. La visite ramène elle-même le visiteur où l'étape suivante l'attend, plutôt que de lui demander trois retours en arrière (V2, étape 2.8a). C'est une navigation faite par la visite : elle passe par `avecPreviewHref` ;
  - `dansListe` : l'ancre vit dans cette liste virtualisée (`especes.liste`). Une carte hors de la fenêtre n'est pas montée : le moteur fait défiler la liste jusqu'à elle avant de la chercher (`src/lib/visites/defilement.ts`). Il descend la liste au lieu de viser un rang, si bien qu'un ordre changé par un import ne casse pas l'étape.

**Attentes.** Il y a six types, union fermée dans `types.ts` :
- `clic` sur une ancre ;
- `store`, un prédicat **nommé** de `src/lib/visites/attentesStore.ts`. Jamais une fonction dans le contenu ;
- `visible` ;
- `route` ;
- `attribut` ;
- `jaiVu`, le bouton « J'ai vu ».

⚠️ Une bulle posée sur un élément le fait défiler à l'écran : n'attendez jamais `visible` sur l'ancre même de la bulle, l'étape passerait seule. Utilisez `jaiVu`.

**Étape résultat.** Tout geste qui change la page est suivi d'une étape « résultat » : une bulle `jaiVu` qui nomme ce qui a changé et qui porte `pret`, le signal que la page a fini de se redessiner. Sans elle, la visite partait ailleurs dès le clic sur mai et le visiteur ne voyait jamais l'effet du filtre. Le moteur retire la bulle du geste, attend le signal puis deux images (le navigateur a peint) et affiche l'étape résultat, « J'ai vu » actif tout de suite. Si le signal n'arrive jamais, l'étape s'affiche quand même au délai de secours `DELAI_PRET_SECOURS_MS` (`constantes.ts`, réglable). Trois signaux, union fermée dans `types.ts`, lus par `src/lib/visites/signauxPret.ts` :
- `territoire-charge` : la page de territoire a ses données. Ses filtres se calculent côté client, sans nouvelle requête : le signal est vrai dès le geste et ce sont les deux images qui laissent la page se peindre ;
- `carte-peinte` avec `typeZone` (liaison permise) : la carte de l'accueil a fini de peindre les contours de ce type de zone. La carte publie ce fait (`src/lib/cartePeinte.ts`) sans savoir qui l'écoute ;
- `filtre-client` : le geste filtre une page déjà chargée, sans requête (accueil Espèce : Liste rouge, taxon retenu dans la couronne). Toujours vrai : seules comptent les deux images.

⚠️ Une étape qui attend une `route` voit sa cible partir avec l'ancienne page. Le moteur ne la recherche pas : l'étape est faite, son attente la remplit. Une relance porte l'index de l'étape (`rechercher`) et la machine ignore une relance arrivée après l'avance. Avant le 2026-10-29, ces étapes attendaient 8 s une cible disparue (`DELAI_ANCRE_MS`) et la bulle « introuvable » clignotait avant l'étape suivante (mesure en production, V1 étapes 7 et 14).

⚠️ Une ancre posée sur un graphique qu'un type de page ne propose pas n'apparaît jamais. Vérifier `availableContexts` dans `src/lib/statsRegistry/` avant de viser une carte : « Observations par année » n'existe que sur les fiches et l'étape 1.3d de la V1, qui la visait sur le parc, affichait « Cet élément n'est pas affiché » après 8 s. Elle a été retirée le 2026-10-29.

⚠️ Une attente `route` relit l'adresse toutes les 300 ms tant qu'elle est branchée. `/especes` réécrit son adresse par `history.replaceState(window.history.state, …)` (représentation, filtres) : Next.js reconnaît son propre état et ne prévient pas `useSearchParams`. Sans cette relecture, `?repr=table` n'était jamais vu (répétition de la V2, 2026-10-18).

**Règles d'écriture**, tenues par la garde `src/content/visites/__tests__/contenu.test.ts` :
- question et action font 140 caractères au plus ;
- **aucun chiffre** (un import ou un réglage le rendrait faux devant le public ; la durée vit dans `duree`) ;
- aucun tiret cadratin ;
- toute liaison citée est déclarée ;
- toute adresse est sortante ou interne ;
- `reprendreA` vise une étape suivante ;
- un geste `store` est suivi d'une étape `jaiVu` qui porte `pret`. Les gestes qui attendent encore la leur sont listés dans `RESULTAT_A_VENIR`, avec la story qui la leur donne : la liste ne fait que rétrécir.

Un texte se relit d'abord dans le scénario de la visite, puis s'écrit ici.

## Ancres : comment une bulle trouve son élément

Un élément devient une cible par `data-tour="<ancre>"`, plus `data-tour-cle="<clé>"` quand il se répète (une ligne par espèce, une option par type). La **seule** liste des ancres est `src/lib/visites/ancres.ts` : une étape qui nomme une ancre absente ne compile pas. La garde `src/lib/__tests__/visitesAncresCablage.test.ts` rougit sur une ancre que plus aucun composant ne pose, sur un `data-tour` hors catalogue et sur une ancre répétée posée sans sa clé.

⛔ Une ancre ne change aucun comportement. Sur un élément conditionnel, elle se pose à l'intérieur de la condition.

## Ce que le moteur fait seul

**La bulle suit ce que le visiteur peut atteindre** (`src/lib/visites/cible.ts`). Le choix est réévalué à chaque changement de la page, dans cet ordre :
1. la cible, si aucune modale ne la recouvre ;
2. sinon, le contrôle qui ferme la modale posée devant elle, avec « Refermez ce panneau pour continuer la visite. » ;
3. sinon, en étroit, l'ouvreur `ancrePetit` ; s'il est lui-même derrière une modale **à l'entrée de l'étape**, le contrôle qui ferme cette modale (l'étape d'avant a laissé le visiteur dans un écran de choix, il n'est pas en chemin) ;
4. sinon, la bulle reste où elle est (pendant l'étape, le visiteur est en chemin).

Pour que cela marche sur un composant neuf :
- **Une feuille, un tiroir ou une modale se déclare `role="dialog"` et `aria-modal="true"`** : c'est ce qui dit au moteur que la page derrière est inaccessible.
- **Son bouton de fermeture ou de retour porte `data-tour-fermer`.** Toute feuille qui utilise `EnteteFeuille` (`src/components/ui/EnteteFeuille.tsx`) l'a déjà. Une feuille qui fait son propre en-tête doit le poser : c'est le cas des panneaux « Filtres » (`FiltresOverlay`) et « Représentation » (`RepresentationSwitch`) de `/especes`. Sans lui, la bulle se centre, « Refermez ce panneau », sans désigner la croix.

**La bulle suit sa cible.** Le halo est recalé quand la cible bouge sans que la fenêtre bouge (mise en page d'une liste, défilement dans un conteneur) et chaque étape repart d'une bulle neuve. Sur téléphone, la feuille de la bulle passe en haut de l'écran quand, en bas, elle recouvrirait la cible (la carte « Filtres » épinglée en bas du tiroir de `/especes`).

**Sur téléphone, le visiteur replie la feuille.** Un chevron, au bout de la ligne du fil d'Ariane, la réduit à cette ligne : la cible qu'elle cachait se touche. L'étape suivante s'affiche dépliée. La relance de la même étape (20 s) la laisse repliée. Toute bulle porte un contour de 2 px à l'encre primaire du site (`--color-primary-ink-site`), pour se détacher de la page.

**D'une étape à l'autre, la page fait le trajet.** La bulle et le contour s'effacent, la page défile lentement vers la cible, puis viennent une courte pause, le contour et la bulle en fondu. Le contour pulse deux fois à chaque étape, lecture comprise, pour attirer l'œil (depuis le 2026-10-30. Seules les étapes à geste pulsaient avant). Une cible déjà visible n'attend rien. Sur téléphone, « visible » veut dire dans la moitié haute, au-dessus de la feuille. Sous `prefers-reduced-motion`, la page saute directement. La molette ou un doigt posé arrêtent le trajet : le visiteur a la main. Toutes les durées sont dans `src/lib/visites/constantes.ts` (`DUREE_TRAJET_*`, `PAUSE_APRES_TRAJET_MS`, `DELAI_BULLE_APRES_CONTOUR_MS`, `DUREE_FONDU_BULLE_MS`) : c'est là qu'on les règle. Le seul animateur est `src/lib/visites/defilementDoux.ts`. La recherche dans une liste virtualisée passe par lui aussi.

**La bulle attend que sa cible soit chargée** (`src/lib/visites/ciblePrete.ts`) : la cible (jamais ses ancres de `cadrer`) ne porte pas `aria-busy="true"` et son contenu est resté calme `CALME_CIBLE_MS` (dessin et animation finis). Au plafond `DELAI_CIBLE_PRETE_MAX_MS`, elle arrive quand même. Un composant qui charge dans une zone visée le déclare par `aria-busy="true"` : les graphiques du territoire pendant le chargement de leur code (`ZoneDashboards.tsx`), les squelettes des fiches (`ZoneSkeleton.tsx`).

**La page n'est jamais bloquée.**
- Le reste de la page reste cliquable et la tabulation reste la sienne : réglage `allowPageInteraction` de driver.js, posé par `src/components/visites/renduDriver.ts` (garde `visitesCablage.test.ts`, qui relit aussi la règle de driver.js qu'il désarme).
- driver.js ne prend pas le focus (`focus: 'none'`) et ne fait pas défiler la page (`scrollIntoView: false`) ; sa zone d'annonce est masquée par `driverSurcharge.css`, l'orchestrateur annonçant déjà chaque étape.
- **Échap n'appartient à la visite que depuis sa bulle** (`src/lib/visites/echap.ts`) : la bulle reçoit le focus à chaque étape. Dès que le visiteur agit dans la page, Échap ferme ce que la page a ouvert et rien d'autre.

## Répéter une visite avant de la montrer

Les tests ne voient ni la mise en page, ni les données réelles, ni un téléphone. Une visite se répète donc dans un navigateur, sur l'instance, au cache vide, en 1440 × 900 et en 390 × 844. Un script de répétition, écrit pour chaque visite, suit ce modèle :
- un profil Chromium neuf à chaque passe ;
- le vrai geste du visiteur à chaque étape ;
- il suit la bulle (il touche ce qu'elle désigne : l'ouvreur d'un tiroir, la croix d'un panneau resté ouvert) ;
- un bilan par étape : cible trouvée, attente remplie, temps.

⚠️ Une étape est franchie quand une bulle de numéro **supérieur** s'affiche, jamais quand la bulle disparaît : elle disparaît un instant à chaque réaffichage (cible qui change) et pendant tout le trajet vers la cible suivante et le script de la V2 a d'abord cru franchie une étape restée en place.

La première répétition de la V1 a trouvé quatre défauts que deux cents tests verts laissaient passer.
