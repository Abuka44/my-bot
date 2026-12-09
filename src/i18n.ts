// Тексты бота на трёх языках: русский (ru), казахский (kk) и английский (en).
// Messages описывает, какие тексты нужны. Record<Language, Messages> заставляет TypeScript
// проверить, что для КАЖДОГО языка переведено КАЖДОЕ сообщение: забыть перевод не получится.

export type Language = "ru" | "kk" | "en";

export const LANGUAGES: readonly Language[] = ["ru", "kk", "en"];

export const DEFAULT_LANGUAGE: Language = "ru";

export function isLanguage(value: unknown): value is Language {
	return typeof value === "string" && (LANGUAGES as readonly string[]).includes(value);
}

// Что пишет пользователь в /lang -> язык. Принимаем код, название языка и привычные варианты
const LANGUAGE_WORDS: Record<string, Language> = {
	ru: "ru",
	rus: "ru",
	русский: "ru",
	рус: "ru",
	russian: "ru",
	kk: "kk",
	kz: "kk",
	kaz: "kk",
	қазақша: "kk",
	қазақ: "kk",
	казахский: "kk",
	каз: "kk",
	kazakh: "kk",
	en: "en",
	eng: "en",
	english: "en",
	английский: "en",
	англ: "en",
};

export function parseLanguage(word: string): Language | undefined {
	return LANGUAGE_WORDS[word.trim().toLowerCase()];
}

export interface Messages {
	// Подсказка (имя, если бот его знает, добавляется в приветствие)
	help: (name?: string) => string;
	noCity: string;
	fetchFailed: string;
	cityNotFound: (query: string) => string;
	tooManyCities: (max: number) => string;

	// Погода и курс
	weatherIn: (place: string) => string;
	weatherNearby: string;
	temperature: string;
	wind: string;
	kmh: string;
	ratesTitle: string;
	ratesSource: (source: string, date: string) => string;
	weatherUnavailable: string;
	ratesUnavailable: string;

	// Сравнение, гонка, матрёшка
	compareNeedTwo: string;
	compareTitle: string;
	raceNeedTwo: string;
	raceNoStarters: string;
	raceWinner: (name: string) => string;
	raceDidNotStart: (city: string) => string;
	raceDropped: (name: string) => string;
	ms: string;
	advice: { freezing: string; cool: string; comfortable: string; hot: string };
	matryoshkaTitle: string;
	matryoshkaBig: (city: string, name: string, latitude: number, longitude: number) => string;
	matryoshkaMiddle: (temperature: number) => string;
	matryoshkaSmall: (advice: string) => string;
	matryoshkaFooter: string;

	// Настройки чата
	cityPrompt: string;
	citySaved: (city: string) => string;
	namePrompt: string;
	nameInvalid: string;
	nameSaved: (name: string) => string;
	agePrompt: string;
	ageInvalid: string;
	ageSaved: (age: number) => string;
	countryPrompt: string;
	countryInvalid: string;
	countrySaved: (country: string) => string;
	langPrompt: string;
	langUnknown: string;
	langSaved: string;
	settingsTitle: string;
	settingsEmpty: string;
	labelCity: string;
	labelName: string;
	labelAge: string;
	labelCountry: string;
	labelLanguage: string;
	languageName: string;

	// Кнопки под полем ввода (их текст бот потом получает как обычное сообщение)
	buttons: {
		weather: string;
		rates: string;
		all: string;
		race: string;
		matryoshka: string;
		nearby: string;
	};
}

const ru: Messages = {
	help: (name) =>
		[
			`${name ? `Привет, ${name}!` : "Привет!"} Я знаю погоду в любом городе и курс валют.`,
			"",
			"Можно писать обычными словами:",
			"🏠 /city Астана - запомнить мой город (потом /weather покажет его погоду)",
			"🌤 Астана - погода в городе",
			"📍 отправьте геолокацию - погода рядом с вами",
			"💱 курс - курс валют",
			"📦 всё Астана - погода и курс вместе",
			"⚖️ Алматы vs Астана - сравнить города",
			"🏁 гонка Алматы, Лондон, Токио - чей ответ придёт первым",
			"🪆 матрёшка Шымкент - запросы внутри запросов",
			"",
			"Обо мне: /name Айгуль, /age 25, /country Казахстан, /lang ru|kk|en, /settings",
			"",
			"Команды: /city /weather /rates /all /race /matryoshka /help",
		].join("\n"),
	noCity: "Напиши /city и свой город",
	fetchFailed: "Не удалось получить данные, попробуйте чуть позже.",
	cityNotFound: (query) =>
		`Не нашёл город «${query}». Напишите название в именительном падеже, например: Астана\nПомощь: /help`,
	tooManyCities: (max) => `Можно не больше ${max} городов за раз.`,

	weatherIn: (place) => `Погода: ${place}`,
	weatherNearby: "📍 Погода рядом с вами:",
	temperature: "Температура",
	wind: "Ветер",
	kmh: "км/ч",
	ratesTitle: "Курс валют (в тенге):",
	ratesSource: (source, date) => `Источник: ${source}, дата: ${date}`,
	weatherUnavailable: "Погода сейчас недоступна.",
	ratesUnavailable: "Курс валют сейчас недоступен.",

	compareNeedTwo: "Для сравнения нужно два города, например: Алматы vs Астана",
	compareTitle: "⚖️ Сравнение (от тёплого к холодному):",
	raceNeedTwo: "Для гонки нужно хотя бы два города: гонка Алматы, Астана",
	raceNoStarters: "Ни один город не вышел на старт. Проверьте названия.",
	raceWinner: (name) => `🏁 Гонка! Победитель: ${name}`,
	raceDidNotStart: (city) => `🚧 ${city} - не вышел на старт`,
	raceDropped: (name) => `🚧 ${name} - сошёл с дистанции`,
	ms: "мс",
	advice: {
		freezing: "мороз, наденьте шапку и тёплую куртку 🧣",
		cool: "прохладно, возьмите куртку 🧥",
		comfortable: "комфортно, хорошее время для прогулки 🚶",
		hot: "жарко, пейте воду 🥤",
	},
	matryoshkaTitle: "🪆 Матрёшка Promise",
	matryoshkaBig: (city, name, latitude, longitude) =>
		`1️⃣ Большая (findCity): «${city}» это ${name}, координаты ${latitude}, ${longitude}`,
	matryoshkaMiddle: (temperature) => `  2️⃣ Средняя (getForecast): по координатам ${temperature} °C`,
	matryoshkaSmall: (advice) => `    3️⃣ Маленькая (adviceFor): по температуре совет: ${advice}`,
	matryoshkaFooter: "Каждая кукла открывается только после предыдущей.",

	cityPrompt: "После команды напиши город, например: /city Астана",
	citySaved: (city) => `Запомнил город: ${city} ✅\nТеперь /weather покажет погоду для него.`,
	namePrompt: "После команды напиши своё имя, например: /name Айгуль",
	nameInvalid: "Имя должно быть от 1 до 50 символов.",
	nameSaved: (name) => `Приятно познакомиться, ${name}! ✅`,
	agePrompt: "После команды напиши свой возраст, например: /age 25",
	ageInvalid: "Возраст - целое число от 1 до 120, например: /age 25",
	ageSaved: (age) => `Запомнил возраст: ${age} ✅`,
	countryPrompt: "После команды напиши страну, например: /country Казахстан",
	countryInvalid: "Название страны должно быть от 2 до 56 символов.",
	countrySaved: (country) => `Запомнил страну: ${country} ✅`,
	langPrompt: "Выбери язык: /lang ru (русский), /lang kk (қазақша) или /lang en (English)",
	langUnknown: "Не знаю такого языка. Доступны: ru, kk, en. Например: /lang kk",
	langSaved: "Язык: русский ✅",
	settingsTitle: "⚙️ Что я о тебе помню:",
	settingsEmpty: "Пока ничего не запомнил. Например: /city Астана",
	labelCity: "Город",
	labelName: "Имя",
	labelAge: "Возраст",
	labelCountry: "Страна",
	labelLanguage: "Язык",
	languageName: "Русский",

	buttons: {
		weather: "🌤 Алматы",
		rates: "💱 Курс",
		all: "📦 Всё сразу",
		race: "🏁 Гонка",
		matryoshka: "🪆 Матрёшка",
		nearby: "📍 Погода рядом",
	},
};

const kk: Messages = {
	help: (name) =>
		[
			`${name ? `Сәлем, ${name}!` : "Сәлем!"} Мен кез келген қаладағы ауа райын және валюта бағамын білемін.`,
			"",
			"Қарапайым сөзбен жаза аласыз:",
			"🏠 /city Астана - қалаңызды есте сақтау (кейін /weather сол қаланың ауа райын көрсетеді)",
			"🌤 Астана - қаладағы ауа райы",
			"📍 геолокация жіберіңіз - жақын маңдағы ауа райы",
			"💱 бағам - валюта бағамы",
			"📦 бәрі Астана - ауа райы мен бағам бірге",
			"⚖️ Алматы vs Астана - қалаларды салыстыру",
			"🏁 жарыс Алматы, Лондон, Токио - кімнің жауабы бірінші келеді",
			"🪆 матрёшка Шымкент - сұраныстың ішіндегі сұраныстар",
			"",
			"Мен туралы: /name Айгүл, /age 25, /country Қазақстан, /lang ru|kk|en, /settings",
			"",
			"Командалар: /city /weather /rates /all /race /matryoshka /help",
		].join("\n"),
	noCity: "/city деп жазып, өз қалаңды көрсет",
	fetchFailed: "Деректерді алу мүмкін болмады, сәлден кейін қайталап көріңіз.",
	cityNotFound: (query) =>
		`«${query}» қаласы табылмады. Атауын атау септігінде жазыңыз, мысалы: Астана\nКөмек: /help`,
	tooManyCities: (max) => `Бір рет ${max} қаладан артық болмайды.`,

	weatherIn: (place) => `Ауа райы: ${place}`,
	weatherNearby: "📍 Жақын маңдағы ауа райы:",
	temperature: "Температура",
	wind: "Жел",
	kmh: "км/сағ",
	ratesTitle: "Валюта бағамы (теңгемен):",
	ratesSource: (source, date) => `Дереккөз: ${source}, күні: ${date}`,
	weatherUnavailable: "Ауа райы қазір қолжетімсіз.",
	ratesUnavailable: "Валюта бағамы қазір қолжетімсіз.",

	compareNeedTwo: "Салыстыру үшін екі қала керек, мысалы: Алматы vs Астана",
	compareTitle: "⚖️ Салыстыру (жылыдан суыққа қарай):",
	raceNeedTwo: "Жарыс үшін кемінде екі қала керек: жарыс Алматы, Астана",
	raceNoStarters: "Бірде-бір қала жарысқа шықпады. Атауларын тексеріңіз.",
	raceWinner: (name) => `🏁 Жарыс! Жеңімпаз: ${name}`,
	raceDidNotStart: (city) => `🚧 ${city} - жарысқа шықпады`,
	raceDropped: (name) => `🚧 ${name} - жарыстан шығып қалды`,
	ms: "мс",
	advice: {
		freezing: "аяз, бас киім мен жылы күрте киіңіз 🧣",
		cool: "салқын, күрте алыңыз 🧥",
		comfortable: "жайлы, серуендеуге жақсы уақыт 🚶",
		hot: "ыстық, су ішіңіз 🥤",
	},
	matryoshkaTitle: "🪆 Promise матрёшкасы",
	matryoshkaBig: (city, name, latitude, longitude) =>
		`1️⃣ Үлкен (findCity): «${city}» бұл ${name}, координаттары ${latitude}, ${longitude}`,
	matryoshkaMiddle: (temperature) =>
		`  2️⃣ Орташа (getForecast): координат бойынша ${temperature} °C`,
	matryoshkaSmall: (advice) => `    3️⃣ Кіші (adviceFor): температура бойынша кеңес: ${advice}`,
	matryoshkaFooter: "Әр қуыршақ алдыңғысы ашылғаннан кейін ғана ашылады.",

	cityPrompt: "Команданың артынан қаланы жаз, мысалы: /city Астана",
	citySaved: (city) =>
		`Қала есте сақталды: ${city} ✅\nЕнді /weather осы қаланың ауа райын көрсетеді.`,
	namePrompt: "Команданың артынан атыңды жаз, мысалы: /name Айгүл",
	nameInvalid: "Аты 1 мен 50 таңба аралығында болуы керек.",
	nameSaved: (name) => `Танысқаныма қуаныштымын, ${name}! ✅`,
	agePrompt: "Команданың артынан жасыңды жаз, мысалы: /age 25",
	ageInvalid: "Жас - 1-ден 120-ға дейінгі бүтін сан, мысалы: /age 25",
	ageSaved: (age) => `Жасың есте сақталды: ${age} ✅`,
	countryPrompt: "Команданың артынан елді жаз, мысалы: /country Қазақстан",
	countryInvalid: "Ел атауы 2 мен 56 таңба аралығында болуы керек.",
	countrySaved: (country) => `Ел есте сақталды: ${country} ✅`,
	langPrompt: "Тілді таңда: /lang ru (русский), /lang kk (қазақша) немесе /lang en (English)",
	langUnknown: "Мұндай тіл жоқ. Қолжетімді: ru, kk, en. Мысалы: /lang kk",
	langSaved: "Тіл: қазақша ✅",
	settingsTitle: "⚙️ Мен сен туралы не білемін:",
	settingsEmpty: "Әзірге ештеңе сақталмаған. Мысалы: /city Астана",
	labelCity: "Қала",
	labelName: "Аты",
	labelAge: "Жасы",
	labelCountry: "Елі",
	labelLanguage: "Тіл",
	languageName: "Қазақша",

	buttons: {
		weather: "🌤 Алматы",
		rates: "💱 Бағам",
		all: "📦 Бәрі бірден",
		race: "🏁 Жарыс",
		matryoshka: "🪆 Матрёшка",
		nearby: "📍 Жақын маңдағы ауа райы",
	},
};

const en: Messages = {
	help: (name) =>
		[
			`${name ? `Hi, ${name}!` : "Hi!"} I know the weather in any city and the exchange rates.`,
			"",
			"You can write in plain words:",
			"🏠 /city Astana - remember my city (then /weather shows its weather)",
			"🌤 Astana - weather in a city",
			"📍 send a location - weather near you",
			"💱 rates - exchange rates",
			"📦 all Astana - weather and rates together",
			"⚖️ Almaty vs Astana - compare cities",
			"🏁 race Almaty, London, Tokyo - whose answer arrives first",
			"🪆 matryoshka Shymkent - requests inside requests",
			"",
			"About me: /name Aigul, /age 25, /country Kazakhstan, /lang ru|kk|en, /settings",
			"",
			"Commands: /city /weather /rates /all /race /matryoshka /help",
		].join("\n"),
	noCity: "Write /city and your city",
	fetchFailed: "Could not get the data, please try again a bit later.",
	cityNotFound: (query) =>
		`I could not find the city "${query}". Write the name in its basic form, for example: Astana\nHelp: /help`,
	tooManyCities: (max) => `No more than ${max} cities at a time.`,

	weatherIn: (place) => `Weather: ${place}`,
	weatherNearby: "📍 Weather near you:",
	temperature: "Temperature",
	wind: "Wind",
	kmh: "km/h",
	ratesTitle: "Exchange rates (in tenge):",
	ratesSource: (source, date) => `Source: ${source}, date: ${date}`,
	weatherUnavailable: "The weather is unavailable right now.",
	ratesUnavailable: "The exchange rates are unavailable right now.",

	compareNeedTwo: "To compare you need two cities, for example: Almaty vs Astana",
	compareTitle: "⚖️ Comparison (from warm to cold):",
	raceNeedTwo: "A race needs at least two cities: race Almaty, Astana",
	raceNoStarters: "No city reached the start. Check the names.",
	raceWinner: (name) => `🏁 Race! Winner: ${name}`,
	raceDidNotStart: (city) => `🚧 ${city} - did not start`,
	raceDropped: (name) => `🚧 ${name} - dropped out`,
	ms: "ms",
	advice: {
		freezing: "freezing, put on a hat and a warm jacket 🧣",
		cool: "cool, take a jacket 🧥",
		comfortable: "comfortable, a good time for a walk 🚶",
		hot: "hot, drink water 🥤",
	},
	matryoshkaTitle: "🪆 Promise matryoshka",
	matryoshkaBig: (city, name, latitude, longitude) =>
		`1️⃣ Big (findCity): "${city}" is ${name}, coordinates ${latitude}, ${longitude}`,
	matryoshkaMiddle: (temperature) =>
		`  2️⃣ Medium (getForecast): by the coordinates ${temperature} °C`,
	matryoshkaSmall: (advice) => `    3️⃣ Small (adviceFor): advice by the temperature: ${advice}`,
	matryoshkaFooter: "Each doll opens only after the previous one.",

	cityPrompt: "Write a city after the command, for example: /city Astana",
	citySaved: (city) => `Saved your city: ${city} ✅\nNow /weather shows the weather for it.`,
	namePrompt: "Write your name after the command, for example: /name Aigul",
	nameInvalid: "The name must be from 1 to 50 characters.",
	nameSaved: (name) => `Nice to meet you, ${name}! ✅`,
	agePrompt: "Write your age after the command, for example: /age 25",
	ageInvalid: "Age is a whole number from 1 to 120, for example: /age 25",
	ageSaved: (age) => `Saved your age: ${age} ✅`,
	countryPrompt: "Write a country after the command, for example: /country Kazakhstan",
	countryInvalid: "The country name must be from 2 to 56 characters.",
	countrySaved: (country) => `Saved your country: ${country} ✅`,
	langPrompt: "Choose a language: /lang ru (русский), /lang kk (қазақша) or /lang en (English)",
	langUnknown: "I do not know this language. Available: ru, kk, en. For example: /lang kk",
	langSaved: "Language: English ✅",
	settingsTitle: "⚙️ What I remember about you:",
	settingsEmpty: "I have not saved anything yet. For example: /city Astana",
	labelCity: "City",
	labelName: "Name",
	labelAge: "Age",
	labelCountry: "Country",
	labelLanguage: "Language",
	languageName: "English",

	buttons: {
		weather: "🌤 Almaty",
		rates: "💱 Rates",
		all: "📦 All at once",
		race: "🏁 Race",
		matryoshka: "🪆 Matryoshka",
		nearby: "📍 Weather nearby",
	},
};

export const MESSAGES: Record<Language, Messages> = { ru, kk, en };
