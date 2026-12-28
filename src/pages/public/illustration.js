// The office drawn on public pages. It illustrates the floor view; it is not anyone's data.
const NAMES = {
  Engineering: ["Ayo Bello", "Kai Ito", "Mira Holt", "Teo Marin", "Ines Duarte", "Ravi Shah", "Lena Vogel", "Omar Aziz"],
  Design: ["Noor Said", "Ivo Petrak", "June Park", "Elif Kaya"],
  Finance: ["Clara Weiss", "Hugo Lima", "Asha Rao", "Ben Cole"],
  Support: ["Dina Farah", "Paul Novak", "Yara Haddad", "Sven Olsen"],
  Sales: ["Maya Ortiz", "Liam Grant", "Zoe Chen", "Adam Kurt"],
};
export const FLOOR = Object.entries(NAMES).flatMap(([department, names], d) =>
  names.map((name, i) => ({ id: d * 100 + i + 1, name, department, state: "in" })));
