import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { LANGUAGES, MESSAGES, parseLanguage } from "../src/i18n.ts";
import { answerFor } from "../src/service.ts";

interface Sent {
	url: string;
	body: { chat_id: number; text: string; reply_markup?: unknown };
}

// Выдуманные города: широта нужна, чтобы подменённый прогноз знал, чья это погода
const CITIES: Record<string, { latitude: number; temperature: number; delay: number }> = {
	астана: { latitude: 51, temperature: -5, delay: 30 },
	лондон: { latitude: 52, temperature: 10, delay: 1 },
	токио: { latitude: 35, temperature: 30, delay: 60 },
	сломанск: { latitude: 99, temperature: 0, delay: 1 },
};

// Подменяем fetch: тесты не ходят в интернет, а запоминают, что бот отправил в Telegram
function stubApis(
	options: { apiDown?: boolean; erApiDown?: boolean; allRatesDown?: boolean } = {},
) {
	const sent: Sent[] = [];

	vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
		const url = new URL(input);

		if (url.host === "api.telegram.org") {
			sent.push({ url: input, body: JSON.parse(init?.body as string) });
			return Response.json({ ok: true });
		}
		if (options.apiDown) {
			return new Response("error", { status: 500 });
		}
		if (url.host === "geocoding-api.open-meteo.com") {
			const name = url.searchParams.get("name") ?? "";
			const city = CITIES[name];
			if (!city) {
				return Response.json({});
			}
			const title = name.charAt(0).toUpperCase() + name.slice(1);
			return Response.json({
				results: [{ name: title, country_code: "XX", latitude: city.latitude, longitude: 1 }],
			});
		}
		if (url.host === "api.open-meteo.com") {
			const latitude = Number(url.searchParams.get("latitude"));
			if (latitude === 99) {
				return new Response("error", { status: 500 });
			}
			const city = Object.values(CITIES).find((item) => item.latitude === latitude);
			await new Promise((resolve) => setTimeout(resolve, city?.delay ?? 0));
			return Response.json({
				current: { temperature_2m: city?.temperature ?? 4.6, wind_speed_10m: 2.7 },
			});
		}
		if (options.allRatesDown || (options.erApiDown && url.host === "open.er-api.com")) {
			return new Response("error", { status: 500 });
		}
		if (url.host === "open.er-api.com") {
			return Response.json({
				time_last_update_utc: "Fri, 20 Nov 2026 00:02:32 +0000",
				rates: { KZT: 450, EUR: 0.9, RUB: 90 },
			});
		}
		// Второй источник отвечает чуть позже, чтобы в обычном случае побеждал первый
		await new Promise((resolve) => setTimeout(resolve, 20));
		return Response.json({ date: "2026-11-27", usd: { kzt: 460, eur: 0.92, rub: 92 } });
	});

	return sent;
}

function post(body: string, secret: string | null = "test-secret") {
	const headers: Record<string, string> =
		secret === null ? {} : { "X-Telegram-Bot-Api-Secret-Token": secret };
	return SELF.fetch("https://example.com/telegram", { method: "POST", headers, body });
}

function message(text: string, type = "private", chatId = 42) {
	return post(JSON.stringify({ update_id: 1, message: { chat: { id: chatId, type }, text } }));
}

// Отправляет боту текст и возвращает текст его ответа
async function ask(text: string, options?: Parameters<typeof stubApis>[0]) {
	const sent = stubApis(options);
	await message(text);
	return sent[0]?.body.text ?? "";
}

afterEach(async () => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	// Каждый тест начинает с пустой памяти бота
	const { keys } = await env.CITY_KV.list();
	await Promise.all(keys.map((key) => env.CITY_KV.delete(key.name)));
});

it("/weather с городом отправляет погоду в тот же чат", async () => {
	const sent = stubApis();
	const response = await message("/weather Алматы");

	expect(response.status).toBe(200);
	expect(sent).toEqual([
		{
			url: "https://api.telegram.org/bottest-token/sendMessage",
			body: { chat_id: 42, text: "Погода: Алматы, KZ\nТемпература: 4.6 °C\nВетер: 2.7 км/ч" },
		},
	]);
});

it("/weather без запомненного города просит написать /city", async () => {
	const sent = stubApis();
	await message("/weather");
	await message("погода");

	expect(sent.map((item) => item.body.text)).toEqual([
		"Напиши /city и свой город",
		"Напиши /city и свой город",
	]);
});

it("/city сохраняет город в KV: ключ - id чата, значение - JSON с городом", async () => {
	const text = await ask("/city Астана");

	expect(text).toContain("Запомнил город: Астана");
	expect(await env.CITY_KV.get("42")).toBe(JSON.stringify({ city: "Астана" }));
});

it("после /city команда погоды берёт город из KV", async () => {
	const sent = stubApis();
	await message("/city астана");
	await message("/weather");
	await message("погода");

	expect(sent[1]?.body.text).toContain("Погода: Астана, XX\nТемпература: -5 °C");
	expect(sent[2]?.body.text).toBe(sent[1]?.body.text);
});

it("/weather с городом в команде не зависит от запомненного", async () => {
	const sent = stubApis();
	await message("/city Астана");
	await message("/weather Лондон");

	expect(sent[1]?.body.text).toContain("Погода: Лондон, XX\nТемпература: 10 °C");
});

it("каждый чат помнит свой город", async () => {
	const sent = stubApis();
	await message("/city Астана", "private", 1);
	await message("/city Лондон", "private", 2);
	await message("/weather", "private", 1);
	await message("/weather", "private", 2);

	expect(sent[2]?.body.text).toContain("Погода: Астана");
	expect(sent[3]?.body.text).toContain("Погода: Лондон");
});

it("/city не сохраняет город, которого нет", async () => {
	const text = await ask("/city Абракадабра");

	expect(text).toContain("Не нашёл город «Абракадабра»");
	expect(await env.CITY_KV.get("42")).toBeNull();
});

it("/city без города подсказывает, как пользоваться", async () => {
	expect(await ask("/city")).toBe("После команды напиши город, например: /city Астана");
	expect(await env.CITY_KV.get("42")).toBeNull();
});

// Всё, что лежит в KV не по правилам ChatSettings { city: string }
const BAD_KV_VALUES: Record<string, string> = {
	"не JSON": "это не json",
	"обрезанный JSON": '{"city": "Аст',
	"нет поля city": '{"town":"Астана"}',
	"пустой объект": "{}",
	"JSON null": "null",
	"JSON число": "123",
	"JSON строка": '"Астана"',
	"JSON массив": '["Астана"]',
	"city не строка": '{"city":123}',
	"city пустой": '{"city":""}',
	"city из пробелов": '{"city":"   "}',
	"пустая запись": "",
};

for (const [title, value] of Object.entries(BAD_KV_VALUES)) {
	it(`в KV «${title}»: бот не падает и просит /city`, async () => {
		await env.CITY_KV.put("42", value);

		const sent = stubApis();
		const response = await message("/weather");

		expect(response.status).toBe(200);
		expect(sent).toHaveLength(1);
		expect(sent[0]?.body.text).toBe("Напиши /city и свой город");
	});
}

it("после плохой записи /city всё чинит", async () => {
	await env.CITY_KV.put("42", '{"town":"Астана"}');

	const sent = stubApis();
	await message("/city Астана");
	await message("/weather");

	expect(await env.CITY_KV.get("42")).toBe(JSON.stringify({ city: "Астана" }));
	expect(sent[1]?.body.text).toContain("Погода: Астана");
});

it("понимает название города обычным текстом", async () => {
	for (const text of ["Астана", "погода Астана", "/weather@my_bot Астана", "астана?"]) {
		expect(await ask(text)).toContain("Погода: Астана, XX\nТемпература: -5 °C");
	}
});

it("сообщает, что город не найден", async () => {
	expect(await ask("Абракадабра")).toContain("Не нашёл город «Абракадабра»");
});

it("отвечает погодой на геолокацию", async () => {
	const sent = stubApis();
	await post(
		JSON.stringify({
			message: { chat: { id: 42, type: "private" }, location: { latitude: 52, longitude: 1 } },
		}),
	);

	expect(sent[0]?.body.text).toContain("Погода рядом с вами");
	expect(sent[0]?.body.text).toContain("10 °C");
});

it("/rates берёт курс из первого ответившего источника", async () => {
	const text = await ask("/rates@my_bot");

	expect(text).toContain("1 USD = 450.00 KZT");
	expect(text).toContain("1 EUR = 500.00 KZT");
	expect(text).toContain("1 RUB = 5.00 KZT");
	expect(text).toContain("Источник: open.er-api.com, дата: 20.11.2026");
});

it("берёт курс из второго источника, если первый сломан", async () => {
	const text = await ask("💱 Курс", { erApiDown: true });

	expect(text).toContain("1 USD = 460.00 KZT");
	expect(text).toContain("Источник: currency-api, дата: 27.11.2026");
});

it("сообщает об ошибке, если сломаны оба источника курса", async () => {
	expect(await ask("курс", { allRatesDown: true })).toBe(
		"Не удалось получить данные, попробуйте чуть позже.",
	);
});

it("кнопка «Всё сразу» отправляет погоду и курс одним сообщением", async () => {
	const text = await ask("📦 Всё сразу");

	expect(text).toContain("Температура: 4.6 °C");
	expect(text).toContain("1 USD = 450.00 KZT");
});

it("всё сразу: погода приходит, даже если курсы недоступны", async () => {
	const text = await ask("всё Астана", { allRatesDown: true });

	expect(text).toContain("Погода: Астана");
	expect(text).toContain("Курс валют сейчас недоступен.");
});

it("сравнивает города от тёплого к холодному", async () => {
	for (const text of ["Астана vs Токио", "сравни Астана, Токио", "/compare Астана и Токио"]) {
		expect(await ask(text)).toContain("1. Токио: 30 °C\n2. Астана: -5 °C");
	}
});

it("сравнение не получается, если один город не найден", async () => {
	const text = await ask("Астана vs Абракадабра");

	expect(text).toContain("Не нашёл город «Абракадабра»");
	expect(text).not.toContain("-5 °C");
});

it("гонка называет победителя и сортирует участников", async () => {
	const text = await ask("гонка Астана, Токио, Лондон");

	expect(text).toContain("Победитель: Лондон");
	expect(text).toMatch(/🥇 Лондон[\s\S]*🥈 Астана[\s\S]*🥉 Токио/);
});

it("в гонке выбывшие не мешают остальным", async () => {
	const text = await ask("гонка Астана, Сломанск, Абракадабра");

	expect(text).toContain("Победитель: Астана");
	expect(text).toContain("Сломанск - сошёл с дистанции");
	expect(text).toContain("Абракадабра - не вышел на старт");
});

it("проверяет количество городов", async () => {
	expect(await ask("гонка Астана")).toContain("хотя бы два города");
	expect(await ask("сравни Астана")).toContain("нужно два города");
	expect(await ask("гонка а, б, в, г, д, е")).toContain("не больше 5");
});

it("матрёшка проходит три слоя", async () => {
	const text = await ask("🪆 Матрёшка");

	expect(text).toContain("1️⃣ Большая");
	expect(text).toContain("2️⃣ Средняя");
	expect(text).toContain("3️⃣ Маленькая (adviceFor): по температуре совет: прохладно");
});

it("на приветствие показывает подсказку и кнопки", async () => {
	const sent = stubApis();
	for (const text of ["/start", "привет", "/неизвестная"]) {
		await message(text);
	}

	expect(sent).toHaveLength(3);
	for (const item of sent) {
		expect(item.body.text).toContain("/weather");
		expect(item.body.reply_markup).toBeDefined();
	}
});

it("в группе отвечает только на команды и без кнопок", async () => {
	const sent = stubApis();
	await message("Астана", "group");
	await message("/help", "group");

	expect(sent).toHaveLength(1);
	expect(sent[0]?.body.reply_markup).toBeUndefined();
});

it("сообщает, если сервис данных недоступен", async () => {
	const sent = stubApis({ apiDown: true });
	const response = await message("/weather Астана");

	expect(response.status).toBe(200);
	expect(sent[0]?.body.text).toBe("Не удалось получить данные, попробуйте чуть позже.");
});

it("не ждёт зависший сервис дольше 5 секунд", async () => {
	vi.useFakeTimers();
	// Promise, который никогда не завершается: так ведёт себя зависший сервер
	vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));

	const failure = expect(answerFor("/weather Астана")).rejects.toThrow("Нет ответа за 5000 мс");
	await vi.advanceTimersByTimeAsync(5000);
	await failure;
});

it("пропускает события без текста", async () => {
	const sent = stubApis();
	const response = await post(JSON.stringify({ update_id: 1 }));

	expect(response.status).toBe(200);
	expect(sent).toEqual([]);
});

it("не отвечает на запрос без секрета или с чужим секретом", async () => {
	const sent = stubApis();
	const body = JSON.stringify({ message: { chat: { id: 42 }, text: "/weather" } });

	for (const secret of [null, "", "wrong", "test-secre", "test-secret-1"]) {
		expect((await post(body, secret)).status).toBe(401);
	}
	expect(sent).toEqual([]);
});

it("отклоняет чужие адреса, методы и не-JSON", async () => {
	expect((await SELF.fetch("https://example.com/")).status).toBe(404);
	expect((await SELF.fetch("https://example.com/telegram")).status).toBe(405);
	expect((await post("не json")).status).toBe(400);
});

// ---------- Поля ChatSettings: name, age, country ----------

// Тексты кнопок, которые бот прислал вместе с сообщением
function buttonTexts(reply: Sent | undefined): string[] {
	const markup = reply?.body.reply_markup as { keyboard: { text: string }[][] } | undefined;
	return markup?.keyboard.flat().map((button) => button.text) ?? [];
}

// Что сейчас лежит в KV для чата 42 (уже разобранный JSON)
function stored(chatId = 42) {
	return env.CITY_KV.get(String(chatId), "json");
}

it("/name, /age и /country сохраняют поля, а старые настройки остаются", async () => {
	const sent = stubApis();
	await message("/city Астана");
	await message("/name Айгуль");
	await message("/age 25");
	await message("/country Казахстан");

	expect(await stored()).toEqual({ city: "Астана", name: "Айгуль", age: 25, country: "Казахстан" });
	expect(sent.slice(1).map((item) => item.body.text)).toEqual([
		"Приятно познакомиться, Айгуль! ✅",
		"Запомнил возраст: 25 ✅",
		"Запомнил страну: Казахстан ✅",
	]);
});

it("команды настроек без значения подсказывают, как ими пользоваться", async () => {
	expect(await ask("/name")).toBe("После команды напиши своё имя, например: /name Айгуль");
	expect(await ask("/age")).toBe("После команды напиши свой возраст, например: /age 25");
	expect(await ask("/country")).toBe("После команды напиши страну, например: /country Казахстан");
	expect(await stored()).toBeNull();
});

it("/age принимает только целое число от 1 до 120", async () => {
	for (const bad of ["abc", "0", "121", "-5", "2.5", "25 лет", "1000"]) {
		expect(await ask(`/age ${bad}`)).toBe("Возраст - целое число от 1 до 120, например: /age 25");
	}
	expect(await stored()).toBeNull();

	for (const good of ["1", "120"]) {
		expect(await ask(`/age ${good}`)).toBe(`Запомнил возраст: ${good} ✅`);
	}
});

it("/name и /country не принимают слишком длинное и слишком короткое", async () => {
	expect(await ask(`/name ${"а".repeat(51)}`)).toBe("Имя должно быть от 1 до 50 символов.");
	expect(await ask("/country К")).toBe("Название страны должно быть от 2 до 56 символов.");
	expect(await stored()).toBeNull();
});

it("/settings показывает всё, что бот запомнил", async () => {
	expect(await ask("/settings")).toBe("Пока ничего не запомнил. Например: /city Астана");

	const sent = stubApis();
	await message("/city Астана");
	await message("/name Айгуль");
	await message("/age 25");
	await message("/country Казахстан");
	await message("/lang kk");
	await message("/settings");

	expect(sent.at(-1)?.body.text).toBe(
		[
			"⚙️ Мен сен туралы не білемін:",
			"Қала: Астана",
			"Аты: Айгуль",
			"Жасы: 25",
			"Елі: Казахстан",
			"Тіл: Қазақша",
		].join("\n"),
	);
});

it("бот здоровается по имени", async () => {
	const sent = stubApis();
	await message("/start");
	await message("/name Айгуль");
	await message("/start");

	expect(sent[0]?.body.text).toMatch(/^Привет! /);
	expect(sent[2]?.body.text).toMatch(/^Привет, Айгуль! /);
});

it("плохое поле в KV отбрасывается, остальные поля остаются", async () => {
	await env.CITY_KV.put(
		"42",
		JSON.stringify({ city: "Астана", name: "", age: "25", country: 5, language: "de", extra: 1 }),
	);

	expect(await ask("/settings")).toBe("⚙️ Что я о тебе помню:\nГород: Астана");
});

it("смена одного поля не стирает остальные, лишние поля не хранятся", async () => {
	await env.CITY_KV.put("42", JSON.stringify({ city: "Астана", age: 30, extra: "x" }));

	await ask("/name Айгуль");

	expect(await stored()).toEqual({ city: "Астана", age: 30, name: "Айгуль" });
});

// ---------- Три языка: русский, казахский, английский ----------

it("/lang понимает код, название языка и разный регистр", () => {
	expect(["ru", "RU", "русский", "Russian"].map(parseLanguage)).toEqual(["ru", "ru", "ru", "ru"]);
	expect(["kk", "KZ", "қазақша", "казахский", "Kazakh"].map(parseLanguage)).toEqual([
		"kk",
		"kk",
		"kk",
		"kk",
		"kk",
	]);
	expect(["en", "English", "английский", " EN "].map(parseLanguage)).toEqual([
		"en",
		"en",
		"en",
		"en",
	]);
	expect(parseLanguage("fr")).toBeUndefined();
});

it("/lang без языка и с неизвестным языком ничего не меняет", async () => {
	expect(await ask("/lang")).toContain("Выбери язык: /lang ru");
	expect(await ask("/lang fr")).toBe(
		"Не знаю такого языка. Доступны: ru, kk, en. Например: /lang kk",
	);
	expect(await stored()).toBeNull();
});

it("по умолчанию бот говорит по-русски", async () => {
	expect(await ask("/weather")).toBe("Напиши /city и свой город");
});

it("/lang kk переключает бота на казахский и сохраняет язык в KV", async () => {
	const sent = stubApis();
	await message("/lang kk");
	await message("/weather");
	await message("/rates");
	await message("/weather Астана");
	await message("/city Абракадабра");

	expect(await stored()).toEqual({ language: "kk" });
	expect(sent.map((item) => item.body.text)).toEqual([
		"Тіл: қазақша ✅",
		"/city деп жазып, өз қалаңды көрсет",
		expect.stringContaining("Валюта бағамы (теңгемен):"),
		"Ауа райы: Астана, XX\nТемпература: -5 °C\nЖел: 2.7 км/сағ",
		expect.stringContaining("«Абракадабра» қаласы табылмады"),
	]);
});

it("/lang en переключает бота на английский", async () => {
	const sent = stubApis();
	await message("/lang английский");
	await message("/weather");
	await message("/rates");
	await message("/weather Астана");
	await message("/city Абракадабра");
	await message("Астана vs Токио");
	await message("гонка Астана");

	expect(await stored()).toEqual({ language: "en" });
	expect(sent.map((item) => item.body.text)).toEqual([
		"Language: English ✅",
		"Write /city and your city",
		expect.stringContaining("Exchange rates (in tenge):"),
		"Weather: Астана, XX\nTemperature: -5 °C\nWind: 2.7 km/h",
		expect.stringContaining('I could not find the city "Абракадабра"'),
		"⚖️ Comparison (from warm to cold):\n1. Токио: 30 °C\n2. Астана: -5 °C",
		"A race needs at least two cities: race Almaty, Astana",
	]);
});

it("/lang ru возвращает русский", async () => {
	await ask("/lang en");

	expect(await ask("/lang ru")).toBe("Язык: русский ✅");
	expect(await ask("/weather")).toBe("Напиши /city и свой город");
});

it("язык не стирает город, а город не стирает язык", async () => {
	const sent = stubApis();
	await message("/city Астана");
	await message("/lang en");
	await message("/weather");
	await message("/city Лондон");

	expect(await stored()).toEqual({ city: "Лондон", language: "en" });
	expect(sent[2]?.body.text).toBe("Weather: Астана, XX\nTemperature: -5 °C\nWind: 2.7 km/h");
});

it("у каждого чата свой язык", async () => {
	const sent = stubApis();
	await message("/lang en", "private", 1);
	await message("/lang kk", "private", 2);
	await message("/weather", "private", 1);
	await message("/weather", "private", 2);
	await message("/weather", "private", 3);

	expect(sent.slice(2).map((item) => item.body.text)).toEqual([
		"Write /city and your city",
		"/city деп жазып, өз қалаңды көрсет",
		"Напиши /city и свой город",
	]);
});

it("неизвестный язык в KV - русский, а город при этом остаётся", async () => {
	await env.CITY_KV.put("42", JSON.stringify({ language: "de", city: "Астана" }));

	expect(await ask("/weather")).toContain("Погода: Астана");
});

it("английская подсказка и ошибка сервиса на языке чата", async () => {
	await ask("/lang en");

	expect(await ask("/start")).toContain("Commands: /city /weather");
	expect(await ask("/weather Астана", { apiDown: true })).toBe(
		"Could not get the data, please try again a bit later.",
	);
});

it("геолокация отвечает на языке чата", async () => {
	await ask("/lang kk");

	const sent = stubApis();
	await post(
		JSON.stringify({
			message: { chat: { id: 42, type: "private" }, location: { latitude: 52, longitude: 1 } },
		}),
	);

	expect(sent[0]?.body.text).toBe(
		"📍 Жақын маңдағы ауа райы:\nТемпература: 10 °C\nЖел: 2.7 км/сағ",
	);
});

for (const language of LANGUAGES) {
	const m = MESSAGES[language];

	it(`[${language}] кнопки на языке чата, и каждая кнопка работает`, async () => {
		await env.CITY_KV.put("42", JSON.stringify({ language }));

		const sent = stubApis();
		await message("/start");

		const texts = buttonTexts(sent[0]);
		expect(texts).toEqual(Object.values(m.buttons));

		// Нажимаем все кнопки, кроме геолокации: ни одна не должна привести к подсказке
		const help = m.help();
		for (const text of texts.filter((text) => text !== m.buttons.nearby)) {
			await message(text);
			const reply = sent.at(-1)?.body;
			expect(reply?.text, text).not.toBe(help);
			expect(reply?.reply_markup, text).toBeUndefined();
		}

		const replies = sent.slice(1).map((item) => item.body.text);
		expect(replies[0]).toContain(`${m.temperature}: 4.6 °C`); // кнопка погоды
		expect(replies[1]).toContain(m.ratesTitle); // кнопка курса
		expect(replies[2]).toContain(m.ratesTitle); // «Всё сразу»: и погода, и курс
		expect(replies[2]).toContain(`${m.temperature}: 4.6 °C`);
		expect(replies[3]).toContain("🥇"); // гонка
		expect(replies[4]).toContain(m.matryoshkaTitle); // матрёшка
	});
}

it("/lang сразу присылает кнопки на новом языке", async () => {
	const sent = stubApis();
	await message("/lang en");

	expect(buttonTexts(sent[0])).toContain("💱 Rates");
});

it("тексты на всех трёх языках переведены полностью", () => {
	const reference = MESSAGES.ru;
	// Аргументы, с которыми вызываем функции-тексты: все они должны попасть в ответ
	const calls: Record<string, unknown[]> = {
		help: [],
		cityNotFound: ["@@1"],
		tooManyCities: [77],
		weatherIn: ["@@1"],
		ratesSource: ["@@1", "@@2"],
		raceWinner: ["@@1"],
		raceDidNotStart: ["@@1"],
		raceDropped: ["@@1"],
		matryoshkaBig: ["@@1", "@@2", 11, 22],
		matryoshkaMiddle: [33],
		matryoshkaSmall: ["@@1"],
		citySaved: ["@@1"],
		nameSaved: ["@@1"],
		ageSaved: [44],
		countrySaved: ["@@1"],
	};

	for (const language of LANGUAGES) {
		const m = MESSAGES[language];
		// Те же ключи, что в русском: забытый перевод здесь сразу заметен
		expect(Object.keys(m).toSorted(), language).toEqual(Object.keys(reference).toSorted());

		for (const [key, value] of Object.entries(m)) {
			if (typeof value === "string") {
				expect(value.trim(), `${language}.${key}`).not.toBe("");
			} else if (typeof value === "function") {
				const args = calls[key];
				expect(args, `нет примера вызова для ${key}`).toBeDefined();
				const text = (value as (...args: unknown[]) => string)(...(args ?? []));
				expect(text.trim(), `${language}.${key}`).not.toBe("");
				for (const arg of args ?? []) {
					expect(text, `${language}.${key}`).toContain(String(arg));
				}
			} else {
				// advice и buttons: те же вложенные ключи и непустые тексты
				const nested = value as Record<string, string>;
				expect(Object.keys(nested).toSorted(), `${language}.${key}`).toEqual(
					Object.keys(reference[key as "advice" | "buttons"]).toSorted(),
				);
				for (const text of Object.values(nested)) {
					expect(text.trim(), `${language}.${key}`).not.toBe("");
				}
			}
		}
		expect(m.help("@@имя"), language).toContain("@@имя");
	}

	// Казахский и английский - настоящие переводы, а не копия русского
	for (const language of ["kk", "en"] as const) {
		const m = MESSAGES[language];
		expect(m.noCity).not.toBe(reference.noCity);
		expect(m.ratesTitle).not.toBe(reference.ratesTitle);
		expect(m.langSaved).not.toBe(reference.langSaved);
		expect(m.help()).not.toBe(reference.help());
	}
});
