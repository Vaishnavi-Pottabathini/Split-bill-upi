// Unguessable short IDs for share links, e.g. /bill/x8k29apq4m (used in Stage 4).
// 10 characters from a 31-letter alphabet ≈ 8 × 10^14 combinations, so nobody
// can find someone else's bill by guessing. Look-alike characters (0/o, 1/l/i)
// are left out so a slug read aloud over the phone still works.

const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

export function generateSlug(length = 10): string {
  // Skip random bytes ≥ 248 (= 31 × 8) so every letter is equally likely.
  const limit = 256 - (256 % ALPHABET.length);
  let slug = "";
  while (slug.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
    for (const byte of bytes) {
      if (byte < limit && slug.length < length) slug += ALPHABET[byte % ALPHABET.length];
    }
  }
  return slug;
}