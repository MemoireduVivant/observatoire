#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only


const fs = require('fs');
const path = require('path');

// Fonction pour traiter récursivement les fichiers
function processDirectory(dir) {
  const files = fs.readdirSync(dir);

  files.forEach(file => {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);

    if (stat.isDirectory() && !file.startsWith('.') && file !== 'node_modules') {
      processDirectory(filePath);
    } else if (file.endsWith('.ts') || file.endsWith('.tsx') || file.endsWith('.js') || file.endsWith('.jsx')) {
      processFile(filePath);
    }
  });
}

// Supprime les appels console.log/warn/debug mono-ligne ou multi-lignes.
// Approche ligne par ligne avec comptage de parenthèses.
// Limites connues : ne parse pas les strings pour ignorer les parens à l'intérieur.
// Les cas pathologiques (paren non-balancée dans une string) déclenchent un warning
// et laissent le fichier inchangé plutôt que de le corrompre.
function removeConsoleCalls(content) {
  const METHODS = /console\.(log|warn|debug)\s*\(/;
  // Préserver le newline final si présent
  const trailingNewline = content.endsWith('\n');
  const lines = content.split('\n');
  const result = [];
  let depth = 0;
  let inConsole = false;
  let consoleStartLine = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!inConsole) {
      const trimmed = line.trimStart();
      if (METHODS.test(trimmed)) {
        inConsole = true;
        depth = 0;
        consoleStartLine = i;
        for (const ch of line) {
          if (ch === '(') depth++;
          else if (ch === ')') {
            depth--;
            if (depth === 0) {
              inConsole = false;
              break;
            }
          }
        }
        // Ligne skippée (mono ou début de multi-ligne)
        continue;
      }
      result.push(line);
    } else {
      // Dans un console.log multi-lignes
      for (const ch of line) {
        if (ch === '(') depth++;
        else if (ch === ')') {
          depth--;
          if (depth === 0) {
            inConsole = false;
            break;
          }
        }
      }
      // Ligne faisant partie du console.log — skippée

      // Guard EOF : si on atteint la fin du fichier avec inConsole encore true,
      // le fichier a probablement une paren non-balancée dans une string.
      // On abandonne proprement et on retourne le contenu original.
      if (i === lines.length - 1 && inConsole) {
        console.warn(`⚠️  Impossible de parser proprement les console.log dans ce fichier (paren non-balancée ligne ${consoleStartLine + 1}). Fichier ignoré.`);
        return content;
      }
    }
  }

  // Supprimer les lignes vides en fin de tableau (créées par suppression de console.log en fin de fichier)
  while (result.length > 0 && result[result.length - 1] === '') {
    result.pop();
  }
  const joined = result.join('\n');
  // Restaurer exactement un newline final si le fichier original en avait un
  return trailingNewline ? joined + '\n' : joined;
}

// Fonction pour traiter un fichier
function processFile(filePath) {
  const original = fs.readFileSync(filePath, 'utf8');
  const modified = removeConsoleCalls(original);

  if (modified !== original) {
    fs.writeFileSync(filePath, modified);
    console.log(`✅ Logs supprimés dans: ${filePath}`);
  }
}

// Démarrer le traitement
console.log('🧹 Suppression des logs de débogage...');
processDirectory('./src');
console.log('✅ Nettoyage terminé !');
