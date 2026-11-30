import { createHash } from "node:crypto";

const DRIVE_ID = /(?:\/d\/|[?&]id=)([A-Za-z0-9_-]{20,})/;
const text = (v) => String(v ?? "").trim();
const yes = (v) => /^(y|yes|true)\b/i.test(text(v));
// Yes -> true, No -> false, blank or anything else -> null (shown as "Unknown").
const yesNo = (v) =>
  /^(y|yes|true|spayed|neutered)\b/i.test(text(v)) ? true
    : /^(n|no|false)\b/i.test(text(v)) ? false
    : null;

// Finds a column by pattern, so small wording changes in the form don't break the import.
const column = (row, pattern) =>
  row[Object.keys(row).find((key) => pattern.test(key))];

// Form uploads arrive as one cell of comma-separated Drive links.
export function driveImageUrls(cell) {
  return text(cell)
    .split(/[,\s]+/)
    .map((link) => link.match(DRIVE_ID)?.[1])
    .filter(Boolean)
    .map((id) => `https://drive.google.com/thumbnail?id=${id}&sz=w1000`);
}

// One form answer covers both: "Both", "Dogs", "Cats" or "Neither". Blank -> unknown.
function friendlyWithPets(v) {
  const s = text(v).toLowerCase();
  if (!s) return { friendlyWithDogs: null, friendlyWithCats: null };
  const both = /both/.test(s);
  return {
    friendlyWithDogs: both || /dog/.test(s),
    friendlyWithCats: both || /cat/.test(s),
  };
}

// Must produce the same slugs the questionnaire uses, or match scores break.
function activitySlug(v) {
  const s = text(v).toLowerCase();
  if (/very|high|energetic/.test(s)) return "very-active";
  if (/non|not|low|calm|lazy/.test(s)) return "non-active";
  return "moderately-active";
}

export function petFromSheetRow(row) {
  const name = text(row["Pet Name"]);
  const timestamp = text(row["Timestamp"]);
  if (!name || !timestamp) return null; // ignore blank or half-written rows

  const animal = /cat/i.test(text(row["Cat or Dog"])) ? "Cat" : "Dog";
  const images = driveImageUrls(row["Add a Picture!"]);
  const weight = parseFloat(text(row["Weight"]));
  const isDog = animal === "Dog";

  return {
    id:
      "sheet-" +
      createHash("sha1")
        .update(`${timestamp}|${name}`)
        .digest("hex")
        .slice(0, 10),
    source: "google-form",
    name,
    animal,
    breed: text(row["Breed"]) || "Mixed",
    age: parseFloat(text(row["Age"])) || 0,
    gender: /^f/i.test(text(row["Gender"])) ? "Female" : "Male",
    path: /foster/i.test(text(row["Up for Adoption or In Foster Homes"]))
      ? "Foster"
      : "Adoption",
    weight: Number.isFinite(weight) ? weight : null,
    size: Number.isFinite(weight) ? `${weight} lb` : "Unknown",
    coat: text(row["Long or Short Haired"]),
    disabled: yes(row["Disabled"]),
    trained: yes(row["House Trained?"]),
    hypoallergenic: yes(row["Hypoallergenic?"]),
    activity: activitySlug(row["Activity Level"]),
    personality: /reserved|shy/i.test(text(row["Social or Reserved?"]))
      ? "reserved"
      : "social",
    fixed: yesNo(column(row, /spay|neuter/i)),
    vaccinated: yesNo(column(row, /vaccin/i)),
    ...friendlyWithPets(column(row, /friendly.*(dog|cat)/i)),
    friendlyWithChildren: yesNo(column(row, /friendly.*child/i)),
    barking: isDog
      ? yes(row["Is Barking Excessive? (Answer Only if Dog)"])
      : null,
    protective: isDog ? yes(row["Is Protective? (Answer Only if Dog)"]) : null,
    shedding: isDog
      ? yes(row["Is Shedding Excessive? (Answer Only if Dog)"])
      : null,
    akcGroup: isDog ? text(row["AKC Group? (Answer Only if Dog)"]) : "",
    image: images[0] || "",
    images,
    description:
      text(column(row, /\bbio\b|description|about/i)) ||
      `${name} is a ${animal.toLowerCase()} looking for a loving home.`,
    // server.js calls shelter.name.toLowerCase(), so this must always exist
    shelter: {
      name: text(row["Shelter Name:"]) || "Independent",
      phone: "",
      email: "",
      location: "",
      hours: "",
    },
  };
}
