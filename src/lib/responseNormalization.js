/**
 * Response normalization for consistent scoring cache matching.
 * Conservative approach: only normalize formatting, never change meaning.
 */
import crypto from 'crypto';

/**
 * Normalize response text for cache matching.
 * 
 * Allowed transformations:
 * - Trim leading/trailing whitespace
 * - Normalize repeated spaces
 * - Normalize Hebrew quotation marks
 * - Remove harmless final punctuation
 * - Normalize Unicode representations
 * 
 * Never:
 * - Remove meaningful words
 * - Change word order
 * - Remove negation
 * - Stem words
 * - Treat semantically different responses as identical
 */
export function normalizeResponse(text) {
  if (!text) return '';
  
  let normalized = String(text);
  
  // Trim leading and trailing whitespace
  normalized = normalized.trim();
  
  // Normalize repeated spaces to single space
  normalized = normalized.replace(/\s+/g, ' ');
  
  // Normalize Hebrew quotation marks: " or " → "
  normalized = normalized.replace(/[""]/g, '"');
  
  // Normalize apostrophes (not removing them, just normalizing variants)
  normalized = normalized.replace(/['`´]/g, "'");
  
  // Remove trailing punctuation that doesn't change meaning
  // Only remove: . ! ? — , ; :
  // But preserve negation and other semantic markers
  normalized = normalized.replace(/[.!?—,:;]+$/, '');
  
  // Final trim in case punctuation removal left spaces
  normalized = normalized.trim();
  
  return normalized;
}

/**
 * Generate a stable hash for a response.
 * Cache key = test_version + item_number + hash
 * This ensures same text on different items gets different cache entries.
 */
export function generateResponseHash(testVersion, itemNumber, normalizedText) {
  const hashInput = `${testVersion}:${itemNumber}:${normalizedText}`;
  return crypto
    .createHash('sha256')
    .update(hashInput)
    .digest('hex')
    .slice(0, 16); // Truncate to 16 chars for readability in DB
}

/**
 * Check if two normalized responses are identical.
 */
export function responsesMatch(text1, text2) {
  const norm1 = normalizeResponse(text1 || '');
  const norm2 = normalizeResponse(text2 || '');
  return norm1 === norm2;
}

/**
 * Examples of normalization:
 * 
 * "  זכיתי בתחרות. " → "זכיתי בתחרות"
 * "זכיתי בתחרויות???" → "זכיתי בתחרויות"
 * "זכיתי   בתחרויות" → "זכיתי בתחרויות"
 * 
 * PRESERVED (not normalized):
 * "לא הצלחתי" remains DIFFERENT from "הצלחתי"
 * Word order is preserved
 * Negation is preserved
 */