// Память бота. Настройки чата лежат в Workers KV (привязка CITY_KV, namespace my-bot-memory):
// ключ - id чата, значение - JSON вида ChatSettings.

import { isLanguage, type Language } from "./i18n.ts";

// Всё, что бот помнит про чат. Каждое поле необязательное: чат мог задать только язык,
// но не город. Лишних полей в JSON бот не хранит.
export interface ChatSettings {
	city?: string;
	name?: string;
	age?: number;
	country?: string;
	language?: Language;
}

// Где и для какого чата хранить настройки
export interface Memory {
	kv: KVNamespace;
	chatId: number;
}

// ---------- Проверка отдельных полей ----------
// Эти же функции проверяют и то, что ввёл пользователь, и то, что лежит в KV.
// Каждая возвращает очищенное значение или undefined, если значение не подходит.

export const NAME_LENGTH = { min: 1, max: 50 };
export const COUNTRY_LENGTH = { min: 2, max: 56 };
export const AGE_RANGE = { min: 1, max: 120 };

function validText(value: unknown, min: number, max: number): string | undefined {
	if (typeof value !== "string") {
		return undefined;
	}
	const text = value.trim();
	return text.length >= min && text.length <= max ? text : undefined;
}

export function validCity(value: unknown): string | undefined {
	return validText(value, 1, 100);
}

export function validName(value: unknown): string | undefined {
	return validText(value, NAME_LENGTH.min, NAME_LENGTH.max);
}

export function validCountry(value: unknown): string | undefined {
	return validText(value, COUNTRY_LENGTH.min, COUNTRY_LENGTH.max);
}

export function validAge(value: unknown): number | undefined {
	return typeof value === "number" &&
		Number.isInteger(value) &&
		value >= AGE_RANGE.min &&
		value <= AGE_RANGE.max
		? value
		: undefined;
}

// В KV мог оказаться любой текст, поэтому форму данных проверяем сами, а не верим интерфейсу.
// Берём только те поля, что подошли; плохое поле не мешает остальным
function toChatSettings(value: unknown): ChatSettings {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return {};
	}
	const raw = value as Record<string, unknown>;
	const settings: ChatSettings = {};

	const city = validCity(raw.city);
	if (city !== undefined) {
		settings.city = city;
	}
	const name = validName(raw.name);
	if (name !== undefined) {
		settings.name = name;
	}
	const age = validAge(raw.age);
	if (age !== undefined) {
		settings.age = age;
	}
	const country = validCountry(raw.country);
	if (country !== undefined) {
		settings.country = country;
	}
	if (isLanguage(raw.language)) {
		settings.language = raw.language;
	}
	return settings;
}

// ---------- Чтение и запись ----------

// Читает настройки чата. Если их нет (или в KV лежит что-то не то: не JSON, null, число...) -
// пустой объект {}, и бот ведёт себя как с новым чатом: просит /city, отвечает по-русски
export async function getChatSettings(memory: Memory): Promise<ChatSettings> {
	try {
		const value = await memory.kv.get<unknown>(String(memory.chatId), "json");
		return toChatSettings(value);
	} catch (error) {
		console.error(
			"Не удалось прочитать настройки чата:",
			error instanceof Error ? error.name : error,
		);
		return {};
	}
}

export function saveChatSettings(memory: Memory, settings: ChatSettings): Promise<void> {
	return memory.kv.put(String(memory.chatId), JSON.stringify(settings));
}
