const copFormatter = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const bogotaDateTimeFormatter = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  dateStyle: "medium",
  timeStyle: "short",
});

const bogotaDateFormatter = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  dateStyle: "long",
});

/**
 * Formats integer Colombian Peso (COP) amounts using es-CO locale without decimals.
 */
export function formatCop(amountCop: number): string {
  if (!Number.isSafeInteger(amountCop)) {
    throw new Error("COP monetary amount must be a safe integer.");
  }
  return copFormatter.format(amountCop);
}

/**
 * Formats a UTC Date or ISO timestamp for presentation in America/Bogota timezone.
 */
export function formatBogotaDateTime(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    return "Fecha inválida";
  }
  return bogotaDateTimeFormatter.format(date);
}

/**
 * Formats a UTC Date or ISO timestamp as a long Spanish date in America/Bogota.
 */
export function formatBogotaDate(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    return "Fecha inválida";
  }
  return bogotaDateFormatter.format(date);
}

/**
 * Converts a YYYY-MM-DDTHH:mm string entered in America/Bogota (-05:00) into an ISO-8601 UTC string.
 */
export function bogotaInputToUtcIso(localValue: string): string {
  const parsed = new Date(`${localValue}:00-05:00`);
  if (Number.isNaN(parsed.getTime())) {
    return localValue;
  }
  return parsed.toISOString();
}

/**
 * Formats a UTC Date into YYYY-MM-DDTHH:mm in America/Bogota for datetime-local form inputs.
 */
export function utcDateToBogotaInput(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const bogotaMs = date.getTime() - 5 * 60 * 60 * 1000;
  return new Date(bogotaMs).toISOString().slice(0, 16);
}
