import { describe, expect, it } from "vitest";
import { extractCoordsFromGoogleMapsUrl } from "@/lib/maps-link";
import { filterAndRankPlaces } from "@/lib/search";
import type { Place } from "@/lib/types";

const samplePlaces: Place[] = [
  {
    id: "moti-mahal",
    name: "Moti Mahal",
    area: "Bistupur",
    category: "restaurant",
    lat: 22.801,
    lng: 86.185,
    address: "Bistupur, Jamshedpur",
    mentions: 2,
    memberCount: 2,
    sentiment: { pos: 2, neu: 0, neg: 0 },
    lastMentioned: "2026-08-05",
    groupFavourite: false,
    dishes: [
      { name: "Chicken Tikka Biryani", veg: "non_veg", mentions: 3, sentiment: { pos: 3, neu: 0, neg: 0 } },
    ],
    reviews: [],
    locationSource: "nominatim",
  },
  {
    id: "biryani-by-kilo",
    name: "Biryani By Kilo",
    area: "Sakchi",
    category: "restaurant",
    lat: 22.804,
    lng: 86.205,
    address: "Sakchi, Jamshedpur",
    mentions: 5,
    memberCount: 4,
    sentiment: { pos: 4, neu: 1, neg: 0 },
    lastMentioned: "2026-09-01",
    groupFavourite: true,
    dishes: [
      { name: "Hyderabadi Biryani", veg: "non_veg", mentions: 1, sentiment: { pos: 1, neu: 0, neg: 0 } },
    ],
    reviews: [],
    locationSource: "nominatim",
  },
];

describe("filterAndRankPlaces", () => {
  it("ranks places by matched dish mentions when searching a dish", () => {
    const res = filterAndRankPlaces(samplePlaces, {
      query: "biryani",
      category: "all",
      area: "all",
      vegOnly: false,
      swiggyFood: false,
      swiggyDineout: false,
      notOnSwiggy: false,
      groupFavourite: false,
      minMentions: 1,
      searchThisArea: false,
      bounds: null,
    });
    expect(res).toHaveLength(2);
    // Moti Mahal has 3 mentions of Chicken Tikka Biryani vs 1 mention for Biryani By Kilo
    expect(res[0]?.place.id).toBe("moti-mahal");
    expect(res[0]?.matchedDish?.name).toBe("Chicken Tikka Biryani");
  });

  it("filters by group favourite", () => {
    const res = filterAndRankPlaces(samplePlaces, {
      query: "",
      category: "all",
      area: "all",
      vegOnly: false,
      swiggyFood: false,
      swiggyDineout: false,
      notOnSwiggy: false,
      groupFavourite: true,
      minMentions: 1,
      searchThisArea: false,
      bounds: null,
    });
    expect(res).toHaveLength(1);
    expect(res[0]?.place.id).toBe("biryani-by-kilo");
  });
});

describe("extractCoordsFromGoogleMapsUrl", () => {
  it("prefers !3d!4d pin coordinates over @lat,lng viewport", () => {
    const url =
      "https://www.google.com/maps/place/Test/@22.8011,86.1822,17z/data=!3m1!4b1!4m6!3d22.804612!4d86.202934";
    expect(extractCoordsFromGoogleMapsUrl(url)).toEqual({ lat: 22.804612, lng: 86.202934 });
  });

  it("falls back to @lat,lng", () => {
    const url = "https://www.google.com/maps/@22.8046,86.2029,15z";
    expect(extractCoordsFromGoogleMapsUrl(url)).toEqual({ lat: 22.8046, lng: 86.2029 });
  });
});
