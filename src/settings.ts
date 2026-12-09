// Память бота. Настройки чата лежат в Workers KV (привязка CITY_KV, namespace my-bot-memory):
// ключ - id чата, значение - JSON вида ChatSettings.

export interface ChatSettings {
	city: string;
}

// Где и для какого чата хранить настройки
export interface Memory {
	kv: KVNamespace;
	chatId: number;
}

// В KV мог оказаться любой текст, поэтому проверяем форму данных сами,
// а не верим интерфейсу: это объект, а в нём city - непустая строка (не из одних пробелов)
function isChatSettings(value: unknown): value is ChatSettings {
	return (
		typeof value === "object" &&
		value !== null &&
		"city" in value &&
		typeof value.city === "string" &&
		value.city.trim() !== ""
	);
}

// Читает настройки чата. Если их нет (или в KV лежит что-то не то: не JSON, нет поля city,
// city не строка и т.п.) - null, и бот просто попросит написать /city
export async function getChatSettings(memory: Memory): Promise<ChatSettings | null> {
	try {
		const value = await memory.kv.get<unknown>(String(memory.chatId), "json");
		return isChatSettings(value) ? { city: value.city.trim() } : null;
	} catch (error) {
		console.error(
			"Не удалось прочитать настройки чата:",
			error instanceof Error ? error.name : error,
		);
		return null;
	}
}

export function saveChatSettings(memory: Memory, settings: ChatSettings): Promise<void> {
	return memory.kv.put(String(memory.chatId), JSON.stringify(settings));
}
