export function participantRows(text: string) {
  return text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/)
    .map((line) => line.split("\t").map((cell) => cell.trim()))
    .filter((row) => row.some(Boolean));
}

export function participantNameKey(name: string) {
  return name.trim().normalize("NFC").toLocaleLowerCase("pt-BR");
}

export function participantHeader(cell: string) {
  return /^(nome|nomes|nome completo|participante|participantes|name|full name)$/i.test(cell);
}

export function pastedParticipantNames(rows: string[][], column: number, skipHeader: boolean, existing: string[]) {
  const seen = new Set(existing.map(participantNameKey));
  const names: string[] = [];
  let duplicates = 0;
  for (const row of skipHeader ? rows.slice(1) : rows) {
    const name = row[column];
    if (!name) continue;
    const key = participantNameKey(name);
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    names.push(name);
  }
  return { names, duplicates };
}
