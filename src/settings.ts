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

// Читает настройки чата. Если их нет (или в KV лежит что-то неожиданное) - null
export async function getChatSettings(memory: Memory): Promise<ChatSettings | null> {
	try {
		const settings = await memory.kv.get<ChatSettings>(String(memory.chatId), "json");
		return typeof settings?.city === "string" && settings.city ? settings : null;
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
