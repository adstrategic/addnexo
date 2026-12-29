/** Timezone list and labels, computed by the browser (no hand-kept table). */

export interface TimezoneOption {
  /** IANA name, e.g. "America/New_York". */
  value: string;
  /** e.g. "New York" */
  city: string;
  /** e.g. "Eastern Time, GMT-5" */
  detail: string;
}

function zoneName(
  timeZone: string,
  timeZoneName: "longGeneric" | "shortOffset",
): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName,
  }).formatToParts();
  return parts.find((part) => part.type === "timeZoneName")?.value ?? "";
}

export function describeTimezone(value: string): TimezoneOption {
  const [, ...place] = value.split("/");
  const city = (place.length > 0 ? place.join(", ") : value).replaceAll("_", " ");
  const names = [zoneName(value, "longGeneric"), zoneName(value, "shortOffset")];
  return { value, city, detail: [...new Set(names)].join(", ") };
}

let cache: { america: TimezoneOption[]; other: TimezoneOption[] } | undefined;

/** Every timezone the browser knows, with America first. */
export function listTimezones() {
  if (!cache) {
    const all = Intl.supportedValuesOf("timeZone").map(describeTimezone);
    const isAmerica = (zone: TimezoneOption) =>
      zone.value.startsWith("America/") || zone.value === "Pacific/Honolulu";
    cache = {
      america: all.filter(isAmerica),
      other: all.filter((zone) => !isAmerica(zone)),
    };
  }
  return cache;
}
