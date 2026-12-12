import { z } from "zod";

export function productionContact(value: string | undefined) {
  const email = z.email().safeParse(value?.trim()).data;
  if (email && !/[?&#%]/.test(email) && !/@(?:example\.(?:com|org|net)|localhost)$/i.test(email) &&
      !/\.(?:example|invalid|test|localhost)$/i.test(email)) return email;
}
