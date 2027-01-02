---
title: Fonctionnalités
titleTemplate: NexTask, todo list Kanban hors ligne
description: 'Tout ce que fait NexTask : tableaux Kanban, planning, tâches récurrentes, checklists, notes, recherche et données locales.'
---

# Fonctionnalités

## Tableaux {#boards}

Nommez vos colonnes, donnez-leur une couleur, et déplacez tâches et colonnes jusqu'à ce que le tableau colle à votre façon de travailler.

<Screenshot name="board" :width="1700" :height="741" alt="Tableau Kanban NexTask avec quatre colonnes, des tâches avec tags de couleur, la progression des checklists et des tâches récurrentes" />

- **Plusieurs tableaux.** Séparez le travail des projets personnels, chacun avec ses colonnes. Passez de l'un à l'autre avec <kbd>Ctrl</kbd> <kbd>1</kbd> à <kbd>Ctrl</kbd> <kbd>9</kbd>, et envoyez une tâche vers un autre tableau depuis son menu.
- **Menu des cartes.** Un clic droit sur une carte pour la dupliquer, la déplacer, la replanifier, changer ses tags ou sa priorité, ou l'archiver.
- **Menu des colonnes.** Renommez, colorez ou repliez une colonne, triez-la par date de début, échéance ou priorité, ou archivez toutes ses tâches.
- **Tags et versions.** Des tags de couleur pour filtrer le tableau, et des versions pour regrouper les tâches par release ou par jalon.
- **Priorités.** Basse, moyenne ou haute, affichées sur les cartes.
- **Annulation.** Une tâche archivée ou supprimée par erreur ? <kbd>Ctrl</kbd> <kbd>Z</kbd> la ramène.

## Planning et échéances {#planning}

La vue Planning affiche les tâches de tous vos tableaux, ou de ceux que vous choisissez, sur un calendrier au mois ou à la semaine.

- **Glissez pour replanifier.** Déplacez une carte sur un autre jour : son heure, sa colonne et sa position ne changent pas.
- **Rien d'oublié.** Un panneau liste les tâches qui n'ont pas encore de date ou sont en retard.
- **Un coup d'avance.** Les tâches récurrentes montrent leurs prochaines dates.
- **Échéances.** Fixez-en une distincte de la date de début : la tâche n'est en retard qu'une fois ce jour passé.

## Ajout rapide {#quick-add}

Appuyez sur <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>N</kbd> dans n'importe quelle application, même quand NexTask est masqué, et écrivez la tâche comme vous la diriez. La date, la répétition et les tags sont repérés dans le texte, dans la langue de l'application :

| Vous tapez                          | NexTask crée                                            |
| ----------------------------------- | ------------------------------------------------------- |
| Appeler le garage demain 14h #perso | « Appeler le garage », demain à 14 h, avec le tag perso |
| Arroser les plantes tous les lundis | « Arroser les plantes », répétée chaque lundi           |

Vous pouvez aussi choisir le tableau, et partir d'un modèle de checklist.

## Tâches récurrentes {#recurring}

Les tâches récurrentes reviennent à date fixe, ou seulement une fois la précédente archivée. C'est vous qui choisissez.

- **Des règles souples.** Toutes les deux semaines le lundi et le jeudi, le 3<sup>e</sup> vendredi du mois, le dernier jour du mois…
- **Une fin à votre convenance.** Jamais, à une date donnée ou après un nombre d'occurrences. Une série peut aussi être mise en pause.
- **Créée à l'avance.** Faites apparaître la tâche quelques jours avant son échéance.
- **Rien ne s'accumule.** Une nouvelle occurrence est sautée tant que la précédente est encore ouverte.

<img class="shot-tall" src="/screenshots/task-dialog.png" width="672" height="854" loading="lazy" alt="Éditeur de tâche NexTask avec une checklist et une récurrence chaque vendredi">

## Rappels {#reminders}

Donnez une date de début à une tâche et recevez une notification native au bon moment. Reportez-la de 10 minutes, d'une heure ou au lendemain depuis la notification elle-même.

NexTask peut rester dans la zone de notification et se lancer à l'ouverture de session, pour ne manquer aucun rappel.

## Checklists {#checklists}

Découpez une tâche en étapes, et gardez les listes que vous répétez comme modèles.

<Screenshot name="checklists" :width="1060" :height="500" alt="Page des modèles de checklist NexTask avec un modèle Release et ses six éléments" />

- **La progression d'un coup d'œil.** Chaque carte indique combien d'éléments sont faits, et passe au vert quand ils le sont tous.
- **Cochez sans ouvrir.** Validez les éléments directement depuis la carte sur le tableau.
- **Des modèles réutilisables.** Une release, un voyage, une revue hebdomadaire : appliquez-en un à n'importe quelle tâche ou depuis la fenêtre d'ajout rapide.

## Notes et documents {#notes}

- **Des notes en Markdown.** Une page à part, avec recherche, notes épinglées et enregistrement automatique.
- **Des mentions.** Tapez `[[` dans une tâche ou une note pour mentionner une note. Chaque note liste ce qui la mentionne, et la renommer ne casse rien.
- **Des documents.** Déposez des fichiers sur une tâche pour les joindre, puis ouvrez-les ou enregistrez-en une copie.

## Recherche {#search}

<kbd>Ctrl</kbd> <kbd>F</kbd> cherche dans les titres, les descriptions et les checklists d'un tableau, ou de tous.

- **Filtres rapides.** En retard, aujourd'hui, 7 prochains jours, checklists non terminées, priorité.
- **Filtres enregistrés.** Nommez un filtre que vous utilisez souvent et réappliquez-le en un clic.
- **Les archives aussi.** Cherchez dans les tâches archivées, et filtrez-les par tableau.

## Vos données {#your-data}

Tout est stocké dans une base SQLite locale, dans le dossier de votre choix. NexTask fonctionne sans connexion internet et n'envoie vos tâches nulle part.

- Sans compte, sans cloud, sans pistage.
- Une sauvegarde quotidienne en option, dont les sept dernières sont conservées.
- L'import et l'export de toutes vos données.
- Des archives qui peuvent se vider d'elles-mêmes après 30, 90 ou 365 jours.

## À votre image {#appearance}

Thème clair, sombre ou système, couleur d'accent, taille d'interface réglable. NexTask parle français, anglais, espagnol, portugais et chinois.

## Systèmes {#systems}

NexTask est publié pour Windows, en [installeur ou en zip portable](https://github.com/Daarunia/NexTask/releases/latest). Les versions macOS et Linux peuvent être produites à partir du [code source](https://github.com/Daarunia/NexTask#build).

Vous hébergez vos outils ? **NexTask Client** travaille sur votre propre serveur NexTask (image Docker) au lieu d'une base locale : voir le [README](https://github.com/Daarunia/NexTask#nextask-client-and-server). L'**app Android** travaille sur ce même serveur : voir [comment l'installer](https://github.com/Daarunia/NexTask#android-app).
