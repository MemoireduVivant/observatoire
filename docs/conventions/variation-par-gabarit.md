# Variation par gabarit : ce qui peut changer selon l'écran, et ce qui ne le peut pas

Registre vivant. Il porte la règle D6 (aucune composition dépendante du viewport), les trois conditions qui permettent une variation de **présentation** par gabarit (D6-bis) et la **liste fermée** des variations admises. Ces règles sont nées dans l'Epic 28 (qualité mobile). Elles vivent ici depuis l'[ADR-SOMMAIRE-01](../adr/sommaire-layout-config-sections.md), qui a amendé la condition 1.

Gabarits : petit (moins de 640 px), moyen (de 640 à 1023 px), large (1024 px et plus).

---

## D6 : aucune composition ne dépend du viewport

Ce qui est affiché et dans quel ordre, est le même sur tous les écrans : l'URL, le store partagé et le réglage admin sont identiques sur tous les appareils. C'est une interdiction permanente, pas un différé. Trois raisons indépendantes :

1. **Design** : deux vérités pour un même tenant et un écran admin qui ment à l'admin.
2. **Système** : `visibleStats` et `statsOrder` sont encodés dans le lien de partage (`?stats=key1,key2,…`, ordre inclus, restauré par `applyFiltersFromURL`). Une composition qui dépendrait de l'écran casserait l'identité d'une URL partagée : une régression fonctionnelle avec l'apparence d'une amélioration mobile.
3. **Invariant** : même figure qu'INV-002, le gate de `share_config` à sens unique.

**Corollaire** : replier des sections « seulement sur mobile » est une composition dépendante du viewport déguisée. C'est acceptable seulement si le repli est identique sur tous les écrans.

⚠️ L'Epic 28 tirait de D6 un second étage pour les sections (ordre de sections littéral, sommaire identique pour tous les tenants, aucun paramètre de contexte). Cet étage est tombé avec l'ADR-SOMMAIRE-01 : les sections sont une donnée du tenant, par monde. L'étage décrit ici tient.

---

## D6-bis : une variation de présentation par gabarit, sur liste fermée

D6 vise la **composition** : ce qui est encodé dans l'URL, dans le store partagé, ou réglé par l'admin. Ses trois raisons ne mordent pas sur l'habillage d'une page. Une variation d'un élément selon le gabarit est donc permise si les **trois** conditions sont réunies :

1. l'élément n'est pas encodé dans l'URL ni dans le store partagé et aucune clé `admin_config` ne le règle, **ou bien l'aide de l'écran qui règle la clé nomme la variation par gabarit** ;
2. l'information reste atteignable en un geste, **ou** l'élément est déclaré non analytique ;
3. la variation est inscrite dans la **liste fermée** ci-dessous (élément, gabarit, justification). Une nouvelle variation ajoute une ligne et cette ligne passe en revue.

Tout ce qui ne remplit pas ces trois conditions relève de D6 et reste interdit. ⚠️ « Ce n'est que de l'habillage » n'est pas un passe-partout : c'est la condition 3 qui empêche la dérive.

> La condition 1 disait à l'origine « aucune clé `admin_config` ne le règle (sinon l'écran admin ment à l'admin) ». Le logo, réglé par deux échelles, la contredisait déjà. L'amendement (ADR-SOMMAIRE-01, §2.7) garde la raison : l'admin ne se fait pas mentir si l'aide de son écran nomme la variation.

### Liste fermée

| Élément | Gabarit | Variation | Justification | Origine (historique) |
|---|---|---|---|---|
| Logo de l'en-tête | tous | échelle `scale_mobile` / `scale_desktop`. **Plus** un plafond de 44 px au rendu en petit et moyen | réglage admin **explicitement** par gabarit, nommé par l'aide de l'écran (condition 1 amendée). Le plafond est une contrainte de mise en page, signalée par une ligne d'aide dans `/admin/identite` | antérieur, puis `backlog-mobile-1` |
| Panneau « À propos » de `/especes` | petit **et moyen** (branche `lg:hidden`) | derrière un bouton, en feuille plein écran opaque | même contenu, autre contenant | 28-4.3a, puis `backlog-mobile-7` |
| Compteurs d'observations et d'espèces des accueils | petit | retirés **de l'écran** (`sr-only`), gardés pour les lecteurs d'écran : l'annonce `aria-live` exigée par l'E2E de 28-4.3a en dépend | non analytiques (vitrine). Ni URL, ni store, ni clé admin (vérifié : `kpi_placement` ne couvre que `fiche` et `territoire`) | `backlog-mobile-1` |
| Fil d'Ariane de l'accueil Espèce | petit | replié en un bouton « ‹ parent » | la fonction (remonter d'un rang) reste atteignable en un geste | `backlog-mobile-1` |
| Bouton Sommaire | petit **et moyen** (`max-lg:hidden`) | absent : le menu de la page le remplace. `presentation.sommaire.position_bouton` n'est lu qu'à partir de 1024 px | condition 1 amendée : l'aide de l'écran nomme la variation (« Sur les écrans de moins de 1024 px de large, le menu de la page remplace le bouton. »). Ni URL ni store. La même liste reste atteignable en un geste, dans le menu | backlog-sommaire-12 (historique), puis `backlog-bandeau-3` |
| Menu de la page (territoire, fiches espèce et taxon) | petit **et moyen** (`lg:hidden`) | une barre collante et son bouton « Menu », qui ouvre un menu plein écran : filtres (résumé, puis écran « Filtres »), diffusion, sommaire. La barre de filtres de la page est masquée (`max-lg:hidden`) | même contenu, autre contenant : mêmes pastilles, même corps de feuille, même liste du sommaire. Ni URL ni store ni clé admin | `backlog-bandeau-3` (D-S21) |
| Menu des deux accueils (territoire, Espèces) | petit **et moyen** (branche `lg:hidden`) | le bouton « Menu » de l'en-tête (`AxeBanner`, sans barre collante) ouvre le même dialogue que le menu de la page (`DialogueMenu`). Le contenu y défile seul (`defilement="contenu"`, listes virtualisées). Sur `/especes`, la liste au premier niveau et les filtres dans l'écran « Filtres », pied « Voir N espèces » | même contenu, autre contenant : la `Sidebar` et la liste des espèces de la barre latérale, le même `FiltresPanel` que l'overlay du grand gabarit, les mêmes pastilles. Ni URL ni store ni clé admin | `backlog-bandeau-7` |
| Bandeau latéral (disposition `lateral` : territoire, fiches espèce et taxon) | petit **et moyen** (`max-lg:contents`, `max-lg:hidden`) | à partir de 1024 px, une colonne de gauche porte la tête, les chiffres épinglés (compacts : quatre chiffres en deux rangées, précisions dans une infobulle atteignable en un geste, condition 2), la diffusion (empilée, un bouton par ligne), le résumé des filtres et le sommaire. Les graphiques en demi-largeur se placent côte à côte quand la colonne des graphiques est au moins aussi large que la grille du classique à 1024 px, l'un sous l'autre sinon, par la requête du conteneur nommé `colonne` (`backlog-bandeau-9`, D-S31) : une requête de conteneur mesure la boîte, pas l'écran, ce n'est pas un gabarit de plus et la composition ne change pas (mêmes paires que le classique, même ordre, même `?stats=`). La forme compacte est choisie par la requête du conteneur nommé `bandeau`, jamais par un média ni par le gabarit (`backlog-bandeau-8`). En dessous, la page de `classique` : tête, chiffres épinglés et diffusion à leur place, filtres et sommaire dans le menu de la page | même contenu, autre contenant : la même tête (montée une fois), la même `FilterBar` / `FicheFiltres` en `rendu="menu"`, la même liste du sommaire. Ni URL ni store. La clé admin (`presentation.disposition`) choisit la disposition, jamais selon le gabarit. Condition 1 amendée : l'aide de l'écran nomme la variation (« Sur les écrans de moins de 1024 px de large, les deux dispositions se présentent de la même façon : le menu de la page porte les filtres et le sommaire. », carte « Affichage des sections », groupe « Disposition de la page ») | `backlog-bandeau-5` (D-S22, D-S24, D-S28), aide `backlog-bandeau-6`, demi-largeurs `backlog-bandeau-9` (D-S31) |
| Sous-titre du tenant et ligne `provenance` des accueils | petit et moyen | absents de l'écran | non analytiques à cet endroit : décision du porteur (2026-10-06). L'aide de `/admin/identite` dit que le sous-titre s'affiche sur ordinateur | `backlog-mobile-1`, `backlog-mobile-2`, puis `backlog-mobile-10` |

### Ce que le code vérifie

- Les variantes `max-sm:` du chrome étroit des accueils ne passent que valvées sur leur ligne (`/* d6-bis: <élément> */`), avec un nom de la constante `VALVES_D6_BIS` (`src/app/__tests__/chromeEtroitAccueils.28-4-3a.test.ts`). Ajouter une valve, c'est d'abord ajouter une ligne à la liste ci-dessus.
- Le préfixe `lg:` est admis par la garde des gabarits (`src/lib/__tests__/gabaritsCablage.test.ts`).
- ⚠️ Les lignes du **bouton Sommaire**, du **menu de la page** et du **bandeau latéral** échappent à `VALVES_D6_BIS` : elles s'écrivent en `lg:` et `max-lg:`, pas en `max-sm:`. Leurs preuves sont le test de `data-position` et de `max-lg:hidden` (`SectionTOC.sommaireSeul.test.tsx`), le test du menu (`MenuPage.test.tsx`), le test du contenant (`MiseEnPageLaterale.bandeau-5.test.tsx`) et les mesures par `getBoundingClientRect` à 390, 834, 1023, 1024, 1280 et 1440 px (`e2e/preview/sommaire-position-12.spec.ts`, `e2e/preview/menu-page-bandeau-3.spec.ts`, `e2e/preview/bandeau-lateral-bandeau-5.spec.ts`). Les demi-largeurs du bandeau latéral : le test du seuil (`src/styles/__tests__/seuilColonneLateral.bandeau-9.test.ts`, qui recalcule les 976 px de colonne depuis la géométrie du classique) et les mesures à 1024, 1367, 1368, 1440, 1512 et 1920 px (`e2e/preview/demi-largeurs-lateral-bandeau-9.spec.ts`).
