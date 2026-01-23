/**
 * Text utilities for cleaning and formatting text for display
 * Ensures text is copy-paste friendly without unnecessary symbols
 */

/**
 * Clean text for display - removes markdown symbols and special characters
 * that could interfere with copy-paste operations
 */
export function cleanTextForDisplay(text: string): string {
  if (!text) return '';

  return (
    text
      // Remove headers (keep content)
      .replace(/^#{1,6}\s+/gm, '')
      // Remove bold markers
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      // Remove italic markers
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/_([^_]+)_/g, '$1')
      // Remove strikethrough
      .replace(/~~([^~]+)~~/g, '$1')
      // Remove inline code backticks
      .replace(/`([^`]+)`/g, '$1')
      // Remove code blocks but keep content
      .replace(/```[\w]*\n?([\s\S]*?)```/g, '$1')
      // Remove links but keep text
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      // Remove reference-style links
      .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
      // Remove images
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
      // Remove horizontal rules
      .replace(/^[-*_]{3,}\s*$/gm, '')
      // Remove blockquotes
      .replace(/^>\s*/gm, '')
      // Convert markdown list markers to simple dashes
      .replace(/^[\s]*[-*+]\s+/gm, '- ')
      // Keep numbered lists readable
      .replace(/^(\s*)(\d+)\.\s+/gm, '$1$2. ')
      // Replace unicode bullet characters with simple dash
      .replace(/^[\s]*[•‣⁃◦▪▸►]\s*/gm, '- ')
      // Replace arrow symbols with text equivalents
      .replace(/→/g, '->')
      .replace(/←/g, '<-')
      .replace(/↔/g, '<->')
      .replace(/⇒/g, '=>')
      .replace(/⇐/g, '<=')
      // Replace checkmarks and x marks with readable text
      .replace(/[✓✔☑]/g, '[done]')
      .replace(/[✗✘☒]/g, '[x]')
      // Remove HTML tags if any
      .replace(/<[^>]+>/g, '')
      // Remove markdown escape characters
      .replace(/\\([*_`#\[\]()~>+-])/g, '$1')
      // Clean up multiple spaces
      .replace(/[ \t]+/g, ' ')
      // Clean up excessive newlines (more than 2 becomes 2)
      .replace(/\n{3,}/g, '\n\n')
      // Trim whitespace from each line
      .split('\n')
      .map((line) => line.trim())
      .join('\n')
      // Final trim
      .trim()
  );
}

/**
 * Truncate text to a maximum length, preserving word boundaries
 */
export function truncateText(text: string, maxLength: number): string {
  if (!text || text.length <= maxLength) return text;

  const truncated = text.slice(0, maxLength);
  const lastSpace = truncated.lastIndexOf(' ');

  if (lastSpace > maxLength * 0.8) {
    return truncated.slice(0, lastSpace) + '...';
  }

  return truncated + '...';
}

/**
 * Extract a clean summary from text (first paragraph or first N characters)
 */
export function extractSummary(text: string, maxLength = 200): string {
  const cleaned = cleanTextForDisplay(text);
  const firstParagraph = cleaned.split('\n\n')[0];

  if (firstParagraph.length <= maxLength) {
    return firstParagraph;
  }

  return truncateText(firstParagraph, maxLength);
}
