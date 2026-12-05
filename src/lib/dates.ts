const brasilia = "America/Sao_Paulo";

export function formatDeadline(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: brasilia }).format(new Date(value));
}

export function dateTimeInput(value: string) {
  const pieces = new Intl.DateTimeFormat("en-CA", {
    timeZone: brasilia, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(value));
  const part = (type: string) => pieces.find((piece) => piece.type === type)?.value;
  return part("year") + "-" + part("month") + "-" + part("day") + "T" + part("hour") + ":" + part("minute");
}

export function fromBrasilia(value: string) {
  if (!value) return null;
  // Os prazos do sistema usam o horário oficial atual de Brasília (UTC−3).
  return new Date(value + ":00-03:00").toISOString();
}
