const moscow = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Europe/Moscow" });

/** Значение для поля date: день по Москве. */
export const toMoscowDay = (iso: string | null) => (iso ? moscow.format(new Date(iso)) : "");
