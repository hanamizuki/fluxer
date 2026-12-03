// SPDX-License-Identifier: AGPL-3.0-or-later

export const NATIVE_TITLEBAR_CONTROL_ATTR = 'data-window-control';

export type NativeTitlebarControlName = 'minimize' | 'maximize' | 'close';
export type NativeTitlebarLayout = 'macos' | 'controls';

export const NATIVE_TITLEBAR_CLASS = {
	root: 'fluxer-native-titlebar',
	left: 'fluxer-native-titlebar__left',
	wordmark: 'fluxer-native-titlebar__wordmark',
	spacer: 'fluxer-native-titlebar__spacer',
	action: 'fluxer-native-titlebar__action',
	controls: 'fluxer-native-titlebar__controls',
	control: 'fluxer-native-titlebar__control',
	controlClose: 'fluxer-native-titlebar__control--close',
} as const;

const NATIVE_TITLEBAR_DEFAULT_PRODUCT_NAME = 'SoloCrew'; // fork: our product name, drawn as the wordmark below

// fork: the placeholder SoloCrew wordmark, the same outline as fluxer_app/src/media/images/fluxer-wordmark.svg
const NATIVE_TITLEBAR_WORDMARK_VIEWBOX = '0 0 1635 276';

const NATIVE_TITLEBAR_WORDMARK_PATHS: ReadonlyArray<string> = [
	'M97.2 275.8Q63.5 275.8 40 264.3Q16.5 252.7 0 234.4L36.7 197.3Q62.7 226.7 100.9 226.7Q121.4 226.7 131.3 218.2Q141.2 209.8 141.2 195.9Q141.2 185.2 135.3 178.1Q129.5 170.9 111.5 168.3L86.2 165Q45.5 159.9 26.6 140.5Q7.7 121 7.7 88.8Q7.7 71.5 14.3 57.2Q20.9 42.9 33.2 32.6Q45.5 22.4 63.3 16.7Q81.1 11 103.8 11Q132.8 11 154.8 20.2Q176.8 29.3 192.6 47L155.5 84.4Q146.3 73.7 133.3 66.9Q120.3 60.2 100.5 60.2Q81.8 60.2 72.6 66.8Q63.5 73.4 63.5 85.1Q63.5 98.3 70.6 104.2Q77.8 110 93.9 112.6L119.2 116.6Q158.8 122.9 177.9 141Q197 159.2 197 192.6Q197 210.9 190.4 226.3Q183.8 241.7 171.1 252.7Q158.4 263.7 139.7 269.8Q121 275.8 97.2 275.8ZM318.4 275.8Q297.1 275.8 280.4 268.8Q263.7 261.9 252.2 248.7Q240.6 235.5 234.4 216.8Q228.1 198.1 228.1 175Q228.1 151.8 234.4 133.1Q240.6 114.4 252.2 101.4Q263.7 88.4 280.4 81.4Q297.1 74.5 318.4 74.5Q339.6 74.5 356.3 81.4Q373 88.4 384.6 101.4Q396.1 114.4 402.3 133.1Q408.6 151.8 408.6 175Q408.6 198.1 402.3 216.8Q396.1 235.5 384.6 248.7Q373 261.9 356.3 268.8Q339.6 275.8 318.4 275.8ZM318.4 232.9Q334.5 232.9 343.3 223Q352.1 213.1 352.1 194.8L352.1 155.5Q352.1 137.2 343.3 127.3Q334.5 117.4 318.4 117.4Q302.2 117.4 293.4 127.3Q284.6 137.2 284.6 155.5L284.6 194.8Q284.6 213.1 293.4 223Q302.2 232.9 318.4 232.9ZM501 271.4Q473.1 271.4 460.1 257.8Q447.1 244.3 447.1 218.6L447.1 0L501.4 0L501.4 229.2L525.6 229.2L525.6 271.4ZM636.3 275.8Q615.1 275.8 598.4 268.8Q581.7 261.9 570.1 248.7Q558.6 235.5 552.3 216.8Q546.1 198.1 546.1 175Q546.1 151.8 552.3 133.1Q558.6 114.4 570.1 101.4Q581.7 88.4 598.4 81.4Q615.1 74.5 636.3 74.5Q657.6 74.5 674.3 81.4Q691 88.4 702.5 101.4Q714.1 114.4 720.3 133.1Q726.6 151.8 726.6 175Q726.6 198.1 720.3 216.8Q714.1 235.5 702.5 248.7Q691 261.9 674.3 268.8Q657.6 275.8 636.3 275.8ZM636.3 232.9Q652.5 232.9 661.3 223Q670.1 213.1 670.1 194.8L670.1 155.5Q670.1 137.2 661.3 127.3Q652.5 117.4 636.3 117.4Q620.2 117.4 611.4 127.3Q602.6 137.2 602.6 155.5L602.6 194.8Q602.6 213.1 611.4 223Q620.2 232.9 636.3 232.9ZM871.4 275.8Q845.4 275.8 824.5 267.6Q803.6 259.3 788.9 243Q774.2 226.7 766.2 202.3Q758.1 177.9 758.1 145.2Q758.1 113 766.2 87.8Q774.2 62.7 788.9 45.7Q803.6 28.6 824.5 19.8Q845.4 11 871.4 11Q907 11 930.1 25.5Q953.2 40 967.2 71.2L919.1 96.1Q914 80 903.2 70.2Q892.3 60.5 871.4 60.5Q846.9 60.5 832 76.5Q817.2 92.4 817.2 122.9L817.2 163.9Q817.2 194.4 832 210.3Q846.9 226.3 871.4 226.3Q892 226.3 904.3 215.1Q916.5 203.9 922.4 188.2L967.9 214.6Q953.6 243.9 930.3 259.9Q907 275.8 871.4 275.8ZM1003.8 271.4L1003.8 78.9L1058.1 78.9L1058.1 120.7L1059.9 120.7Q1061.4 112.6 1065.1 105.1Q1068.7 97.6 1074.8 91.7Q1080.9 85.8 1089.3 82.3Q1097.7 78.9 1109.1 78.9L1118.6 78.9L1118.6 129.5L1105.1 129.5Q1081.2 129.5 1069.7 135.7Q1058.1 141.9 1058.1 158.8L1058.1 271.4ZM1232.3 275.8Q1210.3 275.8 1193.1 268.7Q1175.8 261.5 1163.9 248.5Q1152 235.5 1146 216.8Q1139.9 198.1 1139.9 175Q1139.9 152.2 1145.8 133.7Q1151.6 115.2 1163.2 102Q1174.7 88.8 1191.6 81.6Q1208.5 74.5 1230.1 74.5Q1254 74.5 1271 82.5Q1288.1 90.6 1298.9 104.2Q1309.7 117.7 1314.7 135.5Q1319.6 153.3 1319.6 172.7L1319.6 188.9L1196 188.9L1196 191.8Q1196 210.9 1206.3 222.1Q1216.6 233.3 1238.6 233.3Q1255.4 233.3 1266.1 226.5Q1276.7 219.7 1285.9 210.2L1313 243.9Q1300.2 258.9 1279.5 267.4Q1258.7 275.8 1232.3 275.8ZM1231.2 114.4Q1214.7 114.4 1205.4 125.3Q1196 136.1 1196 154L1196 157L1263.5 157L1263.5 153.7Q1263.5 136.1 1255.6 125.3Q1247.7 114.4 1231.2 114.4ZM1339.8 78.9L1392.2 78.9L1410.9 156.6L1424.1 215.3L1425.6 215.3L1441 156.6L1463 78.9L1512.5 78.9L1534.9 156.6L1550.7 215.3L1552.1 215.3L1565.3 156.6L1584.1 78.9L1634.3 78.9L1581.1 271.4L1524.3 271.4L1500.8 190L1487.2 140.1L1486.1 140.1L1472.9 190L1449.4 271.4L1393.7 271.4Z',
];

export const NATIVE_TITLEBAR_CONTROL_ICON_PATH = {
	minimize: 'M228,128a12,12,0,0,1-12,12H40a12,12,0,0,1,0-24H216A12,12,0,0,1,228,128Z',
	maximize:
		'M208,28H48A20,20,0,0,0,28,48V208a20,20,0,0,0,20,20H208a20,20,0,0,0,20-20V48A20,20,0,0,0,208,28Zm-4,176H52V52H204Z',
	restore:
		'M180,64H40A12,12,0,0,0,28,76V216a12,12,0,0,0,12,12H180a12,12,0,0,0,12-12V76A12,12,0,0,0,180,64ZM168,204H52V88H168ZM228,40V180a12,12,0,0,1-24,0V52H76a12,12,0,0,1,0-24H216A12,12,0,0,1,228,40Z',
	close:
		'M208.49,191.51a12,12,0,0,1-17,17L128,145,64.49,208.49a12,12,0,0,1-17-17L111,128,47.51,64.49a12,12,0,0,1,17-17L128,111l63.51-63.52a12,12,0,0,1,17,17L145,128Z',
} as const;

export type NativeTitlebarControlIconName = keyof typeof NATIVE_TITLEBAR_CONTROL_ICON_PATH;

function nativeTitlebarControlIconSvg(icon: NativeTitlebarControlIconName): string {
	return (
		'<svg viewBox="0 0 256 256" fill="currentColor" xmlns="http://www.w3.org/2000/svg">' +
		`<path d="${NATIVE_TITLEBAR_CONTROL_ICON_PATH[icon]}"/></svg>`
	);
}

function nativeTitlebarWordmarkSvg(className: string = NATIVE_TITLEBAR_CLASS.wordmark): string {
	const paths = NATIVE_TITLEBAR_WORDMARK_PATHS.map((d) => `<path fill="currentColor" d="${d}"/>`).join('');
	return (
		`<svg class="${className}" role="img" aria-label="${NATIVE_TITLEBAR_DEFAULT_PRODUCT_NAME}" xmlns="http://www.w3.org/2000/svg" ` +
		`fill="none" viewBox="${NATIVE_TITLEBAR_WORDMARK_VIEWBOX}">${paths}</svg>`
	);
}

function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');
}

function nativeTitlebarProductNameHtml(productName: string): string {
	const name = escapeHtml(productName);
	return (
		`<span class="${NATIVE_TITLEBAR_CLASS.wordmark}" role="img" dir="auto" aria-label="${name}" ` +
		`style="align-items:center;display:inline-flex;font-weight:800;line-height:1">${name}</span>`
	);
}

interface StartupControlLabels {
	readonly minimize: string;
	readonly maximize: string;
	readonly close: string;
}

const DEFAULT_STARTUP_CONTROL_LABELS: StartupControlLabels = {
	minimize: 'Minimize window',
	maximize: 'Maximize window',
	close: 'Close window',
};

function controlButtonHtml(
	name: NativeTitlebarControlName,
	icon: NativeTitlebarControlIconName,
	label: string,
	extraClass?: string,
): string {
	const className = extraClass ? `${NATIVE_TITLEBAR_CLASS.control} ${extraClass}` : NATIVE_TITLEBAR_CLASS.control;
	return (
		`<button type="button" tabindex="-1" class="${className}" ${NATIVE_TITLEBAR_CONTROL_ATTR}="${name}" ` +
		`aria-label="${label}">${nativeTitlebarControlIconSvg(icon)}</button>`
	);
}

function nativeTitlebarControlsHtml(labels: StartupControlLabels = DEFAULT_STARTUP_CONTROL_LABELS): string {
	return (
		`<div class="${NATIVE_TITLEBAR_CLASS.controls}">` +
		controlButtonHtml('minimize', 'minimize', labels.minimize) +
		controlButtonHtml('maximize', 'maximize', labels.maximize) +
		controlButtonHtml('close', 'close', labels.close, NATIVE_TITLEBAR_CLASS.controlClose) +
		'</div>'
	);
}

export function buildNativeTitlebarStartupHtml(
	layout: NativeTitlebarLayout,
	productName: string | null = null,
): string {
	const mark =
		productName === null || productName === NATIVE_TITLEBAR_DEFAULT_PRODUCT_NAME
			? nativeTitlebarWordmarkSvg()
			: nativeTitlebarProductNameHtml(productName);
	const brand = `<div class="${NATIVE_TITLEBAR_CLASS.left}">${mark}</div>`;
	const spacer = `<div class="${NATIVE_TITLEBAR_CLASS.spacer}"></div>`;
	if (layout === 'macos') {
		return `${spacer}${brand}`;
	}
	return `${brand}${spacer}${nativeTitlebarControlsHtml()}`;
}
