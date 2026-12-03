// SPDX-License-Identifier: AGPL-3.0-or-later

// fork: upstream writes "Fluxer" into some messages instead of the product name. This runs
// after `lingui compile` and puts PRODUCT_NAME there in every compiled catalog, so the .po
// catalogs stay exactly as upstream ships them.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {PRODUCT_NAME} from '@app/features/app/config/ProductConstants';

type CompiledMessage = string | ReadonlyArray<unknown>;
type Catalog = Record<string, CompiledMessage>;

const UPSTREAM_NAME = 'Fluxer';
const SOURCE_LOCALE = 'en-US';

// A message whose English text names Fluxer the company or something it runs keeps the name,
// because renaming it would misstate who provides it: the hosted instance, the official mobile
// apps and their push relay, the Fluxer Labs community, staff, releases, the seller and the font.
const KEEP = [
	'Fluxer Sans',
	'Fluxer Labs',
	'Fluxer Platform AB',
	'Fluxer Team',
	'Fluxer release',
	'Fluxer profile',
	'Fluxer app for',
	'Fluxer apps for',
	'Fluxer mobile apps',
	'in the Fluxer app',
	'official Fluxer',
	'with Fluxer',
	'friends on Fluxer',
];

const localesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/features/i18n/locales');

// Compiled messages are a string or a list of text and argument tokens. An argument is
// [name, format?, options?]; plural and select options hold nested messages. Only text changes.
function renameText(message: unknown): unknown {
	if (typeof message === 'string') return message.replaceAll(UPSTREAM_NAME, PRODUCT_NAME);
	if (!Array.isArray(message)) return message;
	return message.map((token) => (Array.isArray(token) ? renameArgument(token) : renameText(token)));
}

function renameArgument(argument: ReadonlyArray<unknown>): unknown {
	const [name, format, options, ...rest] = argument;
	if (options === null || typeof options !== 'object' || Array.isArray(options)) return argument;
	return [
		name,
		format,
		Object.fromEntries(Object.entries(options).map(([key, value]) => [key, renameText(value)])),
		...rest,
	];
}

function nestedMessages(argument: ReadonlyArray<unknown>): Array<unknown> {
	const options = argument[2];
	return options !== null && typeof options === 'object' && !Array.isArray(options) ? Object.values(options) : [];
}

function plainText(message: unknown): string {
	if (typeof message === 'string') return message;
	if (!Array.isArray(message)) return '';
	return message
		.map((token) => (Array.isArray(token) ? nestedMessages(token).map(plainText).join(' ') : plainText(token)))
		.join('');
}

function argumentNames(message: unknown): Array<string> {
	if (!Array.isArray(message)) return [];
	return message.flatMap((token) =>
		Array.isArray(token) ? [String(token[0]), ...nestedMessages(token).flatMap(argumentNames)] : [],
	);
}

async function load(locale: string): Promise<{file: string; messages: Catalog}> {
	const file = path.join(localesDir, locale, 'messages.mjs');
	const module = (await import(pathToFileURL(file).href)) as {messages: Catalog};
	return {file, messages: module.messages};
}

const source = (await load(SOURCE_LOCALE)).messages;
const kept = new Set(
	Object.entries(source)
		.filter(([, message]) => KEEP.some((phrase) => plainText(message).includes(phrase)))
		.map(([id]) => id),
);

let renamedCount = 0;
for (const locale of fs.readdirSync(localesDir).sort()) {
	const {file, messages} = await load(locale);
	const branded: Record<string, unknown> = {};
	for (const [id, message] of Object.entries(messages)) {
		const next = kept.has(id) ? message : renameText(message);
		assert.deepEqual(argumentNames(next), argumentNames(message), `${locale} ${id}: arguments changed`);
		if (locale === SOURCE_LOCALE && !kept.has(id)) {
			assert.ok(!plainText(next).includes(UPSTREAM_NAME), `${id} still names ${UPSTREAM_NAME}`);
		}
		if (JSON.stringify(next) !== JSON.stringify(message)) renamedCount++;
		branded[id] = next;
	}
	fs.writeFileSync(
		file,
		`/*eslint-disable*/export const messages=JSON.parse(${JSON.stringify(JSON.stringify(branded))});`,
	);
}
console.log(`Named ${PRODUCT_NAME} in ${renamedCount} compiled messages; kept ${UPSTREAM_NAME} in ${kept.size}.`);
