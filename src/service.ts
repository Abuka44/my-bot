// Функции бота: понимает сообщение, получает данные (api.ts) и готовит текст ответа.
// Все тексты лежат в i18n.ts на трёх языках (ru, kk, en), язык берётся из настроек чата.
// Подробное объяснение всех Promise - в файле PROMISES.md

import {
	findCity,
	type Forecast,
	getForecast,
	getRates,
	type Place,
	type Rates,
	UserError,
} from "./api.ts";
import { DEFAULT_LANGUAGE, type Language, MESSAGES, type Messages, parseLanguage } from "./i18n.ts";
import {
	type ChatSettings,
	getChatSettings,
	type Memory,
	saveChatSettings,
	validAge,
	validCountry,
	validName,
} from "./settings.ts";

// Город по умолчанию и города для гонки зависят от языка: "Алматы" / "Almaty"
const DEFAULT_CITY: Record<Language, string> = { ru: "Алматы", kk: "Алматы", en: "Almaty" };
const RACE_CITIES: Record<Language, string[]> = {
	ru: ["Алматы", "Астана", "Шымкент"],
	kk: ["Алматы", "Астана", "Шымкент"],
	en: ["Almaty", "Astana", "Shymkent"],
};
const MAX_CITIES = 5;

// "📦 Всё сразу" / "📦 Бәрі бірден" / "📦 All at once": лишние слова после команды
const AT_ONCE = /^(?:сразу|бірден|at once)\s*/i;

// Всё, что нужно, чтобы ответить одному чату
interface Context {
	memory: Memory | undefined; // откуда брать и куда писать настройки (в тестах можно без KV)
	settings: ChatSettings; // настройки чата, прочитанные из KV
	language: Language; // язык ответа (меняется командой /lang)
	menu: boolean; // true, если вместе с ответом нужно показать кнопки
}

function messages(ctx: Context): Messages {
	return MESSAGES[ctx.language];
}

// ---------- Оформление текста ----------

function weatherLines(title: string, forecast: Forecast, m: Messages): string {
	return [
		title,
		`${m.temperature}: ${forecast.current.temperature_2m} °C`,
		`${m.wind}: ${forecast.current.wind_speed_10m} ${m.kmh}`,
	].join("\n");
}

function ratesLines(rates: Rates, m: Messages): string {
	// Курсы даны к доллару, поэтому тенге за 1 евро или 1 рубль = KZT / EUR (или RUB)
	return [
		m.ratesTitle,
		`1 USD = ${rates.KZT.toFixed(2)} KZT`,
		`1 EUR = ${(rates.KZT / rates.EUR).toFixed(2)} KZT`,
		`1 RUB = ${(rates.KZT / rates.RUB).toFixed(2)} KZT`,
		m.ratesSource(rates.source, rates.date),
	].join("\n");
}

// ---------- Погода и курс ----------

// [async/await] - удобная запись цепочки: ждём город, потом по его координатам погоду
async function weatherText(city: string, ctx: Context): Promise<string> {
	const place = await findCity(city, ctx.language);
	const forecast = await getForecast(place);
	return weatherLines(
		messages(ctx).weatherIn(`${place.name}, ${place.country}`),
		forecast,
		messages(ctx),
	);
}

export async function answerForLocation(
	latitude: number,
	longitude: number,
	language: Language = DEFAULT_LANGUAGE,
): Promise<string> {
	const m = MESSAGES[language];
	const forecast = await getForecast({ latitude, longitude });
	return weatherLines(m.weatherNearby, forecast, m);
}

function ratesText(ctx: Context): Promise<string> {
	return getRates().then((rates) => ratesLines(rates, messages(ctx)));
}

// Берёт текст из завершившегося Promise, а если он завершился ошибкой - запасной текст
function textOr(result: PromiseSettledResult<string>, fallback: string, m: Messages): string {
	if (result.status === "fulfilled") {
		return result.value;
	}
	if (result.reason instanceof UserError) {
		return result.reason.render(m);
	}
	console.error(fallback, result.reason);
	return fallback;
}

// [Promise.allSettled] ждёт ВСЕ запросы, даже если какой-то упал
async function allText(city: string, ctx: Context): Promise<string> {
	const m = messages(ctx);
	const [weather, rates] = await Promise.allSettled([weatherText(city, ctx), ratesText(ctx)]);

	return [textOr(weather, m.weatherUnavailable, m), textOr(rates, m.ratesUnavailable, m)].join(
		"\n\n",
	);
}

// ---------- Настройки чата (Workers KV) ----------

function requireMemory(ctx: Context): Memory {
	if (!ctx.memory) {
		throw new Error("Память бота (CITY_KV) недоступна");
	}
	return ctx.memory;
}

// Меняет одно-два поля, остальные настройки чата остаются как были
async function remember(ctx: Context, patch: ChatSettings): Promise<void> {
	const memory = requireMemory(ctx);
	ctx.settings = { ...ctx.settings, ...patch };
	await saveChatSettings(memory, ctx.settings);
}

// /city Астана: проверяем, что такой город есть, и сохраняем его в KV под id чата
async function saveCityText(city: string, ctx: Context): Promise<string> {
	const m = messages(ctx);
	if (!city) {
		return m.cityPrompt;
	}
	requireMemory(ctx);

	const place = await findCity(city, ctx.language); // если города нет, получится UserError
	await remember(ctx, { city: place.name });
	return m.citySaved(place.name);
}

async function saveNameText(text: string, ctx: Context): Promise<string> {
	const m = messages(ctx);
	if (!text) {
		return m.namePrompt;
	}
	requireMemory(ctx);

	const name = validName(text);
	if (name === undefined) {
		return m.nameInvalid;
	}
	await remember(ctx, { name });
	return m.nameSaved(name);
}

async function saveAgeText(text: string, ctx: Context): Promise<string> {
	const m = messages(ctx);
	if (!text) {
		return m.agePrompt;
	}
	requireMemory(ctx);

	// Только цифры: "25" подходит, "25 лет", "-5" и "2.5" - нет
	const age = /^\d{1,3}$/.test(text) ? validAge(Number(text)) : undefined;
	if (age === undefined) {
		return m.ageInvalid;
	}
	await remember(ctx, { age });
	return m.ageSaved(age);
}

async function saveCountryText(text: string, ctx: Context): Promise<string> {
	const m = messages(ctx);
	if (!text) {
		return m.countryPrompt;
	}
	requireMemory(ctx);

	const country = validCountry(text);
	if (country === undefined) {
		return m.countryInvalid;
	}
	await remember(ctx, { country });
	return m.countrySaved(country);
}

// /lang kk: после смены языка и ответ, и кнопки сразу приходят на новом языке
async function saveLanguageText(text: string, ctx: Context): Promise<string> {
	if (!text) {
		return messages(ctx).langPrompt;
	}
	requireMemory(ctx);

	const language = parseLanguage(text);
	if (language === undefined) {
		return messages(ctx).langUnknown;
	}
	await remember(ctx, { language });
	ctx.language = language;
	ctx.menu = true;
	return messages(ctx).langSaved;
}

// /settings: всё, что бот запомнил об этом чате
function settingsText(ctx: Context): string {
	const m = messages(ctx);
	const { city, name, age, country, language } = ctx.settings;
	const rows: string[] = [];

	if (city !== undefined) {
		rows.push(`${m.labelCity}: ${city}`);
	}
	if (name !== undefined) {
		rows.push(`${m.labelName}: ${name}`);
	}
	if (age !== undefined) {
		rows.push(`${m.labelAge}: ${age}`);
	}
	if (country !== undefined) {
		rows.push(`${m.labelCountry}: ${country}`);
	}
	if (language !== undefined) {
		rows.push(`${m.labelLanguage}: ${MESSAGES[language].languageName}`);
	}

	return rows.length > 0 ? [m.settingsTitle, ...rows].join("\n") : m.settingsEmpty;
}

// /weather без города: берём город, который этот чат запомнил командой /city
function savedCityWeatherText(ctx: Context): Promise<string> | string {
	const { city } = ctx.settings;
	return city === undefined ? messages(ctx).noCity : weatherText(city, ctx);
}

// Подсказка. Имя, если бот его знает, попадает в приветствие. Кнопки показываем вместе с ней
function helpText(ctx: Context): string {
	ctx.menu = true;
	return messages(ctx).help(ctx.settings.name);
}

// ---------- Сравнение городов ----------

// [Promise.all] ждёт все города сразу. Если хотя бы один упал, сравнивать нечего - ошибка
async function compareText(cities: string[], ctx: Context): Promise<string> {
	const m = messages(ctx);
	if (cities.length < 2) {
		throw new UserError((t) => t.compareNeedTwo);
	}

	const results = await Promise.all(
		cities.map(async (city) => {
			const place = await findCity(city, ctx.language);
			const forecast = await getForecast(place);
			return { name: place.name, temperature: forecast.current.temperature_2m };
		}),
	);

	const sorted = results.toSorted((a, b) => b.temperature - a.temperature);
	return [
		m.compareTitle,
		...sorted.map((city, index) => `${index + 1}. ${city.name}: ${city.temperature} °C`),
	].join("\n");
}

// ---------- Гонка ----------

async function raceText(cities: string[], ctx: Context): Promise<string> {
	const m = messages(ctx);
	if (cities.length < 2) {
		throw new UserError((t) => t.raceNeedTwo);
	}

	// Сначала все выходят на старт (ищем координаты), чтобы старт был честным
	const lookups = await Promise.allSettled(cities.map((city) => findCity(city, ctx.language)));
	const racers: Place[] = [];
	const absent: string[] = [];
	lookups.forEach((lookup, index) => {
		if (lookup.status === "fulfilled") {
			racers.push(lookup.value);
		} else {
			absent.push(m.raceDidNotStart(cities[index] ?? ""));
		}
	});

	if (racers.length === 0) {
		throw new UserError((t) => t.raceNoStarters);
	}

	const start = Date.now();
	const runs = racers.map((place) =>
		getForecast(place).then((forecast) => ({
			name: place.name,
			temperature: forecast.current.temperature_2m,
			ms: Date.now() - start,
		})),
	);

	// [Promise.any] - победитель: первый, кто успешно добежал
	const winner = await Promise.any(runs);
	// [Promise.allSettled] - дожидаемся остальных для итоговой таблицы
	const finished = await Promise.allSettled(runs);

	const table = finished
		.flatMap((run) => (run.status === "fulfilled" ? [run.value] : []))
		.toSorted((a, b) => a.ms - b.ms);
	const medals = ["🥇", "🥈", "🥉"];
	const dropped = finished.flatMap((run, index) => {
		if (run.status === "fulfilled") {
			return [];
		}
		// Причину пишем в лог, пользователю - короткое сообщение
		console.error(`Гонка, ${racers[index]?.name}:`, run.reason);
		return [m.raceDropped(racers[index]?.name ?? "")];
	});

	return [
		m.raceWinner(winner.name),
		"",
		...table.map(
			(run, index) =>
				`${medals[index] ?? "▫️"} ${run.name}: ${run.ms} ${m.ms}, ${run.temperature} °C`,
		),
		...dropped,
		...absent,
	].join("\n");
}

// ---------- Матрёшка ----------

// [new Promise] - создаём Promise вручную: resolve - успех, reject - ошибка
function adviceFor(forecast: Forecast, m: Messages): Promise<string> {
	return new Promise((resolve, reject) => {
		const temperature = forecast.current.temperature_2m;

		if (!Number.isFinite(temperature)) {
			reject(new Error("В ответе нет температуры"));
		} else if (temperature < 0) {
			resolve(m.advice.freezing);
		} else if (temperature < 15) {
			resolve(m.advice.cool);
		} else if (temperature < 28) {
			resolve(m.advice.comfortable);
		} else {
			resolve(m.advice.hot);
		}
	});
}

// Матрёшка из then: каждый следующий Promise лежит ВНУТРИ предыдущего,
// потому что ему нужен результат предыдущего (и все внешние переменные видны внутри)
function matryoshkaText(city: string, ctx: Context): Promise<string> {
	const m = messages(ctx);
	return findCity(city, ctx.language).then((place) =>
		getForecast(place).then((forecast) =>
			adviceFor(forecast, m).then((advice) =>
				[
					m.matryoshkaTitle,
					"",
					m.matryoshkaBig(city, place.name, place.latitude, place.longitude),
					m.matryoshkaMiddle(forecast.current.temperature_2m),
					m.matryoshkaSmall(advice),
					"",
					m.matryoshkaFooter,
				].join("\n"),
			),
		),
	);
}

// ---------- Разбор сообщения ----------

// "Алматы, Астана" или "Алматы vs Астана" -> ["Алматы", "Астана"]
function parseCities(text: string): string[] {
	const cities = text
		.split(/\s*[,;]\s*|\s+(?:vs|против|и)\s+/i)
		.map((city) => city.trim())
		.filter(Boolean);

	if (cities.length > MAX_CITIES) {
		throw new UserError((t) => t.tooManyCities(MAX_CITIES));
	}
	return cities;
}

function normalize(word: string): string {
	return word.toLowerCase().replaceAll("ё", "е");
}

function route(text: string, ctx: Context): Promise<string> | string {
	// Убираем эмодзи в начале (их присылают кнопки) и знаки в конце
	const clean = text
		.trim()
		.replace(/^[^\p{L}/]+/u, "")
		.replace(/[?!.]+$/, "")
		.trim();
	const [first = "", ...rest] = clean.split(/\s+/);
	// "/weather@имя_бота" -> "weather"
	const word = normalize((first.split("@")[0] ?? "").replace(/^\//, ""));
	const args = rest.join(" ");

	// Команды понимаем на всех трёх языках, с косой чертой и без неё
	switch (word) {
		case "":
		case "start":
		case "help":
		case "menu":
		case "hi":
		case "hello":
		case "помощь":
		case "меню":
		case "привет":
		case "салем":
		case "здравствуйте":
		case "көмек":
		case "сәлем":
			return helpText(ctx);
		case "city":
		case "город":
		case "қала":
			return saveCityText(args, ctx);
		case "name":
		case "имя":
		case "аты":
			return saveNameText(args, ctx);
		case "age":
		case "возраст":
		case "жас":
			return saveAgeText(args, ctx);
		case "country":
		case "страна":
			return saveCountryText(args, ctx);
		case "lang":
		case "language":
		case "язык":
		case "тіл":
			return saveLanguageText(args, ctx);
		case "settings":
		case "настройки":
		case "баптаулар":
			return settingsText(ctx);
		case "weather":
		case "погода": {
			// Город написан в команде - показываем его, иначе берём запомненный
			const city = args.replace(/^в\s+/i, "");
			return city ? weatherText(city, ctx) : savedCityWeatherText(ctx);
		}
		case "rates":
		case "курс":
		case "бағам":
			return ratesText(ctx);
		case "all":
		case "все":
		case "бәрі":
			return allText(args.replace(AT_ONCE, "") || DEFAULT_CITY[ctx.language], ctx);
		case "race":
		case "гонка":
		case "жарыс": {
			const cities = parseCities(args);
			return raceText(cities.length > 0 ? cities : RACE_CITIES[ctx.language], ctx);
		}
		case "matryoshka":
		case "матрешка":
			return matryoshkaText(args || DEFAULT_CITY[ctx.language], ctx);
		case "compare":
		case "сравни":
		case "салыстыр":
			return compareText(parseCities(args), ctx);
	}

	if (first.startsWith("/")) {
		return helpText(ctx); // незнакомая команда
	}
	if (/\s(?:vs|против)\s/i.test(clean)) {
		return compareText(parseCities(clean), ctx);
	}
	// Короткий текст из букв считаем названием города
	if (/^\p{L}[\p{L}\s'’-]{1,40}$/u.test(clean) && rest.length < 3) {
		return weatherText(clean, ctx);
	}
	return helpText(ctx);
}

// Ответ бота: текст, язык (на нём собирать кнопки) и нужно ли показать кнопки
export interface Answer {
	text: string;
	language: Language;
	menu: boolean;
}

// Принимает текст сообщения и возвращает ответ.
// memory - откуда брать настройки чата (в тестах без KV можно не передавать);
// settings - если вы уже прочитали их из KV, передайте, чтобы не читать второй раз
export async function answer(
	text: string,
	memory?: Memory,
	settings?: ChatSettings,
): Promise<Answer> {
	const loaded = settings ?? (memory ? await getChatSettings(memory) : {});
	const ctx: Context = {
		memory,
		settings: loaded,
		language: loaded.language ?? DEFAULT_LANGUAGE,
		menu: false,
	};

	try {
		// [await] внутри try: и обычная строка, и ошибка через throw попадают в один блок
		const reply = await route(text, ctx);
		return { text: reply, language: ctx.language, menu: ctx.menu };
	} catch (error) {
		// Ошибки пользователя превращаем в понятный ответ на его языке, остальные передаём дальше
		if (error instanceof UserError) {
			return { text: error.render(messages(ctx)), language: ctx.language, menu: false };
		}
		throw error;
	}
}

// То же самое, но только текст ответа
export async function answerFor(text: string, memory?: Memory): Promise<string> {
	return (await answer(text, memory)).text;
}
