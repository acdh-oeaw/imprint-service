import { describe, expect, it } from "bun:test";

import { ImprintConfigParseError, parseImprintConfig } from "./imprint-config";

describe("parseImprintConfig", () => {
	it("should throw when config is empty", () => {
		expect(() => parseImprintConfig("")).toThrow(ImprintConfigParseError);
		expect(() => parseImprintConfig("  \n")).toThrow(ImprintConfigParseError);
		expect(() => parseImprintConfig("# only a comment")).toThrow(ImprintConfigParseError);
	});

	it("should parse yaml 1.1 booleans", () => {
		expect(parseImprintConfig("hasMatomo: yes").hasMatomo).toBe(true);
		expect(parseImprintConfig("hasMatomo: No").hasMatomo).toBe(false);
		expect(parseImprintConfig("hasMatomo: off").hasMatomo).toBe(false);
		expect(parseImprintConfig("hasMatomo: true").hasMatomo).toBe(true);
		expect(parseImprintConfig("hasMatomo: false").hasMatomo).toBe(false);
	});

	it("should parse literal block scalars", () => {
		const config = parseImprintConfig("websiteAim:\n  de: |-\n    a\n    b");
		expect(config.websiteAim?.de).toBe("a\nb");
	});

	it("should treat empty sections as unset", () => {
		const config = parseImprintConfig("responsiblePersons:\nwebsiteAim:\n  de: a");
		expect(config.responsiblePersons).toBeNull();
		expect(config.websiteAim?.de).toBe("a");
	});

	it("should treat blank text as unset", () => {
		const config = parseImprintConfig(
			'projectNature: ""\nresponsiblePersons:\n  de: ""\n  en: " "\nwebsiteAim:\n  de: a\n  en: ""',
		);
		expect(config.projectNature).toBeNull();
		expect(config.responsiblePersons).toEqual({ de: null, en: null });
		expect(config.websiteAim).toEqual({ de: "a", en: null });
	});

	it("should throw on text without languages", () => {
		expect(() => parseImprintConfig("responsiblePersons: Name")).toThrow(/responsiblePersons/);
		expect(() => parseImprintConfig("responsiblePersons:\n  de: [a]")).toThrow(
			/responsiblePersons\.de/,
		);
	});

	it("should throw on invalid yaml", () => {
		expect(() => parseImprintConfig("a: [")).toThrow(ImprintConfigParseError);
	});

	it("should throw on invalid config", () => {
		expect(() => parseImprintConfig("hasMatomo: maybe")).toThrow(ImprintConfigParseError);
	});
});
