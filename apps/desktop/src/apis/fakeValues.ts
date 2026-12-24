/** Made-up values for the mock's answers: `{{$randomEmail}}`, by the names Postman gave them. */
import { randomInt, randomUUID } from "node:crypto";

const FIRST = ["Aarav", "Maya", "Liam", "Zoe", "Noah", "Isha", "Ethan", "Ava", "Kabir", "Mia", "Leo", "Sara", "Arjun", "Emma", "Ravi", "Nora"];
const LAST = ["Sharma", "Smith", "Tanaka", "Garcia", "Patel", "Kim", "Rossi", "Singh", "Brown", "Silva", "Khan", "Lee", "Dubois"];
const CITIES = ["Bengaluru", "Lisbon", "Tokyo", "Austin", "Berlin", "Toronto", "Delhi", "Seoul", "Paris", "Nairobi", "Sydney", "Mumbai"];
const COUNTRIES = ["India", "Portugal", "Japan", "United States", "Germany", "Canada", "South Korea", "France", "Kenya", "Australia"];
const COMPANIES = ["Acme", "Globex", "Initech", "Umbrella", "Hooli", "Pied Piper"];
const JOBS = ["Engineer", "Designer", "Product Manager", "Analyst", "Support Lead", "Data Scientist", "Founder"];
const WORDS = ["lorem", "ipsum", "dolor", "sit", "amet", "pixel", "orbit", "maple", "harbor", "velvet", "ember", "quartz", "delta", "nova"];
const DAY_MS = 86_400_000;

const pick = (from: ArrayLike<string>) => from[randomInt(from.length)]!;
const words = (count: number) => Array.from({ length: count }, () => pick(WORDS)).join(" ");
const between = (low: number, high: number) => String(randomInt(low, high + 1));
const decimal = (low: number, high: number) => (randomInt(low * 100, high * 100 + 1) / 100).toFixed(2);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const dateWithin = (from: number, to: number) => new Date(Date.now() + randomInt(from * DAY_MS, to * DAY_MS + 1)).toISOString();

const MAKERS: Readonly<Record<string, () => string>> = {
  uuid: randomUUID,
  guid: randomUUID,
  randomUUID,
  timestamp: () => String(Math.floor(Date.now() / 1000)),
  isoTimestamp: () => new Date().toISOString(),
  randomInt: () => between(0, 1000),
  randomFloat: () => decimal(0, 1000),
  randomBoolean: () => String(randomInt(2) === 1),
  randomFirstName: () => pick(FIRST),
  randomLastName: () => pick(LAST),
  randomFullName: () => `${pick(FIRST)} ${pick(LAST)}`,
  randomUserName: () => pick(FIRST).toLowerCase() + between(10, 99),
  randomEmail: () => `${pick(FIRST)}.${pick(LAST)}@example.com`.toLowerCase(),
  randomPhoneNumber: () => `+1-${between(200, 999)}-${between(200, 999)}-${between(1000, 9999)}`,
  randomCity: () => pick(CITIES),
  randomCountry: () => pick(COUNTRIES),
  randomStreetAddress: () => `${between(1, 999)} ${capital(pick(WORDS))} Street`,
  randomCompanyName: () => pick(COMPANIES),
  randomJobTitle: () => pick(JOBS),
  randomWord: () => pick(WORDS),
  randomWords: () => words(3),
  randomLoremSentence: () => `${capital(words(8))}.`,
  randomPrice: () => decimal(1, 999),
  randomCurrencyCode: () => pick(["USD", "EUR", "INR", "JPY", "GBP"]),
  randomColor: () => pick(["red", "green", "blue", "teal", "amber", "violet"]),
  randomHexColor: () => `#${randomInt(0x1000000).toString(16).padStart(6, "0")}`,
  randomDateRecent: () => dateWithin(-30, 0),
  randomDateFuture: () => dateWithin(0, 365),
  randomAvatarImage: () => `https://i.pravatar.cc/150?u=${between(1, 9999)}`,
  randomUrl: () => `https://${pick(WORDS)}.example.com`,
  randomIP: () => Array.from({ length: 4 }, () => between(1, 254)).join("."),
  randomAlphaNumeric: () => Array.from({ length: 8 }, () => pick("abcdefghijklmnopqrstuvwxyz0123456789")).join(""),
};

export function fakeValue(name: string): string | undefined {
  return Object.hasOwn(MAKERS, name) ? MAKERS[name]!() : undefined;
}
