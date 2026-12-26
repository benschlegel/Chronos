/**
 * Remembers the results of database queries for a while.
 * This only works because the bot is the only one changing the database, entries have to be removed after every change.
 */
export class QueryCache<T> {
	private readonly entries = new Map<string, { value: Promise<T>, expiresAt: number }>();
	private readonly load: (key: string) => Promise<T>;
	private readonly maxAge: number;
	private readonly maxSize: number;

	constructor(load: (key: string) => Promise<T>, maxAge: number, maxSize = 1000) {
		this.load = load;
		this.maxAge = maxAge;
		this.maxSize = maxSize;
	}

	get(key: string): Promise<T> {
		const cached = this.entries.get(key);
		if (cached && cached.expiresAt > Date.now()) return cached.value;

		this.entries.delete(key);
		if (this.entries.size >= this.maxSize) this.entries.delete(this.entries.keys().next().value!);
		// Storing the promise means that simultaneous requests share a single query
		const entry = { value: this.load(key), expiresAt: Date.now() + this.maxAge };
		this.entries.set(key, entry);
		entry.value.catch(() => {
			if (this.entries.get(key) === entry) this.entries.delete(key);
		});
		return entry.value;
	}

	delete(key: string) {
		this.entries.delete(key);
	}

	clear() {
		this.entries.clear();
	}
}
