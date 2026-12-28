---
title: Assistants IA
titleTemplate: NexTask et MCP
description: Connectez Claude Code ou un autre client MCP à NexTask pour chercher dans vos tâches, préparer votre semaine et noter vos idées, sur votre ordinateur uniquement.
---

# Assistants IA

NexTask peut servir de deuxième cerveau à un assistant IA comme Claude Code, par le [Model Context Protocol](https://modelcontextprotocol.io) (MCP). L'accès est **désactivé par défaut**.

```text
> Qu'est-ce qui est en retard sur Perso ?

  agenda · tableau : Perso
  2 tâches en retard : « Réserver l'hôtel » (depuis lundi)
  et « Renouveler le passeport » (depuis le 12 nov.).

> Note : acheter des chaussures de trail avant la course

  capture · « Acheter des chaussures de trail avant la course »
  Ajoutée dans Perso › À faire.
```

## Ce que l'assistant peut faire

- **Interroger vos tâches.** Les retards, l'agenda de la semaine, ce que vous avez fini le mois dernier : il cherche dans les tâches actives et archivées.
- **Noter à la volée.** Les idées évoquées en conversation arrivent sur votre tableau, qui se met à jour tout seul.
- **Vos notes aussi.** Il cherche dans vos notes, en rédige de nouvelles et complète celles qui existent.
- **Des revues.** Trois prompts prêts à l'emploi, `daily-review`, `weekly-review` et `process-inbox`, proposent quoi replanifier, archiver ou trier. Ils attendent votre réponse avant de changer quoi que ce soit.

Il ne peut supprimer ni tâche, ni note, ni document.

## L'activer

1. Ouvrez **Paramètres** → **Assistants IA** et activez l'accès MCP.
2. Copiez la configuration prête à l'emploi, jeton compris : la commande Claude Code ou une configuration JSON.
3. Lancez la commande, ou collez la configuration dans votre assistant.

Avec Claude Code, la commande ressemble à ceci :

```bash
claude mcp add --transport http nextask http://127.0.0.1:47800/mcp --header "Authorization: Bearer <votre-jeton>"
```

Si vous changez le port ou régénérez le jeton, configurez de nouveau l'assistant.

## Sécurité

- Le serveur n'écoute que sur votre ordinateur (`127.0.0.1`), et ne tourne que si le paramètre est activé.
- Chaque requête demande le jeton, chiffré par le trousseau du système quand il y en a un.
- Ce que lit votre assistant est ensuite traité par lui : avec un service en ligne, le contenu consulté quitte votre ordinateur.
