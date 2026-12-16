import { describe, expect, it } from "vitest";
import { detectLanguage } from "./language";

describe("detectLanguage", () => {
  it("tells Roman Urdu from English", () => {
    for (const t of ["chandi ki anguthi dikhao", "ammi ke liye tohfa 5000 tak", "mera order kahan hai", "cash on delivery hai?", "behan ki birthday hai kuch acha batao", "aur sasta?"])
      expect([t, detectLanguage(t)]).toEqual([t, "roman"]);
    for (const t of ["Show me silver rings", "gift for my wife under 5000", "jhumka", "Do you deliver to Karachi?", "hi", "kundan jewellery"])
      expect([t, detectLanguage(t)]).toEqual([t, "en"]);
  });
  it("recognises Urdu script, and mixed messages by their main script", () => {
    expect(detectLanguage("امی کے لیے تحفہ")).toBe("urdu");
    expect(detectLanguage("میرا آرڈر کہاں ہے؟")).toBe("urdu");
    expect(detectLanguage("silver ring for my sister under 6000 چاہیے")).toBe("en");
  });
});
