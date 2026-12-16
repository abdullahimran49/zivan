/**
 * Which language a shopper wrote in: English, Urdu script, or Roman Urdu (Urdu in Latin letters).
 * Models follow "reply in the shopper's language" loosely (small ones often answer Roman Urdu in
 * Urdu script, or in English), so the assistant works it out here and tells the model plainly on
 * every turn. Pure, so it is tested.
 */
export type Lang = "en" | "roman" | "urdu";

/** Common Roman Urdu words that are not also everyday English words. */
const ROMAN = new Set(
  (
    "hai hain ka ki ke ko se mein mai nahi nahin kya kuch chahiye chaiye liye tak aur bhi mera meri mere mujhe hum aap ap apna dikhao dikhaen dikhayein batao bataen bataein " +
    "kitne kitna kitni kahan kaise kaisa kab kyun hoga hogi hogay sakte sakti sakta karein karo karna wala wali wale acha achha accha sasta sasti mehnga tohfa ammi abbu " +
    "behan bhai beti shaadi shadi chandi anguthi baat insaan yaar jee ji theek thik bilkul zaroor wapas paisay paise rupay kal aaj abhi agar lekin magar"
  ).split(" "),
);

/** Words that alone, in a short message, mark Roman Urdu ("cash on delivery hai?"). */
const STRONG = new Set("hai hain ki ke ka kya chahiye dikhao batao kahan kitne kaise nahi mujhe".split(" "));

export function detectLanguage(text: string): Lang {
  const urdu = (text.match(/[؀-ۿ]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (urdu >= 3 && urdu >= latin) return "urdu";
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const hits = words.filter((w) => ROMAN.has(w));
  if (hits.length >= 2 || (hits.length === 1 && words.length <= 5 && STRONG.has(hits[0]))) return "roman";
  return "en";
}

/** Told to the model on every turn, after the conversation. */
export const LANGUAGE_NOTE: Record<Lang, string> = {
  en: "The shopper wrote in English. Reply in English.",
  roman: "The shopper wrote in Roman Urdu (Urdu in Latin letters). Reply in Roman Urdu using Latin letters only: no Urdu script, not English.",
  urdu: "The shopper wrote in Urdu script. Reply in Urdu script (prices and piece names may stay as given).",
};
