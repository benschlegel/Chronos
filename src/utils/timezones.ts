import { isValidTimezone } from './time';

export const COMMON_TIMEZONES = [
	'Europe/Vienna', 'Europe/London', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
	'America/Sao_Paulo', 'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'UTC',
];

const RENAMED: Record<string, string> = {
	'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Rangoon': 'Asia/Yangon', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Europe/Kiev': 'Europe/Kyiv',
};

const ALIASES: Record<string, string> = {
	'America/New_York': 'EST, EDT, ET, Eastern, USA, United States, Florida, Georgia, Massachusetts, New Jersey, North Carolina, Ohio, Pennsylvania, Virginia, NYC, Atlanta, Baltimore, Boston, Charlotte, Cleveland, Miami, Orlando, Philadelphia, Pittsburgh, Washington DC',
	'America/Chicago': 'CST, CDT, CT, Central, USA, United States, Illinois, Louisiana, Minnesota, Missouri, Tennessee, Texas, Wisconsin, Austin, Dallas, Houston, Kansas City, Memphis, Milwaukee, Minneapolis, Nashville, New Orleans, San Antonio, St. Louis',
	'America/Denver': 'MST, MDT, MT, Mountain, USA, United States, Colorado, New Mexico, Utah, Albuquerque, El Paso, Salt Lake City',
	'America/Phoenix': 'USA, United States, Arizona, Tucson',
	'America/Los_Angeles': 'PST, PDT, PT, Pacific, USA, United States, California, Nevada, Oregon, Washington State, LA, Las Vegas, Portland, Sacramento, San Diego, San Francisco, San Jose, Seattle',
	'America/Anchorage': 'AKST, AKDT, USA, United States, Alaska',
	'Pacific/Honolulu': 'HST, USA, United States, Hawaii',
	'America/Toronto': 'Canada, Ontario, Quebec, Montreal, Ottawa',
	'America/Winnipeg': 'Canada, Manitoba',
	'America/Edmonton': 'Canada, Alberta, Calgary',
	'America/Vancouver': 'Canada, British Columbia',
	'America/Halifax': 'Canada, Nova Scotia, AST',
	'America/Mexico_City': 'Mexico, Guadalajara',
	'America/Sao_Paulo': 'BRT, Brazil, Brasilia, Rio de Janeiro',
	'Europe/London': 'GMT, BST, UK, England, Scotland, Wales, Birmingham, Edinburgh, Glasgow, Liverpool, Manchester',
	'Europe/Berlin': 'CET, CEST, Cologne, Dresden, Düsseldorf, Frankfurt, Hamburg, Leipzig, Munich, München, Stuttgart',
	'Europe/Vienna': 'Wien, Graz, Innsbruck, Linz, Salzburg',
	'Europe/Zurich': 'Basel, Bern, Geneva',
	'Europe/Paris': 'Lyon, Marseille, Toulouse',
	'Europe/Madrid': 'Barcelona, Seville, Valencia',
	'Europe/Rome': 'Florence, Milan, Naples, Turin, Venice',
	'Europe/Amsterdam': 'Holland, Rotterdam, The Hague',
	'Europe/Warsaw': 'Gdansk, Krakow, Wroclaw',
	'Europe/Lisbon': 'WET, Porto',
	'Europe/Athens': 'EET, EEST, Thessaloniki',
	'Europe/Dublin': 'IST',
	'Europe/Moscow': 'MSK, Russia, Saint Petersburg',
	'Asia/Jerusalem': 'IST, Tel Aviv',
	'Asia/Dubai': 'UAE, Abu Dhabi',
	'Asia/Kolkata': 'IST, Bangalore, Chennai, Delhi, Hyderabad, Mumbai, New Delhi, Pune',
	'Asia/Karachi': 'Islamabad, Lahore',
	'Asia/Ho_Chi_Minh': 'Hanoi',
	'Asia/Jakarta': 'Indonesia',
	'Asia/Shanghai': 'CST, Beijing, Guangzhou, Shenzhen',
	'Asia/Tokyo': 'JST, Kyoto, Osaka',
	'Asia/Seoul': 'KST, Busan, Korea',
	'Australia/Sydney': 'AEST, AEDT, Australia, Canberra, New South Wales',
	'Australia/Melbourne': 'AEST, AEDT, Australia, Victoria',
	'Australia/Brisbane': 'AEST, Australia, Queensland, Gold Coast',
	'Australia/Adelaide': 'ACST, ACDT, Australia',
	'Australia/Perth': 'AWST, Australia',
	'Pacific/Auckland': 'NZST, NZDT, Wellington',
	'UTC': 'GMT',
};

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f.]/g, '').replaceAll('_', ' ').trim().toLowerCase();

// e.g. "Germany Time" -> "Germany"
function getRegion(timezone: string) {
	const name = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'shortGeneric' }).formatToParts().find(({ type }) => type === 'timeZoneName')?.value;
	return name?.endsWith(' Time') ? [name.slice(0, -5)] : [];
}

let allTimezones: { timezone: string, names: string[] }[] | undefined;

function getAllTimezones() {
	const supported = Intl.supportedValuesOf('timeZone').map(name => RENAMED[name] && isValidTimezone(RENAMED[name]) ? RENAMED[name] : name);
	return [...new Set([...COMMON_TIMEZONES, ...supported])].map(timezone => ({
		timezone,
		names: [timezone, timezone.split('/').at(-1)!, ...getRegion(timezone), ...(ALIASES[timezone]?.split(', ') ?? [])].map(normalize),
	}));
}

function rankTimezones(query: string) {
	const text = normalize(query);
	const getRank = (name: string) => name === text ? 0 : ` ${ name.replaceAll('/', ' ') }`.includes(` ${ text }`) ? 1 : name.includes(text) ? 2 : 3;
	allTimezones ??= getAllTimezones();
	return allTimezones
		.map(({ timezone, names }) => ({ timezone, rank: Math.min(...names.map(getRank)) }))
		.filter(({ rank }) => rank < 3)
		.sort((a, b) => a.rank - b.rank);
}

export function searchTimezones(query: string, limit = 25) {
	return (query.trim() ? rankTimezones(query).map(({ timezone }) => timezone) : COMMON_TIMEZONES).slice(0, limit);
}

export function findTimezone(query: string) {
	if (!query.trim()) return undefined;
	const matches = rankTimezones(query);
	const exact = matches.filter(({ rank }) => rank === 0);
	if (exact.length === 1 || matches.length === 1) return matches[0].timezone;
	return exact.length === 0 && isValidTimezone(query) ? query : undefined;
}
