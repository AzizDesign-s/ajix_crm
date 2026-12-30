const titles =
  /^(?:dr|mr|mrs|ms|miss|prof|professor|eng|engr|sheikh|sheikha|sir|capt|h\.?e|د|م|أ|السيد|السيدة|الشيخ|الشيخة|الدكتور|الدكتورة|المهندس|المهندسة)\.?$/iu;

/** The name to greet someone with: "Dr. Layla Haddad" is Layla, not "Dr.". */
export function firstName(name: string) {
  const words = name.trim().split(/\s+/);
  return words.find((word) => !titles.test(word)) ?? words[0] ?? "";
}
