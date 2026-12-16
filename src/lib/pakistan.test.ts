import { describe, expect, it } from "vitest";
import { cities, formatPkMobile, isListedCity, matchCities, normaliseCity, normalisePkMobile, orderCode } from "./pakistan";
import { CITY_ALIASES, MAJOR_CITIES } from "./pakistan-cities";

describe("normalisePkMobile", () => {
  it.each([
    "03001234567",
    "3001234567",
    "923001234567",
    "+92 300 1234567",
    "0092-300-1234567",
    "(0300) 123-4567",
    "+92 0300 1234567",
    "+920300-1234567",
    "۰۳۰۰۱۲۳۴۵۶۷",
  ])("accepts %s", (input) => {
    expect(normalisePkMobile(input)).toBe("+923001234567");
  });

  it.each(["", "0300123456", "030012345678", "04235761234", "+44 7700 900123", "0300abcdefg", "0300 123 4567 ext 2", "9230012345678"])("rejects %s", (input) => {
    expect(normalisePkMobile(input)).toBeNull();
  });
});

describe("formatting", () => {
  it("shows mobiles the local way", () => {
    expect(formatPkMobile("+923001234567")).toBe("0300 1234567");
  });
  it("matches known city spellings and keeps others tidy", () => {
    expect(normaliseCity("  lahore ")).toBe("Lahore");
    expect(normaliseCity("rahim  yar khan")).toBe("Rahim Yar Khan");
    expect(normaliseCity("Chak 45")).toBe("Chak 45");
  });
  it("reads short forms, dots and hyphens as the city", () => {
    expect(normaliseCity("Pindi")).toBe("Rawalpindi");
    expect(normaliseCity("D.G. Khan")).toBe("Dera Ghazi Khan");
    expect(normaliseCity("D. I. Khan")).toBe("Dera Ismail Khan");
    expect(normaliseCity("ISB")).toBe("Islamabad");
    expect(normaliseCity("takht bhai")).toBe("Takht-i-Bahi");
    expect(normaliseCity("Shaheed Benazirabad")).toBe("Nawabshah");
    // Words that are also names on an object's prototype are just text.
    expect(normaliseCity("constructor")).toBe("constructor");
    expect(normaliseCity("toString")).toBe("toString");
  });
  it("prefixes order numbers", () => {
    expect(orderCode(10042)).toBe("ZV-10042");
  });
});

describe("city list", () => {
  it("covers every province and region, each city once, big cities first", () => {
    expect(cities.length).toBeGreaterThan(250);
    expect(new Set(cities).size).toBe(cities.length);
    expect(cities.slice(0, MAJOR_CITIES.length)).toEqual([...MAJOR_CITIES]);
    for (const place of ["Lahore", "Karachi", "Peshawar", "Quetta", "Gilgit", "Muzaffarabad", "Islamabad", "Hub", "Mithi", "Chitral"]) expect(cities).toContain(place);
    const rest = cities.slice(MAJOR_CITIES.length);
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b, "en")));
  });
  it("every short form points at a city in the list", () => {
    for (const city of Object.values(CITY_ALIASES)) expect(cities).toContain(city);
  });
  it("lists every city when nothing is typed", () => {
    expect(matchCities("")).toEqual(cities);
    expect(matchCities("   ")).toEqual(cities);
  });
  it("puts a short form's city first, then names that start with the text, then words, then anywhere", () => {
    expect(matchCities("pindi")[0]).toBe("Rawalpindi");
    expect(matchCities("pindi")).toContain("Pindi Gheb");
    const ab = matchCities("ab");
    // "Abbottabad" starts with it; "Hafizabad" only contains it.
    expect(ab.indexOf("Abbottabad")).toBeGreaterThanOrEqual(0);
    expect(ab.indexOf("Abbottabad")).toBeLessThan(ab.indexOf("Hafizabad"));
    const khan = matchCities("khan");
    // "Khanewal" starts with it; "Dera Ghazi Khan" has a word that does; "Pakpattan" never matches.
    expect(khan.indexOf("Khanewal")).toBeLessThan(khan.indexOf("Dera Ghazi Khan"));
    expect(khan).not.toContain("Pakpattan");
    expect(matchCities("zzzz")).toEqual([]);
  });
  it("ignores case, dots and hyphens while typing", () => {
    expect(matchCities("D.G. Khan")[0]).toBe("Dera Ghazi Khan");
    expect(matchCities("takht i")).toContain("Takht-i-Bahi");
    expect(matchCities("LAH")[0]).toBe("Lahore");
  });
});

describe("isListedCity", () => {
  it("knows listed cities however they are typed, and nothing else", () => {
    expect(isListedCity("karachi")).toBe(true);
    expect(isListedCity("D.G. Khan")).toBe(true);
    expect(isListedCity("Karachii")).toBe(false);
    expect(isListedCity("")).toBe(false);
    expect(isListedCity("constructor")).toBe(false);
  });
});
