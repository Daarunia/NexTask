---
title: Notes de version
pageClass: changelog
titleTemplate: Ce qui change à chaque version de NexTask
description: 'Ce que chaque version de NexTask apporte et pourquoi : nouveautés, améliorations et corrections de la todo list Kanban gratuite et hors ligne.'
---

# Notes de version

Ce que chaque version de NexTask apporte, et pourquoi. NexTask se met à jour seul : il suffit de le redémarrer pour passer à la dernière.

Les versions qui ne font que mettre à jour des dépendances ne sont pas listées ici : elles se trouvent [sur GitHub](https://github.com/Daarunia/NexTask/releases).

## Next version · Votre propre serveur, sur vos ordinateurs et votre téléphone {#next}

NexTask peut maintenant tourner sur votre propre serveur. Il se présente comme une image Docker qui garde vos données, et NexTask Client, une app à part, s'y connecte avec une adresse et un jeton. Plusieurs ordinateurs peuvent partager les mêmes tableaux, et chacun voit en direct les changements des autres. Le serveur peut aussi accueillir votre assistant IA.

Il y a aussi maintenant une app Android. Elle travaille sur le même serveur : déplacez une tâche d'un appui long, ajoutez-en une en une phrase, et retrouvez planning, notes et checklists sur votre téléphone. Les rappels sonnent même app fermée. Elle s'installe avec l'APK de la page des versions ; votre serveur doit être joignable en HTTPS.

Rien ne change pour NexTask, qui garde toujours tout sur votre ordinateur.

## 1.17 · Ajout rapide intelligent, priorités et échéances {#v1.17.0}

_28 décembre 2026_

Écrivez une tâche comme vous la diriez : NexTask repère la date, la répétition et les tags dans votre phrase. Les tâches peuvent aussi porter une priorité et une échéance, pour que l'essentiel ressorte quand le tableau se remplit.

### Nouveau

- Dans la fenêtre d'ajout rapide, tapez « Appeler le garage demain 14h #perso » : la date, l'heure, la répétition et les tags sont reconnus, dans les cinq langues de l'application. Ce qui est reconnu à tort peut être remis dans le titre.
- Donnez à une tâche une priorité basse, moyenne ou haute, affichée sur sa carte. Filtrez le tableau par priorité, ou triez une colonne selon elle.
- Fixez une échéance distincte de la date de début. La tâche n'est en retard qu'une fois ce jour passé, et les tâches récurrentes gardent l'écart entre les deux dates.
- Reportez un rappel depuis sa notification : 10 minutes, 1 heure ou demain.
- Enregistrez le filtre du tableau sous un nom, et réappliquez-le en un clic.
- Les assistants IA peuvent chercher, lire, rédiger et compléter vos notes. Une note ouverte reprend leurs modifications.

### Amélioré

- Le serveur interne de l'application ne répond plus qu'à NexTask, grâce à une clé renouvelée à chaque lancement.

### Corrigé

- La fenêtre d'ajout rapide s'ouvre même si la précédente est encore en train de se fermer.

## 1.16 · Une application plus légère {#v1.16.0}

_22 décembre 2026_

Cette version travaille sur ce qui ne se voit pas : NexTask prend moins de place en mémoire et sur le disque. Les pages, les langues et l'éditeur attendent que vous en ayez besoin, et une fenêtre laissée dans la zone de notification finit par rendre sa mémoire.

### Nouveau

- L'accélération matérielle devient un paramètre. Elle est désactivée par défaut pour consommer moins de mémoire ; activez-la si le défilement ou les animations sont moins fluides.

### Amélioré

- NexTask consomme moins de mémoire : les pages, les langues et l'éditeur de tâche ne sont chargés qu'au moment où vous en avez besoin.
- Quand l'application est réduite dans la zone de notification, sa fenêtre est libérée au bout de 30 secondes, puis se rouvre sur la même page. Elle est conservée si une saisie est en cours.
- L'installeur Windows est environ 10 % plus léger.

## 1.15 · Recherche dans les paramètres, fenêtre de tâche élargie {#v1.15.0}

_10 décembre 2026_

Les paramètres étaient devenus assez longs pour mériter leur propre recherche. La fenêtre de tâche gagne aussi en confort : vous choisissez sa largeur, et un clic à côté la ferme sans risquer votre saisie.

### Nouveau

- Recherchez dans la page des paramètres pour trouver une option sans faire défiler.
- Tirez un bord de la fenêtre de tâche pour l'élargir. La largeur est mémorisée, et un double-clic rétablit celle par défaut.
- Saisissez n'importe quelle version dans une tâche, pas seulement celles des paramètres.

### Amélioré

- Ctrl+F place le curseur dans la recherche de la page affichée : tableau, archives, checklists, notes ou paramètres.
- Cliquez en dehors de la fenêtre de tâche pour la fermer. Si vous avez modifié quelque chose, NexTask demande confirmation avant de l'abandonner.

## 1.14 · Notes {#v1.14.0}

_28 novembre 2026_

Tout n'est pas une tâche. NexTask a désormais une place pour ce que vous voulez garder, une recette, une procédure ou un compte rendu, et le relie aux tâches qui en ont besoin.

### Nouveau

- Une page Notes pour écrire en Markdown, avec recherche, notes épinglées et enregistrement automatique.
- Tapez [[ dans la description d'une tâche ou dans une note pour mentionner une note, ou en créer une au passage. Renommer une note ne casse jamais ses mentions.
- Chaque note liste les tâches et les notes qui la mentionnent, et les cartes du tableau affichent un badge quand leur tâche mentionne une note.
- Les notes sont comprises dans l'export et l'import des données.

### Corrigé

- Les puces des listes s'affichent de nouveau dans les aperçus Markdown.

## 1.13 · Accès pour les assistants IA {#v1.13.0}

_20 novembre 2026_

Un assistant IA peut maintenant travailler avec votre tableau : demandez-lui ce qui est en retard, ou faites-lui noter une idée au milieu d'une conversation. Il passe par un serveur local que vous activez vous-même, avec le protocole ouvert MCP.

### Nouveau

- Connectez Claude Code ou un autre client MCP à NexTask. L'assistant peut chercher dans vos tâches, afficher votre agenda, noter des idées, créer, modifier, déplacer et archiver des tâches, et lire leurs documents.
- Des prompts prêts à l'emploi pour la revue du jour, la revue de la semaine et le tri de ce que vous avez noté.
- L'accès est désactivé par défaut. Activez-le dans les paramètres, où se trouvent aussi son jeton et la configuration à copier. Il n'accepte que les connexions depuis votre ordinateur.
- Le tableau se met à jour tout seul quand un assistant modifie quelque chose.

## 1.12 · Vue Planning et documents {#v1.12.0}

_7 novembre 2026_

Le tableau montre où en sont vos tâches ; la vue Planning montre quand elles ont lieu. Les deux portent sur les mêmes tâches : déplacer une carte sur le calendrier change sa date partout. Les tâches peuvent aussi embarquer les fichiers dont elles dépendent.

### Nouveau

- Une vue Planning affiche vos tâches sur un calendrier au mois ou à la semaine, pour tous vos tableaux ou ceux que vous choisissez. Glissez une carte sur un autre jour pour la replanifier.
- À côté du calendrier, un panneau liste les tâches sans date et en retard. Les tâches récurrentes affichent leurs prochaines dates.
- Joignez des documents à une tâche en les déposant sur sa fenêtre, puis ouvrez-les ou enregistrez-en une copie. Les limites de taille et de nombre se règlent dans les paramètres.

### Amélioré

- L'export des données est désormais une archive .zip qui contient les documents. Les anciens exports .json restent importables, et les sauvegardes automatiques comprennent aussi les documents.

### Corrigé

- Les icônes des filtres et des tags de la recherche sont de nouveau centrées.

## 1.11 · Pas des minutes pour les dates {#v1.11.0}

_2 novembre 2026_

Une petite version qui accélère la saisie des dates : vous décidez de la finesse du choix des minutes.

### Nouveau

- Choisissez le pas des minutes proposé pour la date de début : 1, 5, 10, 15 ou 30 minutes.

### Corrigé

- Une colonne reste opaque et garde son bandeau de couleur pendant que vous la déplacez.

## 1.10 · Plusieurs tableaux {#v1.10.0}

_31 octobre 2026_

Un seul tableau ne suffisait pas pour séparer le travail des projets personnels. Chaque tableau a désormais ses colonnes et ses tâches, tandis que les tags, les modèles de checklist et les paramètres restent communs à tous.

### Nouveau

- Créez plusieurs tableaux, chacun avec ses colonnes. Depuis l'en-tête, nommez-les, colorez-les, réordonnez-les, dupliquez leurs colonnes ou supprimez-les.
- Passez d'un tableau à l'autre avec Ctrl+1 à Ctrl+9.
- Envoyez une tâche vers un autre tableau depuis le menu de sa carte, avec possibilité d'annuler.
- Cherchez dans le tableau affiché ou dans tous, filtrez les archives par tableau et choisissez le tableau dans la fenêtre d'ajout rapide.
- Déplacez votre base de données dans le dossier de votre choix, ou ouvrez-en une existante, depuis les paramètres.

## 1.9 · Checklists, menu des cartes et clavier {#v1.9.0}

_16 octobre 2026_

La plus grosse mise à jour du tableau jusqu'ici. Les tâches se découpent en étapes, et la plupart des gestes courants se font sans ouvrir de tâche : au clic droit, depuis le menu d'une colonne ou au clavier.

### Nouveau

- Ajoutez une checklist à une tâche, suivez sa progression sur la carte et cochez ses points sans ouvrir la tâche.
- Enregistrez les checklists que vous réutilisez comme modèles dans la nouvelle page Checklists, et appliquez-les à une tâche ou depuis la fenêtre d'ajout rapide.
- Les tâches récurrentes repartent à chaque fois avec une checklist décochée.
- Faites un clic droit sur une carte pour l'ouvrir, la dupliquer, la déplacer, la replanifier, changer ses tags ou l'archiver.
- Depuis son menu, renommez une colonne, donnez-lui une couleur, repliez-la, triez-la par date de début ou archivez toutes ses tâches.
- Utilisez le tableau au clavier : N pour une nouvelle tâche, les flèches pour passer d'une carte à l'autre, Alt+flèches pour déplacer une carte, Suppr pour l'archiver. Les paramètres listent tous les raccourcis.
- Des filtres rapides dans la recherche : en retard, aujourd'hui, 7 prochains jours et checklists non terminées.
- Cherchez dans les archives, et dépliez une tâche archivée pour lire sa description et sa checklist.

### Amélioré

- Cliquez n'importe où sur une carte pour l'ouvrir.
- Les cartes affichent leur date de début, mise en évidence le jour même et en orange une fois passée.
- Une barre de navigation à gauche mène au tableau, aux checklists, aux archives et aux paramètres.
- La fenêtre de tâche demande confirmation avant d'abandonner des modifications, et « Enregistrer et nouvelle » permet d'ajouter plusieurs tâches à la suite.

## 1.8 · Cinq langues et recherche globale {#v1.8.0}

_13 octobre 2026_

NexTask parle désormais cinq langues, et une barre de recherche retrouve une tâche sans parcourir toutes les colonnes.

### Nouveau

- NexTask est disponible en français, anglais, espagnol, portugais du Brésil et chinois simplifié. L'application suit la langue du système, ou celle choisie dans les paramètres.
- Une barre de recherche dans l'en-tête (Ctrl+F) trouve les tâches par titre, description et tag, sans tenir compte de la casse ni des accents.

### Amélioré

- La fenêtre de tâche est plus compacte, sur deux colonnes avec un titre plus grand.

## 1.7 · Markdown et mises à jour automatiques {#v1.7.0}

_8 octobre 2026_

Les descriptions peuvent enfin être mises en forme, avec des listes, des liens et des titres. C'est aussi la première version qui se met à jour seule : à partir d'elle, les suivantes arrivent sans télécharger d'installeur.

### Nouveau

- Rédigez les descriptions des tâches en Markdown, avec une barre d'outils et un aperçu.
- NexTask télécharge les nouvelles versions en arrière-plan et les installe quand vous redémarrez ou quittez l'application. Cela se désactive dans les paramètres.
- Enregistrez une tâche avec Ctrl+S ou Ctrl+Entrée.
- Une icône signale les cartes qui ont une description ; survolez-la pour en lire le début.

### Amélioré

- Les liens s'ouvrent dans votre navigateur par défaut.

### Corrigé

- Enregistrer deux fois de suite ne crée plus la tâche en double.
- Les cartes sont de nouveau centrées dans leur colonne.

## 1.6 · Tâches récurrentes et ajout rapide {#v1.6.0}

_4 octobre 2026_

Deux façons de ne plus tout garder en tête : des tâches qui reviennent d'elles-mêmes, et un raccourci pour en noter une sans quitter l'application en cours.

### Nouveau

- Répétez une tâche selon un calendrier, y compris le troisième jeudi ou le dernier jour du mois, ou quelques jours après l'archivage de la précédente.
- Faites créer la tâche suivante quelques jours à l'avance, et mettez une série en pause, reprenez-la ou arrêtez-la depuis les paramètres.
- Ajoutez une tâche depuis n'importe quelle application avec un raccourci clavier global (Ctrl+Alt+N sous Windows).
- Annulez un archivage ou une suppression définitive depuis le message affiché, ou avec Ctrl+Z.

### Amélioré

- La page des paramètres a un sommaire pour aller à chaque section, et les barres de défilement sont plus fines et assorties au thème.

### 1.6.2 · Corrections de l'ordre et des rappels {#v1.6.2}

_7 octobre 2026_

- Cliquer sur un rappel ramène NexTask au premier plan et ouvre la tâche.
- Modifier une tâche ne change plus l'ordre des cartes de sa colonne.

### 1.6.1 · Corrections d'affichage {#v1.6.1}

_6 octobre 2026_

- Une colonne plus haute que la fenêtre peut défiler jusqu'à ses dernières cartes.
- Les titres occupent toute la largeur de la carte, et les mots très longs ne débordent plus.

## 1.5 · Une vraie page de paramètres {#v1.5.0}

_2 octobre 2026_

NexTask reçoit une vraie page de paramètres, et vos données un filet de sécurité : des archives consultables, des exports et une sauvegarde quotidienne si vous le souhaitez.

### Nouveau

- Une page de paramètres, ouverte depuis l'en-tête : thème qui suit le système, taille de l'interface, versions proposées pour les tâches, tags et retour aux valeurs par défaut.
- Une page d'archives pour restaurer les tâches archivées ou les supprimer définitivement, avec une purge automatique en option.
- Exportez et importez vos données, avec une sauvegarde quotidienne en option qui garde les sept dernières copies.
- Gardez NexTask actif dans la zone de notification et lancez-le à l'ouverture de session, pour ne manquer aucun rappel.
- Désactivez les rappels, ou choisissez s'ils restent à l'écran ou disparaissent seuls.
- D'autres options : confirmer avant d'archiver, ajouter les nouvelles tâches en haut ou en bas, mémoriser le filtre de tags, rouvrir la fenêtre là où vous l'aviez laissée.

### Amélioré

- Supprimer une colonne qui contient encore des tâches demande confirmation.

## 1.4 · Tags {#v1.4.0}

_1er octobre 2026_

Les colonnes disent où en est une tâche ; les tags disent de quoi elle parle. Donnez-leur une couleur, combinez-les et ne gardez à l'écran que ceux qui vous intéressent.

### Nouveau

- Ajoutez des tags de couleur à vos tâches : créez-les, renommez-les, changez leur couleur ou supprimez-les depuis la tâche, et retrouvez-les sur les cartes.
- Filtrez le tableau par tag.
- Chaque colonne affiche son nombre de cartes.

### Amélioré

- Huit thèmes de couleur, chacun avec ses gris assortis, remplacent les seize couleurs précédentes.
- Le glisser-déposer est plus fluide, et une carte peut être déposée sur toute la hauteur d'une colonne.

### Corrigé

- Déplacer une carte ne sélectionne plus le texte du tableau.

## 1.3 · Enregistrement plus fiable {#v1.3.0}

_29 septembre 2026_

Pas de nouvelle fonction ici, mais un tableau digne de confiance : ce que vous voyez est ce qui est enregistré, et NexTask vous prévient quand quelque chose échoue.

### Amélioré

- Quand une modification ne peut pas être enregistrée, NexTask vous prévient et remet le tableau dans son état précédent.
- Si le tableau ne se charge pas, un message d'erreur s'affiche avec un bouton pour réessayer.

### Corrigé

- Déplacer des colonnes plusieurs fois de suite conserve le bon ordre.
- Les tâches ne disparaissent plus du tableau quand il reste ouvert un certain temps.
- Les mises à jour de la base et les suppressions de colonnes s'appliquent entièrement ou pas du tout.

## 1.2 · Corrections du tableau {#v1.2.0}

_28 septembre 2026_

Cette version corrige les déplacements et les modifications qui se perdaient parfois sur le tableau, et rend le formulaire de tâche plus clair.

### Amélioré

- Le formulaire de tâche vérifie la saisie et signale un titre manquant.
- Un double-clic sur le nom d'une colonne le sélectionne, prêt à être remplacé.

### Corrigé

- Déplacer une carte puis la remettre à sa place est correctement enregistré.
- Archiver ou modifier une carte juste après l'avoir déplacée fonctionne comme prévu.
- Effacer la date de début d'une tâche est désormais enregistré.

## 1.1 · Rappels {#v1.1.0}

_30 août 2026_

Une tâche peut maintenant se rappeler à vous : donnez-lui une date, et NexTask vous prévient le moment venu.

### Nouveau

- Donnez une date de début à une tâche et recevez une notification sur le bureau le moment venu.

### Amélioré

- L'application a sa propre icône.

### 1.1.2 · Des rappels qui restent à l'écran {#v1.1.2}

_16 septembre 2026_

- Sous Windows, les rappels restent à l'écran jusqu'à ce que vous les fermiez ou cliquiez dessus, au lieu de disparaître après quelques secondes.

### 1.1.1 · Une seule instance {#v1.1.1}

_31 août 2026_

- NexTask ne peut plus être ouvert plusieurs fois en même temps.

## 1.0 · Première version {#v1.0.0}

_31 mars 2026_

La première version de NexTask pose les bases : un tableau Kanban qui fonctionne hors ligne et garde tout sur votre ordinateur.

### Nouveau

- Un tableau Kanban sur votre ordinateur : créez, modifiez, archivez et glissez vos tâches d'une colonne à l'autre.
- Créez, renommez, réordonnez et supprimez des colonnes.
- Thèmes clair et sombre, avec la couleur d'accent de votre choix.
- Vos données sont enregistrées dans une base locale, sur votre ordinateur.

### 1.0.2 · Des réglages mémorisés {#v1.0.2}

_7 avril 2026_

- Une nouvelle installation démarre avec des colonnes prêtes à l'emploi.
- Le thème clair ou sombre et la couleur d'accent sont conservés au redémarrage de l'application.

### 1.0.1 · Correction du glisser-déposer {#v1.0.1}

_1er avril 2026_

- Les tâches ne disparaissent plus après un déplacement ou un archivage.
