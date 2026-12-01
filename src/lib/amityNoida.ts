export const AMITY_NOIDA_APPLY_URL = "https://noida.amity.edu/admission-open/?utm_source=dekhocampus&utm_medium=website&utm_campaign=news";

export function isAmityNoidaCollege(slug?: string | null) {
  return /^amity-university-noida(?:-\d+)?$/.test(String(slug || ""));
}
