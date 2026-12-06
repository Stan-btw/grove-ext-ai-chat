/**
 * Nettoie une réponse Markdown pour la synthèse vocale (TTS) :
 * - Retire les blocs de code complexes ```lang ... ```
 * - Conserve le texte lisible des liens et met en forme le texte inline
 * - Élimine les balises HTML et symboles Markdown techniques
 */
export function stripMarkdownForTts(text: string): string {
  if (!text) return '';

  return (
    text
      // Supprime les blocs de code complets (ex: ```ts ... ```)
      .replace(/```[\s\S]*?```/g, '')
      // Code inline : `const x = 1` -> const x = 1
      .replace(/`([^`]+)`/g, '$1')
      // Images : ![alt](url) -> ''
      .replace(/!\[.*?\]\(.*?\)/g, '')
      // Liens Markdown : [texte](url) -> texte
      .replace(/\[([^\]]+)\]\(.*?\)/g, '$1')
      // URLs brutes restantes (ex: https://github.com/foo/bar -> lien github.com)
      .replace(/https?:\/\/(?:www\.)?([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})(?:\/[^\s)]*)?/gi, 'lien $1')
      // Adresses emails : user@domain.com -> user arobase domain.com
      .replace(/\b([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g, '$1 arobase $2')
      // Symboles fréquents pour prononciation orale naturelle
      .replace(/(\d+)\s*%/g, '$1 pour cent')
      .replace(/%/g, ' pour cent ')
      .replace(/(\d+)\s*€/g, '$1 euros')
      .replace(/€/g, ' euros ')
      .replace(/(\d+)\s*\$/g, '$1 dollars')
      .replace(/\$/g, ' dollars ')
      .replace(/&/g, ' et ')
      // Titres Markdown (#, ##, ###...)
      .replace(/^#+\s+/gm, '')
      // Gras et italique : **texte**, *texte*, __texte__, _texte_
      .replace(/(\*\*|__)(.*?)\1/g, '$2')
      .replace(/(\*|_)(.*?)\1/g, '$2')
      // Barré : ~~texte~~ -> texte
      .replace(/~~(.*?)~~/g, '$1')
      // Citations : > texte -> texte
      .replace(/^>\s+/gm, '')
      // Lignes horizontales (--- ou ***)
      .replace(/^[-*_]{3,}\s*$/gm, '')
      // Balises HTML : <tag>...</tag> ou <tag/>
      .replace(/<[^>]+>/g, '')
      // Puces de listes : remplace "- ", "* ", "1. " par du texte continu
      .replace(/^[\s]*[-*+]\s+/gm, '')
      .replace(/^[\s]*\d+\.\s+/gm, '')
      // Espaces multiples et sauts de ligne excessifs
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{2,}/g, '\n')
      .trim()
  );
}
